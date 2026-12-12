import SwiftUI
import UniformTypeIdentifiers

struct LabSyncPanel: View {
    @ObservedObject var sync: LabSyncCoordinator
    @State private var picking = false

    var body: some View {
        Form {
            Section("Isolated sync") {
                Text(sync.status)
                if sync.scope != nil {
                    LabeledContent("Projects", value: String(sync.projects.count))
                    LabeledContent("Queued packages", value: String(sync.pending))
                    LabeledContent("Imported feed entries", value: String(sync.cursor))
                    Button("Synchronize now", systemImage: "arrow.trianglehead.clockwise") { Task { await sync.run() } }
                    Button("Renew with a new invitation…") { picking = true }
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
    @Published private(set) var projects: [SyncFeedProof.Scope] = []
    @Published private(set) var pending = 0
    @Published private(set) var cursor = 0
    private let vault = LabSyncKeychain(service: "com.cjccustomcarpentry.cabinetstudio.lab.sync")
    private let root = ConsultationStorage.root.appending(path: "Isolated Sync")
    private var clients: [SyncFeedProof.Scope: NetworkSyncLab] = [:]
    private var credential: LabSyncInvitation.Credential?
    private var registry: URL { root.appending(path: "Projects.json") }
    private var restored = false

    func restore() async {
        guard !restored else { return }
        restored = true
        do {
            let saved = try await Task.detached(priority: .utility) { [vault] in try vault.load("work") }.value
            if let saved, credential == nil {
                try configure(saved)
                await run()
            }
        } catch { status = error.localizedDescription }
    }

    func supports(_ project: ConsultationExchange.ProjectID) -> Bool {
        projectScope(project) != nil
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
            try configure(await invitation.enroll(for: "work", vault: vault, recovering: credential != nil))
            await synchronize()
        } catch { status = error.localizedDescription }
    }

    func queue(_ file: URL, for project: ConsultationExchange.ProjectID) async {
        guard supports(project), !busy else { return }
        do { try await queueHandoff(file, for: project) }
        catch { status = "Package kept locally. " + error.localizedDescription }
    }

    func queueHandoff(_ file: URL, for project: ConsultationExchange.ProjectID) async throws {
        guard let key = projectScope(project), let client = clients[key], !busy else {
            throw ProjectPackage.ManifestError("Lab sync is busy or unavailable. Try again or share the saved scans.")
        }
        busy = true
        defer { busy = false }
        try await client.enqueue(file)
        await synchronize()
    }

    func run() async {
        guard credential != nil, !busy else { return }
        busy = true
        defer { busy = false }
        await synchronize()
    }

    private func projectScope(_ project: ConsultationExchange.ProjectID) -> SyncFeedProof.Scope? {
        projects.first { $0.projectID == project.id && $0.projectAuthority == project.authority }
    }

    private func configure(_ credential: LabSyncInvitation.Credential) throws {
        clients = [credential.scope: try credential.client(in: root.appending(path: "Work"))]
        self.credential = credential
        scope = credential.scope
        let saved = try? JSONDecoder().decode([SyncFeedProof.Scope].self, from: Data(contentsOf: registry))
        try restoreProjects(saved ?? [credential.scope], using: credential)
    }

    private func restoreProjects(_ scopes: [SyncFeedProof.Scope], using credential: LabSyncInvitation.Credential) throws {
        guard scopes.count <= 64, Set(scopes).count == scopes.count,
              scopes.allSatisfy({ $0.organizationID == credential.scope.organizationID }) else {
            throw NetworkSyncLab.Failure.invalidResponse
        }
        for scope in scopes where clients[scope] == nil {
            clients[scope] = try credential.client(in: root.appending(path: "Work"), for: scope)
        }
        projects = scopes
    }

    private func synchronize() async {
        guard let credential, let directory = clients[credential.scope] else { return }
        status = "Synchronizing…"
        var failure: (any Error)?
        var submitted = 0
        do {
            try await directory.renewCredentialIfNeeded()
            let scopes = try await directory.projects()
            try restoreProjects(scopes, using: credential)
            try JSONEncoder().encode(scopes).write(to: registry, options: .atomic)
            for scope in projects {
                guard let client = clients[scope] else { continue }
                do {
                    try await client.pull { claim, file in try await SignedLabImport.accept(file, claim: claim) }
                    submitted += try await client.flush().count
                } catch { failure = error }
            }
        } catch { failure = error }
        pending = 0
        cursor = 0
        for client in clients.values {
            pending += await client.pendingCount
            cursor += await client.cursor
        }
        if let failure {
            status = "Sync paused. Queued files are kept for retry. " + failure.localizedDescription
        } else {
            status = submitted == 0 ? "Up to date" : "Sent for owner review"
        }
    }
}
