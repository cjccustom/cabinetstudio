import Foundation

@main
struct RoomScanFoundationCheck {
    static func main() async throws {
        let fixture = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let root = URL(fileURLWithPath: CommandLine.arguments[2], isDirectory: true)
        let irregular = try Data(contentsOf: fixture.appendingPathComponent("irregular-v2.json"))
        let partial = try Data(contentsOf: fixture.appendingPathComponent("partial-v1.json"))
        let location = RoomScanLocation(propertyID: UUID(), floorID: UUID(), roomID: UUID())
        let otherFloor = RoomScanLocation(propertyID: location.propertyID, floorID: UUID(), roomID: UUID())
        let folder = root.appendingPathComponent(location.roomID.uuidString, isDirectory: true)
        let firstFile = folder.appendingPathComponent("000000000001.json")
        let secondFile = folder.appendingPathComponent("000000000002.json")

        let firstArchive = RoomScanArchive(root: root)
        let empty = try await firstArchive.history(for: location)
        require(empty.revisions.isEmpty && empty.recoveryRequiredAt == nil, "new room has no revisions")
        let first = try await firstArchive.importLegacy(irregular, into: location)
        require(first.originalFile == irregular && first.location == location, "preserve bytes and three stable IDs")
        require(first.revision == 1 && first.supersedes == nil, "first revision has no predecessor")
        require(first.scan.geometryStanding == .estimated, "LiDAR derived figures stay estimated")
        require(first.scan.walls.map(\.id) == ["north", "angled-return", "east", "south", "notch", "inset", "west"], "retain angled and inset walls")
        require(first.scan.walls[0].end == [120.03125, 0], "coordinates keep supplied precision")
        require(first.scan.walls[1].height == 98.25 && first.scan.ceilingHeight == 101.125, "retain source heights")
        require(first.scan.openings[0].wall == "angled-return" && first.scan.openings[0].center == [135.125, 40, 20.25], "keep opening location and wall")
        require(first.scan.openingsNeedingWallReview == ["unlinked-window", "dangling-opening"], "flag missing links without assigning nearest walls")
        require(first.scan.corners?.first?.angle == 125.4, "retain oblique corner measurement")
        require(first.scan.measurements?.map(\.standing) == [.needsVerification, .needsVerification], "entered measurements require verification")
        require(first.scan.measurements?.last?.size == "check on return", "keep unreadable measurement for review")

        // Interrupted publication leaves a staging file alongside the last committed revision.
        let pending = folder.appendingPathComponent("interrupted.pending")
        try Data("partially written".utf8).write(to: pending)
        let reopened = RoomScanArchive(root: root)
        let recovered = try await reopened.history(for: location)
        require(recovered.revisions.map(\.id) == [first.id] && recovered.recoveryRequiredAt == nil, "reopen the valid prefix after interrupted staging")
        let duplicate = try await reopened.importLegacy(irregular, into: location)
        require(duplicate.id == first.id, "a byte-identical retry returns its original revision")
        let firstDiskBytes = try Data(contentsOf: firstFile)
        let second = try await reopened.importLegacy(partial, into: location)
        require(second.id != first.id && second.revision == 2 && second.supersedes == first.id, "append a linked rescan")
        require(second.scan.walls.count == 1, "v1 incomplete scan stays incomplete")
        require(second.scan.corners == nil && second.scan.measurements == nil, "v1 optional v2 fields remain absent")
        let retainedFirst = try Data(contentsOf: firstFile)
        require(firstDiskBytes == retainedFirst, "rescan leaves prior revision file untouched")
        let independent = try await reopened.importLegacy(partial, into: otherFloor)
        require(independent.revision == 1 && independent.location == otherFloor, "another floor and room keep independent history")

        let badUnits = Data(String(decoding: partial, as: UTF8.self).replacingOccurrences(of: "\"inches\"", with: "\"meters\"").utf8)
        do {
            _ = try await reopened.importLegacy(badUnits, into: location)
            fail("incompatible units should be refused")
        } catch RoomScanImportError.unsupportedFormat { }
        let badGeometry = Data(String(decoding: partial, as: UTF8.self).replacingOccurrences(of: "[-12.5,3.25]", with: "[-12.5]").utf8)
        do {
            _ = try await reopened.importLegacy(badGeometry, into: location)
            fail("invalid coordinates should be refused")
        } catch RoomScanImportError.invalidGeometry { }
        let untouched = try await reopened.history(for: location)
        require(untouched.revisions.map(\.id) == [first.id, second.id], "invalid input cannot change committed history")

        // Modify valid JSON without updating its digest so parsing alone cannot pass recovery.
        let entryBytes = try Data(contentsOf: secondFile)
        var tampered = try JSONSerialization.jsonObject(with: entryBytes) as! [String: Any]
        tampered["originalFile"] = irregular.base64EncodedString()
        try JSONSerialization.data(withJSONObject: tampered).write(to: secondFile)
        let restarted = RoomScanArchive(root: root)
        let damaged = try await restarted.history(for: location)
        require(damaged.revisions.map(\.id) == [first.id] && damaged.recoveryRequiredAt == secondFile.lastPathComponent, "reopen through last independently valid revision")
        do {
            _ = try await restarted.importLegacy(irregular, into: location)
            fail("damaged history should block appending")
        } catch RoomScanImportError.damagedHistory { }
        print("PASS Room Scan v1/v2 geometry, measurement provenance, stable IDs, byte retention, restart recovery, immutable revision and corruption checks")
    }

    static func require(_ condition: Bool, _ message: String) {
        if !condition { fail(message) }
    }

    static func fail(_ message: String) -> Never {
        fatalError(message)
    }
}
