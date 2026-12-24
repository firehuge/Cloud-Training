#!/usr/bin/env bash
# Installs a newer Cloud Simulator release on this server. install.sh puts this file in
# /usr/local/sbin/cloud-simulator-update, owned by root.
#
#   sudo cloud-simulator-update                     install the newest release from GitHub
#   sudo cloud-simulator-update --version 2.3.0     install this release
#   sudo cloud-simulator-update --from <folder>     offline: use release files copied to this server
#        [--images <bundle.tar.gz>]                 offline: container images made with install.sh --bundle
#   sudo cloud-simulator-update --clouds aws,gcp    keep the version, but change which clouds are installed
#        (with --latest, --version or --from: install that release with these clouds)
#   cloud-simulator-update --verify <folder>        only check the signature and checksum of release files
#
# systemd runs it with --request when someone presses Install update or Apply cloud changes in the web page. That
# request comes from a container, so it is only trusted to name a version and to pick clouds from a fixed list. This
# script downloads the release itself, checks its Ed25519 signature with the key below, and refuses anything older
# than what is installed. The installed version is accepted only to change the clouds, and then nothing is downloaded.
set -euo pipefail
umask 022
export HOME="${HOME:-/root}"   # systemd does not set it, and Docker keeps its proxy settings there
export PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

DOWNLOADS="${CLOUD_SIMULATOR_DOWNLOADS:-https://github.com/firehuge/Cloud-Training/releases}"
CONF=/etc/cloud-simulator-update.conf
LOG=/var/log/cloud-simulator-update.log
BACKUPS=/var/backups/cloud-simulator
PUBLIC_KEY='-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAeOT08wwwad+T0p4gz+p2Jda9dLhJaKscVUEeemO5wa4=
-----END PUBLIC KEY-----'

MODE="" VERSION="" CLOUDS="" OLD_CLOUDS="" FROM="" IMAGES="" APP_DIR="" ID="" OLD="" WORK="" SWAPPED=0 LAST_PERCENT=0

usage() { sed -n '2,16s/^# \{0,1\}//p' "$0"; }
log()   { printf '%s %s\n' "$(date '+%F %T')" "$*"; }

# ---------- progress for the web page ----------
# The web container can write in this folder, so never write through a name it may have replaced with a link.
put() { # file name, text
  local tmp
  [ -d "$TRIGGER" ] && [ ! -L "$TRIGGER" ] || return 0
  tmp="$(mktemp "$APP_DIR/.update-file.XXXXXX")"
  printf '%s\n' "$2" > "$tmp"
  chmod 644 "$tmp"
  chcon --reference="$TRIGGER" "$tmp" 2>/dev/null || true   # SELinux: let the container read it
  if [ -d "$TRIGGER/$1" ] && [ ! -L "$TRIGGER/$1" ]; then rm -rf -- "${TRIGGER:?}/$1"; fi
  mv -fT -- "$tmp" "$TRIGGER/$1"
}
json() { printf '%s' "$1" | tr -d '\000-\037' | sed 's/\\/\\\\/g; s/"/\\"/g'; }
progress() { # state percent message [rolled back]
  LAST_PERCENT="$2"
  put status.json "{\"id\":\"$ID\",\"state\":\"$1\",\"version\":\"$VERSION\",\"from\":\"$OLD\",\"clouds\":\"$CLOUDS\",\"percent\":$2,\"message\":\"$(json "$3")\",\"rolledBack\":${4:-false},\"updatedAt\":\"$(date -u +%FT%TZ)\"}"
}
step() { log "$2"; progress running "$1" "$2"; }
die() {
  log "ERROR: $1" >&2
  if [ -n "$APP_DIR" ] && [ -n "$VERSION$ID" ]; then progress failed "$LAST_PERCENT" "$1 ${2:-Nothing was changed.}" "${3:-false}"; fi
  trap - EXIT
  cleanup
  exit 1
}
cleanup() { if [ -n "$WORK" ]; then rm -rf -- "$WORK"; fi; }

