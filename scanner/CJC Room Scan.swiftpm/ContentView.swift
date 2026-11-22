import RoomPlan
import SwiftUI

struct ContentView: View {
    @State private var name = ""
    @State private var scanning = false
    @State private var scan: ScanFile?
    @State private var files: [URL] = []
    @State private var problem: String?
    /// Sizes taken with the tape, typed in on site; they go out with the scan
    @State private var measurements: [SiteMeasurement] = []
    /// The scan's file name, and its 3D model once exported
    @State private var base = ""
    @State private var usdz: URL?

    var body: some View {
        NavigationStack {
            Form {
                if !RoomCaptureSession.isSupported {
                    Section {
                        Text("This device has no LiDAR scanner. Room scanning needs an iPhone Pro (12 Pro or later) or an iPad Pro.")
                    }
                } else {
                    Section("Room") {
                        TextField("Client and room, e.g. Pope library", text: $name)
                        Button {
                            scanning = true
                        } label: {
                            Label(scan == nil ? "Scan the room" : "Scan again", systemImage: "viewfinder")
                        }
                    }
                    Section {
                        Text("Walk slowly around the room, pointing at each wall, the floor and the ceiling. Doors and windows are picked up on the way. Tap Done when every wall is outlined.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                if let scan {
                    Section("Room size") {
                        LabeledContent("Ceiling", value: feetInches(scan.ceilingHeight))
                        ForEach(Array(scan.walls.enumerated()), id: \.element.id) { i, wall in
                            LabeledContent("Wall \(i + 1)", value: feetInches(wall.length))
                        }
                    }
                    let off = scan.corners.filter { abs($0.angle - 90) >= 0.5 }
                    if !scan.corners.isEmpty {
                        Section("Corners") {
                            if off.isEmpty {
                                Text("Every corner is within half a degree of square.").foregroundStyle(.secondary)
                            }
                            ForEach(Array(off.enumerated()), id: \.offset) { _, c in
                                LabeledContent(cornerName(c, in: scan), value: "\(String(format: "%.1f", c.angle))°, \(feetInches(c.outOver24)) out over 2'")
                            }
                        }
                    }
                    if !scan.openings.isEmpty {
                        Section("Doors and windows") {
                            ForEach(scan.openings, id: \.id) { o in
                                LabeledContent(o.kind.capitalized, value: "\(feetInches(o.width)) × \(feetInches(o.height))")
                            }
                        }
                    }
                    Section {
                        ForEach($measurements) { $m in
                            VStack(alignment: .leading, spacing: 6) {
                                TextField("What, e.g. Back wall at 84\" high", text: $m.what)
                                HStack {
                                    TextField("Size, e.g. 158 3/8", text: $m.size)
                                        .keyboardType(.numbersAndPunctuation)
                                    TextField("Note", text: $m.note)
                                }
                            }
                        }
                        .onDelete { measurements.remove(atOffsets: $0) }
                        Button {
                            measurements.append(SiteMeasurement())
                        } label: {
                            Label("Add a measurement", systemImage: "ruler")
                        }
                    } header: {
                        Text("Site measurements")
                    } footer: {
                        Text("Sizes from the tape: they go into the job's site measurements in Cabinet Studio with the scan. Swipe left to remove one.")
                    }
                    Section {
                        ShareLink(items: files) {
                            Label("Send the scan", systemImage: "square.and.arrow.up")
                        }
                        Text("Save it to the client’s Dropbox folder, or AirDrop it to your Mac. In Cabinet Studio: Design → Room → Import room scan.")
                            .font(.footnote)
                            .foregroundStyle(.secondary)
                    }
                }

                if let problem {
                    Section {
                        Text(problem).foregroundStyle(.red)
                    }
                }
            }
            .navigationTitle("CJC Room Scan")
            .onChange(of: measurements) { writeFiles() }
        }
        .fullScreenCover(isPresented: $scanning) {
            ScanScreen(
                onFinish: { room in
                    save(room)
                    scanning = false
                },
                onCancel: { scanning = false }
            )
        }
    }

    private func save(_ room: CapturedRoom) {
        let stamp = DateFormatter()
        stamp.dateFormat = "yyyy-MM-dd HHmm"
        let label = name.trimmingCharacters(in: .whitespaces).replacingOccurrences(of: "/", with: "-")
        base = "Room scan - \(label.isEmpty ? "room" : label) - \(stamp.string(from: Date()))"
        // The 3D model too, for looking at the room later
        let model = FileManager.default.temporaryDirectory.appendingPathComponent("\(base).usdz")
        usdz = (try? room.export(to: model)) != nil ? model : nil
        scan = ScanFile(room: room, name: name)
        writeFiles()
    }

    /// The scan file with the measurements as they stand, written again whenever one changes
    private func writeFiles() {
        guard var file = scan else { return }
        file.measurements = measurements.filter { !$0.what.isEmpty || !$0.size.isEmpty }
        let json = FileManager.default.temporaryDirectory.appendingPathComponent("\(base).json")
        do {
            let encoder = JSONEncoder()
            encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
            try encoder.encode(file).write(to: json)
            files = [json] + (usdz.map { [$0] } ?? [])
            problem = nil
        } catch {
            problem = "Couldn’t save the scan: \(error.localizedDescription)"
        }
    }

    /// "Walls 1 and 2": the corner's walls, numbered as they're listed above
    private func cornerName(_ c: ScanFile.Corner, in scan: ScanFile) -> String {
        let n = c.walls.compactMap { id in scan.walls.firstIndex { $0.id == id }.map { $0 + 1 } }.sorted()
        return n.count == 2 ? "Walls \(n[0]) and \(n[1])" : "Corner"
    }
}

/// Apple's scanning screen, with Done and Cancel.
struct ScanScreen: View {
    let onFinish: (CapturedRoom) -> Void
    let onCancel: () -> Void
    @StateObject private var controller = ScanController()
    @State private var finishing = false

    var body: some View {
        ZStack(alignment: .bottom) {
            CaptureViewRepresentable(controller: controller)
                .ignoresSafeArea()
            HStack {
                Button("Cancel") {
                    controller.stop()
                    onCancel()
                }
                Spacer()
                if let room = controller.result {
                    Button("Use this scan") { onFinish(room) }
                        .buttonStyle(.borderedProminent)
                } else if let failure = controller.failure {
                    Text(failure).font(.footnote).foregroundStyle(.red)
                } else {
                    Button(finishing ? "Finishing…" : "Done") {
                        finishing = true
                        controller.stop()
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(finishing)
                }
            }
            .padding()
            .background(.ultraThinMaterial)
        }
        .onAppear { controller.start() }
    }
}
