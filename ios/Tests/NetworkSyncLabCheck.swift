import CryptoKit
import Foundation
import Security

struct NetworkTestFixture: Decodable {
    let origin: URL
    let scope: SyncFeedProof.Scope
    let refresh: String
    let signingSPKI: Data
    let disposablePrivateKey: Data
    let originCertificate: Data
    let source: URL
}

private struct Results: Encodable {
    let cursor: Int
    let submissions: [SyncFeedProof.Envelope]
}

private final class FixtureTrust: NSObject, URLSessionDelegate, @unchecked Sendable {
    let anchor: SecCertificate
    init(anchor: SecCertificate) { self.anchor = anchor }

    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping @Sendable (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust else {
            completionHandler(.performDefaultHandling, nil)
            return
        }
        guard challenge.protectionSpace.host == "127.0.0.1",
              let trust = challenge.protectionSpace.serverTrust,
              SecTrustSetPolicies(trust, SecPolicyCreateSSL(true, "127.0.0.1" as CFString)) == errSecSuccess,
              SecTrustSetAnchorCertificates(trust, [anchor] as CFArray) == errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust, true) == errSecSuccess else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        var failure: CFError?
        guard SecTrustEvaluateWithError(trust, &failure) else {
            let reason = failure.map { String(CFErrorGetCode($0)) } ?? "unknown"
            FileHandle.standardError.write(Data("TLS fixture trust evaluation failed \(reason)\n".utf8))
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }
        completionHandler(.useCredential, URLCredential(trust: trust))
    }
}

@main
struct NetworkSyncLabCheck {
    static func main() async throws {
        let root = URL(fileURLWithPath: CommandLine.arguments[1])
        let fixture = try JSONDecoder().decode(NetworkTestFixture.self, from: Data(contentsOf: root.appending(path: "fixture.json")))
        guard let cert = SecCertificateCreateWithData(nil, fixture.originCertificate as CFData) else {
            throw NetworkSyncLab.Failure.configuration
        }
        let network = URLSession(configuration: .ephemeral, delegate: FixtureTrust(anchor: cert), delegateQueue: nil)
        let key = try P256.Signing.PrivateKey(rawRepresentation: fixture.disposablePrivateKey)
        func open() throws -> NetworkSyncLab {
            try NetworkSyncLab(root: root.appending(path: "local"), endpoint: fixture.origin, scope: fixture.scope,
                               serverKey: fixture.signingSPKI, deviceKey: key, refreshCredential: fixture.refresh, session: network)
        }
        let disconnected = try open()
        try await disconnected.enqueue(fixture.source)
        let restored = try open()
        let pending = await restored.pendingCount
        precondition(pending == 1)
        let receipts = try await restored.flush()
        precondition(receipts.count == 1)
        try await restored.pull { claim, file in
            precondition(claim.direction == "project")
            try SyncFeedProof.verifyFile(file, against: claim)
        }
        let again = try open()
        let cursor = await again.cursor
        let remaining = await again.pendingCount
        precondition(cursor == 1 && remaining == 0)
        print(String(decoding: try JSONEncoder().encode(Results(cursor: cursor, submissions: receipts)), as: UTF8.self))
    }
}
