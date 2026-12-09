import ARKit
import AVFoundation
import RoomPlan
import SwiftUI

private struct RoomPlanCapturePayload {
    let capturedRoom: Data
    let usdz: Data
    let geometry: RoomPlanGeometry

    static func build(from data: CapturedRoomData) async throws -> Self {
        let room = try await RoomBuilder(options: []).capturedRoom(from: data)
        try Task.checkCancellation()
        return try Self(room: room)
    }

    private init(room: CapturedRoom) throws {
        func surface(_ input: CapturedRoom.Surface, kind: RoomPlanGeometry.Surface.Kind) -> RoomPlanGeometry.Surface {
            let columns = input.transform.columns
            let transform = [columns.0, columns.1, columns.2, columns.3].flatMap {
                [Double($0.x), Double($0.y), Double($0.z), Double($0.w)]
            }
            let curve = input.curve.map {
                RoomPlanGeometry.Surface.Curve(center: [Double($0.center.x), Double($0.center.y)],
                                               radius: Double($0.radius),
                                               startRadians: $0.startAngle.converted(to: .radians).value,
                                               endRadians: $0.endAngle.converted(to: .radians).value)
            }
            return RoomPlanGeometry.Surface(id: input.identifier, kind: kind, parentID: input.parentIdentifier,
                                            dimensions: [Double(input.dimensions.x), Double(input.dimensions.y), Double(input.dimensions.z)],
                                            transform: transform,
                                            polygonCorners: input.polygonCorners.map { [Double($0.x), Double($0.y), Double($0.z)] },
                                            curve: curve)
        }

        let surfaces = room.walls.map { surface($0, kind: .wall) }
            + room.doors.map { surface($0, kind: .door) }
            + room.windows.map { surface($0, kind: .window) }
            + room.openings.map { surface($0, kind: .opening) }
            + room.floors.map { surface($0, kind: .floor) }
        geometry = RoomPlanGeometry(roomID: room.identifier, story: room.story, surfaces: surfaces)
        try geometry.validate()
        capturedRoom = try JSONEncoder().encode(room)

        let model = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".usdz")
        defer { try? FileManager.default.removeItem(at: model) }
        try room.export(to: model)
        usdz = try Data(contentsOf: model)
    }
}

/// Retains the attempt identity even when an older RoomPlan view reports back after a retry.
final class RoomPlanViewDelegate: NSObject, RoomCaptureViewDelegate {
    private let complete: @Sendable (CapturedRoomData, String?) -> Void

    init(complete: @escaping @Sendable (CapturedRoomData, String?) -> Void) {
        self.complete = complete
    }

    required init?(coder: NSCoder) { return nil }
    func encode(with coder: NSCoder) {}

    func captureView(shouldPresent data: CapturedRoomData, error: (any Error)?) -> Bool {
        complete(data, error?.localizedDescription)
        return false // This app builds the result and presents its own Save step.
    }
}

/// Owns one live AR origin for a property while the operator walks between rooms.
@MainActor
final class RoomPlanSharedSession: NSObject, ObservableObject, ARSessionDelegate {
    @Published private(set) var resetAfterInterruption = false
    private var session: ARSession?
    private var origin: String?
    private var continuity = RoomScanContinuity()
    private var polling: Task<Void, Never>?

    func camera() -> (RoomCaptureView, String) {
        if session == nil || continuity.invalidated {
            let restarted = origin != nil || resetAfterInterruption
            finish()
            session = ARSession()
            origin = UUID().uuidString.lowercased()
            continuity = RoomScanContinuity()
            resetAfterInterruption = restarted
        }
        let active = session!
        let view = RoomCaptureView(frame: .zero, arSession: active)
        if active.delegate == nil { active.delegate = self }
        if polling == nil {
            polling = Task { [weak self] in
                while !Task.isCancelled, self != nil {
                    self?.sample()
                    try? await Task.sleep(for: .milliseconds(125))
                }
            }
        }
        return (view, origin!)
    }

    func provenance(for expectedOrigin: String?) -> RoomScanCoordinateSpace? {
        sample()
        guard let origin, origin == expectedOrigin, continuity.verified else { return nil }
        return .init(id: origin, method: .continuousARSession, verification: .continuousTrackingV1)
    }

    func invalidate() {
        continuity.invalidate()
        if origin != nil { resetAfterInterruption = true }
    }

    func finish() {
        polling?.cancel()
        polling = nil
        session?.pause()
        session = nil
        origin = nil
        continuity.invalidate()
    }

    private func sample() {
        guard let frame = session?.currentFrame else { return }
        let normal: Bool
        if case .normal = frame.camera.trackingState { normal = true } else { normal = false }
        continuity.observe(timestamp: frame.timestamp, normal: normal,
                           observedAt: ProcessInfo.processInfo.systemUptime)
        if continuity.invalidated, !resetAfterInterruption { resetAfterInterruption = true }
    }

    nonisolated func sessionWasInterrupted(_ session: ARSession) {
        Task { @MainActor [weak self] in
            if self?.session === session { self?.invalidate() }
        }
    }

    nonisolated func session(_ session: ARSession, didFailWithError error: Error) {
        sessionWasInterrupted(session)
    }

