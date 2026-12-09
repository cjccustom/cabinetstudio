import CryptoKit
import Foundation

/// These IDs come from the property catalog. Rescans reuse all three.
struct RoomScanLocation: Codable, Hashable, Sendable {
    let propertyID: UUID
    let floorID: UUID
    let roomID: UUID
}

struct RoomScanCoordinateSpace: Codable, Equatable, Sendable {
    enum Method: String, Codable, Sendable { case continuousARSession }
    enum Verification: String, Codable, Sendable { case continuousTrackingV1, delegateObservedV2 }
    let id: String
    let method: Method
    var verification: Verification? = nil
}

/// The origin is valid until the first loss of tracking or stale frame after qualification.
struct RoomScanContinuity {
    private(set) var qualified = false
    private(set) var invalidated = false
    private var frame: TimeInterval?
    private var lastAdvance: TimeInterval?
    private var previousNormal = false

    mutating func observe(timestamp: TimeInterval, normal: Bool, observedAt: TimeInterval) {
        guard !invalidated else { return }
        let advanced = frame.map { timestamp > $0 } ?? false
        if timestamp != frame {
            if let frame, qualified, timestamp < frame || timestamp - frame > 1.25 { invalidate() }
            self.frame = timestamp
            lastAdvance = observedAt
        }
        let fresh = lastAdvance.map { observedAt - $0 <= 0.75 } ?? false
        if qualified && (!normal || !fresh) { invalidate() }
        if normal && previousNormal && advanced && !invalidated { qualified = true }
        previousNormal = normal
    }

    mutating func invalidate() { invalidated = true }

    var verified: Bool { qualified && !invalidated }
}

/// Per-session latch. ARKit callbacks can arrive off the main actor or after a retry.
final class RoomScanTrackingFence: @unchecked Sendable {
    private let lock = NSLock()
    private var continuity = RoomScanContinuity()

    var verified: Bool { lock.withLock { continuity.verified } }
    var invalidated: Bool { lock.withLock { continuity.invalidated } }

    func observe(timestamp: TimeInterval, normal: Bool, observedAt: TimeInterval, ownsDelegate: Bool) {
        lock.withLock {
            guard ownsDelegate else { continuity.invalidate(); return }
            continuity.observe(timestamp: timestamp, normal: normal, observedAt: observedAt)
        }
    }

    func trackingLimited() {
        lock.withLock { if continuity.qualified { continuity.invalidate() } }
    }

    func interrupt() {
        lock.withLock { continuity.invalidate() }
    }
}

struct RoomScanRevision {
    enum Source {
        case legacy(originalFile: Data, scan: LegacyRoomScan)
        case roomPlan(geometry: RoomPlanGeometry, capturedRoom: URL, usdz: URL)
    }

    let id: UUID
    let location: RoomScanLocation
    let revision: Int
    let supersedes: UUID?
    let importedAt: Date
    let source: Source
    var captureSpace: RoomScanCoordinateSpace? = nil

    var title: String {
        switch source {
        case .legacy(_, let scan): scan.name
        case .roomPlan: "RoomPlan capture"
        }
    }

    var legacyScan: LegacyRoomScan? {
        guard case .legacy(_, let scan) = source else { return nil }
        return scan
    }

    var originalLegacyFile: Data? {
        guard case .legacy(let bytes, _) = source else { return nil }
        return bytes
    }
}

struct RoomScanHistory {
    let revisions: [RoomScanRevision]
    /// The first damaged or missing revision. The valid prefix is still usable for review.
    let recoveryRequiredAt: String?
}

