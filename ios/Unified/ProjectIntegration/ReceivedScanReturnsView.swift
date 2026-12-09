import QuickLook
import RoomPlan
import SwiftUI
import UniformTypeIdentifiers

struct ReceivedScanReturnsView: View {
    let project: ConsultationExchange.ProjectID
    private let inbox = ReceivedScanReturns.local
    private let exchangeType = UTType(exportedAs: "com.cjccustomcarpentry.cabinetstudio.exchange", conformingTo: .data)
    @State private var rooms: [ReceivedScanReturns.Room] = []
    @State private var preview: ReceivedScanReturns.Preview?
    @State private var picker = false
    @State private var structure: URL?
    @State private var busy = false
    @State private var feedback: String?

    var body: some View {
        List {
            Section {
                Button("Choose scan transfer from Files", systemImage: "folder") { picker = true }
                    .disabled(busy)
                Text("Choose a scan transfer or visit .csx from the iPhone for this project.")
                    .font(.footnote).foregroundStyle(.secondary)
                if busy { ProgressView() }
                if let feedback { Text(feedback).font(.footnote) }
            }
            if let preview {
                Section("Review before importing") {
                    LabeledContent("Issued revision", value: preview.source.manifest.projectRevisionID)
                    ForEach(preview.source.manifest.visits, id: \.revisionID) { visit in
                        LabeledContent("Visit", value: visit.visitedAt.formatted(date: .abbreviated, time: .shortened))
                    }
                    ForEach(preview.rooms) { room in roomLabel(room) }
                    Button("Approve scan import") {
                        perform {
                            try await inbox.approve(preview, for: project)
                            self.preview = nil
                            rooms = try await inbox.rooms(for: project)
                            feedback = "Scans imported."
                        }
                    }.disabled(busy)
                    Button("Cancel preview", role: .cancel) {
                        perform {
                            await inbox.dismiss(preview)
                            self.preview = nil
                        }
                    }.disabled(busy)
                }
            }
            let alignedGroups = ProjectPackage.sharedCoordinateGroups(in: rooms.map(\.scan))
            if !alignedGroups.isEmpty {
                Section("Shared-coordinate captures") {
                    ForEach(alignedGroups.indices, id: \.self) { index in
                        let scans = alignedGroups[index]
                        Button("Preview combined model (\(scans.count) rooms)", systemImage: "cube") {
                            perform { structure = try await combinedModel(scans) }
                        }.disabled(busy)
                    }
                }
            }
            let floors = Dictionary(grouping: rooms) { $0.scan.location.propertyID + "/" + $0.scan.location.floorID }
            ForEach(floors.keys.sorted(), id: \.self) { key in
                if let floorRooms = floors[key], let first = floorRooms.first {
                    Section(first.property + " · " + first.floor) {
                        ForEach(floorRooms) { room in
                            NavigationLink { ReceivedScanDetail(room: room) } label: { roomLabel(room) }
                        }
                    }
                }
            }
        }
        .navigationTitle("Received room scans")
        .quickLookPreview($structure)
        .onChange(of: structure) { previous, _ in
            if let previous { try? FileManager.default.removeItem(at: previous) }
        }
        .task {
            do { rooms = try await inbox.rooms(for: project) }
            catch { feedback = error.localizedDescription }
        }
        .fileImporter(isPresented: $picker, allowedContentTypes: [exchangeType]) { result in
            perform {
                if let preview { await inbox.dismiss(preview) }
                preview = nil
                preview = try await inbox.preview(result.get(), for: project)
            }
        }
    }

    private func combinedModel(_ scans: [ProjectPackage.Scan]) async throws -> URL {
        var originals: [CapturedRoom] = []
        for scan in scans {
            guard let room = rooms.first(where: { $0.scan == scan }),
                  let asset = room.assets.first(where: { $0.role == .scanJSON }) else {
                throw ProjectPackage.ManifestError("A shared-coordinate room has no original capture.")
            }
            let url = try await IntegratedProjectFiles.local.historicalCopy(asset, from: room.source)
            originals.append(try JSONDecoder().decode(CapturedRoom.self, from: Data(contentsOf: url, options: .mappedIfSafe)))
        }
        let built = try await StructureBuilder(options: []).capturedStructure(from: originals)
        let folder = FileManager.default.temporaryDirectory.appending(path: "Combined RoomPlan")
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        // The viewer gets a derived file. Originals stay under their immutable package IDs.
        let file = folder.appending(path: UUID().uuidString + ".usdz")
        try built.export(to: file)
        return file
    }

    private func roomLabel(_ room: ReceivedScanReturns.Room) -> some View {
        VStack(alignment: .leading) {
            Text(room.name)
            Text(room.scan.recordedAt.formatted(date: .abbreviated, time: .shortened))
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private func perform(_ operation: @escaping () async throws -> Void) {
        busy = true
        feedback = nil
        Task {
            defer { busy = false }
            do { try await operation() }
            catch { feedback = error.localizedDescription }
        }
    }
}

private struct ReceivedScanDetail: View {
    let room: ReceivedScanReturns.Room
    @State private var model: URL?
    @State private var previewModel: URL?
    @State private var original: URL?
    @State private var captured: CapturedRoom?
    @State private var feedback: String?

    var body: some View {
        List {
            Section("Capture provenance") {
                Text("RoomPlan estimate · field verification required").foregroundStyle(.orange)
                LabeledContent("Property and floor", value: room.property + " · " + room.floor)
                LabeledContent("Issued revision", value: room.source.manifest.projectRevisionID)
                LabeledContent("Capture revision", value: room.scan.revisionID)
            }
            Section("Original capture") {
                if let model { Button("View 3D model", systemImage: "cube") { previewModel = model } }
                if let original { ShareLink(item: original) { Label("Share original RoomPlan JSON", systemImage: "square.and.arrow.up") } }
                if let captured {
                    LabeledContent("Walls", value: captured.walls.count.formatted())
                    LabeledContent("Doors", value: captured.doors.count.formatted())
                    LabeledContent("Windows", value: captured.windows.count.formatted())
                    LabeledContent("Openings", value: captured.openings.count.formatted())
                }
                if let feedback { Text(feedback).font(.footnote) }
            }
        }
        .navigationTitle(room.name)
        .quickLookPreview($previewModel)
        .task {
            do {
                for asset in room.assets {
                    let url = try await IntegratedProjectFiles.local.historicalCopy(asset, from: room.source)
                    if asset.role == .scanUSDZ { model = url }
                    else { original = url }
                }
                if let original {
                    let data = try Data(contentsOf: original, options: .mappedIfSafe)
                    captured = try JSONDecoder().decode(CapturedRoom.self, from: data)
                }
            } catch {
                feedback = error.localizedDescription
            }
        }
    }
}
