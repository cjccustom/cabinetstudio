import CryptoKit
import Foundation

struct ProjectPackage: Codable, Equatable, Sendable {
    static let magic = Data("CSX2\n".utf8)
    static let manifestLimit = 2 * 1024 * 1024
    static let assetLimit = 128 * 1024 * 1024
    static let fileLimit = 512 * 1024 * 1024
    static let fileExtension = "csx"

    enum Direction: String, Codable, Sendable { case project, visitReturn, scanTransfer }

    var format = "cabinet-studio.project-exchange"
    var version = 2
    let direction: Direction
    let packageID: String
    let createdAt: Date
    let project: ConsultationExchange.ProjectID
    let projectRevisionID: String
    let previousProjectRevisionID: String?
    let snapshot: Snapshot?
    let assets: [Asset]
    let visits: [ConsultationExchange.Visit]
    let scans: [Scan]
    var sitePhotos: [SitePhoto]? = nil
    var issuedFingerprint: String? = nil

    struct Snapshot: Codable, Equatable, Sendable {
        struct Customer: Codable, Equatable, Sendable {
            let name: String
            let email: String?
            let phone: String?
        }

        struct Room: Codable, Equatable, Sendable {
            let location: ConsultationExchange.Location
            let propertyName: String
            let floorName: String
            let roomName: String
            var retired: Bool? = nil
        }

        let name: String
        let scope: String
        let phase: String
        let customer: Customer
        let rooms: [Room]
    }

    struct Asset: Codable, Equatable, Sendable, Identifiable {
        enum Role: String, Codable, Sendable {
            case proposal, drawings, rendering, photograph, annotatedPDF, scanJSON, scanUSDZ

            var title: String {
                switch self {
                case .proposal: "Issued proposal"
                case .drawings: "Drawings"
                case .rendering: "Rendering"
                case .photograph: "Photograph"
                case .annotatedPDF: "Annotated copy"
                case .scanJSON: "Original scan JSON"
                case .scanUSDZ: "Original USDZ"
                }
            }

            func accepts(_ type: String) -> Bool {
                switch self {
                case .proposal, .drawings, .annotatedPDF: type == "application/pdf"
                case .rendering: ["image/jpeg", "image/png"].contains(type)
                case .photograph: ["image/jpeg", "image/png", "image/heic", "image/heif"].contains(type)
                case .scanJSON: type == "application/json"
                case .scanUSDZ: type == "model/vnd.usdz+zip"
                }
            }
        }
        static func fileExtension(for mediaType: String) -> String {
            switch mediaType {
            case "application/pdf": "pdf"
            case "image/png": "png"
            case "image/heic": "heic"
            case "image/heif": "heif"
            case "application/json": "json"
            case "model/vnd.usdz+zip": "usdz"
            default: "jpg"
            }
        }

        let id: String
        let title: String
        let role: Role
        let mediaType: String
        let byteCount: Int
        let sha256: String
        let sourceRevisionID: String?
    }

    struct SitePhoto: Codable, Equatable, Sendable, Identifiable {
        var id: String { assetID }
        let assetID: String
        let visitID: String
        let location: ConsultationExchange.Location
        let recordedAt: Date
    }

    typealias CaptureSpace = RoomScanCoordinateSpace

    struct Scan: Codable, Equatable, Sendable {
        let scanID: String
        let revisionID: String
        let previousRevisionID: String?
        let location: ConsultationExchange.Location
        let recordedAt: Date
        let format: ConsultationExchange.Scan.Format
        let standing: ConsultationExchange.Scan.Standing
        let jsonAssetID: String
        let usdzAssetID: String?
        var captureSpace: CaptureSpace? = nil
    }