# ---------- checks ----------
is_version() { [[ "$1" =~ ^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$ ]]; }
newer() { # is version 1 newer than version 2
  local a b i
  IFS=. read -r -a a <<< "$1"; IFS=. read -r -a b <<< "$2"
  for i in 0 1 2; do
    if [ "${a[i]}" -gt "${b[i]}" ]; then return 0; fi
    if [ "${a[i]}" -lt "${b[i]}" ]; then return 1; fi
  done
  return 1
}
is_clouds() { case "$1" in aws|aws,azure|aws,gcp|aws,oci|aws,azure,gcp|aws,azure,oci|aws,gcp,oci|aws,azure,gcp,oci) return 0 ;; *) return 1 ;; esac; }
cloud_names() { printf '%s' "$1" | sed 's/aws/AWS/; s/azure/Azure/; s/gcp/Google Cloud/; s/oci/Oracle Cloud/; s/,/, /g'; }
installed_clouds() { # what install.sh was last run with
  local c
  c="$(sed -n 's/^CLOUDS=//p' "$APP_DIR/.install-state" 2>/dev/null | tail -n 1)"
  if is_clouds "$c"; then printf '%s' "$c"; else printf 'aws'; fi
}
installed_version() { sed -n 's/^  "version": "\([0-9.]*\)",$/\1/p' "$APP_DIR/package.json" | head -n 1; }

verify_release() { # folder, version ; sets PROBLEM when it fails
  local dir="$1" tarball="cloud-simulator-$2.tar.gz" key want f
  for f in SHA256SUMS SHA256SUMS.sig "$tarball"; do [ -f "$dir/$f" ] || { PROBLEM="$f is missing."; return 1; }; done
  case "$(openssl version)" in
    "OpenSSL 0."*|"OpenSSL 1."*) PROBLEM="This server has $(openssl version | cut -d' ' -f1,2). Checking the signature needs OpenSSL 3."; return 1 ;;
  esac
  key="$(mktemp)"; printf '%s\n' "$PUBLIC_KEY" > "$key"
  if ! openssl pkeyutl -verify -pubin -inkey "$key" -rawin -in "$dir/SHA256SUMS" -sigfile "$dir/SHA256SUMS.sig" >/dev/null 2>&1; then
    rm -f "$key"; PROBLEM="The signature of release $2 is not valid."; return 1
  fi
  rm -f "$key"
  want="$(awk -v n="$tarball" 'substr($0, 67) == n { print substr($0, 1, 64) }' "$dir/SHA256SUMS")"
  if ! [[ "$want" =~ ^[0-9a-f]{64}$ ]] || [ "$(sha256sum < "$dir/$tarball" | cut -c1-64)" != "$want" ]; then
    PROBLEM="The checksum of $tarball does not match."; return 1
  fi
}

# ---------- request from the web page ----------
read_request() {
  local request="$TRIGGER/request.json" text at now
  [ -e "$request" ] || [ -L "$request" ] || { log "No request."; exit 0; }
  # Take it out of the shared folder first, so the container cannot change it while it is read.
  if ! mv -fT -- "$request" "$WORK/request.json"; then rm -rf -- "$request"; exit 1; fi
  if [ -L "$WORK/request.json" ] || [ ! -f "$WORK/request.json" ]; then log "The request was not a file. Ignored."; exit 1; fi
  text="$(head -c 2000 "$WORK/request.json" | tr -d '\000\n')"
  ID="$(printf '%s' "$text" | sed -n 's/.*"id": *"\([0-9a-f-]\{36\}\)".*/\1/p')"
  VERSION="$(printf '%s' "$text" | sed -n 's/.*"version": *"\([0-9.]\{5,20\}\)".*/\1/p')"
  at="$(printf '%s' "$text" | sed -n 's/.*"at": *\([0-9]\{13\}\)[^0-9].*/\1/p')"
  if ! is_version "$VERSION"; then VERSION=""; die "The request did not name a version."; fi
  if [[ "$text" == *'"clouds"'* ]]; then
    CLOUDS="$(printf '%s' "$text" | sed -n 's/.*"clouds": *"\([a-z,]\{3,20\}\)" *[,}].*/\1/p')"
    if ! is_clouds "$CLOUDS"; then CLOUDS=""; die "The request named clouds that this server does not know."; fi
  fi
  now="$(date +%s)"
  if [ -z "$at" ] || [ $((now - at / 1000)) -gt 3600 ] || [ $((at / 1000 - now)) -gt 300 ]; then die "The request is too old. Press the button again."; fi
}

# ---------- download ----------
fetch() { curl -fsSL --proto "=${DOWNLOADS%%:*}" --proto-redir "=${DOWNLOADS%%:*}" --retry 3 --connect-timeout 20 -m "$3" --max-filesize 300000000 -o "$2" "$1"; }
newest_version() {
  local url
  url="$(curl -fsS --connect-timeout 20 -m 60 -o /dev/null -w '%{redirect_url}' "$DOWNLOADS/latest")" || return 1
  printf '%s' "${url##*/tag/v}"
}

