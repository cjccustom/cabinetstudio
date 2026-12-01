import CoreTransferable
import SwiftUI
import UniformTypeIdentifiers
import UIKit

struct RoomScanReview: View {
    let revision: RoomScanRevision

    var body: some View {
        Group {
            switch revision.source {
            case .legacy(let data, let scan):
                LegacyRoomScanReview(scan: scan, original: data)
            case .roomPlan(let geometry, let capturedRoom, let usdz):
                CapturedRoomReview(geometry: geometry, capturedRoom: capturedRoom, usdz: usdz)
            }
        }
        .navigationTitle("Revision \(revision.revision)")
        .navigationBarTitleDisplayMode(.inline)
    }
}

private struct LegacyRoomScanReview: View {
    let scan: LegacyRoomScan
    let original: Data
    private var unresolved: Set<String> { Set(scan.openingsNeedingWallReview) }

    var body: some View {
        List {
            Section {
                Text("Estimated · field verification required").foregroundStyle(.orange)
                Text("Original Room Scan file retained").foregroundStyle(.secondary)
            }
            Section("Export") {
                ShareLink(item: OriginalScanJSON(data: original), preview: SharePreview("Original CJC Room Scan")) {
                    Label("Share original Room Scan JSON", systemImage: "square.and.arrow.up")
                }
            }
            Section("Plan") {
                Canvas { context, size in
                    guard let layout = RoomScanPlanLayout(scan: scan, size: size) else { return }
                    var walls = Path()
                    for wall in scan.walls {
                        walls.move(to: layout.point(x: wall.start[0], z: wall.start[1]))
                        walls.addLine(to: layout.point(x: wall.end[0], z: wall.end[1]))
                    }
                    context.stroke(walls, with: .foreground, style: StrokeStyle(lineWidth: 2, lineCap: .round))
                    let unresolved = self.unresolved
                    for opening in scan.openings {
                        let center = layout.point(x: opening.center[0], z: opening.center[2])
                        let marker = CGRect(x: center.x - 4, y: center.y - 4, width: 8, height: 8)
                        if unresolved.contains(opening.id) {
                            context.stroke(Path(marker), with: .color(.orange), lineWidth: 2)
                        } else {
                            context.fill(Path(ellipseIn: marker), with: .color(.accentColor))
                        }
                    }
                }
                .frame(height: 220)
                .accessibilityLabel("Scan plan, \(scan.walls.count) wall segments, \(scan.openings.count) openings, \(unresolved.count) unresolved wall links")
                Text("Ceiling maximum reported by scan: \(scan.ceilingHeight.formatted()) in")
                    .font(.caption).foregroundStyle(.secondary)
            }
            if !scan.openings.isEmpty {
                Section("Openings") {
                    ForEach(scan.openings, id: \.id) { opening in
                        VStack(alignment: .leading) {
                            Text(opening.kind.rawValue.capitalized)
                            Text("\(opening.width.formatted()) × \(opening.height.formatted()) in")
                                .foregroundStyle(.secondary)
                            if unresolved.contains(opening.id) {
                                Text("Wall link needs review").foregroundStyle(.orange)
                            }
                        }
                    }
                }
            }
            if let measurements = scan.measurements, !measurements.isEmpty {
                Section("Measurements to verify") {
                    ForEach(Array(measurements.enumerated()), id: \.offset) { _, measurement in
                        VStack(alignment: .leading) {
                            Text(measurement.what)
                            Text(measurement.size).foregroundStyle(.secondary)
                            if let note = measurement.note, !note.isEmpty { Text(note).font(.caption) }
                        }
                    }
                }
            }
        }
    }
}

private struct CapturedRoomReview: View {
    let geometry: RoomPlanGeometry
    let capturedRoom: URL
    let usdz: URL
    @State private var exporting = false
    @State private var exportMessage: String?

    var body: some View {
        let unresolved = Set(geometry.openingsNeedingWallReview)
        List {
            Section {
                Text("Estimated · field verification required").foregroundStyle(.orange)
                Text("Original captured-room JSON and USDZ retained").foregroundStyle(.secondary)
            }
            Section("Export") {
                Button {
                    exportMessage = nil
                    exporting = true
                } label: {
                    Label("Save scan files to Files", systemImage: "folder")
                }
                if let exportMessage {
                    Text(exportMessage).font(.caption)
                }
                ShareLink(item: CapturedRoomJSON(url: capturedRoom), preview: SharePreview("RoomPlan JSON")) {
                    Label("Share RoomPlan JSON", systemImage: "square.and.arrow.up")
                }
                ShareLink(item: RoomModel(url: usdz), preview: SharePreview("Room model")) {
                    Label("Share USDZ model", systemImage: "square.and.arrow.up")
                }
                Text("Save both originals to a folder for offline access. Use the share buttons for AirDrop. Open the USDZ in Files to view the model.")
                    .font(.caption).foregroundStyle(.secondary)
            }
            Section("Captured surfaces") {
                ForEach(geometry.surfaces) { surface in
                    VStack(alignment: .leading) {
                        Text(surface.kind.rawValue.capitalized)
                        if surface.curve != nil {
                            Text("Curved surface").foregroundStyle(.secondary)
                        }
                        if unresolved.contains(surface.id) {
                            Text("Wall link needs review").foregroundStyle(.orange)
                        }
                    }
                }
            }
        }
        .sheet(isPresented: $exporting) {
            ScanFilesPicker(files: [capturedRoom, usdz]) { copies in
                exporting = false
                guard let copies else { return }
                exportMessage = copies.count == 2
                    ? "Saved captured-room.json and room.usdz to your selected folder."
                    : "Files did not confirm both copies. Check the selected folder and save again if needed."
            }
        }
    }
}

private struct ScanFilesPicker: UIViewControllerRepresentable {
    let files: [URL]
    let complete: ([URL]?) -> Void

    func makeCoordinator() -> Coordinator {
        Coordinator(complete: complete)
    }

    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        let picker = UIDocumentPickerViewController(forExporting: files, asCopy: true)
        picker.delegate = context.coordinator
        return picker
    }

    func updateUIViewController(_ controller: UIDocumentPickerViewController, context: Context) {}

    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let complete: ([URL]?) -> Void

        init(complete: @escaping ([URL]?) -> Void) {
            self.complete = complete
        }

        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            complete(urls)
        }

        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
            complete(nil)
        }
    }
}

private struct OriginalScanJSON: Transferable {
    let data: Data

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .json) { $0.data }
            .suggestedFileName("cjc-room-scan.json")
    }
}

private struct CapturedRoomJSON: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: .json) { SentTransferredFile($0.url) }
    }
}

private struct RoomModel: Transferable {
    let url: URL

    static var transferRepresentation: some TransferRepresentation {
        FileRepresentation(exportedContentType: .usdz) { SentTransferredFile($0.url) }
    }
}
