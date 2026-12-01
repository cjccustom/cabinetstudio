import Foundation

struct LocalConsultationPackages {
    static let shared = LocalConsultationPackages(
        directory: (ConsultationStorage.testRoot ?? .documentsDirectory)
            .appending(path: "Consultation Packages", directoryHint: .isDirectory)
    )

    let directory: URL

    func files() throws -> [URL] {
        let manager = FileManager.default
        try manager.createDirectory(at: directory, withIntermediateDirectories: true)
        return try manager.contentsOfDirectory(at: directory, includingPropertiesForKeys: [.isRegularFileKey],
                                               options: [.skipsHiddenFiles])
            .filter {
                $0.pathExtension.lowercased() == "json"
                    && (try? $0.resourceValues(forKeys: [.isRegularFileKey]).isRegularFile) == true
            }
            .sorted { $0.lastPathComponent.localizedStandardCompare($1.lastPathComponent) == .orderedAscending }
    }

    func export(_ package: ConsultationExchange) throws -> URL {
        let bytes = try package.encoded()
        let hash = ConsultationExchange.digest(bytes)
        let filename = "consultation-" + hash.prefix(16) + ".json"
        let destination = directory.appending(path: String(filename))
        let manager = FileManager.default
        try manager.createDirectory(at: directory, withIntermediateDirectories: true)
        if manager.fileExists(atPath: destination.path) {
            guard try ConsultationExchange.readLocalFile(from: destination) == bytes else {
                throw ConsultationExchange.Invalid.package("The export filename is already occupied by a different file.")
            }
            return destination
        }
        let pending = directory.appending(path: ".pending-" + UUID().uuidString)
        defer { try? manager.removeItem(at: pending) }
        try bytes.write(to: pending, options: .withoutOverwriting)
        try manager.moveItem(at: pending, to: destination)
        return destination
    }
}
