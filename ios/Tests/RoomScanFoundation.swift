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
        require(first.originalLegacyFile == irregular && first.location == location, "preserve bytes and three stable IDs")
        require(first.revision == 1 && first.supersedes == nil, "first revision has no predecessor")
        require(first.legacyScan!.geometryStanding == .estimated, "LiDAR derived figures stay estimated")
        require(first.legacyScan!.walls.map(\.id) == ["north", "angled-return", "east", "south", "notch", "inset", "west"], "retain angled and inset walls")
        require(first.legacyScan!.walls[0].end == [120.03125, 0], "coordinates keep supplied precision")
        require(first.legacyScan!.walls[1].height == 98.25 && first.legacyScan!.ceilingHeight == 101.125, "retain source heights")
        require(first.legacyScan!.openings[0].wall == "angled-return" && first.legacyScan!.openings[0].center == [135.125, 40, 20.25], "keep opening location and wall")
        require(first.legacyScan!.openingsNeedingWallReview == ["unlinked-window", "dangling-opening"], "flag missing links without assigning nearest walls")
        require(first.legacyScan!.corners?.first?.angle == 125.4, "retain oblique corner measurement")
        require(first.legacyScan!.measurements?.map(\.standing) == [.needsVerification, .needsVerification], "entered measurements require verification")
        require(first.legacyScan!.measurements?.last?.size == "check on return", "keep unreadable measurement for review")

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
        require(second.legacyScan!.walls.count == 1, "v1 incomplete scan stays incomplete")
        require(second.legacyScan!.corners == nil && second.legacyScan!.measurements == nil, "v1 optional v2 fields remain absent")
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
        try await checkLibrary(fixture: fixture, root: root.appendingPathComponent("library"), secondFile: irregular)
        try await checkRoomPlan(root: root.appendingPathComponent("roomplan"), legacy: partial)
        checkLifecycle()
        print("PASS Room Scan v1/v2 geometry, measurement provenance, stable IDs, byte retention, restart recovery, immutable revision and corruption checks")
    }

    static func checkLibrary(fixture: URL, root: URL, secondFile: Data) async throws {
        let exported = try Data(contentsOf: fixture.appendingPathComponent("scanner-export-v2.json"))
        let library = RoomScanLibrary(root: root)
        let p = try await library.addProperty(named: "Fictional house")
        let f = try await library.addFloor(named: "Main floor", propertyID: p)
        let r = try await library.addRoom(named: "Kitchen", propertyID: p, floorID: f)
        let otherProperty = try await library.addProperty(named: "Fictional house")
        let otherFloor = try await library.addFloor(named: "Main floor", propertyID: otherProperty)
        let otherRoom = try await library.addRoom(named: "Kitchen", propertyID: otherProperty, floorID: otherFloor)
        let location = RoomScanLocation(propertyID: p, floorID: f, roomID: r)
        let incorrect = RoomScanLocation(propertyID: otherProperty, floorID: otherFloor, roomID: r)
        let other = RoomScanLocation(propertyID: otherProperty, floorID: otherFloor, roomID: otherRoom)
        let first = try await library.importLegacy(file: fixture.appendingPathComponent("scanner-export-v2.json"), into: location)
        let second = try await library.importLegacy(secondFile, into: location)
        require(first.originalLegacyFile == exported && first.legacyScan!.walls.count == 2, "actual legacy encoder shape preserves incomplete geometry")
        require(first.legacyScan!.openings.first?.wall == nil, "respect omitted optional parent in scanner export")
        require(first.legacyScan!.measurements?.first?.standing == .needsVerification, "scanner-entered tape value is not verified by import")
        let reopened = RoomScanLibrary(root: root)
        let catalog = try await reopened.catalog()
        require(catalog.contains(location) && catalog.contains(other) && !catalog.contains(incorrect), "catalog reload retains distinct stable IDs even with identical labels")
        let correctHistory = try await reopened.history(in: location)
        let unrelatedHistory = try await reopened.history(in: other)
        require(correctHistory.revisions.map(\.id) == [first.id, second.id] && unrelatedHistory.revisions.isEmpty, "revisions remain explicit and scoped to the correct room")
        do {
            _ = try await reopened.importLegacy(exported, into: incorrect)
            fail("cross-property room ID must be refused")
        } catch RoomScanLibraryError.locationUnavailable { }
        do {
            _ = try await reopened.history(in: incorrect)
            fail("cross-property history must be refused")
        } catch RoomScanLibraryError.locationUnavailable { }

        let scan = second.legacyScan!
        let projected = RoomScanPlanLayout(scan: scan, size: CGSize(width: 320, height: 220))!
        let a = projected.point(x: 120.03125, z: 0)
        let b = projected.point(x: 147, z: 38)
        let scaleX = (b.x - a.x) / (147 - 120.03125)
        let scaleZ = (b.y - a.y) / 38
        require(scaleX > 0 && scaleZ > 0 && abs(scaleX - scaleZ) < 1e-9, "display projection preserves the oblique angle")
        let inset = projected.point(x: 60, z: 72)
        let corner = projected.point(x: 0, z: 96)
        require(inset.x > corner.x && inset.y < corner.y, "inset remains a distinct vertex")

        let catalogFile = root.appendingPathComponent("catalog.json")
        let corrupt = Data("unfinished catalog".utf8)
        try corrupt.write(to: catalogFile)
        do {
            _ = try await reopened.addProperty(named: "Must not replace damage")
            fail("damaged catalog should block saving")
        } catch RoomScanLibraryError.damagedCatalog { }
        let retained = try Data(contentsOf: catalogFile)
        require(retained == corrupt, "damaged catalog stays available for recovery")
        print("PASS Room Scan library persistence, isolated locations, scanner export compatibility and irregular plan projection")
    }

    static func checkRoomPlan(root: URL, legacy: Data) async throws {
        let library = RoomScanLibrary(root: root)
        let property = try await library.addProperty(named: "Fictional RoomPlan property")
        let floor = try await library.addFloor(named: "Main floor", propertyID: property)
        let room = try await library.addRoom(named: "Kitchen", propertyID: property, floorID: floor)
        let location = RoomScanLocation(propertyID: property, floorID: floor, roomID: room)
        let first = try await library.importLegacy(legacy, into: location)

        let firstWallID = UUID()
        let unidentifiedDoorID = UUID()
        let transform: [Double] = [0.8, 0, 0.6, 0, 0, 1, 0, 0, -0.6, 0, 0.8, 0, 1.124, 0.3, -2.6, 1]
        let polygon: [[Double]] = [[-1.9, 1.1, 0], [0.6, 1.3, 0], [1.9, -1.1, 0]]
        let curve = RoomPlanGeometry.Surface.Curve(center: [1.2, -0.625], radius: 3.25, startRadians: 0.31, endRadians: 1.4)
        let geometry = RoomPlanGeometry(roomID: UUID(), story: 1, surfaces: [
            .init(id: firstWallID, kind: .wall, parentID: nil, dimensions: [4.125, 2.765, 0], transform: transform, polygonCorners: polygon, curve: curve),
            .init(id: UUID(), kind: .window, parentID: firstWallID, dimensions: [0.84, 1.23, 0], transform: transform, polygonCorners: [], curve: nil),
            .init(id: unidentifiedDoorID, kind: .door, parentID: UUID(), dimensions: [0.9, 2.1, 0], transform: transform, polygonCorners: [], curve: nil),
        ])
        // Opaque fixture payloads exercise storage. Only RoomPlan on a device can produce a real export.
        let capture = Data("{\"fictional fixture\": true}".utf8)
        let model = Data("fictional model bytes".utf8)
        do {
            _ = try await library.saveRoomPlan(capture, model: Data(), geometry: geometry, into: location)
            fail("missing USDZ should not publish a revision")
        } catch RoomScanImportError.incompleteCapture { }
        let wrongRoom = RoomScanLocation(propertyID: UUID(), floorID: floor, roomID: room)
        do {
            _ = try await library.saveRoomPlan(capture, model: model, geometry: geometry, into: wrongRoom)
            fail("wrong property must be rejected for a live capture")
        } catch RoomScanLibraryError.locationUnavailable { }

        let second = try await library.saveRoomPlan(capture, model: model, geometry: geometry, into: location)
        require(second.revision == 2 && second.supersedes == first.id && second.location == location, "native capture links to the selected room revision")
        let reopened = RoomScanLibrary(root: root)
        let history = try await reopened.history(in: location)
        require(history.revisions.map(\.id) == [first.id, second.id], "reopen legacy and native capture together")
        guard case .roomPlan(let restored, let captureURL, let modelURL) = history.revisions[1].source else {
            fail("native capture source was lost")
        }
        require(restored == geometry && restored.standing == .estimated, "preserve meters, transform, polygon and curve without promotion")
        require(restored.openingsNeedingWallReview == [unidentifiedDoorID], "retain parent links without guessing")
        let originalCapture = try Data(contentsOf: captureURL)
        let originalModel = try Data(contentsOf: modelURL)
        require(captureURL != modelURL && originalCapture == capture && originalModel == model, "preserve separate original JSON and USDZ bytes")

        try Data("damaged model".utf8).write(to: modelURL)
        let damaged = try await reopened.history(in: location)
        require(damaged.revisions.map(\.id) == [first.id] && damaged.recoveryRequiredAt != nil, "detect damaged asset and keep earlier revision")
        print("PASS RoomPlan assets, native/legacy revision chain, transform and relationship preservation, and selected-room guards")
    }

    static func checkLifecycle() {
        var state = RoomCaptureLifecycle()
        let denied = state.begin()!
        require(state.advance(denied, from: .requestingPermission, to: .failed("Camera denied")), "permission failure is explicit")
        let attempt = state.begin()!
        require(state.advance(attempt, from: .requestingPermission, to: .capturing), "supported and authorized attempt can start")
        require(state.begin() == nil, "cannot start a second active scan")
        require(state.advance(attempt, from: .capturing, to: .processing), "stop transitions into processing")
        require(!state.interrupt() && state.phase == .interrupted, "interrupting a stopped scan invalidates processing without a second stop")
        let retry = state.begin()!
        require(!state.advance(attempt, from: .requestingPermission, to: .capturing), "ignore callback from an earlier attempt")
        require(state.advance(retry, from: .requestingPermission, to: .capturing), "retry can start")
        require(state.finish(as: .cancelled), "cancelling live capture requests a stop")
        require(!state.advance(retry, from: .capturing, to: .ready), "ignore result after cancellation")
        let final = state.begin()!
        require(state.advance(final, from: .requestingPermission, to: .capturing)
            && state.advance(final, from: .capturing, to: .processing)
            && state.advance(final, from: .processing, to: .ready)
            && state.advance(final, from: .ready, to: .saving), "processing and explicit save are distinct")
        require(!state.interrupt() && state.phase == .saving, "backgrounding cannot abandon publication in progress")
        require(!state.finish(as: .saved) && state.phase == .saved, "saved result ends the attempt")
        print("PASS RoomPlan lifecycle, interrupted and stale callbacks, cancellation and explicit save")
    }

    static func require(_ condition: Bool, _ message: String) {
        if !condition { fail(message) }
    }

    static func fail(_ message: String) -> Never {
        fatalError(message)
    }
}
