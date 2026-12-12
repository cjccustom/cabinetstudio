import PDFKit
import SwiftUI

struct IntegratedProjectView: View {
    let latest: IntegratedProject
    @EnvironmentObject private var sync: LabSyncCoordinator
    @State private var pinnedProject: IntegratedProject?
    @State private var basisChoices: [IntegratedProjectCatalog.Entry] = []
    @State private var choosingBasis = false
    @Environment(\.horizontalSizeClass) private var width
    @State private var editing: DraftRoute?
    @State private var meeting: ConsultationMeeting?
    @State private var destination: Route?
    @State private var separateVisit = false
    @State private var recording = false
    @State private var includeReceivedScans = false
    @State private var receivedScanIDs: Set<String> = []
    @State private var date = Date()
    @State private var busy = false
    @State private var status: String?
    @State private var returns: [ProjectPackage.Verified] = []
    @State private var handoffTask: Task<Void, Never>?
    @State private var handoff: IntegratedProjectFiles.ScanHandoff?
    private let files = IntegratedProjectFiles.local

    private struct DraftRoute: Identifiable {
        let id = UUID()
        var part: VisitDraftView.Part? = nil
    }

    private enum Route: Hashable { case asset(String), photos, scans, receivedScans }

    private var project: IntegratedProject { pinnedProject ?? latest }

    private var complete: Bool {
        returns.contains { $0.manifest.packageID == meeting?.id }
    }

    var body: some View {
        if width == .regular {
            content.navigationDestination(item: $destination) { route in screen(route) }
        } else {
            content
        }
    }

