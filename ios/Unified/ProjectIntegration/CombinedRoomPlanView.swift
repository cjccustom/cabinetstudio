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
    @State private var showDimensions = true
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
                Text("\(inputs.count) rooms in a shared capture session. Floor assignments organize the review. Cross-floor alignment and dimensions still require site verification.")
                    .foregroundStyle(.secondary)
            }
            if captures.count == inputs.count {
                Section("Floor plan") {
                    Picker("Floor", selection: $floorID) {
                        ForEach(floors) { Text($0.floor).tag($0.floorID) }
                    }
                    Toggle("Show estimated wall dimensions", isOn: $showDimensions)
                    let features = floorFeatures
                    Canvas { context, size in
                        let lines = RoomPlanOutline.fit(features.map(\.line), in: size)
                        for (feature, line) in zip(features, lines) {
                            var path = Path()
                            path.move(to: line.start)
                            path.addLine(to: line.end)
                            let color: Color
                            let dash: [CGFloat]
                            switch feature.kind {
                            case .wall, .floor: color = .primary; dash = []
                            case .door: color = .blue; dash = [6, 3]
                            case .window: color = .teal; dash = [2, 2]
                            case .opening: color = .orange; dash = [8, 3, 2, 3]
                            }
                            if feature.kind != .wall {
                                context.stroke(path, with: .color(Color(uiColor: .secondarySystemGroupedBackground)), lineWidth: 5)
                            }
                            context.stroke(path, with: .color(color), style: .init(lineWidth: 2, dash: dash))
                            if showDimensions, feature.kind == .wall,
                               hypot(line.end.x - line.start.x, line.end.y - line.start.y) >= 48 {
                                let point = CGPoint(x: (line.start.x + line.end.x) / 2,
                                                    y: (line.start.y + line.end.y) / 2 - 9)
                                context.draw(Text(Self.inches(feature.widthMeters)).font(.caption2), at: point)
                            }
                        }
                    }
                    .frame(height: 300)
                    .accessibilityLabel("Estimated floor plan showing walls, doors, windows and openings")
                    HStack {
                        Label("Door", systemImage: "door.left.hand.open").foregroundStyle(.blue)
                        Label("Window", systemImage: "macwindow").foregroundStyle(.teal)
                        Label("Opening", systemImage: "rectangle.dashed").foregroundStyle(.orange)
                    }.font(.caption)
                    DisclosureGroup("Estimated dimensions") {
                        ForEach(Array(features.enumerated()), id: \.offset) { index, feature in
                            LabeledContent(feature.kind.rawValue.capitalized + " " + String(index + 1),
                                           value: Self.inches(feature.widthMeters))
                        }
                    }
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

    private var floorFeatures: [RoomPlanOutline.Feature] {
        let rooms = zip(inputs, captures).filter { $0.0.floorID == floorID }.map(\.1)
        func features(_ surfaces: [CapturedRoom.Surface], kind: RoomPlanGeometry.Surface.Kind) -> [RoomPlanOutline.Feature] {
            surfaces.compactMap { surface in
                let center = surface.transform.columns.3
                let axis = surface.transform.columns.0
                return .init(kind: kind, center: .init(x: Double(center.x), y: Double(center.z)),
                             horizontalAxis: .init(x: Double(axis.x), y: Double(axis.z)),
                             widthMeters: Double(surface.dimensions.x))
            }
        }
        return rooms.flatMap { features($0.walls, kind: .wall) }
            + rooms.flatMap { features($0.doors, kind: .door) }
            + rooms.flatMap { features($0.windows, kind: .window) }
            + rooms.flatMap { features($0.openings, kind: .opening) }
    }

    private static func inches(_ meters: Double) -> String {
        let value = Measurement(value: meters, unit: UnitLength.meters).converted(to: .inches).value
        return value.formatted(.number.precision(.fractionLength(1))) + " in"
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
