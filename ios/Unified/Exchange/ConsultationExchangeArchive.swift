import Foundation

actor ConsultationExchangeArchive {
    typealias Package = ConsultationExchange
    private static let maxHistoryBytes = 64 * 1024 * 1024

    enum Disposition: Equatable {
        case ready
        case duplicate
        case conflict(String)
    }

    struct Preview: Identifiable {
        let id = UUID()
        let package: Package
        let disposition: Disposition
        let newDocuments: Int
        let newVisits: Int
        let newScans: Int
        fileprivate let baseline: String
    }

    enum ArchiveError: LocalizedError {
        case changed, unreadable, full
        var errorDescription: String? {
            switch self {
            case .changed: "The local history changed. Preview the package again before approving it."
            case .unreadable: "The local exchange history could not be read. Its original file was kept."
            case .full: "The local exchange history is larger than 64 MiB."
            }
        }
    }

    static let local = ConsultationExchangeArchive(root: ConsultationStorage.root.appending(path: "Consultation Exchange"))

    private let root: URL
    init(root: URL) { self.root = root }

    func history(in context: Package.Context) throws -> [Package] {
        try read(context).packages
    }

    func preview(_ bytes: Data, in context: Package.Context) throws -> Preview {
        try preview(Package.decode(bytes), in: context)
    }

    func approve(_ approved: Preview, in context: Package.Context) throws {
        let checked = try preview(approved.package, in: context)
        guard checked.baseline == approved.baseline, checked.disposition == .ready, approved.disposition == .ready else {
            throw ArchiveError.changed
        }
        let history = try read(context)
        let bytes = try Package.encoder.encode(history.packages + [approved.package])
        guard bytes.count <= Self.maxHistoryBytes else { throw ArchiveError.full }
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        try bytes.write(to: archiveURL(context.project), options: .atomic)
    }

    private struct Snapshot {
        let packages: [Package]
        let fingerprint: String
    }

    private func read(_ context: Package.Context) throws -> Snapshot {
        let url = archiveURL(context.project)
        let data: Data
        do {
            if let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize, size > Self.maxHistoryBytes {
                throw ArchiveError.full
            }
            data = try Data(contentsOf: url)
        } catch let error as CocoaError where [.fileNoSuchFile, .fileReadNoSuchFile].contains(error.code) {
            return Snapshot(packages: [], fingerprint: Package.digest(Data()))
        }
        guard data.count <= Self.maxHistoryBytes else { throw ArchiveError.full }
        let decoder = JSONDecoder()
        decoder.dateDecodingStrategy = .iso8601
        do {
            let packages = try decoder.decode([Package].self, from: data)
            for package in packages { try package.validate(in: context) }
            return Snapshot(packages: packages, fingerprint: Package.digest(data))
        } catch {
            throw ArchiveError.unreadable
        }
    }

    private func archiveURL(_ project: Package.ProjectID) -> URL {
        // The delimiter is forbidden in both identifiers. Neither identifier is a local path.
        let digest = Package.digest(Data((project.authority + "/" + project.id).utf8))
        return root.appending(path: digest + ".json")
    }

    private func preview(_ incoming: Package, in context: Package.Context) throws -> Preview {
        try incoming.validate(in: context)
        let stored = try read(context)
        if let prior = stored.packages.first(where: { $0.packageID == incoming.packageID }) {
            let status: Disposition = prior == incoming ? .duplicate : .conflict("This package ID already refers to different content.")
            return Preview(package: incoming, disposition: status, newDocuments: 0, newVisits: 0, newScans: 0,
                           baseline: stored.fingerprint)
        }
        do {
            let documents = try combine(stored.packages.flatMap(\.documents), with: incoming.documents, id: \.revisionID)
            let visits = try combine(stored.packages.flatMap(\.visits), with: incoming.visits, id: \.revisionID)
            let scans = try combine(stored.packages.flatMap(\.scans), with: incoming.scans, id: \.revisionID)
            for visit in incoming.visits where !visit.issuedDocumentRevisionIDs.allSatisfy({ documents.records[$0] != nil }) {
                throw Conflict("A visit references an unavailable issued document revision.")
            }
            let visitsByID = visits.records.values.map {
                Edge(id: $0.revisionID, series: $0.visitID, parent: $0.previousRevisionID,
                     date: $0.recordedAt, origin: .visit($0.visitedAt))
            }
            let scansByID = scans.records.values.map {
                Edge(id: $0.revisionID, series: $0.scanID, parent: $0.previousRevisionID,
                     date: $0.recordedAt, origin: .scan($0.location))
            }
            try checkHistory(visitsByID)
            try checkHistory(scansByID)
            let status: Disposition = documents.added + visits.added + scans.added == 0 ? .duplicate : .ready
            return Preview(package: incoming, disposition: status, newDocuments: documents.added, newVisits: visits.added,
                           newScans: scans.added, baseline: stored.fingerprint)
        } catch let conflict as Conflict {
            return Preview(package: incoming, disposition: .conflict(conflict.message), newDocuments: 0, newVisits: 0,
                           newScans: 0, baseline: stored.fingerprint)
        }
    }

    private struct Conflict: Error {
        let message: String
        init(_ message: String) { self.message = message }
    }

    private func combine<T: Equatable>(_ existing: [T], with incoming: [T],
                                       id: KeyPath<T, String>) throws -> (records: [String: T], added: Int) {
        var known = Dictionary(existing.map { ($0[keyPath: id], $0) }, uniquingKeysWith: { first, _ in first })
        var added = 0
        for record in incoming {
            let key = record[keyPath: id]
            if let stored = known[key] {
                guard stored == record else { throw Conflict("Revision \(key) already has different content. The stored record was kept.") }
            } else {
                known[key] = record
                added += 1
            }
        }
        return (known, added)
    }

    private struct Edge {
        enum Origin: Equatable { case visit(Date), scan(Package.Location) }
        let id: String
        let series: String
        let parent: String?
        let date: Date
        let origin: Origin
    }

    private func checkHistory(_ edges: [Edge]) throws {
        let byID = Dictionary(uniqueKeysWithValues: edges.map { ($0.id, $0) })
        var roots = Set<String>()
        var children: [String: String] = [:]
        for edge in edges {
            if let parentID = edge.parent {
                guard let parent = byID[parentID], parent.series == edge.series, parent.date <= edge.date,
                      parent.origin == edge.origin else {
                    throw Conflict("A revision has a missing or mismatched predecessor.")
                }
                guard children.updateValue(edge.id, forKey: parentID) == nil else {
                    throw Conflict("Two revisions branch from the same predecessor. Resolve the history before importing.")
                }
            } else if !roots.insert(edge.series).inserted {
                throw Conflict("There are competing first revisions for the same visit or scan.")
            }
        }
        // A chain has one root, one successor at most, and no disconnected cycles.
        var reachable = 0
        for root in edges where root.parent == nil {
            var id: String? = root.id
            while let node = id {
                reachable += 1
                id = children[node]
            }
        }
        guard reachable == edges.count else { throw Conflict("The package contains a circular revision history.") }
    }
}
