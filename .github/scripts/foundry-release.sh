#!/usr/bin/env bash
# Adds a published GitHub release to the package's foundryvtt.com listing through Foundry's Package
# Release API. Usage: foundry-release.sh <tag> [--dry-run]
#
# The request is built from the manifest the release itself serves (its system.json), named by its
# version-specific URL as the API asks, never /latest/. FOUNDRY_RELEASE_TOKEN is the package page's
# "Package Release Token"; GITHUB_REPOSITORY names the repository.
#
# With --dry-run the API checks the token and the request and saves nothing. A dry run of a version
# the listing already has comes back refused as a duplicate; that refusal still proves the token
# was taken, so it passes as such.
set -euo pipefail

tag=${1:?usage: foundry-release.sh <tag> [--dry-run]}
dry=false
[ "${2:-}" = --dry-run ] && dry=true
: "${FOUNDRY_RELEASE_TOKEN:?FOUNDRY_RELEASE_TOKEN is not set}"
: "${GITHUB_REPOSITORY:?GITHUB_REPOSITORY is not set}"

base="https://github.com/$GITHUB_REPOSITORY/releases"
manifest="$base/download/$tag/system.json"
work=$(mktemp -d)

# The release must already serve this version's manifest (just published, it can lag a little).
curl -fsSL --retry 6 --retry-delay 5 --retry-all-errors -o "$work/system.json" "$manifest"
MANIFEST="$manifest" NOTES="$base/tag/$tag" TAG="$tag" DRY="$dry" node -e '
  const fs = require("fs");
  const m = JSON.parse(fs.readFileSync(process.argv[1], "utf8")), c = m.compatibility ?? {};
  if ("v" + m.version !== process.env.TAG) {
    console.error(`${process.env.MANIFEST} serves version ${m.version}, not ${process.env.TAG}`);
    process.exit(1);
  }
  const body = { id: m.id, release: {
    version: m.version, manifest: process.env.MANIFEST, notes: process.env.NOTES,
    compatibility: { minimum: c.minimum, verified: c.verified, maximum: c.maximum ?? "" } } };
  if (process.env.DRY === "true") body["dry-run"] = true;
  fs.writeFileSync(process.argv[2], JSON.stringify(body));
' "$work/system.json" "$work/release.json"
cat "$work/release.json"; echo

# One retry after a 429 (too many releases of this package within 60 s), as Retry-After says.
for attempt in 1 2; do
  status=$(curl -sS -o "$work/response.json" -D "$work/headers.txt" -w '%{http_code}' -X POST \
    -H "Content-Type: application/json" -H "Authorization: $FOUNDRY_RELEASE_TOKEN" \
    --data @"$work/release.json" https://foundryvtt.com/_api/packages/release_version/)
  cat "$work/response.json"; echo
  if [ "$status" = 429 ] && [ "$attempt" = 1 ]; then
    wait=$(grep -i '^retry-after:' "$work/headers.txt" | tr -dc '0-9' || true)
    sleep "${wait:-60}"
    continue
  fi
  break
done

verdict=$(STATUS="$status" DRY="$dry" node -e '
  let r = {};
  try { r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8")); } catch {}
  const errs = r.errors ?? {}, keys = Object.keys(errs);
  const duplicate = keys.length === 1 && keys[0] === "__all__"
    && (errs.__all__ ?? []).length > 0 && errs.__all__.every(e => e.code === "unique_together");
  if (process.env.STATUS === "200" && r.status === "success") console.log("ok");
  else if (process.env.DRY === "true" && process.env.STATUS === "400" && duplicate) console.log("duplicate");
  else console.log("refused");
' "$work/response.json")

case $verdict in
  ok) $dry && echo "Dry run passed: foundryvtt.com took the token and the request (nothing saved)." \
        || echo "foundryvtt.com added $tag to the listing." ;;
  duplicate) echo "Dry run passed: foundryvtt.com took the token; the listing already has $tag (nothing saved)." ;;
  *) echo "foundryvtt.com did not take the request (HTTP $status, response above)"; exit 1 ;;
esac
