import AppKit
import SwiftUI
import UniformTypeIdentifiers

struct DesktopSyncPanel: View {
    let issued: URL?
    let previewReturn: (URL) -> Void
    @Environment(\.dismiss) private var dismiss
    @State private var work: NetworkSyncLab?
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
                    if reviewer == nil { Button("Enroll owner review key…") { enroll("review") } }
                    if work != nil {
                        Button("Queue issued CSX…") { chooseIssue() }
                        Text("\(queued) queued").foregroundStyle(.secondary)
                    }
                    if work != nil || reviewer != nil {
                        Button("Sync now") { perform { try await refresh() } }
                    }
                }.disabled(busy)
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
                        Button("Review " + file.deletingPathExtension().lastPathComponent + " for local archive…") {
                            perform {
                                try validateArchived(file)
                                dismiss()
                                Task { @MainActor in previewReturn(file) }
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
            perform { try restore(); try await refresh() }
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

    private func restore() throws {
        work = try vault.load("work")?.client(in: root.appending(path: "Work"))
        reviewer = try vault.load("review")?.client(in: root.appending(path: "Owner Review"))
    }

    private func enroll(_ purpose: String) {
        let picker = NSOpenPanel()
        picker.allowedContentTypes = [.json]
        picker.title = "Open the \(purpose) invitation"
        guard picker.runModal() == .OK, let file = picker.url else { return }
        perform {
            let bytes = try FileHandle(forReadingFrom: file)
            defer { try? bytes.close() }
            guard let data = try bytes.read(upToCount: 16_385), data.count <= 16_384 else {
                throw LabSyncInvitation.Error.invalid
            }
            let invitation = try JSONDecoder().decode(LabSyncInvitation.self, from: data)
            let credential = try await invitation.enroll(for: purpose, vault: vault)
            if purpose == "work" { work = try credential.client(in: root.appending(path: "Work")) }
            else { reviewer = try credential.client(in: root.appending(path: "Owner Review")) }
            try await refresh()
        }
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

    private func validateArchived(_ file: URL) throws {
        let proof = try String(contentsOf: Self.archiveProof(file), encoding: .utf8)
        let values = proof.split(separator: ":")
        guard values.count == 2, let length = Int(values[0]) else { throw NetworkSyncLab.Failure.invalidPackage }
        try SyncFeedProof.verifyFile(file, byteLength: length, digest: String(values[1]))
    }

    private func refresh() async throws {
        var sendError: (any Error)?
        if let work {
            do { _ = try await work.flush() }
            catch { sendError = error }
            queued = await work.pendingCount
        }
        if let feed = work ?? reviewer {
            let archive = root.appending(path: "Published Returns")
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
        let claim = try await reviewer.approve(review)
        self.review = nil
        try await refresh()
        message = "Published at project feed sequence \(claim.sequence)."
    }

    private func reject() async throws {
        guard let review, let reviewer else { return }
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
