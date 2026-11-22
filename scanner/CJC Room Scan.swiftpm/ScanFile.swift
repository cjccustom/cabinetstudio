import Foundation
import RoomPlan
import simd

/// The scan, simplified for Cabinet Studio: walls and openings in inches, with the floor at 0.
/// Plan coordinates are x and z from the scan (looking down on the room); y is up.
struct ScanFile: Codable {
    var app = "CJC Room Scan"
    var version = 2
    var name: String
    var scannedAt: String
    var units = "inches"
    var ceilingHeight: Double
    var walls: [Wall]
    var openings: [Opening]
    /// Where two walls meet, and how far out of square (version 2)
    var corners: [Corner] = []
    /// Sizes taken with the tape on site, typed in here (version 2)
    var measurements: [SiteMeasurement] = []

    struct Corner: Codable {
        /// The two walls' ids
        var walls: [String]
        /// Where they meet, in plan (x, z)
        var at: [Double]
        /// The angle inside the room, degrees (90 is square)
        var angle: Double
        /// How far the second wall runs out of square over 24", in inches
        var outOver24: Double
    }

    struct Wall: Codable {
        var id: String
        var start: [Double]
        var end: [Double]
        var length: Double
        var height: Double
    }

    struct Opening: Codable {
        var id: String
        /// door, window or opening
        var kind: String
        /// The wall it's in, when RoomPlan knows.
        var wall: String?
        var center: [Double]
        var width: Double
        var height: Double
        var sill: Double
    }
}

private let inchesPerMeter = 39.3701

private func eighth(_ v: Double) -> Double { (v * 8).rounded() / 8 }

private func position(_ t: simd_float4x4) -> SIMD3<Double> {
    SIMD3(Double(t.columns.3.x), Double(t.columns.3.y), Double(t.columns.3.z))
}

extension ScanFile {
    init(room: CapturedRoom, name: String) {
        // The floor is the bottom of the lowest wall
        let floorY = room.walls.map { Double($0.transform.columns.3.y) - Double($0.dimensions.y) / 2 }.min() ?? 0

        let walls: [Wall] = room.walls.map { w in
            let c = position(w.transform)
            // A wall's width runs along its own x axis
            let along = SIMD3(Double(w.transform.columns.0.x), Double(w.transform.columns.0.y), Double(w.transform.columns.0.z))
            let half = Double(w.dimensions.x) / 2
            let a = c - along * half
            let b = c + along * half
            return Wall(
                id: w.identifier.uuidString,
                start: [eighth(a.x * inchesPerMeter), eighth(a.z * inchesPerMeter)],
                end: [eighth(b.x * inchesPerMeter), eighth(b.z * inchesPerMeter)],
                length: eighth(Double(w.dimensions.x) * inchesPerMeter),
                height: eighth(Double(w.dimensions.y) * inchesPerMeter)
            )
        }

        func opening(_ s: CapturedRoom.Surface, _ kind: String) -> Opening {
            let c = position(s.transform)
            let h = Double(s.dimensions.y)
            return Opening(
                id: s.identifier.uuidString,
                kind: kind,
                wall: s.parentIdentifier?.uuidString,
                center: [eighth(c.x * inchesPerMeter), eighth((c.y - floorY) * inchesPerMeter), eighth(c.z * inchesPerMeter)],
                width: eighth(Double(s.dimensions.x) * inchesPerMeter),
                height: eighth(h * inchesPerMeter),
                sill: eighth(max(0, c.y - h / 2 - floorY) * inchesPerMeter)
            )
        }

        self.init(
            name: name,
            scannedAt: ISO8601DateFormatter().string(from: Date()),
            ceilingHeight: walls.map(\.height).max() ?? 0,
            walls: walls,
            openings: room.doors.map { opening($0, "door") }
                + room.windows.map { opening($0, "window") }
                + room.openings.map { opening($0, "opening") },
            corners: ScanFile.corners(of: walls)
        )
    }
}

extension ScanFile {
    /// Every place two walls' ends meet (within 12"): the angle between them inside the room, and how
    /// far that is out of square over 24".
    static func corners(of walls: [Wall]) -> [Corner] {
        var out: [Corner] = []
        func dist(_ a: [Double], _ b: [Double]) -> Double { hypot(a[0] - b[0], a[1] - b[1]) }
        for i in walls.indices {
            for j in walls.indices where j > i {
                let a = walls[i], b = walls[j]
                // Which ends meet, if any
                let pairs: [([Double], [Double], [Double], [Double])] = [
                    (a.start, a.end, b.start, b.end), (a.start, a.end, b.end, b.start),
                    (a.end, a.start, b.start, b.end), (a.end, a.start, b.end, b.start),
                ]
                guard let m = pairs.min(by: { dist($0.0, $0.2) < dist($1.0, $1.2) }), dist(m.0, m.2) < 12 else { continue }
                let at = [(m.0[0] + m.2[0]) / 2, (m.0[1] + m.2[1]) / 2]
                // Along each wall away from the corner
                let u = [m.1[0] - m.0[0], m.1[1] - m.0[1]], v = [m.3[0] - m.2[0], m.3[1] - m.2[1]]
                let lu = hypot(u[0], u[1]), lv = hypot(v[0], v[1])
                guard lu > 1, lv > 1 else { continue }
                let cosA = max(-1, min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))
                let angle = acos(cosA) * 180 / .pi
                let off = 24 * tan(abs(angle - 90) * .pi / 180)
                out.append(Corner(walls: [a.id, b.id], at: [eighth(at[0]), eighth(at[1])], angle: (angle * 10).rounded() / 10, outOver24: (off * 16).rounded() / 16))
            }
        }
        return out
    }
}

/// A size taken on site: what it is, the size as read off the tape, and a note.
struct SiteMeasurement: Codable, Identifiable, Equatable {
    var id = UUID().uuidString
    var what = ""
    var size = ""
    var note = ""
}

/// 158.5 → 13' 2-1/2"
func feetInches(_ inches: Double) -> String {
    let total = (inches * 8).rounded() / 8
    let feet = Int(total / 12)
    let rest = total - Double(feet) * 12
    let whole = Int(rest)
    let eighths = Int(((rest - Double(whole)) * 8).rounded())
    var frac = ""
    if eighths > 0 {
        var n = eighths, d = 8
        while n % 2 == 0 { n /= 2; d /= 2 }
        frac = "-\(n)/\(d)"
    }
    // Under an inch: just the fraction (3/8", not 0-3/8")
    if feet == 0 && whole == 0 && !frac.isEmpty { return "\(frac.dropFirst())\"" }
    return feet > 0 ? "\(feet)' \(whole)\(frac)\"" : "\(whole)\(frac)\""
}
