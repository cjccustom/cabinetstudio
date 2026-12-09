#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
CABINET_DURABLE_VECTOR_DIRECTORY="$scratch" node --test mobile-exchange/sync-lab/durable.test.mjs
xcrun swiftc -parse-as-library -module-cache-path "$scratch/modules"   ios/Unified/Exchange/SyncFeedProof.swift ios/Tests/SyncLabReceiptCheck.swift -o "$scratch/verify"
"$scratch/verify" feed "$scratch"
"$scratch/verify" generate "$scratch"
node mobile-exchange/sync-lab/interop.test-helper.mjs challenge "$scratch"
"$scratch/verify" sign "$scratch"
node mobile-exchange/sync-lab/interop.test-helper.mjs verify "$scratch"
