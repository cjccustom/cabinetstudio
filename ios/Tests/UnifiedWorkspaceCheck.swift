import Foundation

@main
struct UnifiedWorkspaceCheck {
    static func main() async throws {
        let project = WorkspaceProject.restore(WorkspaceProject.ID.harborBuiltIns.rawValue)
        precondition(project.id == .harborBuiltIns)
        precondition(WorkspaceProject.restore("unknown").id == .mapleKitchen)
        precondition(Set(WorkspaceProject.fixtures.map(\.id)).count == WorkspaceProject.fixtures.count)

        let folder = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let store = ConsultationDraftStore(folder: folder)
        let first = try await store.read(for: .mapleKitchen)
        precondition(first.isEmpty)
        try await store.save("Verify pantry clearance", replacing: first, for: .mapleKitchen)
        try await store.save("Bring shelf samples", replacing: "", for: .harborBuiltIns)
        let reopened = ConsultationDraftStore(folder: folder)
        let maple = try await reopened.read(for: .mapleKitchen)
        let harbor = try await reopened.read(for: .harborBuiltIns)
        precondition(maple == "Verify pantry clearance")
        precondition(harbor == "Bring shelf samples")

        try await store.save("Check pantry clearance twice", replacing: maple, for: .mapleKitchen)
        do {
            try await store.save("An older unsaved draft", replacing: maple, for: .mapleKitchen)
            preconditionFailure("A stale edit replaced a saved draft")
        } catch ConsultationDraftStore.DraftError.changed {}
        let latest = try await reopened.read(for: .mapleKitchen)
        precondition(latest == "Check pantry clearance twice")

        let path = folder.appending(path: WorkspaceProject.ID.harborBuiltIns.rawValue + ".txt")
        let corrupt = Data([0xFF, 0xFF])
        try corrupt.write(to: path)
        do {
            try await store.save("Overwrite corrupt file", replacing: harbor, for: .harborBuiltIns)
            preconditionFailure("Unreadable content was overwritten")
        } catch ConsultationDraftStore.DraftError.invalidText {}
        let preserved = try Data(contentsOf: path)
        precondition(preserved == corrupt)
        print("PASS fixture project restoration, per-project offline drafts, stale-write rejection and corrupt-file preservation")
    }
}
