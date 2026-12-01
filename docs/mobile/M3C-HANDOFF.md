# M3-C offline consultation exchange

Baseline `dfa55a22736afa0c3dec40c6158b022e2fa00799`. Branch `mobile/m3c-consultation-exchange`.

In the simulator-only Cabinet Studio Lab, open a fictional project’s **Consultation → Exchange packages**. Record a saved draft to create a dated visit snapshot with issued documents and existing scan revisions. Open a history entry and choose **Export to Files** to place a JSON copy in **On My iPhone/iPad → Cabinet Studio Lab → Consultation Packages**. Copy an incoming JSON into that folder and use **Preview from app folder**, or use **Preview package from Files** with a working system picker. Inspect the project, records, dates, measurement methods and scan attachments before choosing **Approve import**. **Preview fictional example** provides the same approval flow with a bundled example.

Packages append to project-scoped meeting history. Issued PDFs can be opened read-only. The import path verifies original attachment lengths and SHA-256, and blocks incompatible projects, unknown room tuples, revision conflicts and stale previews. Known equal records do not create new revisions. Imported visits and scans remain in exchange history, and the working consultation draft and native scan archive have their own stores. The existing editor protects unsaved changes. The workflow keeps the whole accepted envelope for later re-export.

Claude review entry points are the [proposed v1 wire contract](CONSULTATION-EXCHANGE-V1.md) and its [fictional JSON example](fixtures/consultation-exchange-v1.json). The example uses a fictional desktop authority and opaque non-Lab identifiers. The contract is independent of the SwiftUI fixtures. A future desktop adapter must supply verified authority and project/location identity. Desktop implementation and production synchronization are deferred.

The exported folder is the Lab’s shared Documents directory. Its archives and drafts live in private Application Support. Exports use a name derived from the package bytes and leave an occupied filename intact. Recording a saved draft creates a new visit root and a new package. Existing visits remain available.

## Verification

- Focused offline file round trip passed, including bounded reads, published wire example, explicit approval, checksum verification, original scan bytes, estimated versus verified entries, exact project and location identity, conflicts, stale previews, duplication, and preserving saved notes and prior history.
- Simulator build for testing passed. On iPhone 18 Pro / iOS 27.0, `testOfflineExchangeRequiresApprovalAndRejectsDuplicate()` passed in 82.6 seconds with no issues. It canceled an uncommitted preview, separately approved the example, exported an actual local JSON file, relaunched, reopened that file from the app folder and verified the duplicate could not be approved. The initial system Files exporter presented a blank picker in this simulator. The final app folder path completed without it. Selection through the external Files import picker remains unverified.
- All data used here is fictional. This branch changes the Lab target and its documents only. Prior consultation and Shop Clock branches retain their accepted checkpoints.

Run the focused file and archive test from the repository root:

```sh
swiftc ios/Unified/ProjectWorkspace.swift \
  ios/Unified/Exchange/ConsultationExchange.swift \
  ios/Unified/Exchange/ConsultationExchangeArchive.swift \
  ios/Unified/Exchange/LocalConsultationPackages.swift \
  ios/Tests/ConsultationExchangeCheck.swift -o /tmp/cabinet-exchange-check
/tmp/cabinet-exchange-check docs/mobile/fixtures/consultation-exchange-v1.json
```
