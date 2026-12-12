import CryptoKit
import Foundation

struct IntegratedProject {
    typealias Entry = IntegratedProjectCatalog.Entry
    typealias Package = ProjectPackage

    let entry: Entry

    var workspace: WorkspaceProject {
        .init(id: .init(rawValue: "imported-" + entry.key), name: entry.snapshot.name, scope: entry.snapshot.scope,
              phase: entry.snapshot.phase, property: "", fixtureCode: 0, rooms: entry.snapshot.rooms.filter { $0.retired != true }.map {
                  .init(id: roomID($0.location), name: $0.roomName, floor: $0.floorName,
                        floorCode: 0, roomCode: 0, propertyName: $0.propertyName)
              })
    }

    func workspace(for meeting: ConsultationMeeting) -> WorkspaceProject {
        let base = workspace
        guard !meeting.usesPreviousDraft else { return base }
        return .init(id: .init(rawValue: base.id.rawValue + "-" + meeting.id), name: base.name, scope: base.scope,
                     phase: base.phase, property: base.property, fixtureCode: base.fixtureCode, rooms: base.rooms)
    }

    var scanCatalog: RoomScanCatalog {
        let grouped = Dictionary(grouping: entry.snapshot.rooms) { $0.location.propertyID }
        return RoomScanCatalog(properties: grouped.keys.sorted().compactMap { propertyID in
            guard let property = grouped[propertyID], let first = property.first else { return nil }
            let floors = Dictionary(grouping: property) { $0.location.floorID }
            return .init(id: uuid([propertyID]), label: first.propertyName, floors: floors.keys.sorted().compactMap { floorID in
                guard let floor = floors[floorID], let firstRoom = floor.first else { return nil }
                return .init(id: uuid([propertyID, floorID]), label: firstRoom.floorName, rooms: floor.map {
                    .init(id: nativeLocation($0.location).roomID, label: $0.roomName + ($0.retired == true ? " (previous location)" : ""))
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

struct ConsultationMeeting: Codable, Sendable, Identifiable {
    struct Basis: Codable, Equatable, Sendable {
        let revisionID: String
        let fingerprint: String

        init(_ issued: ProjectPackage.Verified) {
            revisionID = issued.manifest.projectRevisionID
            fingerprint = issued.fingerprint
        }
    }

    let id: String
    let usesPreviousDraft: Bool
    var basis: Basis? = nil
}

actor IntegratedProjectFiles {
    typealias Package = ProjectPackage

    static let local = IntegratedProjectFiles(root: ConsultationStorage.root.appending(path: "Project Attachments"))
    private let root: URL
    private let catalog: IntegratedProjectCatalog
    private let drafts: ConsultationDraftStore
    private let scanStorage: URL
    private var scanLibraries: [String: RoomScanLibrary] = [:]
    private var recording = Set<String>()
    private var maintained = false
    private var scanArchives: [String: RoomScanArchive] = [:]

    init(root: URL, catalog: IntegratedProjectCatalog = .local, drafts: ConsultationDraftStore = .local,
         scanStorage: URL = ConsultationStorage.root.appending(path: "Integrated Project Scans")) {
        self.root = root
        self.catalog = catalog
        self.drafts = drafts
        self.scanStorage = scanStorage
    }

    func scanLibrary(_ project: IntegratedProject) -> RoomScanLibrary {
        // A catalog extension has a new issued revision. Its archive directory stays stable.
        let key = project.entry.key + ":" + project.entry.source.manifest.projectRevisionID
        if let existing = scanLibraries[key] { return existing }
        let root = scanStorage.appending(path: project.entry.key)
        let archive = scanArchives[project.entry.key] ?? RoomScanArchive(root: root.appending(path: "Revisions"))
        scanArchives[project.entry.key] = archive
        let library = RoomScanLibrary(root: root, initialCatalog: project.scanCatalog, archive: archive)
        scanLibraries[key] = library
        return library
    }

    func meeting(in project: IntegratedProject) throws -> ConsultationMeeting {
        maintainStorage()
        let url = meetingURL(in: project)
        do {
            return try JSONDecoder().decode(ConsultationMeeting.self, from: Data(contentsOf: url))
        } catch CocoaError.fileReadNoSuchFile {
            let next = ConsultationMeeting(id: UUID().uuidString.lowercased(), usesPreviousDraft: true,
                                           basis: .init(project.entry.source))
            return try writeMeeting(next, in: project)
        }
    }

    enum MeetingOpening {
        case bound(ConsultationMeeting, IntegratedProject)
        case needsIssuedRevision([IntegratedProjectCatalog.Entry])
    }

    func openMeeting(in latest: IntegratedProject) async throws -> MeetingOpening {
        let issued = try await catalog.issuedEntries(for: latest.entry.id)
        var active = try meeting(in: latest)
        if let basis = active.basis {
            guard let entry = issued.first(where: { ConsultationMeeting.Basis($0.source) == basis }) else {
                throw Package.ManifestError("The meeting’s issued revision is unavailable or changed. Its saved work was kept.")
            }
            return .bound(active, IntegratedProject(entry: entry))
        }

        let recorded = try returns(in: latest).first { $0.manifest.packageID == active.id }?.manifest
        let candidates = issued.filter { entry in
            guard let recorded else { return true }
            return entry.source.manifest.projectRevisionID == recorded.projectRevisionID
                && (recorded.issuedFingerprint.map { $0 == entry.source.fingerprint } ?? true)
        }
        // Earlier versions did not store the basis of open meetings. Only an unambiguous
        // history can be pinned automatically. Otherwise keep the draft until the owner chooses.
        if candidates.count == 1, let entry = candidates.first {
            active.basis = .init(entry.source)
            return .bound(try writeMeeting(active, in: latest), IntegratedProject(entry: entry))
        }
        guard recorded == nil, !candidates.isEmpty else {
            throw Package.ManifestError("The recorded meeting’s issued revision could not be verified. Its saved work was kept.")
        }
        return .needsIssuedRevision(candidates)
    }

    func chooseIssuedRevision(_ basis: ConsultationMeeting.Basis, in latest: IntegratedProject) async throws -> MeetingOpening {
        let issued = try await catalog.issuedEntries(for: latest.entry.id)
        var active = try meeting(in: latest)
        guard active.basis == nil,
              !recording.contains(latest.entry.key),
              let entry = issued.first(where: { ConsultationMeeting.Basis($0.source) == basis }),
              try !returns(in: latest).contains(where: { $0.manifest.packageID == active.id }) else {
            throw Package.ManifestError("The meeting or its approved revisions changed. Reopen the project.")
        }
        active.basis = basis
        return .bound(try writeMeeting(active, in: latest), IntegratedProject(entry: entry))
    }

    func newMeeting(in project: IntegratedProject, after completed: ConsultationMeeting) async throws -> ConsultationMeeting {
        guard recording.insert(project.entry.key).inserted else {
            throw Package.ManifestError("A visit is already being updated.")
        }
        defer { recording.remove(project.entry.key) }
        guard try meeting(in: project).id == completed.id,
              let visit = try returns(in: project).first(where: { $0.manifest.packageID == completed.id })?.manifest.visits.first else {
            throw Package.ManifestError("Record the current meeting before starting a separate visit.")
        }
        let next = ConsultationMeeting(id: UUID().uuidString.lowercased(), usesPreviousDraft: false,
                                       basis: .init(project.entry.source))
        let workspace = project.workspace(for: next)
        let pending = VisitDraft(
            selections: visit.selections.filter { $0.status != .selected }.map { row in
                .init(id: UUID(uuidString: row.id) ?? UUID(), item: row.item, choice: row.choice,
                      status: row.status == .deferred ? .deferred : .proposed)
            },
            followUps: visit.followUps.filter { !$0.completed }.map { row in
                .init(id: UUID(uuidString: row.id) ?? UUID(), action: row.action, owner: row.owner)
            }
        )
        try await drafts.save(pending, replacing: VisitDraft(), for: workspace)
        return try writeMeeting(next, in: project)
    }

    private func writeMeeting(_ next: ConsultationMeeting, in project: IntegratedProject) throws -> ConsultationMeeting {
        let url = meetingURL(in: project)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try JSONEncoder().encode(next).write(to: url, options: .atomic)
        return next
    }

    private func meetingURL(in project: IntegratedProject) -> URL {
        root.appending(path: "Active Meetings").appending(path: project.entry.key + ".json")
    }

    func original(_ asset: Package.Asset, in project: IntegratedProject) throws -> URL {
        try historicalCopy(asset, from: project.entry.source)
    }

    func historicalCopy(_ asset: Package.Asset, from source: Package.Verified) throws -> URL {
        maintainStorage()
        let directory = root.appending(path: "Issued Copies")
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let suffix = Package.Asset.fileExtension(for: asset.mediaType)
        let url = directory.appending(path: asset.sha256 + "." + suffix)
        if FileManager.default.fileExists(atPath: url.path) {
            do {
                try Package.verify(asset, at: url)
                try? FileManager.default.setAttributes([.modificationDate: Date()], ofItemAtPath: url.path)
                return url
            } catch {
                try FileManager.default.removeItem(at: url)
            }
        }
        try source.extract(asset: asset, to: url)
        return url
    }

    private func annotations(in project: IntegratedProject, meeting: ConsultationMeeting) throws -> [Package.Input] {
        let folder = meetingFolder(in: project, meeting: meeting).appending(path: "Annotated Copies")
        return try records(in: folder, as: Package.Asset.self).map { asset in
            let file = folder.appending(path: asset.id + ".pdf")
            try Package.verify(asset, at: file)
            return (asset, file)
        }
    }

    func annotationDraft(against asset: Package.Asset, in project: IntegratedProject, meeting: ConsultationMeeting) throws -> Data? {
        do { return try Data(contentsOf: drawingURL(asset, project, meeting)) }
        catch CocoaError.fileReadNoSuchFile { return nil }
    }

    func saveDrawing(_ data: Data, against asset: Package.Asset, in project: IntegratedProject,
                     meeting: ConsultationMeeting) throws {
        try requireEditable(meeting, in: project)
        let url = drawingURL(asset, project, meeting)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    func saveAnnotation(_ bytes: Data, against original: Package.Asset, in project: IntegratedProject,
                        meeting: ConsultationMeeting) throws {
        try requireEditable(meeting, in: project)
        guard [.proposal, .drawings, .rendering].contains(original.role),
              project.entry.source.manifest.assets.contains(original) else {
            throw Package.ManifestError("Choose an issued document or rendering to annotate.")
        }
        let folder = meetingFolder(in: project, meeting: meeting).appending(path: "Annotated Copies")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString.lowercased()
        let pdf = folder.appending(path: id + ".pdf")
        let record = folder.appending(path: safeKey(original.id) + ".json")
        try bytes.write(to: pdf, options: .atomic)
        do {
            let previous = (try? Data(contentsOf: record)).flatMap { try? JSONDecoder().decode(Package.Asset.self, from: $0) }
            let asset = try Package.asset(id: id, title: original.title + " · annotated copy", role: .annotatedPDF,
                                          mediaType: "application/pdf", sourceRevisionID: original.id, file: pdf)
            try JSONEncoder().encode(asset.asset).write(to: record, options: .atomic)
            if let previous { try? FileManager.default.removeItem(at: folder.appending(path: previous.id + ".pdf")) }
        } catch {
            try? FileManager.default.removeItem(at: pdf)
            throw error
        }
    }

    struct Photo: Codable, Identifiable, Sendable {
        let metadata: Package.SitePhoto
        let asset: Package.Asset
        var id: String { asset.id }
    }

    func photos(in project: IntegratedProject, meeting: ConsultationMeeting) throws -> [Photo] {
        try records(in: photoFolder(in: project, meeting: meeting), as: Photo.self)
            .sorted { $0.metadata.recordedAt < $1.metadata.recordedAt }
    }

    func photoFile(_ photo: Photo, project: IntegratedProject, meeting: ConsultationMeeting) throws -> URL {
        let suffix = "." + Package.Asset.fileExtension(for: photo.asset.mediaType)
        let file = photoFolder(in: project, meeting: meeting).appending(path: photo.id + suffix)
        try Package.verify(photo.asset, at: file)
        return file
    }

    func savePhoto(_ bytes: Data, mediaType: String = "image/jpeg", location: ConsultationExchange.Location,
                   project: IntegratedProject, meeting: ConsultationMeeting) throws {
        try requireEditable(meeting, in: project)
        guard project.entry.snapshot.rooms.contains(where: { $0.location == location }) else {
            throw Package.ManifestError("Choose a room before saving the photograph.")
        }
        guard Package.Asset.Role.photograph.accepts(mediaType), (1...Package.assetLimit).contains(bytes.count) else {
            throw Package.ManifestError("Choose a supported photograph no larger than 128 MiB.")
        }
        let folder = photoFolder(in: project, meeting: meeting)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let id = UUID().uuidString.lowercased()
        let url = folder.appending(path: id + "." + Package.Asset.fileExtension(for: mediaType))
        try bytes.write(to: url, options: .atomic)
        do {
            let room = project.entry.snapshot.rooms.first { $0.location == location }?.roomName ?? "Room"
            let asset = try Package.asset(id: id, title: room + " · site photograph", role: .photograph,
                                          mediaType: mediaType, file: url)
            let photo = Photo(metadata: .init(assetID: id, visitID: meeting.id, location: location, recordedAt: Date()),
                              asset: asset.asset)
            try JSONEncoder().encode(photo).write(to: folder.appending(path: id + ".json"), options: .atomic)
        } catch {
            try? FileManager.default.removeItem(at: url)
            throw error
        }
    }

    private func requireEditable(_ meeting: ConsultationMeeting, in project: IntegratedProject) throws {
        guard !recording.contains(project.entry.key), try matchesActive(meeting, in: project),
              !FileManager.default.fileExists(atPath: returnFolder(in: project).appending(path: meeting.id + ".csx").path) else {
            throw Package.ManifestError("This meeting is being recorded or is already closed.")
        }
    }

    private func matchesActive(_ meeting: ConsultationMeeting, in project: IntegratedProject) throws -> Bool {
        let active = try self.meeting(in: project)
        return active.id == meeting.id && active.basis == meeting.basis
            && meeting.basis == ConsultationMeeting.Basis(project.entry.source)
    }

    private func records<T: Decodable>(in folder: URL, as type: T.Type) throws -> [T] {
        do {
            return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
                .filter { $0.pathExtension == "json" }.sorted { $0.lastPathComponent < $1.lastPathComponent }
                .map { try JSONDecoder().decode(type, from: Data(contentsOf: $0)) }
        } catch CocoaError.fileReadNoSuchFile { return [] }
    }

    private func drawingURL(_ asset: Package.Asset, _ project: IntegratedProject, _ meeting: ConsultationMeeting) -> URL {
        meetingFolder(in: project, meeting: meeting).appending(path: "Ink").appending(path: safeKey(asset.id) + ".json")
    }

    private func safeKey(_ identifier: String) -> String {
        ConsultationExchange.digest(Data(identifier.utf8))
    }

    private func meetingFolder(in project: IntegratedProject, meeting: ConsultationMeeting) -> URL {
        root.appending(path: "Meetings").appending(path: project.entry.key).appending(path: meeting.id)
    }

    private func photoFolder(in project: IntegratedProject, meeting: ConsultationMeeting) -> URL {
        meetingFolder(in: project, meeting: meeting).appending(path: "Photos")
    }

    private func maintainStorage() {
        guard !maintained else { return }
        maintained = true
        let files = FileManager.default
        // Return Staging contains disposable scratch files only. At startup no writer exists.
        try? files.removeItem(at: root.appending(path: "Return Staging"))
        let cache = root.appending(path: "Issued Copies")
        let entries = (try? files.contentsOfDirectory(at: cache, includingPropertiesForKeys: [.contentModificationDateKey, .fileSizeKey])) ?? []
        let dated = entries.compactMap { url -> (URL, Date, Int)? in
            guard let values = try? url.resourceValues(forKeys: [.contentModificationDateKey, .fileSizeKey]),
                  let changed = values.contentModificationDate, let count = values.fileSize else { return nil }
            return (url, changed, count)
        }.sorted { $0.1 > $1.1 }
        var bytes = 0
        let cutoff = Date().addingTimeInterval(-30 * 24 * 3600)
        for (url, changed, count) in dated {
            bytes += count
            if changed < cutoff || bytes > 256 * 1024 * 1024 { try? files.removeItem(at: url) }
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

    func export(_ saved: Package.Verified, to folder: URL = IntegratedProjectCatalog.incomingFolder) throws -> URL {
        let approved = try Package.inspect(saved.file)
        guard approved.fingerprint == saved.fingerprint else {
            throw Package.ManifestError("The local visit history changed before export.")
        }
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

    func record(_ project: IntegratedProject, meeting: ConsultationMeeting, visitedAt: Date,
                receivedInbox: ReceivedScanReturns? = nil, receivedRevisionIDs: Set<String>? = nil) async throws {
        guard recording.insert(project.entry.key).inserted else {
            throw Package.ManifestError("A visit is already being recorded.")
        }
        defer { recording.remove(project.entry.key) }
        let prior = try returns(in: project)
        guard try matchesActive(meeting, in: project),
              !prior.contains(where: { $0.manifest.packageID == meeting.id }) else {
            throw Package.ManifestError("This meeting is recorded or belongs to a different issued revision. Reopen the project before recording.")
        }
        let workspace = project.workspace(for: meeting)
        let saved = try await drafts.read(for: workspace.id)
        let draft = try await drafts.recovery(for: workspace.id) ?? saved
        try draft.validate(for: workspace)
        let now = Date()
        let verified = try Package.inspect(project.entry.source.file)
        guard ConsultationMeeting.Basis(verified) == meeting.basis else {
            throw Package.ManifestError("The issued project bytes changed. The meeting was kept.")
        }
        let source = verified.manifest
        let documents = source.assets.filter { $0.role == .proposal || $0.role == .drawings }.map(\.id)
        let visit = try ProjectExchange.visit(draft, visitedAt: min(visitedAt, now), recordedAt: now,
                                              issued: documents, visitID: meeting.id, location: project.wireLocation)
        var inputs = try annotations(in: project, meeting: meeting)
        let photos = try photos(in: project, meeting: meeting)
        inputs += try photos.map { ($0.asset, try photoFile($0, project: project, meeting: meeting)) }
        if meeting.usesPreviousDraft {
            let recordedAssets = Set(prior.flatMap { $0.manifest.assets.map(\.id) })
            let issued = safeKey(source.projectRevisionID)
            let legacy = root.appending(path: "Annotations").appending(path: project.entry.key).appending(path: issued)
            let replaced = Set(inputs.compactMap { $0.asset.sourceRevisionID })
            inputs += try records(in: legacy, as: Package.Asset.self)
                .filter { !recordedAssets.contains($0.id) && !replaced.contains($0.sourceRevisionID ?? "") }
                .map { asset in
                    let file = legacy.appending(path: asset.id + ".pdf")
                    try Package.verify(asset, at: file)
                    return (asset, file)
                }
        }
        let recordedScanIDs = Set(prior.flatMap { $0.manifest.scans.map(\.revisionID) })
        let temp = root.appending(path: "Return Staging").appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        let captured = try await scanInputs(project, excluding: recordedScanIDs, staging: temp)
        var scans = captured.scans
        inputs += captured.assets
        if let receivedInbox {
            let approved = try await receivedInbox.acceptedScans(for: verified)
            var known = Dictionary(uniqueKeysWithValues: scans.map { ($0.revisionID, $0) })
            var assets = Dictionary(uniqueKeysWithValues: inputs.map { ($0.asset.id, $0.asset) })
            let chosen = approved.filter { receivedRevisionIDs?.contains($0.id) ?? true }
            if let receivedRevisionIDs, !receivedRevisionIDs.isSubset(of: chosen.map(\.id)) {
                throw Package.ManifestError("The approved scan inventory changed. Review this visit again.")
            }
            for room in chosen where !recordedScanIDs.contains(room.id) {
                if let found = known[room.id] {
                    guard found == room.scan, room.assets.allSatisfy({ assets[$0.id] == $0 }) else {
                        throw Package.ManifestError("A received scan conflicts with a local revision. The meeting was kept.")
                    }
                    continue
                }
                for asset in room.assets {
                    guard assets[asset.id] == nil else {
                        throw Package.ManifestError("A received scan reuses an attachment identifier. The meeting was kept.")
                    }
                    let file = temp.appending(path: UUID().uuidString)
                    try room.source.extract(asset: asset, to: file)
                    assets[asset.id] = asset
                    inputs.append((asset, file))
                }
                known[room.id] = room.scan
                scans.append(room.scan)
            }
        }
        try Package.validateScanLineages(prior.flatMap { $0.manifest.scans } + scans)
        guard draft != VisitDraft() || !inputs.isEmpty else {
            throw Package.ManifestError("Add meeting notes, a saved annotated copy, a photo or a new room scan before recording.")
        }
        let package = Package(direction: .visitReturn, packageID: meeting.id, createdAt: now,
                              project: source.project, projectRevisionID: source.projectRevisionID,
                              previousProjectRevisionID: nil, snapshot: nil, assets: inputs.map(\.asset), visits: [visit], scans: scans,
                              sitePhotos: photos.isEmpty ? nil : photos.map(\.metadata),
                              issuedFingerprint: project.entry.source.fingerprint)
        try package.validateReturn(against: source)
        let folder = returnFolder(in: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try package.write(folder.appending(path: package.packageID + ".csx"), inputs: inputs)
    }

    struct ScanHandoff: Identifiable, Sendable {
        let file: URL
        var id: URL { file }
        fileprivate let staging: URL

        /// Release only the temporary transfer, never the underlying archived scans.
        func discard() { try? FileManager.default.removeItem(at: staging) }
    }

    func prepareScanHandoff(_ project: IntegratedProject,
                            in temporary: URL = FileManager.default.temporaryDirectory) async throws -> ScanHandoff {
        let staging = temporary.appending(path: "Scan Handoff " + UUID().uuidString, directoryHint: .isDirectory)
        try Task.checkCancellation()
        try FileManager.default.createDirectory(at: staging, withIntermediateDirectories: false,
                                                attributes: [.posixPermissions: 0o700])
        do {
            let file = try await exportScans(project, to: staging)
            try Task.checkCancellation()
            return ScanHandoff(file: file, staging: staging)
        } catch {
            try? FileManager.default.removeItem(at: staging)
            throw error
        }
    }

    func exportScans(_ project: IntegratedProject, to folder: URL = IntegratedProjectCatalog.incomingFolder) async throws -> URL {
        let base = try Package.inspect(project.entry.source.file)
        guard base.fingerprint == project.entry.source.fingerprint else {
            throw Package.ManifestError("The issued project changed. Reopen it before exporting scans.")
        }
        let temp = root.appending(path: "Return Staging").appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        let captured = try await scanInputs(project, excluding: [], staging: temp)
        guard captured.scans.contains(where: { $0.format == .roomPlan }) else {
            throw Package.ManifestError("Capture a RoomPlan scan before exporting.")
        }
        let id = UUID().uuidString.lowercased()
        let package = Package(direction: .scanTransfer, packageID: id, createdAt: Date(),
                              project: base.manifest.project, projectRevisionID: base.manifest.projectRevisionID,
                              previousProjectRevisionID: nil, snapshot: nil, assets: captured.assets.map(\.asset),
                              visits: [], scans: captured.scans, issuedFingerprint: base.fingerprint)
        try package.validateReturn(against: base.manifest)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let target = folder.appending(path: "scans-" + id + ".csx")
        try package.write(target, inputs: captured.assets)
        return target
    }

    private func scanInputs(_ project: IntegratedProject, excluding excluded: Set<String>, staging: URL) async throws
        -> (scans: [Package.Scan], assets: [Package.Input]) {
        var scans: [Package.Scan] = []
        var inputs: [Package.Input] = []
        let library = scanLibrary(project)
        for room in project.entry.snapshot.rooms {
            let history = try await library.history(in: project.nativeLocation(room.location))
            if let damaged = history.recoveryRequiredAt { throw RoomScanImportError.damagedHistory(damaged) }
            guard let first = history.revisions.first else { continue }
            for revision in history.revisions {
                let id = revision.id.uuidString.lowercased()
                guard !excluded.contains(id) else { continue }
                let json: URL
                let usd: URL?
                switch revision.source {
                case .legacy(let data, _):
                    json = staging.appending(path: id + ".json")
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
                                   location: room.location, recordedAt: Date(timeIntervalSince1970: floor(revision.importedAt.timeIntervalSince1970)),
                                   format: usd == nil ? .legacy : .roomPlan, standing: .estimated,
                                   jsonAssetID: jsonID, usdzAssetID: modelID, captureSpace: revision.captureSpace))
            }
        }
        return (scans, inputs)
    }


    private func returnFolder(in project: IntegratedProject) -> URL {
        root.appending(path: "Visit History").appending(path: project.entry.key)
    }

}
