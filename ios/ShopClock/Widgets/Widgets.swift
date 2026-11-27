// The Shop Clock on the Lock Screen, Home Screen, Control Center, the Action Button, and as a Live
// Activity with the Dynamic Island. Widgets show the clock as last known (the app and every change
// refresh them); their buttons run the same actions as Siri, so nothing needs the app opened. If the
// phone hasn't been unlocked since it restarted, the buttons can't read the pairing and say so.
import WidgetKit
import SwiftUI
import AppIntents
import ActivityKit

@main
struct ShopClockWidgets: WidgetBundle {
    var body: some Widget {
        StatusWidget()
        ShopClockLiveActivity()
        if #available(iOS 18.0, *) {
            StartWorkControl()
            ClockToggleControl()
            PickerControl()
        }
    }
}

// MARK: Lock Screen and Home Screen

struct StatusEntry: TimelineEntry { let date: Date; let state: ClockState? }

struct StatusProvider: TimelineProvider {
    func placeholder(in context: Context) -> StatusEntry { StatusEntry(date: .now, state: nil) }
    func getSnapshot(in context: Context, completion: @escaping (StatusEntry) -> Void) { completion(StatusEntry(date: .now, state: ClockStore.shared.cached)) }
    func getTimeline(in context: Context, completion: @escaping (Timeline<StatusEntry>) -> Void) {
        Task {
            // A fresh look at the portal when there's time; the last known state otherwise
            let s = (try? await ClockStore.shared.refresh()) ?? ClockStore.shared.cached
            completion(Timeline(entries: [StatusEntry(date: .now, state: s)], policy: .after(Date().addingTimeInterval(15 * 60))))
        }
    }
}

struct StatusWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "ShopClockStatus", provider: StatusProvider()) { e in StatusView(state: e.state).containerBackground(.fill.tertiary, for: .widget) }
            .configurationDisplayName("Shop Clock")
            .description("What’s on the clock, and a button to start or stop it.")
            .supportedFamilies([.accessoryCircular, .accessoryRectangular, .accessoryInline, .systemSmall])
    }
}

struct StatusView: View {
    @Environment(\.widgetFamily) var family
    var state: ClockState?
    var body: some View {
        let t = state?.timer
        switch family {
        case .accessoryInline:
            if let t, let s = state { Text("\(s.activityLabel(t.activity)) ") + Text(Date(timeIntervalSince1970: t.since / 1000), style: .timer) } else { Text("Shop Clock: off") }
        case .accessoryCircular:
            if let t {
                Button(intent: TogglePauseIntent()) {
                    VStack { Image(systemName: t.running ? "hammer.fill" : "pause.fill"); Text(Date(timeIntervalSince1970: t.since / 1000), style: .timer).font(.caption2).monospacedDigit() }
                }.buttonStyle(.plain)
            } else {
                Button(intent: StartShopClockIntent()) { Image(systemName: "play.fill").font(.title) }.buttonStyle(.plain)
            }
        default:
            VStack(alignment: .leading, spacing: 2) {
                if let t, let s = state {
                    Text(s.lockScreenName(t.jobId)).font(.headline).lineLimit(1)
                    Text(s.activityLabel(t.activity)).font(.caption).lineLimit(1)
                    HStack {
                        if t.running { Text(Date(timeIntervalSince1970: t.since / 1000), style: .timer).monospacedDigit() } else { Text(t.paused == "break" ? "On a break" : "Paused") }
                        Spacer()
                        Button(intent: TogglePauseIntent()) { Image(systemName: t.running ? "pause.fill" : "play.fill") }
                    }
                } else {
                    Text("Not clocked in").font(.headline)
                    if let l = state?.last, let s = state { Text("\(s.activityLabel(l.activity)) · \(s.lockScreenName(l.jobId))").font(.caption).lineLimit(1) }
                    Button(intent: StartShopClockIntent()) { Label("Start work", systemImage: "play.fill") }
                }
            }
            .widgetURL(URL(string: "shopclock://pick"))
        }
    }
}

// MARK: Control Center, Lock Screen controls and the Action Button (iOS 18)

@available(iOS 18.0, *)
struct StartWorkControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ShopClockStart") {
            ControlWidgetButton(action: StartShopClockIntent()) { Label("Start work", systemImage: "play.fill") }
        }
        .displayName("Start work")
        .description("Starts the clock on the last project and activity.")
    }
}

