import Foundation

@main
struct FieldMeasurementCheck {
    static func main() async throws {
        let scratch = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let issued = try ProjectPackage.inspect(scratch.appending(path: "issued.csx"))
        let location = issued.manifest.snapshot!.rooms[0].location
        let fixture = WorkspaceProject.fixtures[0]
        let store = ConsultationDraftStore(folder: scratch.appending(path: "drafts"))
        let baseline = try await store.read(for: fixture.id)
        let time = Date(timeIntervalSince1970: 1_796_820_000)
        var manual = FieldObservation(subject: .width, reference: "Marked corners", instrument: .laser)
        manual.verify(at: time)
        precondition(manual.standing == .manual)
        manual.observer = "Fictional surveyor"
        var verified = manual
        verified.verify(at: time)
        precondition(verified.standing == .verified && verified.verifiedAt == time)
        var draft = baseline
        draft.measurements = [
            .init(room: .kitchen, value: 3800, unit: .millimeters, fieldObservation: manual),
            .init(room: .kitchen, value: 3810, unit: .millimeters, fieldObservation: verified),
            .init(room: .kitchen, label: "Earlier width", value: 145, method: .tape),
        ]
        try await store.save(draft, replacing: baseline, for: fixture)
        let reopened = ConsultationDraftStore(folder: scratch.appending(path: "drafts"))
        let restored = try await reopened.read(for: fixture.id)
        precondition(restored == draft)

        let oldRow = Data("""
            {"id":"0E72526C-5B0A-49EC-A155-67286FB802D7","room":"kitchen","label":"Old",
             "value":42,"unit":"in","method":"Tape verified"}
            """.utf8)
        let legacy = try JSONDecoder().decode(VisitDraft.Measurement.self, from: oldRow)
        precondition(legacy.fieldObservation == nil && legacy.method == .tape)

        let visit = try ProjectExchange.visit(restored, visitedAt: time, recordedAt: time, issued: []) { _ in location }
        precondition(visit.measurements[0].standingLabel == "Manual · verification pending")
        precondition(visit.measurements[1].provenance == .estimated)
        precondition(visit.measurements[1].standingLabel == "Laser verified")
        precondition(visit.measurements[2].fieldObservation == nil)
        let returned = ProjectPackage(direction: .visitReturn, packageID: "measurement-test",
                                      createdAt: time, project: issued.manifest.project,
                                      projectRevisionID: issued.manifest.projectRevisionID, previousProjectRevisionID: nil,
                                      snapshot: nil, assets: [], visits: [visit], scans: [], issuedFingerprint: issued.fingerprint)
        let file = scratch.appending(path: "return.csx")
        try returned.validateReturn(against: issued.manifest)
        try returned.write(file, inputs: [])
        let decoded = try ProjectPackage.inspect(file)
        precondition(decoded.manifest == returned)
        print("PASS native draft reopens and structured observations survive Swift CSX return")
    }
}

// The exchange's native scan-library hooks are unused in this host-only measurement test.
enum ProjectScanLibraries {
    static func forProject(_ project: WorkspaceProject) -> RoomScanLibrary {
        fatalError("The measurement fixture must not open the scan library")
    }

    static func location(for room: WorkspaceProject.Room, in project: WorkspaceProject) -> RoomScanLocation {
        fatalError("The measurement fixture supplies its exact archive location")
    }
}
