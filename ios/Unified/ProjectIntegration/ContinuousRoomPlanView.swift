import SwiftUI

struct ContinuousRoomPlanView: View {
    let property: RoomScanCatalog.Property
    let library: RoomScanLibrary
    let unavailable: Set<RoomScanLocation>
    @Environment(\.scenePhase) private var phase
    @StateObject private var shared = RoomPlanSharedSession()
    @State private var destination: RoomPlanCaptureDestination?
    @State private var groups: [[CombinedRoomPlanInput]] = []
    @State private var feedback: String?

    var body: some View {
        List {
            Section {
                Text("Keep Lab open as you walk to the next room. Save each room before moving on.")
                if shared.resetAfterInterruption {
                    Text("Shared tracking could not be verified. Earlier scans are retained and new captures may use a different coordinate space.")
                        .foregroundStyle(.orange)
                }
                if let feedback { Text(feedback).foregroundStyle(.orange) }
            }
            ForEach(property.floors) { floor in
                Section(floor.label) {
                    ForEach(floor.rooms) { room in
                        let place = RoomScanLocation(propertyID: property.id, floorID: floor.id, roomID: room.id)
                        if !unavailable.contains(place) {
                            Button(room.label, systemImage: "viewfinder") {
                                destination = .init(location: place, label: [property.label, floor.label, room.label].joined(separator: " / "))
                            }
                        }
                    }
                }
            }
            if !groups.isEmpty {
                Section("Saved combined scans") {
                    ForEach(groups.indices, id: \.self) { index in
                        NavigationLink("Review \(groups[index].count) rooms") {
                            CombinedRoomPlanView(inputs: groups[index])
                        }
                    }
                }
            }
        }
        .navigationTitle("Scan multiple rooms")
        .task { await loadGroups() }
        .onChange(of: phase) { _, phase in
            if phase == .background { shared.invalidate() }
        }
        .onDisappear {
            if destination == nil { shared.finish() }
        }
        .fullScreenCover(item: $destination, onDismiss: {
            Task { await loadGroups() }
        }) { destination in
            RoomPlanCaptureScreen(destination: destination, library: library, shared: shared)
        }
    }

    private func loadGroups() async {
        do {
            var byOrigin: [String: [CombinedRoomPlanInput]] = [:]
            for floor in property.floors {
                for room in floor.rooms {
                    let place = RoomScanLocation(propertyID: property.id, floorID: floor.id, roomID: room.id)
                    let history = try await library.history(in: place)
                    var seen: Set<String> = []
                    for revision in history.revisions.reversed() {
                        guard let space = revision.captureSpace, space.verification != nil,
                              case .roomPlan(_, let original, _) = revision.source,
                              seen.insert(space.id).inserted else { continue }
                        byOrigin[ProjectPackage.sharedReviewGroup(space: space, floorID: floor.id.uuidString), default: []].append(.init(id: revision.id.uuidString, floorID: floor.id.uuidString,
                                                                   floor: floor.label, name: room.label, original: original))
                    }
                }
            }
            groups = byOrigin.keys.sorted().compactMap { key in
                guard let inputs = byOrigin[key], inputs.count > 1 else { return nil }
                return inputs
            }
        } catch { feedback = error.localizedDescription }
    }
}
