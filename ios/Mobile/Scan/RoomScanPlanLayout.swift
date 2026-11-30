import Foundation

/// Display-only fit of the source x/z coordinates into a viewport.
struct RoomScanPlanLayout {
    private let x: Double
    private let z: Double
    private let scale: Double
    private let inset: CGPoint

    init?(scan: LegacyRoomScan, size: CGSize) {
        let endpoints = scan.walls.flatMap { [$0.start, $0.end] }
        let centers = scan.openings.map { [$0.center[0], $0.center[2]] }
        let points = endpoints + centers
        let xs = points.map { $0[0] }
        let zs = points.map { $0[1] }
        guard let x = xs.min(), let maxX = xs.max(), let z = zs.min(), let maxZ = zs.max(),
              size.width > 24, size.height > 24 else { return nil }
        let spreadX = maxX - x
        let spreadZ = maxZ - z
        let scale = min((size.width - 24) / max(spreadX, 1), (size.height - 24) / max(spreadZ, 1))
        guard scale.isFinite, scale > 0 else { return nil }
        self.x = x
        self.z = z
        self.scale = scale
        inset = CGPoint(x: (size.width - spreadX * scale) / 2, y: (size.height - spreadZ * scale) / 2)
    }

    func point(x: Double, z: Double) -> CGPoint {
        CGPoint(x: inset.x + (x - self.x) * scale, y: inset.y + (z - self.z) * scale)
    }
}