@available(iOS 18.0, *)
struct ClockToggleControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ShopClockToggle", provider: ClockValueProvider()) { on in
            ControlWidgetToggle("Shop Clock", isOn: on, action: SetClockIntent()) { isOn in
                Label(isOn ? "On the clock" : "Off the clock", systemImage: isOn ? "hammer.fill" : "clock")
            }
        }
        .displayName("Shop Clock")
        .description("On: start the last project and activity. Off: clock out.")
    }
}

@available(iOS 18.0, *)
struct ClockValueProvider: ControlValueProvider {
    var previewValue: Bool { false }
    func currentValue() async throws -> Bool { (try? await ClockStore.shared.refresh())?.timer?.running ?? (ClockStore.shared.cached?.timer?.running ?? false) }
}

@available(iOS 18.0, *)
struct SetClockIntent: SetValueIntent, LiveActivityIntent {
    static var title: LocalizedStringResource = "Shop Clock on or off"
    static var authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed
    @Parameter(title: "On the clock") var value: Bool
    func perform() async throws -> some IntentResult {
        let s = await ClockStore.shared.perform(value ? "resumeLast" : "stop", source: "widget")
        await LiveActivityManager.sync(s)
        return .result()
    }
}

@available(iOS 18.0, *)
struct PickerControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: "ShopClockPicker") {
            ControlWidgetButton(action: OpenPickerIntent()) { Label("Switch task", systemImage: "list.bullet") }
        }
        .displayName("Switch task")
        .description("Opens Shop Clock’s activity and project picker.")
    }
}

// MARK: The Live Activity and the Dynamic Island

struct ShopClockLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: ShopClockAttributes.self) { context in
            LiveLockScreen(state: context.state)
                .padding()
                .activityBackgroundTint(Color.black.opacity(0.6))
                .activitySystemActionForegroundColor(.white)
        } dynamicIsland: { context in
            let st = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) { Label(st.activity, systemImage: st.running ? "hammer.fill" : "pause.fill").font(.headline).lineLimit(1) }
                DynamicIslandExpandedRegion(.trailing) { ElapsedLabel(state: st).font(.title3.bold()) }
                DynamicIslandExpandedRegion(.center) { Text(st.project).font(.subheadline).lineLimit(1) }
                DynamicIslandExpandedRegion(.bottom) { LiveButtons(state: st) }
            } compactLeading: {
                Image(systemName: st.running ? "hammer.fill" : "pause.fill").foregroundStyle(st.running ? .green : .orange)
            } compactTrailing: {
                ElapsedLabel(state: st).frame(maxWidth: 56).monospacedDigit()
            } minimal: {
                Image(systemName: st.running ? "hammer.fill" : "pause.fill").foregroundStyle(st.running ? .green : .orange)
            }
            .widgetURL(URL(string: "shopclock://pick"))
        }
    }
}

struct ElapsedLabel: View {
    var state: ShopClockAttributes.ContentState
    var body: some View {
        if state.running { Text(state.startDate, style: .timer).monospacedDigit() } else { Text("Paused") }
    }
}

struct LiveLockScreen: View {
    var state: ShopClockAttributes.ContentState
    var body: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack {
                VStack(alignment: .leading) {
                    Text(state.project).font(.headline).lineLimit(1)
                    Text(state.activity).font(.subheadline).foregroundStyle(.secondary).lineLimit(1)
                }
                Spacer()
                ElapsedLabel(state: state).font(.title.bold())
            }
            LiveButtons(state: state)
        }
    }
}

/// Pause or resume, switch task (opens the picker), clock out.
struct LiveButtons: View {
    var state: ShopClockAttributes.ContentState
    var body: some View {
        HStack {
            Button(intent: TogglePauseIntent()) { Label(state.running ? "Pause" : "Resume", systemImage: state.running ? "pause.fill" : "play.fill") }
            Button(intent: OpenPickerIntent()) { Label("Switch", systemImage: "arrow.triangle.swap") }
            Button(intent: ClockOutIntent()) { Label("Clock out", systemImage: "stop.fill") }.tint(.red)
        }
        .buttonStyle(.bordered)
        .font(.caption.bold())
    }
}