    nonisolated func session(_ session: ARSession, cameraDidChangeTrackingState camera: ARCamera) {
        if case .normal = camera.trackingState { return }
        Task { @MainActor [weak self] in
            if let self, self.session === session, self.continuity.qualified { self.invalidate() }
        }
    }
}

@MainActor
final class RoomPlanCaptureController: ObservableObject {
    @Published private(set) var lifecycle = RoomCaptureLifecycle()
    @Published private(set) var captureView: RoomCaptureView?
    @Published private(set) var saveError: String?

    private var delegate: RoomPlanViewDelegate?
    private var processing: Task<Void, Never>?
    private var payload: RoomPlanCapturePayload?
    private var isBackgrounded = false
    private let shared: RoomPlanSharedSession?
    private var origin: String?
    private var stopProvenance: RoomScanCoordinateSpace?

    init(shared: RoomPlanSharedSession? = nil) { self.shared = shared }

    func start() async {
        guard let token = lifecycle.begin() else { return }
        guard DeviceCapabilities().roomCapture else {
            end(.failed("Live RoomPlan capture requires a supported LiDAR device."))
            return
        }

        let allowed: Bool
        switch AVCaptureDevice.authorizationStatus(for: .video) {
        case .authorized: allowed = true
        case .notDetermined: allowed = await AVCaptureDevice.requestAccess(for: .video)
        default: allowed = false
        }
        guard lifecycle.attempt == token else { return }
        guard allowed else {
            end(.failed("Camera access is required for RoomPlan. You can allow it in Settings."))
            return
        }
        guard !isBackgrounded else { end(.interrupted); return }
        guard lifecycle.advance(token, from: .requestingPermission, to: .capturing) else { return }

        let view: RoomCaptureView
        if let shared {
            (view, origin) = shared.camera()
        } else {
            view = RoomCaptureView(frame: .zero)
        }
        let bridge = RoomPlanViewDelegate { [weak self] data, message in
            Task { @MainActor [weak self] in
                self?.received(data, error: message, attempt: token)
            }
        }
        view.delegate = bridge
        delegate = bridge
        captureView = view
        view.captureSession.run(configuration: RoomCaptureSession.Configuration())
    }

    func stop() {
        guard let token = lifecycle.attempt,
              lifecycle.advance(token, from: .capturing, to: .processing) else { return }
        stopProvenance = shared?.provenance(for: origin)
        captureView?.captureSession.stop(pauseARSession: shared == nil)
    }

    func cancel() {
        guard lifecycle.phase != .saving else { return }
        shared?.invalidate()
        end(.cancelled)
    }

    func setBackgrounded(_ value: Bool) {
        isBackgrounded = value
        if value { shared?.invalidate() }
        if value, lifecycle.phase == .capturing || lifecycle.phase == .processing {
            releaseCapture(stopSession: lifecycle.interrupt())
        }
    }

    func save(into location: RoomScanLocation, using library: RoomScanLibrary) async {
        guard let token = lifecycle.attempt, let payload,
              lifecycle.advance(token, from: .ready, to: .saving) else { return }
        saveError = nil
        do {
            let provenance = stopProvenance.flatMap { shared?.provenance(for: $0.id) }
            _ = try await library.saveRoomPlan(payload.capturedRoom, model: payload.usdz,
                                               geometry: payload.geometry, into: location, captureSpace: provenance)
            end(.saved)
        } catch {
            lifecycle.advance(token, from: .saving, to: .ready)
            saveError = error.localizedDescription
        }
    }

    private func received(_ data: CapturedRoomData, error: String?, attempt token: UUID) {
        guard lifecycle.attempt == token, lifecycle.phase == .capturing || lifecycle.phase == .processing else { return }
        let unexpectedEnd = lifecycle.phase == .capturing
            ? "RoomPlan ended the capture before you finished it. Start a new scan."
            : nil
        if let message = error ?? unexpectedEnd {
            // RoomPlan has already ended this session when it delivers the result.
            shared?.invalidate()
            lifecycle.finish(as: .failed(message))
            releaseCapture(stopSession: false)
            return
        }
        guard processing == nil else { return }
        captureView?.delegate = nil
        captureView = nil
        delegate = nil

        processing = Task {
            do {
                let prepared = try await RoomPlanCapturePayload.build(from: data)
                guard !Task.isCancelled, lifecycle.advance(token, from: .processing, to: .ready) else { return }
                payload = prepared
                processing = nil
            } catch {
                if !Task.isCancelled, lifecycle.attempt == token { end(.failed(error.localizedDescription)) }
            }
        }
    }

    private func end(_ phase: RoomCaptureLifecycle.Phase) {
        if phase != .saved { shared?.invalidate() }
        releaseCapture(stopSession: lifecycle.finish(as: phase))
    }

    private func releaseCapture(stopSession: Bool) {
        processing?.cancel()
        processing = nil
        captureView?.delegate = nil
        if stopSession { captureView?.captureSession.stop(pauseARSession: true) }
        captureView = nil
        delegate = nil
        payload = nil
        stopProvenance = nil
        saveError = nil
    }
}