    private var content: some View {
        List {
            Section("Customer") {
                Text(project.entry.snapshot.customer.name)
                if let email = project.entry.snapshot.customer.email { Text(email) }
                if let phone = project.entry.snapshot.customer.phone { Text(phone) }
            }
            Section("Project") {
                Text(project.entry.snapshot.scope)
                LabeledContent("Phase", value: project.entry.snapshot.phase)
                if let basis = meeting?.basis {
                    LabeledContent("Meeting issued revision", value: basis.revisionID)
                    if basis != ConsultationMeeting.Basis(latest.entry.source) {
                        LabeledContent("Latest approved revision", value: latest.entry.source.manifest.projectRevisionID)
                    }
                }
            }
            Section("Room scans") {
                if meeting != nil { NavigationLink("Room scans") { screen(.scans) } }
                handoffButton
            }
            Section("Issued documents and images") {
                ForEach(project.entry.source.manifest.assets) { asset in
                    NavigationLink {
                        screen(.asset(asset.id))
                    } label: {
                        VStack(alignment: .leading) {
                            Text(asset.title)
                            Text(asset.role.title).font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityIdentifier("asset-" + asset.role.rawValue)
                }
            }
            Section("Current meeting") {
                if complete {
                    Text("This meeting is recorded.")
                    Button("Start separate visit") { separateVisit = true }.disabled(busy)
                } else if !basisChoices.isEmpty {
                    Text("Choose the issued revision used for this saved meeting.")
                    Button("Choose issued revision") { choosingBasis = true }.disabled(busy)
                } else if meeting != nil {
                    Button("Edit visit draft") { editing = DraftRoute() }
                    NavigationLink("Site photographs") { screen(.photos) }
                    Button("Record visit return") {
                        perform {
                            let approved = try await ReceivedScanReturns.local.acceptedScans(for: project.entry.source)
                            let recorded = Set(returns.flatMap { $0.manifest.scans.map(\.revisionID) })
                            receivedScanIDs = Set(approved.map(\.id)).subtracting(recorded)
                            includeReceivedScans = !receivedScanIDs.isEmpty
                            date = Date()
                            recording = true
                        }
                    }.disabled(busy)
                }
            }
            Section("Transferred scans") {
                NavigationLink("Received room scans") { screen(.receivedScans) }
            }
            Section("Visit history") {
                if returns.isEmpty { Text("No visits recorded") }
                ForEach(returns, id: \.manifest.packageID) { item in
                    NavigationLink {
                        RecordedConsultationView(item: item, project: project)
                    } label: {
                        VStack(alignment: .leading) {
                            Text(item.manifest.visits[0].visitedAt.formatted(date: .abbreviated, time: .shortened))
                            let open = item.manifest.visits[0].followUps.filter { !$0.completed }.count
                            let decisions = item.manifest.visits[0].selections.filter { $0.status != .selected }.count
                            Text("\(open) open follow-ups · \(decisions) pending selections")
                                .font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    .accessibilityIdentifier("recorded-consultation")
                    if sync.supports(project.entry.id) {
                        Button("Queue visit for sync", systemImage: "arrow.up.circle") {
                            Task { await sync.queue(item.file, for: project.entry.id) }
                        }.disabled(sync.busy)
                    }
                    Button {
                        perform {
                            let url = try await files.export(item)
                            status = "Exported \(url.lastPathComponent) to Consultation Packages."
                        }
                    } label: {
                        Label("Export visit " + item.manifest.visits[0].visitedAt.formatted(date: .abbreviated, time: .shortened),
                              systemImage: "square.and.arrow.up")
                    }
                    .accessibilityIdentifier("export-visit")
                    .disabled(busy)
                }
            }
        }
        .accessibilityIdentifier("integrated-project-content")
        .navigationTitle(project.entry.snapshot.name)
        .background {
            ScanHandoffPresenter(handoff: handoff) { id, result in
                guard handoff?.id == id else { return }
                handoff = nil
                switch result {
                case .shared: status = "Share completed."
                case .cancelled: status = nil
                case .failed(let message): status = message
                }
            }
        }
        .onDisappear { handoffTask?.cancel() }
        .safeAreaInset(edge: .bottom, spacing: 0) {
            if let status {
                Text(status)
                    .font(.footnote)
                    .accessibilityIdentifier("visit-return-status")
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .padding(12)
                    .background(.regularMaterial)
            }
        }
        .task {
            do {
                returns = try await files.returns(in: latest)
                apply(try await files.openMeeting(in: latest))
            }
            catch { status = error.localizedDescription }
        }
        .toolbar {
            if width == .regular, meeting != nil {
                Menu("Workspace", systemImage: "rectangle.split.2x1") {
                    if !complete {
                        Section("Meeting") {
                            Button("Notes and decisions") { editing = DraftRoute(part: .notes) }
                            Button("Selections") { editing = DraftRoute(part: .selections) }
                            Button("Measurements") { editing = DraftRoute(part: .measurements) }
                            Button("Utility locations") { editing = DraftRoute(part: .utilities) }
                            Button("Follow-ups") { editing = DraftRoute(part: .followUps) }
                            Button("Site photographs") { destination = .photos }
                        }
                    }
                    Section("Project files") {
                        ForEach(project.entry.source.manifest.assets) { asset in
                            Button(asset.title) { destination = .asset(asset.id) }
                        }
                        Button("Room scans") { destination = .scans }
                        Button("Received room scans") { destination = .receivedScans }
                    }
                }
            }
        }
        .fullScreenCover(item: $editing) { route in
            if let meeting {
                NavigationStack {
                    VisitDraftView(project: project.workspace(for: meeting), part: route.part, keepsRecovery: true)
                }
            }
        }
        .confirmationDialog("Choose the issued revision used for this meeting", isPresented: $choosingBasis, titleVisibility: .visible) {
            ForEach(basisChoices, id: \.source.fingerprint) { choice in
                Button(choice.source.manifest.projectRevisionID) {
                    perform {
                        let basis = ConsultationMeeting.Basis(choice.source)
                        apply(try await files.chooseIssuedRevision(basis, in: latest))
                    }
                }
            }
        } message: {
            Text("This saved meeting predates revision binding. Its notes and attachments will stay with the revision you choose.")
        }
        .confirmationDialog("Start a separate visit?", isPresented: $separateVisit, titleVisibility: .visible) {
            Button("Start new visit") {
                perform {
                    guard let meeting else { return }
                    self.meeting = try await files.newMeeting(in: latest, after: meeting)
                    pinnedProject = latest
                    status = "New visit started."
                }
            }
        } message: {
            Text("The recorded visit stays in history. Unfinished follow-ups and pending selections carry forward. Notes and attachments stay with the recorded visit.")
        }
        .sheet(isPresented: $recording) {
            NavigationStack {
                Form {
                    DatePicker("Visit date", selection: $date, in: ...Date().addingTimeInterval(1))
                    Text("Record this meeting with its notes, saved marked copies, photographs, and new room scan revisions.")
                    if !receivedScanIDs.isEmpty {
                        Toggle("Include \(receivedScanIDs.count) approved scan revisions from another device", isOn: $includeReceivedScans)
                        Text("The return keeps their original capture bytes and estimated provenance.")
                            .foregroundStyle(.secondary)
                    }
                    if let status { Text(status) }
                }
                .navigationTitle("Record visit return")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Cancel") { recording = false }.disabled(busy) }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Record visit") {
                            perform {
                                guard let meeting else { return }
                                try await files.record(project, meeting: meeting, visitedAt: date,
                                                       receivedInbox: includeReceivedScans ? .local : nil,
                                                       receivedRevisionIDs: receivedScanIDs)
                                returns = try await files.returns(in: project)
                                recording = false
                                status = "Visit recorded."
                            }
                        }
                        .disabled(busy)
                    }
                }
            }
            .interactiveDismissDisabled(busy)
        }
    }

    private var handoffButton: some View {
        Button {
            prepareHandoff(sendToSync: false)
        } label: {
            if handoffTask != nil {
                ProgressView("Preparing saved scans")
            } else {
                Label("Hand off saved scans", systemImage: "square.and.arrow.up")
            }
        }
        .accessibilityIdentifier("handoff-saved-scans")
        .disabled(meeting == nil || handoffTask != nil || handoff != nil || busy)
        .contextMenu {
            if sync.supports(project.entry.id) {
                Button("Queue in Lab sync", systemImage: "arrow.up.circle") {
                    prepareHandoff(sendToSync: true)
                }
                .disabled(sync.busy)
            }
        }
    }

    private func prepareHandoff(sendToSync: Bool) {
        guard meeting != nil, handoffTask == nil, handoff == nil, !busy else { return }
        let selected = project
        status = nil
        handoffTask = Task {
            defer { handoffTask = nil }
            do {
                let prepared = try await files.prepareScanHandoff(selected)
                guard !Task.isCancelled else { prepared.discard(); return }
                if sendToSync {
                    defer { prepared.discard() }
                    try await sync.queueHandoff(prepared.file, for: selected.entry.id)
                    status = sync.status
                } else {
                    handoff = prepared
                }
            } catch is CancellationError {
                return
            } catch {
                status = error.localizedDescription
            }
        }
    }

    private func apply(_ opening: IntegratedProjectFiles.MeetingOpening) {
        switch opening {
        case .bound(let active, let issued):
            meeting = active
            pinnedProject = issued
            basisChoices = []
        case .needsIssuedRevision(let choices):
            meeting = nil
            pinnedProject = nil
            basisChoices = choices
        }
    }

    @ViewBuilder
    private func screen(_ route: Route) -> some View {
        switch route {
        case .asset(let id):
            if let asset = project.entry.source.manifest.assets.first(where: { $0.id == id }) {
                ImportedAssetView(project: project, asset: asset, meeting: complete ? nil : meeting)
            }
        case .photos:
            if let meeting { ConsultationPhotosView(project: project, meeting: meeting) }
        case .scans:
            IntegratedRoomScanView(project: project)
        case .receivedScans:
            ReceivedScanReturnsView(project: latest.entry.id)
        }
    }

    private func perform(_ operation: @escaping () async throws -> Void) {
        guard !busy else { return }
        busy = true
        status = nil
        Task {
            defer { busy = false }
            do { try await operation() }
            catch { status = error.localizedDescription }
        }
    }
}

private struct ImportedAssetView: View {
    let project: IntegratedProject
    let asset: ProjectPackage.Asset
    let meeting: ConsultationMeeting?
    @State private var fileURL: URL?
    @State private var marking = false
    @State private var status: String?
    private let files = IntegratedProjectFiles.local

