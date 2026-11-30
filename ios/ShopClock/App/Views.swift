// The screens: pairing; the clock (the project, the activity and the time, big; favorite activities as
// big buttons; break, pause, resume, clock out; the CNC); the project and activity pickers; today's
// time to check (confirm detected time, assign it, fix times, fill gaps); settings.
import AppIntents
import SwiftUI
import SafariServices

struct RootView: View {
    @EnvironmentObject var m: ClockModel
    var body: some View {
        VStack(spacing: 0) {
            if ClockConfig.demo {
                Text("Demo · fictional labor records")
                    .font(.footnote.weight(.semibold))
                    .frame(maxWidth: .infinity)
                    .padding(6)
                    .background(.orange.opacity(0.15))
            }
            if m.paired { ClockView() } else { PairView() }
        }
    }
}

struct PairView: View {
    @EnvironmentObject var m: ClockModel
    @State private var code = ""
    @State private var name = UIDevice.current.name
    @State private var busy = false
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    if ClockConfig.demo {
                        Text("Enter \(DemoClock.code) to pair with the on-device demo clock.")
                    } else if ClockStore.shared.portal != nil {
                        Text("In Cabinet Studio, open Job & clock → Devices and detection → Pair a device, and type the code here.")
                    } else {
                        Text("The Clock portal is unavailable in this build.")
                    }
                    TextField("Pairing code", text: $code).textInputAutocapitalization(.characters).font(.title2.monospaced()).autocorrectionDisabled()
                    TextField("Device name", text: $name)
                }
                if let msg = m.message { Section { Text(msg).foregroundStyle(.red) } }
                Section {
                    Button(busy ? "Pairing…" : "Pair") { busy = true; Task { await m.pair(code: code, label: name); busy = false } }
                        .disabled(code.count < 8 || busy || (!ClockConfig.demo && ClockStore.shared.portal == nil))
                }
            }
            .navigationTitle("Shop Clock")
        }
    }
}

/// The elapsed time, ticking.
struct Elapsed: View {
    var since: Double
    var body: some View {
        TimelineView(.periodic(from: .now, by: 1)) { ctx in
            let s = max(0, Int(ctx.date.timeIntervalSince1970 - since / 1000))
            Text(String(format: "%d:%02d:%02d", s / 3600, s % 3600 / 60, s % 60)).monospacedDigit()
        }
    }
}

