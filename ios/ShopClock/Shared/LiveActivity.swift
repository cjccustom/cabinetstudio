// The Shop Clock's Live Activity (Lock Screen and Dynamic Island) while the clock runs or is paused.
// Its content matches what the portal pushes (portal/src/apns.ts), so a timer started on the shop
// tablet appears here without the app being opened (iOS 17.2+, push-to-start), and changes made
// anywhere update it. It only shows the clock: if iOS ends it (after about 8 hours, or when dismissed),
// the timer on the portal carries on, and the app starts a new one the next time it's opened.
import Foundation
#if canImport(ActivityKit)
import ActivityKit

struct ShopClockAttributes: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var project: String
        var activity: String
        var startedAt: Double        // seconds since 1970
        var running: Bool
        var pausedAt: Double?
        var dayStart: Double
        var startDate: Date { Date(timeIntervalSince1970: startedAt) }
    }
    var title: String
}

extension ShopClockAttributes.ContentState {
    init?(_ s: ClockState) {
        guard let t = s.timer else { return nil }
        self.init(project: s.lockScreenName(t.jobId), activity: s.activityLabel(t.activity), startedAt: t.since / 1000, running: t.running, pausedAt: t.running ? nil : t.since / 1000, dayStart: t.day / 1000)
    }
}

enum LiveActivityManager {
    /// Make the Live Activity match the clock: start it, update it, or end it.
    static func sync(_ s: ClockState?) async {
        let current = Activity<ShopClockAttributes>.activities
        guard let s, let content = ShopClockAttributes.ContentState(s) else {
            for a in current { await a.end(nil, dismissalPolicy: .immediate) }
            return
        }
        let c = ActivityContent(state: content, staleDate: Date().addingTimeInterval(8 * 3600))
        if let a = current.first {
            await a.update(c)
            for extra in current.dropFirst() { await extra.end(nil, dismissalPolicy: .immediate) }
        } else if ActivityAuthorizationInfo().areActivitiesEnabled {
            do {
                let a = try Activity.request(attributes: ShopClockAttributes(title: "Shop Clock"), content: c, pushType: ClockConfig.demo ? nil : .token)
                watch(a)
            } catch {
                // Not allowed right now (background, Live Activities off): the clock itself is unaffected
            }
        }
    }

    /// Tokens may have arrived before pairing completed.
    static func registerCurrentTokens() async {
        guard !ClockConfig.demo else { return }
        if #available(iOS 17.2, *), let token = Activity<ShopClockAttributes>.pushToStartToken {
            await ClockStore.shared.registerPush(kind: "start", token: token)
        }
        for activity in Activity<ShopClockAttributes>.activities {
            if let token = activity.pushToken {
                await ClockStore.shared.registerPush(kind: "activity", token: token, activityId: activity.id)
            }
        }
    }

    /// Send each Live Activity's push token to the portal, so changes made elsewhere update it.
    static func watch(_ a: Activity<ShopClockAttributes>) {
        Task { for await token in a.pushTokenUpdates { await ClockStore.shared.registerPush(kind: "activity", token: token, activityId: a.id) } }
    }

    /// Once, at launch: the push-to-start token (iOS 17.2+), and Live Activities the portal starts.
    static func start() {
        guard !ClockConfig.demo else { return }
        for a in Activity<ShopClockAttributes>.activities { watch(a) }
        Task { for await a in Activity<ShopClockAttributes>.activityUpdates { watch(a) } }
        if #available(iOS 17.2, *) {
            Task { for await token in Activity<ShopClockAttributes>.pushToStartTokenUpdates { await ClockStore.shared.registerPush(kind: "start", token: token) } }
        }
    }
}
#endif
