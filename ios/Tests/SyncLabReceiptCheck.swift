import CryptoKit
import Foundation

@main
struct SyncLabReceiptCheck {
    struct Vector: Decodable {
        let scope: SyncFeedProof.Scope
        let publicKey: Data
        let receipts: [SyncFeedProof.Envelope]
    }

    static func main() throws {
        let root = URL(fileURLWithPath: CommandLine.arguments[2])
        let privateFile = root.appending(path: "swift-device.private")
        switch CommandLine.arguments[1] {
        case "generate":
            let disposable = P256.Signing.PrivateKey()
            try disposable.rawRepresentation.write(to: privateFile)
            try disposable.publicKey.derRepresentation.write(to: root.appending(path: "swift-device.spki"))
            return
        case "sign":
            let challenge = try Data(contentsOf: root.appending(path: "enrollment.json"))
            let disposable = try P256.Signing.PrivateKey(rawRepresentation: Data(contentsOf: privateFile))
            let signature = try disposable.signature(for: challenge)
            try signature.rawRepresentation.write(to: root.appending(path: "swift-device.proof"))
            return
        default: break
        }
        let vector = try JSONDecoder().decode(Vector.self, from: Data(contentsOf: root.appending(path: "vector.json")))
        let feed = try SyncFeedProof.verifyPage(vector.receipts, keySPKI: vector.publicKey, scope: vector.scope, after: 0)
        precondition(feed.map(\.direction) == ["project", "scanTransfer", "project", "scanTransfer", "visitReturn"])
        let continuation = try SyncFeedProof.verifyPage(Array(vector.receipts.dropFirst(2)),
                                                         keySPKI: vector.publicKey, scope: vector.scope, after: 2)
        precondition(continuation.first?.sequence == 3)
        let file = root.appending(path: "transfer.csx")
        try SyncFeedProof.verifyFile(file, against: feed[1])
        do {
            try SyncFeedProof.verifyFile(file, against: feed[3])
            fatalError("Accepted bytes for the wrong receipt")
        } catch SyncFeedProof.Failure.invalidPayload {}
        do {
            _ = try SyncFeedProof.verifyPage(Array(vector.receipts.reversed()), keySPKI: vector.publicKey,
                                              scope: vector.scope, after: 0)
            fatalError("Accepted a reordered feed")
        } catch SyncFeedProof.Failure.invalidFeed {}
        var tampered = vector.receipts
        let first = tampered[0]
        tampered[0] = .init(body: first.body.replacingOccurrences(of: "fictional-org", with: "different-org"),
                            signature: first.signature)
        do {
            _ = try SyncFeedProof.verifyPage(tampered, keySPKI: vector.publicKey, scope: vector.scope, after: 0)
            fatalError("Accepted altered receipt")
        } catch SyncFeedProof.Failure.invalidReceipt {}
        print("PASS Swift verified the ordered Node receipts and exact scan payload; wrong payload, order and forged scope rejected")
    }
}
