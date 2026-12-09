import AppKit
import LocalAuthentication
import SwiftUI
import UniformTypeIdentifiers

struct DesktopSyncPanel: View {
    let issued: URL?
    let previewReturn: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var work: NetworkSyncLab?
    @State private var workCredential: LabSyncInvitation.Credential?
    @State private var reviewCredential: LabSyncInvitation.Credential?
    @State private var scopes: [SyncFeedProof.Scope] = []
    @State private var selectedScope: SyncFeedProof.Scope?
    @State private var reviewer: NetworkSyncLab?
    @State private var inbox: [SyncFeedProof.Claims] = []
    @State private var review: NetworkSyncLab.CandidateReview?
    @State private var received: [URL] = []
    @State private var confirming = false
    @State private var confirmingReject = false
    @State private var busy = false
    @State private var queued = 0
    @State private var message = "Open a disposable Lab invitation to enroll."

    private let vault = LabSyncKeychain(service: "com.cjccustomcarpentry.cabinetstudio.exchange-desk.sync")
    private let root = URL.applicationSupportDirectory.appending(path: "Cabinet Studio Exchange/Isolated Sync")
    private var registry: URL { root.appending(path: "Projects.json") }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    Text("Isolated Lab sync").font(.title2)
                    Spacer()
                    Button("Done") { dismiss() }
                }
                HStack {
                    if work == nil { Button("Enroll publishing key…") { enroll("work") } }
                    if reviewer == nil {
                        Button("Unlock owner review…") { perform { try await unlockReview() } }
                    }
                    if work != nil {
                        Button("Queue issued CSX…") { chooseIssue() }
                        Text("\(queued) queued").foregroundStyle(.secondary)
                    }
                    if work != nil || reviewer != nil {
                        Button("Sync now") { perform { try await refresh() } }
                    }
                }.disabled(busy)
                if !scopes.isEmpty {
                    Picker("Project", selection: Binding(get: { selectedScope }, set: { select($0) })) {
                        ForEach(scopes, id: \.self) { scope in Text(scope.projectID).tag(Optional(scope)) }
                    }.disabled(busy)
                }
                if work != nil || reviewer != nil {
                    Menu("Credentials") {
                        if work != nil { Button("Renew publishing key…") { enroll("work", recovering: true) } }
                        if reviewer != nil { Button("Renew owner review key…") { enroll("review", recovering: true) } }
                    }.disabled(busy)
                }
                if reviewer != nil {
                    Text("Awaiting owner review").font(.headline)
                    if inbox.isEmpty { Text("No candidates").foregroundStyle(.secondary) }
                    ForEach(inbox, id: \.candidateID) { item in
                        Button("\(item.direction.capitalized) · \(item.packageID)") {
                            perform {
                                review = nil
                                review = try await reviewer?.review(item.candidateID)
                                message = "Verified candidate downloaded. Review its contents before publishing."
                            }
                        }.disabled(busy)
                    }
                }
                if let review {
                    Text("Verified candidate").font(.headline)
                    LabeledContent("Issued base", value: review.claims.issueFingerprint)
                    ForEach(Array(review.notes.enumerated()), id: \.offset) { row in Text(row.element) }
                    ForEach(review.assets) { asset in
                        Button(asset.title) {
                            perform {
                                guard let reviewer else { return }
                                let file = try await reviewer.attachment(asset, in: review)
                                NSWorkspace.shared.open(file)
                            }
                        }.disabled(busy)
                    }
                    HStack {
                        Button("Approve and publish…") { confirming = true }.buttonStyle(.borderedProminent)
                        Button("Reject…", role: .destructive) { confirmingReject = true }
                    }.disabled(busy)
                }
                if !received.isEmpty {
                    Text("Published returns").font(.headline)
                    ForEach(received, id: \.self) { file in
                        Button("Open " + file.deletingPathExtension().lastPathComponent + "…") {
                            perform {
                                let direction = try validateArchived(file)
                                if direction == "scanTransfer" {
                                    NSWorkspace.shared.activateFileViewerSelecting([file])
                                    message = "Scan transfer retained in the verified sync cache."
                                } else {
                                    dismiss()
                                    Task { @MainActor in previewReturn(file) }
                                }
                            }
                        }
                    }
                }
                if busy { ProgressView().controlSize(.small) }
                Text(message).foregroundStyle(.secondary).textSelection(.enabled)
            }.padding(22)
        }
        .frame(width: 620, height: 480)
        .task {
            perform { try await restore() }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(30)) }
                catch { return }
                if work != nil || reviewer != nil { perform { try await refresh() } }
            }
        }
        .confirmationDialog("Publish this exact reviewed package?", isPresented: $confirming) {
            Button("Approve with owner review key") { perform { try await approve() } }
        } message: {
            Text("This adds the package to the signed project feed.")
        }
        .confirmationDialog("Reject this exact candidate?", isPresented: $confirmingReject) {
            Button("Reject with owner review key", role: .destructive) { perform { try await reject() } }
        }
    }

    private func restore() async throws {
        workCredential = try vault.load("work")
        if let workCredential { try await discover(workCredential) }
        try await refresh()
    }

    private func authenticateOwner(_ reason: String) async throws {
        let context = LAContext()
        guard try await context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: reason) else {
            throw LAError(.authenticationFailed)
        }
    }

    private func unlockReview() async throws {
        try await authenticateOwner("Unlock Cabinet Studio Lab owner review")
        reviewCredential = try vault.load("review")
        if let reviewCredential { try await discover(reviewCredential) }
        else if let file = chooseInvitation("review") { try await applyInvitation(file, purpose: "review", recovering: false) }
        try await refresh()
    }

    private func discover(_ credential: LabSyncInvitation.Credential) async throws {
        let path = root.appending(path: credential.purpose == "work" ? "Work" : "Owner Review")
        let directory = try credential.client(in: path)
        if scopes.isEmpty {
            let saved = try? JSONDecoder().decode([SyncFeedProof.Scope].self, from: Data(contentsOf: registry))
            scopes = saved?.filter { $0.organizationID == credential.scope.organizationID } ?? [credential.scope]
        }
        try configure(selectedScope ?? credential.scope)
        if credential.purpose == "work" { try await directory.renewCredentialIfNeeded() }
        let available = try await directory.projects()
        scopes = available
        try JSONEncoder().encode(scopes).write(to: registry, options: .atomic)
        try configure(available.contains(selectedScope ?? credential.scope) ? (selectedScope ?? credential.scope) : available.first)
    }

    private func configure(_ scope: SyncFeedProof.Scope?) throws {
        selectedScope = scope
        work = try scope.flatMap { try workCredential?.client(in: root.appending(path: "Work"), for: $0) }
        reviewer = try scope.flatMap { try reviewCredential?.client(in: root.appending(path: "Owner Review"), for: $0) }
        review = nil
        inbox = []
        received = []
    }

    private func select(_ scope: SyncFeedProof.Scope?) {
        perform {
            try configure(scope)
            try await refresh()
        }
    }

    private func chooseInvitation(_ purpose: String) -> URL? {
        let picker = NSOpenPanel()
        picker.allowedContentTypes = [.json]
        picker.title = "Open the \(purpose) invitation"
        return picker.runModal() == .OK ? picker.url : nil
    }

    private func enroll(_ purpose: String, recovering: Bool = false) {
        guard let file = chooseInvitation(purpose) else { return }
        perform {
            if purpose == "review" { try await authenticateOwner("Change Cabinet Studio Lab owner review credentials") }
            try await applyInvitation(file, purpose: purpose, recovering: recovering)
        }
    }

    private func applyInvitation(_ file: URL, purpose: String, recovering: Bool) async throws {
        let bytes = try FileHandle(forReadingFrom: file)
        defer { try? bytes.close() }
        guard let data = try bytes.read(upToCount: 16_385), data.count <= 16_384 else {
            throw LabSyncInvitation.Error.invalid
        }
        let invitation = try JSONDecoder().decode(LabSyncInvitation.self, from: data)
        let credential = try await invitation.enroll(for: purpose, vault: vault, recovering: recovering)
        if purpose == "work" { workCredential = credential }
        else { reviewCredential = credential }
        try await discover(credential)
        try await refresh()
    }

    private func chooseIssue() {
        var source = issued
        if source == nil {
            let picker = NSOpenPanel()
            picker.allowedContentTypes = [UTType(filenameExtension: "csx") ?? .data]
            picker.title = "Open a previously issued project CSX"
            guard picker.runModal() == .OK else { return }
            source = picker.url
        }
        guard let source, let work else { return }
        perform {
            try await work.enqueue(source, direction: "project")
            try await refresh()
        }
    }

    nonisolated private static func archiveProof(_ file: URL) -> URL {
        file.appendingPathExtension("proof")
    }

    private func validateArchived(_ file: URL) throws -> String {
        let proof = try String(contentsOf: Self.archiveProof(file), encoding: .utf8)
        let values = proof.split(separator: ":")
        guard values.count == 2, let length = Int(values[0]) else { throw NetworkSyncLab.Failure.invalidPackage }
        try SyncFeedProof.verifyFile(file, byteLength: length, digest: String(values[1]))
        return try NetworkSyncLab.packageDirection(file)
    }

    private func refresh() async throws {
        var sendError: (any Error)?
        if let directory = work ?? reviewer {
            do {
                let discovered = try await directory.projects()
                if discovered != scopes {
                    scopes = discovered
                    try JSONEncoder().encode(scopes).write(to: registry, options: .atomic)
                    if !discovered.contains(where: { $0 == selectedScope }) { try configure(discovered.first) }
                }
            } catch { sendError = error }
        }
        if let work, let workCredential {
            queued = 0
            do { try await work.renewCredentialIfNeeded() } catch { sendError = error }
            for scope in scopes {
                do {
                    let sender = scope == selectedScope ? work :
                        try workCredential.client(in: root.appending(path: "Work"), for: scope)
                    do { _ = try await sender.flush() } catch { sendError = error }
                    queued += await sender.pendingCount
                } catch { sendError = error }
            }
        }
        if let feed = work ?? reviewer, let scope = selectedScope, let credential = workCredential ?? reviewCredential {
            let archive = credential.workspace(in: root.appending(path: "Published Returns"), for: scope)
            try FileManager.default.createDirectory(at: archive, withIntermediateDirectories: true,
                                                    attributes: [.posixPermissions: 0o700])
            try await feed.pull { claim, file in
                guard claim.direction != "project" else { return }
                let target = archive.appending(path: "Return \(claim.sequence).csx")
                let fm = FileManager.default
                if fm.fileExists(atPath: target.path) {
                    do { try SyncFeedProof.verifyFile(target, against: claim) }
                    catch { try fm.removeItem(at: target) }
                }
                if !fm.fileExists(atPath: target.path) { try fm.copyItem(at: file, to: target) }
                try SyncFeedProof.verifyFile(target, against: claim)
                try "\(claim.byteLength):\(claim.fileDigest)".write(to: Self.archiveProof(target), atomically: true,
                                                                     encoding: .utf8)
            }
            received = try FileManager.default.contentsOfDirectory(at: archive, includingPropertiesForKeys: nil)
                .filter { $0.pathExtension == "csx" }.sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedDescending }
        }
        if let reviewer { inbox = try await reviewer.inbox() }
        if let sendError { throw sendError }
        if work != nil || reviewer != nil { message = "Lab synchronization checked." }
    }

    private func approve() async throws {
        guard let review, let reviewer else { return }
        try await authenticateOwner("Approve this exact Cabinet Studio Lab candidate")
        try await reviewer.renewCredentialIfNeeded()
        let claim = try await reviewer.approve(review)
        self.review = nil
        try await refresh()
        message = "Published at project feed sequence \(claim.sequence)."
    }

    private func reject() async throws {
        guard let review, let reviewer else { return }
        try await authenticateOwner("Reject this exact Cabinet Studio Lab candidate")
        try await reviewer.renewCredentialIfNeeded()
        _ = try await reviewer.reject(review)
        self.review = nil
        try await refresh()
        message = "Candidate rejected. It was not published."
    }

    private func perform(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do { try await operation() }
            catch { message = error.localizedDescription }
        }
    }
}
