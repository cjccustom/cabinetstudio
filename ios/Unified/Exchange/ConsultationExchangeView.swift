import PDFKit
import SwiftUI
import UniformTypeIdentifiers

struct ConsultationExchangeView: View {
    let project: WorkspaceProject
    private let archive = ConsultationExchangeArchive.local
    @State private var history: [ConsultationExchange] = []
    @State private var preview: ConsultationExchangeArchive.Preview?
    @State private var pickingFile = false
    @State private var showingFolder = false
    @State private var localFiles: [URL] = []
    @State private var selectedLocalFile: URL?
    @State private var recording = false
    @State private var visitDate = Date()
    @State private var busy = false
    @State private var message: String?
    @State private var failure: String?

    private var exchange: ProjectExchange { ProjectExchange(project: project) }

    var body: some View {
        List {
            if let failure { Text(failure).foregroundStyle(.red) }
            if let message { Text(message).foregroundStyle(.secondary) }
            Section("Local exchange") {
                Button("Preview package from Files") { pickingFile = true }
                Button("Preview from app folder") {
                    perform {
                        localFiles = try LocalConsultationPackages.shared.files()
                        showingFolder = true
                    }
                }
                Button("Preview fictional example") {
                    perform {
                        let bytes = try exchange.example().encoded()
                        preview = try await archive.preview(bytes, in: exchange.context)
                    }
                }
                Button("Record saved visit draft") {
                    visitDate = Date()
                    recording = true
                }
                Text("Recording a visit uses the last saved draft. Imported visits are added to history.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            .disabled(busy)
            Section("Meeting history") {
                if history.isEmpty { Text("No recorded or imported packages").foregroundStyle(.secondary) }
                ForEach(history.sorted { $0.createdAt > $1.createdAt }, id: \.packageID) { package in
                    NavigationLink {
                        ArchivedPackageView(package: package)
                    } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(package.visits.first?.visitedAt.formatted(date: .abbreviated, time: .shortened)
                                 ?? package.createdAt.formatted(date: .abbreviated, time: .shortened))
                            Text("\(package.visits.count) visit revisions · \(package.scans.count) scan revisions")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityIdentifier("meeting-package")
                }
            }
        }
        .navigationTitle("Exchange packages")
        .task {
            do { try await reload() }
            catch { failure = error.localizedDescription }
        }
        .fileImporter(isPresented: $pickingFile, allowedContentTypes: [.json]) { result in
            switch result {
            case .success(let url): previewLocalFile(url)
            case .failure(let error): failure = error.localizedDescription
            }
        }
        .sheet(isPresented: $showingFolder, onDismiss: {
            guard let url = selectedLocalFile else { return }
            selectedLocalFile = nil
            previewLocalFile(url)
        }) {
            NavigationStack {
                List {
                    if localFiles.isEmpty {
                        Text("Copy a JSON package into the app’s Consultation Packages folder in Files.")
                    }
                    ForEach(localFiles, id: \.self) { file in
                        Button(file.lastPathComponent) {
                            selectedLocalFile = file
                            showingFolder = false
                        }
                        .accessibilityIdentifier("local-exchange-file")
                    }
                }
                .navigationTitle("App folder")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close") { showingFolder = false } }
                }
            }
        }
        .sheet(item: $preview) { proposed in
            NavigationStack {
                PackageDetails(package: proposed.package) {
                    Section("Import preview") {
                        switch proposed.disposition {
                        case .ready:
                            LabeledContent("New visit revisions", value: String(proposed.newVisits))
                            LabeledContent("New issued documents", value: String(proposed.newDocuments))
                            LabeledContent("New scan revisions", value: String(proposed.newScans))
                        case .duplicate:
                            Text("Already in history. No new records to import.")
                        case .conflict(let reason):
                            Text(reason).foregroundStyle(.red)
                        }
                        if let failure { Text(failure).foregroundStyle(.red) }
                    }
                }
                .navigationTitle("Preview")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close") { preview = nil }.disabled(busy) }
                    if proposed.disposition == .ready {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Approve import") {
                                perform {
                                    try await archive.approve(proposed, in: exchange.context)
                                    preview = nil
                                    message = "Package imported into meeting history."
                                    try await reload()
                                }
                            }
                            .disabled(busy)
                        }
                    }
                }
            }
            .interactiveDismissDisabled(busy)
        }
        .sheet(isPresented: $recording) {
            NavigationStack {
                Form {
                    DatePicker("Visit date", selection: $visitDate, in: ...Date().addingTimeInterval(1))
                    Text("Create a dated history entry from the saved draft and its issued documents and room scans.")
                    if let failure { Text(failure).foregroundStyle(.red) }
                }
                .navigationTitle("Record visit")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { recording = false }.disabled(busy) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Record visit") {
                            perform {
                                let package = try await exchange.record(visitedAt: min(visitDate, Date()))
                                let checked = try await archive.preview(package.encoded(), in: exchange.context)
                                try await archive.approve(checked, in: exchange.context)
                                recording = false
                                message = "Visit recorded in meeting history."
                                try await reload()
                            }
                        }
                        .disabled(busy)
                    }
                }
            }
            .interactiveDismissDisabled(busy)
        }
    }

    private func previewLocalFile(_ url: URL) {
        perform {
            let accessed = url.startAccessingSecurityScopedResource()
            defer { if accessed { url.stopAccessingSecurityScopedResource() } }
            let bytes = try ConsultationExchange.readLocalFile(from: url)
            preview = try await archive.preview(bytes, in: exchange.context)
        }
    }

    private func reload() async throws {
        history = try await archive.history(in: exchange.context)
    }

    private func perform(_ action: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        failure = nil
        message = nil
        Task {
            defer { busy = false }
            do { try await action() }
            catch { failure = error.localizedDescription }
        }
    }
}

