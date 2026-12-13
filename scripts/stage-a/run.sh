#!/usr/bin/env bash
# Stage A (private desktop trial) automation. Real projects never go in this repository: every input and output
# directory must be outside the checkout, and the script refuses one inside it.
#
#   bash scripts/stage-a/run.sh compare <projects dir> <report dir> [ref]
#       Opens every *.json project in <projects dir> with the production build (default origin/main) and with this
#       checkout, and compares what each makes of it: estimate (total, calculated, tax), every part's size and
#       material, hardware, design checks and release status. One OK/DIFF line per project; exits 1 on any DIFF.
#   bash scripts/stage-a/run.sh backup <projects dir> <backup dir>
#       Writes <backup dir>/stage-a-backup-<UTC stamp>.tar.gz of the projects and a manifest (name, bytes, SHA-256,
#       cabinets, estimate total as this build computes it, parse errors), then re-reads the archive and checks
#       every hash. Nothing is uploaded anywhere.
#   bash scripts/stage-a/run.sh verify [accepted ref]
#       Change-scoped regression: lists what changed since the accepted checkpoint (default desktop-rc2 / ef612d1).
#       Accepted suites are not repeated when nothing they cover changed; otherwise it names and runs only the
#       affected ones. Then builds the single-file preview, prints its SHA-256 (the file Stage A would publish) and
#       runs the smoke check on it.
#   bash scripts/stage-a/run.sh pair <out dir>
#       From a clean commit, builds the release candidate (CS_CHANNEL=candidate) and the production file
#       (CS_CHANNEL=production) together. Proves they are byte-identical apart from the build manifest (channel and
#       build time), smoke-checks both and writes SHA256SUMS. Stage B publishes the production file of the pair
#       whose candidate was reviewed.
#   bash scripts/stage-a/run.sh smoke [projects dir]
#       Opens the built file in Chromium: an empty start, then each project in [projects dir] (outside the repo),
#       checking for page errors and that the layout check finishes. Writes nothing.
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel); cd "$ROOT"; ROOT=$(pwd -P)
ACCEPTED_SHA=ef612d10dcce4ca37cef81319038d831fabe1147
mode=${1:-}; shift || true

