#!/usr/bin/env bash
# The ISOLATED sandbox copy of the portal (7B/7C commissioning): its own worker (cjc-portal-sandbox), its own
# KV namespace and Durable Objects, QB_ENV=sandbox, so it can only ever connect to an Intuit sandbox company
# with the app's development keys. Never touches the production worker, its storage or its secrets. Secrets
# (SHOP_KEY, QB_CLIENT_ID, QB_CLIENT_SECRET) are added by the owner in Cloudflare and kept across uploads.
# The Cloudflare token comes from the environment's network settings, never from this repository.
set -euo pipefail
cd "$(dirname "$0")/.."
NAME=cjc-portal-sandbox
out=node_modules/.cache/portal-sandbox.js
npx esbuild portal/src/worker.ts --bundle --format=esm --platform=neutral --target=es2022 --outfile="$out" --log-level=warning
api=https://api.cloudflare.com/client/v4
j() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const r=JSON.parse(s);if(!r.success){console.error(JSON.stringify(r.errors));process.exit(1)}const f=new Function("r","return ("+process.argv[1]+")");process.stdout.write(String(f(r)??""))})' "$1"; }
acct="${CF_ACCOUNT_ID:-$(curl -sS "$api/accounts" | j 'r.result[0].id')}"
# Its own KV namespace (made once)
kv="$(curl -sS "$api/accounts/$acct/storage/kv/namespaces?per_page=100" | j "(r.result.find(x=>x.title==='$NAME')||{}).id")"
if [ -z "$kv" ]; then kv="$(curl -sS -X POST "$api/accounts/$acct/storage/kv/namespaces" -H 'content-type: application/json' -d "{\"title\":\"$NAME\"}" | j 'r.result.id')"; echo "Made KV namespace $NAME"; fi
# Durable Objects are created by the first upload's migration only
exists="$(curl -sS "$api/accounts/$acct/workers/scripts" | j "(r.result||[]).some(x=>x.id==='$NAME')?'yes':''")"
meta="$(mktemp)"
node -e '
const [kv, exists] = process.argv.slice(1);
const m = { main_module: "portal-worker.js", compatibility_date: "2026-10-25", keep_bindings: ["secret_text"],
  bindings: [ { type: "kv_namespace", name: "PORTAL", namespace_id: kv },
    { type: "durable_object_namespace", name: "CLOCK", class_name: "ShopClock" },
    { type: "durable_object_namespace", name: "RECAT", class_name: "RecatLedger" },
    { type: "plain_text", name: "QB_ENV", text: "sandbox" },
    // Synthetic owner lock date for the sandbox company: purchases dated on or before it test the protected-period refusal
    { type: "plain_text", name: "RECAT_LOCK_DATE", text: "2026-09-30" } ] };
if (!exists) m.migrations = { new_tag: "sandbox-v1", new_sqlite_classes: ["ShopClock", "RecatLedger"] };
process.stdout.write(JSON.stringify(m));' "$kv" "$exists" > "$meta"
curl -sS -X PUT "$api/accounts/$acct/workers/scripts/$NAME" -F "metadata=@$meta;type=application/json" -F "portal-worker.js=@$out;filename=portal-worker.js;type=application/javascript+module" | j '"uploaded"' >/dev/null
curl -sS -X POST "$api/accounts/$acct/workers/scripts/$NAME/subdomain" -H 'content-type: application/json' -d '{"enabled":true}' | j '"ok"' >/dev/null
sub="$(curl -sS "$api/accounts/$acct/workers/subdomain" | j 'r.result.subdomain')"
echo "Sandbox portal: https://$NAME.$sub.workers.dev  (QB_ENV=sandbox; production untouched)"
