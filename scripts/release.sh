#!/usr/bin/env bash
# Builds a signed Cloud Simulator release that the Updates button and cloud-simulator-update accept.
#
#   scripts/release.sh                          build dist/release/<version>/
#   scripts/release.sh --publish                build it, then create the GitHub release v<version>
#   scripts/release.sh --notes <file>           release notes (default: the newest section of docs/changelog.md)
#
# Before a release: set the new number in VERSION, app/package.json, app/package-lock.json and the image tags in
# app/docker-compose*.yml, describe it in docs/changelog.md, and commit. This script checks all of that.
#
# The private key stays outside the repository. CLOUD_SIMULATOR_RELEASE_KEY names it (default
# ~/lab-credentials/signing-keys/cloud-simulator-release.key). Its public half is in app/server/updater.js and
# app/updater/cloud-simulator-update.sh.
# ALLOW_DIRTY=1 builds from uncommitted files, for testing. It can never be published.
set -euo pipefail
umask 022
cd "$(dirname "${BASH_SOURCE[0]}")/.."

REPO=firehuge/Cloud-Training
KEY="${CLOUD_SIMULATOR_RELEASE_KEY:-$HOME/lab-credentials/signing-keys/cloud-simulator-release.key}"
PUBLISH=0 NOTES=""
fail() { printf 'ERROR: %s\n' "$*" >&2; exit 1; }
while [ $# -gt 0 ]; do
  case "$1" in
    --publish) PUBLISH=1; shift ;;
    --notes) [ $# -ge 2 ] || fail "--notes needs a file."; NOTES="$(realpath -- "$2")"; shift 2 ;;
    -h|--help) sed -n '2,16s/^# \{0,1\}//p' "scripts/release.sh"; exit 0 ;;
    *) fail "Unknown option: $1" ;;
  esac
done

# ---------- checks ----------
VERSION="$(tr -d ' \n' < VERSION)"
[[ "$VERSION" =~ ^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]] || fail "VERSION must be a number like 2.3.0."
grep -q "^  \"version\": \"$VERSION\"," app/package.json || fail "app/package.json does not say $VERSION."
[ "$(grep -c "\"version\": \"$VERSION\"" <(head -n 12 app/package-lock.json))" -eq 2 ] || fail "app/package-lock.json does not say $VERSION."
grep -q "cloud-packet-tracer-web:$VERSION$" app/docker-compose.yml || fail "The image tag in app/docker-compose.yml is not $VERSION."
grep -q "cloud-packet-tracer-web:$VERSION-azure$" app/docker-compose.azure.yml || fail "The image tag in app/docker-compose.azure.yml is not $VERSION-azure."
grep -q "cloud-packet-tracer-web:$VERSION-gcp$" app/docker-compose.gcp.yml || fail "The image tag in app/docker-compose.gcp.yml is not $VERSION-gcp."
grep -q "cloud-packet-tracer-web:$VERSION-azure-gcp$" app/docker-compose.azure-gcp.yml || fail "The image tag in app/docker-compose.azure-gcp.yml is not $VERSION-azure-gcp."
grep -q "cloud-packet-tracer-web:$VERSION-oci$" app/docker-compose.oci.yml || fail "The image tag in app/docker-compose.oci.yml is not $VERSION-oci."
grep -q "cloud-packet-tracer-web:$VERSION-azure-oci$" app/docker-compose.azure-oci.yml || fail "The image tag in app/docker-compose.azure-oci.yml is not $VERSION-azure-oci."
grep -q "cloud-packet-tracer-web:$VERSION-gcp-oci$" app/docker-compose.gcp-oci.yml || fail "The image tag in app/docker-compose.gcp-oci.yml is not $VERSION-gcp-oci."
grep -q "cloud-packet-tracer-web:$VERSION-azure-gcp-oci$" app/docker-compose.azure-gcp-oci.yml || fail "The image tag in app/docker-compose.azure-gcp-oci.yml is not $VERSION-azure-gcp-oci."
DIRTY="$(git status --porcelain)"
if [ -n "$DIRTY" ]; then
  [ "${ALLOW_DIRTY:-0}" = 1 ] || fail "There are uncommitted changes. Commit them first."
  [ "$PUBLISH" -eq 0 ] || fail "A release with uncommitted changes cannot be published."