struct ClockView: View {
    @EnvironmentObject var m: ClockModel
    @State private var settings = false
    @State private var confirmOut = false
    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 16) {
                    if let s = m.state {
                        status(s)
                        if let a = s.alerts.first { alert(a, s) }
                        controls(s)
                        favorites(s)
                        machine(s)
                        today(s)
                    } else {
                        ProgressView("Loading the clock…").frame(maxWidth: .infinity)
                    }
                    if m.waiting > 0 || m.message != nil {
                        Text(m.message ?? "\(m.waiting) change(s) waiting").font(.footnote).foregroundStyle(.secondary)
                    }
                }
                .padding()
            }
            .refreshable { await m.refresh() }
            .navigationTitle("Shop Clock")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button { m.showToday = true } label: { Label("Today", systemImage: "list.bullet.rectangle") } }
                ToolbarItem(placement: .topBarTrailing) { Button { settings = true } label: { Label("Settings", systemImage: "gearshape") } }
            }
            .sheet(isPresented: $m.showPicker) { ActivityPicker() }
            .sheet(isPresented: $m.showProjects) { ProjectPicker() }
            .sheet(isPresented: $m.showToday) { TodayView() }
            .sheet(isPresented: $settings) { SettingsView() }
            .confirmationDialog("Clock out?", isPresented: $confirmOut) {
                Button("Clock out now", role: .destructive) { m.perform("stop") }
            }
        }
    }

    @ViewBuilder func status(_ s: ClockState) -> some View {
        let t = s.timer
        VStack(alignment: .leading, spacing: 6) {
            Text(t == nil ? "NOT CLOCKED IN" : t!.running ? "WORKING" : t!.paused == "break" ? "ON A BREAK" : "PAUSED")
                .font(.caption.bold()).foregroundStyle(t?.running == true ? .green : .orange)
            Button { m.showProjects = true } label: {
                Text(t.map { s.jobName($0.jobId) } ?? s.last.map { s.jobName($0.jobId) } ?? "Pick a project").font(.largeTitle.bold()).multilineTextAlignment(.leading)
            }.buttonStyle(.plain)
            Button { m.showPicker = true } label: {
                Text(t.map { s.activityLabel($0.activity) } ?? s.last.map { s.activityLabel($0.activity) } ?? "").font(.title2).foregroundStyle(.tint)
            }.buttonStyle(.plain)
            if let t { Elapsed(since: t.since).font(.system(size: 64, weight: .bold)) } else { Text("0:00:00").font(.system(size: 64, weight: .bold)).foregroundStyle(.secondary) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .background(RoundedRectangle(cornerRadius: 18).fill(Color(.secondarySystemBackground)))
    }

    @ViewBuilder func alert(_ a: ClockAlert, _ s: ClockState) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            Text(a.text).font(.headline)
            NavigationLink("It stopped at…") { StopAtView(since: s.timer?.since ?? a.since) }
                .buttonStyle(.borderedProminent).tint(.orange)
        }
        .padding().frame(maxWidth: .infinity, alignment: .leading)
        .background(RoundedRectangle(cornerRadius: 14).stroke(.orange, lineWidth: 2))
    }

    @ViewBuilder func controls(_ s: ClockState) -> some View {
        HStack(spacing: 10) {
            if let t = s.timer {
                if t.running {
                    big("Break", "cup.and.saucer.fill") { m.perform("break") }
                    big("Pause", "pause.fill") { m.perform("pause") }
                } else {
                    big("Resume", "play.fill", prominent: true) { m.perform("resume") }
                }
                big("Clock out", "stop.fill", tint: .red) { confirmOut = true }
            } else {
                big(s.last.map { "Start: \(s.activityLabel($0.activity))" } ?? "Start", "play.fill", prominent: true) {
                    if s.last != nil { m.perform("resumeLast") } else { m.showProjects = true }
                }
                big("Project", "folder") { m.showProjects = true }
            }
        }
    }

    func big(_ title: String, _ icon: String, prominent: Bool = false, tint: Color? = nil, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Label(title, systemImage: icon).font(.title3.bold()).frame(maxWidth: .infinity, minHeight: 64)
        }
        .buttonStyle(.borderedProminent)
        .tint(tint ?? (prominent ? .accentColor : .gray))
    }

    @ViewBuilder func favorites(_ s: ClockState) -> some View {
        LazyVGrid(columns: [GridItem(.adaptive(minimum: 150), spacing: 10)], spacing: 10) {
            ForEach(s.favoriteActivities) { a in
                Button { m.choose(a) } label: {
                    Text(a.label).font(.title3.weight(.semibold)).frame(maxWidth: .infinity, minHeight: 72, alignment: .bottomLeading).padding(.horizontal, 6)
                }
                .buttonStyle(.bordered)
                .tint(s.timer?.running == true && s.timer?.activity == a.id ? .accentColor : .secondary)
            }
            Button { m.showPicker = true } label: { Text("More…").font(.title3).frame(maxWidth: .infinity, minHeight: 72) }.buttonStyle(.bordered)
        }
    }

    @ViewBuilder func machine(_ s: ClockState) -> some View {
        HStack {
            if let mc = s.machine { Text("CNC running ").bold() + Text(Date(timeIntervalSince1970: mc.since / 1000), style: .timer) } else { Text("CNC idle").foregroundStyle(.secondary) }
            Spacer()
            Button(s.machine == nil ? "CNC start" : "CNC stop") {
                Task { try? await ClockStore.shared.machine(s.machine == nil ? "start" : "stop", jobId: s.timer?.jobId); await m.refresh() }
            }.buttonStyle(.bordered)
        }
    }

    @ViewBuilder func today(_ s: ClockState) -> some View {
        let total = s.today.reduce(0) { $0 + ($1.end - $1.start) } + ((s.timer?.running ?? false) ? ClockStore.shared.now - s.timer!.since : 0)
        Button { m.showToday = true } label: {
            HStack { Text("Today"); Spacer(); Text(hm(total)).bold(); Image(systemName: "chevron.right") }
        }
        .padding().background(RoundedRectangle(cornerRadius: 14).fill(Color(.secondarySystemBackground)))
    }
}

