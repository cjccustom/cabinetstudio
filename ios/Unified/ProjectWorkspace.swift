import Foundation

struct WorkspaceProject: Identifiable, Equatable, Sendable {
    struct ID: RawRepresentable, Hashable, Codable, Sendable {
        let rawValue: String
        init(rawValue: String) { self.rawValue = rawValue }
        init(from decoder: Decoder) throws { rawValue = try decoder.singleValueContainer().decode(String.self) }
        func encode(to encoder: Encoder) throws {
            var container = encoder.singleValueContainer()
            try container.encode(rawValue)
        }
        static let mapleKitchen = ID(rawValue: "fictional-maple-kitchen")
        static let harborBuiltIns = ID(rawValue: "fictional-harbor-built-ins")
    }

    struct Room: Identifiable, Equatable, Sendable {
        struct ID: RawRepresentable, Hashable, Codable, Sendable {
            let rawValue: String
            init(rawValue: String) { self.rawValue = rawValue }
            init(from decoder: Decoder) throws { rawValue = try decoder.singleValueContainer().decode(String.self) }
            func encode(to encoder: Encoder) throws {
                var container = encoder.singleValueContainer()
                try container.encode(rawValue)
            }
            static let kitchen = ID(rawValue: "kitchen")
            static let pantry = ID(rawValue: "pantry")
            static let livingRoom = ID(rawValue: "livingRoom")
            static let loft = ID(rawValue: "loft")
        }

        let id: ID
        let name: String
        let floor: String
        let floorCode: UInt8
        let roomCode: UInt8
        var propertyName: String? = nil
    }

    let id: ID
    let name: String
    let scope: String
    let phase: String
    let property: String
    let fixtureCode: UInt8
    let rooms: [Room]

    static let fixtures = [
        WorkspaceProject(id: .mapleKitchen, name: "Maple Kitchen", scope: "Kitchen cabinetry and pantry storage",
                         phase: "Consultation", property: "Maple House", fixtureCode: 1, rooms: [
                            Room(id: .kitchen, name: "Kitchen", floor: "Ground floor", floorCode: 1, roomCode: 1),
                            Room(id: .pantry, name: "Pantry", floor: "Ground floor", floorCode: 1, roomCode: 2)
                         ]),
        WorkspaceProject(id: .harborBuiltIns, name: "Harbor Built-ins", scope: "Living room shelves and media base cabinets",
                         phase: "Planning", property: "Harbor House", fixtureCode: 2, rooms: [
                            Room(id: .livingRoom, name: "Living room", floor: "Ground floor", floorCode: 1, roomCode: 1),
                            Room(id: .loft, name: "Loft", floor: "Upper floor", floorCode: 2, roomCode: 2)
                         ])
    ]

    static func restore(_ identifier: String) -> WorkspaceProject {
        fixtures.first { $0.id.rawValue == identifier } ?? fixtures[0]
    }
}

enum ConsultationStorage {
    static let testRoot: URL? = {
        #if DEBUG && targetEnvironment(simulator)
        if let value = ProcessInfo.processInfo.environment["CABINET_UI_TEST_RUN"], let run = UUID(uuidString: value) {
            return URL.applicationSupportDirectory.appending(path: "Consultation Tests").appending(path: run.uuidString)
        }
        #endif
        return nil
    }()

    static let root: URL = testRoot ?? .applicationSupportDirectory
}

/// A visit observation records what was checked on site, independently of a LiDAR estimate.
struct FieldObservation: Codable, Equatable, Sendable {
    enum Subject: String, CaseIterable, Codable, Sendable {
        case width, depth, height

        var title: String {
            switch self {
            case .width: "Room width"
            case .depth: "Room depth"
            case .height: "Floor-to-ceiling height"
            }
        }
    }

    enum Standing: String, Codable, Sendable { case manual, verified }
    enum Instrument: String, CaseIterable, Codable, Sendable { case tape, laser }

    var version = 1
    var subject: Subject = .width
    var reference = ""
    var standing: Standing = .manual
    var instrument: Instrument = .tape
    var observer = ""
    var verifiedAt: Date?

    var isValid: Bool {
        guard version == 1, !reference.blank, reference.utf8.count <= 256, observer.utf8.count <= 128 else { return false }
        switch standing {
        case .manual: return verifiedAt == nil
        case .verified: return !observer.blank && verifiedAt?.timeIntervalSince1970.isFinite == true
        }
    }

    mutating func verify(at date: Date) {
        guard standing == .manual, isValid, !observer.blank, date.timeIntervalSince1970.isFinite else { return }
        standing = .verified
        verifiedAt = date
    }
}

struct VisitDraft: Equatable, Codable, Sendable {
    var discussion = ""
    var decisions = ""
    var selections: [Selection] = []
    var measurements: [Measurement] = []
    var utilities: [Utility] = []
    var followUps: [FollowUp] = []

    enum SelectionStatus: String, Codable, CaseIterable {
        case proposed = "Proposed", selected = "Selected", deferred = "Deferred"
    }

    struct Selection: Codable, Identifiable, Equatable, Sendable {
        var id = UUID()
        var item = ""
        var choice = ""
        var status = SelectionStatus.proposed
    }

    enum Unit: String, Codable, CaseIterable {
        case inches = "in", millimeters = "mm"
    }

