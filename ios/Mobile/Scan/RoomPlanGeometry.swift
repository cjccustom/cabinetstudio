import Foundation

/// RoomPlan meters. Matrix columns map each surface from local space into the capture's frame.
struct RoomPlanGeometry: Codable, Equatable {
    struct Surface: Codable, Equatable, Identifiable {
        enum Kind: String, Codable { case wall, door, window, opening, floor }

        struct Curve: Codable, Equatable {
            let center: [Double]
            let radius: Double
            let startRadians: Double
            let endRadians: Double
        }

        let id: UUID
        let kind: Kind
        let parentID: UUID?
        let dimensions: [Double]
        let transform: [Double]
        let polygonCorners: [[Double]]
        let curve: Curve?

        var isOpening: Bool { kind == .door || kind == .window || kind == .opening }

        var isValid: Bool {
            Self.finite(dimensions, count: 3) && dimensions.allSatisfy { $0 >= 0 }
                && Self.finite(transform, count: 16)
                && polygonCorners.allSatisfy { Self.finite($0, count: 3) }
                && (curve.map {
                    Self.finite($0.center, count: 2) && $0.radius.isFinite && $0.radius > 0
                        && $0.startRadians.isFinite && $0.endRadians.isFinite
                } ?? true)
        }

        private static func finite(_ values: [Double], count: Int) -> Bool {
            values.count == count && values.allSatisfy(\.isFinite)
        }
    }

    let roomID: UUID
    let story: Int
    let surfaces: [Surface]

    var standing: RoomMeasurementStanding { .estimated }

    var openingsNeedingWallReview: [UUID] {
        let walls = Set(surfaces.filter { $0.kind == .wall }.map(\.id))
        return surfaces.filter { surface in
            surface.isOpening && !(surface.parentID.map(walls.contains) ?? false)
        }.map(\.id)
    }

    func validate() throws {
        guard surfaces.contains(where: { $0.kind == .wall }),
              Set(surfaces.map(\.id)).count == surfaces.count,
              surfaces.allSatisfy(\.isValid) else {
            throw RoomScanImportError.invalidGeometry("RoomPlan capture")
        }
    }
}
