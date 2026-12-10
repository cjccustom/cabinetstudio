import CryptoKit
import Foundation

struct ConsultationExchange: Codable, Equatable, Sendable {
    static let formatName = "cabinet-studio.consultation"
    static let maxPackageBytes = 24 * 1024 * 1024
    static let maxAssetBytes = 12 * 1024 * 1024
    static let maxRecords = 512

    var format = Self.formatName
    var version = 1
    let packageID: String
    let createdAt: Date
    let project: ProjectID
    let documents: [IssuedDocument]
    let visits: [Visit]
    let scans: [Scan]

    struct ProjectID: Codable, Equatable, Hashable, Sendable {
        let authority: String
        let id: String
    }

    struct Location: Codable, Equatable, Hashable, Sendable {
        let propertyID: String
        let floorID: String
        let roomID: String
    }

    struct Context: Sendable {
        let project: ProjectID
        let locations: Set<Location>
    }

    struct Asset: Codable, Equatable, Sendable {
        let mediaType: String
        let byteCount: Int
        let sha256: String
        let bytes: Data

        init(_ bytes: Data, mediaType: String) {
            self.mediaType = mediaType
            byteCount = bytes.count
            sha256 = ConsultationExchange.digest(bytes)
            self.bytes = bytes
        }

        func validate(mediaType expected: String) throws {
            guard mediaType == expected, byteCount == bytes.count, (1...ConsultationExchange.maxAssetBytes).contains(byteCount),
                  sha256 == ConsultationExchange.digest(bytes) else {
                throw Invalid.package("An attachment has an invalid type, size or SHA-256 checksum.")
            }
            let valid: Bool
            switch expected {
            case "application/pdf": valid = bytes.starts(with: Data("%PDF-".utf8))
            case "application/json": valid = (try? JSONSerialization.jsonObject(with: bytes)) is [String: Any]
            case "model/vnd.usdz+zip": valid = bytes.starts(with: [0x50, 0x4b, 0x03, 0x04])
            default: valid = false
            }
            guard valid else { throw Invalid.package("An attachment does not match its declared media type.") }
        }
    }

    struct IssuedDocument: Codable, Equatable, Sendable {
        enum Kind: String, Codable, Sendable { case proposal, drawings }
        let documentID: String
        let revisionID: String
        let issuedAt: Date
        let kind: Kind
        let title: String
        let asset: Asset
    }

    struct Visit: Codable, Equatable, Sendable {
        let visitID: String
        let revisionID: String
        let previousRevisionID: String?
        let visitedAt: Date
        let recordedAt: Date
        let issuedDocumentRevisionIDs: [String]
        let discussion: String
        let decisions: String
        let selections: [Selection]
        let measurements: [Measurement]
        let utilities: [Utility]
        let followUps: [FollowUp]
    }

    struct Selection: Codable, Equatable, Sendable {
        enum Status: String, Codable, Sendable { case proposed, selected, deferred }
        let id: String
        let item: String
        let choice: String
        let status: Status
    }

    struct Measurement: Codable, Equatable, Sendable {
        enum Unit: String, Codable, Sendable { case inches = "in", millimeters = "mm" }
        enum Provenance: String, Codable, Sendable { case estimated, tapeVerified, laserVerified }
        let id: String
        let location: Location
        let label: String
        let value: Double
        let unit: Unit
        let provenance: Provenance
        var fieldObservation: FieldObservation? = nil

        var hasValidFieldObservation: Bool {
            // Older readers display the safe legacy standing even for a structured observation.
            fieldObservation.map { $0.isValid && provenance == .estimated } ?? true
        }

        var standingLabel: String {
            if let fieldObservation {
                switch fieldObservation.standing {
                case .manual: return "Manual · verification pending"
                case .verified: return fieldObservation.instrument == .tape ? "Tape verified" : "Laser verified"
                }
            }
            switch provenance {
            case .estimated: return "Estimated"
            case .tapeVerified: return "Tape (legacy)"
            case .laserVerified: return "Laser (legacy)"
            }
        }
    }

    struct Utility: Codable, Equatable, Sendable {
        enum Kind: String, Codable, Sendable { case electrical, plumbing, ventilation, gas, other }
        let id: String
        let location: Location
        let kind: Kind
        let description: String
    }

    struct FollowUp: Codable, Equatable, Sendable {
        let id: String
        let action: String
        let owner: String
        let completed: Bool
    }

    struct Scan: Codable, Equatable, Sendable {
        enum Format: String, Codable, Sendable { case roomPlan, legacy }
        enum Standing: String, Codable, Sendable { case estimated }
        let scanID: String
        let revisionID: String
        let previousRevisionID: String?
        let location: Location
        let recordedAt: Date
        let format: Format
        let standing: Standing
        let originalJSON: Asset
        let usdz: Asset?
    }

    enum Invalid: LocalizedError {
        case package(String)
        var errorDescription: String? {
            switch self { case .package(let detail): detail }
        }
    }

    static func readLocalFile(from url: URL, limit: Int = maxPackageBytes) throws -> Data {
        guard url.isFileURL,
              try url.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile == true else {
            throw CocoaError(.fileReadUnsupportedScheme)
        }
        let handle = try FileHandle(forReadingFrom: url)
        defer { try? handle.close() }
        var bytes = Data()
        while let chunk = try handle.read(upToCount: min(65_536, limit + 1 - bytes.count)), !chunk.isEmpty {
            bytes.append(chunk)
            guard bytes.count <= limit else { throw Invalid.package("A local file exceeds the exchange size limit.") }
        }
        return bytes
    }

