#!/usr/bin/env bash
# Every automated suite, run in order, results written to review-build/test-results.md for the review
# package: each suite's last line (its count), what it covers, and how long it took. Build first.
#   npm run build:preview && npm run review:build && bash scripts/review/run-tests.sh
set -uo pipefail
cd "$(dirname "$0")/../.."
out=review-build/test-results.md
mkdir -p review-build
commit=$(git rev-parse --short HEAD)
{
  echo "# Test results"
  echo
  echo "Commit \`$commit\`, run $(date -u +%Y-%m-%dT%H:%MZ) in a Linux container (Chromium, software rendering). Fictional data only; the portal runs in memory; nothing reaches QuickBooks, Dropbox or a client."
  echo
  echo "| Suite | What it covers | Result | Time |"
  echo "|---|---|---|---|"
} > "$out"
run() {
  local name=$1 what=$2
  local t0=$(date +%s)
  local res
  res=$(timeout 1200 npm run -s "$name" 2>&1 | tail -1 | tr '|' '/')
  local t1=$(date +%s)
  echo "| \`$name\` | $what | $res | $((t1 - t0)) s |" >> "$out"
  echo "$name: $res"
}
types=$( (npx tsc --noEmit -p . 2>&1 | grep -v notice | grep -c error) || true)
portal=$( (npm run -s check:portal 2>&1 | grep -c error) || true)
echo "| \`tsc -p .\`, \`check:portal\` | Type checks of the app and the portal | $types and $portal type errors | |" >> "$out"
run test 'The model: cabinets, parts, quotes, drawings basics'
run check:audit 'Audit findings from the original review'
run check:failures 'Portal failure handling, key rotation'
run check:design 'Design rules, alternatives, assemblies, locks'
run check:drawings 'Drawing sets, sheets, revisions, scales'
run check:phase4 'Business records: ledger, receivables, procurement, capacity, decisions, backups'
run check:business 'Finance baseline, expansion, owner time, pipeline, orders, finance connector'
run check:clock 'Shop Clock: authority, offline ops, reconciliation, kiosk API'
run check:phase5 'Rendering looks, presentation data and privacy, sales record, furniture, choices in proposals'
run check:portal5 'Portal showroom: approvals, versioned selections, change orders, reconciliation, isolation, phone'
run check:phase6 'Phase 6: review findings P5-01..08, bed and case engineering, joinery, components, exploded geometry, outlines, templates'
run check:browser 'Saving and loading in a real browser, schema'
run check:browser-design 'Measured drawing QA in a browser'
run check:kiosk 'Shop Clock kiosk in a browser'
run check:browser-clock 'Shop Clock in the app, moving it to the portal'
run check:browser-present 'Presentations: cleared alternatives, package offline, phone, PDF, print, Present mode'
run check:browser-2d 'No WebGL: 2D stand-ins, editing, every tab, furniture, Present mode'
run rehearsal 'End to end: portal publish, sign, signed copy; every tab of the built app'
run review:check 'The review package: samples, simulated portal, 2D copy, portal demo, phone'
{
  echo
  echo "## Performance (\`npm run bench\`, milliseconds per run, median; software, not the owner's hardware)"
  echo
  echo '```'
  timeout 600 npm run -s bench 2>&1 | tail -12
  echo '```'
  echo
  echo "Rendering speed, GPU memory, and render cancellation on real hardware weren't measured here: they need the owner's MacBook Air (see the Phase 6 report)."
} >> "$out"
echo "Written to $out"