# ---------- replacing the files ----------
# Settings, certificates and saved work are not in a release, so they are never touched.
NEW_ENTRIES=() OLD_ENTRIES=()
swap_in() { # new folder, target folder, name for the old copies
  local entry name
  mkdir -p "$WORK/old/$3"
  for entry in "$1"/* "$1"/.[!.]*; do
    [ -e "$entry" ] || continue
    name="${entry##*/}"
    case "$3/$name" in root/app|root/.git|app/.env|app/.install-state|app/Caddyfile|app/certs|app/update-trigger|app/node_modules|app/.data) continue ;; esac
    if [ -e "$2/$name" ]; then mv -T -- "$2/$name" "$WORK/old/$3/$name"; OLD_ENTRIES+=("$3/$name"); fi
    NEW_ENTRIES+=("$2/$name")
    mv -T -- "$entry" "$2/$name"
  done
}
swap_back() {
  local entry
  for entry in "${NEW_ENTRIES[@]}"; do rm -rf -- "$entry"; done
  for entry in ${OLD_ENTRIES[@]+"${OLD_ENTRIES[@]}"}; do
    case "$entry" in root/*) mv -T -- "$WORK/old/$entry" "$ROOT/${entry#root/}" ;; app/*) mv -T -- "$WORK/old/$entry" "$APP_DIR/${entry#app/}" ;; esac
  done
  SWAPPED=0
}
# install.sh writes the chosen clouds here, so a failed try must not leave its choice behind.
save_state() { if [ -f "$APP_DIR/.install-state" ]; then cp -p -- "$APP_DIR/.install-state" "$WORK/install-state"; fi; }
restore_state() { if [ -f "$WORK/install-state" ]; then cp -p -- "$WORK/install-state" "$APP_DIR/.install-state"; fi; }

run_install() { # percent to start from, percent to end at, extra options...
  local to="$2" pid line percent="$1" before
  shift 2
  before="$(wc -l < "$LOG")"
  ( cd "$APP_DIR" && exec bash ./install.sh --keep-settings --no-install-deps "$@" ) </dev/null >> "$LOG" 2>&1 9>&- &
  pid=$!
  while kill -0 "$pid" 2>/dev/null; do
    sleep 3
    line="$(tail -n "+$((before + 1))" "$LOG" | sed -n 's/^==> //p' | tail -n 1)"
    if [ "$percent" -lt "$to" ]; then percent=$((percent + 1)); fi
    case "$line" in Waiting*) percent="$to" ;; esac
    # Written again every few seconds, so the web page can tell a slow build from a stopped one.
    progress running "$percent" "${line:-Starting the installer}"
  done
  wait "$pid"
}

# If anything unexpected happens after the files were replaced, put the old ones back.
on_exit() {
  local code=$?
  trap - EXIT
  if [ -n "$WORK" ]; then restore_state; fi
  if [ "$SWAPPED" -eq 1 ]; then swap_back; if [ -n "$VERSION" ]; then progress failed "$LAST_PERCENT" "The update stopped unexpectedly. The files of version $OLD were put back." true; fi
  elif [ "$code" -ne 0 ] && [ -n "$VERSION" ] && [ -n "$APP_DIR" ]; then progress failed "$LAST_PERCENT" "The update stopped unexpectedly. Nothing was changed."; fi
  cleanup
  exit "$code"
}

# ---------- start ----------
need() { [ "$2" -ge 2 ] || { echo "$1 needs a value." >&2; exit 2; }; }
while [ $# -gt 0 ]; do
  case "$1" in
    --request)  MODE=request; shift ;;
    --announce) MODE=announce; shift ;;
    --latest)   MODE=latest; shift ;;
    --version)  need "$1" $#; MODE=version; VERSION="${2#v}"; shift 2 ;;
    --from)     need "$1" $#; MODE=from; FROM="$(realpath -- "$2")"; shift 2 ;;
    --clouds)   need "$1" $#; CLOUDS="$2"; is_clouds "$CLOUDS" || { echo "--clouds must be one of: aws   aws,azure   aws,gcp   aws,oci   aws,azure,gcp   aws,azure,oci   aws,gcp,oci   aws,azure,gcp,oci" >&2; exit 2; }; shift 2 ;;
    --images)   need "$1" $#; IMAGES="$(realpath -- "$2")"; shift 2 ;;
    --verify)   need "$1" $#; MODE=verify; FROM="$(realpath -- "$2")"; shift 2 ;;
    --app)      need "$1" $#; APP_DIR="$(realpath -- "$2")"; shift 2 ;;
    -h|--help)  usage; exit 0 ;;
    *) echo "Unknown option: $1. See --help." >&2; exit 2 ;;
  esac
done

if [ -z "$MODE" ]; then if [ -n "$CLOUDS" ]; then MODE=clouds; else MODE=latest; fi; fi

version_in() { # the one release in a folder
  local f=("$1"/cloud-simulator-[0-9]*.tar.gz) v
  [ "${#f[@]}" -eq 1 ] && [ -f "${f[0]}" ] || return 1
  v="${f[0]##*/cloud-simulator-}"; printf '%s' "${v%.tar.gz}"
}
if [ "$MODE" = verify ]; then
  if ! VERSION="$(version_in "$FROM")" || ! is_version "$VERSION"; then echo "$FROM must hold one cloud-simulator-<version>.tar.gz." >&2; exit 1; fi
  if verify_release "$FROM" "$VERSION"; then echo "Release $VERSION: signature and checksum are valid."; exit 0; fi
  echo "$PROBLEM Do not install it." >&2; exit 1
