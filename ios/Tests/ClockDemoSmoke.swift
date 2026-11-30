import Foundation

@main
struct ClockDemoSmoke {
    static func main() async throws {
        let store = ClockStore.shared
        let defaults = ClockConfig.defaults
        if CommandLine.arguments.contains("--portal-disabled") {
            try expect(!ClockConfig.demo && store.portal == nil, "Release without a hostname disables the portal")
            do {
                _ = try await store.refresh()
                throw Failure("Unconfigured Release accepted a clock request")
            } catch is ClockError {
                print("PASS Unconfigured Release refuses a clock request before transport")
            }
            return
        }

        try expect(ClockConfig.demo && store.portal == nil, "Debug routes Clock to the network-free demo")
        defer {
            store.unpair()
            defaults.removeObject(forKey: "demoRecord")
            defaults.removeObject(forKey: "lastError")
            defaults.removeObject(forKey: "offset")
        }
        do {
            try await store.pair(code: "WRONG123", label: "Fixture")
            throw Failure("Invalid demo pairing code was accepted")
        } catch is ClockError {
            try expect(!store.paired, "Invalid pairing code leaves the demo unpaired")
        }

        try await store.pair(code: DemoClock.code, label: "Fixture")
        let initial = try await store.refresh()
        try expect(store.paired && initial.jobs.count == 2, "Pairing loads fictional projects")
        guard let job = initial.jobs.first, let activity = initial.activities.first else {
            throw Failure("The demo has no fictional project or activity")
        }
        let start = initial.now - 10_000
        _ = await store.perform("start", jobId: job.id, activity: activity.id, at: start)
        try expect(store.cached?.timer?.running == true, "Clock starts on the selected project and activity")

        defaults.set(true, forKey: "demoOffline")
        let end = start + 5_000
        _ = await store.perform("stop", at: end)
        try expect(store.cached?.timer == nil && store.queue.first?.at == end, "Offline stop applies locally and queues its original time")
        try expect(ClockStore().queue.count == 1, "A separate store reads the persisted queue")

        defaults.set(false, forKey: "demoOffline")
        await store.flush()
        await store.flush()
        let entries = try await store.entries(from: 0, to: initial.now + 60_000)
        let matching = entries.filter { $0.start == start && $0.end == end && $0.jobId == job.id }
        try expect(store.queue.isEmpty && matching.count == 1, "Reconnect acknowledges the queue and records the interval exactly once")
        guard let entry = matching.first else { throw Failure("Missing reconciled interval") }
        try await store.assign([entry.id], status: "confirmed")
        let reconciled = try await store.entries(from: 0, to: initial.now + 60_000)
        try expect(reconciled.first(where: { $0.id == entry.id })?.status == "confirmed", "Daily reconciliation persists")

        store.unpair()
        try expect(!store.paired && store.cached == nil && store.queue.isEmpty, "Unpair clears cached Clock state and queue")
    }

    private static func expect(_ condition: Bool, _ message: String) throws {
        guard condition else { throw Failure(message) }
        print("PASS \(message)")
    }

    private struct Failure: LocalizedError {
        let detail: String
        init(_ detail: String) { self.detail = detail }
        var errorDescription: String? { detail }
    }
}
