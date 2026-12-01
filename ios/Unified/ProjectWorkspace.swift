import Foundation

struct WorkspaceProject: Identifiable, Equatable, Sendable {
    enum ID: String, Codable, CaseIterable, Sendable {
        case mapleKitchen = "fictional-maple-kitchen"
        case harborBuiltIns = "fictional-harbor-built-ins"
    }

    let id: ID
    let name: String
    let scope: String
    let phase: String

    static let fixtures = [
        WorkspaceProject(id: .mapleKitchen, name: "Maple Kitchen", scope: "Kitchen cabinetry and pantry storage", phase: "Consultation"),
        WorkspaceProject(id: .harborBuiltIns, name: "Harbor Built-ins", scope: "Living room shelves and media base cabinets", phase: "Planning")
    ]

    static func restore(_ identifier: String) -> WorkspaceProject {
        fixtures.first { $0.id.rawValue == identifier } ?? fixtures[0]
    }
}

/// Visit drafts belong to a local fixture project. They are independent of the issued consultation packet.
actor ConsultationDraftStore {
    enum DraftError: LocalizedError {
        case invalidText
        case changed

        var errorDescription: String? {
            switch self {
            case .invalidText: "The saved draft cannot be read. The original file was kept."
            case .changed: "The saved draft changed in another window. Copy your edits before reopening the draft."
            }
        }
    }

    static let local = ConsultationDraftStore(
        folder: URL.applicationSupportDirectory.appending(path: "Lab Visit Drafts", directoryHint: .isDirectory)
    )

    private let folder: URL

    init(folder: URL) { self.folder = folder }

    func read(for id: WorkspaceProject.ID) throws -> String {
        let data: Data
        do {
            data = try Data(contentsOf: url(for: id))
        } catch CocoaError.fileReadNoSuchFile {
            return ""
        }
        guard let text = String(data: data, encoding: .utf8) else { throw DraftError.invalidText }
        return text
    }

    func save(_ text: String, replacing original: String, for id: WorkspaceProject.ID) throws {
        let current = try read(for: id)
        guard current == original || current == text else { throw DraftError.changed }
        guard text != current else { return }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data(text.utf8).write(to: url(for: id), options: .atomic)
    }

    private func url(for id: WorkspaceProject.ID) -> URL {
        folder.appending(path: id.rawValue + ".txt")
    }
}
