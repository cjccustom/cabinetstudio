#!/usr/bin/env bash
# RC2 compatibility, both ways, between this checkout and older builds (default: production main and the rc1
# baseline). Each older build gets a temporary worktree (removed afterwards); the same scripts/compat/projects.ts
# is bundled against each. Prints one OK/DIFF line per comparison; exits 1 on any DIFF or error.
#   bash scripts/compat/run.sh [ref ...]      e.g. bash scripts/compat/run.sh origin/main 3dd352a
set -euo pipefail
ROOT=$(git rev-parse --show-toplevel); cd "$ROOT"
refs=("$@"); [ ${#refs[@]} -eq 0 ] && refs=(origin/main 3dd352a)
W=$(mktemp -d); trap 'for d in "$W"/wt-*; do git worktree remove --force "$d" 2>/dev/null || true; done; git worktree prune; rm -rf "$W"' EXIT
npx esbuild scripts/compat/projects.ts --bundle --platform=node --format=esm --log-level=error --outfile="$W/head.mjs"
node "$W/head.mjs" emit "$W/head"; node "$W/head.mjs" open "$W/head" "$W/head-by-head.json"
i=0
for ref in "${refs[@]}"; do
  i=$((i+1)); n="b$i"
  git worktree add -q --detach "$W/wt-$n" "$ref"
  mkdir -p "$W/wt-$n/scripts/compat"; cp scripts/compat/projects.ts "$W/wt-$n/scripts/compat/"; ln -s "$ROOT/node_modules" "$W/wt-$n/node_modules"
  (cd "$W/wt-$n" && npx esbuild scripts/compat/projects.ts --bundle --platform=node --format=esm --log-level=error --outfile="$W/$n.mjs")
  node "$W/$n.mjs" emit "$W/$n"
  node "$W/$n.mjs" open "$W/$n" "$W/$n-by-$n.json"; node "$W/head.mjs" open "$W/$n" "$W/$n-by-head.json"
  node "$W/$n.mjs" open "$W/head" "$W/head-by-$n.json"
  node "$W/$n.mjs" roundtrip "$W/head" "$W/head-via-$n"; node "$W/head.mjs" open "$W/head-via-$n" "$W/head-via-$n-by-head.json"
  echo "$n=$ref $(git rev-parse --short "$ref")" >> "$W/refs.txt"
done
python3 -I - "$W" <<'PY'
import json, os, sys
W = sys.argv[1]; L = lambda f: json.load(open(os.path.join(W, f)))
F = ['error', 'total', 'calculated', 'tax', 'partsAll', 'hardware', 'checks', 'release']
bad_any = False
def cmp(a, b, label, fields):
    global bad_any
    A, B = L(a), L(b); bad = []
    for k in A:
        for f in fields:
            if A[k].get(f) != B.get(k, {}).get(f): bad.append((k, f))
        for side in (A[k], B.get(k, {})):
            if side.get('error'): bad.append((k, 'error: ' + side['error']))
    bad_any |= bool(bad)
    print(('OK  ' if not bad else 'DIFF'), label, f'({len(A)} projects)', bad[:6] if bad else '')
for line in open(os.path.join(W, 'refs.txt')):
    n, ref = line.split('=', 1); ref = ref.strip()
    cmp(f'{n}-by-{n}.json', f'{n}-by-head.json', f'upgrade: projects saved by {ref} give the same estimate, parts, hardware, checks and release status here', F)
    cmp('head-by-head.json', f'head-by-{n}.json', f'rollback: projects saved here open in {ref} with the same estimate, parts, hardware, checks and release status', F)
    cmp('head-by-head.json', f'head-via-{n}-by-head.json', f'roll back and forward: saved here, saved again by {ref}, reopened here: same results and every field kept, new fields included', F + ['keys', 'newFields'])
sys.exit(1 if bad_any else 0)
PY
