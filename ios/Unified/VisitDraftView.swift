import SwiftUI

struct VisitDraftView: View {
    private enum NotesField { case discussion, decisions }

    let project: WorkspaceProject
    @Environment(\.dismiss) private var dismiss
    @FocusState private var notesField: NotesField?
    @State private var original: VisitDraft?
    @State private var draft = VisitDraft()
    @State private var saving = false
    @State private var discarding = false
    @State private var message: String?
    @State private var saved = false

    private var dirty: Bool { original.map { $0 != draft } ?? false }

    var body: some View {
        Form {
            if original != nil {
                Section("Meeting notes") {
                    TextField("Discussion", text: $draft.discussion, axis: .vertical)
                        .focused($notesField, equals: .discussion)
                        .accessibilityIdentifier("visit-discussion")
                    TextField("Decisions", text: $draft.decisions, axis: .vertical)
                        .focused($notesField, equals: .decisions)
                        .accessibilityIdentifier("visit-decisions")
                }
                selections
                measurements
                utilities
                followUps
            } else if message == nil {
                ProgressView("Opening draft")
            }
        }
        .navigationTitle("Visit draft")
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(project.name).font(.subheadline.weight(.semibold))
                    Spacer()
                    Button("Save draft", action: save)
                        .buttonStyle(.borderedProminent)
                        .disabled(!dirty || saving)
                }
                if let message {
                    Label(message, systemImage: saved ? "checkmark.circle" : "exclamationmark.circle")
                        .font(.footnote)
                        .foregroundStyle(saved ? Color.secondary : Color.red)
                        .accessibilityIdentifier("draft-result")
                }
            }
            .padding(.horizontal, 20).padding(.vertical, 10)
            .background(.regularMaterial)
        }
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Close") {
                    if dirty { discarding = true } else { dismiss() }
                }
                .disabled(saving)
            }
        }
        .interactiveDismissDisabled(dirty || saving)
        .confirmationDialog("Discard unsaved edits?", isPresented: $discarding, titleVisibility: .visible) {
            Button("Discard edits", role: .destructive) { dismiss() }
        }
        .onChange(of: draft) { _, _ in if dirty { message = nil } }
        .task {
            do {
                let current = try await ConsultationDraftStore.local.read(for: project.id)
                original = current
                draft = current
            } catch {
                message = error.localizedDescription
            }
        }
    }

    private var selections: some View {
        Section("Customer selections") {
            ForEach($draft.selections) { $entry in
                DisclosureGroup(entry.item.isEmpty ? "New selection" : entry.item) {
                    TextField("Item", text: $entry.item)
                    TextField("Choice", text: $entry.choice)
                    Picker("Status", selection: $entry.status) {
                        ForEach(VisitDraft.SelectionStatus.allCases, id: \.self) { Text($0.rawValue) }
                    }
                }
            }
            .onDelete { draft.selections.remove(atOffsets: $0) }
            Button("Add selection") { draft.selections.append(.init()) }
        }
    }

    private var measurements: some View {
        Section("Field measurements") {
            ForEach($draft.measurements) { $entry in
                DisclosureGroup(entry.label.isEmpty ? "New measurement" : entry.label) {
                    roomPicker(selection: $entry.room)
                    TextField("Label", text: $entry.label)
                    TextField("Value", value: $entry.value, format: .number)
                        .keyboardType(.decimalPad)
                    Picker("Units", selection: $entry.unit) {
                        ForEach(VisitDraft.Unit.allCases, id: \.self) { Text($0.rawValue) }
                    }
                    Picker("Provenance", selection: $entry.method) {
                        ForEach(VisitDraft.Method.allCases, id: \.self) { Text($0.rawValue) }
                    }
                }
            }
            .onDelete { draft.measurements.remove(atOffsets: $0) }
            Button("Add measurement") { draft.measurements.append(.init()) }
            Text("Use Tape verified or Laser verified only after checking in the room. Scan geometry stays estimated.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private var utilities: some View {
        Section("Utility locations") {
            ForEach($draft.utilities) { $entry in
                DisclosureGroup(entry.location.isEmpty ? "New utility" : entry.kind.rawValue + " · " + entry.location) {
                    roomPicker(selection: $entry.room)
                    Picker("Type", selection: $entry.kind) {
                        ForEach(VisitDraft.UtilityKind.allCases, id: \.self) { Text($0.rawValue) }
                    }
                    TextField("Location or offset", text: $entry.location, axis: .vertical)
                }
            }
            .onDelete { draft.utilities.remove(atOffsets: $0) }
            Button("Add utility location") { draft.utilities.append(.init()) }
        }
    }

    private var followUps: some View {
        Section("Follow-ups") {
            ForEach($draft.followUps) { $entry in
                DisclosureGroup(entry.action.isEmpty ? "New follow-up" : entry.action) {
                    TextField("Action", text: $entry.action, axis: .vertical)
                    TextField("Owner", text: $entry.owner)
                    Toggle("Completed", isOn: $entry.completed)
                }
            }
            .onDelete { draft.followUps.remove(atOffsets: $0) }
            Button("Add follow-up") { draft.followUps.append(.init()) }
        }
    }

    private func roomPicker(selection: Binding<WorkspaceProject.Room.ID?>) -> some View {
        Picker("Room", selection: selection) {
            Text("Choose a room").tag(nil as WorkspaceProject.Room.ID?)
            ForEach(project.rooms) { room in
                Text("\(room.propertyName ?? project.property) / \(room.floor) / \(room.name)").tag(Optional(room.id))
            }
        }
    }

    private func save() {
        guard let original else { return }
        notesField = nil
        let edited = draft
        saving = true
        Task {
            defer { saving = false }
            do {
                try await ConsultationDraftStore.local.save(edited, replacing: original, for: project)
                self.original = edited
                saved = true
                message = "Draft saved on this device."
            } catch {
                saved = false
                message = error.localizedDescription
            }
        }
    }
}