outside() { # refuse paths inside the checkout (private data must stay out of git)
  local p
  p=$(python3 -I -c 'import os, sys; print(os.path.realpath(sys.argv[1]))' "$1") || return
  case "$p/" in "$ROOT"/*) echo "Refusing $1: it is inside the repository. Keep real projects outside the checkout." >&2; exit 2;; esac
  echo "$p"
}
checksum() {
  if command -v sha256sum >/dev/null 2>&1; then sha256sum "$@"; else shasum -a 256 "$@"; fi
}
bundle() { # bundle scripts/compat/projects.ts against a worktree (or this checkout) into $2
  (cd "$1" && npx esbuild scripts/compat/projects.ts --bundle --platform=node --format=esm --log-level=error --outfile="$2")
}

case "$mode" in
compare)
  src=$(outside "${1:?projects dir}"); out=$(outside "${2:?report dir}"); ref=${3:-origin/main}
  mkdir -p "$out"; chmod 700 "$out"
  W=$(mktemp -d); trap 'git worktree remove --force "$W/wt" 2>/dev/null || true; git worktree prune; rm -rf "$W"' EXIT
  bundle "$ROOT" "$W/head.mjs"
  git worktree add -q --detach "$W/wt" "$ref"
  mkdir -p "$W/wt/scripts/compat"; cp scripts/compat/projects.ts "$W/wt/scripts/compat/"; ln -s "$ROOT/node_modules" "$W/wt/node_modules"
  bundle "$W/wt" "$W/base.mjs"
  node "$W/base.mjs" open "$src" "$out/by-production.json"
  node "$W/head.mjs" open "$src" "$out/by-this-build.json"
  python3 -I - "$out" "$ref $(git rev-parse --short "$ref")" "$(git rev-parse --short HEAD)" <<'PY'
import json, os, sys
out, ref, head = sys.argv[1:4]
A = json.load(open(os.path.join(out, 'by-production.json'))); B = json.load(open(os.path.join(out, 'by-this-build.json')))
import collections
F = ['total', 'calculated', 'tax', 'partsAll', 'hardware', 'checks', 'release']
def cs637b(pa, pb):
    """True when the only part changes are case sides and backs 7/16" longer, same width, thickness and count: the
    owner-approved CS-637(B) rule (d15b6c5) that production main predates. Under a top rail over 2" the rail now laps
    the case top by 1/2" (topRailLap) instead of the 1/16" bottom reveal, so hidden sides and the back grow 7/16"."""
    a, b = collections.Counter(pa), collections.Counter(pb)
    gone, new = list((a - b).elements()), list((b - a).elements())
    if not gone or len(gone) != len(new): return False
    def split(p):
        c, n, m, dims = p.split('|'); L, W, T = dims.split('x'); return (c, n, m, W, T), float(L)
    ga, gb = collections.defaultdict(list), collections.defaultdict(list)
    for p in gone: k, L = split(p); ga[k].append(L)
    for p in new: k, L = split(p); gb[k].append(L)
    if set(ga) != set(gb) or any(k[1] not in ('Side', 'Back') for k in ga): return False
    return all(len(ga[k]) == len(gb[k]) and all(abs((v - u) - 0.4375) < 0.011 for u, v in zip(sorted(ga[k]), sorted(gb[k]))) for k in ga)
lines, bad, expected = [], 0, 0
for k in sorted(A):
    a, b = A[k], B.get(k, {})
    errs = [s['error'] for s in (a, b) if s.get('error')]
    diff = [f for f in F if a.get(f) != b.get(f)]
    ok = not errs and not diff
    exp = not errs and diff == ['partsAll'] and cs637b(a.get('partsAll', []), b.get('partsAll', []))
    bad += not (ok or exp); expected += exp
    if ok: detail, tag = f"parts {a.get('parts')} | checks {a.get('checks')} | estimate identical", 'OK  '
    elif exp: detail, tag = f"estimate, hardware, checks and release identical; only case sides/backs under a tall top rail are 7/16\" longer (CS-637B, owner-approved)", 'EXP '
    else: detail, tag = f"differs in {', '.join(diff) or '-'} {'; errors: ' + '; '.join(errs) if errs else ''}", 'DIFF'
    lines.append(f"{tag} {k}: {detail}")
summary = f"{len(A) - bad - expected}/{len(A)} identical, {expected} differ only by the approved CS-637B rule, {bad} unexplained, between production ({ref}) and this build ({head})"
open(os.path.join(out, 'comparison.txt'), 'w').write('\n'.join(lines + ['', summary]) + '\n')
print('\n'.join(lines)); print(summary)
sys.exit(1 if bad else 0)
PY
  ;;
backup)
  src=$(outside "${1:?projects dir}"); dst=$(outside "${2:?backup dir}")
  mkdir -p "$dst"; chmod 700 "$dst"
  stamp=$(date -u +%Y%m%dT%H%M%SZ); W=$(mktemp -d)
  stage=$(mktemp -d "$dst/.stage-a.XXXXXX"); trap 'rm -rf "$W" "$stage"' EXIT
  bundle "$ROOT" "$W/head.mjs"; node "$W/head.mjs" open "$src" "$W/opened.json"
  (
    cd "$src"
    files=(*.json)
    for file in "${files[@]}"; do
      [[ -f "$file" && ! -L "$file" ]] || { echo "Expected regular project JSON files in $src" >&2; exit 1; }
    done
    COPYFILE_DISABLE=1 tar -czf "$stage/stage-a-backup-$stamp.tar.gz" -- "${files[@]}"
  )
  python3 -I - "$src" "$stage" "$stamp" "$W/opened.json" "$(git rev-parse --short HEAD)" <<'PY'
import hashlib, io, json, os, sys, tarfile
src, dst, stamp, opened, head = sys.argv[1:6]
O = json.load(open(opened)); rows = []
for f in sorted(x for x in os.listdir(src) if x.endswith('.json')):
    b = open(os.path.join(src, f), 'rb').read()
    try: n = len(json.loads(b).get('cabinets') or [])
    except Exception: n = None
    o = O.get(f, {})
    rows.append({'file': f, 'bytes': len(b), 'sha256': hashlib.sha256(b).hexdigest(), 'cabinets': n, 'estimateTotal': o.get('total'), 'error': o.get('error')})
arc = os.path.join(dst, f'stage-a-backup-{stamp}.tar.gz')
with tarfile.open(arc) as t:
    inside = {m.name: hashlib.sha256(t.extractfile(m).read()).hexdigest() for m in t.getmembers() if m.isfile()}
bad = [r['file'] for r in rows if inside.get(r['file']) != r['sha256']]
extra = sorted(set(inside) - {r['file'] for r in rows})
man = {'createdUTC': stamp, 'build': head, 'archive': os.path.basename(arc), 'archiveSha256': hashlib.sha256(open(arc, 'rb').read()).hexdigest(), 'projects': rows, 'archiveVerified': not bad}
json.dump(man, open(os.path.join(dst, f'stage-a-backup-{stamp}.manifest.json'), 'w'), indent=1)
errs = [r['file'] for r in rows if r['error']]
print(f"{len(rows)} project files checked; archive re-read and every hash {'matches' if not bad else 'DOES NOT match: ' + ', '.join(bad)}"
      + (f"; unexpected entries: {', '.join(extra)}" if extra else '')
      + (f"; {len(errs)} could not be opened: {', '.join(errs)}" if errs else ''))
sys.exit(1 if bad or extra or errs else 0)
PY
  archive="stage-a-backup-$stamp.tar.gz"; manifest="stage-a-backup-$stamp.manifest.json"
  ln "$stage/$archive" "$dst/$archive"
  if ! ln "$stage/$manifest" "$dst/$manifest"; then rm -f "$dst/$archive"; exit 1; fi
  echo "Verified archive and manifest saved to $dst"
  ;;
verify)
  base=${1:-$ACCEPTED_SHA}
  changed=$( { git diff --name-only "$base" -- . ':!docs' ':!scripts/stage-a' ':!*.md'; git ls-files --others --exclude-standard -- src portal; } | sort -u || true)
  echo "Accepted checkpoint: $(git rev-parse --short "$base"); this build: $(git rev-parse --short HEAD)"
  suites=()
  add() { for s in "$@"; do [[ " ${suites[*]-} " == *" $s "* ]] || suites+=("$s"); done; }
  while IFS= read -r f; do
    [ -z "$f" ] && continue
    case "$f" in
      src/store.ts|src/model/save*|src/model/recovery*) add check:persistence check:exchange ;;
      src/model/layout*|src/ui/*) add check:layout check:workspace ;;
      src/model/quote*|src/model/price*|src/model/cost*) add check:costs check:pricing-version check:compat ;;
      src/model/parts*|src/model/construction*|src/model/engineering*) add check:construction check:engineering check:compat ;;
      src/model/*) add check:model check:compat ;;
      portal/*) add "portal (separate lane; not part of the desktop release)" ;;
      package.json|package-lock.json|vite.config*|tsconfig*) add typecheck check:compat ;;
      *) add check:model ;;
    esac
  done <<< "$changed"
  if [ ${#suites[@]} -eq 0 ]; then
    echo "No application change since the accepted checkpoint: accepted suites (layout, persistence, compatibility, engineering) are not repeated."
  else
    echo "Changed since the accepted checkpoint:"; echo "$changed" | sed 's/^/  /'
    echo "Affected suites: ${suites[*]}"
    for s in "${suites[@]}"; do case "$s" in portal*) echo "skip: $s";; typecheck) npx tsc --noEmit;; check:model) npm test;; *) npm run -s "$s";; esac; done
  fi
  npm run -s build:preview >/dev/null
  echo "Build: dist-preview/index.html $(wc -c < dist-preview/index.html) bytes, SHA-256 $(checksum dist-preview/index.html | cut -d' ' -f1)"
  bash "$0" smoke
  ;;
pair)
  out=$(outside "${1:?out dir}"); mkdir -p "$out"
  [ -z "$(git status --porcelain --untracked-files=no)" ] || { echo "Refusing: tracked files have uncommitted changes; a release file must come from a commit." >&2; exit 2; }
  short=$(git rev-parse --short HEAD)
  for ch in candidate production; do
    CS_CHANNEL=$ch npm run -s build:preview >/dev/null
    cp dist-preview/index.html "$out/cabinet-studio-$short-$ch.html"; cp dist-preview/build-manifest.json "$out/build-manifest-$short-$ch.json"
    bash "$0" smoke
  done
  python3 -I - "$out" "$short" <<'PY'
import json, sys, re
out, short = sys.argv[1], sys.argv[2]
def norm(ch):
    b = open(f'{out}/cabinet-studio-{short}-{ch}.html', encoding='utf8').read()
    m = json.load(open(f'{out}/build-manifest-{short}-{ch}.json'))
    assert m['channel'] == ch and not m['dirty'], f'{ch}: manifest {m}'
    b = b.replace(m['built'], '<BUILT>').replace(m['built'].replace(' UTC', ''), '<BUILT>')
    for q in ('"', '\\"'):
        b = b.replace(f'{q}channel{q}:{q}{ch}{q}', '<CHANNEL>')
    b = b.replace(f'channel:"{ch}"', '<CHANNEL>')
    return b, m
c, mc = norm('candidate'); p, mp = norm('production')
assert mc['commit'] == mp['commit'], 'different commits'
if c != p:
    i = next(k for k in range(min(len(c), len(p))) if c[k] != p[k])
    sys.exit(f'DIFF beyond the manifest at byte {i}: {c[i-60:i+60]!r} / {p[i-60:i+60]!r}')
print(f'OK   candidate and production files of {mc["short"]} differ only in channel and build time')
PY
  (cd "$out" && checksum cabinet-studio-"$short"-*.html build-manifest-"$short"-*.json | tee SHA256SUMS)
  ;;
smoke)
  d=""; [ -n "${1:-}" ] && d=$(outside "$1")
  npx esbuild scripts/stage-a/smoke.ts --bundle --platform=node --format=esm --external:playwright --log-level=warning --outfile=node_modules/.cache/stage-a-smoke.mjs
  [ -f dist-preview/index.html ] || npm run -s build:preview >/dev/null
  NODE_PATH=/usr/local/lib/node_modules_global node node_modules/.cache/stage-a-smoke.mjs ${d:+"$d"}
  ;;
*) sed -n 2,24p "$0"; exit 2 ;;
esac
