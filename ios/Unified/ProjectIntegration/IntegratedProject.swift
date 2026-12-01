import CryptoKit
import Foundation

struct IntegratedProject {
    typealias Entry = IntegratedProjectCatalog.Entry
    typealias Package = ProjectPackage

    let entry: Entry

    var workspace: WorkspaceProject {
        .init(id: .init(rawValue: "imported-" + entry.key), name: entry.snapshot.name, scope: entry.snapshot.scope,
              phase: entry.snapshot.phase, property: "", fixtureCode: 0, rooms: entry.snapshot.rooms.map {
                  .init(id: roomID($0.location), name: $0.roomName, floor: $0.floorName,
                        floorCode: 0, roomCode: 0, propertyName: $0.propertyName)
              })
    }

    var scanRoot: URL {
        ConsultationStorage.root.appending(path: "Integrated Project Scans").appending(path: entry.key)
    }

    var scanCatalog: RoomScanCatalog {
        let grouped = Dictionary(grouping: entry.snapshot.rooms) { $0.location.propertyID }
        return RoomScanCatalog(properties: grouped.keys.sorted().compactMap { propertyID in
            guard let property = grouped[propertyID], let first = property.first else { return nil }
            let floors = Dictionary(grouping: property) { $0.location.floorID }
            return .init(id: uuid([propertyID]), label: first.propertyName, floors: floors.keys.sorted().compactMap { floorID in
                guard let floor = floors[floorID], let firstRoom = floor.first else { return nil }
                return .init(id: uuid([propertyID, floorID]), label: firstRoom.floorName, rooms: floor.map {
                    .init(id: nativeLocation($0.location).roomID, label: $0.roomName)
                })
            })
        })
    }

    func nativeLocation(_ location: ConsultationExchange.Location) -> RoomScanLocation {
        .init(propertyID: uuid([location.propertyID]), floorID: uuid([location.propertyID, location.floorID]),
              roomID: uuid([location.propertyID, location.floorID, location.roomID]))
    }

    func wireLocation(_ id: WorkspaceProject.Room.ID?) throws -> ConsultationExchange.Location {
        guard let room = entry.snapshot.rooms.first(where: { roomID($0.location) == id }) else {
            throw Package.ManifestError("The saved entry refers to an unavailable room.")
        }
        return room.location
    }

    private func roomID(_ location: ConsultationExchange.Location) -> WorkspaceProject.Room.ID {
        .init(rawValue: nativeLocation(location).roomID.uuidString.lowercased())
    }

    private func uuid(_ segments: [String]) -> UUID {
        // Slashes are not accepted wire IDs. IDs stay stable when labels change.
        var bytes = Array(SHA256.hash(data: Data(([entry.key] + segments).joined(separator: "/").utf8)).prefix(16))
        bytes[6] = (bytes[6] & 0x0F) | 0x80
        bytes[8] = (bytes[8] & 0x3F) | 0x80
        return UUID(uuid: (bytes[0], bytes[1], bytes[2], bytes[3], bytes[4], bytes[5], bytes[6], bytes[7],
                           bytes[8], bytes[9], bytes[10], bytes[11], bytes[12], bytes[13], bytes[14], bytes[15]))
    }
}