func hm(_ ms: Double) -> String { let m = Int(ms / 60000); return m < 60 ? "\(m)m" : "\(m / 60)h \(String(format: "%02d", m % 60))m" }
func clockTime(_ ms: Double) -> String { Date(timeIntervalSince1970: ms / 1000).formatted(date: .omitted, time: .shortened) }

struct StopAtView: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    var since: Double
    @State private var at = Date()
    init(since: Double) { self.since = since }
    var body: some View {
        Form {
            Text("Started \(Date(timeIntervalSince1970: since / 1000).formatted()).")
            DatePicker("Work stopped", selection: $at, in: Date(timeIntervalSince1970: since / 1000)...Date())
            Button("Clock out at that time", role: .destructive) {
                Task { _ = await ClockStore.shared.perform("stop", at: at.timeIntervalSince1970 * 1000); await m.refresh(); dismiss() }
            }
        }
        .navigationTitle("When did work stop?")
        .onAppear { at = min(Date(), Date(timeIntervalSince1970: since / 1000 + 8 * 3600)) }
    }
}

struct ActivityPicker: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    @State private var editFavorites = false
    var body: some View {
        NavigationStack {
            List {
                if let s = m.state {
                    ForEach(s.ownerActivities) { a in
                        HStack {
                            Button { m.choose(a, project: m.pendingProject); m.pendingProject = nil; dismiss() } label: {
                                VStack(alignment: .leading) { Text(a.label).font(.title3); Text(a.project ? "on a project" : "the shop’s own time").font(.caption).foregroundStyle(.secondary) }
                            }
                            Spacer()
                            if editFavorites {
                                Button { toggle(a.id, s) } label: { Image(systemName: s.favorites.contains(a.id) ? "star.fill" : "star") }.buttonStyle(.plain).foregroundStyle(.yellow)
                            }
                        }.frame(minHeight: 52)
                    }
                }
            }
            .navigationTitle("Activity")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) { Button(editFavorites ? "Done" : "Favorites") { editFavorites.toggle() } }
                ToolbarItem(placement: .topBarTrailing) { Button("Close") { dismiss() } }
            }
        }
    }
    func toggle(_ id: String, _ s: ClockState) {
        let favs = s.favorites.contains(id) ? s.favorites.filter { $0 != id } : s.favorites + [id]
        Task { try? await ClockStore.shared.saveSettings(["favorites": favs]); await m.refresh() }
    }
}

struct ProjectPicker: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    @State private var q = ""
    var body: some View {
        NavigationStack {
            List {
                if let s = m.state {
                    let recent = Set(s.today.map(\.jobId))
                    let jobs = s.jobs.filter { q.isEmpty || "\($0.name) \($0.client ?? "") \($0.code)".localizedCaseInsensitiveContains(q) }
                        .sorted { recent.contains($0.id) && !recent.contains($1.id) }
                    ForEach(jobs) { j in
                        Button { m.chooseProject(j.id); dismiss() } label: {
                            VStack(alignment: .leading) { Text(j.name).font(.title3); Text("\(j.client ?? "") \(j.code)").font(.caption).foregroundStyle(.secondary) }
                        }.frame(minHeight: 52)
                    }
                    Button { m.chooseProject(ShopJob.id); dismiss() } label: {
                        VStack(alignment: .leading) { Text(ShopJob.name).font(.title3); Text("marketing, the books, maintenance").font(.caption).foregroundStyle(.secondary) }
                    }
                }
            }
            .searchable(text: $q)
            .navigationTitle("Project")
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Close") { dismiss() } } }
        }
    }
}

