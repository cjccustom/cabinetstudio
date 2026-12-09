import PDFKit
import PencilKit
import SwiftUI

struct ConsultationInkView: View {
    let project: IntegratedProject
    let meeting: ConsultationMeeting
    let asset: ProjectPackage.Asset
    let original: URL
    let finished: () -> Void

    @Environment(\.dismiss) private var dismiss
    @State private var marks = Markup()
    @State private var ready = false
    @State private var page = 0
    @State private var erasing = false
    @State private var persisting = false
    @State private var persisted = Markup()
    @State private var exporting = false
    @State private var error: String?
    private let files = IntegratedProjectFiles.local

    private struct Markup: Codable, Equatable {
        var ink: [Int: Data] = [:]
        var note = ""
    }

    var body: some View {
        VStack(spacing: 8) {
            if ready {
                if let image = pageImage {
                    GeometryReader { geometry in
                        let width = min(geometry.size.width, geometry.size.height * image.size.width / image.size.height)
                        let height = width * image.size.height / image.size.width
                        if width > 0, height > 0 {
                            Image(uiImage: image).resizable()
                                .frame(width: width, height: height)
                                .overlay {
                                    InkCanvas(data: marks.ink[page], size: CGSize(width: width, height: height),
                                              erasing: erasing) { marks.ink[page] = $0 }
                                        .id(page)
                                        .accessibilityIdentifier("annotation-canvas")
                                }
                                .frame(maxWidth: .infinity, maxHeight: .infinity)
                        }
                    }
                    HStack {
                        Button("Previous page", systemImage: "chevron.left") { page -= 1 }.disabled(page == 0)
                        Text("Page \(page + 1) of \(pageCount)").monospacedDigit()
                        Button("Next page", systemImage: "chevron.right") { page += 1 }.disabled(page + 1 >= pageCount)
                    }
                    .labelStyle(.iconOnly)
                    .padding(.horizontal)
                } else {
                    ContentUnavailableView("Page unavailable", systemImage: "doc")
                }
                TextField("Optional note", text: $marks.note)
                    .textFieldStyle(.roundedBorder)
                    .accessibilityIdentifier("annotation-note")
                    .padding(.horizontal)
            } else if error == nil { ProgressView("Opening markup") }
            if let error { Text(error).foregroundStyle(.red).padding(.horizontal) }
        }
        .padding(.bottom, 8)
        .navigationTitle("Annotate copy")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Close") { dismiss() }.disabled(persisting || exporting)
            }
            ToolbarItemGroup(placement: .primaryAction) {
                Button(erasing ? "Draw" : "Erase", systemImage: erasing ? "pencil.tip" : "eraser") { erasing.toggle() }
                    .disabled(!ready || exporting)
                Button("Save annotated copy", action: export)
                    .disabled(!ready || persisting || exporting || (marks.ink.isEmpty && marks.note.isEmpty))
            }
        }
        .interactiveDismissDisabled(persisting || exporting)
        .task {
            do {
                if let data = try await files.annotationDraft(against: asset, in: project, meeting: meeting) {
                    marks = try JSONDecoder().decode(Markup.self, from: data)
                }
                persisted = marks
                ready = true
            } catch { self.error = error.localizedDescription }
        }
        .onChange(of: marks) { _, _ in persist() }
    }

    private var pdf: PDFDocument? {
        guard asset.mediaType == "application/pdf" else { return nil }
        return PDFDocument(url: original)
    }

    private var pageCount: Int { pdf?.pageCount ?? 1 }

    private var pageImage: UIImage? {
        if let page = pdf?.page(at: page) {
            return page.thumbnail(of: CGSize(width: 1400, height: 1400), for: .cropBox)
        }
        return ConsultationImages.thumbnail(original)
    }

    private func persist() {
        guard ready, !persisting, marks != persisted else { return }
        persisting = true
        Task {
            defer { persisting = false }
            do {
                while marks != persisted {
                    let snapshot = marks
                    let data = try JSONEncoder().encode(snapshot)
                    try await files.saveDrawing(data, against: asset, in: project, meeting: meeting)
                    persisted = snapshot
                }
            } catch { self.error = error.localizedDescription }
        }
    }

    private func export() {
        exporting = true
        Task {
            defer { exporting = false }
            do {
                let copy = try makeCopy()
                try await files.saveAnnotation(copy, against: asset, in: project, meeting: meeting)
                finished()
                dismiss()
            } catch { self.error = error.localizedDescription }
        }
    }

    private func makeCopy() throws -> Data {
        let document: PDFDocument
        if let pdf {
            document = pdf
        } else if let image = ConsultationImages.thumbnail(original),
                  let imagePage = PDFPage(image: image) {
            document = PDFDocument()
            document.insert(imagePage, at: 0)
        } else {
            throw ProjectPackage.ManifestError("The annotated copy could not be created.")
        }
        for (index, data) in marks.ink {
            guard let sheet = document.page(at: index) else { continue }
            let drawing = try PKDrawing(data: data)
            if asset.mediaType == "application/pdf", let page = sheet.pageRef {
                let bounds = PDFInkOverlay.displayedBounds(page)
                guard bounds.width > 0, bounds.height > 0 else {
                    throw ProjectPackage.ManifestError("The source PDF page has invalid bounds.")
                }
                let inkBounds = CGRect(x: 0, y: 0, width: 1000, height: 1000 * bounds.height / bounds.width)
                guard let ink = drawing.image(from: inkBounds, scale: 1.5).cgImage,
                      let bytes = PDFInkOverlay.pageData(page, ink: ink),
                      let marked = PDFDocument(data: bytes)?.page(at: 0) else {
                    throw ProjectPackage.ManifestError("The PDF ink overlay could not be saved.")
                }
                PDFInkOverlay.copyExternalLinks(from: sheet, to: marked, page: page)
                document.removePage(at: index)
                document.insert(marked, at: index)
                continue
            }
            let paper = sheet.thumbnail(of: CGSize(width: 1800, height: 1800), for: .cropBox)
            let size = paper.size
            let inkBounds = CGRect(origin: .zero, size: CGSize(width: 1000, height: 1000 * size.height / size.width))
            let ink = drawing.image(from: inkBounds, scale: 1.5)
            let format = UIGraphicsImageRendererFormat()
            format.scale = 1
            format.opaque = true
            let combined = UIGraphicsImageRenderer(size: size, format: format).image { context in
                let area = CGRect(origin: .zero, size: size)
                UIColor.white.setFill()
                context.fill(area)
                paper.draw(in: area)
                ink.draw(in: area)
            }
            guard let marked = PDFPage(image: combined) else {
                throw ProjectPackage.ManifestError("The marked page could not be rendered.")
            }
            document.removePage(at: index)
            document.insert(marked, at: index)
        }
        if !marks.note.isEmpty, let sheet = document.page(at: 0) {
            let bounds = sheet.bounds(for: .cropBox)
            let note = PDFAnnotation(bounds: CGRect(x: bounds.minX + 12, y: bounds.minY + 12,
                                                    width: max(1, bounds.width - 24), height: min(90, bounds.height)),
                                     forType: .freeText, withProperties: nil)
            note.contents = marks.note
            note.font = .systemFont(ofSize: 12)
            note.fontColor = .black
            note.color = UIColor(red: 1, green: 0.96, blue: 0.8, alpha: 1)
            sheet.addAnnotation(note)
        }
        guard let data = document.dataRepresentation() else {
            throw ProjectPackage.ManifestError("The annotated copy could not be encoded.")
        }
        return data
    }
}

