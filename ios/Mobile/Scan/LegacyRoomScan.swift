import Foundation

/// The original CJC Room Scan projection. Locations are x/z in plan and x/y/z for openings.
struct LegacyRoomScan: Decodable {
    struct Wall: Decodable, Equatable {
        let id: String
        let start: [Double]
        let end: [Double]
        let length: Double
        let height: Double
    }

    struct Opening: Decodable, Equatable {
        enum Kind: String, Decodable { case door, window, opening }
        let id: String
        let kind: Kind
        let wall: String?
        let center: [Double]
        let width: Double
        let height: Double
        let sill: Double
    }

    struct Corner: Decodable, Equatable {
        let walls: [String]
        let at: [Double]
        let angle: Double
        let outOver24: Double
    }

    struct EnteredMeasurement: Decodable, Equatable {
        let id: String
        let what: String
        let size: String
        let note: String?

        var standing: RoomMeasurementStanding { .needsVerification }
    }

    let app: String
    let version: Int
    let name: String
    let scannedAt: String
    let units: String
    let ceilingHeight: Double
    let walls: [Wall]
    let openings: [Opening]
    let corners: [Corner]?
    let measurements: [EnteredMeasurement]?

    /// Imported coordinates, dimensions and corner figures are estimates scoped to the revision.
    var geometryStanding: RoomMeasurementStanding { .estimated }

    /// Keep the original association. Missing or unknown references need review.
    var openingsNeedingWallReview: [String] {
        let wallIDs = Set(walls.map(\.id))
        return openings.filter { opening in
            guard let wall = opening.wall else { return true }
            return !wallIDs.contains(wall)
        }.map(\.id)
    }

    static func read(_ bytes: Data) throws -> LegacyRoomScan {
        let scan = try JSONDecoder().decode(Self.self, from: bytes)
        guard scan.app == "CJC Room Scan", [1, 2].contains(scan.version), scan.units == "inches" else {
            throw RoomScanImportError.unsupportedFormat
        }
        try scan.validateGeometry()
        return scan
    }

    private func validateGeometry() throws {
        guard !walls.isEmpty, ceilingHeight > 0, ceilingHeight.isFinite,
              Self.uniqueIDs(walls.map(\.id)), Self.uniqueIDs(openings.map(\.id)) else {
            throw RoomScanImportError.invalidGeometry("room")
        }
        for wall in walls {
            guard Self.finite(wall.start, count: 2), Self.finite(wall.end, count: 2),
                  wall.start != wall.end, wall.length > 0, wall.length.isFinite,
                  wall.height > 0, wall.height.isFinite else {
                throw RoomScanImportError.invalidGeometry(wall.id)
            }
        }
        for opening in openings {
            guard Self.finite(opening.center, count: 3),
                  opening.width > 0, opening.width.isFinite,
                  opening.height > 0, opening.height.isFinite,
                  opening.sill >= 0, opening.sill.isFinite else {
                throw RoomScanImportError.invalidGeometry(opening.id)
            }
        }
        let wallIDs = Set(walls.map(\.id))
        for corner in corners ?? [] {
            guard corner.walls.count == 2, Self.uniqueIDs(corner.walls),
                  corner.walls.allSatisfy(wallIDs.contains),
                  Self.finite(corner.at, count: 2),
                  (0...180).contains(corner.angle), corner.outOver24 >= 0, corner.outOver24.isFinite else {
                throw RoomScanImportError.invalidGeometry("corner")
            }
        }
    }

    private static func finite(_ point: [Double], count: Int) -> Bool {
        point.count == count && point.allSatisfy(\.isFinite)
    }

    private static func uniqueIDs(_ ids: [String]) -> Bool {
        !ids.contains(where: \.isEmpty) && Set(ids).count == ids.count
    }
}

/// Import only emits the first two states. Verification and manufacturing approval are
/// separate actions, with the latter reserved for desktop release against a design revision.
enum RoomMeasurementStanding: String, Codable {
    case estimated, needsVerification, verified, approved
}

enum RoomScanImportError: LocalizedError {
    case unsupportedFormat
    case invalidGeometry(String)
    case incompleteCapture
    case damagedHistory(String)

    var errorDescription: String? {
        switch self {
        case .unsupportedFormat: "This scan is not a supported CJC Room Scan v1 or v2 file in inches."
        case .invalidGeometry(let id): "The scan has invalid geometry for \(id)."
        case .incompleteCapture: "RoomPlan did not produce both the captured room and its 3D model."
        case .damagedHistory(let file): "A room scan revision needs recovery before another import: \(file)."
        }
    }
}
