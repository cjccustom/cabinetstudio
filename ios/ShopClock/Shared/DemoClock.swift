import Foundation

/// An offline fixture for commissioning the client. It uses fictional records and no network.
actor DemoClock {
    static let shared = DemoClock()
    static let code = "DEMO2026"

    private struct Record: Codable {
        var state: ClockState
        var applied = Set<String>()
    }
    private struct Ack: Encodable { let opId: String; let ok = true }
    private struct SyncReply: Encodable { let results: [Ack]; let state: ClockState }
    private struct EntriesReply: Encodable { let entries: [ClockEntry] }
    private struct OK: Encodable { let ok = true }

    private let defaults = ClockConfig.defaults

    func response(_ method: String, body: Data?) throws -> Data {
        guard defaults.bool(forKey: "demoPaired") else { throw ClockError(message: "Pair the demo clock first.", status: 401) }
        guard !defaults.bool(forKey: "demoOffline") else { throw URLError(.notConnectedToInternet) }

        let body = try body.map { try JSONSerialization.jsonObject(with: $0) as? [String: Any] ?? [:] }
        let now = Date().timeIntervalSince1970 * 1000
        var record = defaults.data(forKey: "demoRecord").flatMap { try? JSONDecoder().decode(Record.self, from: $0) }
            ?? Record(state: Self.fictionalState(now))
        record.state.now = now
        let encoder = JSONEncoder()
        let reply: Data

        switch method {
        case "state":
            reply = try encoder.encode(record.state)
        case "sync":
            let payload = try JSONSerialization.data(withJSONObject: body?["ops"] ?? [])
            let ops = try JSONDecoder().decode([PendingOp].self, from: payload).prefix(200)
                .sorted { $0.at < $1.at }
            for op in ops where record.applied.insert(op.opId).inserted {
                record.state = ClockStore.apply(op, to: record.state)
                record.state.rev += 1
            }
            reply = try encoder.encode(SyncReply(results: ops.map { Ack(opId: $0.opId) }, state: record.state))
        case "entries":
            let start = body?["from"] as? Double ?? 0
            let end = body?["to"] as? Double ?? now
            reply = try encoder.encode(EntriesReply(entries: record.state.today.filter { $0.start < end && $0.end > start }))
        case "saveEntry":
            let payload = try JSONSerialization.data(withJSONObject: body?["entry"] ?? [:])
            let entry = try JSONDecoder().decode(ClockEntry.self, from: payload)
            guard entry.end > entry.start else { throw ClockError(message: "End must be after start.", status: 400) }
            guard body?["mode"] as? String == "allow" || !record.state.today.contains(where: {
                $0.id != entry.id && $0.start < entry.end && entry.start < $0.end
            }) else { throw ClockError(message: "This overlaps another demo entry.", status: 409) }
            record.state.today.removeAll { $0.id == entry.id }
            record.state.today.append(entry)
            reply = try encoder.encode(OK())
        case "assign":
            let ids = Set(body?["ids"] as? [String] ?? [])
            let patch = body?["patch"] as? [String: String] ?? [:]
            for i in record.state.today.indices where ids.contains(record.state.today[i].id) {
                record.state.today[i].jobId = patch["jobId"] ?? record.state.today[i].jobId
                record.state.today[i].phase = patch["phase"] ?? record.state.today[i].phase
                record.state.today[i].status = patch["status"] ?? record.state.today[i].status
            }
            reply = try encoder.encode(OK())
        case "settings":
            let patch = body?["patch"] as? [String: Any] ?? [:]
            record.state.settings.lockScreen = patch["lockScreen"] as? String ?? record.state.settings.lockScreen
            record.state.favorites = patch["favorites"] as? [String] ?? record.state.favorites
            if let places = patch["places"] {
                let payload = try JSONSerialization.data(withJSONObject: places)
                record.state.settings.places = try JSONDecoder().decode([Place].self, from: payload)
            }
            reply = try encoder.encode(OK())
        case "machine":
            record.state.machine = body?["op"] as? String == "start"
                ? MachineState(jobId: body?["jobId"] as? String, since: now, attended: body?["attended"] as? Bool ?? false)
                : nil
            reply = try encoder.encode(OK())
        case "presence":
            reply = try encoder.encode(OK())
        default:
            throw ClockError(message: "This request is unavailable in the demo.", status: 400)
        }
        defaults.set(try encoder.encode(record), forKey: "demoRecord")
        return reply
    }

    private static func fictionalState(_ now: Double) -> ClockState {
        let jobs = [
            ClockJob(id: "demo-kitchen", name: "Sample Kitchen", code: "DEMO-01", status: "active"),
            ClockJob(id: "demo-mudroom", name: "Sample Mudroom", code: "DEMO-02", status: "active")
        ]
        let activities = [
            ClockActivity(id: "assembly", label: "Assembly", kind: "production", project: true),
            ClockActivity(id: "finishing", label: "Finishing", kind: "production", project: true),
            ClockActivity(id: "cleanup", label: "Shop cleanup", kind: "overhead", project: false)
        ]
        let entry = ClockEntry(id: "demo-entry", jobId: jobs[0].id, phase: activities[0].id,
                               start: now - 1_800_000, end: now - 900_000, status: "estimated")
        return ClockState(rev: 1, now: now, last: LastWork(jobId: jobs[0].id, activity: activities[0].id),
                          jobs: jobs, activities: activities, favorites: activities.map(\.id),
                          settings: PublicSettings(maxHours: 8, dayEnd: "17:00", tz: TimeZone.current.identifier,
                                                   lockScreen: "name", places: []),
                          today: [entry], alerts: [])
    }
}
