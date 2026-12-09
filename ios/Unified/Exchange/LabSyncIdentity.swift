import CryptoKit
import Foundation
import Security

/// Imported from the trusted local laboratory operator. Private address, two
/// public pins and a single-use invitation are required before enrollment.
struct LabSyncInvitation: Decodable {
    let endpoint: URL
    let scope: SyncFeedProof.Scope
    let actorID: String
    let purpose: String
    let receiptSPKI: Data
    let authorityCertificate: Data
    let invitation: String

    struct Credential: Codable, Sendable {
        let endpoint: URL
        let scope: SyncFeedProof.Scope
        let purpose: String
        let receiptSPKI: Data
        let authorityCertificate: Data
        let deviceID: String
        let privateKey: Data
        let refresh: String

        func workspace(in root: URL, for project: SyncFeedProof.Scope) -> URL {
            guard project != scope else { return root }
            let identity = [project.organizationID, project.projectAuthority, project.projectID].joined(separator: "\u{0}")
            let digest = SHA256.hash(data: Data(identity.utf8)).map { String(format: "%02x", $0) }.joined()
            return root.appending(path: "Projects/" + digest)
        }

        func client(in root: URL, for project: SyncFeedProof.Scope? = nil) throws -> NetworkSyncLab {
            let project = project ?? scope
            guard project.organizationID == scope.organizationID else { throw Error.invalid }
            return try NetworkSyncLab(root: workspace(in: root, for: project), endpoint: endpoint, scope: project, serverKey: receiptSPKI,
                               deviceKey: P256.Signing.PrivateKey(rawRepresentation: privateKey),
                               refreshCredential: refresh, deviceID: deviceID,
                               session: LabSyncTLS.session(for: endpoint, ca: authorityCertificate))
        }
    }

    enum Error: LocalizedError {
        case invalid, keychain(OSStatus), replacement
        var errorDescription: String? {
            switch self {
            case .invalid: "The lab invitation, TLS authority or enrollment proof is invalid."
            case .keychain(let status): "Lab credential storage failed (\(status))."
            case .replacement: "This device purpose already has a saved enrollment. Its queued work was kept."
            }
        }
    }

    func enroll(for expectedPurpose: String, vault: LabSyncVault, recovering: Bool = false) async throws -> Credential {
        guard ["work", "review"].contains(expectedPurpose), purpose == expectedPurpose,
              LabSyncTLS.valid(endpoint), invitation.utf8.count == 43,
              !actorID.isEmpty, !scope.organizationID.isEmpty,
              (try? P256.Signing.PublicKey(derRepresentation: receiptSPKI)) != nil else { throw Error.invalid }
        let previous = try vault.load(purpose)
        if recovering {
            guard let previous, previous.endpoint == endpoint, previous.scope.organizationID == scope.organizationID,
                  previous.receiptSPKI == receiptSPKI, previous.authorityCertificate == authorityCertificate else {
                throw Error.invalid
            }
        } else if previous != nil { throw Error.replacement }
        let session = try LabSyncTLS.session(for: endpoint, ca: authorityCertificate)
        defer { session.finishTasksAndInvalidate() }
        let key = try previous.map { try P256.Signing.PrivateKey(rawRepresentation: $0.privateKey) } ?? P256.Signing.PrivateKey()
        let publicKey = key.publicKey.derRepresentation
        func send(_ route: String, _ fields: [String: String]) async throws -> [String: String] {
            var url = URLComponents(url: endpoint, resolvingAgainstBaseURL: false)!
            url.path = route
            var request = URLRequest(url: url.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 8)
            request.httpMethod = "POST"
            request.setValue("Bearer " + invitation, forHTTPHeaderField: "Authorization")
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            request.httpBody = try JSONEncoder().encode(fields)
            let (data, response) = try await session.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 8192 else { throw Error.invalid }
            return try JSONDecoder().decode([String: String].self, from: data)
        }
        let first = try await send("/v1/enroll/challenge", ["spki": Self.wire(publicKey)])
        guard let encoded = first["challenge"], encoded.utf8.count <= 5462,
              let bytes = Self.decodeWire(encoded) else { throw Error.invalid }
        struct Challenge: Decodable {
            let version: Int
            let operation: String
            let audience: String
            let organizationID: String
            let actorID: String
            let publicKeyDigest: String
            let deviceKeyID: String
        }
        let challenge = try JSONDecoder().decode(Challenge.self, from: bytes)
        let digest = SHA256.hash(data: publicKey).map { String(format: "%02x", $0) }.joined()
        guard challenge.version == 1, challenge.operation == "enroll",
              challenge.audience == "cabinet-studio.consultation.sync-lab",
              challenge.organizationID == scope.organizationID,
              challenge.actorID == actorID, challenge.publicKeyDigest == digest,
              previous.map({ $0.deviceID == challenge.deviceKeyID }) ?? true else { throw Error.invalid }
        let proof = try key.signature(for: bytes).rawRepresentation
        let result = try await send("/v1/enroll/complete", ["spki": Self.wire(publicKey), "envelope": encoded,
                                                            "signature": Self.wire(proof)])
        guard result["purpose"] == purpose, let device = result["device"], device == challenge.deviceKeyID,
              let refresh = result["refresh"], refresh.utf8.count == 43 else { throw Error.invalid }
        let credential = Credential(endpoint: endpoint, scope: previous?.scope ?? scope, purpose: purpose, receiptSPKI: receiptSPKI,
                                    authorityCertificate: authorityCertificate, deviceID: device,
                                    privateKey: key.rawRepresentation, refresh: refresh)
        if recovering { try vault.replace(credential) }
        else { try vault.save(credential) }
        return credential
    }

