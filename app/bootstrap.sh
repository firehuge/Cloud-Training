#!/usr/bin/env bash
# Installs Cloud Simulator on a new Ubuntu, Debian, Fedora, RHEL, Rocky Linux or AlmaLinux server.
#
#   curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash
#   curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash -s -- --clouds aws,azure,gcp
#
# It downloads the project to /opt/cloud-simulator and runs app/install.sh, which installs Docker and everything
# else that is missing. Run it again to update: settings and saved work are kept.
set -euo pipefail
umask 022

REPO_URL="https://github.com/firehuge/Cloud-Training.git"

usage() {
  cat <<'EOF'
Cloud Simulator: one-line install for a new Linux server

  curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash -s -- [options]

  --dir <folder>     Where to install (default /opt/cloud-simulator)
  --ref <name>       Branch or tag to install (default main)
  --help             This text

Every other option goes to install.sh, for example:
  --clouds aws,azure,gcp   --password 'choose-a-password'   --domain cloudsim.corp.local
  --cert <file> --key <file>   --http-port none   --concurrency 4   --no-docker-sock
EOF
}
say()  { printf '\n==> %s\n' "$*"; }
note() { printf '    %s\n' "$*"; }
fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# Everything is in one function, so a download that stops half way runs nothing.
main() {
  local dir=/opt/cloud-simulator ref=main args=()
  while [ $# -gt 0 ]; do
    case "$1" in
      --dir|--ref|--cert|--key|--load) [ $# -ge 2 ] || fail "$1 needs a value." ;;
    esac
    case "$1" in
      -h|--help) usage; return 0 ;;
      --dir) dir="$2"; shift 2 ;;
      --dir=*) dir="${1#*=}"; shift ;;
      --ref) ref="$2"; shift 2 ;;
      --ref=*) ref="${1#*=}"; shift ;;
      # install.sh runs in another folder, so these need a full path.
      --cert|--key|--load) args+=("$1" "$(realpath -m -- "$2")"); shift 2 ;;
      --cert=*|--key=*|--load=*) args+=("${1%%=*}" "$(realpath -m -- "${1#*=}")"); shift ;;
      *) args+=("$1"); shift ;;
    esac
  done
  [ "$(uname -s)" = Linux ] || fail "Cloud Simulator installs on Linux servers only."
  [ "$(id -u)" -eq 0 ] || fail "Run this as root: put sudo before bash, as in the command in the README."
  [[ "$dir" =~ ^/[A-Za-z0-9._/-]+$ ]] || fail "--dir must be a full path with only letters, digits, dots, dashes and slashes."
  [[ "$ref" =~ ^[A-Za-z0-9][A-Za-z0-9._/-]*$ ]] || fail "--ref is not a branch or tag name."

  if ! command -v git >/dev/null 2>&1 || ! command -v curl >/dev/null 2>&1; then
    say "Installing git and curl"
    if command -v apt-get >/dev/null 2>&1; then
      apt-get -o DPkg::Lock::Timeout=300 update -qq </dev/null
      DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=300 install -y --no-install-recommends git curl ca-certificates </dev/null
    elif command -v dnf >/dev/null 2>&1; then
      if command -v curl >/dev/null 2>&1; then dnf install -y git-core ca-certificates </dev/null; else dnf install -y git-core curl ca-certificates </dev/null; fi
    else fail "This works on Ubuntu, Debian, Fedora, RHEL, Rocky Linux and AlmaLinux. Install git and curl first on other systems."; fi
  fi

  local git=(git -c "safe.directory=$dir" -C "$dir")
  if [ -d "$dir" ] && [ -n "$(ls -A "$dir")" ]; then
    [ -f "$dir/app/install.sh" ] && [ -f "$dir/app/docker-compose.yml" ] || fail "$dir is not empty and is not a Cloud Simulator install. Pick another folder with --dir."
    say "Updating $dir"
    if [ ! -d "$dir/.git" ]; then "${git[@]}" init -q; fi
  else
    say "Downloading Cloud Simulator to $dir"
    mkdir -p "$dir"
    "${git[@]}" init -q
  fi
  "${git[@]}" remote set-url origin "$REPO_URL" 2>/dev/null || "${git[@]}" remote add origin "$REPO_URL"
  "${git[@]}" fetch -q --depth 1 origin "$ref" </dev/null || fail "Could not download $ref from $REPO_URL. Does this server reach github.com?"
  # Someone may have edited files here. Keep a copy before they are replaced.
  if "${git[@]}" rev-parse -q --verify HEAD >/dev/null && ! "${git[@]}" diff --quiet HEAD --; then
    local patch
    mkdir -p /var/backups; patch="/var/backups/cloud-simulator-changes-$(date +%Y%m%d-%H%M%S).patch"
    "${git[@]}" diff --binary HEAD -- > "$patch"
    note "Files here were different from the last download. A copy of the differences is in $patch"
  fi
  # .env, .install-state, Caddyfile, certs and update-trigger are ignored by git, so this does not touch them.
  "${git[@]}" reset -q --hard FETCH_HEAD
  note "Version $(cat "$dir/VERSION" 2>/dev/null || echo unknown)"

  if [ -f "$dir/app/.install-state" ]; then args=(--keep-settings ${args[@]+"${args[@]}"}); fi
  cd "$dir/app"
  exec bash ./install.sh --install-deps ${args[@]+"${args[@]}"} </dev/null
}

main "$@"
