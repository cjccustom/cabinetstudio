import Foundation

@main
struct UnifiedWorkspaceCheck {
    static func main() async throws {
        let maple = WorkspaceProject.restore("fictional-maple-kitchen")
        let harbor = WorkspaceProject.restore("fictional-harbor-built-ins")
        precondition(maple.id != harbor.id && WorkspaceProject.restore("unknown") == maple)

        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let oldFile = folder.appending(path: maple.id.rawValue + ".txt")
        let originalText = "Notes from the foundation build"
        try Data(originalText.utf8).write(to: oldFile)
        let store = ConsultationDraftStore(folder: folder)
        let original = try await store.read(for: maple.id)
        precondition(original.discussion == originalText)

        var visit = original
        visit.decisions = "Bring samples"
        visit.selections = [.init(item: "Finish", choice: "Natural maple", status: .selected)]
        visit.measurements = [.init(room: .kitchen, label: "Wall span", value: 95.875, method: .estimated),
                              .init(room: .pantry, label: "Opening", value: 720, unit: .millimeters, method: .tape)]
        visit.utilities = [.init(room: .kitchen, kind: .plumbing, location: "Below the sink")]
        visit.followUps = [.init(action: "Bring a maple sample", owner: "Designer")]
        try await store.save(visit, replacing: original, for: maple)
        let reopened = ConsultationDraftStore(folder: folder)
        let mapleDraft = try await reopened.read(for: maple.id)
        let harborDraft = try await reopened.read(for: harbor.id)
        precondition(mapleDraft == visit && harborDraft == VisitDraft())
        let legacyText = try String(contentsOf: oldFile, encoding: .utf8)
        precondition(legacyText == originalText)

        var invalid = visit
        invalid.measurements[0].room = .loft
        do {
            try await store.save(invalid, replacing: visit, for: maple)
            preconditionFailure("An unrelated room was accepted")
        } catch ConsultationDraftStore.DraftError.invalidEntry {}
        invalid = visit
        invalid.measurements[0].value = .infinity
        do {
            try await store.save(invalid, replacing: visit, for: maple)
            preconditionFailure("A nonfinite measurement was accepted")
        } catch ConsultationDraftStore.DraftError.invalidEntry {}

        var newer = visit
        newer.discussion = "A second window saved this draft"
        try await store.save(newer, replacing: visit, for: maple)
        do {
            try await store.save(visit, replacing: original, for: maple)
            preconditionFailure("A stale edit replaced the saved draft")
        } catch ConsultationDraftStore.DraftError.changed {}

        let path = folder.appending(path: harbor.id.rawValue + ".json")
        let corrupt = Data("{ malformed".utf8)
        try corrupt.write(to: path)
        do {
            try await store.save(visit, replacing: VisitDraft(), for: harbor)
            preconditionFailure("An unreadable draft was overwritten")
        } catch ConsultationDraftStore.DraftError.unreadable {}
        let preserved = try Data(contentsOf: path)
        precondition(preserved == corrupt)
        print("PASS structured offline drafts, legacy compatibility, measurement provenance, project/room isolation, invalid value rejection, stale-write protection and damaged-file preservation")
    }
}