    var body: some View {
        Group {
            if let url = fileURL {
                if asset.mediaType == "application/pdf", let pdf = PDFDocument(url: url) {
                    ReadOnlyPDF(document: pdf).accessibilityIdentifier("imported-PDF")
                } else if let image = ConsultationImages.thumbnail(url) {
                    Image(uiImage: image).resizable().scaledToFit().accessibilityLabel(asset.title)
                } else {
                    ContentUnavailableView("Issued file unavailable", systemImage: "doc")
                }
            } else if status == nil {
                ProgressView("Opening issued file")
            }
        }
        .safeAreaInset(edge: .bottom) {
            if let status { Text(status).padding().background(.regularMaterial) }
        }
        .navigationTitle(asset.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if meeting != nil, fileURL != nil, [.proposal, .drawings, .rendering].contains(asset.role) {
                Button("Annotate copy") { marking = true }
            }
        }
        .task {
            do { fileURL = try await files.original(asset, in: project) }
            catch { status = error.localizedDescription }
        }
        .fullScreenCover(isPresented: $marking) {
            if let meeting, let fileURL {
                NavigationStack {
                    ConsultationInkView(project: project, meeting: meeting, asset: asset, original: fileURL) {
                        status = "Annotated copy saved for the visit return."
                    }
                }
            }
        }
    }
}

private struct RecordedConsultationView: View {
    let item: ProjectPackage.Verified
    let project: IntegratedProject