/// A local append-only archive. The application supplies a private Application Support directory.
actor RoomScanArchive {
    private struct Assets: Codable {
        let geometry: RoomPlanGeometry
        let captureSHA256: Data
        let modelSHA256: Data
        var captureSpace: RoomScanCoordinateSpace? = nil

        static let captureName = "captured-room.json"
        static let modelName = "room.usdz"
    }

    // Schema 1 keeps its inline legacy payload. Schema 2 references two separate RoomPlan assets.
    private struct Record: Codable {
        let schema: Int
        let id: UUID
        let location: RoomScanLocation
        let revision: Int
        let supersedes: UUID?
        let importedAt: Date
        let originalFile: Data?
        let sourceSHA256: Data?
        let assets: Assets?

        func read(in folder: URL) throws -> RoomScanRevision {
            let source: RoomScanRevision.Source
            switch schema {
            case 1:
                guard let originalFile, assets == nil, sourceSHA256 == RoomScanArchive.digest(originalFile) else {
                    throw RoomScanImportError.unsupportedFormat
                }
                source = .legacy(originalFile: originalFile, scan: try LegacyRoomScan.read(originalFile))
            case 2:
                guard let assets, originalFile == nil, sourceSHA256 == nil else {
                    throw RoomScanImportError.unsupportedFormat
                }
                let directory = RoomScanArchive.assetDirectory(in: folder, id: id)
                let capture = directory.appendingPathComponent(Assets.captureName)
                let model = directory.appendingPathComponent(Assets.modelName)
                guard try RoomScanArchive.digest(contentsOf: capture) == assets.captureSHA256,
                      try RoomScanArchive.digest(contentsOf: model) == assets.modelSHA256 else {
                    throw RoomScanImportError.unsupportedFormat
                }
                try assets.geometry.validate()
                source = .roomPlan(geometry: assets.geometry, capturedRoom: capture, usdz: model)
            default:
                throw RoomScanImportError.unsupportedFormat
            }
            return RoomScanRevision(id: id, location: location, revision: revision, supersedes: supersedes,
                                    importedAt: importedAt, source: source, captureSpace: assets?.captureSpace)
        }
    }

    private let root: URL
    private let files = FileManager.default

    init(root: URL) {
        self.root = root
    }

    func importLegacy(_ bytes: Data, into location: RoomScanLocation, at date: Date = Date()) throws -> RoomScanRevision {
        let revisions = try availableHistory(for: location)
        if let prior = revisions.first(where: { $0.originalLegacyFile == bytes }) {
            return prior
        }
        let record = Record(schema: 1, id: UUID(), location: location, revision: revisions.count + 1,
                            supersedes: revisions.last?.id, importedAt: date, originalFile: bytes,
                            sourceSHA256: Self.digest(bytes), assets: nil)
        return try publish(record)
    }

    func saveRoomPlan(_ capture: Data, model: Data, geometry: RoomPlanGeometry,
                      into location: RoomScanLocation, at date: Date = Date(),
                      captureSpace: RoomScanCoordinateSpace? = nil) throws -> RoomScanRevision {
        try geometry.validate()
        guard !capture.isEmpty, !model.isEmpty else { throw RoomScanImportError.incompleteCapture }
        let revisions = try availableHistory(for: location)
        let assets = Assets(geometry: geometry, captureSHA256: Self.digest(capture), modelSHA256: Self.digest(model),
                            captureSpace: captureSpace)
        let record = Record(schema: 2, id: UUID(), location: location, revision: revisions.count + 1,
                            supersedes: revisions.last?.id, importedAt: date, originalFile: nil,
                            sourceSHA256: nil, assets: assets)

        let folder = Self.assetDirectory(in: directory(for: location), id: record.id)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        do {
            try capture.write(to: folder.appendingPathComponent(Assets.captureName))
            try model.write(to: folder.appendingPathComponent(Assets.modelName))
            return try publish(record)
        } catch {
            try? files.removeItem(at: folder)
            throw error
        }
    }

    func history(for location: RoomScanLocation) throws -> RoomScanHistory {
        let folder = directory(for: location)
        let contents: [URL]
        do {
            contents = try files.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil)
        } catch let error as CocoaError where error.code == .fileReadNoSuchFile {
            return RoomScanHistory(revisions: [], recoveryRequiredAt: nil)
        }

        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .millisecondsSince1970
        let snapshots = contents.filter { $0.pathExtension == "json" }.sorted {
            $0.lastPathComponent < $1.lastPathComponent
        }
        var valid: [RoomScanRevision] = []
        for file in snapshots {
            let expected = valid.count + 1
            let previous = valid.last?.id
            guard file.lastPathComponent == filename(expected),
                  let record = try? decoder.decode(Record.self, from: Data(contentsOf: file)),
                  record.revision == expected, record.location == location, record.supersedes == previous,
                  !valid.contains(where: { $0.id == record.id }),
                  let captured = try? record.read(in: folder) else {
                return RoomScanHistory(revisions: valid, recoveryRequiredAt: filename(expected))
            }
            valid.append(captured)
        }
        return RoomScanHistory(revisions: valid, recoveryRequiredAt: nil)
    }

    private func availableHistory(for location: RoomScanLocation) throws -> [RoomScanRevision] {
        let history = try history(for: location)
        if let damaged = history.recoveryRequiredAt { throw RoomScanImportError.damagedHistory(damaged) }
        return history.revisions
    }

    private func publish(_ record: Record) throws -> RoomScanRevision {
        let folder = directory(for: record.location)
        let revision = try record.read(in: folder)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        let temporary = folder.appendingPathComponent(UUID().uuidString + ".pending")
        defer { try? files.removeItem(at: temporary) }

        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        try encoder.encode(record).write(to: temporary)
        // Only link after the payload is present. A concurrent writer cannot overwrite a revision.
        try files.linkItem(at: temporary, to: folder.appendingPathComponent(filename(record.revision)))
        return revision
    }

    private func directory(for location: RoomScanLocation) -> URL {
        root.appendingPathComponent(location.roomID.uuidString, isDirectory: true)
    }

    private static func assetDirectory(in room: URL, id: UUID) -> URL {
        room.appendingPathComponent("Assets", isDirectory: true).appendingPathComponent(id.uuidString, isDirectory: true)
    }

    private static func digest(_ bytes: Data) -> Data {
        Data(SHA256.hash(data: bytes))
    }

    private static func digest(contentsOf file: URL) throws -> Data {
        digest(try Data(contentsOf: file, options: .mappedIfSafe))
    }

    private func filename(_ revision: Int) -> String {
        String(format: "%012lld.json", Int64(revision))
    }
}
