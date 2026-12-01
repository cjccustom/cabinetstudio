import SwiftUI

@main
struct CabinetStudioLabApp: App {
    var body: some Scene {
        WindowGroup {
            Group {
                if useOriginalFixtures {
                    UnifiedWorkspace()
                } else {
                    IntegratedProjectsView()
                }
            }
            .tint(Color(red: 0.15, green: 0.45, blue: 0.57))
        }
    }
    private var useOriginalFixtures: Bool {
        #if DEBUG && targetEnvironment(simulator)
        let env = ProcessInfo.processInfo.environment
        return env["CABINET_UI_TEST_RUN"] != nil && env["CABINET_M3D_TEST"] == nil
        #else
        return false
        #endif
    }

}

private enum WorkspaceArea: String, CaseIterable, Identifiable {
    case projects, consultation, scans, clock
    var id: Self { self }

    var title: String {
        switch self {
        case .projects: "Projects"
        case .consultation: "Consultation"
        case .scans: "Room Scans"
        case .clock: "Shop Clock"
        }
    }

    var icon: String {
        switch self {
        case .projects: "folder"
        case .consultation: "checklist"
        case .scans: "viewfinder"
        case .clock: "clock"
        }
    }
}

private struct UnifiedWorkspace: View {
    @Environment(\.horizontalSizeClass) private var width
    @SceneStorage("workspace.project") private var projectID = WorkspaceProject.ID.mapleKitchen.rawValue
    @SceneStorage("workspace.area") private var area = WorkspaceArea.projects
    @State private var choosingProject = false

    private var project: WorkspaceProject { WorkspaceProject.restore(projectID) }

    var body: some View {
        Group {
            if width == .regular {
                HStack(spacing: 0) {
                    NavigationStack {
                        List {
                            Section("Workspace") {
                                ForEach(WorkspaceArea.allCases) { item in
                                    Button {
                                        area = item
                                    } label: {
                                        selectionLabel(item.title, icon: item.icon, selected: area == item)
                                    }
                                    .buttonStyle(.plain)
                                }
                            }
                            Section("Fictional projects") {
                                projectChoices()
                            }
                        }
                        .listStyle(.sidebar)
                        .navigationTitle("Cabinet Studio Lab")
                        .navigationBarTitleDisplayMode(.inline)
                    }
                    .frame(width: 250)
                    Divider()
                    stack(for: area)
                        .frame(maxWidth: .infinity)
                }
            } else {
                TabView(selection: $area) {
                    ForEach(WorkspaceArea.allCases) { item in
                        stack(for: item)
                            .tabItem { Label(item.title, systemImage: item.icon) }
                            .tag(item)
                    }
                }
            }
        }
        .sheet(isPresented: $choosingProject) {
            NavigationStack {
                List { Section("Fictional projects") { projectChoices(closePicker: true) } }
                    .navigationTitle("Choose project")
                    .navigationBarTitleDisplayMode(.inline)
                    .toolbar {
                        ToolbarItem(placement: .cancellationAction) {
                            Button("Close") { choosingProject = false }
                        }
                    }
            }
        }
    }

    private func selectionLabel(_ title: String, icon: String, selected: Bool) -> some View {
        HStack {
            Label(title, systemImage: icon)
            Spacer()
            if selected { Image(systemName: "checkmark").foregroundStyle(.tint).accessibilityHidden(true) }
        }
        .contentShape(Rectangle())
        .accessibilityAddTraits(selected ? .isSelected : [])
    }

    @ViewBuilder private func projectChoices(closePicker: Bool = false) -> some View {
        ForEach(WorkspaceProject.fixtures) { item in
            Button {
                projectID = item.id.rawValue
                if closePicker { choosingProject = false }
            } label: {
                selectionLabel(item.name, icon: "folder", selected: project.id == item.id)
            }
            .buttonStyle(.plain)
        }
    }

    private func stack(for item: WorkspaceArea) -> some View {
        NavigationStack {
            Group {
                switch item {
                case .consultation:
                    ProjectConsultationView(project: project)
                case .scans:
                    ProjectRoomScans(project: project)
                case .projects, .clock:
                    List {
                        Section("Selected project") {
                            LabeledContent("Project", value: project.name)
                                .accessibilityIdentifier("selected-project")
                            if item == .projects {
                                LabeledContent("Phase", value: project.phase)
                                Text(project.scope)
                            }
                        }
                        if item == .projects && width != .regular {
                            Section("Fictional projects") { projectChoices() }
                        }
                        if item == .clock {
                            Section("Time tracking") {
                                Text("Shop Clock will use its existing service after project linking and commissioning.")
                            }
                        }
                    }
                }
            }
            .navigationTitle(item.title)
            .toolbar {
                if width != .regular && item != .projects {
                    ToolbarItem(placement: .topBarTrailing) {
                        Button("Choose project") { choosingProject = true }
                    }
                }
            }
        }
        .id(project.id)
    }
}