    var body: some View {
        List {
            ForEach(item.manifest.visits, id: \.revisionID) { visit in
                Section("Meeting notes") {
                    LabeledContent("Date", value: visit.visitedAt.formatted())
                    LabeledContent("Issued revision", value: item.manifest.projectRevisionID)
                    if !visit.discussion.isEmpty { Text(visit.discussion) }
                    if !visit.decisions.isEmpty { LabeledContent("Decisions", value: visit.decisions) }
                }
                Section("Selections") {
                    ForEach(visit.selections, id: \.id) { row in
                        LabeledContent(row.item, value: row.choice + " · " + row.status.rawValue.capitalized)
                    }
                }
                Section("Measurements and utilities") {
                    ForEach(visit.measurements, id: \.id) { row in
                        LabeledContent(row.label, value: "\(row.value.formatted()) \(row.unit.rawValue) · \(row.standingLabel)")
                        Text(location(row.location)).font(.caption)
                    }
                    ForEach(visit.utilities, id: \.id) { row in
                        LabeledContent(row.kind.rawValue.capitalized, value: row.description)
                        Text(location(row.location)).font(.caption)
                    }
                }
                Section("Follow-ups") {
                    ForEach(visit.followUps, id: \.id) { row in
                        Label(row.action, systemImage: row.completed ? "checkmark.circle" : "circle")
                        if !row.owner.isEmpty { Text(row.owner).font(.caption) }
                    }
                }
                Section("Site photographs") {
                    ForEach((item.manifest.sitePhotos ?? []).filter { $0.visitID == visit.visitID }) { photo in
                        Text(location(photo.location))
                        if let asset = item.manifest.assets.first(where: { $0.id == photo.assetID }) {
                            NavigationLink(asset.title) {
                                ConsultationPhotoPreview(title: asset.title) {
                                    try await IntegratedProjectFiles.local.historicalCopy(asset, from: item)
                                }
                            }
                        }
                    }
                }
            }
        }
        .navigationTitle("Recorded visit")
    }

    private func location(_ location: ConsultationExchange.Location) -> String {
        guard let room = project.entry.snapshot.rooms.first(where: { $0.location == location }) else { return location.roomID }
        return [room.propertyName, room.floorName, room.roomName].joined(separator: " / ")
    }
}

private struct IntegratedRoomScanView: View {
    let project: IntegratedProject
    @State private var library: RoomScanLibrary?
    @State private var propertyToScan: RoomScanCatalog.Property?

    private var previousLocations: Set<RoomScanLocation> {
        Set(project.entry.snapshot.rooms.filter { $0.retired == true }.map { project.nativeLocation($0.location) })
    }

    var body: some View {
        Group {
            if let library {
                RoomScanLibraryView(library: library, allowsLocationCreation: false,
                                    sample: fixture, projectName: project.entry.snapshot.name, unavailable: previousLocations)
            } else {
                ProgressView("Opening room catalog")
            }
        }
        .task { library = await IntegratedProjectFiles.local.scanLibrary(project) }
        .toolbar {
            if library != nil, DeviceCapabilities().roomCapture {
                Menu("Scan multiple rooms", systemImage: "viewfinder") {
                    ForEach(project.scanCatalog.properties) { property in
                        Button(property.label) { propertyToScan = property }
                    }
                }
            }
        }
        .sheet(item: $propertyToScan) { property in
            if let library {
                NavigationStack {
                    ContinuousRoomPlanView(property: property, library: library, unavailable: previousLocations)
                        .toolbar { Button("Done") { propertyToScan = nil } }
                }
            }
        }
    }

    private var fixture: URL? {
        #if DEBUG && targetEnvironment(simulator)
        if ProcessInfo.processInfo.environment["CABINET_M3D_TEST"] == "1" {
            return Bundle.main.url(forResource: "fictional-room-scan", withExtension: "json")
        }
        #endif
        return nil
    }
}
