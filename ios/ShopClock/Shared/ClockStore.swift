// The app's (and its widgets' and intents') one way to the portal's Shop Clock: the device token in the
// Keychain (shared with the widget extension, readable after the first unlock so Lock Screen controls
// work), the last state the portal sent (in the App Group, for widgets and offline), and changes
// waiting to be sent. A change shows at once (applied here the way the portal will), waits in the queue
// with the time it was made, and goes to the portal in order; the portal's answer replaces the guess.
// The portal's clock is the record: if this app, a widget or the Live Activity is gone, nothing changes there.
import Foundation
import Security
#if os(iOS) && canImport(WidgetKit)
import WidgetKit
#endif

enum ClockConfig {
    static func info(_ key: String) -> String? { Bundle.main.object(forInfoDictionaryKey: key) as? String }
    static var defaults: UserDefaults { info("AppGroup").flatMap(UserDefaults.init(suiteName:)) ?? .standard }
    static var urlScheme: String { info("ClockURLScheme") ?? "shopclock" }
    static var refreshIdentifier: String { "\(Bundle.main.bundleIdentifier ?? "com.cjccustomcarpentry.shopclock").sync" }
    static func url(_ destination: String) -> URL? { URL(string: "\(urlScheme)://\(destination)") }
    static var demo: Bool { info("ClockMode") == "demo" }
    static var sandboxPush: Bool { info("ClockAPNsEnvironment") != "production" }

