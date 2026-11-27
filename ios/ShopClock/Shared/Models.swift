// What the portal's Shop Clock sends (portal/src/clockCore.ts): the timer, projects, activities,
// today's entries, alerts. Fields the app doesn't use are ignored when decoding.
import Foundation

struct ClockTimer: Codable, Equatable {
    var state: String            // "running" or "paused"
    var jobId: String
    var activity: String
    var since: Double            // ms since 1970: when this stretch began (or the pause)
    var day: Double              // ms: when work began today
    var paused: String?          // "break" or "pause"
    var running: Bool { state == "running" }
}

struct ClockJob: Codable, Identifiable, Hashable {
    var id: String
    var name: String
    var code: String
    var client: String?
    var status: String
}

struct ClockActivity: Codable, Identifiable, Hashable {
    var id: String
    var label: String
    var kind: String             // production, selling, support, overhead, rework, break, machine
    var project: Bool
    var archived: Bool?
    var say: [String]?
}

struct ClockEntry: Codable, Identifiable, Hashable {
    var id: String
    var jobId: String
    var phase: String
    var start: Double
    var end: Double
    var note: String?
    var status: String?          // confirmed, estimated, provisional
    var review: String?
    var source: String?
}

struct ClockAlert: Codable, Hashable { var kind: String; var text: String; var since: Double }

struct Place: Codable, Hashable, Identifiable {
    var id: String
    var name: String
    var lat: Double
    var lon: Double
    var radius: Double
    var kind: String             // shop or jobsite
    var jobId: String?
}

struct PublicSettings: Codable {
    var maxHours: Double
    var dayEnd: String
    var tz: String
    var lockScreen: String       // "name" or "code"
    var remindAt: String?
    var places: [Place]
}

struct LastWork: Codable, Equatable { var jobId: String; var activity: String }
struct MachineState: Codable, Equatable { var jobId: String?; var since: Double; var attended: Bool }
struct Appointment: Codable, Hashable { var id: String?; var kind: String; var start: String; var end: String?; var location: String?; var who: String?; var folderId: String? }

struct ClockState: Codable {
    var rev: Int
    var now: Double
    var timer: ClockTimer?
    var last: LastWork?
    var machine: MachineState?
    var jobs: [ClockJob]
    var activities: [ClockActivity]
    var favorites: [String]
    var settings: PublicSettings
    var today: [ClockEntry]
    var alerts: [ClockAlert]
    var appointments: [Appointment]?
}

/// A change waiting to reach the portal (made offline, or not answered yet).
struct PendingOp: Codable, Equatable {
    var opId: String
    var op: String
    var jobId: String?
    var activity: String?
    var at: Double
    var source: String
}

enum ShopJob {
    static let id = "shop"
    static let name = "Shop and business"
}

extension ClockState {
    func job(_ id: String) -> ClockJob? { jobs.first { $0.id == id } }
    func activity(_ id: String) -> ClockActivity? { activities.first { $0.id == id } }
    func activityLabel(_ id: String) -> String { activity(id)?.label ?? id }
    /// The project's name, or "Shop and business".
    func jobName(_ id: String) -> String { id == ShopJob.id ? ShopJob.name : (job(id)?.name ?? "Project") }
    /// What the Lock Screen shows: the name, or only the project's code when the owner chose privacy.
    func lockScreenName(_ id: String) -> String {
        if id == ShopJob.id { return "Shop" }
        guard let j = job(id) else { return "Project" }
        return settings.lockScreen == "code" ? j.code : j.name
    }
    var favoriteActivities: [ClockActivity] { favorites.compactMap { activity($0) } }
    var ownerActivities: [ClockActivity] { activities.filter { $0.kind != "machine" && $0.kind != "break" && $0.archived != true } }
}