actor IntegratedProjectFiles {
    typealias Package = ProjectPackage

    static let local = IntegratedProjectFiles(root: ConsultationStorage.root.appending(path: "Project Attachments"))
    private let root: URL
    private var scanLibraries: [String: RoomScanLibrary] = [:]
    private var scanArchives: [String: RoomScanArchive] = [:]

    init(root: URL) { self.root = root }

    func scanLibrary(_ project: IntegratedProject) -> RoomScanLibrary {
        // A catalog extension has a new issued revision. Its archive directory stays stable.
        let key = project.entry.key + ":" + project.entry.source.manifest.projectRevisionID
        if let existing = scanLibraries[key] { return existing }
        let archive = scanArchives[project.entry.key] ?? RoomScanArchive(root: project.scanRoot.appending(path: "Revisions"))
        scanArchives[project.entry.key] = archive
        let library = RoomScanLibrary(root: project.scanRoot, initialCatalog: project.scanCatalog, archive: archive)
        scanLibraries[key] = library
        return library
    }

    func original(_ asset: Package.Asset, in project: IntegratedProject) throws -> URL {
        let directory = root.appending(path: "Issued Copies")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let suffix = asset.mediaType == "application/pdf" ? ".pdf" : asset.mediaType == "image/png" ? ".png" : ".jpg"
        let url = directory.appending(path: asset.sha256 + suffix)
        if !FileManager.default.fileExists(atPath: url.path) {
            try project.entry.source.extract(asset: asset, to: url)
        }
        return url
    }

    func annotations(in project: IntegratedProject) throws -> [Package.Input] {
        let folder = copies(in: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])
            .filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }.map { url in
                let asset = try JSONDecoder().decode(Package.Asset.self, from: Data(contentsOf: url))
                return (asset, url.deletingPathExtension().appendingPathExtension("pdf"))
            }
    }

    func saveAnnotation(_ bytes: Data, against original: Package.Asset, in project: IntegratedProject) throws {
        guard original.role == .proposal || original.role == .drawings,
              project.entry.source.manifest.assets.contains(original) else {
            throw Package.ManifestError("Choose an issued PDF to annotate.")
        }
        let folder = copies(in: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString.lowercased()
        let pdf = folder.appending(path: id + ".pdf")
        let record = folder.appending(path: id + ".json")
        try bytes.write(to: pdf, options: .atomic)
        do {
            let asset = try Package.asset(id: id, title: original.title + " · annotated copy", role: .annotatedPDF,
                                          mediaType: "application/pdf", sourceRevisionID: original.id, file: pdf)
            try JSONEncoder().encode(asset.asset).write(to: record, options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: pdf)
            throw error
        }
    }

    func returns(in project: IntegratedProject) throws -> [Package.Verified] {
        let folder = returnFolder(in: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])
            .filter { $0.pathExtension == Package.fileExtension }
            .map { try Package.inspect($0, verifyAssets: false) }
            .sorted { $0.manifest.createdAt > $1.manifest.createdAt }
    }

    func export(_ saved: Package.Verified) throws -> URL {
        let approved = try Package.inspect(saved.file)
        guard approved.fingerprint == saved.fingerprint else {
            throw Package.ManifestError("The local visit history changed before export.")
        }
        let folder = IntegratedProjectCatalog.incomingFolder
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let file = folder.appending(path: "visit-" + approved.fingerprint.prefix(16) + ".csx")
        if FileManager.default.fileExists(atPath: file.path) {
            guard try Package.inspect(file).fingerprint == approved.fingerprint else {
                throw Package.ManifestError("An existing file already has that export name.")
            }
        } else {
            let pending = folder.appending(path: ".pending-" + UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: pending) }
            try FileManager.default.copyItem(at: saved.file, to: pending)
            try FileManager.default.moveItem(at: pending, to: file)
        }
        return file
    }

    func record(_ project: IntegratedProject, visitedAt: Date) async throws {
        let draft = try await ConsultationDraftStore.local.read(for: project.workspace.id)
        guard draft != VisitDraft() else { throw Package.ManifestError("Save a visit draft before recording the visit.") }
        let now = Date()
        let source = project.entry.source.manifest
        let documents = source.assets.filter { $0.role == .proposal || $0.role == .drawings }.map(\.id)
        let visit = try ProjectExchange.visit(draft, visitedAt: min(visitedAt, now), recordedAt: now,
                                              issued: documents, location: project.wireLocation)
        var inputs = try annotations(in: project)
        var scans: [Package.Scan] = []
        let temp = root.appending(path: "Return Staging").appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        let library = scanLibrary(project)
        for room in project.entry.snapshot.rooms {
            let history = try await library.history(in: project.nativeLocation(room.location))
            if let damaged = history.recoveryRequiredAt { throw RoomScanImportError.damagedHistory(damaged) }
            guard let first = history.revisions.first else { continue }
            for revision in history.revisions {
                let id = revision.id.uuidString.lowercased()
                let json: URL
                let usd: URL?
                switch revision.source {
                case .legacy(let data, _):
                    json = temp.appending(path: id + ".json")
                    try data.write(to: json)
                    usd = nil
                case .roomPlan(_, let originalJSON, let usdz):
                    json = originalJSON
                    usd = usdz
                }
                let jsonID = id + ":json"
                inputs.append(try Package.asset(id: jsonID, title: "Original scan JSON", role: .scanJSON,
                                                mediaType: "application/json", file: json))
                var modelID: String?
                if let usd {
                    let asset = try Package.asset(id: id + ":usdz", title: "Original USDZ", role: .scanUSDZ,
                                                  mediaType: "model/vnd.usdz+zip", file: usd)
                    inputs.append(asset)
                    modelID = asset.asset.id
                }
                scans.append(.init(scanID: first.id.uuidString.lowercased(), revisionID: id,
                                   previousRevisionID: revision.supersedes?.uuidString.lowercased(),
                                   location: room.location, recordedAt: revision.importedAt,
                                   format: usd == nil ? .legacy : .roomPlan, standing: .estimated,
                                   jsonAssetID: jsonID, usdzAssetID: modelID))
            }
        }
        let package = Package(direction: .visitReturn, packageID: UUID().uuidString.lowercased(), createdAt: now,
                              project: source.project, projectRevisionID: source.projectRevisionID,
                              previousProjectRevisionID: nil, snapshot: nil, assets: inputs.map(\.asset), visits: [visit], scans: scans)
        try package.validateReturn(against: source)
        let folder = returnFolder(in: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try package.write(folder.appending(path: package.packageID + ".csx"), inputs: inputs)
    }

    private func returnFolder(in project: IntegratedProject) -> URL {
        root.appending(path: "Visit History").appending(path: project.entry.key)
    }

    private func copies(in project: IntegratedProject) -> URL {
        let revision = ConsultationExchange.digest(Data(project.entry.source.manifest.projectRevisionID.utf8))
        return root.appending(path: "Annotations").appending(path: project.entry.key).appending(path: revision)
    }
}
