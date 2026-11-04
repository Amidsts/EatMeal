#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

read -rp "Ticket filename to mark done: " filename

if [ -z "$filename" ]; then
  echo "No filename given, aborting." >&2
  exit 1
fi

node "$SCRIPT_DIR/orchestrator.js" done "$filename"
