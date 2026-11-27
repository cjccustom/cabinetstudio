// Shop Clock for iPhone: a companion to Cabinet Studio for the clock only (not the design app).
// One-touch timer controls, the project and activity pickers, favorites, today's time to check, the
// kiosk, and Siri, Shortcuts, widgets, controls and the Live Activity around it.
import SwiftUI
import BackgroundTasks
import AppIntents

@main
struct ShopClockApp: App {
    @UIApplicationDelegateAdaptor(AppDelegate.self) var delegate
    @StateObject private var model = ClockModel()
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            RootView()
                .environmentObject(model)
                .onOpenURL { url in model.open(url) }
        }
        .onChange(of: phase) { _, p in
            if p == .active { Task { await model.refresh() } }
            if p == .background { scheduleSync() }
        }
        .backgroundTask(.appRefresh("com.cjccustomcarpentry.shopclock.sync")) {
            // Send waiting changes and keep the Live Activity and widgets current
            await ClockStore.shared.flush()
            await LiveActivityManager.sync(ClockStore.shared.cached)
            await scheduleSync()
        }
    }
}

@MainActor func scheduleSync() {
    let r = BGAppRefreshTaskRequest(identifier: "com.cjccustomcarpentry.shopclock.sync")
    r.earliestBeginDate = Date().addingTimeInterval(15 * 60)
    try? BGTaskScheduler.shared.submit(r)
}

@MainActor final class AppDelegate: NSObject, UIApplicationDelegate {
    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil) -> Bool {
        LiveActivityManager.start()
        Reminders.shared.setUp()
        ShopClockShortcuts.updateAppShortcutParameters()
        return true
    }
}

/// The app's view of the clock, refreshed from ClockStore.
@MainActor final class ClockModel: ObservableObject {
    @Published var state: ClockState? = ClockStore.shared.cached
    @Published var paired = ClockStore.shared.paired
    @Published var message: String?
    @Published var showPicker = false
    @Published var showToday = false
    @Published var waiting = ClockStore.shared.queue.count
    private var poll: Timer?

    init() {
        poll = Timer.scheduledTimer(withTimeInterval: 20, repeats: true) { [weak self] _ in Task { await self?.refresh() } }
    }

    func refresh() async {
        paired = ClockStore.shared.paired
        guard paired else { return }
        await ClockStore.shared.flush()
        loaded()
        if UserDefaults(suiteName: ClockConfig.appGroup)?.bool(forKey: "openPicker") == true {
            UserDefaults(suiteName: ClockConfig.appGroup)?.set(false, forKey: "openPicker")
            showPicker = true
        }
    }
    private func loaded() {
        state = ClockStore.shared.cached
        waiting = ClockStore.shared.queue.count
        message = ClockStore.shared.lastError
        paired = ClockStore.shared.paired
        Task { await LiveActivityManager.sync(state) }
        Reminders.shared.clockChanged(state)
        ShopClockShortcuts.updateAppShortcutParameters()
    }

    func perform(_ op: String, jobId: String? = nil, activity: String? = nil) {
        UIImpactFeedbackGenerator(style: .medium).impactOccurred()
        Task { _ = await ClockStore.shared.perform(op, jobId: jobId, activity: activity); loaded() }
        // Shown at once, before the portal answers
        if let s = state { state = ClockStore.apply(PendingOp(opId: "preview", op: op, jobId: jobId, activity: activity, at: ClockStore.shared.now, source: "ios"), to: s) }
    }

    /// An activity: switch to it (the project carries on), or start it; a project activity from the shop's own time asks for a project.
    func choose(_ a: ClockActivity, project: String? = nil) {
        let cur = state?.timer?.jobId ?? state?.last?.jobId
        if a.project, project == nil, cur == nil || cur == ShopJob.id { pendingActivity = a; showProjects = true; return }
        if state?.timer == nil { perform("start", jobId: a.project ? (project ?? cur) : ShopJob.id, activity: a.id) }
        else { perform("switchActivity", jobId: project, activity: a.id) }
    }
    @Published var showProjects = false
    var pendingActivity: ClockActivity?
    func chooseProject(_ id: String) {
        showProjects = false
        if let a = pendingActivity { pendingActivity = nil; choose(a, project: id); return }
        if let t = state?.timer { perform("switchJob", jobId: id, activity: t.activity) }
        else if let act = state?.last?.activity { perform("start", jobId: id, activity: act) }
        else { pendingProject = id; showPicker = true }
    }
    var pendingProject: String?

    func pair(code: String, label: String) async {
        do { try await ClockStore.shared.pair(code: code, label: label); message = nil; loaded() }
        catch { message = error.localizedDescription }
    }

    func open(_ url: URL) {
        switch url.host {
        case "pick": showPicker = true
        case "today": showToday = true
        case "projects": showProjects = true
        default: break
        }
    }
}
