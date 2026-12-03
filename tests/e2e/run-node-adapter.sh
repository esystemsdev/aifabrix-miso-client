#!/usr/bin/env bash
set -euo pipefail
# Compatibility with Miso 359's current Python-shaped executable hook.
# The fixture supplies '-I adapter'; Node isolation is supplied by the runner environment.
[[ "$#" == 2 && "$1" == '-I' ]]
exec "${MISO_MANAGED_SDK_NODE:?Node executable is required}" "$2"
