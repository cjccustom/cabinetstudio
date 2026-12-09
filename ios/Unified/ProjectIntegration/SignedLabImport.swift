import Foundation

enum SignedLabImport {
    static func accept(_ file: URL, claim: SyncFeedProof.Claims,
                       catalog: IntegratedProjectCatalog = .local, inbox: ReceivedScanReturns = .local) async throws {
        try SyncFeedProof.verifyFile(file, against: claim)
        let incoming = try ProjectPackage.inspect(file)
        let manifest = incoming.manifest
        guard manifest.project.id == claim.projectID, manifest.project.authority == claim.projectAuthority,
              incoming.fingerprint == claim.manifestDigest, manifest.packageID == claim.packageID,
              manifest.direction.rawValue == claim.direction else {
            throw ProjectPackage.ManifestError("The synchronized file does not match its receipt.")
        }
        if manifest.direction == .project {
            let entries = try await catalog.issuedEntries(for: manifest.project)
            if entries.contains(where: { $0.source.fingerprint == incoming.fingerprint }) { return }
            let preview = try await catalog.preview(file)
            do { try await catalog.approve(preview) }
            catch { await catalog.dismiss(preview); throw error }
        } else {
            // Visits without scans remain available in the verified local feed cache.
            guard manifest.scans.contains(where: { $0.format == .roomPlan }) else { return }
            if try await inbox.alreadyApplied(incoming) { return }
            let preview = try await inbox.preview(file, for: manifest.project)
            do { try await inbox.approve(preview, for: manifest.project) }
            catch { await inbox.dismiss(preview); throw error }
        }
    }
}
