import SwiftUI

@main
struct CabinetStudioLabApp: App {
    var body: some Scene {
        WindowGroup {
            UnifiedWorkspace()
                .tint(Color(red: 0.15, green: 0.45, blue: 0.57))
        }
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
            List {
                Section("Selected project") {
                    LabeledContent("Project", value: project.name)
                    if item == .projects {
                        LabeledContent("Phase", value: project.phase)
                        Text(project.scope)
                    }
                }
                switch item {
                case .projects:
                    if width != .regular {
                        Section("Fictional projects") { projectChoices() }
                    }
                case .consultation:
                    Section("Visit") {
                        NavigationLink("Edit visit draft") { VisitDraftView(project: project) }
                        Text("Visit drafts stay on this device. Use the issued packet in Files during a consultation.")
                            .foregroundStyle(.secondary)
                    }
                case .scans:
                    Section("Room capture") {
                        Text("Capture and review remain in Cabinet Consult. Future scans will be linked to a room you select for this project.")
                    }
                case .clock:
                    Section("Time tracking") {
                        Text("Shop Clock will use its existing service after project linking and commissioning.")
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

private struct VisitDraftView: View {
    let project: WorkspaceProject
    @State private var original: String?
    @State private var text = ""
    @State private var message: String?
    @State private var saving = false

    var body: some View {
        Form {
            Section("Fictional visit · \(project.name)") {
                if original != nil {
                    TextEditor(text: $text)
                        .frame(minHeight: 160)
                        .accessibilityLabel("Visit notes")
                    Button("Save draft") {
                        guard let original else { return }
                        let updated = text
                        saving = true
                        Task {
                            defer { saving = false }
                            do {
                                try await ConsultationDraftStore.local.save(updated, replacing: original, for: project.id)
                                self.original = updated
                                message = "Draft saved on this device."
                            } catch {
                                message = error.localizedDescription
                            }
                        }
                    }
                    .disabled(saving || original == text)
                }
                if let message { Text(message).font(.callout) }
                if original == nil && message == nil { ProgressView("Opening draft") }
            }
        }
        .navigationTitle("Visit draft")
        .task {
            do {
                let stored = try await ConsultationDraftStore.local.read(for: project.id)
                original = stored
                text = stored
            } catch {
                message = error.localizedDescription
            }
        }
    }
}
