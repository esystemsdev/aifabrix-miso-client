#!/usr/bin/env bash
set -euo pipefail
sdk_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
miso_root="${1:?Pass the Miso 359 fixture checkout path}"
miso_root="$(cd "$miso_root" && pwd)"
fixture="$miso_root/packages/miso-controller/tests"
test -f "$fixture/e2e/managed-identity-sdk.mts"
test -f "$sdk_root/dist/index.js"
cmp "$sdk_root/tests/fixtures/managed-identity/sdk-oauth-contract.json" \
  "$fixture/fixtures/managed-identity/sdk-oauth-contract.json"
mkdir -p "$sdk_root/.temp/validation"
consumer="$(mktemp -d "$sdk_root/.temp/managed-consumer.XXXXXX")"
trap 'rm -rf "$consumer"' EXIT
export MISO_MANAGED_SDK_NODE="$(command -v node)"
unset NODE_OPTIONS NODE_PATH
cd "$sdk_root"
npm pack --ignore-scripts --pack-destination "$consumer" > "$consumer/pack.log" 2>&1
cd "$consumer"
printf '{"private":true}\n' > package.json
npm install --ignore-scripts --no-audit --no-fund "$consumer"/*.tgz > install.log 2>&1
cp "$sdk_root/tests/e2e/managed-workload.mjs" "$consumer/managed-workload.mjs"
export MISO_MANAGED_SDK_PYTHON="$sdk_root/tests/e2e/run-node-adapter.sh"
export MISO_MANAGED_SDK_ADAPTER="$consumer/managed-workload.mjs"
cd "$miso_root"
pnpm run test-live-managed-identity
printf 'PASS: packed TypeScript SDK bootstrap, renewal, certificate denial and same-bearer revocation.\n'