    enum Method: String, Codable, CaseIterable {
        case estimated = "Estimated", tape = "Tape verified", laser = "Laser verified"
    }

    struct Measurement: Codable, Identifiable, Equatable, Sendable {
        var id = UUID()
        var room: WorkspaceProject.Room.ID? = nil
        var label = ""
        var value: Double? = nil
        var unit = Unit.inches
        var method = Method.estimated
        var fieldObservation: FieldObservation? = nil

        var displayLabel: String { fieldObservation?.subject.title ?? label }
    }

    enum UtilityKind: String, Codable, CaseIterable {
        case electrical = "Electrical", plumbing = "Plumbing", ventilation = "Ventilation", gas = "Gas", other = "Other"
    }

    struct Utility: Codable, Identifiable, Equatable, Sendable {
        var id = UUID()
        var room: WorkspaceProject.Room.ID? = nil
        var kind = UtilityKind.electrical
        var location = ""
    }

    struct FollowUp: Codable, Identifiable, Equatable, Sendable {
        var id = UUID()
        var action = ""
        var owner = ""
        var completed = false
    }

    func validate(for project: WorkspaceProject) throws {
        let rooms = Set(project.rooms.map(\.id))
        for row in selections where row.item.blank || row.choice.blank {
            throw ConsultationDraftStore.DraftError.invalidEntry("Enter an item and choice for each selection.")
        }
        for row in measurements {
            guard let room = row.room, rooms.contains(room), !row.displayLabel.blank,
                  let value = row.value, value.isFinite, value > 0 else {
                throw ConsultationDraftStore.DraftError.invalidEntry("Choose a room and enter a label and positive value for each measurement.")
            }
            if let field = row.fieldObservation, !field.isValid {
                throw ConsultationDraftStore.DraftError.invalidEntry("Describe what was measured and complete the field verification details.")
            }
        }
        for row in utilities where row.location.blank || row.room.map(rooms.contains) != true {
            throw ConsultationDraftStore.DraftError.invalidEntry("Choose a room and describe each utility location.")
        }
        for row in followUps where row.action.blank {
            throw ConsultationDraftStore.DraftError.invalidEntry("Enter an action for each follow-up.")
        }
    }
}

private extension String {
    var blank: Bool { trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
}

/// A project draft is stored independently of its issued packet and scan archive.
actor ConsultationDraftStore {
    enum DraftError: LocalizedError {
        case unreadable, changed, invalidEntry(String)

        var errorDescription: String? {
            switch self {
            case .unreadable: "The saved draft could not be read. Its original file was kept."
            case .changed: "The draft changed in another window. Copy your edits before reopening it."
            case .invalidEntry(let message): message
            }
        }
    }

    static let local = ConsultationDraftStore(
        folder: ConsultationStorage.root.appending(path: "Lab Visit Drafts", directoryHint: .isDirectory)
    )

    private struct Record: Codable {
        let schema: Int
        let project: WorkspaceProject.ID
        let draft: VisitDraft
    }

    private let folder: URL

    init(folder: URL) { self.folder = folder }

    func read(for id: WorkspaceProject.ID) throws -> VisitDraft {
        if let bytes = try readFile(url(for: id, extension: "json")) {
            guard let record = try? JSONDecoder().decode(Record.self, from: bytes), record.schema == 1,
                  record.project == id else { throw DraftError.unreadable }
            return record.draft
        }
        guard let previous = try readFile(url(for: id, extension: "txt")) else { return VisitDraft() }
        guard let text = String(data: previous, encoding: .utf8) else { throw DraftError.unreadable }
        return VisitDraft(discussion: text)
    }

    func save(_ draft: VisitDraft, replacing original: VisitDraft, for project: WorkspaceProject) throws {
        let current = try read(for: project.id)
        guard current == original || current == draft else { throw DraftError.changed }
        guard draft != current else { return }
        try draft.validate(for: project)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        let bytes = try JSONEncoder().encode(Record(schema: 1, project: project.id, draft: draft))
        try bytes.write(to: url(for: project.id, extension: "json"), options: .atomic)
    }

    func recovery(for id: WorkspaceProject.ID) throws -> VisitDraft? {
        guard let bytes = try readFile(url(for: id, extension: "recovery")) else { return nil }
        guard let record = try? JSONDecoder().decode(Record.self, from: bytes),
              record.schema == 1, record.project == id else { throw DraftError.unreadable }
        return record.draft
    }

    func recover(_ draft: VisitDraft, replacing original: VisitDraft, for id: WorkspaceProject.ID) throws {
        let current = try recovery(for: id) ?? read(for: id)
        guard current == original || current == draft else { throw DraftError.changed }
        guard draft != current else { return }
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try JSONEncoder().encode(Record(schema: 1, project: id, draft: draft))
            .write(to: url(for: id, extension: "recovery"), options: .atomic)
    }

    func clearRecovery(for id: WorkspaceProject.ID, matching draft: VisitDraft) throws {
        if try recovery(for: id) == draft {
            try FileManager.default.removeItem(at: url(for: id, extension: "recovery"))
        }
    }

    private func readFile(_ url: URL) throws -> Data? {
        do {
            return try Data(contentsOf: url)
        } catch CocoaError.fileReadNoSuchFile {
            return nil
        }
    }

    private func url(for id: WorkspaceProject.ID, extension suffix: String) -> URL {
        folder.appending(path: id.rawValue + "." + suffix)
    }
}
