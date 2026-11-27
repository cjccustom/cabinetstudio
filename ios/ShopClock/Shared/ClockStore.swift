// The app's (and its widgets' and intents') one way to the portal's Shop Clock: the device token in the
// Keychain (shared with the widget extension, readable after the first unlock so Lock Screen controls
// work), the last state the portal sent (in the App Group, for widgets and offline), and changes
// waiting to be sent. A change shows at once (applied here the way the portal will), waits in the queue
// with the time it was made, and goes to the portal in order; the portal's answer replaces the guess.
// The portal's clock is the record: if this app, a widget or the Live Activity is gone, nothing changes there.
import Foundation
import Security
#if canImport(WidgetKit)
import WidgetKit
#endif

enum ClockConfig {
    static var appGroup: String { Bundle.main.object(forInfoDictionaryKey: "AppGroup") as? String ?? "group.com.cjccustomcarpentry.shopclock" }
    static let defaultServer = "https://cjc-portal.cody-ac4.workers.dev"
}

enum Keychain {
    static let service = "ShopClock"
    static let account = "device-token"
    static var accessGroup: String? { Bundle.main.object(forInfoDictionaryKey: "KeychainGroup") as? String }

    private static func query() -> [String: Any] {
        var q: [String: Any] = [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service, kSecAttrAccount as String: account]
        if let g = accessGroup, !g.hasPrefix("$(") { q[kSecAttrAccessGroup as String] = g }
        return q
    }
    static func save(_ token: String) {
        delete()
        var q = query()
        q[kSecValueData as String] = Data(token.utf8)
        // Readable once the phone has been unlocked after a restart, so Lock Screen controls and the Live Activity's buttons work
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        SecItemAdd(q as CFDictionary, nil)
    }
    static func load() -> String? {
        var q = query()
        q[kSecReturnData as String] = true
        q[kSecMatchLimit as String] = kSecMatchLimitOne
        var out: AnyObject?
        guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let d = out as? Data else { return nil }
        return String(data: d, encoding: .utf8)
    }
    static func delete() { SecItemDelete(query() as CFDictionary) }
}

struct ClockError: LocalizedError {
    var message: String
    var status: Int = 0
    var errorDescription: String? { message }
    /// The portal refused it (it won't work by trying again); otherwise it's the connection.
    var refused: Bool { status >= 400 && status < 500 }
}

final class ClockStore: @unchecked Sendable {
    static let shared = ClockStore()
    private let defaults: UserDefaults
    private let lock = NSLock()
    private var flushing = false

    init() { defaults = UserDefaults(suiteName: ClockConfig.appGroup) ?? .standard }

    var server: String {
        get { defaults.string(forKey: "server") ?? ClockConfig.defaultServer }
        set { defaults.set(newValue, forKey: "server") }
    }
    var paired: Bool { Keychain.load() != nil }

    /// The last state from the portal (or as changed here since), and the difference between the portal's clock and this phone's.
    var cached: ClockState? {
        get { (defaults.data(forKey: "state")).flatMap { try? JSONDecoder().decode(ClockState.self, from: $0) } }
        set { defaults.set(newValue.flatMap { try? JSONEncoder().encode($0) }, forKey: "state") }
    }
    var offset: Double { get { defaults.double(forKey: "offset") } set { defaults.set(newValue, forKey: "offset") } }
    var queue: [PendingOp] {
        get { (defaults.data(forKey: "queue")).flatMap { try? JSONDecoder().decode([PendingOp].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder().encode(newValue), forKey: "queue") }
    }
    var lastError: String? { get { defaults.string(forKey: "lastError") } set { defaults.set(newValue, forKey: "lastError") } }
    /// Milliseconds now, on the portal's clock.
    var now: Double { Date().timeIntervalSince1970 * 1000 + offset }

    // MARK: Talking to the portal

    private struct Envelope<T: Decodable>: Decodable { let ok: Bool; let result: T?; let error: String?; let token: String? }
    private struct Empty: Codable {}

    func call<T: Decodable>(_ method: String, _ body: [String: Any]? = nil, as: T.Type = T.self) async throws -> T {
        guard let url = URL(string: "\(server)/clock/api/\(method)") else { throw ClockError(message: "The portal’s address isn’t right.") }
        var req = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 15)
        req.httpMethod = body == nil ? "GET" : "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        if let t = Keychain.load() { req.setValue("Bearer \(t)", forHTTPHeaderField: "authorization") }
        if let body { req.httpBody = try JSONSerialization.data(withJSONObject: body) }
        let (data, res) = try await URLSession.shared.data(for: req)
        let status = (res as? HTTPURLResponse)?.statusCode ?? 0
        let env = try? JSONDecoder().decode(Envelope<T>.self, from: data)
        if status == 401 && method != "pair" { Keychain.delete() }
        guard let env, env.ok, let result = env.result else { throw ClockError(message: env?.error ?? "The portal didn’t answer properly (\(status)).", status: status) }
        return result
    }

