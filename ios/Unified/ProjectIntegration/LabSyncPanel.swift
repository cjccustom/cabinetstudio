import SwiftUI
import UniformTypeIdentifiers

struct LabSyncPanel: View {
    @ObservedObject var sync: LabSyncCoordinator
    @State private var picking = false

    var body: some View {
        Form {
            Section("Isolated sync") {
                Text(sync.status)
                if let scope = sync.scope {
                    LabeledContent("Project", value: scope.projectID)
                    LabeledContent("Queued packages", value: String(sync.pending))
                    LabeledContent("Imported feed position", value: String(sync.cursor))
                    Button("Synchronize now", systemImage: "arrow.trianglehead.clockwise") { Task { await sync.run() } }
                } else {
                    Button("Enroll work device", systemImage: "lock.shield") { picking = true }
                }
                if sync.busy { ProgressView() }
            }
            Text("Use the fictional lab invitation. Manual CSX import and sharing remain available.")
                .font(.footnote).foregroundStyle(.secondary)
        }
        .navigationTitle("Lab sync")
        .disabled(sync.busy)
        .fileImporter(isPresented: $picking, allowedContentTypes: [.json]) { result in
            Task { await sync.enroll(result) }
        }
    }
}

@MainActor
final class LabSyncCoordinator: ObservableObject {
    @Published private(set) var status = "Sync is not configured."
    @Published private(set) var busy = false
    @Published private(set) var scope: SyncFeedProof.Scope?
    @Published private(set) var pending = 0
    @Published private(set) var cursor = 0
    private let vault = LabSyncKeychain(service: "com.cjccustomcarpentry.cabinetstudio.lab.sync")
    private let root = ConsultationStorage.root.appending(path: "Isolated Sync")
    private var client: NetworkSyncLab?
    private var restored = false

    func restore() async {
        guard !restored else { return }
        restored = true
        do {
            if let credential = try vault.load("work") {
                try configure(credential)
                await run()
            }
        } catch { status = error.localizedDescription }
    }

    func supports(_ project: ConsultationExchange.ProjectID) -> Bool {
        scope?.projectID == project.id && scope?.projectAuthority == project.authority
    }

    func enroll(_ result: Result<URL, any Error>) async {
        guard !busy else { return }
        busy = true
        defer { busy = false }
        do {
            let file = try result.get()
            let accessed = file.startAccessingSecurityScopedResource()
            defer { if accessed { file.stopAccessingSecurityScopedResource() } }
            guard let size = try file.resourceValues(forKeys: [.fileSizeKey]).fileSize, size <= 32_768 else {
                throw LabSyncInvitation.Error.invalid
            }
            let invitation = try JSONDecoder().decode(LabSyncInvitation.self, from: Data(contentsOf: file))
            try configure(await invitation.enroll(for: "work", vault: vault))
            await synchronize()
        } catch { status = error.localizedDescription }
    }

    func queue(_ file: URL) async {
        guard let client, !busy else { return }
        busy = true
        defer { busy = false }
        do {
            try await client.enqueue(file)
            await synchronize()
        } catch { status = "Package kept locally. " + error.localizedDescription }
    }

    func run() async {
        guard client != nil, !busy else { return }
        busy = true
        defer { busy = false }
        await synchronize()
    }

    private func configure(_ credential: LabSyncInvitation.Credential) throws {
        client = try credential.client(in: root.appending(path: "Work"))
        scope = credential.scope
    }

    private func synchronize() async {
        guard let client else { return }
        status = "Synchronizing…"
        do {
            // Fetch issued bases first. Neither pull is allowed to alter the meeting draft.
            try await client.pull { claim, file in try await SignedLabImport.accept(file, claim: claim) }
            let submitted = try await client.flush()
            try await client.pull { claim, file in try await SignedLabImport.accept(file, claim: claim) }
            status = submitted.isEmpty ? "Up to date" : "Sent for owner review"
        } catch {
            status = "Sync paused. Queued files are kept for retry. " + error.localizedDescription
        }
        pending = await client.pendingCount
        cursor = await client.cursor
    }
}
