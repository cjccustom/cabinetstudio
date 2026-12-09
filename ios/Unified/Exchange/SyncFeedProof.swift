import CryptoKit
import Foundation

/// Verifies the local sync lab protocol without registering any service or credentials.
enum SyncFeedProof {
    struct Scope: Codable, Hashable, Sendable {
        let organizationID: String
        let projectAuthority: String
        let projectID: String
    }

    struct Envelope: Codable {
        let body: String
        let signature: String
    }

    struct Claims: Decodable, Sendable {
        let version: Int
        let audience: String
        let serverKeyID: String
        let status: String
        let sequence: Int
        let organizationID: String
        let projectAuthority: String
        let projectID: String
        let candidateID: String
        let actorID: String
        let reviewerID: String?
        let actorDeviceID: String?
        let reviewerDeviceID: String?
        let issuedAt: String
        let direction: String
        let issueFingerprint: String
        let packageID: String
        let manifestDigest: String
        let fileDigest: String
        let byteLength: Int

        var scope: Scope {
            .init(organizationID: organizationID, projectAuthority: projectAuthority, projectID: projectID)
        }
    }

    enum Failure: Error { case invalidReceipt, invalidFeed, invalidPayload }

    private static let fields: Set<String> = [
        "version", "audience", "serverKeyID", "status", "sequence", "organizationID", "projectAuthority",
        "projectID", "candidateID", "actorID", "reviewerID", "issuedAt", "direction", "issueFingerprint",
        "packageID", "manifestDigest", "fileDigest", "byteLength",
    ]
    private static let purposeFields = fields.union(["actorDeviceID", "reviewerDeviceID"])
    private static let maximumBytes = 256 * 1024 * 1024

    static func verifyPage(_ entries: [Envelope], keySPKI: Data, scope: Scope, after cursor: Int) throws -> [Claims] {
        guard cursor >= 0, entries.count <= 64 else { throw Failure.invalidFeed }
        let key = try P256.Signing.PublicKey(derRepresentation: keySPKI)
        guard key.derRepresentation == keySPKI else { throw Failure.invalidReceipt }
        let keyID = hex(SHA256.hash(data: keySPKI))
        return try entries.enumerated().map { index, entry in
            let claims = try verify(entry, key: key, keyID: keyID)
            let (next, overflow) = cursor.addingReportingOverflow(index + 1)
            guard !overflow, claims.status == "published", claims.sequence == next, claims.scope == scope else { throw Failure.invalidFeed }
            return claims
        }
    }

    static func verifyReceipt(_ entry: Envelope, keySPKI: Data) throws -> Claims {
        let key = try P256.Signing.PublicKey(derRepresentation: keySPKI)
        guard key.derRepresentation == keySPKI else { throw Failure.invalidReceipt }
        return try verify(entry, key: key, keyID: hex(SHA256.hash(data: keySPKI)))
    }

    static func verifyFile(_ file: URL, against claims: Claims) throws {
        try verifyFile(file, byteLength: claims.byteLength, digest: claims.fileDigest)
    }

    static func verifyFile(_ file: URL, byteLength: Int, digest: String) throws {
        guard (1...maximumBytes).contains(byteLength) else { throw Failure.invalidPayload }
        let handle = try FileHandle(forReadingFrom: file)
        defer { try? handle.close() }
        var hash = SHA256()
        var count = 0
        while let bytes = try handle.read(upToCount: 128 * 1024), !bytes.isEmpty {
            count += bytes.count
            guard count <= byteLength else { throw Failure.invalidPayload }
            hash.update(data: bytes)
        }
        guard count == byteLength, hex(hash.finalize()) == digest else { throw Failure.invalidPayload }
    }

    private static func verify(_ entry: Envelope, key: P256.Signing.PublicKey, keyID: String) throws -> Claims {
        let data = Data(entry.body.utf8)
        guard data.count <= 4096, entry.signature.utf8.count == 86,
              let proof = Data(base64Encoded: entry.signature.replacingOccurrences(of: "-", with: "+")
                .replacingOccurrences(of: "_", with: "/") + "=="),
              proof.base64EncodedString().replacingOccurrences(of: "+", with: "-").replacingOccurrences(of: "/", with: "_")
                .replacingOccurrences(of: "=", with: "") == entry.signature,
              let json = try JSONSerialization.jsonObject(with: data) as? [String: Any], [fields, purposeFields].contains(Set(json.keys)),
              try canonical(json) == data,
              key.isValidSignature(try P256.Signing.ECDSASignature(rawRepresentation: proof), for: data) else {
            throw Failure.invalidReceipt
        }
        let claims = try JSONDecoder().decode(Claims.self, from: data)
        let ids = [claims.organizationID, claims.projectAuthority, claims.projectID, claims.candidateID,
                   claims.actorID, claims.packageID] + [claims.reviewerID, claims.actorDeviceID, claims.reviewerDeviceID].compactMap { $0 }
        let published = claims.status == "published"
        let reviewed = published || claims.status == "rejected"
        let v2 = claims.version == 2
        let unreviewed = claims.status == "submitted" || v2 && ["cancelled", "expired"].contains(claims.status)
        let separated = reviewed && claims.reviewerID != nil && (v2
            ? claims.reviewerDeviceID != nil && claims.actorDeviceID != claims.reviewerDeviceID
            : claims.actorID != claims.reviewerID)
        let digests = [claims.issueFingerprint, claims.manifestDigest, claims.fileDigest]
        guard Set(json.keys) == (v2 ? purposeFields : fields), (v2 || claims.version == 1), claims.audience == "cabinet-studio.consultation.sync-lab",
              claims.serverKeyID == keyID, (published ? claims.sequence > 0 : claims.sequence == 0),
              (separated || unreviewed && claims.reviewerID == nil && claims.reviewerDeviceID == nil),
              (!v2 || claims.actorDeviceID != nil), (v2 || published || claims.status == "submitted"),
              ids.allSatisfy({ $0.range(of: #"^[A-Za-z0-9._:-]{1,128}$"#, options: .regularExpression) != nil }),
              digests.allSatisfy({ $0.range(of: #"^[a-f0-9]{64}$"#, options: .regularExpression) != nil }),
              ["project", "scanTransfer", "visitReturn"].contains(claims.direction),
              (1...maximumBytes).contains(claims.byteLength) else { throw Failure.invalidReceipt }
        return claims
    }

    private static func canonical(_ json: [String: Any]) throws -> Data {
        // Foundation's sortedKeys is locale-aware. The wire keys are ASCII and use
        // code-unit order, including the capital F in issueFingerprint.
        let fragments = try json.keys.sorted().map { key in
            guard let value = json[key] else { throw Failure.invalidReceipt }
            let scalar = try JSONSerialization.data(withJSONObject: value, options: [.fragmentsAllowed, .withoutEscapingSlashes])
            return "\"\(key)\":" + String(decoding: scalar, as: UTF8.self)
        }
        return Data(("{" + fragments.joined(separator: ",") + "}").utf8)
    }

    private static func hex<T: Sequence>(_ bytes: T) -> String where T.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
}
