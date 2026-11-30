import CryptoKit
import Foundation

/// These IDs come from the property catalog. Rescans reuse all three.
struct RoomScanLocation: Codable, Equatable {
    let propertyID: UUID
    let floorID: UUID
    let roomID: UUID
}

struct RoomScanRevision {
    let id: UUID
    let location: RoomScanLocation
    let revision: Int
    let supersedes: UUID?
    let importedAt: Date
    let originalFile: Data
    let scan: LegacyRoomScan
}

struct RoomScanHistory {
    let revisions: [RoomScanRevision]
    /// The first damaged or missing revision. The valid prefix is still usable for review.
    let recoveryRequiredAt: String?
}

/// A local append-only archive. The application supplies a private Application Support directory.
/// No catalog, network connection, or RoomPlan session is needed to import a legacy file.
actor RoomScanArchive {
    private struct Record: Codable {
        var schema = 1
        let id: UUID
        let location: RoomScanLocation
        let revision: Int
        let supersedes: UUID?
        let importedAt: Date
        let originalFile: Data
        let sourceSHA256: Data

        func read() throws -> RoomScanRevision {
            guard schema == 1, sourceSHA256 == Data(SHA256.hash(data: originalFile)) else {
                throw RoomScanImportError.unsupportedFormat
            }
            return RoomScanRevision(id: id, location: location, revision: revision, supersedes: supersedes,
                                    importedAt: importedAt, originalFile: originalFile,
                                    scan: try LegacyRoomScan.read(originalFile))
        }
    }

    private let root: URL
    private let files = FileManager.default

    init(root: URL) {
        self.root = root
    }

    func importLegacy(_ bytes: Data, into location: RoomScanLocation, at date: Date = Date()) throws -> RoomScanRevision {
        let history = try history(for: location)
        if let damaged = history.recoveryRequiredAt {
            throw RoomScanImportError.damagedHistory(damaged)
        }
        if let prior = history.revisions.first(where: { $0.originalFile == bytes }) {
            return prior
        }
        let previous = history.revisions.last
        let record = Record(id: UUID(), location: location, revision: (previous?.revision ?? 0) + 1,
                            supersedes: previous?.id, importedAt: date,
                            originalFile: bytes, sourceSHA256: Data(SHA256.hash(data: bytes)))
        let captured = try record.read()
        let folder = directory(for: location)
        try files.createDirectory(at: folder, withIntermediateDirectories: true)
        let temporary = folder.appendingPathComponent(UUID().uuidString + ".pending")
        defer { try? files.removeItem(at: temporary) }

        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .millisecondsSince1970
        try encoder.encode(record).write(to: temporary)
        // Publish in one step on the same volume. A concurrent writer cannot overwrite a revision.
        try files.linkItem(at: temporary, to: folder.appendingPathComponent(filename(record.revision)))
        return captured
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
                  let captured = try? record.read() else {
                return RoomScanHistory(revisions: valid, recoveryRequiredAt: filename(expected))
            }
            valid.append(captured)
        }
        return RoomScanHistory(revisions: valid, recoveryRequiredAt: nil)
    }

    private func directory(for location: RoomScanLocation) -> URL {
        root.appendingPathComponent(location.roomID.uuidString, isDirectory: true)
    }

    private func filename(_ revision: Int) -> String {
        String(format: "%012lld.json", Int64(revision))
    }
}
