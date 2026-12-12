import Foundation
import RoomPlan

@main
struct NativeRoomPlanRoundTrip {
    static func main() throws {
        let file = URL(fileURLWithPath: CommandLine.arguments[1])
        let room = try JSONDecoder().decode(CapturedRoom.self, from: Data(contentsOf: file))
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        FileHandle.standardOutput.write(try encoder.encode(room))
    }
}
