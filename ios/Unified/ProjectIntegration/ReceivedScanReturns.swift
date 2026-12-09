import Darwin
import Foundation

/// Approved incoming packages are a read-only collection, separate from local meetings and captures.
actor ReceivedScanReturns {
    typealias Package = ProjectPackage
    typealias ProjectID = ConsultationExchange.ProjectID

    struct Room: Identifiable, Sendable {
        var id: String { scan.revisionID }
        let scan: Package.Scan
        let name: String
        let property: String
        let floor: String
        let assets: [Package.Asset]
        let source: Package.Verified
    }

    struct Preview: Identifiable, Sendable {
        var id: URL { source.file }
        let source: Package.Verified
        let rooms: [Room]
    }

    static let local = ReceivedScanReturns(root: ConsultationStorage.root.appending(path: "Received Scan Returns"),
                                          catalog: .local)
    private let root: URL
    private let catalog: IntegratedProjectCatalog
    private let manager = FileManager.default
    private var prunedOldPreviews = false
    private var staging: URL { root.appending(path: "Preview") }

    init(root: URL, catalog: IntegratedProjectCatalog) {
        self.root = root
        self.catalog = catalog
    }

    func preview(_ url: URL, for project: ProjectID) async throws -> Preview {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let incoming = try Package.inspect(url)
        try manager.createDirectory(at: staging, withIntermediateDirectories: true)
        if !prunedOldPreviews {
            prunedOldPreviews = true
            let expiration = Date().addingTimeInterval(-86_400)
            let files = try manager.contentsOfDirectory(at: staging, includingPropertiesForKeys: [.contentModificationDateKey])
            for file in files where file.pathExtension == "csx" {
                if let modified = try? file.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
                   modified < expiration {
                    try? manager.removeItem(at: file)
                }
            }
        }
        let pending = staging.appending(path: UUID().uuidString + ".csx")
        do {
            try manager.copyItem(at: url, to: pending)
            let staged = try Package.inspect(pending)
            guard staged.fingerprint == incoming.fingerprint else {
                throw Package.ManifestError("The scan return changed while it was being copied.")
            }
            let issued = try await catalog.issuedEntries(for: project)
            let rooms = try validate(staged, for: project, issued: issued)
            return Preview(source: staged, rooms: rooms)
        } catch {
            try? manager.removeItem(at: pending)
            throw error
        }
    }

    func dismiss(_ preview: Preview) {
        try? manager.removeItem(at: preview.source.file)
    }

    func approve(_ preview: Preview, for project: ProjectID) async throws {
        let issued = try await catalog.issuedEntries(for: project)
        let destination = approvedFolder(project)
        try manager.createDirectory(at: destination, withIntermediateDirectories: true)
        // No suspension between lock acquisition, conflict review, and publication.
        let fd = open(destination.appending(path: ".approval.lock").path, O_CREAT | O_RDWR, 0o600)
        guard fd >= 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        defer { close(fd) }
        guard flock(fd, LOCK_EX) == 0 else { throw POSIXError(POSIXErrorCode(rawValue: errno) ?? .EIO) }
        let staged = try Package.inspect(preview.source.file)
        guard staged.fingerprint == preview.source.fingerprint else {
            throw Package.ManifestError("The scan transfer changed after preview.")
        }
        _ = try validate(staged, for: project, issued: issued)
        try manager.moveItem(at: staged.file, to: destination.appending(path: staged.manifest.packageID + ".csx"))

    }

    func rooms(for project: ProjectID) async throws -> [Room] {
        let issued = try await catalog.issuedEntries(for: project)
        let rooms = try history(project).flatMap { source in
            scanRooms(source, base: try exactBase(source, issued: issued)).filter { $0.scan.format == .roomPlan }
        }
        return Dictionary(grouping: rooms, by: \.id).values.compactMap { copies in
            copies.first { $0.source.manifest.direction == .visitReturn } ?? copies.first
        }.sorted {
            if $0.scan.recordedAt == $1.scan.recordedAt { return $0.id < $1.id }
            return $0.scan.recordedAt > $1.scan.recordedAt
        }
    }

    private func validate(_ source: Package.Verified, for project: ProjectID,
                          issued: [IntegratedProjectCatalog.Entry]) throws -> [Room] {
        guard source.manifest.direction != .project, source.manifest.project == project else {
            throw Package.ManifestError("Choose a scan transfer or visit return for this project.")
        }
        let base = try exactBase(source, issued: issued)
        try source.manifest.validateReturn(against: base.manifest)
        let previous = try history(project)
        guard !previous.contains(where: { $0.manifest.packageID == source.manifest.packageID }) else {
            if previous.contains(where: { $0.fingerprint == source.fingerprint }) {
                throw Package.ManifestError("This scan return has already been imported.")
            }
            throw Package.ManifestError("This visit is already imported with different contents.")
        }
        let visits = source.manifest.visits.map(\.visitID)
        let earlierVisits = Set(previous.flatMap { $0.manifest.visits.map(\.visitID) })
        guard Set(visits).count == visits.count, earlierVisits.isDisjoint(with: visits) else {
            throw Package.ManifestError("A visit in this return has already been imported. Recorded visit amendments are not supported.")
        }
        let candidates = scanRooms(source, base: base)
        var revisions: [String: Room] = [:]
        for prior in previous {
            for room in scanRooms(prior, base: try exactBase(prior, issued: issued)) {
                revisions[room.id] = room
            }
        }
        if source.manifest.direction == .scanTransfer, candidates.allSatisfy({ revisions[$0.id] != nil }) {
            if candidates.allSatisfy({ revisions[$0.id]?.scan == $0.scan && revisions[$0.id]?.assets == $0.assets }) {
                throw Package.ManifestError("These scan revisions have already been imported.")
            }
        }
        for room in candidates {
            if let existing = revisions[room.id], existing.scan != room.scan || existing.assets != room.assets {
                throw Package.ManifestError("A scan revision already refers to different content.")
            }
            revisions[room.id] = room
        }
        for lineage in Dictionary(grouping: revisions.values, by: { $0.scan.scanID }).values {
            guard let first = lineage.first,
                  lineage.allSatisfy({ $0.scan.location == first.scan.location }) else {
                throw Package.ManifestError("A scan history cannot change rooms.")
            }
            let successors = Dictionary(grouping: lineage, by: { $0.scan.previousRevisionID })
            var next = successors[nil]
            var seen = Set<String>()
            while let step = next, step.count == 1, let room = step.first, seen.insert(room.id).inserted {
                next = successors[room.id]
            }
            guard seen.count == lineage.count else {
                throw Package.ManifestError("A scan history is incomplete or has conflicting revisions. Import the earlier return first.")
            }
        }
        let native = candidates.filter { $0.scan.format == .roomPlan }
        guard !native.isEmpty else { throw Package.ManifestError("This visit return contains no RoomPlan scans.") }
        return native
    }

    private func exactBase(_ source: Package.Verified, issued: [IntegratedProjectCatalog.Entry]) throws -> Package.Verified {
        guard let match = issued.first(where: {
            $0.source.manifest.projectRevisionID == source.manifest.projectRevisionID
                && $0.source.fingerprint == source.manifest.issuedFingerprint
        }) else {
            throw Package.ManifestError("Import the exact issued project revision before importing this scan return.")
        }
        return match.source
    }

    private func scanRooms(_ source: Package.Verified, base: Package.Verified) -> [Room] {
        let names = Dictionary(uniqueKeysWithValues: (base.manifest.snapshot?.rooms ?? []).map { ($0.location, $0) })
        let assets = Dictionary(uniqueKeysWithValues: source.manifest.assets.map { ($0.id, $0) })
        return source.manifest.scans.map { scan in
            let originals = [assets[scan.jsonAssetID], scan.usdzAssetID.flatMap { assets[$0] }].compactMap { $0 }
            let place = names[scan.location]
            return Room(scan: scan, name: place?.roomName ?? scan.location.roomID,
                        property: place?.propertyName ?? scan.location.propertyID,
                        floor: place?.floorName ?? scan.location.floorID,
                        assets: originals, source: source)
        }
    }

    private func approvedFolder(_ project: ProjectID) -> URL {
        root.appending(path: IntegratedProjectCatalog.key(for: project))
    }

    private func history(_ project: ProjectID) throws -> [Package.Verified] {
        let directory = approvedFolder(project)
        guard manager.fileExists(atPath: directory.path) else { return [] }
        return try manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)
            .filter { $0.pathExtension == "csx" }.sorted { $0.path < $1.path }
            .map { try Package.inspect($0, verifyAssets: false) }
    }
}
