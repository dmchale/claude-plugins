#!/usr/bin/env bash
# Checks that every plugin changed between two commits has a higher version.
#   bash tools/check-versions.sh <what is on GitHub> <what is being pushed>
# tests/, evals/ and docs/ don't count: they change nothing for whoever installed the plugin.
set -uo pipefail

base=$1
head=$2

names() { git ls-tree -d --name-only "$1" plugins/ | sed 's|^plugins/||'; }
version() {
  git show "$1:plugins/$2/.claude-plugin/plugin.json" 2>/dev/null |
    sed -nE 's/^[[:space:]]*"version"[[:space:]]*:[[:space:]]*"([0-9]+\.[0-9]+\.[0-9]+)".*/\1/p' | head -n 1
}

old_names=$(names "$base") || exit 1
new_names=$(names "$head") || exit 1

failed=0
say() { printf '%-5s %-14s %s\n' "$@"; }
fail() {
  say FAIL "$@"
  failed=1
}

for name in $new_names; do
  new=$(version "$head" "$name")
  if [ -z "$new" ]; then
    fail "$name" 'needs a version like 1.2.3 in plugin.json'
    continue
  fi
  if ! grep -qxF -- "$name" <<<"$old_names"; then
    say ok "$name" "new, $new"
    continue
  fi

  old=$(version "$base" "$name")
  dir="plugins/$name"
  git diff --quiet "$base" "$head" -- "$dir" ":!$dir/tests" ":!$dir/evals" ":!$dir/docs"
  case $? in
    0) changed=0 ;;
    1) changed=1 ;;
    *) exit 1 ;;
  esac

  if [ "$new" = "$old" ]; then
    if [ "$changed" = 1 ]; then
      fail "$name" "changed, but still $new"
    else
      say ok "$name" "$new, unchanged"
    fi
  elif [ -n "$old" ] && [ "$(printf '%s\n' "$old" "$new" | sort -V | tail -n 1)" = "$old" ]; then
    fail "$name" "went down: $old -> $new"
  else
    say ok "$name" "${old:-no version} -> $new"
  fi
done

for name in $old_names; do
  grep -qxF -- "$name" <<<"$new_names" || say ok "$name" removed
done
exit "$failed"
