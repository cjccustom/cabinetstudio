import QuickLook
import RoomPlan
import SwiftUI

struct CombinedRoomPlanInput: Identifiable {
    let id: String
    let floorID: String
    let floor: String
    let name: String
    let original: URL
}

/// Draw the captured walls in a single world x/z plane, filtered by the issued floor ID.
struct CombinedRoomPlanView: View {
    let inputs: [CombinedRoomPlanInput]
    @State private var captures: [CapturedRoom] = []
    @State private var floorID = ""
    @State private var model: URL?
    @State private var building = false
    @State private var feedback: String?

    private var floors: [CombinedRoomPlanInput] {
        var seen: Set<String> = []
        return inputs.filter { seen.insert($0.floorID).inserted }
    }

    var body: some View {
        List {
            Section {
                Text("RoomPlan estimates · field verification required").foregroundStyle(.orange)
                Text("One continuous AR coordinate space · \(inputs.count) rooms")
                    .foregroundStyle(.secondary)
            }
            if captures.count == inputs.count {
                Section("Floor plan") {
                    Picker("Floor", selection: $floorID) {
                        ForEach(floors) { Text($0.floor).tag($0.floorID) }
                    }
                    Canvas { context, size in
                        let segments = zip(inputs, captures).filter { $0.0.floorID == floorID }.flatMap { _, room in
                            room.walls.map { wall in
                                let center = wall.transform.columns.3
                                let axis = wall.transform.columns.0 * (wall.dimensions.x / 2)
                                return RoomPlanOutline.Segment(
                                    start: CGPoint(x: Double(center.x - axis.x), y: Double(center.z - axis.z)),
                                    end: CGPoint(x: Double(center.x + axis.x), y: Double(center.z + axis.z))
                                )
                            }
                        }
                        var path = Path()
                        for segment in RoomPlanOutline.fit(segments, in: size) {
                            path.move(to: segment.start)
                            path.addLine(to: segment.end)
                        }
                        context.stroke(path, with: .foreground, style: .init(lineWidth: 2, lineCap: .round))
                    }
                    .frame(height: 300)
                    .accessibilityLabel("Combined estimated wall outline")
                    ForEach(inputs.filter { $0.floorID == floorID }) { Text($0.name) }
                }
                Button("Open combined 3D model", systemImage: "cube") { buildModel() }.disabled(building)
            } else if feedback == nil {
                ProgressView("Loading original captures")
            }
            if building { ProgressView("Building combined model") }
            if let feedback { Text(feedback).foregroundStyle(.secondary) }
        }
        .navigationTitle("Combined RoomPlan")
        .task {
            do {
                let decoded = try inputs.map {
                    try JSONDecoder().decode(CapturedRoom.self, from: Data(contentsOf: $0.original, options: .mappedIfSafe))
                }
                guard Set(decoded.map(\.identifier)).count == inputs.count else {
                    throw ProjectPackage.ManifestError("The same RoomPlan capture was assigned to multiple rooms.")
                }
                captures = decoded
                floorID = floors.first?.floorID ?? ""
            } catch { feedback = error.localizedDescription }
        }
        .quickLookPreview($model)
        .onChange(of: model) { previous, _ in
            if let previous { try? FileManager.default.removeItem(at: previous) }
        }
    }

    private func buildModel() {
        feedback = nil
        building = true
        Task {
            defer { building = false }
            let file = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString + ".usdz")
            do {
                let structure = try await StructureBuilder(options: []).capturedStructure(from: captures)
                try structure.export(to: file)
                model = file
            } catch {
                try? FileManager.default.removeItem(at: file)
                feedback = error.localizedDescription
            }
        }
    }
}
