import CryptoKit
import Foundation

@main
struct SyncLabProofCheck {
    private struct Vector: Decodable {
        let canonicalUTF8: String
        let publicSPKI: Data
        let publicX963: Data
        let signature: Data
    }

    static func main() throws {
        let url = URL(fileURLWithPath: CommandLine.arguments[1])
        let vector = try JSONDecoder().decode(Vector.self, from: Data(contentsOf: url))
        let original = Data(vector.canonicalUTF8.utf8)
        let document = try JSONSerialization.jsonObject(with: original)
        let canonical = try JSONSerialization.data(withJSONObject: document, options: [.sortedKeys, .withoutEscapingSlashes])
        let key = try P256.Signing.PublicKey(x963Representation: vector.publicX963)
        let proof = try P256.Signing.ECDSASignature(rawRepresentation: vector.signature)
        precondition(canonical == original)
        precondition(key.derRepresentation == vector.publicSPKI)
        precondition(key.isValidSignature(proof, for: canonical))
        var altered = canonical
        altered[altered.startIndex + 1] ^= 1
        precondition(!key.isValidSignature(proof, for: altered))
        print("PASS Node P-256 P1363 proof verified in Swift CryptoKit; altered envelope rejected")
    }
}
