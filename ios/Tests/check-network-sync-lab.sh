#!/usr/bin/env bash
set -euo pipefail
umask 077
cd "$(dirname "$0")/../.."
scratch=$(mktemp -d)
trap 'rm -rf "$scratch"' EXIT
xcrun swiftc -parse-as-library -module-cache-path "$scratch/modules"   ios/Unified/Exchange/{SyncFeedProof,NetworkSyncLab,LabSyncIdentity}.swift ios/Tests/NetworkSyncLabCheck.swift -o "$scratch/client"
CABINET_SWIFT_NETWORK_CHECK="$scratch/client" node --test mobile-exchange/sync-lab/network.test.mjs