private struct InkCanvas: UIViewRepresentable {
    let data: Data?
    let size: CGSize
    let erasing: Bool
    let changed: (Data?) -> Void

    func makeCoordinator() -> Coordinator { Coordinator() }

    func makeUIView(context: Context) -> PKCanvasView {
        let canvas = PKCanvasView()
        canvas.isOpaque = false
        canvas.backgroundColor = .clear
        canvas.isScrollEnabled = false
        canvas.drawingPolicy = .anyInput
        canvas.isAccessibilityElement = true
        canvas.accessibilityLabel = "Drawing canvas"
        canvas.accessibilityIdentifier = "annotation-canvas"
        canvas.delegate = context.coordinator
        return canvas
    }

    func updateUIView(_ canvas: PKCanvasView, context: Context) {
        let coordinator = context.coordinator
        coordinator.changed = changed
        let scale = size.width / 1000
        if canvas.contentSize != size { canvas.contentSize = size }
        if coordinator.scale != scale || coordinator.data != data {
            coordinator.scale = scale
            coordinator.data = data
            let drawing = data.flatMap { try? PKDrawing(data: $0) } ?? PKDrawing()
            let displayDrawing = drawing.transformed(using: CGAffineTransform(scaleX: scale, y: scale))
            coordinator.displayData = displayDrawing.dataRepresentation()
            canvas.drawing = displayDrawing
        }
        canvas.tool = erasing ? PKEraserTool(.vector) : PKInkingTool(.pen, color: .systemRed, width: 5)
    }

    final class Coordinator: NSObject, PKCanvasViewDelegate {
        var data: Data?
        var displayData: Data?
        var scale: CGFloat = 0
        var changed: ((Data?) -> Void)?

        func canvasViewDrawingDidChange(_ canvasView: PKCanvasView) {
            let current = canvasView.drawing.dataRepresentation()
            guard scale > 0, current != displayData else { return }
            displayData = current
            let transform = CGAffineTransform(scaleX: 1 / scale, y: 1 / scale)
            data = canvasView.drawing.strokes.isEmpty ? nil : canvasView.drawing.transformed(using: transform).dataRepresentation()
            changed?(data)
        }
    }
}

enum ConsultationImages {
    static func thumbnail(_ url: URL) -> UIImage? {
        guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else { return nil }
        return thumbnail(source)
    }

    static func thumbnail(_ source: CGImageSource) -> UIImage? {
        guard let thumb = CGImageSourceCreateThumbnailAtIndex(source, 0, [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceThumbnailMaxPixelSize: 2800
        ] as CFDictionary) else { return nil }
        return UIImage(cgImage: thumb)
    }
}