    private static func wire(_ data: Data) -> String {
        data.base64EncodedString().replacingOccurrences(of: "+", with: "-")
            .replacingOccurrences(of: "/", with: "_").replacingOccurrences(of: "=", with: "")
    }

    private static func decodeWire(_ value: String) -> Data? {
        let base = value.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
        guard let bytes = Data(base64Encoded: base + String(repeating: "=", count: (4 - base.count % 4) % 4)),
              wire(bytes) == value else { return nil }
        return bytes
    }
}

protocol LabSyncVault {
    func load(_ purpose: String) throws -> LabSyncInvitation.Credential?
    func save(_ credential: LabSyncInvitation.Credential) throws
    func replace(_ credential: LabSyncInvitation.Credential) throws
}

extension LabSyncVault {
    func replace(_ credential: LabSyncInvitation.Credential) throws { throw LabSyncInvitation.Error.replacement }
}

struct LabSyncKeychain: LabSyncVault, Sendable {
    let service: String

    private func query(_ purpose: String) -> [String: Any] {
        [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: service,
         kSecAttrAccount as String: purpose, kSecAttrSynchronizable as String: false]
    }

    func load(_ purpose: String) throws -> LabSyncInvitation.Credential? {
        var attributes = query(purpose)
        attributes[kSecReturnData as String] = true
        attributes[kSecMatchLimit as String] = kSecMatchLimitOne
        var data: CFTypeRef?
        let status = SecItemCopyMatching(attributes as CFDictionary, &data)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let bytes = data as? Data else { throw LabSyncInvitation.Error.keychain(status) }
        return try JSONDecoder().decode(LabSyncInvitation.Credential.self, from: bytes)
    }

    func replace(_ credential: LabSyncInvitation.Credential) throws {
        guard let previous = try load(credential.purpose), previous.deviceID == credential.deviceID,
              previous.privateKey == credential.privateKey else { throw LabSyncInvitation.Error.replacement }
        let status = SecItemUpdate(query(credential.purpose) as CFDictionary,
            [kSecValueData as String: try JSONEncoder().encode(credential)] as CFDictionary)
        guard status == errSecSuccess else { throw LabSyncInvitation.Error.keychain(status) }
    }

    func save(_ credential: LabSyncInvitation.Credential) throws {
        var attributes = query(credential.purpose)
        attributes[kSecValueData as String] = try JSONEncoder().encode(credential)
        #if os(iOS)
        attributes[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
        #endif
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status == errSecDuplicateItem { throw LabSyncInvitation.Error.replacement }
        guard status == errSecSuccess else { throw LabSyncInvitation.Error.keychain(status) }
    }
}

enum LabSyncTLS {
    static func valid(_ endpoint: URL) -> Bool {
        guard let host = endpoint.host, endpoint.scheme == "https", endpoint.port != nil, endpoint.user == nil,
              endpoint.password == nil, endpoint.query == nil, endpoint.fragment == nil,
              ["", "/"].contains(endpoint.path) else { return false }
        let parts = host.split(separator: ".", omittingEmptySubsequences: false)
        let octets = parts.compactMap { UInt8($0) }
        guard parts.count == 4, octets.count == 4, octets.map(String.init).joined(separator: ".") == host else { return false }
        return host == "127.0.0.1" || octets[0] == 10 || octets[0] == 192 && octets[1] == 168 ||
            octets[0] == 172 && (16...31).contains(octets[1])
    }

    static func session(for endpoint: URL, ca: Data) throws -> URLSession {
        guard valid(endpoint), let host = endpoint.host, let anchor = SecCertificateCreateWithData(nil, ca as CFData) else {
            throw LabSyncInvitation.Error.invalid
        }
        let config = URLSessionConfiguration.ephemeral
        config.httpShouldSetCookies = false
        config.urlCredentialStorage = nil
        return URLSession(configuration: config, delegate: Trust(host: host, anchor: anchor), delegateQueue: nil)
    }

    private final class Trust: NSObject, URLSessionDelegate, URLSessionTaskDelegate, @unchecked Sendable {
        let host: String
        let anchor: SecCertificate
        init(host: String, anchor: SecCertificate) { self.host = host; self.anchor = anchor }

        func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                        completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
            guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust else {
                completionHandler(.performDefaultHandling, nil)
                return
            }
            guard challenge.protectionSpace.host == host, let trust = challenge.protectionSpace.serverTrust,
                  SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, host as CFString)) == errSecSuccess,
                  SecTrustSetAnchorCertificates(trust, [anchor] as CFArray) == errSecSuccess,
                  SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess, SecTrustEvaluateWithError(trust, nil) else {
                completionHandler(.cancelAuthenticationChallenge, nil)
                return
            }
            completionHandler(.useCredential, URLCredential(trust: trust))
        }

        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }
}
