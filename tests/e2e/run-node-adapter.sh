#!/usr/bin/env bash
set -euo pipefail
# Compatibility with Miso 359's current Python-shaped executable hook.
# The fixture supplies '-I adapter' and its disposable key path on stdin.
# Bind that key to the SDK path in a private mount namespace.
[[ "$#" == 2 && "$1" == '-I' ]]
node_executable="${MISO_MANAGED_SDK_NODE:?Node executable is required}"
IFS= read -r fixture
key_path="$(printf '%s' "$fixture" | "$node_executable" -e '
  const path = JSON.parse(require("node:fs").readFileSync(0, "utf8")).privateKeyPath;
  if (typeof path !== "string" || !path.startsWith("/") || !path.endsWith("/workload.key"))
    process.exit(1);
  process.stdout.write(path);
')"
{
  printf '%s\n' "$fixture"
  cat
} | bwrap --die-with-parent --ro-bind / / --tmpfs /mnt --dir /mnt/miso-key \
  --ro-bind "$key_path" /mnt/miso-key/signing-key.pem -- "$node_executable" "$2"
