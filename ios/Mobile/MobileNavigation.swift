import SwiftUI

enum MobileModule: String, Identifiable {
    case clock, scan, meeting, fieldwork, present, sync

    var id: Self { self }

    var title: String {
        switch self {
        case .clock: "Clock"
        case .scan: "Room Scans"
        case .meeting: "Meeting"
        case .fieldwork: "Fieldwork"
        case .present: "Present"
        case .sync: "Sync"
        }
    }

    var icon: String {
        switch self {
        case .clock: "clock"
        case .scan: "viewfinder"
        case .meeting: "person.2"
        case .fieldwork: "ruler"
        case .present: "rectangle.on.rectangle"
        case .sync: "arrow.triangle.2.circlepath"
        }
    }
}

struct MobileNavigation: View {
    @EnvironmentObject private var clock: ClockModel
    @Environment(\.horizontalSizeClass) private var width
    @State private var selection: MobileModule? = .clock

    private var modules: [MobileModule] {
        [.clock, .scan, .meeting, .fieldwork, .present, .sync]
    }

    var body: some View {
        Group {
            if width == .regular {
                NavigationSplitView {
                    List(modules, selection: $selection) { module in
                        Label {
                            VStack(alignment: .leading) {
                                Text(module.title)
                                if module != .clock && module != .scan { Text("Planned").font(.caption).foregroundStyle(.secondary) }
                            }
                        } icon: {
                            Image(systemName: module.icon)
                        }
                        .tag(module)
                    }
                    .navigationTitle("Cabinet Studio Mobile")
                    .navigationSplitViewColumnWidth(min: 200, ideal: 260)
                } detail: {
                    content(selection ?? .clock)
                }
            } else {
                TabView(selection: Binding(
                    get: { selection == .clock ? MobileModule.clock : .fieldwork },
                    set: { selection = $0 }
                )) {
                    content(.clock)
                        .tabItem { Label("Clock", systemImage: MobileModule.clock.icon) }
                        .tag(MobileModule.clock)
                    WorkspaceModules(modules: modules.filter { $0 != .clock })
                        .tabItem { Label("Workspace", systemImage: "square.grid.2x2") }
                        .tag(MobileModule.fieldwork)
                }
            }
        }
        .onChange(of: clock.showPicker) { _, open in if open { selection = .clock } }
        .onChange(of: clock.showToday) { _, open in if open { selection = .clock } }
        .onChange(of: clock.showProjects) { _, open in if open { selection = .clock } }
        .onOpenURL { url in
            guard url.scheme == ClockConfig.urlScheme else { return }
            selection = .clock
            clock.open(url)
        }
    }

    @ViewBuilder private func content(_ module: MobileModule) -> some View {
        if module == .clock {
            RootView()
        } else if module == .scan {
            NavigationStack { RoomScanLibraryView() }
        } else {
            NavigationStack { ModuleAvailability(module: module) }
        }
    }
}

private struct WorkspaceModules: View {
    let modules: [MobileModule]

    var body: some View {
        NavigationStack {
            List(modules) { module in
                NavigationLink {
                    if module == .scan {
                        RoomScanLibraryView()
                    } else {
                        ModuleAvailability(module: module)
                    }
                } label: {
                    Label {
                        VStack(alignment: .leading) {
                            Text(module.title)
                            if module != .scan { Text("Planned").font(.caption).foregroundStyle(.secondary) }
                        }
                    } icon: {
                        Image(systemName: module.icon)
                    }
                }
            }
            .navigationTitle("Workspace")
        }
    }
}

private struct ModuleAvailability: View {
    let module: MobileModule

    var body: some View {
        ContentUnavailableView(module.title, systemImage: module.icon,
                               description: Text(message))
            .navigationTitle(module.title)
    }

    private var message: LocalizedStringKey {
        if module == .present && !DeviceCapabilities().ownerAuthentication {
            return "Planned. Leaving Presenting mode will require a device passcode."
        }
        return "This module is planned for a future update."
    }
}
