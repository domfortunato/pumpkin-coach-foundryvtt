#!/usr/bin/env bash
# A release's notes: the version's section of CHANGELOG.md, from its "## X.Y.Z" heading to the next
# "## " heading, without the blank lines around it. The release workflow puts them on the GitHub
# release page, which foundryvtt.com links as the version's notes (foundry-release.sh); it fails when
# the section is missing or empty, so a release never goes out with no notes.
# Usage: release-notes.sh vX.Y.Z [CHANGELOG.md]
set -euo pipefail

tag=${1:?usage: release-notes.sh vX.Y.Z [CHANGELOG.md]}
file=${2:-CHANGELOG.md}
version=${tag#v}

# $(...) drops the trailing blank lines; sed drops the leading ones.
notes=$(awk -v v="$version" '
  /^## / { if (found) exit; if ($2 == v) { found = 1; next } }
  found { print }
' "$file" | sed '/./,$!d')

if [ -z "$notes" ]; then
  echo "$file has no notes under a '## $version' heading" >&2
  exit 1
fi
printf '%s\n' "$notes"