/// Today's time, to check: detected time to confirm, entries to fix or assign, gaps between them.
struct TodayView: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    @State private var day = Date()
    @State private var entries: [ClockEntry] = []
    @State private var selected = Set<String>()
    @State private var editMode: EditMode = .inactive
    @State private var error: String?
    var body: some View {
        NavigationStack {
            List(selection: editMode.isEditing ? $selected : nil) {
                DatePicker("Day", selection: $day, displayedComponents: .date).onChange(of: day) { _, _ in
                    selected.removeAll()
                    Task { await load() }
                }
                if let error { Text(error).foregroundStyle(.red) }
                let s = m.state
                ForEach(Array(entries.enumerated()), id: \.element.id) { i, e in
                    if i > 0, e.start - entries[i - 1].end > 10 * 60000 {
                        Text("Nothing on the clock \(clockTime(entries[i - 1].end))–\(clockTime(e.start))").font(.caption).foregroundStyle(.orange)
                    }
                    NavigationLink { EntryEdit(entry: e) { await load() } } label: {
                        VStack(alignment: .leading, spacing: 2) {
                            Text("\(clockTime(e.start))–\(clockTime(e.end))  \(s?.activityLabel(e.phase) ?? e.phase)").font(.body.weight(.semibold))
                            Text("\(s?.jobName(e.jobId) ?? "") · \(hm(e.end - e.start))\(e.status == "provisional" ? " · detected" : "")\(e.review != nil ? " · check" : "")")
                                .font(.caption).foregroundStyle(e.status == "provisional" || e.review != nil ? .orange : .secondary)
                        }
                    }.tag(e.id)
                }
            }
            .environment(\.editMode, $editMode)
            .navigationTitle("Today’s time")
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button(editMode.isEditing ? "Done" : "Select") {
                        if editMode.isEditing {
                            selected.removeAll()
                            editMode = .inactive
                        } else {
                            editMode = .active
                        }
                    }
                }
                ToolbarItem(placement: .topBarTrailing) { Button("Close") { dismiss() } }
                if editMode.isEditing {
                    ToolbarItemGroup(placement: .bottomBar) {
                        Button("Confirm") { Task { try? await ClockStore.shared.assign(Array(selected), status: "confirmed"); selected = []; await load() } }.disabled(selected.isEmpty)
                        Menu("Assign to…") {
                            ForEach(m.state?.jobs ?? []) { j in Button(j.name) { Task { try? await ClockStore.shared.assign(Array(selected), jobId: j.id); selected = []; await load() } } }
                            Button(ShopJob.name) { Task { try? await ClockStore.shared.assign(Array(selected), jobId: ShopJob.id); selected = []; await load() } }
                        }.disabled(selected.isEmpty)
                    }
                }
            }
            .task { await load() }
        }
    }
    func load() async {
        let start = Calendar.current.startOfDay(for: day)
        do { entries = try await ClockStore.shared.entries(from: start.timeIntervalSince1970 * 1000, to: start.addingTimeInterval(86400).timeIntervalSince1970 * 1000); error = nil }
        catch { self.error = error.localizedDescription }
    }
}

