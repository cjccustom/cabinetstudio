import Foundation

@main
struct ConsultationExchangeCheck {
    typealias Package = ConsultationExchange
    static let date = Date(timeIntervalSince1970: 1_795_881_600)
    static let project = Package.ProjectID(authority: "desk.example", id: "P-941:alpha")
    static let room = Package.Location(propertyID: "prop-Z9", floorID: "Level-2", roomID: "room:112")
    static let context = Package.Context(project: project, locations: [room])
    static let originalJSON = Data(#"{"fixture":true,"surfaces":[]}"#.utf8)
    static let originalModel = Data([0x50, 0x4B, 0x03, 0x04, 0x00]) // Opaque signature fixture, not a renderable USDZ.

    static func main() async throws {
        let root = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let local = LocalConsultationPackages(directory: root.appending(path: "package-files"))
        check(try local.files().isEmpty, "local export folder starts empty")
        let archives = root.appending(path: "archive")
        let incoming = make("desktop-package:r1", visits: [visit("visit-r1")], scans: [scan()])
        let file = try local.export(incoming)
        let repeated = try local.export(incoming)
        let listed = try local.files()
        check(repeated == file, "repeat export keeps the same destination")
        check(listed.map(\.lastPathComponent) == [file.lastPathComponent], "list only the exported JSON file")
        let exchanged = try Package.readLocalFile(from: file)
        check(try Package.decode(exchanged) == incoming, "platform-neutral file round trip")

        try await reject { _ = try Package.readLocalFile(from: file, limit: 8) }
        let collision = Data("preserve an existing unrelated file".utf8)
        try collision.write(to: file)
        try await reject { _ = try local.export(incoming) }
        check(try Data(contentsOf: file) == collision, "never overwrite a different local file")

        let draftStore = ConsultationDraftStore(folder: root.appending(path: "drafts"))
        let labProject = WorkspaceProject.fixtures[0]
        let draft = VisitDraft(discussion: "Local working notes")
        try await draftStore.save(draft, replacing: VisitDraft(), for: labProject)

        let receiver = ConsultationExchangeArchive(root: archives)
        let preview = try await receiver.preview(exchanged, in: context)
        check(preview.disposition == .ready && preview.newDocuments == 1 && preview.newVisits == 1 && preview.newScans == 1, "preview counts")
        check(try await receiver.history(in: context).isEmpty, "preview does not commit")
        try await receiver.approve(preview, in: context)
        let reopened = ConsultationExchangeArchive(root: archives)
        let history = try await reopened.history(in: context)
        check(history == [incoming], "keep the original record after reopening")
        check(try await draftStore.read(for: labProject.id) == draft, "exchange leaves the working draft alone")
        check(history[0].scans[0].originalJSON.bytes == originalJSON && history[0].scans[0].usdz?.bytes == originalModel, "preserve original scan asset bytes")
        check(history[0].visits[0].measurements.map(\.provenance) == [.estimated, .tapeVerified], "preserve distinct measurement provenance")
        check(try await reopened.preview(exchanged, in: context).disposition == .duplicate, "do not duplicate the same package")
        let copy = make("different-wrapper", visits: [visit("visit-r1")], scans: [scan()])
        check(try await reopened.preview(copy.encoded(), in: context).disposition == .duplicate, "deduplicate stable record identities across packages")

        let wrong = Package.Context(project: .init(authority: "another-authority", id: project.id), locations: [room])
        try await reject { _ = try await reopened.preview(exchanged, in: wrong) }
        let wrongRoom = Package.Location(propertyID: room.propertyID, floorID: "wrong-floor", roomID: room.roomID)
        try await reject { _ = try await reopened.preview(make("bad-location", visits: [], scans: [scan(location: wrongRoom)]).encoded(), in: context) }
        try await reject { _ = try await reopened.preview(make("missing-model", visits: [], scans: [scan(includeModel: false)]).encoded(), in: context) }
        try await reject { _ = try await reopened.preview(tamper(exchanged) { root in root["version"] = 2 }, in: context) }
        try await reject {
            _ = try await reopened.preview(tamper(exchanged) { root in
                var scans = root["scans"] as! [[String: Any]]
                var asset = scans[0]["originalJSON"] as! [String: Any]
                asset["sha256"] = String(repeating: "0", count: 64)
                scans[0]["originalJSON"] = asset
                root["scans"] = scans
            }, in: context)
        }
        try await reject { _ = try await reopened.preview(make("repeated", visits: [visit("x"), visit("x")], scans: []).encoded(), in: context) }
        check(isConflict(try await reopened.preview(make("desktop-package:r1", visits: [visit("changed")], scans: []).encoded(), in: context)), "block reused package ID")
        check(isConflict(try await reopened.preview(make("changed-visit", visits: [visit("visit-r1", discussion: "A replacement")], scans: []).encoded(), in: context)), "block divergent immutable revision")
        let changedDoc = make("changed-pdf", visits: [], scans: [], proposal: "%PDF-1.4\nchanged")
        check(isConflict(try await reopened.preview(changedDoc.encoded(), in: context)), "block changed issued content")
        check(isConflict(try await reopened.preview(make("missing-parent", visits: [visit("v-no-parent", parent: "unknown")], scans: []).encoded(), in: context)), "block missing parent")
        let a = visit("cycle-a", parent: "cycle-b", series: "new")
        let b = visit("cycle-b", parent: "cycle-a", series: "new")
        check(isConflict(try await reopened.preview(make("cycle", visits: [a,b], scans: []).encoded(), in: context)), "block circular history")
        check(try await reopened.history(in: context) == [incoming], "invalid and conflicting previews preserve history")

        let revised = make("desktop-package:r2", visits: [visit("visit-r2", parent: "visit-r1")], scans: [])
        let staged = try await reopened.preview(revised.encoded(), in: context)
        let other = make("other-meeting", visits: [visit("other-visit-r1", series: "other-visit")], scans: [])
        let approvedOther = try await reopened.preview(other.encoded(), in: context)
        try await reopened.approve(approvedOther, in: context)
        do {
            try await reopened.approve(staged, in: context)
            fatalError("An outdated preview was approved")
        } catch ConsultationExchangeArchive.ArchiveError.changed {}
        let refresh = try await reopened.preview(revised.encoded(), in: context)
        try await reopened.approve(refresh, in: context)
        let fork = make("fork", visits: [visit("visit-r3-fork", parent: "visit-r1")], scans: [])
        check(isConflict(try await reopened.preview(fork.encoded(), in: context)), "block competing revisions")
        check(try await reopened.history(in: context).map(\.packageID) == [incoming.packageID, other.packageID, revised.packageID], "retain previous and dated visit revisions")
        if CommandLine.arguments.count > 1 {
            let example = try Package.decode(Package.readLocalFile(from: URL(fileURLWithPath: CommandLine.arguments[1])))
            let exampleRoom = Package.Location(propertyID: "PROP-207", floorID: "F1-north", roomID: "R-Kitchen:7")
            let exampleContext = Package.Context(project: project, locations: [exampleRoom])
            let preview = try await ConsultationExchangeArchive(root: root.appending(path: "published-example"))
                .preview(example.encoded(), in: exampleContext)
            check(preview.disposition == .ready && preview.newDocuments == 1 && preview.newScans == 1, "published fictional wire fixture")
        }
        print("PASS offline file round-trip, explicit approval, authority/location, checksums, provenance, duplicates, conflicts, stale previews and preserved history")
    }

    static func make(_ id: String, visits: [Package.Visit], scans: [Package.Scan],
                     proposal: String = "%PDF-1.4\nfictional") -> Package {
        let document = Package.IssuedDocument(documentID: "proposal-941", revisionID: "proposal-941:r1", issuedAt: date,
                                              kind: .proposal, title: "Issued test document",
                                              asset: .init(Data(proposal.utf8), mediaType: "application/pdf"))
        return Package(packageID: id, createdAt: date, project: project, documents: [document], visits: visits, scans: scans)
    }

    static func visit(_ id: String, parent: String? = nil, series: String = "visit-941", discussion: String = "Discuss finishes") -> Package.Visit {
        .init(visitID: series, revisionID: id, previousRevisionID: parent, visitedAt: date, recordedAt: date,
              issuedDocumentRevisionIDs: ["proposal-941:r1"], discussion: discussion, decisions: "",
              selections: [], measurements: [
                .init(id: "m1", location: room, label: "Width estimate", value: 36, unit: .inches, provenance: .estimated),
                .init(id: "m2", location: room, label: "Measured depth", value: 602, unit: .millimeters, provenance: .tapeVerified)
              ], utilities: [], followUps: [])
    }

    static func scan(location: Package.Location = room, includeModel: Bool = true) -> Package.Scan {
        .init(scanID: "scan-941", revisionID: "scan-941:r1", previousRevisionID: nil, location: location,
              recordedAt: date, format: .roomPlan, standing: .estimated,
              originalJSON: .init(originalJSON, mediaType: "application/json"),
              usdz: includeModel ? .init(originalModel, mediaType: "model/vnd.usdz+zip") : nil)
    }

    static func tamper(_ bytes: Data, _ edit: (inout [String: Any]) -> Void) throws -> Data {
        var root = try JSONSerialization.jsonObject(with: bytes) as! [String: Any]
        edit(&root)
        return try JSONSerialization.data(withJSONObject: root)
    }

    static func isConflict(_ preview: ConsultationExchangeArchive.Preview) -> Bool {
        if case .conflict = preview.disposition { return true }
        return false
    }

    static func reject(_ action: () async throws -> Void) async throws {
        do {
            try await action()
            fatalError("Invalid package was accepted")
        } catch Package.Invalid.package {}
    }

    static func check(_ condition: Bool, _ message: String) {
        guard condition else { fatalError(message) }
    }
}
