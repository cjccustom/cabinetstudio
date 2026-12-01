import SwiftUI

@main
struct CabinetConsultationApp: App {
    var body: some Scene {
        WindowGroup {
            NavigationStack {
                RoomScanLibraryView()
            }
        }
    }
}
