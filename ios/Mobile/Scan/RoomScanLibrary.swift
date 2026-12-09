import Foundation

struct RoomScanCatalog: Codable {
    struct Name: Codable, Identifiable {
        let id: UUID
        let label: String
    }

    struct Floor: Codable, Identifiable {
        let id: UUID
        let label: String
        var rooms: [Name] = []
    }

    struct Property: Codable, Identifiable {
        let id: UUID
        let label: String
        var floors: [Floor] = []
    }

    var properties: [Property] = []

    func contains(_ location: RoomScanLocation) -> Bool {
        properties.first { $0.id == location.propertyID }?
            .floors.first { $0.id == location.floorID }?
            .rooms.contains { $0.id == location.roomID } == true
    }
}

enum RoomScanLibraryError: LocalizedError {
    case invalidName, locationUnavailable, damagedCatalog

    var errorDescription: String? {
        switch self {
        case .invalidName: "Enter a name before adding a location."
        case .locationUnavailable: "Select a room on the chosen property and floor."
        case .damagedCatalog: "The local scan catalog could not be read. Its files are still on this device."
        }
    }
}

actor RoomScanLibrary {
    static let local = RoomScanLibrary(root: URL.applicationSupportDirectory.appending(path: "Room Scans", directoryHint: .isDirectory))

    private let root: URL
    private let archive: RoomScanArchive
    private let initialCatalog: RoomScanCatalog

    init(root: URL, initialCatalog: RoomScanCatalog = RoomScanCatalog(), archive: RoomScanArchive? = nil) {
        self.root = root
        self.initialCatalog = initialCatalog
        self.archive = archive ?? RoomScanArchive(root: root.appending(path: "Revisions", directoryHint: .isDirectory))
    }

    private var catalogFile: URL { root.appending(path: "catalog.json", directoryHint: .notDirectory) }

    func catalog() throws -> RoomScanCatalog {
        let bytes: Data
        do {
            bytes = try Data(contentsOf: catalogFile)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return initialCatalog
        }
        guard let catalog = try? JSONDecoder().decode(RoomScanCatalog.self, from: bytes) else {
            throw RoomScanLibraryError.damagedCatalog
        }
        let floors = catalog.properties.flatMap(\.floors)
        let allIDs = catalog.properties.map(\.id) + floors.map(\.id) + floors.flatMap(\.rooms).map(\.id)
        guard Set(allIDs).count == allIDs.count else { throw RoomScanLibraryError.damagedCatalog }
        return catalog
    }

    func addProperty(named name: String) throws -> UUID {
        let item = RoomScanCatalog.Property(id: UUID(), label: try Self.normalized(name))
        var updated = try catalog()
        updated.properties.append(item)
        try save(updated)
        return item.id
    }

    func addFloor(named name: String, propertyID: UUID) throws -> UUID {
        let item = RoomScanCatalog.Floor(id: UUID(), label: try Self.normalized(name))
        var updated = try catalog()
        guard let property = updated.properties.firstIndex(where: { $0.id == propertyID }) else {
            throw RoomScanLibraryError.locationUnavailable
        }
        updated.properties[property].floors.append(item)
        try save(updated)
        return item.id
    }

    func addRoom(named name: String, propertyID: UUID, floorID: UUID) throws -> UUID {
        let item = RoomScanCatalog.Name(id: UUID(), label: try Self.normalized(name))
        var updated = try catalog()
        guard let property = updated.properties.firstIndex(where: { $0.id == propertyID }),
              let floor = updated.properties[property].floors.firstIndex(where: { $0.id == floorID }) else {
            throw RoomScanLibraryError.locationUnavailable
        }
        updated.properties[property].floors[floor].rooms.append(item)
        try save(updated)
        return item.id
    }

    func history(in location: RoomScanLocation) async throws -> RoomScanHistory {
        guard try catalog().contains(location) else { throw RoomScanLibraryError.locationUnavailable }
        return try await archive.history(for: location)
    }

    func importLegacy(_ bytes: Data, into location: RoomScanLocation) async throws -> RoomScanRevision {
        guard try catalog().contains(location) else { throw RoomScanLibraryError.locationUnavailable }
        return try await archive.importLegacy(bytes, into: location)
    }

    func importLegacy(file: URL, into location: RoomScanLocation) async throws -> RoomScanRevision {
        let access = file.startAccessingSecurityScopedResource()
        defer { if access { file.stopAccessingSecurityScopedResource() } }
        return try await importLegacy(Data(contentsOf: file), into: location)
    }

    func saveRoomPlan(_ capture: Data, model: Data, geometry: RoomPlanGeometry,
                      into location: RoomScanLocation,
                      captureSpace: RoomScanCoordinateSpace? = nil) async throws -> RoomScanRevision {
        guard try catalog().contains(location) else { throw RoomScanLibraryError.locationUnavailable }
        return try await archive.saveRoomPlan(capture, model: model, geometry: geometry, into: location,
                                              captureSpace: captureSpace)
    }

    private func save(_ value: RoomScanCatalog) throws {
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try JSONEncoder().encode(value).write(to: catalogFile, options: .atomic)
    }

    private static func normalized(_ name: String) throws -> String {
        let label = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !label.isEmpty else { throw RoomScanLibraryError.invalidName }
        return label
    }
}
