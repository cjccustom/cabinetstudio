import Foundation

@main
struct ClockOfflineReplay {
    private static let keys = ["demoPaired", "demoOffline", "demoRecord", "state", "queue", "offset", "lastError"]

    static func main() async throws {
        let store = ClockStore.shared
        let defaults = ClockConfig.defaults
        let snapshot = URL(fileURLWithPath: CommandLine.arguments[2])
        try check(ClockConfig.demo && store.portal == nil, "Fictional demo cannot use portal transport")
        defer { for key in keys { defaults.removeObject(forKey: key) } }

        if CommandLine.arguments[1] == "queue" {
            try await store.pair(code: DemoClock.code, label: "Offline fixture")
            guard let state = store.cached, let job = state.jobs.first,
                  let first = state.activities.first, let second = state.activities.dropFirst().first else {
                throw Failure("Missing paired fixture state")
            }
            let t = state.now - 60_000
            defaults.set(true, forKey: "demoOffline")
            _ = await store.perform("start", jobId: job.id, activity: first.id, at: t)
            _ = await store.perform("switchActivity", activity: second.id, at: t + 1000)
            _ = await store.perform("pause", at: t + 2000)
            _ = await store.perform("resume", at: t + 3000)
            _ = await store.perform("stop", at: t + 4000)
            try check(store.queue.map(\.op) == ["start", "switchActivity", "pause", "resume", "stop"],
                      "Offline start, switch, pause, resume and stop remain queued in order")
            try check(store.cached?.timer == nil, "Offline local state reflects the stop")
            let values = Dictionary(uniqueKeysWithValues: keys.compactMap { key in
                defaults.object(forKey: key).map { (key, $0) }
            })
            let data = try PropertyListSerialization.data(fromPropertyList: values, format: .binary, options: 0)
            try data.write(to: snapshot, options: .atomic)
            return
        }

        let data = try Data(contentsOf: snapshot)
        guard let values = try PropertyListSerialization.propertyList(from: data, options: [], format: nil) as? [String: Any] else {
            throw Failure("Missing saved offline snapshot")
        }
        for (key, value) in values { defaults.set(value, forKey: key) }
        let original = store.queue
        try check(store.paired && original.count == 5 && Set(original.map(\.opId)).count == 5,
                  "A fresh process decodes paired state and all original operation IDs from saved preferences")
        try check(zip(original, original.dropFirst()).allSatisfy { $1.at - $0.at == 1000 },
                  "Original event timestamps survive the saved preference handoff")
        defaults.set(false, forKey: "demoOffline")

        for status in [401, 403, 429] {
            await store.flush { _ in throw ClockError(message: "Fixture transport refusal", status: status) }
            try check(store.queue == original, "Batch HTTP \(status) leaves every unacknowledged operation intact")
        }

        // Act as if the sender lost its connection after the service committed the batch.
        await store.flush { ops in
            _ = try await store.sendPending(ops)
            throw URLError(.networkConnectionLost)
        }
        try check(store.queue == original, "A lost reply preserves all IDs for an identical retry")
        let requestApplied = try await store.call("state", as: ClockState.self)
        await store.flush { ops in
            let response = try await store.sendPending(ops)
            return ClockStore.SyncResult(results: Array(response.results.dropLast()), state: response.state)
        }
        try check(store.queue == Array(original.suffix(1)), "Incomplete acknowledgement removes only the explicitly answered IDs")
        await store.flush()
        let afterRetry = try await store.call("state", as: ClockState.self)
        try check(store.queue.isEmpty && afterRetry.rev == requestApplied.rev, "Retry drains the queue without applying any ID twice")
        guard let job = original[0].jobId, let activity = original[0].activity,
              let nextActivity = original[1].activity else {
            throw Failure("Missing fictional project or activities")
        }
        let start = original[0].at
        let end = original[4].at
        let stretches = afterRetry.today.filter { $0.start >= start && $0.end <= end }
        try check(stretches.count == 3 &&
                  stretches.map(\.start) == [start, start + 1000, start + 3000] &&
                  stretches.map(\.end) == [start + 1000, start + 2000, end] &&
                  stretches.map(\.phase) == [activity, nextActivity, nextActivity] &&
                  afterRetry.timer == nil,
                  "Replayed stretches preserve event order, timestamps and the paused gap")

        let backlog = (0..<205).map { i in
            PendingOp(opId: "fixture-batch-\(i)", op: i.isMultiple(of: 2) ? "start" : "stop",
                      jobId: job, activity: activity, at: end + Double(i + 1), source: "ios")
        }
        store.queue = Array(backlog.reversed())
        var batches: [[PendingOp]] = []
        await store.flush { ops in
            batches.append(ops)
            return try await store.sendPending(ops)
        }
        try check(batches.map(\.count) == [200, 5] && batches.flatMap { $0 } == backlog && store.queue.isEmpty,
                  "A 205-event backlog drains oldest first in portal-sized batches")
    }

    private static func check(_ passed: Bool, _ description: String) throws {
        guard passed else { throw Failure(description) }
        print("PASS \(description)")
    }

    private struct Failure: LocalizedError {
        let detail: String
        init(_ detail: String) { self.detail = detail }
        var errorDescription: String? { detail }
    }
}
