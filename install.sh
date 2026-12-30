#!/usr/bin/env bash
# macOS and Linux. All the work is in install.mjs.
set -euo pipefail
command -v node >/dev/null || { echo "Node.js 20 or later is needed: https://nodejs.org" >&2; exit 1; }
exec node "$(cd "$(dirname "$0")" && pwd)/install.mjs" "$@"
