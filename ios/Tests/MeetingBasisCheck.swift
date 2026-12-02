import Foundation

@main
struct MeetingBasisCheck {
    static func main() async throws {
        let arguments = CommandLine.arguments
        let root = URL(fileURLWithPath: arguments[3], isDirectory: true)
        let catalog = IntegratedProjectCatalog(root: root.appending(path: "Issued"))
        let attachments = root.appending(path: "Attachments")
        let drafts = ConsultationDraftStore(folder: root.appending(path: "Drafts"))
        let scans = root.appending(path: "Scans")
        let files = IntegratedProjectFiles(root: attachments, catalog: catalog, drafts: drafts, scanStorage: scans)

        func approve(_ path: String) async throws -> IntegratedProject {
            let preview = try await catalog.preview(URL(fileURLWithPath: path))
            precondition(preview.status == .ready)
            try await catalog.approve(preview)
            let entries = try await catalog.catalog()
            return IntegratedProject(entry: entries[0])
        }

        let first = try await approve(arguments[1])
        guard case .bound(let active, _) = try await files.openMeeting(in: first) else {
            fatalError("New meeting has no issued basis")
        }
        let draft = VisitDraft(discussion: "Fictional notes from the first issue")
        try await drafts.recover(draft, replacing: VisitDraft(), for: first.workspace(for: active).id)
        let second = try await approve(arguments[2])
        let reopened = IntegratedProjectFiles(root: attachments, catalog: catalog, drafts: drafts, scanStorage: scans)
        guard case .bound(let same, let pinned) = try await reopened.openMeeting(in: second) else {
            fatalError("Could not reopen the pinned meeting")
        }
        precondition(same.id == active.id && pinned.entry.source.fingerprint == first.entry.source.fingerprint)
        precondition(pinned.entry.snapshot.rooms.count == 2 && second.entry.snapshot.rooms.count == 3)
        do {
            try await reopened.record(second, meeting: same, visitedAt: Date())
            fatalError("Allowed recording using the newer issued revision")
        } catch is ProjectPackage.ManifestError { }
        try await reopened.record(pinned, meeting: same, visitedAt: Date())
        let returns = try await reopened.returns(in: second)
        precondition(returns.count == 1)
        let saved = try ProjectPackage.inspect(returns[0].file).manifest
        precondition(saved.projectRevisionID == first.entry.source.manifest.projectRevisionID)
        precondition(saved.issuedFingerprint == first.entry.source.fingerprint)
        precondition(saved.visits.first?.discussion == draft.discussion)

        // Simulate the old metadata schema, which had no revision fields.
        let activeFile = attachments.appending(path: "Active Meetings").appending(path: second.entry.key + ".json")
        func writeLegacy(_ id: String) throws -> Data {
            let bytes = try JSONSerialization.data(withJSONObject: ["id": id, "usesPreviousDraft": true])
            try bytes.write(to: activeFile, options: .atomic)
            return bytes
        }
        _ = try writeLegacy(active.id)
        guard case .bound(let migrated, let recordedBase) = try await reopened.openMeeting(in: second) else {
            fatalError("Recorded legacy meeting did not use the archived return's basis")
        }
        precondition(recordedBase.entry.source.fingerprint == first.entry.source.fingerprint)
        let next = try await reopened.newMeeting(in: second, after: migrated)
        precondition(next.id != active.id && next.basis == ConsultationMeeting.Basis(second.entry.source))

        let legacyID = UUID().uuidString.lowercased()
        let legacy = try writeLegacy(legacyID)
        guard case .needsIssuedRevision(let choices) = try await reopened.openMeeting(in: second) else {
            fatalError("An ambiguous legacy draft silently adopted an issued revision")
        }
        let bytes = try Data(contentsOf: activeFile)
        precondition(choices.count == 2 && bytes == legacy)
        guard case .bound(let chosen, _) = try await reopened.chooseIssuedRevision(.init(first.entry.source), in: second) else {
            fatalError("Could not explicitly pin the legacy meeting")
        }
        let recoveredDraft = try await drafts.recovery(for: first.workspace(for: chosen).id)
        precondition(chosen.id == legacyID && recoveredDraft == draft)
        print("PASS exact basis across relaunch, rejecting the newer basis on record, preserved return bytes and notes, and explicit legacy binding")
    }
}

// ProjectExchange's older fixture-catalog workflow uses a SwiftUI-local type.
// This host check exercises the imported-project workflow and never calls those methods.
enum ProjectScanLibraries {
    static func location(for room: WorkspaceProject.Room, in project: WorkspaceProject) -> RoomScanLocation {
        fatalError("Unexpected legacy fixture catalog access")
    }

    static func forProject(_ project: WorkspaceProject) -> RoomScanLibrary {
        fatalError("Unexpected legacy fixture scan access")
    }
}
