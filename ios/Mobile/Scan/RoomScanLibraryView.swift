import SwiftUI
import UniformTypeIdentifiers

struct RoomScanLibraryView: View {
    private enum Level: String, Identifiable {
        case property = "Property", floor = "Floor", room = "Room"
        var id: Self { self }
    }

    @State private var catalog = RoomScanCatalog()
    @State private var loaded = false
    @State private var propertyID: UUID?
    @State private var floorID: UUID?
    @State private var roomID: UUID?
    @State private var history: RoomScanHistory?
    @State private var error: String?
    @State private var importNotice: String?
    @State private var newLevel: Level?
    @State private var name = ""
    @State private var pickingFile = false
    @State private var importLocation: RoomScanLocation?
    @State private var captureDestination: RoomPlanCaptureDestination?

    let library: RoomScanLibrary
    let allowsLocationCreation: Bool
    let sample: URL?
    let projectName: String?
    let unavailable: Set<RoomScanLocation>

    init(library: RoomScanLibrary = .local, allowsLocationCreation: Bool = true,
         sample: URL? = nil, projectName: String? = nil, unavailable: Set<RoomScanLocation> = []) {
        self.library = library
        self.allowsLocationCreation = allowsLocationCreation
        self.sample = sample
        self.projectName = projectName
        self.unavailable = unavailable
    }

    private var property: RoomScanCatalog.Property? { catalog.properties.first { $0.id == propertyID } }
    private var floor: RoomScanCatalog.Floor? { property?.floors.first { $0.id == floorID } }
    private var location: RoomScanLocation? {
        guard let property, let floor, let roomID, floor.rooms.contains(where: { $0.id == roomID }) else { return nil }
        return RoomScanLocation(propertyID: property.id, floorID: floor.id, roomID: roomID)
    }

    var body: some View {
        List {
            if let projectName {
                Section("Selected project") { Text(projectName) }
            }
            if let error {
                Section { Text(error).foregroundStyle(.red) }
            }
            if loaded {
                Section("Location") {
                    Picker("Property", selection: $propertyID) {
                        Text("Choose a property").tag(nil as UUID?)
                        ForEach(catalog.properties) { Text($0.label).tag(Optional($0.id)) }
                    }
                    .accessibilityIdentifier("scan-property")
                    if allowsLocationCreation { Button("Add property") { add(.property) } }
                    if let property {
                        Picker("Floor", selection: $floorID) {
                            Text("Choose a floor").tag(nil as UUID?)
                            ForEach(property.floors) { Text($0.label).tag(Optional($0.id)) }
                        }
                        .accessibilityIdentifier("scan-floor")
                        if allowsLocationCreation { Button("Add floor") { add(.floor) } }
                    }
                    if let floor {
                        Picker("Room", selection: $roomID) {
                            Text("Choose a room").tag(nil as UUID?)
                            ForEach(floor.rooms) { Text($0.label).tag(Optional($0.id)) }
                        }
                        .accessibilityIdentifier("scan-room")
                        if allowsLocationCreation { Button("Add room") { add(.room) } }
                    }
                }
                if let location, let property, let floor, let room = floor.rooms.first(where: { $0.id == location.roomID }) {
                    Section("Scan revisions") {
                        if let damage = history?.recoveryRequiredAt {
                            Text("A revision needs recovery (\(damage)). Earlier revisions are available to review.")
                                .foregroundStyle(.orange)
                        }
                        if unavailable.contains(location) {
                            Text("Previous location · existing captures are retained.").foregroundStyle(.secondary)
                        } else {
                            Button("Import Room Scan JSON") {
                                importLocation = location
                                pickingFile = true
                            }
                            .disabled(history == nil || history?.recoveryRequiredAt != nil)
                            if let sample {
                                Button("Load example scan") {
                                    Task { await importFile(.success(sample), into: location) }
                                }
                                .disabled(history == nil || history?.recoveryRequiredAt != nil)
                            }
                            if DeviceCapabilities().roomCapture {
                                Button("Capture with RoomPlan") {
                                    captureDestination = RoomPlanCaptureDestination(
                                        location: location, label: [property.label, floor.label, room.label].joined(separator: " / ")
                                    )
                                }
                                .disabled(history == nil || history?.recoveryRequiredAt != nil)
                            } else {
                                Text("Live RoomPlan capture requires a supported LiDAR device. Import and review are available here.")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                        if let importNotice { Text(importNotice).foregroundStyle(.secondary) }
                        ForEach(history?.revisions ?? [], id: \.id) { revision in
                            NavigationLink {
                                RoomScanReview(revision: revision)
                            } label: {
                                VStack(alignment: .leading) {
                                    Text("Revision \(revision.revision)")
                                    Text(revision.title).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Room Scans")
        .task {
            do {
                catalog = try await library.catalog()
                loaded = true
            } catch { self.error = error.localizedDescription }
        }
        .task(id: location) {
            history = nil
            importNotice = nil
            if let location { await reloadHistory(in: location) }
        }
        .onChange(of: propertyID) { _, _ in floorID = nil; roomID = nil }
        .onChange(of: floorID) { _, _ in roomID = nil }
        .alert("Add \(newLevel?.rawValue.lowercased() ?? "location")", isPresented: Binding(
            get: { newLevel != nil },
            set: { if !$0 { newLevel = nil } }
        ), presenting: newLevel) { level in
            TextField("Name", text: $name)
            Button("Add") {
                let label = name
                Task { await create(level, named: label) }
            }
            Button("Cancel", role: .cancel) {}
        }
        .fullScreenCover(item: $captureDestination, onDismiss: {
            if let location { Task { await reloadHistory(in: location) } }
        }) { destination in
            RoomPlanCaptureScreen(destination: destination, library: library)
        }
        .fileImporter(isPresented: $pickingFile, allowedContentTypes: [.json]) { result in
            guard let destination = importLocation else { return }
            importLocation = nil
            Task { await importFile(result, into: destination) }
        }
    }

    private func add(_ level: Level) {
        name = ""
        newLevel = level
    }

    private func create(_ level: Level, named name: String) async {
        do {
            switch level {
            case .property: _ = try await library.addProperty(named: name)
            case .floor:
                guard let propertyID else { throw RoomScanLibraryError.locationUnavailable }
                _ = try await library.addFloor(named: name, propertyID: propertyID)
            case .room:
                guard let propertyID, let floorID else { throw RoomScanLibraryError.locationUnavailable }
                _ = try await library.addRoom(named: name, propertyID: propertyID, floorID: floorID)
            }
            catalog = try await library.catalog()
            error = nil
        } catch { self.error = error.localizedDescription }
    }

    private func reloadHistory(in destination: RoomScanLocation) async {
        do {
            let current = try await library.history(in: destination)
            if location == destination, !Task.isCancelled { history = current }
        } catch {
            if location == destination, !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    private func importFile(_ result: Result<URL, any Error>, into destination: RoomScanLocation) async {
        do {
            let url = try result.get()
            guard location == destination else { throw RoomScanLibraryError.locationUnavailable }
            let revision = try await library.importLegacy(file: url, into: destination)
            guard location == destination else { return }
            error = nil
            importNotice = "Revision \(revision.revision) is ready to review."
            await reloadHistory(in: destination)
        } catch is DecodingError {
            error = "This file is missing Room Scan data or contains an invalid value."
        } catch {
            self.error = error.localizedDescription
        }
    }
}
