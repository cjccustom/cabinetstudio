import Foundation

/// Supplies test project identity to the exchange boundary. A desktop-backed adapter must
/// supply its independently verified authority and catalog IDs instead.
struct ProjectExchange {
    typealias Package = ConsultationExchange
    let project: WorkspaceProject

    var context: Package.Context {
        .init(project: .init(authority: "cabinet-studio.lab", id: project.id.rawValue),
              locations: Set(project.rooms.map { wireLocation(ProjectScanLibraries.location(for: $0, in: project)) }))
    }

    func record(visitedAt: Date) async throws -> Package {
        let draft = try await ConsultationDraftStore.local.read(for: project.id)
        guard draft != VisitDraft() else {
            throw Package.Invalid.package("Save a visit draft in Consultation before recording it.")
        }
        let documents = try issuedDocuments()
        let now = Date()
        let visit = try Self.visit(draft, visitedAt: visitedAt, recordedAt: now,
                                   issued: documents.map(\.revisionID), location: lookup)
        // Base64 alone expands three asset bytes to four wire bytes.
        let byteBudget = (Package.maxPackageBytes / 4) * 3 - documents.reduce(0) { $0 + $1.asset.byteCount }
        let scans = try await scanHistory(byteBudget: byteBudget, recordLimit: Package.maxRecords - documents.count - 1)
        return Package(packageID: Self.identifier(), createdAt: now, project: context.project,
                       documents: documents, visits: [visit], scans: scans)
    }

    static func visit(_ draft: VisitDraft, visitedAt: Date, recordedAt: Date, issued: [String],
                      visitID: String? = nil,
                      location: (WorkspaceProject.Room.ID?) throws -> Package.Location) throws -> Package.Visit {
        try Package.Visit(
            visitID: visitID ?? identifier(), revisionID: identifier(), previousRevisionID: nil,
            visitedAt: visitedAt, recordedAt: recordedAt, issuedDocumentRevisionIDs: issued,
            discussion: draft.discussion, decisions: draft.decisions,
            selections: draft.selections.map {
                .init(id: id($0.id), item: $0.item, choice: $0.choice, status: selectionStatus($0.status))
            },
            measurements: draft.measurements.map {
                guard let value = $0.value else { throw Package.Invalid.package("A saved measurement has no value.") }
                return .init(id: id($0.id), location: try location($0.room), label: $0.displayLabel, value: value,
                             unit: $0.unit == .inches ? .inches : .millimeters,
                             provenance: $0.fieldObservation == nil ? provenance($0.method) : .estimated,
                             fieldObservation: $0.fieldObservation)
            },
            utilities: draft.utilities.map {
                guard let kind = Package.Utility.Kind(rawValue: $0.kind.rawValue.lowercased()) else {
                    throw Package.Invalid.package("A saved utility has an unsupported type.")
                }
                return .init(id: id($0.id), location: try location($0.room), kind: kind, description: $0.location)
            },
            followUps: draft.followUps.map { .init(id: id($0.id), action: $0.action, owner: $0.owner, completed: $0.completed) }
        )
    }

    func example() throws -> Package {
        let documents = try issuedDocuments()
        let date = Date(timeIntervalSince1970: 1_796_054_400)
        let visit = Package.Visit(
            visitID: "example-desktop-visit", revisionID: "example-desktop-visit:r1", previousRevisionID: nil,
            visitedAt: date, recordedAt: date, issuedDocumentRevisionIDs: documents.map(\.revisionID),
            discussion: "Fictional meeting: discuss installation access.", decisions: "Confirm the finish at the next visit.",
            selections: [.init(id: "example-selection", item: "Finish", choice: "Natural maple", status: .proposed)],
            measurements: [.init(id: "example-measurement", location: try lookup(project.rooms.first?.id),
                                 label: "Wall span", value: 95.875, unit: .inches, provenance: .estimated)],
            utilities: [], followUps: [.init(id: "example-followup", action: "Bring finish samples", owner: "Designer", completed: false)]
        )
        guard let url = Bundle.main.url(forResource: "fictional-room-scan", withExtension: "json") else {
            throw Package.Invalid.package("The fictional room scan is missing.")
        }
        let scan = Package.Scan(scanID: "example-desktop-scan", revisionID: "example-desktop-scan:r1", previousRevisionID: nil,
                                location: try lookup(project.rooms.first?.id), recordedAt: date, format: .legacy,
                                standing: .estimated, originalJSON: .init(try readAsset(url), mediaType: "application/json"), usdz: nil)
        return Package(packageID: "example-package:r1", createdAt: date, project: context.project,
                       documents: documents, visits: [visit], scans: [scan])
    }