    /// Only explicit common origins can qualify. Floor names and capture times do not establish alignment.
    static func sharedCoordinateGroups(in scans: [Scan]) -> [[Scan]] {
        let declared = scans.filter { $0.format == .roomPlan && $0.captureSpace?.verification != nil }
        let bySpace = Dictionary(grouping: declared) { scan in
            sharedReviewGroup(space: scan.captureSpace!, floorID: scan.location.floorID)
        }
        return bySpace.keys.sorted().compactMap { id in
            guard let members = bySpace[id], Set(members.map(\.revisionID)).count == members.count,
                  Set(members.map(\.location.propertyID)).count == 1 else { return nil }
            let superseded = Set(members.compactMap(\.previousRevisionID))
            let heads = members.filter { !superseded.contains($0.revisionID) }
            guard heads.count > 1, Set(heads.map(\.location.roomID)).count == heads.count else { return nil }
            return heads.sorted { $0.revisionID < $1.revisionID }
        }
    }

    static func validateScanLineages(_ scans: [Scan]) throws {
        var unique: [String: Scan] = [:]
        for scan in scans {
            if let known = unique[scan.revisionID], known != scan {
                throw ManifestError("A scan revision already refers to different content.")
            }
            unique[scan.revisionID] = scan
        }
        for lineage in Dictionary(grouping: unique.values, by: \.scanID).values {
            guard Set(lineage.map(\.location)).count == 1 else {
                throw ManifestError("A scan history cannot change rooms.")
            }
            let successors = Dictionary(grouping: lineage, by: \.previousRevisionID)
            var next = successors[nil]
            var seen = Set<String>()
            while let step = next, step.count == 1, let scan = step.first, seen.insert(scan.revisionID).inserted {
                next = successors[scan.revisionID]
            }
            guard seen.count == lineage.count else {
                throw ManifestError("A scan history is incomplete or conflicting. Import the earlier capture first.")
            }
        }
    }

    static func sharedReviewGroup(space: CaptureSpace, floorID: String) -> String {
        space.verification == .delegateObservedV2 ? space.id : space.id + "/" + floorID
    }

    struct ManifestError: LocalizedError {
        let reason: String
        init(_ reason: String) { self.reason = reason }
        var errorDescription: String? { reason }
    }

    typealias Input = (asset: Asset, file: URL)

    struct Verified: Sendable {
        let manifest: ProjectPackage
        let file: URL
        let fingerprint: String
        fileprivate let offsets: [String: UInt64]

        func extract(asset: Asset, to destination: URL) throws {
            guard let offset = offsets[asset.id], manifest.assets.contains(asset) else {
                throw ManifestError("The selected file is outside this package.")
            }
            let reader = try FileHandle(forReadingFrom: file)
            defer { try? reader.close() }
            try reader.seek(toOffset: offset)
            try ProjectPackage.writeNew(destination) { writer in
                try ProjectPackage.transfer(reader, bytes: asset.byteCount, to: writer, expected: asset.sha256)
            }
        }
    }

    static func inspect(_ url: URL, verifyAssets: Bool = true) throws -> Verified {
        let values = try url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard url.isFileURL, values.isRegularFile == true, values.isSymbolicLink != true,
              let size = values.fileSize, size <= fileLimit else {
            throw ManifestError("Choose a regular package file no larger than 512 MiB.")
        }
        let reader = try FileHandle(forReadingFrom: url)
        defer { try? reader.close() }
        guard try read(reader, bytes: magic.count) == magic,
              let header = String(data: try read(reader, bytes: 9), encoding: .ascii), header.last == "\n",
              header.prefix(8).utf8.allSatisfy({ (48...57).contains($0) || (97...102).contains($0) }),
              let count = Int(header.prefix(8), radix: 16), (1...manifestLimit).contains(count) else {
            throw ManifestError("This file has an invalid project package header.")
        }
        let json = try read(reader, bytes: count)
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        let manifest = try decoder.decode(Self.self, from: json)
        try manifest.validate()
        guard size == magic.count + 9 + count + manifest.assets.reduce(0, { $0 + $1.byteCount }) else {
            throw ManifestError("The package length does not match its manifest.")
        }
        var offsets: [String: UInt64] = [:]
        for asset in manifest.assets {
            let offset = try reader.offset()
            offsets[asset.id] = offset
            if verifyAssets {
                try transfer(reader, bytes: asset.byteCount, to: nil, expected: asset.sha256)
            } else {
                try reader.seek(toOffset: offset + UInt64(asset.byteCount))
            }
        }
        return Verified(manifest: manifest, file: url, fingerprint: ConsultationExchange.digest(json), offsets: offsets)
    }

