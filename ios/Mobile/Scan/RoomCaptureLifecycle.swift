import Foundation

/// One attempt owns one RoomPlan view. Ignore callbacks from a stopped or superseded attempt.
struct RoomCaptureLifecycle {
    enum Phase: Equatable {
        case idle, requestingPermission, capturing, processing, ready, saving, saved
        case cancelled, interrupted, failed(String)
    }

    private(set) var phase: Phase = .idle
    private(set) var attempt: UUID?

    mutating func begin() -> UUID? {
        switch phase {
        case .idle, .cancelled, .interrupted, .failed:
            let token = UUID()
            attempt = token
            phase = .requestingPermission
            return token
        default:
            return nil
        }
    }

    @discardableResult
    mutating func advance(_ token: UUID, from expected: Phase, to next: Phase) -> Bool {
        guard token == attempt, phase == expected else { return false }
        phase = next
        return true
    }

    /// Return whether the active RoomPlan view still needs a stop.
    @discardableResult
    mutating func finish(as end: Phase) -> Bool {
        let needsStop = phase == .capturing
        attempt = nil
        phase = end
        return needsStop
    }

    @discardableResult
    mutating func interrupt() -> Bool {
        guard phase == .capturing || phase == .processing else { return false }
        return finish(as: .interrupted)
    }
}
