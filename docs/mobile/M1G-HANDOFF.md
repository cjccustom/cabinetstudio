# M1g · Physical iPhone commissioning

November 30, 2026 Eastern

| Checkpoint | Git commit |
| --- | --- |
| Coordination assignment | `49a4ab64255e8bcafa95644b9525797c487a3ecb` |
| M1f baseline used for isolated service and Release preflight | `01d09976883c41aeeddf4aea7d65bf9aedeb2da3` |
| Shared durable ledger and device authorization | `ea8c6301ab1bc072d02ea1cfaffd2d1032df6902` |
| Shared notification isolation | `b34fc75cfc7b51716368736516b5e9f32fce844b` |

The service is ready for the signed fictional trial. Physical acceptance is open. This checkpoint changes commissioning documentation only.

## Observed results

| Check | Result |
| --- | --- |
| Isolated hosting | Wrangler authenticated and verified the dedicated Worker and KV names were unused. Created a dedicated KV namespace and a new SQLite-backed Durable Object namespace for the HTTPS Worker `cabinet-studio-mobile-m1g-fictional`. The new Worker had no custom routes and no APNs provider configuration. Its authenticated export was empty before loading the fictional catalog. The app's ignored Release override points to this isolated hostname. |
| Hosted auth, catalog, and clock | Anonymous state returned 401. A temporary device paired, read the single fictional project, and was revoked. A second temporary probe ran start, pause, resume, and stop. The hosted authoritative ledger had two 20-second fictional intervals with the pause gap intact. Replaying the four original IDs in reverse request order returned the original ordered receipts and left the two intervals unchanged. The probe was revoked, its state request returned 401, and the timer was stopped. |
| Signing and device access | Native Xcode and Device Hub listed the iPhone 15 Pro on iOS 18.7.8. Device Hub reported that mirroring requires iOS 27 or later. The Release build stopped at signing for the app and widget because Xcode could not access an Apple account or suitable development profiles. The native Apple Accounts pane showed **Sign In…**. An existing development signing identity is visible locally. |
| Physical launch, online timer and local Live Activity | Untested on the signed isolated Release. The earlier owner-observed demo evidence remains valid for that demo. |
| Offline relaunch, re-pairing and rejected-event reconciliation | Untested on the phone. Hosted replay is server evidence and the M1f isolated fixture supplies transaction interruption and rejected-event evidence. |
| In-place signed migration | Outstanding. No prior isolated signed Release was found in the local Xcode archive and build locations checked. No existing device installation was changed. |
| Remote APNs, second test device, physical iPad and TestFlight | Deferred. |

No regression suite was rerun. The hosted checks exercised the deployed fictional Worker over HTTPS. The two fictional probe intervals are retained as a known starting total for the phone trial. Production was outside the trial.

## Resume checkpoint

The refreshed assignment at `eb7d35474226b3aa4907fedd0937b8edca898f71` resumes the physical work from `894c7f9e7098c5bfbc59037f188bd11a4f3c2b40`.

- Native Xcode now shows the saved Apple developer team with the Admin role. A build-only Release attempt from the shell still stopped because the shell could not access the account or find matching app and widget development profiles. The shell's device query timed out. No signed Release artifact or installation was verified.
- The local Release hostname still matches the existing isolated Worker. Reused the hosted clock verification and kept its resources and test ledger as they were.
- The Git comparison found identical tracked iOS sources and configuration from M1d to this M1g baseline. If the prior distributed build is unavailable, a pair of development-signed builds with incremented build numbers on the isolated host can exercise app replacement and data continuity. It leaves migration from the prior distributed build outstanding.
- Build Release through native Xcode with the physical device selected. **Product → Build For → Profiling** uses the shared scheme's Release configuration and can establish signing before installation. Confirm the device has no production Release or pending real events before using **Run** or installing. The phone checks and signed migration remain open.

## Signed Release and physical launch checkpoint

The owner selected the development team for both Release targets and completed **Product → Build For → Profiling** in native Xcode. Verification reused that product, built from the same tracked iOS sources as `f27cd76dc23b5a15b62035a702b8aa6b10f4dec9`.

