import LocalAuthentication
import RoomPlan

struct DeviceCapabilities {
    var roomCapture: Bool { RoomCaptureSession.isSupported }
    var ownerAuthentication: Bool {
        LAContext().canEvaluatePolicy(.deviceOwnerAuthentication, error: nil)
    }
}
