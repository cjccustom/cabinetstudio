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

enum RoomPlanOutline {
    struct Segment {
        let start: CGPoint
        let end: CGPoint
    }

    struct Feature {
        let kind: RoomPlanGeometry.Surface.Kind
        let line: Segment
        let widthMeters: Double

        init?(kind: RoomPlanGeometry.Surface.Kind, center: CGPoint, horizontalAxis: CGPoint, widthMeters: Double) {
            guard kind != .floor, widthMeters.isFinite, widthMeters > 0,
                  [center.x, center.y, horizontalAxis.x, horizontalAxis.y].allSatisfy(\.isFinite),
                  hypot(horizontalAxis.x, horizontalAxis.y) > 0.001 else { return nil }
            let half = widthMeters / 2
            self.kind = kind
            self.widthMeters = widthMeters
            line = .init(start: CGPoint(x: center.x - horizontalAxis.x * half, y: center.y - horizontalAxis.y * half),
                         end: CGPoint(x: center.x + horizontalAxis.x * half, y: center.y + horizontalAxis.y * half))
        }
    }

    /// Fit all segments together without snapping, rotating, or shifting individual rooms.
    static func fit(_ segments: [Segment], in size: CGSize) -> [Segment] {
        let lines = segments.filter { [$0.start.x, $0.start.y, $0.end.x, $0.end.y].allSatisfy(\.isFinite) }
        let points = lines.flatMap { [$0.start, $0.end] }
        guard let minX = points.map(\.x).min(), let maxX = points.map(\.x).max(),
              let minY = points.map(\.y).min(), let maxY = points.map(\.y).max(),
              size.width > 24, size.height > 24 else { return [] }
        let width = maxX - minX
        let height = maxY - minY
        let scale = min((size.width - 24) / max(width, 0.01), (size.height - 24) / max(height, 0.01))
        guard scale.isFinite, scale > 0 else { return [] }
        let offsetX = (size.width - width * scale) / 2
        let offsetY = (size.height - height * scale) / 2
        func point(_ p: CGPoint) -> CGPoint {
            CGPoint(x: offsetX + (p.x - minX) * scale, y: offsetY + (p.y - minY) * scale)
        }
        return lines.map { .init(start: point($0.start), end: point($0.end)) }
    }
}
