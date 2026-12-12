import CryptoKit
import Foundation

@main
struct MeetingBasisCheck {
    static func main() async throws {
        let arguments = CommandLine.arguments
        let root = URL(fileURLWithPath: arguments[3], isDirectory: true)
        let catalog = IntegratedProjectCatalog(root: root.appending(path: "Issued"))
        let attachments = root.appending(path: "Attachments")
        let drafts = ConsultationDraftStore(folder: root.appending(path: "Drafts"))
        let scans = root.appending(path: "Scans")
        let files = IntegratedProjectFiles(root: attachments, catalog: catalog, drafts: drafts, scanStorage: scans)

        func approve(_ path: String) async throws -> IntegratedProject {
            let preview = try await catalog.preview(URL(fileURLWithPath: path))
            precondition(preview.status == .ready)
            try await catalog.approve(preview)
            let entries = try await catalog.catalog()
            return IntegratedProject(entry: entries[0])
        }

        let first = try await approve(arguments[1])
        guard case .bound(let active, _) = try await files.openMeeting(in: first) else {
            fatalError("New meeting has no issued basis")
        }
        let draft = VisitDraft(discussion: "Fictional notes from the first issue")
        try await drafts.recover(draft, replacing: VisitDraft(), for: first.workspace(for: active).id)
        let handoffs = root.appending(path: "Handoff Sessions", directoryHint: .isDirectory)
        try FileManager.default.createDirectory(at: handoffs, withIntermediateDirectories: false)
        do {
            _ = try await files.prepareScanHandoff(first, in: handoffs)
            fatalError("Prepared a share without a saved RoomPlan capture")
        } catch is ProjectPackage.ManifestError { }
        let failedHandoffs = try FileManager.default.contentsOfDirectory(atPath: handoffs.path)
        precondition(failedHandoffs.isEmpty)
        let rooms = first.entry.snapshot.rooms
        let annotations = first.entry.source.manifest.assets.filter { [.proposal, .drawings, .rendering].contains($0.role) }
        precondition(annotations.count == 3)
        let pdf = try Data(contentsOf: URL(fileURLWithPath: arguments[4]))
        let photo = try Data(contentsOf: URL(fileURLWithPath: arguments[5]))
        let png = try Data(contentsOf: URL(fileURLWithPath: arguments[6]))
        let library = await files.scanLibrary(first)
        for annotation in annotations {
            try await files.saveAnnotation(pdf, against: annotation, in: first, meeting: active)
        }
        for (index, room) in rooms.enumerated() {
            if index == 0 {
                try await files.savePhoto(photo, location: room.location, project: first, meeting: active)
            } else {
                try await files.savePhoto(png, mediaType: "image/png", location: room.location, project: first, meeting: active)
            }
            let transform: [Double] = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
            let geometry = RoomPlanGeometry(roomID: UUID(), story: 0, surfaces: [
                .init(id: UUID(), kind: .wall, parentID: nil, dimensions: [4, 2.5, 0],
                      transform: transform, polygonCorners: [], curve: nil),
            ])
            // Opaque originals test preservation. Physical RoomPlan validates capture and model rendering.
            _ = try await library.saveRoomPlan(Data("{\"fictionalRoom\":\(index)}".utf8),
                                               model: Data("fictional USDZ \(index)".utf8),
                                               geometry: geometry, into: first.nativeLocation(room.location))
        }
        let second = try await approve(arguments[2])
        let reopened = IntegratedProjectFiles(root: attachments, catalog: catalog, drafts: drafts, scanStorage: scans)
        guard case .bound(let same, let pinned) = try await reopened.openMeeting(in: second) else {
            fatalError("Could not reopen the pinned meeting")
        }
        precondition(same.id == active.id && pinned.entry.source.fingerprint == first.entry.source.fingerprint)
        precondition(pinned.entry.snapshot.rooms.count == 2 && second.entry.snapshot.rooms.count == 3)
        do {
            try await reopened.record(second, meeting: same, visitedAt: Date())
            fatalError("Allowed recording using the newer issued revision")
        } catch is ProjectPackage.ManifestError { }
        let transferFolder = root.appending(path: "Scan Transfer")
        let prepared = try await reopened.prepareScanHandoff(pinned, in: handoffs)
        let transferURL = prepared.file
        defer { prepared.discard() }
        let transfer = try ProjectPackage.inspect(transferURL)
        precondition(transfer.manifest.issuedFingerprint == first.entry.source.fingerprint)
        let cancelledShare = try await reopened.prepareScanHandoff(pinned, in: handoffs)
        let retryPackage = try ProjectPackage.inspect(cancelledShare.file)
        precondition(retryPackage.manifest.assets == transfer.manifest.assets &&
                     retryPackage.manifest.scans == transfer.manifest.scans)
        cancelledShare.discard()
        precondition(!FileManager.default.fileExists(atPath: cancelledShare.file.path))
        precondition(FileManager.default.fileExists(atPath: transferURL.path))
        let retained = try await library.history(in: first.nativeLocation(rooms[0].location))
        precondition(retained.revisions.count == 1 && retained.recoveryRequiredAt == nil)
        print("PASS one-action handoff packages the pinned issue, preserves saved captures, and cleans failed or cancelled shares")
        precondition(transfer.manifest.direction == .scanTransfer && transfer.manifest.visits.isEmpty &&
                     transfer.manifest.assets.allSatisfy { [.scanJSON, .scanUSDZ].contains($0.role) })
        guard case .bound(let afterExport, _) = try await reopened.openMeeting(in: second) else {
            fatalError("Scan export closed the meeting")
        }
        let unpublished = try await reopened.returns(in: second)
        precondition(afterExport.id == same.id && unpublished.isEmpty)

        try await reopened.record(pinned, meeting: same, visitedAt: Date())
        let returns = try await reopened.returns(in: second)
        precondition(returns.count == 1)
        let output = root.appending(path: "Exported")
        let exported = try await reopened.export(returns[0], to: output)
        let retry = try await reopened.export(returns[0], to: output)
        precondition(retry == exported)
        let returnFile = try ProjectPackage.inspect(exported)
        let saved = returnFile.manifest
        let assets = Dictionary(uniqueKeysWithValues: saved.assets.map { ($0.id, $0) })
        func checkBytes(_ asset: ProjectPackage.Asset, _ expected: Data) throws {
            let target = output.appending(path: asset.id)
            try returnFile.extract(asset: asset, to: target)
            let extracted = try Data(contentsOf: target)
            precondition(extracted == expected)
        }
        let marked = saved.assets.filter { $0.role == .annotatedPDF }
        precondition(Set(marked.compactMap(\.sourceRevisionID)) == Set(annotations.map(\.id)) && marked.count == 3)
        for markedCopy in marked { try checkBytes(markedCopy, pdf) }
        let photoRecords = saved.sitePhotos ?? []
        precondition(photoRecords.count == 2 && Set(photoRecords.map(\.location)) == Set(rooms.map(\.location)))
        for sitePhoto in photoRecords {
            precondition(sitePhoto.visitID == active.id)
            let asset = assets[sitePhoto.assetID]!
            let useJPEG = sitePhoto.location == rooms[0].location
            precondition(asset.mediaType == (useJPEG ? "image/jpeg" : "image/png"))
            try checkBytes(asset, useJPEG ? photo : png)
        }
        precondition(saved.scans.count == 2 && Set(saved.scans.map(\.location)) == Set(rooms.map(\.location)))
        for (index, room) in rooms.enumerated() {
            let scan = saved.scans.first { $0.location == room.location }!
            precondition(scan.standing == .estimated)
            try checkBytes(assets[scan.jsonAssetID]!, Data("{\"fictionalRoom\":\(index)}".utf8))
            try checkBytes(assets[scan.usdzAssetID!]!, Data("fictional USDZ \(index)".utf8))
        }
        precondition(saved.projectRevisionID == first.entry.source.manifest.projectRevisionID)
        precondition(saved.issuedFingerprint == first.entry.source.fingerprint)
        precondition(saved.visits.first?.discussion == draft.discussion)

        let inboxRoot = root.appending(path: "Received")
        let projector = first.entry.id
        let inbox = ReceivedScanReturns(root: inboxRoot, catalog: catalog)
        let emptyCatalog = IntegratedProjectCatalog(root: root.appending(path: "No Issued History"))
        let emptyInbox = ReceivedScanReturns(root: root.appending(path: "No Project Inbox"), catalog: emptyCatalog)
        do {
            _ = try await emptyInbox.preview(exported, for: projector)
            fatalError("Imported scans without the exact issued base")
        } catch is ProjectPackage.ManifestError { }
        do {
            _ = try await inbox.preview(URL(fileURLWithPath: arguments[1]), for: projector)
            fatalError("Imported an issued package in the scan intake")
        } catch is ProjectPackage.ManifestError { }
        let damaged = output.appending(path: "damaged")
        var corrupt = try Data(contentsOf: exported)
        corrupt[corrupt.count - 1] ^= 1
        try corrupt.write(to: damaged)
        do {
            _ = try await inbox.preview(damaged, for: projector)
            fatalError("Imported damaged scan payload")
        } catch is ProjectPackage.ManifestError { }
        let cancelled = try await inbox.preview(exported, for: projector)
        await inbox.dismiss(cancelled)
        let beforeApproval = try await inbox.rooms(for: projector)
        precondition(beforeApproval.isEmpty)
        let preview = try await inbox.preview(exported, for: projector)
        precondition(preview.rooms.count == 2)
        try await inbox.approve(preview, for: projector)
        let restoredInbox = ReceivedScanReturns(root: inboxRoot, catalog: catalog)
        let restoredRooms = try await restoredInbox.rooms(for: projector)
        precondition(restoredRooms.count == 2)
        for room in restoredRooms {
            let index = rooms.firstIndex(where: { $0.location == room.scan.location })!
            precondition(room.name == rooms[index].roomName && room.source.manifest.packageID == active.id)
            let model = room.assets.first { $0.role == .scanUSDZ }!
            let modelURL = try await reopened.historicalCopy(model, from: room.source)
            let modelBytes = try Data(contentsOf: modelURL)
            precondition(modelURL.pathExtension == "usdz" && modelBytes == Data("fictional USDZ \(index)".utf8))
            try Data("damaged cache".utf8).write(to: modelURL)
            let repaired = try await reopened.historicalCopy(model, from: room.source)
            let repairedBytes = try Data(contentsOf: repaired)
            precondition(repairedBytes == modelBytes)
        }
        do {
            _ = try await restoredInbox.preview(exported, for: projector)
            fatalError("Accepted duplicate scan return")
        } catch is ProjectPackage.ManifestError { }
        print("PASS approved-only RoomPlan intake, missing base and corrupt input rejection, offline restart, cache repair and replay protection")

        let synchronizedCatalog = IntegratedProjectCatalog(root: root.appending(path: "Synced Issues"))
        let synchronizedInbox = ReceivedScanReturns(root: root.appending(path: "Synced Scans"), catalog: synchronizedCatalog)
        func claim(_ url: URL, at sequence: Int) throws -> SyncFeedProof.Claims {
            let source = try ProjectPackage.inspect(url)
            let manifest = source.manifest
            let bytes = try Data(contentsOf: url)
            let digest = SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
            return .init(version: 1, audience: "fixture", serverKeyID: "fixture", status: "published", sequence: sequence,
                         organizationID: "fictional", projectAuthority: manifest.project.authority,
                         projectID: manifest.project.id, candidateID: "fixture-\(sequence)", actorID: "fixture-worker",
                         reviewerID: "fixture-owner", actorDeviceID: nil, reviewerDeviceID: nil,
                         issuedAt: "2026-12-09T12:00:00Z", direction: manifest.direction.rawValue,
                         issueFingerprint: manifest.issuedFingerprint ?? source.fingerprint, packageID: manifest.packageID,
                         manifestDigest: source.fingerprint, fileDigest: digest, byteLength: bytes.count)
        }
        let issuedURL = URL(fileURLWithPath: arguments[1])
        for (index, url) in [issuedURL, transferURL, exported].enumerated() {
            let receipt = try claim(url, at: index + 1)
            try await SignedLabImport.accept(url, claim: receipt, catalog: synchronizedCatalog, inbox: synchronizedInbox)
            try await SignedLabImport.accept(url, claim: receipt, catalog: synchronizedCatalog, inbox: synchronizedInbox)
        }
        let syncedPackages = try await synchronizedCatalog.issuedEntries(for: projector)
        let syncedRooms = try await synchronizedInbox.rooms(for: projector)
        precondition(syncedPackages.count == 1 && syncedRooms.count == 2)
        do {
            try await SignedLabImport.accept(damaged, claim: claim(exported, at: 3),
                                             catalog: synchronizedCatalog, inbox: synchronizedInbox)
            fatalError("Corrupted storage was accepted for an authentic digest")
        } catch SyncFeedProof.Failure.invalidPayload { }
        print("PASS Lab feed imports issued and scan packages idempotently and rejects corrupted bytes")

        // An independent iPad archive receives the iPhone transfer, then records one desktop return.
        let ipadInbox = ReceivedScanReturns(root: root.appending(path: "iPad Inbox"), catalog: catalog)
        let ipadPreview = try await ipadInbox.preview(transferURL, for: projector)
        try await ipadInbox.approve(ipadPreview, for: projector)
        let ipadFiles = IntegratedProjectFiles(root: root.appending(path: "iPad Attachments"), catalog: catalog,
                                              drafts: ConsultationDraftStore(folder: root.appending(path: "iPad Drafts")),
                                              scanStorage: root.appending(path: "iPad Local Scans"))
        guard case .bound(let ipadMeeting, let ipadBase) = try await ipadFiles.openMeeting(in: first) else {
            fatalError("The iPad could not open this issue")
        }
        let accepted = try await ipadInbox.acceptedScans(for: first.entry.source)
        precondition(accepted.count == 2)
        try await ipadFiles.record(ipadBase, meeting: ipadMeeting, visitedAt: Date(), receivedInbox: ipadInbox,
                                   receivedRevisionIDs: Set(accepted.map(\.id)))
        let ipadReturns = try await ipadFiles.returns(in: ipadBase)
        precondition(ipadReturns.count == 1 && ipadReturns[0].manifest.scans == transfer.manifest.scans)
        let desktop = root.appending(path: "iPad Desktop Handoff")
        let ipadExport = try await ipadFiles.export(ipadReturns[0], to: desktop)
        let scanned = try ProjectPackage.inspect(ipadExport)
        precondition(scanned.manifest.assets == transfer.manifest.assets)
        print("PASS iPad recorded one desktop return with the approved iPhone originals and stable scan IDs")

        // An issue update can be issued without a new LiDAR capture. The same immutable
        // revisions need their own reviewed association to the new exact issue.
        let updatedTransfer = try await reopened.exportScans(second, to: transferFolder)
        let incomingR2 = try ProjectPackage.inspect(updatedTransfer)
        precondition(incomingR2.manifest.scans == transfer.manifest.scans)
        let beforeR2 = try await ipadInbox.acceptedScans(for: second.entry.source)
        precondition(beforeR2.isEmpty)
        let approvalR2 = try await ipadInbox.preview(updatedTransfer, for: projector)
        try await ipadInbox.approve(approvalR2, for: projector)
        let forR1 = try await ipadInbox.acceptedScans(for: first.entry.source)
        let forR2 = try await ipadInbox.acceptedScans(for: second.entry.source)
        let displayHistory = try await ipadInbox.rooms(for: projector)
        precondition(forR1.count == 2 && forR2.count == 2 && displayHistory.count == 2)
        precondition(forR1.map(\.scan) == forR2.map(\.scan))
        let sameIssueReplay = try await reopened.exportScans(second, to: transferFolder)
        do {
            _ = try await ipadInbox.preview(sameIssueReplay, for: projector)
            fatalError("Accepted unchanged scan revisions twice for the same exact issue")
        } catch let error as ProjectPackage.ManifestError {
            precondition(error.reason.contains("already been imported"))
        }
        let updatedVisit = try await ipadFiles.newMeeting(in: second, after: ipadMeeting)
        let ipadDrafts = ConsultationDraftStore(folder: root.appending(path: "iPad Drafts"))
        try await ipadDrafts.recover(VisitDraft(discussion: "Fictional follow-up under R2"), replacing: VisitDraft(),
                                     for: second.workspace(for: updatedVisit).id)
        try await ipadFiles.record(second, meeting: updatedVisit, visitedAt: Date(), receivedInbox: ipadInbox,
                                   receivedRevisionIDs: Set(forR2.map(\.id)))
        let updatedReturns = try await ipadFiles.returns(in: second)
        let updatedReturn = updatedReturns.first { $0.manifest.packageID == updatedVisit.id }!
        precondition(updatedReturn.manifest.issuedFingerprint == second.entry.source.fingerprint)
        precondition(updatedReturn.manifest.scans.isEmpty)
        print("PASS cross-issue scan approval preserved immutable history and blocked same-issue replay")



        // Two independent inbox instances preview accepted bytes before either can publish.
        let raceRoot = root.appending(path: "Concurrent Inbox")
        let left = ReceivedScanReturns(root: raceRoot, catalog: catalog)
        let right = ReceivedScanReturns(root: raceRoot, catalog: catalog)
        let firstPreview = try await left.preview(transferURL, for: projector)
        var conflictingScans = transfer.manifest.scans
        let declaration = ProjectPackage.CaptureSpace(id: "fictional-shared-origin", method: .continuousARSession)
        for index in conflictingScans.indices { conflictingScans[index].captureSpace = declaration }
        precondition(ProjectPackage.sharedCoordinateGroups(in: conflictingScans).isEmpty)
        let space = ProjectPackage.CaptureSpace(id: declaration.id, method: .continuousARSession,
                                                verification: .continuousTrackingV1)
        precondition(ProjectPackage.sharedCoordinateGroups(in: conflictingScans).isEmpty)
        for index in conflictingScans.indices { conflictingScans[index].captureSpace = space }
        precondition(ProjectPackage.sharedCoordinateGroups(in: conflictingScans).map(\.count) == [2])
        precondition(ProjectPackage.sharedCoordinateGroups(in: [conflictingScans[0], conflictingScans[0]]).isEmpty)
        let earlier = conflictingScans[0]
        let successor = ProjectPackage.Scan(scanID: earlier.scanID, revisionID: "new-scan",
                                            previousRevisionID: earlier.revisionID, location: earlier.location,
                                            recordedAt: earlier.recordedAt, format: .roomPlan, standing: .estimated,
                                            jsonAssetID: "new-json", usdzAssetID: "new-usdz", captureSpace: space)
        let latestGroup = ProjectPackage.sharedCoordinateGroups(in: conflictingScans + [successor])
        precondition(latestGroup.count == 1 && latestGroup[0].contains(successor) && !latestGroup[0].contains(earlier))
        let conflicting = ProjectPackage(direction: .scanTransfer, packageID: "conflicting-transfer", createdAt: Date(),
                                         project: projector, projectRevisionID: transfer.manifest.projectRevisionID,
                                         previousProjectRevisionID: nil, snapshot: nil, assets: transfer.manifest.assets,
                                         visits: [], scans: conflictingScans, issuedFingerprint: transfer.manifest.issuedFingerprint)
        let variant = transferFolder.appending(path: "variant.csx")
        try conflicting.write(variant, inputs: transfer.manifest.assets.map { ($0, output.appending(path: $0.id)) })
        let secondPreview = try await right.preview(variant, for: projector)
        @Sendable func attempt(_ store: ReceivedScanReturns, _ preview: ReceivedScanReturns.Preview) async throws -> Bool {
            do {
                try await store.approve(preview, for: projector)
                return true
            } catch is ProjectPackage.ManifestError {
                await store.dismiss(preview)
                return false
            }
        }
        func race() async throws -> [Bool] {
            async let first = attempt(left, firstPreview)
            async let second = attempt(right, secondPreview)
            return try await [first, second]
        }
        let approvals = try await race()
        let approvedRooms = try await left.rooms(for: projector)
        precondition(approvals.filter { $0 }.count == 1 && approvedRooms.count == 2)
        let winningBytes = approvals[0] ? transferURL : variant
        do {
            _ = try await left.preview(winningBytes, for: projector)
            fatalError("Accepted a duplicate scan-only transfer")
        } catch is ProjectPackage.ManifestError { }
        print("PASS scan-only export left the draft open, shared-space eligibility, and concurrent conflicting approval with one winner")

        let own = RoomScanTrackingFence()
        own.observe(timestamp: 1, normal: true, observedAt: 1, ownsDelegate: true)
        own.observe(timestamp: 1.1, normal: true, observedAt: 1.1, ownsDelegate: true)
        precondition(own.verified)
        own.trackingLimited()
        precondition(own.invalidated && !own.verified)
        let replaced = RoomScanTrackingFence()
        replaced.observe(timestamp: 2, normal: true, observedAt: 2, ownsDelegate: false)
        replaced.observe(timestamp: 2.1, normal: true, observedAt: 2.1, ownsDelegate: true)
        precondition(replaced.invalidated && !replaced.verified)
        let interrupted = RoomScanTrackingFence()
        interrupted.interrupt()
        precondition(interrupted.invalidated)

        let feature = RoomPlanOutline.Feature(kind: .window, center: CGPoint(x: 3, y: 2),
                                              horizontalAxis: CGPoint(x: 0, y: 1), widthMeters: 2)
        precondition(feature?.line.start.y == 1 && feature?.line.end.y == 3 && feature?.widthMeters == 2)
        precondition(ProjectPackage.sharedReviewGroup(space: space, floorID: "main") !=
                     ProjectPackage.sharedReviewGroup(space: space, floorID: "upper"))
        let continuous = ProjectPackage.CaptureSpace(id: "synthetic-observed", method: .continuousARSession,
                                                     verification: .delegateObservedV2)
        precondition(ProjectPackage.sharedReviewGroup(space: continuous, floorID: "main") ==
                     ProjectPackage.sharedReviewGroup(space: continuous, floorID: "upper"))

        var continuity = RoomScanContinuity()
        continuity.observe(timestamp: 10, normal: true, observedAt: 10)
        precondition(!continuity.verified)
        continuity.observe(timestamp: 10.1, normal: true, observedAt: 10.1)
        precondition(continuity.verified)
        var stale = continuity
        stale.observe(timestamp: 10.1, normal: true, observedAt: 11)
        precondition(!stale.verified && stale.invalidated)
        var gap = continuity
        gap.observe(timestamp: 12, normal: true, observedAt: 12)
        precondition(!gap.verified && gap.invalidated)
        continuity.observe(timestamp: 10.2, normal: false, observedAt: 10.2)
        continuity.observe(timestamp: 10.3, normal: true, observedAt: 10.3)
        precondition(!continuity.verified && continuity.invalidated)

        let fitted = RoomPlanOutline.fit([
            .init(start: CGPoint(x: 0, y: 0), end: CGPoint(x: 2, y: 0)),
            .init(start: CGPoint(x: 4, y: 0), end: CGPoint(x: 5, y: 0)),
        ], in: CGSize(width: 124, height: 100))
        precondition(fitted.count == 2 && fitted[0].end.x - fitted[0].start.x == 40 &&
                     fitted[1].start.x - fitted[0].end.x == 40)
        print("PASS continuity fails closed on stale frames, gaps and tracking loss; combined outline preserves room spacing")


        // Simulate the old metadata schema, which had no revision fields.
        let activeFile = attachments.appending(path: "Active Meetings").appending(path: second.entry.key + ".json")
        func writeLegacy(_ id: String) throws -> Data {
            let bytes = try JSONSerialization.data(withJSONObject: ["id": id, "usesPreviousDraft": true])
            try bytes.write(to: activeFile, options: .atomic)
            return bytes
        }
        _ = try writeLegacy(active.id)
        guard case .bound(let migrated, let recordedBase) = try await reopened.openMeeting(in: second) else {
            fatalError("Recorded legacy meeting did not use the archived return's basis")
        }
        precondition(recordedBase.entry.source.fingerprint == first.entry.source.fingerprint)
        let next = try await reopened.newMeeting(in: second, after: migrated)
        precondition(next.id != active.id && next.basis == ConsultationMeeting.Basis(second.entry.source))

        let legacyID = UUID().uuidString.lowercased()
        let legacy = try writeLegacy(legacyID)
        guard case .needsIssuedRevision(let choices) = try await reopened.openMeeting(in: second) else {
            fatalError("An ambiguous legacy draft silently adopted an issued revision")
        }
        let bytes = try Data(contentsOf: activeFile)
        precondition(choices.count == 2 && bytes == legacy)
        guard case .bound(let chosen, _) = try await reopened.chooseIssuedRevision(.init(first.entry.source), in: second) else {
            fatalError("Could not explicitly pin the legacy meeting")
        }
        let recoveredDraft = try await drafts.recovery(for: first.workspace(for: chosen).id)
        precondition(chosen.id == legacyID && recoveredDraft == draft)
        let relocated = try await approve(arguments[7])
        let priorRoom = first.entry.snapshot.rooms[0]
        let old = relocated.entry.snapshot.rooms.first { $0.location == priorRoom.location }
        let moved = relocated.entry.snapshot.rooms.first {
            $0.location.roomID == priorRoom.location.roomID && $0.location != priorRoom.location
        }
        precondition(old?.retired == true && moved?.retired != true && moved != nil)
        precondition(relocated.workspace.rooms.count == second.workspace.rooms.count)
        let relocatedLibrary = await reopened.scanLibrary(relocated)
        let oldHistory = try await relocatedLibrary.history(in: relocated.nativeLocation(priorRoom.location))
        precondition(oldHistory.revisions.count == 1)
        guard case .bound(let pinnedMeeting, let preservedBasis) = try await reopened.openMeeting(in: relocated) else {
            fatalError("Relocation discarded the pinned meeting")
        }
        precondition(pinnedMeeting.id == legacyID && preservedBasis.entry.source.fingerprint == first.entry.source.fingerprint)
        print("PASS relocated project retained historical scan access, hid retired rooms from new drafts, and preserved the pinned meeting")
        print("PASS return export, idempotent copy, three annotated PDFs, two linked photos, and byte-exact originals for two rooms")
        print("PASS exact basis across relaunch, rejecting the newer basis on record, preserved return bytes and notes, and explicit legacy binding")
    }
}

// ProjectExchange's older fixture-catalog workflow uses a SwiftUI-local type.
// This host check exercises the imported-project workflow and never calls those methods.
enum ProjectScanLibraries {
    static func location(for room: WorkspaceProject.Room, in project: WorkspaceProject) -> RoomScanLocation {
        fatalError("Unexpected legacy fixture catalog access")
    }

    static func forProject(_ project: WorkspaceProject) -> RoomScanLibrary {
        fatalError("Unexpected legacy fixture scan access")
    }
}
