// Reminders that ask, never assume: arriving at the shop ("Start the clock?"), leaving it or a jobsite
// with the clock running ("Clock out?"), a timer that's been running too long, and the end of the day
// ("Check today's time"). Location is watched only as arrival and departure at a few places (the shop,
// and today's jobsites from the calendar), never continuously, and nothing is kept unless the owner
// confirms it: then the confirmed arrival or departure goes to the clock for the day's timeline.
import Foundation
import CoreLocation
import UserNotifications
import SwiftUI

@MainActor final class Reminders: NSObject, ObservableObject, UNUserNotificationCenterDelegate, CLLocationManagerDelegate {
    static let shared = Reminders()
    private let defaults = ClockConfig.defaults
    private let manager = CLLocationManager()
    private var monitor: CLMonitor?
    private var watching: Task<Void, Never>?
    private var monitored: [String: (kind: String, name: String, jobId: String?)] = [:]

    @Published var locationOn: Bool { didSet { defaults.set(locationOn, forKey: "rem.location"); if locationOn { askLocation() }; Task { await refreshPlaces() } } }
    @Published var endOfDayOn: Bool { didSet { defaults.set(endOfDayOn, forKey: "rem.eod"); scheduleEndOfDay() } }
    @Published var endOfDayAt: Date { didSet { defaults.set(endOfDayAt.timeIntervalSince1970, forKey: "rem.eodAt"); scheduleEndOfDay() } }
    @Published var forgottenOn: Bool { didSet { defaults.set(forgottenOn, forKey: "rem.forgotten"); clockChanged(ClockStore.shared.cached) } }

    override init() {
        locationOn = defaults.bool(forKey: "rem.location")
        endOfDayOn = defaults.object(forKey: "rem.eod") as? Bool ?? true
        let at = defaults.double(forKey: "rem.eodAt")
        endOfDayAt = at > 0 ? Date(timeIntervalSince1970: at) : Calendar.current.date(bySettingHour: 17, minute: 30, second: 0, of: Date()) ?? Date()
        forgottenOn = defaults.object(forKey: "rem.forgotten") as? Bool ?? true
        super.init()
    }