fi
[ -f "$KEY" ] || fail "Signing key not found: $KEY"
case "$(stat -c %a "$KEY")" in 600|400) ;; *) fail "$KEY can be read by others. Run: chmod 600 $KEY" ;; esac
case "$(realpath -- "$KEY")" in "$PWD"/*) fail "The signing key must not be inside the repository." ;; esac
PUB="$(openssl pkey -in "$KEY" -pubout | sed -n 2p)"
for f in app/server/updater.js app/updater/cloud-simulator-update.sh; do
  grep -qF "$PUB" "$f" || fail "$f holds a different public key. Servers would refuse this release."
done

# ---------- build ----------
STAGE="$(mktemp -d)"; trap 'rm -rf "$STAGE"' EXIT
NAME="cloud-simulator-$VERSION" OUT="dist/release/$VERSION"
mkdir -p "$STAGE/$NAME"
if [ -n "$DIRTY" ]; then
  git ls-files -z --cached --others --exclude-standard | while IFS= read -r -d '' f; do if [ -e "$f" ]; then printf '%s\0' "$f"; fi; done \
    | tar --null -T - -cf - | tar -xf - -C "$STAGE/$NAME"
  WHEN="$(date +%s)"
else
  git archive HEAD | tar -xf - -C "$STAGE/$NAME"
  WHEN="$(git log -1 --format=%ct)"
fi
if grep -rlE -e '-----BEGIN ([A-Z]+ )?PRIVATE KEY-----' "$STAGE/$NAME"; then fail "The files above contain a private key."; fi
if find "$STAGE/$NAME" \( -name .env -o -name .install-state -o -name '*.key' -o -name '*.tfstate' \) | grep .; then fail "The files above must not be in a release."; fi
rm -rf "$OUT"; mkdir -p "$OUT"
# The same commit always gives the same file.
tar -C "$STAGE" --sort=name --owner=0 --group=0 --numeric-owner --mode='u+rwX,go+rX,go-w' --mtime="@$WHEN" -cf - "$NAME" | gzip -9n > "$OUT/$NAME.tar.gz"
cp app/bootstrap.sh "$OUT/bootstrap.sh"
(cd "$OUT" && sha256sum "$NAME.tar.gz" bootstrap.sh > SHA256SUMS)
openssl pkeyutl -sign -inkey "$KEY" -rawin -in "$OUT/SHA256SUMS" -out "$OUT/SHA256SUMS.sig"
# Check it exactly as a server will.
bash app/updater/cloud-simulator-update.sh --verify "$OUT"
if [ -z "$NOTES" ]; then
  # The changelog has the newest version last.
  NOTES="$STAGE/notes.md"
  awk '/^## /{ text="" } { text = text $0 "\n" } END { printf "%s", text }' docs/changelog.md > "$NOTES"
  grep -qF "${VERSION%.0}" "$NOTES" || fail "The last section of docs/changelog.md is not about $VERSION. Add it, or use --notes."
fi
cp "$NOTES" "$OUT/NOTES.md"
ls -l "$OUT"

# ---------- publish ----------
if [ "$PUBLISH" -eq 1 ]; then
  git fetch -q origin main
  git merge-base --is-ancestor HEAD origin/main || fail "Push this commit to main first."
  gh release create "v$VERSION" --repo "$REPO" --target "$(git rev-parse HEAD)" --title "Cloud Simulator $VERSION" --notes-file "$OUT/NOTES.md" \
    "$OUT/$NAME.tar.gz" "$OUT/bootstrap.sh" "$OUT/SHA256SUMS" "$OUT/SHA256SUMS.sig"
else
  echo "Built $OUT. Publish it with: scripts/release.sh --publish"
fi
