import AppKit
import SwiftUI
import UniformTypeIdentifiers

@main
struct ExchangeDesk: App {
    var body: some Scene {
        WindowGroup("Cabinet Studio Exchange") { ExchangeWindow() }
            .defaultSize(width: 760, height: 650)
    }
}

private struct ExchangeWindow: View {
    @State private var workspace: URL?
    @State private var locations: [Location] = []
    @State private var property = "Primary property"
    @State private var floor = "Main floor"
    @State private var room = ""
    @State private var issued: URL?
    @State private var returned: URL?
    @State private var review: Review?
    @State private var message = "Choose a private folder for this project’s exchange history."
    @State private var busy = false

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                HStack {
                    Button("Choose workspace…") { chooseWorkspace() }
                    if let workspace { Text(workspace.path).lineLimit(1).truncationMode(.middle) }
                    Spacer()
                    if busy { ProgressView().controlSize(.small) }
                }
                GroupBox("Project locations") {
                    VStack(alignment: .leading, spacing: 10) {
                        ForEach(locations) { place in
                            Text([place.propertyName, place.floorName, place.roomName].joined(separator: " / "))
                        }
                        HStack {
                            TextField("Property", text: $property)
                            TextField("Floor", text: $floor)
                            TextField("Room", text: $room)
                            Button("Add room") { addRoom() }.disabled(room.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(6)
                }.disabled(workspace == nil || busy)
                GroupBox("Issue project") {
                    VStack(alignment: .leading, spacing: 10) {
                        Text("Use a consultation packet folder or select the saved design and the two already-issued PDFs.")
                            .foregroundStyle(.secondary)
                        HStack {
                            Button("Export packet folder…") { issue() }
                            Button("Export selected files…") { issueFiles() }
                            if let issued {
                                Button("Show issued CSX in Finder") { NSWorkspace.shared.activateFileViewerSelecting([issued]) }
                            }
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(6)
                }.disabled(workspace == nil || busy)
                GroupBox("Review visit return") {
                    VStack(alignment: .leading, spacing: 10) {
                        Button("Choose visit return…") { preview() }.disabled(workspace == nil || busy)
                        if let review {
                            LabeledContent("Issued revision", value: review.projectRevisionID)
                            LabeledContent("Archive status", value: review.status.capitalized)
                            Text("\(review.visits) visit records, \(review.scans) scan revisions, \(review.attachments.count) attachments")
                            ForEach(review.visitRecords, id: \.revisionID) { visit in
                                VStack(alignment: .leading, spacing: 5) {
                                    Text(visit.dateLabel).font(.headline)
                                    if !visit.discussion.isEmpty { Text(visit.discussion) }
                                    if !visit.decisions.isEmpty { LabeledContent("Decisions", value: visit.decisions) }
                                    Text(visit.counts).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                            DisclosureGroup("Review record and attachment details") {
                                ScrollView {
                                    Text(review.details)
                                        .font(.system(.callout, design: .monospaced))
                                        .textSelection(.enabled)
                                        .frame(maxWidth: .infinity, alignment: .leading)
                                }.frame(minHeight: 140, maxHeight: 300)
                            }
                            Button("Approve and archive return") { confirm(review) }
                                .buttonStyle(.borderedProminent).disabled(review.status != "preview" || busy)
                        }
                    }.frame(maxWidth: .infinity, alignment: .leading).padding(6)
                }
                Text(message).foregroundStyle(.secondary).textSelection(.enabled)
            }.padding(22)
        }
    }

    private func chooseWorkspace() {
        guard !busy, let folder = pick(folder: true, create: true) else { return }
        workspace = folder
        locations = []
        issued = nil
        returned = nil
        review = nil
        run("catalog") { data in
            locations = try JSONDecoder().decode(Catalog.self, from: data).locations
            message = "Workspace opened."
        }
    }

    private func addRoom() {
        run("add-room", [property, floor, room]) { data in
            locations = try JSONDecoder().decode(Catalog.self, from: data).locations
            room = ""
            message = "Room saved with a permanent location ID."
        }
    }

    private func issue() {
        guard let packet = pick(folder: true) else { return }
        runIssue("issue", [packet])
    }

    private func issueFiles() {
        guard let design = pick(folder: false, title: "Choose the saved Cabinet Studio design", types: [.json]),
              let proposal = pick(folder: false, title: "Choose the issued proposal PDF", types: [.pdf]),
              let drawings = pick(folder: false, title: "Choose the issued drawings PDF", types: [.pdf]) else { return }
        runIssue("issue-files", [design, proposal, drawings])
    }

    private func runIssue(_ action: String, _ selected: [URL]) {
        // A new issue can change the base offered to the operator.
        review = nil
        returned = nil
        run(action, selected.map(\.path)) { data in
            let result = try JSONDecoder().decode(Issue.self, from: data)
            issued = URL(fileURLWithPath: result.path)
            locations = result.locations
            message = result.reused ? "The existing exact issue is ready to share." : "Project exported."
        }
    }

    private func preview() {
        guard let file = pick(folder: false) else { return }
        review = nil
        returned = file
        run("review", [file.path]) { data in
            review = try Review(data)
            message = "Review the visit details before approving."
        }
    }

    private func confirm(_ preview: Review) {
        guard let returned else { return }
        review = nil
        run("approve", [returned.path, preview.approvalToken]) { data in
            let result = try Review(data)
            review = result
            message = result.status == "approved" ? "Return approved and archived." : "The return is already archived."
        }
    }

    private func pick(folder: Bool, create: Bool = false, title: String? = nil, types: [UTType] = []) -> URL? {
        let panel = NSOpenPanel()
        panel.canChooseDirectories = folder
        panel.canChooseFiles = !folder
        panel.canCreateDirectories = create
        if let title { panel.title = title }
        panel.allowedContentTypes = types
        return panel.runModal() == .OK ? panel.url : nil
    }

    private func run(_ action: String, _ args: [String] = [], then apply: @escaping (Data) throws -> Void) {
        guard let workspace, !busy else { return }
        busy = true
        Task {
            defer { busy = false }
            do {
                let result = try await Task.detached(priority: .userInitiated) {
                    try Engine.run(workspace, action, args)
                }.value
                try apply(result)
            } catch { message = error.localizedDescription }
        }
    }
}

private struct Location: Decodable, Identifiable {
    struct IDs: Decodable { let roomID: String }
    let location: IDs
    let propertyName: String
    let floorName: String
    let roomName: String
    var id: String { location.roomID }
}

private struct Catalog: Decodable { let locations: [Location] }
private struct Issue: Decodable {
    let path: String
    let reused: Bool
    let locations: [Location]
}

private struct Review {
    struct Visit: Decodable {
        struct Row: Decodable { let id: String }
        let revisionID: String
        let visitedAt: String
        let discussion: String
        let decisions: String
        let selections: [Row]
        let measurements: [Row]
        let utilities: [Row]
        let followUps: [Row]
        var dateLabel: String {
            ISO8601DateFormatter().date(from: visitedAt)?.formatted(date: .abbreviated, time: .shortened) ?? visitedAt
        }
        var counts: String {
            "\(selections.count) selections · \(measurements.count) measurements · \(utilities.count) utilities · \(followUps.count) follow-ups"
        }
    }

    private struct Summary: Decodable {
        struct Attachment: Decodable { let id: String }
        let projectRevisionID: String
        let status: String
        let approvalToken: String
        let visits: Int
        let scans: Int
        let attachments: [Attachment]
        let visitRecords: [Visit]
    }
    private let summary: Summary
    var projectRevisionID: String { summary.projectRevisionID }
    var status: String { summary.status }
    var approvalToken: String { summary.approvalToken }
    var visits: Int { summary.visits }
    var scans: Int { summary.scans }
    var attachments: [String] { summary.attachments.map(\.id) }
    var visitRecords: [Visit] { summary.visitRecords }
    let details: String

    init(_ data: Data) throws {
        summary = try JSONDecoder().decode(Summary.self, from: data)
        let object = try JSONSerialization.jsonObject(with: data) as? [String: Any] ?? [:]
        let keys: Set<String> = ["visitRecords", "scanRecords", "sitePhotos", "attachments"]
        let selected = object.filter { keys.contains($0.key) }
        let printable = try JSONSerialization.data(withJSONObject: selected, options: [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes])
        details = String(decoding: printable, as: UTF8.self)
    }
}

private enum Engine {
    struct Failure: LocalizedError { let errorDescription: String? }

    static func run(_ folder: URL, _ action: String, _ args: [String]) throws -> Data {
        guard let entry = Bundle.main.url(forResource: "workspace", withExtension: "mjs", subdirectory: "desktop") else {
            throw Failure(errorDescription: "The exchange engine is missing from this application bundle.")
        }
        let environment = ProcessInfo.processInfo.environment
        let search = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"] +
            (environment["PATH"] ?? "").split(separator: ":").map(String.init)
        guard let node = search.map({ URL(fileURLWithPath: $0).appending(path: "node") })
            .first(where: { FileManager.default.isExecutableFile(atPath: $0.path) }) else {
            throw Failure(errorDescription: "Install Node.js 20 or later in a standard system location.")
        }
        let process = Process()
        process.executableURL = node
        process.arguments = [entry.path, folder.path, action] + args
        let output = Pipe()
        process.standardOutput = output
        process.standardError = output
        try process.run()
        let data = output.fileHandleForReading.readDataToEndOfFile()
        process.waitUntilExit()
        guard process.terminationStatus == 0 else {
            throw Failure(errorDescription: String(decoding: data, as: UTF8.self))
        }
        return data
    }
}
