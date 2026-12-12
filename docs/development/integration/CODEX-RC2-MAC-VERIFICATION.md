# Independent Mac verification for desktop RC2

December 12, 2026 · `release/desktop-rc2` at `ef612d10dcce4ca37cef81319038d831fabe1147`. Tested on an Apple M1 MacBook Air (MacBookAir10,1), macOS 27.0 (26A428), Safari 27.0 (22625.1.29.11.27). The exact fetched release tip matched the requested commit. This review used a separate worktree and fictional local fixtures.

## Desktop verification

`npm run build:preview` passed, including TypeScript and single-file bundling. Preview HTML SHA-256: `d0d52855d9f36f6202362faf119803c9b177f7e0bbc6aea8e2d85a513b6e0847`. Dependencies were copied from the existing W9 installation after confirming byte-identical lockfiles. The native Safari checks used loopback fixtures and the built app.

| Check | Observed result |
| --- | --- |
| Coordinated saves | Two native Safari windows submitted different edits 20 ms apart. Both read the same saved winner. The other window showed “not saved here” and its edit was present in recovery storage. Four additional same-origin document races kept one winner and one recoverable refused edit each. |
| Persistence and interruption | A second document observed the committed edit, and a new document displayed it. An edit survived immediate frame close and reopen. An IndexedDB transaction planted ahead of the localStorage mirror recovered on startup and kept the earlier design as a recovery snapshot. The fictional draft also reopened when the exact app was loaded after a full Safari quit and relaunch. |
| Missing coordination APIs | With IndexedDB and Web Locks disabled in the test document, Safari showed “Saving paused”, the shared project stayed unchanged, and the draft reopened. |
| Private Browsing | A fictional edit saved through the coordinated path and reopened in the same private window. Persistence after the private window closes was outside this check. |
| Workspace | All 15 routes selected successfully at each of 1280×800, 1440×900 and 1512×982 CSS pixels, for 45 route visits. No document horizontal overflow or clipped or occluded header control centers were detected. This measurement sampled the shell and page width. It did not repeat the full control inventory or visual-performance suite. An initial harness attempt incorrectly expected a tab for the single-stage Home route. It passed after the harness followed the application's rail and stage behavior. |
| Other local checks | `npm run check:exchange` passed 188/188. `npm run check:clock` passed 92/92. |

Playwright WebKit exited with SIGABRT before opening a page. Chromium's launch was denied at the macOS Mach port registration. Native Safari supplied the browser evidence above. The unmodified Playwright persistence/layout suites and their full assertion counts were not independently rerun on this Mac.

## Artifact-frame gate

A local cross-site sandboxed iframe (`127.0.0.1` parent, `localhost` child, scripts and same-origin access allowed) could write localStorage and IndexedDB and acquire a Web Lock. The two markers survived a page reload. On the first load after a full Safari quit and relaunch, both previous markers were absent, although fresh writes and lock acquisition succeeded. Top-level RC2 recovered its fictional work after the same restart.

The local frame is a proxy. It does not establish the behavior of the actual Claude artifact, its storage bridge, or the shop's iPad Safari Home Screen installation. No private RC2 trial artifact was available or published in this review. Before replacing the production artifact, use the approved Stage A trial to verify a fictional project save, reload and full restart in the actual Safari frame, and verify iPad Home Screen close and reopen. API availability alone is insufficient evidence of durable storage. If the actual frame loses the project on restart, keep cutover on hold for that access path.

## Kiosk correction

The exact RC2 script declares the backing map in test scope and its in-memory Shop Clock storage methods share that same map. A focused executable check reused the checked-in fixture setup and both forgotten-timer mutations. The actual worker reported the backdated timer and read the mutated timer and metadata from the map. That confirms the correction at its failure point. The full `npm run check:kiosk` attempt stopped during Chromium launch before assertions. The earlier 18/18 result remains Claude's evidence.

## Separate mobile gates

- Native Device Hub confirmed Cabinet Studio Lab and Cabinet Consult listed on both the iPhone 15 Pro (iOS 18.7.8) and iPad Air M4 (iPadOS 26.6), and the two Shop Clock bundle variants listed on the iPhone. Device Hub could not mirror either device on these OS versions. The shell's CoreDevice service timed out. The inventory shows product version 1.0 and does not certify the installed build number.
- Extracted the retained Lab Build 6 and isolated Shop Clock Release Build 2 IPAs into temporary directories. Strict recursive `codesign` verification passed, and the app and widget version metadata matched their package labels. The packaged executable digests differ from the historical handoff executable digests, so a byte-for-byte match to the earlier recorded executables or installed copies was not established. The unsigned intermediate Xcode products are not commissioning candidates.
- Lab's prior signed update, exact-issue scan transfer and checksum evidence remain at mobile checkpoint `e4512d6548c1b7c36b12745af5d152ed427ebec6`. Kitchen and Pantry are independent estimated captures. Authenticated mobile enrollment and end-to-end synchronization, continuous shared-frame capture, and a field-verified return remain open. The independent Mac scan-to-design check is at `9727ce20be24ef7cbcab1e2352462a9dca2fd8ff` on `integration/w9`.
- The M1g checkpoint already records an isolated offline Assembly event reaching the ledger after re-pairing. The installed Release Build 2 in-place upgrade confirmation, exact queued operation IDs and outstanding reconciliation evidence remain open. Remote APNs, second-device testing and the physical Shop Clock iPad installation remain deferred. No live service was contacted, no mobile app was replaced, and no new physical runtime result was inferred from inventory or signature verification.

Desktop RC2 can proceed to the private artifact trial independently of mobile synchronization and the combined portal worker. Keep the consultation exchange feature off for the desktop release while its mobile acceptance is open. This review made no application code, production, deployment, publication, or release-branch changes.
