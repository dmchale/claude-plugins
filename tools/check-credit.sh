#!/usr/bin/env bash
# Fails if the commit message on stdin credits Claude as an author. Mentioning Claude is fine.
if grep -inE \
  -e '^[[:space:]]*[a-z-]+-by:.*(claude|anthropic)' \
  -e '^[[:space:]]*claude-session:' \
  -e 'generated (with|by) \[?claude' \
  -e '^[^a-z]*https://claude\.(ai|com)/code'; then
  echo "This message credits Claude, and this repository doesn't. Remove the lines above." >&2
  exit 1
fi