fi

[ "$(id -u)" -eq 0 ] || { echo "Run this as root: sudo cloud-simulator-update" >&2; exit 1; }
[ -n "$APP_DIR" ] || APP_DIR="$(sed -n 's/^APP_DIR=//p' "$CONF" 2>/dev/null | head -n 1)"
[ -n "$APP_DIR" ] && [ -f "$APP_DIR/install.sh" ] && [ -f "$APP_DIR/docker-compose.yml" ] || { APP_DIR=""; echo "Cloud Simulator was not found. Name its app folder with --app <folder>." >&2; exit 1; }
TRIGGER="$APP_DIR/update-trigger"
ROOT="$(dirname "$APP_DIR")"
if [ "$MODE" = announce ]; then
  put host.json "{\"installed\":true,\"clouds\":true,\"version\":\"$(installed_version)\"}"; exit 0
fi

exec 9> /run/cloud-simulator-update.lock
flock -w 3600 9 || { echo "Another update is still running." >&2; exit 1; }
touch "$LOG"; chmod 600 "$LOG"
OLD="$(installed_version)"
is_version "$OLD" || { echo "The installed version could not be read from $APP_DIR/package.json." >&2; exit 1; }
OLD_CLOUDS="$(installed_clouds)"
# Inside the app folder, so files keep their SELinux type and are swapped in one move.
WORK="$(mktemp -d "$APP_DIR/.update-work.XXXXXX")"
trap on_exit EXIT
trap 'exit 1' INT TERM

case "$MODE" in
  request) read_request ;;
  clouds)  VERSION="$OLD" ;;
  latest)  VERSION="$(newest_version)" || { VERSION=""; die "Could not reach GitHub to find the newest release."; }
           if ! is_version "$VERSION"; then VERSION=""; die "No release has been published yet."; fi ;;
  from)    if ! VERSION="$(version_in "$FROM")"; then VERSION=""; die "$FROM must hold one cloud-simulator-<version>.tar.gz with SHA256SUMS and SHA256SUMS.sig."; fi ;;
esac
if ! is_version "$VERSION"; then VERSION=""; die "That is not a version number."; fi
EXTRA=(); [ -z "$IMAGES" ] || EXTRA=(--load "$IMAGES")
[ -z "$CLOUDS" ] || EXTRA+=(--clouds "$CLOUDS")
save_state

# ---------- same version, other clouds ----------
if [ -n "$CLOUDS" ] && [ "$VERSION" = "$OLD" ]; then
  [ "$CLOUDS" != "$OLD_CLOUDS" ] || die "These clouds are installed already: $(cloud_names "$CLOUDS")."
  step 5 "Changing the clouds to $(cloud_names "$CLOUDS")"
  log "Running install.sh for this change. Its output is in $LOG"
  if run_install 10 95 "${EXTRA[@]}"; then
    save_state   # so on_exit keeps the new choice
    log "Installed clouds: $(cloud_names "$CLOUDS")."
    progress "done" 100 "Installed clouds: $(cloud_names "$CLOUDS")."
    exit 0
  fi
  log "install.sh failed. The end of its output:"; tail -n 30 "$LOG" >&2 || true
  step 96 "The change did not work. Going back to $(cloud_names "$OLD_CLOUDS")"
  restore_state
  # The image for the old choice has its own name, so this needs no internet and no build.
  if run_install 96 99 --clouds "$OLD_CLOUDS" --no-build; then die "The clouds could not be changed." "The server is running with $(cloud_names "$OLD_CLOUDS") again. Adding a cloud needs internet access and free disk space. The log is /var/log/cloud-simulator-update.log on the server." true
  else die "The clouds could not be changed." "The old choice, $(cloud_names "$OLD_CLOUDS"), was put back but did not start. The log is /var/log/cloud-simulator-update.log on the server." true; fi
