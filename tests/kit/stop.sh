#!/bin/sh
# Stops the servers and emulators that serve.sh started (only those: it reads their process IDs from tests/.work).
W="$(cd "$(dirname "$0")/.." && pwd)/.work"
for f in "$W"/srv-*.pid "$W"/emu.pid; do
  test -f "$f" || continue
  kill "$(cat "$f")" 2>/dev/null || true
  rm -f "$f"
done
echo "test kit stopped"
