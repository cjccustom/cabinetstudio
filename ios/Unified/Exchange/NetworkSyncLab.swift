import CryptoKit
import Foundation

/// Scope-limited client. Installed apps opt in with a fictional laboratory invitation.
actor NetworkSyncLab {
    typealias Scope = SyncFeedProof.Scope
    typealias Envelope = SyncFeedProof.Envelope
    typealias Claims = SyncFeedProof.Claims

    enum Failure: Error { case configuration, invalidResponse, invalidPackage, busy, http(Int) }

    private static let chunkSize = 128 * 1024
    private static let packageLimit = 256 * 1024 * 1024

    private struct Binding: Codable, Equatable {
        let projectAuthority: String
        let projectID: String
        let direction: String
        let issueFingerprint: String
        let packageID: String
        let manifestDigest: String
        let fileDigest: String
        let byteLength: Int

        var values: [String: Any] {
            ["projectAuthority": projectAuthority, "projectID": projectID, "direction": direction,
             "issueFingerprint": issueFingerprint, "packageID": packageID, "manifestDigest": manifestDigest,
             "fileDigest": fileDigest, "byteLength": byteLength]
        }
    }

    private struct Job: Codable {
        let id: UUID
        let binding: Binding
        var upload: String?
    }

    private struct State: Codable {
        let scope: Scope
        var cursor = 0
        var jobs: [Job] = []
    }

    private struct Session: Decodable { let token: String; let expiresAt: Int64 }
    private struct Challenge: Decodable { let challenge: String }
    private struct Upload: Decodable { let upload: String }
    private struct Offset: Decodable { let offset: Int }
    private struct Recover: Decodable { let receipt: Envelope? }
    private struct Feed: Decodable { let entries: [Envelope] }
    private struct Decision: Decodable { let challenge: String?; let receipt: Envelope? }
    private struct ReviewRecovery: Decodable { let receipt: Envelope? }
    private struct Reviewed: Decodable { let submission: Envelope; let challenge: String }

    struct ReviewAsset: Decodable, Identifiable {
        let id: String
        let title: String
        let mediaType: String
        let byteCount: Int
        let sha256: String
    }
    struct CandidateReview {
        let claims: Claims
        let file: URL
        let assets: [ReviewAsset]
        let notes: [String]
        fileprivate let challenge: String
    }
    private var reviewChallenge: String?
    private struct ReviewContents: Decodable {
        struct Visit: Decodable { let discussion: String; let decisions: String }
        let assets: [ReviewAsset]
        let visits: [Visit]
    }

    private final class RejectRedirects: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private let root: URL
    private let endpoint: URL
    private let http: URLSession
    private let scope: Scope
    private let serverKey: Data
    private let key: P256.Signing.PrivateKey
    private let refresh: String
    private let deviceID: String?
    private var renewAfter = Date.distantPast
    private var auth: Session?
    private var state: State
    private var running = false
    private var stateFile: URL { root.appending(path: "sync-state.json") }

    init(root: URL, endpoint: URL, scope: Scope, serverKey: Data, deviceKey: P256.Signing.PrivateKey,
         refreshCredential: String, deviceID: String? = nil, session: URLSession = .shared) throws {
        guard LabSyncTLS.valid(endpoint), endpoint.host == "127.0.0.1" || session !== URLSession.shared else {
            throw Failure.configuration
        }
        self.root = root
        self.endpoint = endpoint
        self.scope = scope
        self.serverKey = serverKey
        key = deviceKey
        refresh = refreshCredential
        self.deviceID = deviceID
        http = session
        let fm = FileManager.default
        try fm.createDirectory(at: root, withIntermediateDirectories: true, attributes: [.posixPermissions: 0o700])
        let attributes = try fm.attributesOfItem(atPath: root.path)
        guard attributes[.type] as? FileAttributeType == .typeDirectory,
              let permissions = attributes[.posixPermissions] as? NSNumber,
              permissions.intValue & 0o077 == 0 else { throw Failure.configuration }
        let diskState = root.appending(path: "sync-state.json")
        if fm.fileExists(atPath: diskState.path) {
            state = try JSONDecoder().decode(State.self, from: Data(contentsOf: diskState))
            guard state.scope == scope, state.cursor >= 0 else { throw Failure.configuration }
        } else { state = State(scope: scope) }
        let queued = Set(state.jobs.map { $0.id })
        for name in try fm.contentsOfDirectory(atPath: root.path) where name.hasSuffix(".outbox.csx") {
            if let job = UUID(uuidString: String(name.dropLast(".outbox.csx".count))), !queued.contains(job) {
                try fm.removeItem(at: root.appending(path: name))
            }
        }
    }

    func renewCredentialIfNeeded() async throws {
        guard let deviceID, renewAfter <= Date() else { return }
        let data = try await call("POST", "/v1/credential/challenge")
        let challenge = try JSONDecoder().decode(Challenge.self, from: data)
        let _: CredentialExpiry = try await signed("/v1/credential/renew", challenge, action: "renew-credential",
                                                   expected: ["deviceKeyID": deviceID])
        renewAfter = Date().addingTimeInterval(6 * 3600)
    }

    private struct CredentialExpiry: Decodable { let expiresAt: Int64 }

    func projects() async throws -> [Scope] {
        struct Projects: Decodable { let projects: [Scope] }
        let reply = try JSONDecoder().decode(Projects.self, from: await call("GET", "/v1/projects"))
        guard reply.projects.allSatisfy({ $0.organizationID == scope.organizationID }), reply.projects.count <= 64 else {
            throw Failure.invalidResponse
        }
        return reply.projects
    }

    var cursor: Int { state.cursor }
    var pendingCount: Int { state.jobs.count }

    @discardableResult
    func enqueue(_ source: URL, direction: String? = nil) throws -> UUID {
        guard !running else { throw Failure.busy }
        let binding = try Self.describe(source)
        guard (direction == nil || binding.direction == direction),
              binding.projectID == scope.projectID, binding.projectAuthority == scope.projectAuthority else {
            throw Failure.invalidPackage
        }
        if let existing = state.jobs.first(where: { $0.binding.packageID == binding.packageID }) {
            guard existing.binding == binding else { throw Failure.invalidPackage }
            return existing.id
        }
        guard state.jobs.count < 16,
              state.jobs.reduce(binding.byteLength, { $0 + $1.binding.byteLength }) <= 512 * 1024 * 1024 else {
            throw Failure.invalidPackage
        }
        let job = Job(id: UUID(), binding: binding)
        let packet = staged(job.id)
        try FileManager.default.copyItem(at: source, to: packet)
        do {
            try SyncFeedProof.verifyFile(packet, byteLength: binding.byteLength, digest: binding.fileDigest)
            var next = state
            next.jobs.append(job)
            try save(next)
        } catch {
            try? FileManager.default.removeItem(at: packet)
            throw error
        }
        return job.id
    }

    func flush() async throws -> [Envelope] {
        guard !running else { throw Failure.busy }
        running = true
        defer { running = false }
        var receipts: [Envelope] = []
        while let job = state.jobs.first {
            let receipt = try await retry { try await self.upload(job.id) }
            var next = state
            next.jobs.removeFirst()
            try save(next)
            try? FileManager.default.removeItem(at: staged(job.id))
            receipts.append(receipt)
        }
        return receipts
    }

    /// Import runs only after signature, feed order and file verification. A callback
    /// must treat the same project and receipt as idempotent if the caller crashes after import.
    func pull(importing importer: @Sendable (Claims, URL) async throws -> Void) async throws {
        guard !running else { throw Failure.busy }
        running = true
        defer { running = false }
        try await retry {
            let listing = try await self.call("GET", "/v1/feed", query: self.scopeQuery.merging([
                "after": String(self.state.cursor), "limit": "32"
            ], uniquingKeysWith: { first, _ in first }))
            let entries = try JSONDecoder().decode(Feed.self, from: listing).entries
            let page = try SyncFeedProof.verifyPage(entries, keySPKI: self.serverKey, scope: self.scope, after: self.state.cursor)
            for claim in page {
                let file = try await self.download(claim)
                try await importer(claim, file)
                var next = self.state
                next.cursor = claim.sequence
                try self.save(next)
            }
        }
    }

    func inbox() async throws -> [Claims] {
        let data = try await call("GET", "/v1/inbox", query: scopeQuery.merging(["limit": "64"]) { a, _ in a })
        return try JSONDecoder().decode(Feed.self, from: data).entries.map { receipt in
            let claim = try SyncFeedProof.verifyReceipt(receipt, keySPKI: serverKey)
            guard claim.scope == scope, claim.status == "submitted" else { throw Failure.invalidResponse }
            return claim
        }
    }

    func review(_ candidate: String) async throws -> CandidateReview {
        guard !running else { throw Failure.busy }
        running = true
        defer { running = false }
        let opened: Reviewed = try await json("/v1/review", ["candidate": candidate])
        let claim = try SyncFeedProof.verifyReceipt(opened.submission, keySPKI: serverKey)
        guard claim.scope == scope, claim.candidateID == candidate, claim.status == "submitted" else {
            throw Failure.invalidResponse
        }
        let file = try await retry { try await self.download(claim, candidate: candidate) }
        let data = try Self.manifest(at: file).0
        let manifest = try JSONDecoder().decode(ReviewContents.self, from: data)
        reviewChallenge = opened.challenge
        return .init(claims: claim, file: file, assets: manifest.assets,
                     notes: manifest.visits.flatMap { [$0.discussion, $0.decisions] }.filter { !$0.isEmpty },
                     challenge: opened.challenge)
    }

    func approve(_ opened: CandidateReview) async throws -> Claims {
        guard !running, opened.challenge == reviewChallenge else { throw Failure.busy }
        running = true
        defer { running = false }
        try SyncFeedProof.verifyFile(opened.file, against: opened.claims)
        let binding = try Self.describe(opened.file)
        let value: Envelope
        let candidate = opened.claims.candidateID
        do {
            value = try await signed("/v1/approve", Challenge(challenge: opened.challenge), action: "approve",
                expected: binding.values.merging(["candidateID": candidate]) { a, _ in a })
        } catch {
            let recovered: ReviewRecovery? = try? await json("/v1/review", ["candidate": candidate])
            guard let receipt = recovered?.receipt else { throw error }
            value = receipt
        }
        let claim = try SyncFeedProof.verifyReceipt(value, keySPKI: serverKey)
        guard claim.scope == scope, claim.status == "published", claim.candidateID == candidate,
              claim.fileDigest == binding.fileDigest, claim.manifestDigest == binding.manifestDigest else {
            throw Failure.invalidResponse
        }
        reviewChallenge = nil
        return claim
    }

    func reject(_ opened: CandidateReview) async throws -> Claims {
        guard !running, opened.challenge == reviewChallenge else { throw Failure.busy }
        running = true
        defer { running = false }
        try SyncFeedProof.verifyFile(opened.file, against: opened.claims)
        let id = opened.claims.candidateID
        let decision: Decision = try await json("/v1/decision/challenge", ["candidate": id, "operation": "reject"])
        let result: Envelope
        if let receipt = decision.receipt { result = receipt }
        else if let challenge = decision.challenge {
            let binding = try Self.describe(opened.file)
            result = try await signed("/v1/decision/resolve", Challenge(challenge: challenge), action: "reject",
                expected: binding.values.merging(["candidateID": id]) { a, _ in a }, extras: ["operation": "reject"])
        } else { throw Failure.invalidResponse }
        let claim = try SyncFeedProof.verifyReceipt(result, keySPKI: serverKey)
        guard claim.scope == scope, claim.status == "rejected", claim.candidateID == id else {
            throw Failure.invalidResponse
        }
        reviewChallenge = nil
        return claim
    }

    func attachment(_ asset: ReviewAsset, in review: CandidateReview) throws -> URL {
        try SyncFeedProof.verifyFile(review.file, against: review.claims)
        guard let index = review.assets.firstIndex(where: { $0.id == asset.id }), asset.byteCount > 0,
              asset.byteCount <= Self.packageLimit else { throw Failure.invalidPackage }
        let (_, start) = try Self.manifest(at: review.file)
        let offset = start + review.assets.prefix(index).reduce(0) { $0 + $1.byteCount }
        let input = try FileHandle(forReadingFrom: review.file)
        defer { try? input.close() }
        try input.seek(toOffset: UInt64(offset))
        let types = ["application/pdf": "pdf", "application/json": "json", "model/vnd.usdz+zip": "usdz",
                     "image/jpeg": "jpg", "image/png": "png", "image/heic": "heic"]
        let output = root.appending(path: asset.sha256 + "." + (types[asset.mediaType] ?? "data"))
        let temporary = root.appending(path: UUID().uuidString + ".preview")
        let fm = FileManager.default
        defer { try? fm.removeItem(at: temporary) }
        guard fm.createFile(atPath: temporary.path, contents: nil) else { throw Failure.invalidPackage }
        let staged = try FileHandle(forWritingTo: temporary)
        defer { try? staged.close() }
        var remaining = asset.byteCount
        var hash = SHA256()
        while remaining > 0 {
            let bytes = try Self.read(input, min(remaining, Self.chunkSize))
            try staged.write(contentsOf: bytes)
            hash.update(data: bytes)
            remaining -= bytes.count
        }
        guard Self.hex(hash.finalize()) == asset.sha256 else { throw Failure.invalidPackage }
        try staged.close()
        if fm.fileExists(atPath: output.path) { try fm.removeItem(at: output) }
        try fm.moveItem(at: temporary, to: output)
        return output
    }

    private func upload(_ id: UUID) async throws -> Envelope {
        guard let index = state.jobs.firstIndex(where: { $0.id == id }) else { throw Failure.invalidPackage }
        let binding = state.jobs[index].binding
        let recovered: Recover = try await json("/v1/upload/recover", binding.values)
        if let receipt = recovered.receipt { return try verified(receipt, binding) }
        var uploadID = state.jobs[index].upload
        var offset = 0
        if let existing = uploadID {
            do {
                let data = try await call("GET", "/v1/upload/offset", query: ["upload": existing])
                offset = try JSONDecoder().decode(Offset.self, from: data).offset
            } catch Failure.http(403) { uploadID = nil }
        }
        if uploadID == nil {
            let challenge: Challenge = try await json("/v1/upload/challenge", binding.values)
            let response: Upload = try await signed("/v1/upload/begin", challenge, action: "begin", expected: binding.values)
            var next = state
            next.jobs[index].upload = response.upload
            try save(next)
            uploadID = response.upload
        }
        guard let uploadID, (0...binding.byteLength).contains(offset),
              offset == binding.byteLength || offset % Self.chunkSize == 0 else { throw Failure.invalidResponse }
        let stream = try FileHandle(forReadingFrom: staged(id))
        defer { try? stream.close() }
        try stream.seek(toOffset: UInt64(offset))
        while offset < binding.byteLength {
            let bytes = try Self.read(stream, min(Self.chunkSize, binding.byteLength - offset))
            let data = try await call("PUT", "/v1/upload/chunk", query: ["upload": uploadID, "offset": String(offset)],
                                      body: bytes, media: "application/octet-stream")
            let next = try JSONDecoder().decode(Offset.self, from: data).offset
            guard next == offset + bytes.count else { throw Failure.invalidResponse }
            offset = next
        }
        let challenge: Challenge = try await json("/v1/upload/finish-challenge", ["upload": uploadID])
        let receipt: Envelope = try await signed("/v1/upload/finish", challenge, action: "finalize",
                                                 expected: binding.values.merging(["uploadID": uploadID]) { a, _ in a })
        return try verified(receipt, binding)
    }

    private func verified(_ receipt: Envelope, _ binding: Binding) throws -> Envelope {
        let claim = try SyncFeedProof.verifyReceipt(receipt, keySPKI: serverKey)
        let received = Binding(projectAuthority: claim.projectAuthority, projectID: claim.projectID, direction: claim.direction,
                               issueFingerprint: claim.issueFingerprint, packageID: claim.packageID,
                               manifestDigest: claim.manifestDigest, fileDigest: claim.fileDigest, byteLength: claim.byteLength)
        guard claim.scope == scope, binding == received else { throw Failure.invalidResponse }
        return receipt
    }

    private func download(_ claim: Claims, candidate: String? = nil) async throws -> URL {
        let fm = FileManager.default
        let file = root.appending(path: claim.fileDigest + ".received.csx")
        if fm.fileExists(atPath: file.path) {
            do {
                try SyncFeedProof.verifyFile(file, against: claim)
                return file
            } catch { try fm.removeItem(at: file) }
        }
        let part = file.appendingPathExtension("part")
        if !fm.fileExists(atPath: part.path) { _ = fm.createFile(atPath: part.path, contents: nil) }
        let handle = try FileHandle(forWritingTo: part)
        defer { try? handle.close() }
        let length = try handle.seekToEnd()
        let bounded = min(Int(length), claim.byteLength)
        var offset = bounded == claim.byteLength && Int(length) == bounded ? bounded : bounded / Self.chunkSize * Self.chunkSize
        try handle.truncate(atOffset: UInt64(offset))
        try handle.seek(toOffset: UInt64(offset))
        while offset < claim.byteLength {
            let route = candidate == nil ? "/v1/feed/chunk" : "/v1/review/chunk"
            let query = candidate.map { ["candidate": $0, "offset": String(offset)] } ?? scopeQuery.merging([
                "sequence": String(claim.sequence), "offset": String(offset)
            ]) { a, _ in a }
            let bytes = try await call("GET", route, query: query)
            guard bytes.count == min(Self.chunkSize, claim.byteLength - offset) else { throw Failure.invalidResponse }
            try handle.write(contentsOf: bytes)
            try handle.synchronize()
            offset += bytes.count
        }
        do { try SyncFeedProof.verifyFile(part, against: claim) }
        catch { try? fm.removeItem(at: part); throw error }
        try fm.moveItem(at: part, to: file)
        return file
    }

    private var scopeQuery: [String: String] { ["projectAuthority": scope.projectAuthority, "projectID": scope.projectID] }
    private func staged(_ id: UUID) -> URL { root.appending(path: id.uuidString + ".outbox.csx") }

    private func save(_ next: State) throws {
        try JSONEncoder().encode(next).write(to: stateFile, options: .atomic)
        state = next
    }

    private func json<T: Decodable>(_ route: String, _ value: [String: Any]) async throws -> T {
        let data = try await call("POST", route, body: JSONSerialization.data(withJSONObject: value))
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func signed<T: Decodable>(_ route: String, _ message: Challenge, action: String,
                                       expected: [String: Any], extras: [String: Any] = [:]) async throws -> T {
        let base = message.challenge.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        guard base.utf8.count <= 5462,
              let bytes = Data(base64Encoded: base + String(repeating: "=", count: (4 - base.count % 4) % 4)),
              bytes.count <= 4096,
              let object = try JSONSerialization.jsonObject(with: bytes) as? [String: Any],
              object["operation"] as? String == action, object["organizationID"] as? String == scope.organizationID,
              object["audience"] as? String == "cabinet-studio.consultation.sync-lab",
              expected.allSatisfy({ name, value in
                  guard let actual = object[name] as? NSObject, let expected = value as? NSObject else { return false }
                  return actual.isEqual(expected)
              }) else { throw Failure.invalidResponse }
        let signature = try key.signature(for: bytes).rawRepresentation.base64EncodedString()
            .replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
            .replacingOccurrences(of: "=", with: "")
        return try await json(route, ["envelope": message.challenge, "signature": signature].merging(extras) { a, _ in a })
    }

    private func call(_ method: String, _ route: String, query: [String: String] = [:], body: Data? = nil,
                      media: String = "application/json") async throws -> Data {
        if auth == nil || auth!.expiresAt <= Int64(Date().timeIntervalSince1970 * 1000) {
            auth = try JSONDecoder().decode(Session.self, from: await request("POST", "/v1/session", token: refresh))
        }
        guard let auth else { throw Failure.invalidResponse }
        do { return try await request(method, route, token: auth.token, query: query, body: body, media: media) }
        catch Failure.http(401) {
            self.auth = nil
            throw Failure.http(401)
        }
    }

    private func request(_ method: String, _ route: String, token: String, query: [String: String] = [:],
                         body: Data? = nil, media: String = "application/json") async throws -> Data {
        var components = URLComponents(url: endpoint, resolvingAgainstBaseURL: false)!
        components.path = route
        components.queryItems = query.isEmpty ? nil : query.map { URLQueryItem(name: $0.key, value: $0.value) }
        guard let url = components.url else { throw Failure.configuration }
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
        request.httpMethod = method
        request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
        if let body {
            request.setValue(media, forHTTPHeaderField: "Content-Type")
            request.httpBody = body
        }
        let (bytes, response) = try await http.data(for: request, delegate: RejectRedirects())
        guard let response = response as? HTTPURLResponse else { throw Failure.invalidResponse }
        guard response.statusCode == 200 else { throw Failure.http(response.statusCode) }
        guard bytes.count <= 3 * 1024 * 1024 else { throw Failure.invalidResponse }
        return bytes
    }

    private func retry<T>(_ operation: () async throws -> T) async throws -> T {
        for attempt in 0..<4 {
            do { return try await operation() }
            catch {
                let transient: Bool
                if let failure = error as? Failure, case .http(let code) = failure {
                    transient = [401, 408, 429, 502, 503, 504].contains(code)
                } else if let url = error as? URLError {
                    transient = [.timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotConnectToHost].contains(url.code)
                } else { transient = false }
                guard transient, attempt < 3 else { throw error }
                try await Task.sleep(for: .milliseconds(80 << attempt))
            }
        }
        throw Failure.invalidResponse
    }

    static func packageDirection(_ file: URL) throws -> String {
        struct Header: Decodable { let direction: String }
        let (data, _) = try manifest(at: file)
        return try JSONDecoder().decode(Header.self, from: data).direction
    }

    private static func describe(_ file: URL) throws -> Binding {
        struct Header: Decodable {
            struct Project: Decodable { let authority: String; let id: String }
            let direction: String
            let packageID: String
            let project: Project
            let issuedFingerprint: String?
        }
        let stream = try FileHandle(forReadingFrom: file)
        defer { try? stream.close() }
        let length = try stream.seekToEnd()
        guard length > 14, length <= UInt64(packageLimit) else { throw Failure.invalidPackage }
        try stream.seek(toOffset: 0)
        let (manifest, _) = try Self.manifest(at: file)
        let fields = try JSONDecoder().decode(Header.self, from: manifest)
        let manifestDigest = hex(SHA256.hash(data: manifest))
        guard let issue = fields.direction == "project" ? manifestDigest : fields.issuedFingerprint else {
            throw Failure.invalidPackage
        }
        try stream.seek(toOffset: 0)
        var hash = SHA256()
        while let bytes = try stream.read(upToCount: chunkSize), !bytes.isEmpty { hash.update(data: bytes) }
        return .init(projectAuthority: fields.project.authority, projectID: fields.project.id, direction: fields.direction,
                     issueFingerprint: issue, packageID: fields.packageID, manifestDigest: manifestDigest,
                     fileDigest: hex(hash.finalize()), byteLength: Int(length))
    }

    private static func manifest(at file: URL) throws -> (Data, Int) {
        let stream = try FileHandle(forReadingFrom: file)
        defer { try? stream.close() }
        let text = String(decoding: try read(stream, 14), as: UTF8.self)
        guard text.hasPrefix("CSX2\n"), text.hasSuffix("\n"),
              let count = Int(text.dropFirst(5).dropLast(), radix: 16), (1...2 * 1024 * 1024).contains(count) else {
            throw Failure.invalidPackage
        }
        return (try read(stream, count), 14 + count)
    }

    private static func read(_ stream: FileHandle, _ count: Int) throws -> Data {
        var bytes = Data()
        while bytes.count < count {
            guard let part = try stream.read(upToCount: count - bytes.count), !part.isEmpty else { throw Failure.invalidPackage }
            bytes.append(part)
        }
        return bytes
    }

    private static func hex<T: Sequence>(_ bytes: T) -> String where T.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
}