fi

if ! newer "$VERSION" "$OLD"; then
  if [ "$MODE" = latest ]; then log "Version $OLD is installed and is the newest."; VERSION=""; exit 0; fi
  die "Version $VERSION is not newer than $OLD, which is installed."
fi

mkdir -p "$WORK/release" "$WORK/new"
if [ "$MODE" = from ]; then
  step 5 "Copying version $VERSION"
  for f in SHA256SUMS SHA256SUMS.sig "cloud-simulator-$VERSION.tar.gz"; do cp -- "$FROM/$f" "$WORK/release/" || die "$f is missing in $FROM."; done
else
  step 5 "Downloading version $VERSION"
  for f in SHA256SUMS SHA256SUMS.sig "cloud-simulator-$VERSION.tar.gz"; do
    fetch "$DOWNLOADS/download/v$VERSION/$f" "$WORK/release/$f" 900 || die "Could not download $f from GitHub."
  done
fi
step 15 "Checking the signature and checksum"
PROBLEM=""
verify_release "$WORK/release" "$VERSION" || die "$PROBLEM"

step 20 "Unpacking version $VERSION"
tar -xzf "$WORK/release/cloud-simulator-$VERSION.tar.gz" -C "$WORK/new" --no-same-owner || die "The release could not be unpacked."
NEW="$WORK/new/cloud-simulator-$VERSION"
if [ ! -f "$NEW/app/install.sh" ] || [ "$(tr -d ' \n' < "$NEW/VERSION" 2>/dev/null)" != "$VERSION" ]; then die "The release does not contain version $VERSION."; fi
chown -R --reference="$APP_DIR" "$NEW"

step 25 "Saving a copy of version $OLD"
mkdir -p "$BACKUPS"; chmod 700 "$BACKUPS"
tar -C "$APP_DIR" --exclude=./node_modules --exclude=./.data --exclude=./update-trigger --exclude='./.update-*' --exclude='*.tar.gz' -czf "$BACKUPS/app-$OLD.tar.gz" . || die "Could not save a copy in $BACKUPS. Is the disk full?"

step 30 "Replacing the files"
SWAPPED=1
if [ -f "$ROOT/VERSION" ] && [ "${APP_DIR##*/}" = app ]; then swap_in "$NEW" "$ROOT" root; fi
swap_in "$NEW/app" "$APP_DIR" app

log "Running install.sh. Its output is in $LOG"
if run_install 35 95 ${EXTRA[@]+"${EXTRA[@]}"}; then
  SWAPPED=0
  save_state   # so on_exit keeps the new settings
  # The images of the old version are not needed any more. This frees disk space, and may fail harmlessly.
  docker image rm "cloud-packet-tracer-web:$OLD" "cloud-packet-tracer-web:$OLD-azure" "cloud-packet-tracer-web:$OLD-gcp" "cloud-packet-tracer-web:$OLD-azure-gcp" "cloud-packet-tracer-web:$OLD-oci" "cloud-packet-tracer-web:$OLD-azure-oci" "cloud-packet-tracer-web:$OLD-gcp-oci" "cloud-packet-tracer-web:$OLD-azure-gcp-oci" >/dev/null 2>&1 || true
  log "Version $VERSION is running."
  progress "done" 100 "Version $VERSION is installed$([ -z "$CLOUDS" ] || printf ' with %s' "$(cloud_names "$CLOUDS")")."
else
  log "install.sh failed. The end of its output:"; tail -n 30 "$LOG" >&2 || true
  step 96 "Version $VERSION did not start. Putting version $OLD back"
  swap_back
  restore_state
  # The old images are still here, so this needs no internet and no build.
  if run_install 96 99 --clouds "$OLD_CLOUDS" --no-build; then die "Version $VERSION did not start." "Version $OLD was put back and is running. The log is /var/log/cloud-simulator-update.log on the server." true
  else die "Version $VERSION did not start." "Version $OLD was put back, but it did not start either. The log is /var/log/cloud-simulator-update.log on the server." true; fi
fi
