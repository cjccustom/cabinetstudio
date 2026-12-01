import SwiftUI
import UniformTypeIdentifiers

struct IntegratedProjectsView: View {
    @Environment(\.horizontalSizeClass) private var width
    @SceneStorage("integrated.project") private var selected = ""
    @State private var projects: [IntegratedProjectCatalog.Entry] = []
    @State private var preview: IntegratedProjectCatalog.Preview?
    @State private var completedPreview: IntegratedProjectCatalog.Preview?
    @State private var folder: [URL] = []
    @State private var folderOpen = false
    @State private var folderSelection: URL?
    @State private var picker = false
    @State private var pickedURL: URL?
    @State private var busy = false
    @State private var feedback: String?
    private let catalog = IntegratedProjectCatalog.local

    var body: some View {
        Group {
            if width == .regular {
                HStack(spacing: 0) {
                    NavigationStack { projectList }.frame(width: 270)
                    Divider()
                    NavigationStack {
                        if let project = projects.first(where: { $0.key == selected }) {
                            IntegratedProjectView(project: .init(entry: project)).id(project.key + project.source.fingerprint)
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
        .task {
            do { projects = try await catalog.catalog() }
            catch { feedback = error.localizedDescription }
        }
        .onOpenURL { url in
            if url.pathExtension.lowercased() == ProjectPackage.fileExtension { inspect(url) }
        }
        .sheet(isPresented: $picker, onDismiss: {
            guard let url = pickedURL else { return }
            pickedURL = nil
            inspect(url)
        }) {
            VStack(spacing: 0) {
                HStack {
                    Button("Close Files") { picker = false }
                    Spacer()
                }
                .padding()
                ProjectFilePicker { url in
                    pickedURL = url
                    picker = false
                }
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
                    if ProcessInfo.processInfo.environment["CABINET_M3D_FOLDER_TEST"] == "1" {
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
                        NavigationLink(entry.snapshot.name) { IntegratedProjectView(project: .init(entry: entry)) }
                    }
                }
            }
        }
        .navigationTitle("Projects")
    }

    private func inspect(_ url: URL) {
        operate {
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

    private func operate(_ work: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        feedback = nil
        Task {
            defer { busy = false }
            do { try await work() }
            catch { feedback = error.localizedDescription }
        }
    }
}

private struct ProjectFilePicker: UIViewControllerRepresentable {
    let complete: (URL?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(complete: complete) }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let type = UTType(exportedAs: "com.cjccustomcarpentry.cabinetstudio.exchange", conformingTo: .data)
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [type], asCopy: true)
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let complete: (URL?) -> Void
        init(complete: @escaping (URL?) -> Void) { self.complete = complete }
        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) { complete(urls.first) }
        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { complete(nil) }
    }
}
