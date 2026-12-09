# M3-D.7 RoomPlan commissioning and authenticated exchange lab

- Accepted baseline `ac1c3f4511d7924ae01357953c34d4d5e8b6ada2`
- Branch `mobile/m3d7-sync-lab`
- Signed development artifact `Cabinet Studio Lab` Build 4, bundle ID `com.cjccustomcarpentry.cabinetstudio.lab`

## Device readiness and hardware evidence

Build 4 includes the accepted cross-issue scan approval correction. It was built and signed with the existing Apple Development identity and cached profile, and passed strict validation. Its app family is iPhone and iPad. The signed app is staged locally in this chat’s `work/m3d7-lab` folder. Build 4 has not been installed. The capture path is unchanged from the already installed Build 3, so continuous RoomPlan can be commissioned there without another update or risk to user data.

The fictional issue was already prepared and the iPhone Console filter was active. The one owner-assisted workflow is limited to two saved RoomPlan captures in the same session and, if safe, a short capture after backgrounding. The iPhone returns one scan-only CSX to the Mac. No annotations, photographs, offline tests, iPad visit, or separate owner test report are needed for this capture check. Use the exact fictional issue to verify the package and original attachment digests. Group `delegateObservedV2` by origin and compare with Console attachment, ownership-change and interruption events. A missing marker is an unverified origin and does not establish the cause by itself.

The current checkpoint has no returned hardware scan package or captured native ownership event. Actual delegate behavior and shared-origin interruption handling on hardware remain open. No installed app was replaced in this milestone.

## Isolated sync implementation

`mobile-exchange/sync-lab` implements an in-process exchange against fictional issued CSX fixtures and disposable P-256 keys. The caller stands in for the trusted identity provider. Enrolled public keys are bound to an actor and organization. Project roles are rechecked at upload and approval. The lab enforces canonical signed bytes, time-limited single-use challenges, exact issued fingerprints, upload offsets and payload hashes, then reuses the standalone CSX adapter for validation and immutable local approval. A competing stale review needs a refreshed approval. Exact authenticated retries recover the existing candidate and approval receipt. The public proof vector contains the public key and signature only.

This slice supports visit returns for a preloaded issue. It has no network listener, production identity provider, mobile client integration, server-signed feed or persistent multi-process ledger. Fixtures and approval data live in temporary private directories. Durable replay receipts, transactional restart recovery, production key management, rate limits and public deployment remain separate work. See the [sync design](AUTHENTICATED-CONSULTATION-SYNC.md).

## Targeted independent evidence

| Check | Result |
| --- | --- |
| Build 4 arm64 Debug | Xcode compiled and signed the iPhone/iPad bundle. Strict signature and profile validation passed. |
| Sync lab plus existing adapter and workspace tests | Nine Node tests passed, including enrollment proof, wrong actor/organization/project/key, mid-upload revocation, resume offsets, canonical and nonce enforcement, stale review, exact retry, and corrupt-package rejection. |
| Public proof vector | Node and Swift CryptoKit verified the same signature. Swift rejected a changed envelope. |
| Cross-issue scan approval | M3-D.6 regression evidence reused. The fix is in Build 4. |
| Physical RoomPlan | Pending the single capture package or native diagnostic evidence. |

No production deployment, merge, signing-resource changes, or installation of Build 4.
