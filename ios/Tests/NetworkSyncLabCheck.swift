import Foundation

private struct NetworkTestFixture: Decodable {
    let work: LabSyncInvitation
    let review: LabSyncInvitation
    let recovery: LabSyncInvitation
    let secondary: SyncFeedProof.Scope
    let source: URL
}

private struct Results: Encodable {
    let cursor: Int
    let submissions: [SyncFeedProof.Envelope]
}

private final class MemoryVault: LabSyncVault {
    private var keys: [String: LabSyncInvitation.Credential] = [:]
    func load(_ purpose: String) throws -> LabSyncInvitation.Credential? { keys[purpose] }
    func replace(_ credential: LabSyncInvitation.Credential) throws { keys[credential.purpose] = credential }
    func save(_ credential: LabSyncInvitation.Credential) throws {
        guard keys[credential.purpose] == nil else { throw LabSyncInvitation.Error.replacement }
        keys[credential.purpose] = credential
    }
}

@main
struct NetworkSyncLabCheck {
    static func main() async throws {
        let root = URL(fileURLWithPath: CommandLine.arguments[1])
        let fixture = try JSONDecoder().decode(NetworkTestFixture.self,
                                               from: Data(contentsOf: root.appending(path: "fixture.json")))
        let vault = MemoryVault()
        do {
            _ = try await fixture.work.enroll(for: "review", vault: vault)
            fatalError("A work invitation enrolled a review key")
        } catch LabSyncInvitation.Error.invalid {}
        let credential = try await fixture.work.enroll(for: "work", vault: vault)
        let reviewerKey = try await fixture.review.enroll(for: "review", vault: vault)
        precondition(credential.deviceID != reviewerKey.deviceID && credential.privateKey != reviewerKey.privateKey)
        do {
            _ = try await fixture.work.enroll(for: "work", vault: vault)
            fatalError("An existing work enrollment was replaced")
        } catch LabSyncInvitation.Error.replacement {}
        func open() throws -> NetworkSyncLab {
            let saved = try vault.load("work")!
            return try saved.client(in: root.appending(path: "local"))
        }
        let disconnected = try open()
        try await disconnected.enqueue(fixture.source)
        let recovered = try await fixture.recovery.enroll(for: "work", vault: vault, recovering: true)
        precondition(recovered.deviceID == credential.deviceID && recovered.refresh != credential.refresh)
        let restored = try open()
        try await restored.renewCredentialIfNeeded()
        let projects = try await restored.projects()
        precondition(Set(projects) == Set([fixture.work.scope, fixture.secondary]))
        let secondary = try recovered.client(in: root.appending(path: "local"), for: fixture.secondary)
        try await secondary.pull { _, _ in fatalError("Primary data leaked into the other project") }
        let secondaryPending = await secondary.pendingCount
        let secondaryCursor = await secondary.cursor
        precondition(secondaryPending == 0 && secondaryCursor == 0)
        let pending = await restored.pendingCount
        precondition(pending == 1)
        let receipts = try await restored.flush()
        precondition(receipts.count == 1)
        let reviewer = try reviewerKey.client(in: root.appending(path: "reviewer"))
        let candidates = try await reviewer.inbox()
        precondition(candidates.count == 1 && candidates[0].direction == "scanTransfer")
        let preview = try await reviewer.review(candidates[0].candidateID)
        let reviewedBytes = try Data(contentsOf: preview.file)
        let sourceBytes = try Data(contentsOf: fixture.source)
        precondition(reviewedBytes == sourceBytes)
        for asset in preview.assets {
            _ = try await reviewer.attachment(asset, in: preview)
        }
        _ = try await reviewer.approve(preview)
        try await restored.pull { claim, file in
            try SyncFeedProof.verifyFile(file, against: claim)
            if claim.direction != "project" {
                let imported = try Data(contentsOf: file)
                let original = try Data(contentsOf: fixture.source)
                precondition(claim.direction == "scanTransfer" && imported == original)
            }
        }
        let again = try open()
        let cursor = await again.cursor
        let remaining = await again.pendingCount
        precondition(cursor == 2 && remaining == 0)
        print(String(decoding: try JSONEncoder().encode(Results(cursor: cursor, submissions: receipts)), as: UTF8.self))
    }
}