private struct ArchivedPackageView: View {
    let package: ConsultationExchange
    @State private var feedback: String?

    var body: some View {
        PackageDetails(package: package) {
            if let feedback { Text(feedback) }
        }
        .navigationTitle("Package details")
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Export to Files") {
                    do {
                        _ = try LocalConsultationPackages.shared.export(package)
                        feedback = "Saved to the Consultation Packages app folder."
                    } catch { feedback = error.localizedDescription }
                }
            }
        }
    }
}

private struct PackageDetails<Header: View>: View {
    let package: ConsultationExchange
    @ViewBuilder let header: () -> Header

    var body: some View {
        List {
            header()
            Section("Package") {
                LabeledContent("Project ID", value: package.project.id)
                LabeledContent("Authority", value: package.project.authority)
                LabeledContent("Created", value: package.createdAt.formatted(date: .abbreviated, time: .shortened))
            }
            if !package.documents.isEmpty {
                Section("Immutable issued documents") {
                    ForEach(package.documents, id: \.revisionID) { document in
                        NavigationLink {
                            Group {
                                if let pdf = PDFDocument(data: document.asset.bytes), pdf.pageCount > 0 {
                                    ReadOnlyPDF(document: pdf)
                                } else {
                                    ContentUnavailableView("Document unavailable", systemImage: "doc")
                                }
                            }
                            .navigationTitle(document.title)
                        } label: {
                            LabeledContent(document.title, value: document.issuedAt.formatted(date: .abbreviated, time: .omitted))
                        }
                    }
                }
            }
            ForEach(package.visits, id: \.revisionID) { visit in
                Section(visit.visitedAt.formatted(date: .abbreviated, time: .shortened)) {
                    if !visit.discussion.isEmpty { LabeledContent("Discussion", value: visit.discussion) }
                    if !visit.decisions.isEmpty { LabeledContent("Decisions", value: visit.decisions) }
                    ForEach(visit.selections) { entry in LabeledContent(entry.item, value: entry.choice + " · " + entry.status.rawValue) }
                    ForEach(visit.measurements) { entry in
                        VStack(alignment: .leading) {
                            LabeledContent(entry.label, value: "\(entry.value.formatted()) \(entry.unit.rawValue) · \(entry.provenance.title)")
                            Text(entry.location.roomID).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    ForEach(visit.utilities) { entry in LabeledContent(entry.kind.rawValue.capitalized, value: entry.description) }
                    ForEach(visit.followUps) { entry in
                        LabeledContent(entry.action, value: entry.completed ? "Completed" : "Open")
                    }
                }
            }
            if !package.scans.isEmpty {
                Section("Verified scan attachments") {
                    ForEach(package.scans, id: \.revisionID) { scan in
                        VStack(alignment: .leading, spacing: 4) {
                            Text(scan.format == .roomPlan ? "RoomPlan JSON and USDZ" : "Legacy scan JSON")
                            Text([scan.location.propertyID, scan.location.floorID, scan.location.roomID].joined(separator: " / "))
                                .font(.caption)
                            Text("Estimated geometry").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
    }
}

extension ConsultationExchange.Selection: Identifiable {}
extension ConsultationExchange.Measurement: Identifiable {}
extension ConsultationExchange.Utility: Identifiable {}
extension ConsultationExchange.FollowUp: Identifiable {}

private extension ConsultationExchange.Measurement.Provenance {
    var title: String {
        switch self {
        case .estimated: "Estimated"
        case .tapeVerified: "Tape verified"
        case .laserVerified: "Laser verified"
        }
    }
}