    func setUp() {
        let c = UNUserNotificationCenter.current()
        c.delegate = self
        let start = UNNotificationAction(identifier: "START", title: "Start the clock")
        let out = UNNotificationAction(identifier: "CLOCK_OUT", title: "Clock out", options: [.destructive])
        let still = UNNotificationAction(identifier: "STILL", title: "Still working")
        let no = UNNotificationAction(identifier: "NO", title: "Not working")
        let review = UNNotificationAction(identifier: "REVIEW", title: "Check today", options: [.foreground])
        c.setNotificationCategories([
            UNNotificationCategory(identifier: "ARRIVE", actions: [start, no], intentIdentifiers: []),
            UNNotificationCategory(identifier: "DEPART", actions: [out, still], intentIdentifiers: []),
            UNNotificationCategory(identifier: "FORGOTTEN", actions: [out, still], intentIdentifiers: []),
            UNNotificationCategory(identifier: "EOD", actions: [review], intentIdentifiers: []),
        ])
        c.requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in }
        manager.delegate = self
        scheduleEndOfDay()
        Task { await refreshPlaces() }
    }

    // MARK: Places

    private func askLocation() {
        switch manager.authorizationStatus {
        case .notDetermined: manager.requestWhenInUseAuthorization()
        case .authorizedWhenInUse: manager.requestAlwaysAuthorization()
        default: break
        }
    }
    nonisolated func locationManagerDidChangeAuthorization(_ m: CLLocationManager) {
        Task { @MainActor in if self.locationOn && m.authorizationStatus == .authorizedWhenInUse { m.requestAlwaysAuthorization() }; await self.refreshPlaces() }
    }
    /// One reading, to set the shop's place (then forgotten: only the shop's place is kept, on the clock).
    func setShopHere() { askLocation(); manager.requestLocation() }
    nonisolated func locationManager(_ m: CLLocationManager, didUpdateLocations locs: [CLLocation]) {
        guard let l = locs.last else { return }
        Task { @MainActor in
            var places = ClockStore.shared.cached?.settings.places ?? []
            places.removeAll { $0.kind == "shop" }
            places.append(Place(id: "shop", name: "Shop", lat: l.coordinate.latitude, lon: l.coordinate.longitude, radius: 100, kind: "shop", jobId: nil))
            let body = places.map { ["id": $0.id, "name": $0.name, "lat": $0.lat, "lon": $0.lon, "radius": $0.radius, "kind": $0.kind] as [String: Any] }
            try? await ClockStore.shared.saveSettings(["places": body])
            await self.refreshPlaces()
        }
    }
    nonisolated func locationManager(_ m: CLLocationManager, didFailWithError error: Error) {}

    /// Watch the shop and today's jobsites (from the calendar's install and site-visit addresses), up to 20 places.
    func refreshPlaces() async {
        watching?.cancel(); watching = nil
        if let mon = monitor { for id in await mon.identifiers { await mon.remove(id) } }
        monitored = [:]
        guard locationOn, manager.authorizationStatus == .authorizedAlways else { return }
        let mon = await CLMonitor("ShopClock")
        monitor = mon
        let s = ClockStore.shared.cached
        for p in (s?.settings.places ?? []).prefix(10) {
            await mon.add(CLMonitor.CircularGeographicCondition(center: CLLocationCoordinate2D(latitude: p.lat, longitude: p.lon), radius: max(50, p.radius)), identifier: p.id, assuming: .unsatisfied)
            monitored[p.id] = (p.kind, p.name, p.jobId)
        }
        let geocoder = CLGeocoder()
        for a in (s?.appointments ?? []).filter({ ["install", "site", "measure", "delivery"].contains($0.kind) }).prefix(8) {
            guard let loc = a.location, !loc.isEmpty, let mark = try? await geocoder.geocodeAddressString(loc).first, let c = mark.location?.coordinate else { continue }
            let id = "site-\(abs(loc.hashValue))"
            await mon.add(CLMonitor.CircularGeographicCondition(center: c, radius: 150), identifier: id, assuming: .unsatisfied)
            monitored[id] = ("jobsite", a.who ?? "the jobsite", nil)
        }
        watching = Task { [weak self] in
            do {
                for try await ev in await mon.events {
                    self?.event(ev.identifier, arrived: ev.state == .satisfied)
                }
            } catch {
                if !Task.isCancelled { NSLog("Shop Clock location monitoring stopped: %@", error.localizedDescription) }
            }
        }
    }

    private func event(_ id: String, arrived: Bool) {
        guard let p = monitored[id] else { return }
        let running = ClockStore.shared.cached?.timer?.running ?? false
        let n = UNMutableNotificationContent()
        n.userInfo = ["place": p.kind, "jobId": p.jobId ?? ""]
        if arrived && !running {
            n.title = "At \(p.name)"; n.body = "Start the clock?"; n.categoryIdentifier = "ARRIVE"
        } else if !arrived && running {
            n.title = "Leaving \(p.name)"; n.body = "The clock is still running. Clock out?"; n.categoryIdentifier = "DEPART"
        } else { return }
        UNUserNotificationCenter.current().add(UNNotificationRequest(identifier: "place-\(id)-\(arrived)", content: n, trigger: nil))
    }

    // MARK: The clock's reminders

    /// Each time the clock changes: a reminder for a timer left running past its limit or the end of the day.
    func clockChanged(_ s: ClockState?) {
        let c = UNUserNotificationCenter.current()
        c.removePendingNotificationRequests(withIdentifiers: ["forgotten"])
        guard forgottenOn, let s, let t = s.timer, t.running else { return }
        let limit = Date(timeIntervalSince1970: t.since / 1000 + s.settings.maxHours * 3600)
        let parts = s.settings.dayEnd.split(separator: ":").compactMap { Int($0) }
        let dayEnd = Calendar.current.date(bySettingHour: parts.first ?? 19, minute: parts.count > 1 ? parts[1] : 0, second: 0, of: Date()) ?? limit
        let when = [limit, dayEnd].filter { $0 > Date() }.min() ?? limit
        guard when > Date() else { return }
        let n = UNMutableNotificationContent()
        n.title = "Still on the clock?"; n.body = "\(s.activityLabel(t.activity)), \(s.jobName(t.jobId)) since \(clockTime(t.since))."
        n.categoryIdentifier = "FORGOTTEN"
        c.add(UNNotificationRequest(identifier: "forgotten", content: n, trigger: UNTimeIntervalNotificationTrigger(timeInterval: when.timeIntervalSinceNow, repeats: false)))
    }

    func scheduleEndOfDay() {
        let c = UNUserNotificationCenter.current()
        c.removePendingNotificationRequests(withIdentifiers: ["eod"])
        guard endOfDayOn else { return }
        let n = UNMutableNotificationContent()
        n.title = "Today’s time"; n.body = "Take a minute to check today’s time: detected time to confirm, gaps to fill."
        n.categoryIdentifier = "EOD"
        n.userInfo = ["open": "today"]
        let comps = Calendar.current.dateComponents([.hour, .minute], from: endOfDayAt)
        c.add(UNNotificationRequest(identifier: "eod", content: n, trigger: UNCalendarNotificationTrigger(dateMatching: comps, repeats: true)))
    }

    // MARK: Answers

    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, didReceive response: UNNotificationResponse) async {
        let info = response.notification.request.content.userInfo
        let place = info["place"] as? String ?? "shop"
        let jobId = (info["jobId"] as? String).flatMap { $0.isEmpty ? nil : $0 }
        switch response.actionIdentifier {
        case "START":
            await ClockStore.shared.presence("arrive", place: place, jobId: jobId)
            let s = await ClockStore.shared.perform("resumeLast", source: "ios")
            await LiveActivityManager.sync(s)
        case "CLOCK_OUT":
            if response.notification.request.content.categoryIdentifier == "DEPART" { await ClockStore.shared.presence("depart", place: place, jobId: jobId) }
            let s = await ClockStore.shared.perform("stop", source: "ios")
            await LiveActivityManager.sync(s)
        case "REVIEW", UNNotificationDefaultActionIdentifier:
            if info["open"] as? String == "today", let url = ClockConfig.url("today") { await MainActor.run { UIApplication.shared.open(url) } }
        default: break  // "Not working", "Still working": nothing is recorded
        }
    }
    nonisolated func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification) async -> UNNotificationPresentationOptions { [.banner, .sound] }
}