struct EntryEdit: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    @State var entry: ClockEntry
    var done: () async -> Void
    init(entry: ClockEntry, done: @escaping () async -> Void) { _entry = State(initialValue: entry); self.done = done }
    @State private var start = Date()
    @State private var end = Date()
    @State private var error: String?
    @State private var overlap = false
    var body: some View {
        Form {
            Picker("Project", selection: $entry.jobId) {
                ForEach(m.state?.jobs ?? []) { j in Text(j.name).tag(j.id) }
                Text(ShopJob.name).tag(ShopJob.id)
            }
            Picker("Activity", selection: $entry.phase) { ForEach(m.state?.ownerActivities ?? []) { a in Text(a.label).tag(a.id) } }
            DatePicker("Start", selection: $start)
            DatePicker("End", selection: $end)
            TextField("Note (dictate with the keyboard’s microphone)", text: Binding(get: { entry.note ?? "" }, set: { entry.note = $0.isEmpty ? nil : $0 }), axis: .vertical)
            if let error { Text(error).foregroundStyle(.red) }
            if overlap {
                Button("Make room (shorten the others)") { save("trim") }
                Button("Only the free time") { save("fit") }
            }
            Button("Save") { save("refuse") }
        }
        .navigationTitle("Entry")
        .onAppear { start = Date(timeIntervalSince1970: entry.start / 1000); end = Date(timeIntervalSince1970: entry.end / 1000) }
    }
    func save(_ mode: String) {
        var e = entry
        e.start = start.timeIntervalSince1970 * 1000
        e.end = end.timeIntervalSince1970 * 1000
        if e.status == "provisional" { e.status = "confirmed" }
        Task {
            do { try await ClockStore.shared.saveEntry(e, mode: mode); await done(); dismiss() }
            catch { self.error = error.localizedDescription; overlap = error.localizedDescription.contains("overlaps other time") }
        }
    }
}

struct SettingsView: View {
    @EnvironmentObject var m: ClockModel
    @Environment(\.dismiss) var dismiss
    @ObservedObject var reminders = Reminders.shared
    @State private var kiosk = false
    @AppStorage("demoOffline", store: ClockConfig.defaults) private var demoOffline = false
    var body: some View {
        NavigationStack {
            Form {
                if let s = m.state {
                    Section("Lock Screen and Live Activity") {
                        Picker("Show projects by", selection: Binding(get: { s.settings.lockScreen }, set: { v in Task { try? await ClockStore.shared.saveSettings(["lockScreen": v]); await m.refresh() } })) {
                            Text("Name").tag("name"); Text("Code only").tag("code")
                        }
                    }
                }
                Section("Reminders") {
                    Toggle("Arriving at or leaving the shop or a jobsite", isOn: $reminders.locationOn)
                    if reminders.locationOn {
                        Button("The shop is here (use where I am now)") { reminders.setShopHere() }
                        Text("Only asks: nothing is recorded unless you say yes. No location history is kept.").font(.footnote).foregroundStyle(.secondary)
                    }
                    Toggle("End of the day: check today’s time", isOn: $reminders.endOfDayOn)
                    if reminders.endOfDayOn { DatePicker("At", selection: $reminders.endOfDayAt, displayedComponents: .hourAndMinute) }
                    Toggle("A timer that’s been forgotten", isOn: $reminders.forgottenOn)
                }
                Section("Siri and Shortcuts") {
                    Text("Say “Start Shop Clock”, “Take a break in Cabinet Studio Mobile”, “Clock out with Cabinet Studio Mobile”, or “Start face frames in Cabinet Studio Mobile”. For “Start assembly” on its own, make a shortcut with that name in the Shortcuts app running Switch activity → Assembly. The Action Button, an NFC tag (Shortcuts → Automation → NFC) and Control Center can run any of them.").font(.footnote)
                    ShortcutsLink()
                }
                Section {
                    if ClockConfig.demo {
                        Toggle("Simulate offline clock", isOn: $demoOffline)
                            .onChange(of: demoOffline) { _, _ in Task { await m.refresh() } }
                    } else if ClockStore.shared.portal != nil {
                        Button("Open the shop kiosk") { kiosk = true }
                    }
                    Button("Unpair this device", role: .destructive) { ClockStore.shared.unpair(); Task { await m.refresh() } }
                }
            }
            .navigationTitle("Settings")
            .toolbar { ToolbarItem(placement: .topBarTrailing) { Button("Done") { dismiss() } } }
            .sheet(isPresented: $kiosk) {
                if let portal = ClockStore.shared.portal { SafariView(url: portal.appending(path: "clock")) }
            }
        }
    }
}

struct SafariView: UIViewControllerRepresentable {
    var url: URL
    func makeUIViewController(context: Context) -> SFSafariViewController { SFSafariViewController(url: url) }
    func updateUIViewController(_ vc: SFSafariViewController, context: Context) {}
}