    private func issuedDocuments() throws -> [Package.IssuedDocument] {
        try [Package.IssuedDocument.Kind.proposal, .drawings].map { kind in
            let id = project.id.rawValue + "-" + kind.rawValue
            guard let url = Bundle.main.url(forResource: id, withExtension: "pdf") else {
                throw Package.Invalid.package("An issued fixture document is missing.")
            }
            return .init(documentID: id, revisionID: id + ":issued-1", issuedAt: Date(timeIntervalSince1970: 1_795_881_600),
                         kind: kind, title: kind == .proposal ? "Issued proposal" : "Drawings",
                         asset: .init(try readAsset(url), mediaType: "application/pdf"))
        }
    }

    private func scanHistory(byteBudget: Int, recordLimit: Int) async throws -> [Package.Scan] {
        var remainingBytes = byteBudget
        var scans: [Package.Scan] = []
        let library = ProjectScanLibraries.forProject(project)
        for room in project.rooms {
            let location = ProjectScanLibraries.location(for: room, in: project)
            let history = try await library.history(in: location)
            if let damaged = history.recoveryRequiredAt { throw RoomScanImportError.damagedHistory(damaged) }
            guard let first = history.revisions.first else { continue }
            for revision in history.revisions {
                guard scans.count < recordLimit else {
                    throw Package.Invalid.package("The room scan history has too many records for one package.")
                }
                let original: Package.Asset
                let model: Package.Asset?
                let format: Package.Scan.Format
                switch revision.source {
                case .legacy(let bytes, _):
                    original = .init(bytes, mediaType: "application/json")
                    model = nil
                    format = .legacy
                case .roomPlan(_, let capture, let usdz):
                    original = .init(try readAsset(capture), mediaType: "application/json")
                    model = .init(try readAsset(usdz), mediaType: "model/vnd.usdz+zip")
                    format = .roomPlan
                }
                remainingBytes -= original.byteCount + (model?.byteCount ?? 0)
                guard remainingBytes >= 0 else {
                    throw Package.Invalid.package("The room scan history is too large for one package.")
                }
                scans.append(.init(scanID: Self.id(first.id), revisionID: Self.id(revision.id),
                                   previousRevisionID: revision.supersedes.map(Self.id), location: wireLocation(location),
                                   recordedAt: revision.importedAt, format: format, standing: .estimated,
                                   originalJSON: original, usdz: model))
            }
        }
        return scans
    }

    private func readAsset(_ url: URL) throws -> Data {
        let bytes = try Package.readLocalFile(from: url, limit: Package.maxAssetBytes)
        guard !bytes.isEmpty else { throw Package.Invalid.package("An original attachment is empty.") }
        return bytes
    }

    private func lookup(_ id: WorkspaceProject.Room.ID?) throws -> Package.Location {
        guard let room = project.rooms.first(where: { $0.id == id }) else {
            throw Package.Invalid.package("A saved entry has no matching location.")
        }
        return wireLocation(ProjectScanLibraries.location(for: room, in: project))
    }

    private func wireLocation(_ location: RoomScanLocation) -> Package.Location {
        .init(propertyID: Self.id(location.propertyID), floorID: Self.id(location.floorID), roomID: Self.id(location.roomID))
    }

    private static func id(_ value: UUID) -> String { value.uuidString.lowercased() }
    private static func identifier() -> String { id(UUID()) }

    private static func selectionStatus(_ status: VisitDraft.SelectionStatus) -> Package.Selection.Status {
        switch status {
        case .proposed: .proposed
        case .selected: .selected
        case .deferred: .deferred
        }
    }

    private static func provenance(_ method: VisitDraft.Method) -> Package.Measurement.Provenance {
        switch method {
        case .estimated: .estimated
        case .tape: .tapeVerified
        case .laser: .laserVerified
        }
    }
}
