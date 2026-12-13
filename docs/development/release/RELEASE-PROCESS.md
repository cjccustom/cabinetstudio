# Cabinet Studio release process

This is the standing process for every app release. The release-specific documents follow it: [DESKTOP-RC2](DESKTOP-RC2.md), [STAGE-A](STAGE-A.md) and [STAGE-B](STAGE-B.md). The portal (`portal/`) and the native iOS apps (`ios/`, `mobile/*`) are released separately and are not covered here.

## One app, one build

- **Same build for browser and desktop.** The browser app and the "desktop" release are the same single-file build. It is made with `npm run build:preview` and published as the Cabinet Studio artifact. The build comes from one entry point (`index.html`) and one shared core (`src/`).
- **No separate versions.** There is no separate desktop or browser design workspace, no feature flag and no service worker.
- **Native differences.** Platform-specific behaviour is limited to what genuinely needs native or OS features. In the artifact, those features come through the host's capabilities (database, downloads, connectors). Scan exchange with the iPad is off by default, and the setting is per device.

## Which version is open (build manifest)

Every build carries one manifest: app, full and short commit, branch, channel, build time (UTC), and whether there were uncommitted changes. `vite.config.ts` writes it in three places, from the same values:

- **File menu:** the last line, for example "Release candidate · 8c679b6 · built 2026-12-12 22:15 UTC". The job name's tooltip shows the same line.
- **Inside the published page:** a JSON element `#cabinet-studio-build`. A published copy can be identified by reading it, without opening the app.
- **Next to the build:** `dist-preview/build-manifest.json`, kept with the release record.

The build before this change (production as of 2026-12-12) has no manifest. It is identified by its recorded page-file hash and embedded build time (STAGE-B.md).

## Channels

The builder sets the channel with `CS_CHANNEL`.

| Channel | `CS_CHANNEL` | Built from | Where it runs |
|---|---|---|---|
| Development build | unset (default) | any working branch | local checks only |
| Integration build | `integration` | the integration line, after its gate | local and automated checks |
| Release candidate | `candidate` | a clean commit on the release line | a separate private trial artifact |
| Production release | `production` | the exact candidate commit that was accepted | the existing Cabinet Studio artifact, **approval only** |

**Rule:** a production build must be clean (`dirty: false`). Its commit must be the accepted candidate's commit, and that commit must be on `main` once `main` has been fast-forwarded.

## Branches

- **Working branches** are short-lived. They merge into the release line and are then left as history. They don't carry application work of their own for long.
- **The release line** is currently `release/desktop-stage-a`. It is the one place application work comes together.
- **`main` follows the release line by fast-forward** after each production release (approval). So `main` always equals what is in production, or is behind it only while a release is under way.
- **`mobile/*` (Codex)** holds native iOS work. Shared modules (`mobile-exchange/`) are brought into the release line at a pinned commit, never merged wholesale.

## Steps for a release

1. **Gate.** Run the change-scoped suites since the last accepted candidate: `bash scripts/stage-a/run.sh verify`. Run full suites only at integration gates.
2. **Candidate and production pair.** `bash scripts/stage-a/run.sh pair <private dir>` from a clean commit:
   - builds the candidate (`CS_CHANNEL=candidate`) and the production file (`CS_CHANNEL=production`) together;
   - proves they differ only in the build manifest;
   - smoke-checks both and writes `SHA256SUMS`.

   Keep both files privately.
3. **Real projects (private).** Run `run.sh compare` against production, from a directory outside the repository. Every difference must be explained (labelled) or fixed.
4. **Trial.** Publish the candidate as a separate private artifact. Independent review follows (Codex), plus any checks that need devices.
5. **Backups (STAGE-B.md).** Back up the project designs, the shop database, and the production page file with its hash.
6. **Production (approval).** Publish the production file of the reviewed pair over the existing artifact. Don't rebuild at cutover. Read it back: the host serves it inside a page wrapper, so check the hash of the file found verbatim inside. Record the version, commit, build time and hash in PROGRESS.md.
7. **After the update.** Run the checks in STAGE-B.md. Then fast-forward `main` (approval).

## Rollback

Republish the saved production page file over the artifact. Every release must keep project data readable by the version before it, proven by `check:compat` (for RC2: a project saved by RC2 opens in production with the same estimate, parts and checks; see DESKTOP-RC2.md, Rollback, including the one shop-database caveat). Where a release changes how designs are built (for example CS-637(B)), the affected projects and the setting that reproduces the earlier output are listed in that release's document.
