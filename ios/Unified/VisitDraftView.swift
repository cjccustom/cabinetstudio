import SwiftUI

struct VisitDraftView: View {
    private enum NotesField { case discussion, decisions }

    enum Part { case notes, selections, measurements, utilities, followUps }

    let project: WorkspaceProject
    var part: Part? = nil
    var keepsRecovery = false
    @Environment(\.dismiss) private var dismiss
    @FocusState private var notesField: NotesField?
    @State private var original: VisitDraft?
    @State private var draft = VisitDraft()
    @State private var saving = false
    @State private var discarding = false
    @State private var message: String?
    @State private var saved = false
    @State private var recovered: VisitDraft?
    @State private var persisting = false

    private var dirty: Bool { original.map { $0 != draft } ?? false }

    var body: some View {
        Form {
            if original != nil {
                if part == nil || part == .notes {
                    Section("Meeting notes") {
                        TextField("Discussion", text: $draft.discussion, axis: .vertical)
                            .focused($notesField, equals: .discussion)
                            .accessibilityIdentifier("visit-discussion")
                        TextField("Decisions", text: $draft.decisions, axis: .vertical)
                            .focused($notesField, equals: .decisions)
                            .accessibilityIdentifier("visit-decisions")
                    }
                }
                if part == nil || part == .selections { selections }
                if part == nil || part == .measurements { measurements }
                if part == nil || part == .utilities { utilities }
                if part == nil || part == .followUps { followUps }
            } else if message == nil {
                ProgressView("Opening draft")
            }
        }
        .navigationTitle(title)
        .navigationBarTitleDisplayMode(.inline)
        .safeAreaInset(edge: .top, spacing: 0) {
            VStack(alignment: .leading, spacing: 8) {
                HStack {
                    Text(project.name).font(.subheadline.weight(.semibold))
                    Spacer()
                    Button("Save draft", action: save)
                        .buttonStyle(.borderedProminent)
                        .disabled(!dirty || saving || persisting)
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
                    if keepsRecovery ? (recovered.map { $0 != draft } ?? false) : dirty {
                        discarding = true
                    } else {
                        dismiss()
                    }
                }
                .disabled(saving || persisting)
            }
        }
        .interactiveDismissDisabled(dirty || saving || persisting)
        .confirmationDialog("Discard unsaved edits?", isPresented: $discarding, titleVisibility: .visible) {
            Button("Discard edits", role: .destructive) { dismiss() }
        }
        .onChange(of: draft) { _, _ in
            if keepsRecovery {
                guard draft != recovered else { return }
                persistRecovery()
            } else if dirty {
                message = nil
            }
        }
        .task {
            do {
                let current = try await ConsultationDraftStore.local.read(for: project.id)
                let offline = keepsRecovery ? try await ConsultationDraftStore.local.recovery(for: project.id) : nil
                original = current
                recovered = offline ?? current
                draft = offline ?? current
                if offline != nil {
                    saved = true
                    message = "Recovered in-progress edits."
                }
            } catch {
                message = error.localizedDescription
            }
        }
    }

    private var title: String {
        switch part {
        case .notes: "Notes and decisions"
        case .selections: "Selections"
        case .measurements: "Measurements"
        case .utilities: "Utility locations"
        case .followUps: "Follow-ups"
        case nil: "Visit draft"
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
                DisclosureGroup(entry.displayLabel.isEmpty ? "New measurement" : entry.displayLabel) {
                    if let field = entry.fieldObservation {
                        if field.standing == .verified {
                            LabeledContent("Field verified", value: "\(entry.value?.formatted() ?? "") \(entry.unit.rawValue)")
                            LabeledContent("Measured from", value: field.reference)
                            LabeledContent("Observer", value: field.observer)
                            LabeledContent("Instrument", value: field.instrument.rawValue.capitalized)
                            if let date = field.verifiedAt { LabeledContent("When", value: date.formatted()) }
                        } else {
                            structuredMeasurement($entry, field: field)
                        }
                    } else {
                        roomPicker(selection: $entry.room)
                        TextField("Label", text: $entry.label)
                        measurementValue($entry)
                        Picker("Provenance", selection: $entry.method) {
                            ForEach(VisitDraft.Method.allCases, id: \.self) { Text($0.rawValue) }
                        }
                    }
                }
                .deleteDisabled(entry.fieldObservation?.standing == .verified)
            }
            .onDelete { offsets in
                for index in offsets.reversed() where draft.measurements[index].fieldObservation?.standing != .verified {
                    draft.measurements.remove(at: index)
                }
            }
            Button("Add room dimension") {
                draft.measurements.append(.init(fieldObservation: .init()))
            }
            Button("Add other measurement") { draft.measurements.append(.init()) }
            Text("Record the measurement points and verify on site. A later reading is a separate entry.")
                .font(.caption).foregroundStyle(.secondary)
        }
    }

    private func structuredMeasurement(_ entry: Binding<VisitDraft.Measurement>, field: FieldObservation) -> some View {
        let details = Binding(get: { entry.wrappedValue.fieldObservation ?? field },
                              set: { entry.wrappedValue.fieldObservation = $0 })
        return Group {
            roomPicker(selection: entry.room)
            Picker("Dimension", selection: details.subject) {
                ForEach(FieldObservation.Subject.allCases, id: \.self) { Text($0.title) }
            }
            TextField("Measured from and to", text: details.reference)
            measurementValue(entry)
            LabeledContent("Standing", value: "Manual · verification pending")
            Picker("Instrument", selection: details.instrument) {
                ForEach(FieldObservation.Instrument.allCases, id: \.self) { Text($0.rawValue.capitalized) }
            }
            TextField("Observer", text: details.observer)
            Button("Confirm field verification") {
                var verified = details.wrappedValue
                verified.verify(at: Date())
                details.wrappedValue = verified
            }
            .disabled(entry.wrappedValue.room == nil || entry.wrappedValue.value.map { !$0.isFinite || $0 <= 0 } != false ||
                      !field.isValid || field.observer.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
        }
    }

    private func measurementValue(_ entry: Binding<VisitDraft.Measurement>) -> some View {
        Group {
            TextField("Value", value: entry.value, format: .number)
                .keyboardType(.decimalPad)
            Picker("Units", selection: entry.unit) {
                ForEach(VisitDraft.Unit.allCases, id: \.self) { Text($0.rawValue) }
            }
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

    private func persistRecovery() {
        guard !persisting, !saving, let recovered, draft != recovered else { return }
        persisting = true
        Task {
            defer { persisting = false }
            var last = recovered
            do {
                while draft != last {
                    let edited = draft
                    try await ConsultationDraftStore.local.recover(edited, replacing: last, for: project.id)
                    last = edited
                    self.recovered = edited
                }
                saved = true
                message = "In-progress edits saved on this device."
            } catch {
                saved = false
                message = error.localizedDescription
            }
        }
    }

    private func save() {
        guard let original else { return }
        notesField = nil
        let edited = draft
        saving = true
        Task {
            defer {
                saving = false
                if keepsRecovery { persistRecovery() }
            }
            do {
                try await ConsultationDraftStore.local.save(edited, replacing: original, for: project)
                if keepsRecovery { try await ConsultationDraftStore.local.clearRecovery(for: project.id, matching: edited) }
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
