// What Siri and the Shortcuts app offer without setting anything up. Apple requires the app's name in
// each phrase ("Start Shop Clock", "Start face frames in Shop Clock"); for a phrase without it ("Start
// assembly"), make a personal shortcut with that name in the Shortcuts app (see Settings in the app).
import AppIntents

struct ShopClockShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: StartShopClockIntent(), phrases: ["Start \(.applicationName)", "Start work with \(.applicationName)", "Resume \(.applicationName)"], shortTitle: "Start work", systemImageName: "play.fill")
        AppShortcut(intent: SwitchActivityIntent(), phrases: ["Start \(\.$activity) in \(.applicationName)", "Switch \(.applicationName) to \(\.$activity)", "\(.applicationName) \(\.$activity)"], shortTitle: "Switch activity", systemImageName: "arrow.triangle.swap")
        AppShortcut(intent: SelectProjectIntent(), phrases: ["Work on \(\.$project) in \(.applicationName)", "Switch \(.applicationName) project to \(\.$project)"], shortTitle: "Project", systemImageName: "folder")
        AppShortcut(intent: TakeBreakIntent(), phrases: ["Take a break in \(.applicationName)", "\(.applicationName) break"], shortTitle: "Take a break", systemImageName: "cup.and.saucer.fill")
        AppShortcut(intent: ResumeWorkIntent(), phrases: ["Resume work in \(.applicationName)", "Back to work in \(.applicationName)"], shortTitle: "Resume", systemImageName: "play.circle")
        AppShortcut(intent: ClockOutIntent(), phrases: ["Clock out of \(.applicationName)", "Clock out with \(.applicationName)"], shortTitle: "Clock out", systemImageName: "stop.fill")
        AppShortcut(intent: OpenShopClockIntent(), phrases: ["Open \(.applicationName)"], shortTitle: "Open", systemImageName: "clock")
    }
}
