import SwiftUI
import UniformTypeIdentifiers

struct IntegratedProjectsView: View {
    @Environment(\.horizontalSizeClass) private var width
    @SceneStorage("integrated.project") private var selected = ""
    @Environment(\.scenePhase) private var phase
    @StateObject private var sync = LabSyncCoordinator()
    @State private var syncOpen = false
    @State private var projects: [IntegratedProjectCatalog.Entry] = []
    @State private var preview: IntegratedProjectCatalog.Preview?
    @State private var completedPreview: IntegratedProjectCatalog.Preview?
    @State private var scanRoute: ScanRoute?
    @State private var stagedScan: ReceivedScanReturns.Preview?
    @State private var incomingError: String?
    private struct ScanRoute: Identifiable {
        let project: ConsultationExchange.ProjectID
        let preview: ReceivedScanReturns.Preview
        var id: URL { preview.id }
    }
    @State private var folder: [URL] = []
    @State private var folderOpen = false
    @State private var folderSelection: URL?
    @State private var picker = false
    @State private var busy = false
    @State private var feedback: String?
    private let catalog = IntegratedProjectCatalog.local
    private let exchangeType = UTType(exportedAs: "com.cjccustomcarpentry.cabinetstudio.exchange", conformingTo: .data)

    var body: some View {
        Group {
            if width == .regular {
                HStack(spacing: 0) {
                    NavigationStack { projectList }.frame(width: 270)
                    Divider()
                    NavigationStack {
                        if let project = projects.first(where: { $0.key == selected }) {
                            IntegratedProjectView(latest: .init(entry: project)).id(project.key + project.source.fingerprint)
                        } else {
                            ContentUnavailableView("Choose a project", systemImage: "folder")
                        }
                    }
                    .frame(maxWidth: .infinity)
                }
            } else {
                NavigationStack { projectList }
            }
        }
        .environmentObject(sync)
        .task {
            do { projects = try await catalog.catalog() }
            catch { feedback = error.localizedDescription }
        }
        .task {
            await sync.restore()
            projects = (try? await catalog.catalog()) ?? projects
        }
        .task(id: phase) {
            guard phase == .active else { return }
            while !Task.isCancelled {
                if sync.scope != nil {
                    await sync.run()
                    projects = (try? await catalog.catalog()) ?? projects
                }
                do { try await Task.sleep(for: .seconds(30)) }
                catch { return }
            }
        }
        .sheet(isPresented: $syncOpen, onDismiss: {
            Task { projects = (try? await catalog.catalog()) ?? projects }
        }) {
            NavigationStack {
                LabSyncPanel(sync: sync)
                    .toolbar { Button("Done") { syncOpen = false } }
            }
        }
        .onOpenURL { url in
            if url.pathExtension.lowercased() == ProjectPackage.fileExtension { inspect(url, openedExternally: true) }
        }
        .alert("Couldn’t open exchange package", isPresented: Binding(get: { incomingError != nil },
                                                                      set: { if !$0 { incomingError = nil } })) {
            Button("OK") { incomingError = nil }
        } message: {
            Text(incomingError ?? "")
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: [exchangeType]) { result in
            switch result {
            case .success(let url): inspect(url)
            case .failure(let error): feedback = error.localizedDescription
            }
        }
        .sheet(isPresented: $folderOpen, onDismiss: {
            guard let url = folderSelection else { return }
            folderSelection = nil
            inspect(url)
        }) {
            NavigationStack {
                List {
                    if folder.isEmpty {
                        Text("Copy a CSX file into the Lab’s Consultation Packages folder in Files.")
                    }
                    ForEach(folder, id: \.self) { url in
                        Button(url.lastPathComponent) { folderSelection = url; folderOpen = false }
                    }
                }
                .navigationTitle("App folder")
                .toolbar { Button("Close") { folderOpen = false } }
            }
        }
        .sheet(item: $scanRoute, onDismiss: {
            if let stagedScan {
                self.stagedScan = nil
                Task { await ReceivedScanReturns.local.dismiss(stagedScan) }
            }
        }) { route in
            NavigationStack {
                ReceivedScanReturnsView(project: route.project, initialPreview: route.preview)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Close") { scanRoute = nil }
                        }
                    }
            }
        }
        .sheet(item: $preview, onDismiss: {
            if let done = completedPreview {
                completedPreview = nil
                Task { await catalog.dismiss(done) }
            }
        }) { incoming in
            NavigationStack {
                List {
                    let manifest = incoming.project.manifest
                    if let snapshot = manifest.snapshot {
                        Section("Project") {
                            Text(snapshot.name)
                            LabeledContent("Authority", value: manifest.project.authority)
                            LabeledContent("Project ID", value: manifest.project.id)
                                .accessibilityIdentifier("import-project-id")
                            LabeledContent("Revision", value: manifest.projectRevisionID)
                            LabeledContent("Customer", value: snapshot.customer.name)
                            LabeledContent("Rooms", value: String(snapshot.rooms.count))
                        }
                    }
                    Section("Files") {
                        ForEach(manifest.assets) { Text($0.title) }
                    }
                    if case .duplicate = incoming.status { Text("This project revision is already imported.") }
                    if case .conflict(let reason) = incoming.status { Text(reason).foregroundStyle(.red) }
                    if let feedback { Text(feedback).foregroundStyle(.red) }
                }
                .navigationTitle("Project preview")
                .navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Close") { preview = nil }.disabled(busy) }
                    if incoming.status == .ready {
                        ToolbarItem(placement: .confirmationAction) {
                            Button("Approve project") { approve(incoming) }.disabled(busy)
                        }
                    }
                }
            }
            .interactiveDismissDisabled(busy)
        }
    }

    private var projectList: some View {
        List {
            Section("Import") {
                Button("Choose package from Files") { picker = true }.disabled(busy)
                Button("Choose from app folder") {
                    operate {
                        folder = try await catalog.incomingFiles()
                        folderOpen = true
                    }
                }
                .disabled(busy)
                #if DEBUG && targetEnvironment(simulator)
                if ProcessInfo.processInfo.environment["CABINET_M3D_TEST"] == "1",
                   let example = Bundle.main.url(forResource: "M3D-Desktop-Sample", withExtension: "csx") {
                    if let filename = ProcessInfo.processInfo.environment["CABINET_M3D_FILES_FIXTURE"] {
                        Button("Stage Files fixture") {
                            operate {
                                try FileManager.default.copyItem(
                                    at: example, to: URL.documentsDirectory.appending(path: filename)
                                )
                            }
                        }
                        .disabled(busy)
                    } else if ProcessInfo.processInfo.environment["CABINET_M3D_FOLDER_TEST"] == "1" {
                        Button("Stage desktop sample") {
                            operate {
                                _ = try await catalog.incomingFiles()
                                let folder = IntegratedProjectCatalog.incomingFolder
                                try FileManager.default.copyItem(at: example, to: folder.appending(path: example.lastPathComponent))
                            }
                        }
                        .disabled(busy)
                    } else {
                        Button("Preview desktop sample") { inspect(example) }.disabled(busy)
                    }
                }
                #endif
                if busy { ProgressView("Checking project package") }
                if let feedback { Text(feedback).font(.caption).foregroundStyle(.red) }
            }
            Section("Imported projects") {
                if projects.isEmpty { Text("No imported projects").foregroundStyle(.secondary) }
                ForEach(projects) { entry in
                    if width == .regular {
                        Button {
                            selected = entry.key
                        } label: { Label(entry.snapshot.name, systemImage: selected == entry.key ? "folder.fill" : "folder") }
                    } else {
                        NavigationLink(entry.snapshot.name) { IntegratedProjectView(latest: .init(entry: entry)) }
                    }
                }
            }
        }
        .navigationTitle("Projects")
        .toolbar {
            Button("Lab sync", systemImage: "arrow.trianglehead.clockwise") { syncOpen = true }
        }
    }

    private func inspect(_ url: URL, openedExternally: Bool = false) {
        if openedExternally, busy || scanRoute != nil || preview != nil || folderOpen || syncOpen {
            incomingError = "Close the current dialog and open the received file again."
            return
        }
        operate(reportExternally: openedExternally) {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            let header = try ProjectPackage.inspect(url, verifyAssets: false).manifest
            if header.direction != .project {
                let incoming = try await ReceivedScanReturns.local.preview(url, for: header.project)
                stagedScan = incoming
                selected = IntegratedProjectCatalog.key(for: header.project)
                scanRoute = ScanRoute(project: header.project, preview: incoming)
                return
            }
            let incoming = try await catalog.preview(url)
            completedPreview = incoming
            preview = incoming
        }
    }

    private func approve(_ incoming: IntegratedProjectCatalog.Preview) {
        operate {
            try await catalog.approve(incoming)
            projects = try await catalog.catalog()
            selected = IntegratedProjectCatalog.key(for: incoming.project.manifest.project)
            preview = nil
        }
    }

    private func operate(reportExternally: Bool = false, _ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        feedback = nil
        Task {
            defer { busy = false }
            do { try await work() }
            catch {
                if reportExternally { incomingError = error.localizedDescription }
                else { feedback = error.localizedDescription }
            }
        }
    }
}