    static var portal: URL? {
        #if DEBUG
        return nil
        #else
        guard info("ClockMode") == "portal",
              let host = info("ClockServerHost"), !host.isEmpty,
              let url = URL(string: "https://\(host)"), url.host(percentEncoded: false) == host,
              url.path.isEmpty, url.port == nil, url.user == nil, url.password == nil,
              url.query == nil, url.fragment == nil else { return nil }
        return url
        #endif
    }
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
    static func save(_ token: String) throws {
        var q = query()
        q[kSecValueData as String] = Data(token.utf8)
        // Readable once the phone has been unlocked after a restart, so Lock Screen controls and the Live Activity's buttons work
        q[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlock
        let status = SecItemAdd(q as CFDictionary, nil)
        if status == errSecDuplicateItem {
            let result = SecItemUpdate(query() as CFDictionary, [kSecValueData as String: Data(token.utf8)] as CFDictionary)
            guard result == errSecSuccess else { throw ClockError(message: "Could not update the device credential in Keychain (\(result)).") }
        } else if status != errSecSuccess {
            throw ClockError(message: "Could not save the device credential in Keychain (\(status)).")
        }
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
}

final class ClockStore: @unchecked Sendable {
    static let shared = ClockStore()
    private let defaults: UserDefaults
    private let lock = NSLock()
    private var flushing = false

    init() { defaults = ClockConfig.defaults }

    var portal: URL? {
        guard let url = ClockConfig.portal else { return nil }
        // A stored override from an older build may reference a different environment.
        if let previous = defaults.string(forKey: "server"),
           previous.trimmingCharacters(in: CharacterSet(charactersIn: "/")) != url.absoluteString { return nil }
        return url
    }
    var paired: Bool { ClockConfig.demo ? defaults.bool(forKey: "demoPaired") : Keychain.load() != nil }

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
        if ClockConfig.demo {
            let payload = try body.map { try JSONSerialization.data(withJSONObject: $0) }
            let response = try await DemoClock.shared.response(method, body: payload)
            return try JSONDecoder().decode(T.self, from: response)
        }
        guard let portal else { throw ClockError(message: "The Clock portal is unavailable in this build.") }
        let url = portal.appending(path: "clock/api").appending(path: method)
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
        if ClockConfig.demo {
            guard code.trimmingCharacters(in: .whitespacesAndNewlines).uppercased() == DemoClock.code else {
                throw ClockError(message: "Use the fictional pairing code \(DemoClock.code).")
            }
            defaults.set(true, forKey: "demoPaired")
            _ = try await refresh()
            return
        }
        guard let portal else { throw ClockError(message: "The Clock portal is unavailable in this build.") }
        let url = portal.appending(path: "clock/api/pair")
        var req = URLRequest(url: url)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "content-type")
        req.httpBody = try JSONSerialization.data(withJSONObject: ["code": code, "kind": "ios", "label": label])
        let (data, res) = try await URLSession.shared.data(for: req)
        let env = try? JSONDecoder().decode(Envelope<Empty>.self, from: data)
        guard let token = env?.token else { throw ClockError(message: env?.error ?? "Pairing didn’t work.", status: (res as? HTTPURLResponse)?.statusCode ?? 0) }
        try Keychain.save(token)
        _ = try await refresh()
    }
    func unpair() {
        if ClockConfig.demo {
            defaults.removeObject(forKey: "demoPaired")
            defaults.removeObject(forKey: "demoOffline")
        } else {
            Keychain.delete()
        }
        cached = nil
        queue = []
        reloadWidgets()
    }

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
        for op in queue.sorted(by: { $0.at < $1.at }) { st = Self.apply(op, to: st) }
        cached = st
        lastError = nil
        reloadWidgets()
    }

    // MARK: Changes

    /// A clock change: shown at once, queued with the time it was made, sent in order.
    @discardableResult
    func perform(_ op: String, jobId: String? = nil, activity: String? = nil, at: Double? = nil, source: String = "ios") async -> ClockState? {
        let p = PendingOp(opId: "i-\(UUID().uuidString.prefix(18))", op: op, jobId: jobId, activity: activity, at: at ?? now, source: source)
        lock.withLock { queue = queue + [p] }
        if let s = cached { cached = Self.apply(p, to: s); reloadWidgets() }
        await flush()
        return cached
    }

    struct SyncResult: Decodable {
        struct Receipt: Decodable { let opId: String; let ok: Bool; let error: String? }
        let results: [Receipt]
        let state: ClockState
    }

    func sendPending(_ ops: [PendingOp]) async throws -> SyncResult {
        let body = ops.map { op -> [String: Any] in
            var payload: [String: Any] = ["opId": op.opId, "op": op.op, "at": op.at, "source": op.source]
            if let jobId = op.jobId { payload["jobId"] = jobId }
            if let activity = op.activity { payload["activity"] = activity }
            return payload
        }
        return try await call("sync", ["ops": body, "source": ops.first?.source ?? "ios"])
    }

    func flush() async {
        await flush(send: sendPending)
    }

    /// Keep operation IDs until the service acknowledges them individually.
    func flush(send: ([PendingOp]) async throws -> SyncResult) async {
        guard paired, ClockConfig.demo || portal != nil else { return }
        let acquired = lock.withLock {
            guard !flushing else { return false }
            flushing = true
            return true
        }
        guard acquired else { return }
        defer { lock.withLock { flushing = false } }

        if queue.isEmpty { _ = try? await refresh(); return }
        var rejection: String?
        while paired {
            // The portal accepts at most 200 events per request and applies them oldest first.
            let ops = lock.withLock { Array(queue.sorted { $0.at < $1.at }.prefix(200)) }
            guard !ops.isEmpty else { return }
            do {
                let reply = try await send(ops)
                let sent = Set(ops.map(\.opId))
                let receipts = reply.results.filter { sent.contains($0.opId) }
                let acknowledged = Set(receipts.map(\.opId))
                lock.withLock { queue.removeAll { acknowledged.contains($0.opId) } }
                took(reply.state)
                if let failed = receipts.first(where: { !$0.ok }) {
                    rejection = failed.error ?? "A clock change was refused. Review today’s time."
                }
                lastError = rejection
                if acknowledged != sent {
                    lastError = [rejection, "The clock did not acknowledge every change. \(queue.count) still waiting."]
                        .compactMap { $0 }.joined(separator: " ")
                    return
                }
            } catch let error as ClockError where error.status >= 400 && error.status < 500 {
                lastError = [rejection, "\(error.message) \(queue.count) clock change(s) still waiting."]
                    .compactMap { $0 }.joined(separator: " ")
                return
            } catch {
                lastError = "Offline: \(queue.count) change\(queue.count == 1 ? "" : "s") waiting"
                return
            }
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
        guard !ClockConfig.demo, paired else { return }
        d["sandbox"] = ClockConfig.sandboxPush
        struct R: Decodable {}
        let _: R? = try? await call("apns", d)
    }

    func reloadWidgets() {
        #if os(iOS) && canImport(WidgetKit)
        WidgetCenter.shared.reloadAllTimelines()
        if #available(iOS 18.0, *) { ControlCenter.shared.reloadAllControls() }
        #endif
    }
}