    static func asset(id: String, title: String, role: Asset.Role, mediaType: String,
                      sourceRevisionID: String? = nil, file: URL) throws -> Input {
        let values = try file.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey, .fileSizeKey])
        guard values.isRegularFile == true, values.isSymbolicLink != true, let count = values.fileSize,
              (1...assetLimit).contains(count) else {
            throw ManifestError("An attachment exceeds 128 MiB or is unavailable.")
        }
        let reader = try FileHandle(forReadingFrom: file)
        defer { try? reader.close() }
        let hash = try transfer(reader, bytes: count, to: nil)
        return (.init(id: id, title: title, role: role, mediaType: mediaType, byteCount: count,
                      sha256: hash, sourceRevisionID: sourceRevisionID), file)
    }

    static func verify(_ asset: Asset, at file: URL) throws {
        let actual = try Self.asset(id: asset.id, title: asset.title, role: asset.role,
                                    mediaType: asset.mediaType, sourceRevisionID: asset.sourceRevisionID, file: file)
        guard actual.asset == asset else { throw ManifestError("An attachment failed SHA-256 verification.") }
    }

    func write(_ url: URL, inputs: [Input]) throws {
        try validate()
        let json = try ConsultationExchange.encoder.encode(self)
        guard json.count <= Self.manifestLimit, inputs.map(\.asset) == assets,
              Self.magic.count + 9 + json.count + assets.reduce(0, { $0 + $1.byteCount }) <= Self.fileLimit else {
            throw ManifestError("The manifest or its attachments exceed package limits.")
        }
        try Self.writeNew(url) { writer in
            try writer.write(contentsOf: Self.magic)
            try writer.write(contentsOf: Data(String(format: "%08x\n", json.count).utf8))
            try writer.write(contentsOf: json)
            for input in inputs {
                let reader = try FileHandle(forReadingFrom: input.file)
                defer { try? reader.close() }
                try Self.transfer(reader, bytes: input.asset.byteCount, to: writer, expected: input.asset.sha256)
                guard (try reader.read(upToCount: 1) ?? Data()).isEmpty else {
                    throw ManifestError("An attachment changed while the package was written.")
                }
            }
        }
    }

    private static func writeNew(_ url: URL, operation: (FileHandle) throws -> Void) throws {
        let pending = url.deletingLastPathComponent().appending(path: ".pending-" + UUID().uuidString)
        try Data().write(to: pending, options: .withoutOverwriting)
        defer { try? FileManager.default.removeItem(at: pending) }
        let writer = try FileHandle(forWritingTo: pending)
        defer { try? writer.close() }
        try operation(writer)
        try writer.close()
        try FileManager.default.moveItem(at: pending, to: url)
    }

    private static func read(_ handle: FileHandle, bytes: Int) throws -> Data {
        var data = Data()
        while data.count < bytes {
            guard let next = try handle.read(upToCount: bytes - data.count), !next.isEmpty else {
                throw ManifestError("The package ended before its declared content length.")
            }
            data.append(next)
        }
        return data
    }

    @discardableResult
    private static func transfer(_ source: FileHandle, bytes: Int, to target: FileHandle?,
                                 expected: String? = nil) throws -> String {
        var remaining = bytes
        var sha = SHA256()
        while remaining > 0 {
            let part = try read(source, bytes: min(remaining, 256 * 1024))
            sha.update(data: part)
            try target?.write(contentsOf: part)
            remaining -= part.count
        }
        let hash = sha.finalize().map { String(format: "%02x", $0) }.joined()
        if let expected, hash != expected { throw ManifestError("An attachment failed SHA-256 verification.") }
        return hash
    }

    func validate() throws {
        guard format == "cabinet-studio.project-exchange", version == 2,
              assets.count <= 512, scans.count <= 512, visits.count <= 512, (sitePhotos?.count ?? 0) <= 512 else {
            throw ManifestError("Unsupported package format, version or record count.")
        }
        try Self.checkIDs([project.authority, project.id, packageID, projectRevisionID] + [previousProjectRevisionID].compactMap { $0 })
        try Self.unique(assets.map(\.id))
        for asset in assets {
            try Self.checkText(asset.title)
            guard asset.role.accepts(asset.mediaType), (1...Self.assetLimit).contains(asset.byteCount),
                  asset.sha256.count == 64, asset.sha256.utf8.allSatisfy({
                      (48...57).contains($0) || (97...102).contains($0)
                  }), (asset.role == .annotatedPDF) == (asset.sourceRevisionID != nil) else {
                throw ManifestError("Invalid attachment metadata or source revision.")
            }
            try Self.checkIDs([asset.sourceRevisionID].compactMap { $0 })
        }
        switch direction {
        case .project:
            guard let snapshot, visits.isEmpty, scans.isEmpty, sitePhotos?.isEmpty != false, issuedFingerprint == nil,
                  assets.contains(where: { $0.role == .proposal }),
                  assets.allSatisfy({ [.proposal, .drawings, .rendering, .photograph].contains($0.role) }),
                  previousProjectRevisionID != projectRevisionID,
                  (1...512).contains(snapshot.rooms.count) else {
                throw ManifestError("A project needs an issued proposal, a location catalog and a valid predecessor.")
            }
            for text in [snapshot.name, snapshot.customer.name] { try Self.checkText(text) }
            for text in [snapshot.scope, snapshot.phase, snapshot.customer.email ?? "", snapshot.customer.phone ?? ""] {
                try Self.checkText(text, required: false)
            }
            if snapshot.rooms.contains(where: { $0.retired == true }) {
                let active = snapshot.rooms.filter { $0.retired != true }.map(\.location.roomID)
                guard Set(active).count == active.count,
                      snapshot.rooms.allSatisfy({ active.contains($0.location.roomID) }) else {
                    throw ManifestError("A historical room location must have exactly one active location.")
                }
            }
            var known = Set<ConsultationExchange.Location>()
            var properties: [String: String] = [:]
            var floors: [[String]: String] = [:]
            for room in snapshot.rooms {
                let location = room.location
                try Self.checkLocation(location)
                for text in [room.propertyName, room.floorName, room.roomName] { try Self.checkText(text) }
                let floor = [location.propertyID, location.floorID]
                guard known.insert(location).inserted,
                      properties.updateValue(room.propertyName, forKey: location.propertyID).map({ $0 == room.propertyName }) ?? true,
                      floors.updateValue(room.floorName, forKey: floor).map({ $0 == room.floorName }) ?? true else {
                    throw ManifestError("The project repeats a location or labels one ID inconsistently.")
                }
            }
        case .visitReturn, .scanTransfer:
            let isTransfer = direction == .scanTransfer
            let allowed: Set<Asset.Role> = isTransfer ? [.scanJSON, .scanUSDZ] : [.annotatedPDF, .scanJSON, .scanUSDZ, .photograph]
            guard snapshot == nil, previousProjectRevisionID == nil, assets.allSatisfy({ allowed.contains($0.role) }),
                  isTransfer ? (visits.isEmpty && issuedFingerprint != nil && scans.contains { $0.format == .roomPlan })
                             : !visits.isEmpty else {
                throw ManifestError("Invalid visit return or scan-only transfer.")
            }
            if let issuedFingerprint {
                guard issuedFingerprint.utf8.count == 64, issuedFingerprint.utf8.allSatisfy({
                    (48...57).contains($0) || (97...102).contains($0)
                }) else { throw ManifestError("The issued package fingerprint is invalid.") }
            }
            guard visits.allSatisfy({ visit in
                visit.measurements.allSatisfy { row in
                    row.hasValidFieldObservation && row.fieldObservation?.verifiedAt.map({ $0 <= visit.recordedAt }) != false
                }
            }) else { throw ManifestError("A field observation has invalid verification details.") }
            try Self.unique(scans.map(\.revisionID))
            let roles = Dictionary(uniqueKeysWithValues: assets.map { ($0.id, $0.role) })
            let photos = sitePhotos ?? []
            try Self.unique(photos.map(\.assetID))
            let visitIDs = Set(visits.map(\.visitID))
            guard Set(photos.map(\.assetID)) == Set(assets.filter { $0.role == .photograph }.map(\.id)),
                  photos.allSatisfy({ visitIDs.contains($0.visitID) }) else {
                throw ManifestError("Each site photograph must belong to one visit.")
            }
            for photo in photos { try Self.checkLocation(photo.location) }
            let referenced = scans.flatMap { [$0.jsonAssetID] + [$0.usdzAssetID].compactMap { $0 } }
            try Self.unique(referenced)
            guard Set(referenced) == Set(assets.filter({ $0.role == .scanJSON || $0.role == .scanUSDZ }).map(\.id)) else {
                throw ManifestError("Scan attachments must belong to exactly one scan revision.")
            }
            for scan in scans {
                try Self.checkIDs([scan.scanID] + [scan.previousRevisionID].compactMap { $0 })
                try Self.checkLocation(scan.location)
                if let space = scan.captureSpace {
                    try Self.checkIDs([space.id])
                    guard scan.format == .roomPlan else {
                        throw ManifestError("Only RoomPlan scans can declare an AR coordinate space.")
                    }
                }
                guard roles[scan.jsonAssetID] == .scanJSON, scan.previousRevisionID != scan.revisionID,
                      scan.format == .legacy ? scan.usdzAssetID == nil : scan.usdzAssetID.flatMap({ roles[$0] }) == .scanUSDZ else {
                    throw ManifestError("A scan has an invalid predecessor or original asset reference.")
                }
            }
        }
    }

    func validateReturn(against source: ProjectPackage) throws {
        try validate()
        guard direction != .project, source.direction == .project, let snapshot = source.snapshot,
              project == source.project, projectRevisionID == source.projectRevisionID else {
            throw ManifestError("This visit return belongs to another issued project revision.")
        }
        let locations = Set(snapshot.rooms.map(\.location))
        let issued = Set(source.assets.filter { $0.role == .proposal || $0.role == .drawings }.map(\.id))
        let annotatable = issued.union(source.assets.filter { $0.role == .rendering }.map(\.id))
        let envelope = ConsultationExchange(packageID: packageID, createdAt: createdAt, project: project,
                                            documents: [], visits: visits, scans: [])
        if direction == .visitReturn {
            try envelope.validate(in: .init(project: project, locations: locations))
        }
        guard visits.allSatisfy({ Set($0.issuedDocumentRevisionIDs).isSubset(of: issued) }),
              scans.allSatisfy({ locations.contains($0.location) }),
              (sitePhotos ?? []).allSatisfy({ locations.contains($0.location) }),
              assets.filter({ $0.role == .annotatedPDF }).allSatisfy({ $0.sourceRevisionID.map(annotatable.contains) == true }) else {
            throw ManifestError("An entry refers to an unknown room or issued document.")
        }
    }

    private static func checkLocation(_ location: ConsultationExchange.Location) throws {
        try checkIDs([location.propertyID, location.floorID, location.roomID])
    }

    private static func checkText(_ text: String, required: Bool = true) throws {
        guard text.utf8.count <= 16_384,
              !required || !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw ManifestError("A required field is empty or larger than 16 KiB.")
        }
    }

    private static func unique(_ ids: [String]) throws {
        try checkIDs(ids)
        guard Set(ids).count == ids.count else { throw ManifestError("The package repeats a record identifier.") }
    }

    private static func checkIDs(_ ids: [String]) throws {
        for id in ids where !(1...128).contains(id.utf8.count) || !id.utf8.allSatisfy({
            (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0)
                || [45, 46, 58, 95].contains($0)
        }) {
            throw ManifestError("A package identifier contains unsupported characters.")
        }
    }
}
