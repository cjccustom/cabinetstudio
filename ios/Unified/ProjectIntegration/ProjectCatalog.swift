import Foundation

actor IntegratedProjectCatalog {
    typealias Package = ProjectPackage

    struct Preview: Identifiable {
        enum Status: Equatable { case ready, duplicate, conflict(String) }
        let id = UUID()
        let project: Package.Verified
        let status: Status
        fileprivate let baseline: String?
    }

    struct Entry: Identifiable, Sendable {
        let source: Package.Verified
        var id: ConsultationExchange.ProjectID { source.manifest.project }
        var snapshot: Package.Snapshot { source.manifest.snapshot! }
        var key: String { IntegratedProjectCatalog.key(for: id) }
    }

    static let local = IntegratedProjectCatalog(root: ConsultationStorage.root.appending(path: "Integrated Projects"))
    nonisolated static var incomingFolder: URL {
        (ConsultationStorage.testRoot ?? .documentsDirectory).appending(path: "Consultation Packages")
    }
    let root: URL
    private var clearedPreviousPreviews = false

    init(root: URL) { self.root = root }

    static func key(for project: ConsultationExchange.ProjectID) -> String {
        ConsultationExchange.digest(Data((project.authority + "/" + project.id).utf8))
    }

    func incomingFiles() throws -> [URL] {
        try FileManager.default.createDirectory(at: Self.incomingFolder, withIntermediateDirectories: true)
        return try files(in: Self.incomingFolder)
    }

    func catalog() throws -> [Entry] {
        clearPreviousPreviews()
        let projects = try history()
        let grouped = Dictionary(grouping: projects, by: { $0.manifest.project })
        return try grouped.values.map { imported in
            let replaced = Set(imported.compactMap { $0.manifest.previousProjectRevisionID })
            let heads = imported.filter { !replaced.contains($0.manifest.projectRevisionID) }
            guard heads.count == 1 else { throw Package.ManifestError("The local project history has conflicting heads.") }
            return Entry(source: heads[0])
        }.sorted { $0.snapshot.name.localizedStandardCompare($1.snapshot.name) == .orderedAscending }
    }

    func issuedEntries(for project: ConsultationExchange.ProjectID) throws -> [Entry] {
        try history().filter { $0.manifest.project == project }
            .sorted { $0.manifest.createdAt > $1.manifest.createdAt }
            .map { Entry(source: $0) }
    }

    func preview(_ url: URL) throws -> Preview {
        clearPreviousPreviews()
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        // Validate before copying so an oversized or unsupported file never enters local storage.
        let inspected = try Package.inspect(url)
        guard inspected.manifest.direction == .project else {
            throw Package.ManifestError("Select an issued desktop project package.")
        }
        let staging = root.appending(path: "Preview")
        try FileManager.default.createDirectory(at: staging, withIntermediateDirectories: true)
        let pending = staging.appending(path: UUID().uuidString + ".csx")
        do {
            try FileManager.default.copyItem(at: url, to: pending)
            let staged = try Package.inspect(pending)
            guard staged.fingerprint == inspected.fingerprint else {
                throw Package.ManifestError("The package changed while it was being previewed.")
            }
            return try evaluate(staged)
        } catch {
            try? FileManager.default.removeItem(at: pending)
            throw error
        }
    }

    func approve(_ approved: Preview) throws {
        let staged = try Package.inspect(approved.project.file)
        let checked = try evaluate(staged)
        guard approved.status == .ready, checked.status == .ready, checked.baseline == approved.baseline,
              staged.fingerprint == approved.project.fingerprint else {
            throw Package.ManifestError("The project history changed. Preview this package again.")
        }
        let dest = root.appending(path: "Issued History")
        try FileManager.default.createDirectory(at: dest, withIntermediateDirectories: true)
        let filename = ConsultationExchange.digest(Data((Self.key(for: staged.manifest.project) + "/" + staged.manifest.projectRevisionID).utf8))
        try FileManager.default.moveItem(at: staged.file, to: dest.appending(path: filename + ".csx"))
    }

    func dismiss(_ preview: Preview) {
        try? FileManager.default.removeItem(at: preview.project.file)
    }

    private func clearPreviousPreviews() {
        guard !clearedPreviousPreviews else { return }
        clearedPreviousPreviews = true
        // An approved package has already moved to Issued History.
        try? FileManager.default.removeItem(at: root.appending(path: "Preview"))
    }

    private func evaluate(_ package: Package.Verified) throws -> Preview {
        let incoming = package.manifest
        let prior = try history().filter { $0.manifest.project == incoming.project }
        let current = try catalog().first { $0.id == incoming.project }
        let baseline = current?.source.fingerprint
        let status: Preview.Status
        if let sameID = prior.first(where: { $0.manifest.packageID == incoming.packageID }),
           sameID.manifest != incoming {
            status = .conflict("This package ID already refers to different content.")
        } else if let same = prior.first(where: { $0.manifest.projectRevisionID == incoming.projectRevisionID })?.manifest {
            let equal = same.snapshot == incoming.snapshot && same.assets == incoming.assets
                && same.previousProjectRevisionID == incoming.previousProjectRevisionID
            status = equal ? .duplicate : .conflict("This project revision already has different content.")
        } else if incoming.previousProjectRevisionID != current?.source.manifest.projectRevisionID {
            status = .conflict("The predecessor must match the current issued project revision.")
        } else if let current, !Set(current.snapshot.rooms.map(\.location)).isSubset(of: incoming.snapshot?.rooms.map(\.location) ?? []) {
            status = .conflict("The new revision removes or moves an existing room ID.")
        } else {
            let known = Dictionary(prior.flatMap { $0.manifest.assets }.map { ($0.id, $0) },
                                   uniquingKeysWith: { first, _ in first })
            if incoming.assets.contains(where: { asset in known[asset.id].map { $0 != asset } ?? false }) {
                status = .conflict("An issued attachment revision already refers to different bytes or metadata.")
            } else { status = .ready }
        }
        return Preview(project: package, status: status, baseline: baseline)
    }

    private func history() throws -> [Package.Verified] {
        try files(in: root.appending(path: "Issued History")).map { file in
            let issued = try Package.inspect(file, verifyAssets: false)
            guard issued.manifest.direction == .project else {
                throw Package.ManifestError("The local issued project history contains an unexpected record.")
            }
            return issued
        }
    }

    private func files(in folder: URL) throws -> [URL] {
        do {
            return try FileManager.default.contentsOfDirectory(at: folder, includingPropertiesForKeys: nil, options: [.skipsHiddenFiles])
                .filter { $0.pathExtension.lowercased() == Package.fileExtension }
                .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
        } catch let error as CocoaError where [.fileNoSuchFile, .fileReadNoSuchFile].contains(error.code) {
            return []
        }
    }
}