    static func decode(_ bytes: Data) throws -> Self {
        guard !bytes.isEmpty, bytes.count <= maxPackageBytes else {
            throw Invalid.package("The package must be between 1 byte and 24 MiB.")
        }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        do {
            return try decoder.decode(Self.self, from: bytes)
        } catch {
            throw Invalid.package("The file does not match the consultation package format.")
        }
    }

    func encoded() throws -> Data {
        let bytes = try Self.encoder.encode(self)
        guard bytes.count <= Self.maxPackageBytes else { throw Invalid.package("The package is larger than 24 MiB.") }
        return bytes
    }

    static var encoder: JSONEncoder {
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.sortedKeys, .withoutEscapingSlashes]
        return encoder
    }

    static func digest(_ data: Data) -> String {
        SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
    }

    func validate(in context: Context) throws {
        guard format == Self.formatName, version == 1 else {
            throw Invalid.package("This consultation package version is unsupported.")
        }
        guard project == context.project else { throw Invalid.package("This package belongs to a different project.") }
        try Self.checkIDs([packageID, project.authority, project.id])
        guard !documents.isEmpty || !visits.isEmpty || !scans.isEmpty,
              documents.count + visits.count + scans.count <= Self.maxRecords else {
            throw Invalid.package("The package must contain between 1 and 512 records.")
        }
        try Self.uniqueIDs(documents.map(\.revisionID))
        try Self.uniqueIDs(visits.map(\.revisionID))
        try Self.uniqueIDs(scans.map(\.revisionID))
        for document in documents {
            try Self.checkIDs([document.documentID])
            try Self.checkText(document.title)
            try document.asset.validate(mediaType: "application/pdf")
        }
        for visit in visits {
            try Self.checkIDs([visit.visitID] + [visit.previousRevisionID].compactMap { $0 })
            try Self.uniqueIDs(visit.issuedDocumentRevisionIDs)
            guard visit.visitedAt <= visit.recordedAt else {
                throw Invalid.package("A visit date is later than the date it was recorded.")
            }
            guard visit.selections.count + visit.measurements.count + visit.utilities.count + visit.followUps.count <= Self.maxRecords else {
                throw Invalid.package("A visit has more than 512 entries.")
            }
            try Self.uniqueIDs(visit.selections.map(\.id) + visit.measurements.map(\.id)
                               + visit.utilities.map(\.id) + visit.followUps.map(\.id))
            try Self.checkText(visit.discussion, required: false)
            try Self.checkText(visit.decisions, required: false)
            for row in visit.selections {
                try Self.checkText(row.item)
                try Self.checkText(row.choice)
            }
            for row in visit.measurements {
                try Self.checkLocation(row.location, in: context)
                try Self.checkText(row.label)
                guard row.value.isFinite, row.value > 0 else {
                    throw Invalid.package("A measurement must have a positive, finite value.")
                }
                guard row.hasValidFieldObservation,
                      row.fieldObservation?.verifiedAt.map({ $0 <= visit.recordedAt }) != false else {
                    throw Invalid.package("A field observation has invalid verification details.")
                }
            }
            for row in visit.utilities {
                try Self.checkLocation(row.location, in: context)
                try Self.checkText(row.description)
            }
            for row in visit.followUps {
                try Self.checkText(row.action)
                try Self.checkText(row.owner, required: false)
            }
        }
        for scan in scans {
            try Self.checkIDs([scan.scanID] + [scan.previousRevisionID].compactMap { $0 })
            try Self.checkLocation(scan.location, in: context)
            try scan.originalJSON.validate(mediaType: "application/json")
            switch (scan.format, scan.usdz) {
            case (.legacy, nil): break
            case (.roomPlan, .some(let model)): try model.validate(mediaType: "model/vnd.usdz+zip")
            default: throw Invalid.package("A RoomPlan scan requires separate original JSON and USDZ assets.")
            }
        }
    }

    private static func checkLocation(_ location: Location, in context: Context) throws {
        try checkIDs([location.propertyID, location.floorID, location.roomID])
        guard context.locations.contains(location) else {
            throw Invalid.package("A property, floor or room does not match the selected project.")
        }
    }

    private static func checkText(_ value: String, required: Bool = true) throws {
        guard value.utf8.count <= 16_384,
              !required || !value.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            throw Invalid.package("A record contains empty required text or text larger than 16 KiB.")
        }
    }

    private static func uniqueIDs(_ ids: [String]) throws {
        try checkIDs(ids)
        guard Set(ids).count == ids.count else { throw Invalid.package("The package repeats a record identifier.") }
    }

    private static func checkIDs(_ ids: [String]) throws {
        for id in ids {
            guard (1...128).contains(id.utf8.count), id.utf8.allSatisfy({
                (48...57).contains($0) || (65...90).contains($0) || (97...122).contains($0) || [45, 46, 58, 95].contains($0)
            }) else {
                throw Invalid.package("A record contains an invalid identifier.")
            }
        }
    }
}
