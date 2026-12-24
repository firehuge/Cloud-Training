#!/usr/bin/env bash
# Installs or updates Cloud Simulator on the Ubuntu server. Safe to run again at any time.
#
#   ./deploy-ubuntu.sh          get the latest code from GitHub into ~/cloud-simulators, then start it
#   ./deploy-ubuntu.sh --here   start the copy this script is in (no GitHub access needed)
#
# It uses port 8088 for the web page and 4566 (this server only) for LocalStack.
# For the recommended HTTPS-on-443 setup, use ./install.sh instead.
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/firehuge/Cloud-Training.git}"
BRANCH="${BRANCH:-main}"
TARGET="${TARGET:-$HOME/cloud-simulators}"
LAN_IP="${LAN_IP:-$(hostname -I 2>/dev/null | awk '{print $1}')}"
LAN_IP="${LAN_IP:-<server-ip>}"

say()  { printf '\n==> %s\n' "$*"; }
fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# ---------- checks ----------
command -v docker >/dev/null || fail "Docker is not installed."
docker info >/dev/null 2>&1 || fail "This user cannot talk to Docker. Try: sudo usermod -aG docker $USER, then log in again."
docker compose version >/dev/null 2>&1 || fail "The Docker Compose plugin is missing."
command -v curl >/dev/null || fail "curl is not installed."

# ---------- code ----------
if [ "${1:-}" = "--here" ]; then
  APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
  say "Using the copy in $APP_DIR"
elif [ -n "${1:-}" ]; then
  fail "Unknown option $1. Use --here or no option."
else
  command -v git >/dev/null || fail "git is not installed."
  if [ -d "$TARGET/.git" ]; then
    say "Updating $TARGET"
    git -C "$TARGET" fetch --depth 1 origin "$BRANCH"
    [ -z "$(git -C "$TARGET" status --porcelain --untracked-files=no)" ] || fail "$TARGET has local edits. Commit or undo them first, so that nothing of yours is overwritten."
    git -C "$TARGET" checkout -q -B "$BRANCH" FETCH_HEAD
  elif [ -e "$TARGET" ] && [ -n "$(ls -A "$TARGET" 2>/dev/null)" ]; then
    fail "$TARGET exists but is not a git checkout. Move it away, or set TARGET to another folder."
  else
    say "Downloading the code to $TARGET"
    GIT_TERMINAL_PROMPT=0 git clone --depth 1 --branch "$BRANCH" "$REPO_URL" "$TARGET" \
      || fail "Could not clone $REPO_URL. If the clone fails, sign in on this server first (gh auth login), or copy the app folder here and run this script with --here."
  fi
  APP_DIR="$TARGET/app"
fi
[ -f "$APP_DIR/docker-compose.yml" ] || fail "No docker-compose.yml in $APP_DIR."
cd "$APP_DIR"

setting() { # value from the environment, then .env, then the default
  local v="${!1:-}"
  [ -n "$v" ] || v="$(sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1)"
  printf '%s' "${v:-$2}"
}
PORT="$(setting WEB_PORT 8088)"
case "$PORT" in 80|443) fail "This script serves plain HTTP on a custom port. For HTTPS on 443, use ./install.sh instead." ;; esac

# ---------- ports ----------
busy() { ss -ltnH "sport = :$1" 2>/dev/null | grep -q .; }
if [ -z "$(docker compose ps -q web 2>/dev/null)" ] && busy "$PORT"; then fail "Port $PORT is used by something else. Set WEB_PORT in $APP_DIR/.env."; fi
if [ -z "$(docker compose ps -q localstack 2>/dev/null)" ] && busy 4566; then fail "Port 4566 is used by something else. Is another LocalStack running?"; fi

if command -v ufw >/dev/null && sudo -n ufw status 2>/dev/null | grep -q '^Status: active'; then
  if sudo -n ufw status | grep -qE "^$PORT/tcp +ALLOW"; then say "Firewall already allows $PORT/tcp"; else
    say "Opening $PORT/tcp in the firewall"; sudo -n ufw allow "$PORT/tcp" comment 'Cloud Simulator'; fi
fi

# ---------- start ----------
say "Building and starting (the first time takes a few minutes)"
docker compose up -d --build --remove-orphans

say "Waiting for the web page"
for _ in $(seq 1 60); do
  if curl -fsS -m 3 "http://127.0.0.1:$PORT/healthz" >/dev/null 2>&1; then
    docker compose ps
    printf '\nCloud Simulator is running: http://%s:%s\n' "$LAN_IP" "$PORT"
    echo "The simulated AWS engines can take another minute. The dot at the top of the page turns green when they are ready."
    exit 0
  fi
  sleep 2
done
docker compose logs --tail 40 web
fail "The web page did not come up. The log above says why."