| Check | Observed result |
| --- | --- |
| App and widget signature | Strict `codesign` verification passed for the app and embedded widget. Each carried an unexpired development profile covering the commissioning iPhone. The expected Release bundle IDs, signing-team and application-identifier prefixes, shared App Group, and prefixed Keychain group matched. |
| Signed build configuration | Both products report version 1.0 (build 1), portal mode, the existing isolated HTTPS hostname, and the development APNs configuration. The app's signed APNs entitlement is development. The widget shares app data and has no APNs entitlement. |
| Isolated server | Read-only verification matched the active dedicated Worker version and found only the test connector secret. The service reported remote APNs disabled. Before phone activity the timer was stopped, no device was paired, and the ledger held the two previously documented fictional probe intervals. |
| Safe installation and launch | The owner confirmed that the iPhone had no production Shop Clock installation or pending real events. The shell device inventory and installation commands timed out. Native Xcode used **Run Without Building** with the Run scheme set to Release and reported **Running ShopClock** on the physical iPhone. No project regeneration, signing changes, or new build was required. |
| Physical pairing | The owner confirmed that the iPhone paired and displayed the fictional project. The isolated Worker independently reported one paired iOS device, remote APNs off, and a stopped timer with only the two prior fictional probe intervals. |
| Physical online timer | The isolated Worker recorded two iOS Assembly intervals on the fictional project totaling about 30 seconds, separated by a 15-second pause gap. The final authoritative timer was stopped. |
| Physical Lock Screen and pause display | The owner observed the local Shop Clock timer on the Lock Screen. The owner also observed a counter advancing on the main Shop Clock screen while paused. The paused view counts time since the pause began. The authoritative ledger independently confirmed the pause gap. |
| Physical offline start, clock-out, relaunch and reconnect | The owner used the paired Release with Airplane Mode on. The iPhone started the timer locally and showed Not clocked in after clock-out and force-quit/relaunch. Before reconnection the server timer was stopped with the two earlier iOS Assembly intervals. After reconnection the server recorded one new 19.7-second Assembly interval, retained the two earlier ones, and showed a stopped timer. The owner saw no queue count. Original operation IDs were not inspected. |
| Physical re-pairing with queued offline work | With the phone offline and the timer stopped locally, the isolated Worker ledger still contained the three prior iPhone intervals. Revoking the sole test credential reduced the paired count to zero. After reconnecting and re-pairing, the Worker showed one iOS credential, one new 5.3-second Assembly interval, three unchanged earlier intervals, and a stopped timer. A subsequent read found the same four iPhone intervals. |
| Physical rejected-event visibility | The owner started a temporary fictional activity offline. The isolated server retired that activity before reconnection. The phone returned to Not clocked in and displayed the CNC-time rejection. The authoritative timer stayed stopped and no labor interval was added for the refused start. |
| Physical Today’s Time entry editor | The owner’s screenshot showed the row selected and the list still open. The Release forced edit mode, which prevented ordinary row navigation on this device. MS-030 changes the default to opening entries and exposes Confirm and Assign through a separate Select mode. The owner-provided screenshot stays outside Git. |
| Updated signed build | Release build 2 compiled and passed strict signing verification for the app and widget. The build numbers now use the project’s version setting. The app and widget matched the previous build’s isolated host, bundle IDs, and entitlements. Device Hub started installing the local package over build 1. Verify version 2 on the phone using the new Select button. |
| Remaining physical functional gates | Original operation IDs and individual phone receipts were not inspected. Confirmation of the in-place update and correction of the earlier accepted fictional entry are pending. |

Executable SHA-256 for the signed Release app is `524d998abade818cf94380abbd9ae5f0419775292179f972f913e91397b5a159`. The widget executable SHA-256 is `50aee8d89cf757dc7dc1effe5d9d932c2721300b4843aca6093af6dd2174db70`. Signing assets and pairing credentials remain local.

## Phone-dependent pause

Coordination checkpoint `8aa70944f8788d69dd5f9d8faf8c521e58be3877`. The owner's phone was released after Xcode showed the Shop Clock run finished and Device Hub showed no installation in progress. App data, the isolated Worker and its ledger, and the locally signed builds are retained. No new device or server checks ran.

The last source checkpoint is `42a11ea6c1550c0df22dc36f742125e88a147cc1`. Pending physical gates are confirmation that build 2 is running with its existing pairing and data, opening an entry and saving the fictional activity correction (MS-030), and inspecting original operation IDs and receipts. The isolated build 1-to-2 installation attempt does not establish migration from a previously distributed Release. Resume these checks when the owner offers the phone.

## Owner action and phone rehearsal

1. Use the existing developer team in **Xcode → Settings → Apple Accounts** and complete any authentication prompt. Connect and unlock the iPhone, accept Trust if prompted, and leave Developer Mode enabled. Native Xcode can then obtain the approved Apple Development profiles for the app `com.cjccustomcarpentry.shopclock` and widget `com.cjccustomcarpentry.shopclock.widgets`. Confirm both profiles cover the test iPhone and the shared App Group and prefixed Keychain group. Keep the established Release identifiers. [Apple device and signing setup](https://developer.apple.com/documentation/Xcode/running-your-app-on-simulated-or-physical-devices)
2. Confirm the phone is safe for the isolated install. If it carries a production Release or pending real events, keep that installation and use a clean test installation for the rehearsal. If no previous isolated Release exists, first install a development-signed prior build against the same fictional host. Queue fictional events offline. Compare both app and widget signing prefixes, App Group, and Keychain group before installing the matching candidate over it. Record prior-to-candidate continuity separately from migration from a previously distributed build.
3. On the phone, pair with the fictional Worker and exercise project and activity selection, start, pause, resume, stop, and the local Live Activity. Force-quit and relaunch while offline with fictional events waiting. Revoke the isolated credential, reconnect, observe the refusal and then pair with a fresh code. Leave **Unpair this device** unused while events are waiting because it clears the queue. Compare the original event IDs and timestamps with the service receipts and the ledger. Check that deliberately refused fictional input appears in the UI and can be reconciled in Today's Time. Record direct phone observations separately from server results.

## Cutover and rollback

- Close the physical signed, offline and reconciliation gates before seeking explicit production activation approval. Require a change window, an authoritative ledger and timer checkpoint, a known pending count on each affected installation, and a plan to drain or preserve queued IDs before credentials are rotated. Keep remote APNs disabled for initial activation.
- If any gate fails, pause the cutover, preserve the authoritative ledger and device queues, and leave installed apps and their data in place. Rehearse recovery on the isolated service. Prefer an approved rollback that keeps the M1e authorization and atomic receipts. Restore neither legacy credential acceptance nor an old data snapshot without a separately reviewed recovery plan that reconciles intervening records.
- Integrate the two shared backend commits through the desktop coordination workflow after review. M1f verified ordered application on the desktop snapshot it reviewed. This checkpoint made no desktop changes.
