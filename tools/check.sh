#!/usr/bin/env bash
# Validates the marketplace and every plugin, and runs the mods' tests.
# Needs no login and calls no model. Run it from the repository's root.
set -uo pipefail

# Inside the desktop app, use the app's own Claude Code: the one on PATH can be older.
claude="${CLAUDE_CODE_EXECPATH:-claude}"
echo "Checking with Claude Code $("$claude" --version)"

failed=0
run() {
  local out
  if out=$("$claude" plugin "$@" 2>&1); then
    echo "ok    $*"
  else
    echo "FAIL  $*"
    grep -v '^(pass)' <<<"$out"
    failed=1
  fi
}

run validate . --strict
for plugin in plugins/*/; do
  run validate "$plugin" --strict
  if [ -d "$plugin/tests" ]; then run test "$plugin"; fi
done
exit "$failed"
