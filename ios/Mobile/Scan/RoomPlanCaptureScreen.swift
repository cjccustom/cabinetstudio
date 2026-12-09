import RoomPlan
import SwiftUI

struct RoomPlanCaptureDestination: Identifiable {
    let location: RoomScanLocation
    let label: String
    var id: UUID { location.roomID }
}

struct RoomPlanCaptureScreen: View {
    let destination: RoomPlanCaptureDestination
    var library: RoomScanLibrary = .local
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var controller: RoomPlanCaptureController

    init(destination: RoomPlanCaptureDestination, library: RoomScanLibrary = .local,
         shared: RoomPlanSharedSession? = nil) {
        self.destination = destination
        self.library = library
        _controller = StateObject(wrappedValue: RoomPlanCaptureController(shared: shared))
    }

    private var phase: RoomCaptureLifecycle.Phase { controller.lifecycle.phase }

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                Text(destination.label).font(.subheadline).foregroundStyle(.secondary).padding(.horizontal)
                if let view = controller.captureView, phase == .capturing {
                    CaptureCameraView(view: view)
                    Button("Finish scan", action: controller.stop).buttonStyle(.borderedProminent).padding()
                } else {
                    Spacer()
                    status
                    Spacer()
                }
            }
            .navigationTitle("Capture room")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if phase != .saving {
                    ToolbarItem(placement: .cancellationAction) {
                        Button(phase == .saved ? "Done" : "Cancel") {
                            if phase != .saved { controller.cancel() }
                            dismiss()
                        }
                    }
                }
            }
        }
        .interactiveDismissDisabled()
        .onChange(of: scenePhase, initial: true) { _, phase in controller.setBackgrounded(phase == .background) }
        .onDisappear { if phase != .saving && phase != .saved { controller.cancel() } }
    }

    @ViewBuilder private var status: some View {
        switch phase {
        case .requestingPermission:
            ProgressView("Checking camera access…")
        case .capturing, .processing:
            ProgressView("Processing room…")
        case .ready:
            if let error = controller.saveError { Text(error).foregroundStyle(.red) }
            Text("Estimated · field verification required").foregroundStyle(.secondary)
            Button("Save scan") { Task { await controller.save(into: destination.location, using: library) } }
                .buttonStyle(.borderedProminent)
        case .saving:
            ProgressView("Saving scan…")
        case .saved:
            Label("Scan saved", systemImage: "checkmark.circle")
        case .failed(let message):
            Text(message).padding(.horizontal)
            startButton("Start again")
        case .interrupted:
            Text("Capture interrupted. Start a new scan when you’re ready.").padding(.horizontal)
            startButton("Start again")
        case .idle, .cancelled:
            startButton("Start scanning")
        }
    }

    private func startButton(_ title: String) -> some View {
        Button(title) { Task { await controller.start() } }.buttonStyle(.borderedProminent)
    }
}

private struct CaptureCameraView: UIViewRepresentable {
    let view: RoomCaptureView

    func makeUIView(context: Context) -> RoomCaptureView { view }
    func updateUIView(_ uiView: RoomCaptureView, context: Context) {}
}
