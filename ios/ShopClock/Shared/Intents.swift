// Shop Clock actions for Siri, Shortcuts, the Action Button, NFC automations, Lock Screen widgets and
// controls, and the Live Activity's buttons. Changing the activity never asks for the project again: it
// carries on. They run without unlocking (the clock holds no customer money or documents); "open"
// actions bring up the app's picker. Each change goes through ClockStore, so it's the same record as
// the kiosk and Cabinet Studio, and works offline (it waits, and is sent in order).
import AppIntents
import Foundation

// MARK: Projects and activities, for Siri and Shortcuts

struct ProjectEntity: AppEntity, Identifiable {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Project"
    static var defaultQuery = ProjectQuery()
    var id: String
    var name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}

struct ProjectQuery: EntityStringQuery {
    private var all: [ProjectEntity] {
        let s = ClockStore.shared.cached
        return (s?.jobs ?? []).map { ProjectEntity(id: $0.id, name: $0.name) } + [ProjectEntity(id: ShopJob.id, name: ShopJob.name)]
    }
    func entities(for identifiers: [String]) async throws -> [ProjectEntity] { all.filter { identifiers.contains($0.id) } }
    func entities(matching string: String) async throws -> [ProjectEntity] { all.filter { $0.name.localizedCaseInsensitiveContains(string) } }
    func suggestedEntities() async throws -> [ProjectEntity] { all }
}

struct ActivityEntity: AppEntity, Identifiable {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Activity"
    static var defaultQuery = ActivityQuery()
    var id: String
    var label: String
    var synonyms: [String]
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(label)", synonyms: synonyms.map { LocalizedStringResource(stringLiteral: $0) }) }
}

struct ActivityQuery: EntityStringQuery {
    private var all: [ActivityEntity] {
        let acts = ClockStore.shared.cached?.ownerActivities ?? []
        return acts.map { ActivityEntity(id: $0.id, label: $0.label, synonyms: ($0.say ?? []) + [$0.id]) }
    }
    func entities(for identifiers: [String]) async throws -> [ActivityEntity] { all.filter { identifiers.contains($0.id) } }
    func entities(matching string: String) async throws -> [ActivityEntity] {
        all.filter { a in a.label.localizedCaseInsensitiveContains(string) || a.synonyms.contains { $0.localizedCaseInsensitiveContains(string) } }
    }
    func suggestedEntities() async throws -> [ActivityEntity] { all }
}

// MARK: Changes to the clock

/// Shared by every change: send it, update the Live Activity, say what the clock is doing now.
private func change(_ op: String, jobId: String? = nil, activity: String? = nil, source: String = "shortcut") async -> String {
    guard ClockStore.shared.paired else { return "Shop Clock isn’t paired yet. Open the app to pair it." }
    let s = await ClockStore.shared.perform(op, jobId: jobId, activity: activity, source: source)
    #if canImport(ActivityKit)
    await LiveActivityManager.sync(s)
    #endif
    if let err = ClockStore.shared.lastError, !err.hasPrefix("Offline") { return err }
    guard let s, let t = s.timer else { return "Clocked out." }
    let what = "\(s.activityLabel(t.activity)), \(s.jobName(t.jobId))"
    return t.running ? "On the clock: \(what)." : (t.paused == "break" ? "On a break." : "Paused.")
}

struct StartShopClockIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Start work"
    static var description = IntentDescription("Starts the clock on the last project and activity (or resumes it after a break).")
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult & ProvidesDialog { .result(dialog: "\(await change("resumeLast"))") }
}

struct SwitchActivityIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Switch activity"
    static var description = IntentDescription("Changes what you’re doing; the project carries on.")
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Activity") var activity: ActivityEntity
    init() {}
    init(activity: ActivityEntity) { self.activity = activity }
    func perform() async throws -> some IntentResult & ProvidesDialog { .result(dialog: "\(await change("switchActivity", activity: activity.id))") }
}

struct SelectProjectIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Work on a project"
    static var description = IntentDescription("Switches the clock to a project, keeping the activity.")
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "Project") var project: ProjectEntity
    func perform() async throws -> some IntentResult & ProvidesDialog {
        let s = ClockStore.shared.cached
        let act = s?.timer?.activity ?? s?.last?.activity
        if s?.timer == nil, let act { return .result(dialog: "\(await change("start", jobId: project.id, activity: act))") }
        return .result(dialog: "\(await change("switchJob", jobId: project.id))")
    }
}

struct TakeBreakIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Take a break"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult & ProvidesDialog { .result(dialog: "\(await change("break"))") }
}

struct PauseClockIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Pause the clock"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult { _ = await change("pause", source: "widget"); return .result() }
}

struct ResumeWorkIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Resume work"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult & ProvidesDialog { .result(dialog: "\(await change("resume"))") }
}

struct ClockOutIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Clock out"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult & ProvidesDialog { .result(dialog: "\(await change("stop"))") }
}

/// The Live Activity's pause/resume button: one tap does whichever fits.
struct TogglePauseIntent: AppIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Pause or resume"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    func perform() async throws -> some IntentResult {
        let running = ClockStore.shared.cached?.timer?.running ?? false
        _ = await change(running ? "pause" : "resume", source: "widget")
        return .result()
    }
}

// MARK: Opening the app

struct OpenShopClockIntent: AppIntent {
    static var title: LocalizedStringResource = "Open Shop Clock"
    static var openAppWhenRun = true
    func perform() async throws -> some IntentResult { .result() }
}

/// Opens the app on the project and activity picker (from a widget, a control, or the Live Activity).
struct OpenPickerIntent: AppIntent {
    static var title: LocalizedStringResource = "Choose project and activity"
    static var openAppWhenRun = true
    func perform() async throws -> some IntentResult {
        UserDefaults(suiteName: ClockConfig.appGroup)?.set(true, forKey: "openPicker")
        return .result()
    }
}