    /// Pair this phone with a code from Cabinet Studio (Job & clock → Devices and detection → Pair a device).
    func pair(code: String, label: String) async throws {
        guard let url = URL(string: "\(server)/clock/api/pair") else { throw ClockError(message: "The portal’s address isn’t right.") }
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["code": code, "kind": "ios", "label": label])
        let (data, res) = try await URLSession.shared.data(for: req)
        let env = try? JSONDecoder().decode(Envelope<Empty>.self, from: data)
        guard let token = env?.token else { throw ClockError(message: env?.error ?? "Pairing didn’t work.", status: (res as? HTTPURLResponse)?.statusCode ?? 0) }
        Keychain.save(token)
        _ = try await refresh()
    }
    func unpair() { Keychain.delete(); cached = nil; queue = []; reloadWidgets() }

    @discardableResult
    func refresh() async throws -> ClockState {
        let s: ClockState = try await call("state")
        took(s)
        return s
    }
    private func took(_ s: ClockState) {
        offset = s.now - Date().timeIntervalSince1970 * 1000
        // Changes still waiting are applied over what the portal says, so the screen doesn't jump back
        var st = s
        for op in queue { st = Self.apply(op, to: st) }
        cached = st
        lastError = nil
        reloadWidgets()
    }

    // MARK: Changes

    /// A clock change: shown at once, queued with the time it was made, sent in order.
    @discardableResult
    func perform(_ op: String, jobId: String? = nil, activity: String? = nil, at: Double? = nil, source: String = "ios") async -> ClockState? {
        let p = PendingOp(opId: "i-\(UUID().uuidString.prefix(18))", op: op, jobId: jobId, activity: activity, at: at ?? now, source: source)
        lock.lock(); queue = queue + [p]; lock.unlock()
        if let s = cached { cached = Self.apply(p, to: s); reloadWidgets() }
        await flush()
        return cached
    }

    /// Send what's waiting. Refused changes are dropped (and said); a lost connection keeps them for later.
    func flush() async {
        lock.lock()
        if flushing { lock.unlock(); return }
        flushing = true
        let ops = queue
        lock.unlock()
        defer { lock.lock(); flushing = false; lock.unlock() }
        guard Keychain.load() != nil else { return }
        if ops.isEmpty { _ = try? await refresh(); return }
        struct SyncResult: Decodable { struct R: Decodable { let opId: String; let ok: Bool; let error: String? }; let results: [R]; let state: ClockState }
        do {
            let body = ops.map { o -> [String: Any] in
                var d: [String: Any] = ["opId": o.opId, "op": o.op, "at": o.at, "source": o.source]
                if let j = o.jobId { d["jobId"] = j }
                if let a = o.activity { d["activity"] = a }
                return d
            }
            let r: SyncResult = try await call("sync", ["ops": body, "source": ops.first?.source ?? "ios"])
            lock.lock(); queue = queue.filter { q in !r.results.contains { $0.opId == q.opId } }; lock.unlock()
            if let bad = r.results.first(where: { !$0.ok }) { lastError = bad.error }
            took(r.state)
        } catch let e as ClockError where e.refused {
            lock.lock(); queue = queue.filter { q in !ops.contains(q) }; lock.unlock()
            lastError = e.message
        } catch {
            lastError = "Offline: \(queue.count) change\(queue.count == 1 ? "" : "s") waiting"
        }
    }

    /// What a change does, the way the portal will do it (its answer replaces this).
    static func apply(_ op: PendingOp, to s: ClockState) -> ClockState {
        var s = s
        let t = s.timer
        let last = s.last ?? t.map { LastWork(jobId: $0.jobId, activity: $0.activity) }
        func run(_ job: String, _ act: String) {
            if let t, t.running, t.jobId == job, t.activity == act { return }
            if let t, t.running, op.at > t.since { s.today.append(ClockEntry(id: "local-\(op.opId)", jobId: t.jobId, phase: t.activity, start: t.since, end: op.at, status: "confirmed")) }
            s.timer = ClockTimer(state: "running", jobId: job, activity: act, since: op.at, day: t?.day ?? op.at, paused: nil)
            s.last = LastWork(jobId: job, activity: act)
        }
        switch op.op {
        case "stop":
            if let t, t.running { s.today.append(ClockEntry(id: "local-\(op.opId)", jobId: t.jobId, phase: t.activity, start: t.since, end: op.at, status: "confirmed")) }
            s.timer = nil
        case "pause", "break":
            if let t, t.running {
                s.today.append(ClockEntry(id: "local-\(op.opId)", jobId: t.jobId, phase: t.activity, start: t.since, end: op.at, status: "confirmed"))
                s.timer = ClockTimer(state: "paused", jobId: t.jobId, activity: t.activity, since: op.at, day: t.day, paused: op.op)
            }
        case "resume", "resumeLast":
            if let l = t.map({ LastWork(jobId: $0.jobId, activity: $0.activity) }) ?? last { run(l.jobId, l.activity) }
        case "switchActivity":
            if let a = op.activity {
                let isProject = s.activity(a)?.project ?? true
                let job = isProject ? (op.jobId ?? (t?.jobId ?? last?.jobId).flatMap { $0 == ShopJob.id ? nil : $0 }) : ShopJob.id
                if let job { run(job, a) }
            }
        case "switchJob":
            if let j = op.jobId, let a = op.activity ?? t?.activity ?? last?.activity { run(j, a) }
        case "start":
            if let j = op.jobId, let a = op.activity { run(j, a) }
        default: break
        }
        return s
    }

    // MARK: Other requests

    func entries(from: Double, to: Double) async throws -> [ClockEntry] {
        struct R: Decodable { let entries: [ClockEntry] }
        let r: R = try await call("entries", ["from": from, "to": to])
        return r.entries
    }
    func saveEntry(_ e: ClockEntry, mode: String = "refuse") async throws {
        var d: [String: Any] = ["id": e.id, "jobId": e.jobId, "phase": e.phase, "start": e.start, "end": e.end]
        if let n = e.note { d["note"] = n }
        if let st = e.status { d["status"] = st }
        struct R: Decodable { let ok: Bool }
        let _: R = try await call("saveEntry", ["opId": "i-\(UUID().uuidString.prefix(18))", "entry": d, "mode": mode])
        _ = try? await refresh()
    }
    func assign(_ ids: [String], jobId: String? = nil, activity: String? = nil, status: String? = nil) async throws {
        var patch: [String: Any] = [:]
        if let jobId { patch["jobId"] = jobId }
        if let activity { patch["phase"] = activity }
        if let status { patch["status"] = status }
        struct R: Decodable { let ok: Bool }
        let _: R = try await call("assign", ["opId": "i-\(UUID().uuidString.prefix(18))", "ids": ids, "patch": patch])
        _ = try? await refresh()
    }
    func machine(_ op: String, jobId: String? = nil, attended: Bool = false) async throws {
        var d: [String: Any] = ["opId": "i-\(UUID().uuidString.prefix(18))", "op": op, "attended": attended]
        if let jobId { d["jobId"] = jobId }
        struct R: Decodable { let ok: Bool }
        let _: R = try await call("machine", d)
        _ = try? await refresh()
    }
    /// An arrival or departure the owner confirmed (never one they didn't).
    func presence(_ kind: String, place: String, jobId: String? = nil) async {
        var d: [String: Any] = ["opId": "i-\(UUID().uuidString.prefix(18))", "kind": kind, "place": place, "at": now, "confirmed": true]
        if let jobId { d["jobId"] = jobId }
        struct R: Decodable { let ok: Bool }
        let _: R? = try? await call("presence", d)
    }
    func saveSettings(_ patch: [String: Any]) async throws {
        struct R: Decodable {}
        let _: R = try await call("settings", ["patch": patch])
        _ = try? await refresh()
    }
    /// A Live Activity push token (to update it, or, on iOS 17.2+, to start one) for the portal to use.
    func registerPush(kind: String, token: Data, activityId: String? = nil) async {
        var d: [String: Any] = ["kind": kind, "token": token.map { String(format: "%02x", $0) }.joined()]
        if let activityId { d["activityId"] = activityId }
        #if DEBUG
        d["sandbox"] = true
        #endif
        struct R: Decodable {}
        let _: R? = try? await call("apns", d)
    }

    func reloadWidgets() {
        #if canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        #endif
    }
}
