import PDFKit
import SwiftUI

struct IntegratedProjectView: View {
    let project: IntegratedProject
    @State private var editing = false
    @State private var recording = false
    @State private var date = Date()
    @State private var busy = false
    @State private var status: String?
    @State private var returns: [ProjectPackage.Verified] = []
    private let files = IntegratedProjectFiles.local

    var body: some View {
        List {
            Section("Customer") {
                Text(project.entry.snapshot.customer.name)
                if let email = project.entry.snapshot.customer.email { Text(email) }
                if let phone = project.entry.snapshot.customer.phone { Text(phone) }
            }
            Section("Project") {
                Text(project.entry.snapshot.scope)
                LabeledContent("Phase", value: project.entry.snapshot.phase)
            }
            Section("Issued documents and images") {
                ForEach(project.entry.source.manifest.assets) { asset in
                    NavigationLink {
                        ImportedAssetView(project: project, asset: asset)
                    } label: {
                        VStack(alignment: .leading) {
                            Text(asset.title)
                            Text(asset.role.title).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityIdentifier("asset-" + asset.role.rawValue)
                }
            }
            Section("Consultation") {
                Button("Edit visit draft") { editing = true }
                NavigationLink("Room scans") { IntegratedRoomScanView(project: project) }
                Button("Record visit return") { date = Date(); recording = true }.disabled(busy)
            }
            Section("Visit history") {
                if returns.isEmpty { Text("No visits recorded") }
                ForEach(returns, id: \.manifest.packageID) { item in
                    Button {
                        perform {
                            let url = try await files.export(item)
                            status = "Exported \(url.lastPathComponent) to Consultation Packages."
                        }
                    } label: {
                        Label("Export visit " + item.manifest.visits[0].visitedAt.formatted(date: .abbreviated, time: .shortened),
                              systemImage: "square.and.arrow.up")
                    }
                    .accessibilityIdentifier("export-visit")
                    .disabled(busy)
                }
                if let status { Text(status).accessibilityIdentifier("visit-return-status") }
            }
        }
        .accessibilityIdentifier("integrated-project-content")
        .navigationTitle(project.entry.snapshot.name)
        .task {
            do { returns = try await files.returns(in: project) }
            catch { status = error.localizedDescription }
        }
        .fullScreenCover(isPresented: $editing) {
            NavigationStack { VisitDraftView(project: project.workspace) }
        }
        .sheet(isPresented: $recording) {
            NavigationStack {
                Form {
                    DatePicker("Visit date", selection: $date, in: ...Date().addingTimeInterval(1))
                    Text("Record the saved visit draft and its current room scans and annotated copies.")
                    if let status { Text(status) }
                }
                .navigationTitle("Record visit return")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { recording = false }.disabled(busy) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Record visit") {
                            perform {
                                try await files.record(project, visitedAt: date)
                                returns = try await files.returns(in: project)
                                recording = false
                                status = "Visit recorded."
                            }
                        }
                        .disabled(busy)
                    }
                }
            }
            .interactiveDismissDisabled(busy)
        }
    }

    private func perform(_ operation: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        status = nil
        Task {
            defer { busy = false }
            do { try await operation() }
            catch { status = error.localizedDescription }
        }
    }
}

private struct ImportedAssetView: View {
    let project: IntegratedProject
    let asset: ProjectPackage.Asset
    @State private var fileURL: URL?
    @State private var note = ""
    @State private var page = 1
    @State private var adding = false
    @State private var status: String?
    @State private var saving = false
    private let files = IntegratedProjectFiles.local

    var body: some View {
        Group {
            if let url = fileURL {
                if asset.mediaType == "application/pdf", let pdf = PDFDocument(url: url) {
                    ReadOnlyPDF(document: pdf).accessibilityIdentifier("imported-PDF")
                } else {
                    GeometryReader { proxy in
                        if let image = Self.thumbnail(url) {
                            Image(uiImage: image).resizable().scaledToFit()
                                .frame(width: proxy.size.width, height: proxy.size.height)
                                .accessibilityLabel(asset.title)
                        } else {
                            ContentUnavailableView("Image unavailable", systemImage: "photo")
                        }
                    }
                }
            } else if status == nil {
                ProgressView("Opening issued file")
            }
        }
        .safeAreaInset(edge: .bottom) {
            if let status { Text(status).padding().background(.regularMaterial) }
        }
        .navigationTitle(asset.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if asset.mediaType == "application/pdf" && fileURL != nil {
                Button("Annotate copy") { note = ""; page = 1; adding = true }
            }
        }
        .task {
            do { fileURL = try await files.original(asset, in: project) }
            catch { status = error.localizedDescription }
        }
        .fullScreenCover(isPresented: $adding) {
            NavigationStack {
                Form {
                    TextField("Note", text: $note, axis: .vertical)
                        .accessibilityIdentifier("annotation-note")
                    Stepper("Page \(page)", value: $page, in: 1...max(1, fileURL.flatMap(PDFDocument.init(url:))?.pageCount ?? 1))
                    Text("The note is added to a separate PDF copy for the visit return.")
                    if let status { Text(status) }
                }
                .navigationTitle("Annotate copy")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { adding = false }.disabled(saving) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Save annotated copy", action: annotate)
                            .disabled(saving || note.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                    }
                }
            }
            .interactiveDismissDisabled(saving || !note.isEmpty)
        }
    }

    private func annotate() {
        guard let url = fileURL, let pdf = PDFDocument(url: url), let sheet = pdf.page(at: page - 1) else { return }
        let bounds = sheet.bounds(for: .mediaBox)
        let annotation = PDFAnnotation(bounds: CGRect(x: bounds.minX + 12, y: bounds.minY + 12,
                                                      width: max(1, bounds.width - 24), height: min(100, bounds.height)),
                                       forType: .freeText, withProperties: nil)
        annotation.contents = note
        annotation.font = .systemFont(ofSize: 12)
        annotation.fontColor = .black
        annotation.color = UIColor(red: 1, green: 0.96, blue: 0.8, alpha: 1)
        sheet.addAnnotation(annotation)
        guard let data = pdf.dataRepresentation() else { status = "The annotated PDF copy could not be created."; return }
        saving = true
        Task {
            defer { saving = false }
            do {
                try await files.saveAnnotation(data, against: asset, in: project)
                adding = false
                status = "Annotated copy saved for the visit return."
            } catch { status = error.localizedDescription }
        }
    }

    private static func thumbnail(_ url: URL) -> UIImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil),
              let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, [
                kCGImageSourceCreateThumbnailFromImageAlways: true,
                kCGImageSourceCreateThumbnailWithTransform: true,
                kCGImageSourceThumbnailMaxPixelSize: 2200
              ] as CFDictionary) else { return nil }
        return UIImage(cgImage: thumb)
    }
}

private struct IntegratedRoomScanView: View {
    let project: IntegratedProject
    @State private var library: RoomScanLibrary?

    var body: some View {
        Group {
            if let library {
                RoomScanLibraryView(library: library, allowsLocationCreation: false,
                                    sample: fixture, projectName: project.entry.snapshot.name)
            } else {
                ProgressView("Opening room catalog")
            }
        }
        .task { library = await IntegratedProjectFiles.local.scanLibrary(project) }
    }

    private var fixture: URL? {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["CABINET_M3D_TEST"] == "1" {
            return Bundle.main.url(forResource: "fictional-room-scan", withExtension: "json")
        }
        #endif
        return nil
    }
}
