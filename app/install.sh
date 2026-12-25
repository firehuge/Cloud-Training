#!/usr/bin/env bash
# Cloud Simulator installer for a new server (Ubuntu, Debian, Fedora, RHEL, Rocky Linux and AlmaLinux).
#
#   ./install.sh                     HTTPS on port 443 with Caddy's automatic internal certificate
#   ./install.sh --help              every option and more examples
#
# It writes .env and Caddyfile in this folder, starts the Docker Compose stack, and checks
# that the web page answers. Run as root, it first installs Docker and anything else that is missing.
# Run it again at any time to change settings or update.
# The older deploy-ubuntu.sh script (plain HTTP on port 8088) is separate and not changed.
set -euo pipefail
umask 022   # the containers read these files as another user

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$APP_DIR"

TLS=1 TLS_MODE="" DOMAIN="" CERT="" KEY=""
HTTPS_PORT="" HTTP_PORT="" HTTP_PORT_SET=0 NO_TLS_PORT=""
PASSWORD="" PASSWORD_SET=0 ADMIN_PW="" ADMIN_PW_SET=0 CONCURRENCY="" IDLE="" NO_SOCK=0
CLOUDS="" KEEP=0 DEPS=auto UPDATER=1
BUNDLE="" LOAD="" UNINSTALL=0 PURGE=0 NO_BUILD=0

say()  { printf '\n==> %s\n' "$*"; }
note() { printf '    %s\n' "$*"; }
warn() { printf '\nWARNING: %s\n' "$*" >&2; }
fail() { printf '\nERROR: %s\n' "$*" >&2; exit 1; }

# shellcheck source=lib/host-setup.sh
. "$APP_DIR/lib/host-setup.sh"

usage() {
  cat <<'EOF'
Cloud Simulator installer

Usage: ./install.sh [options]

By default it serves Cloud Simulator over HTTPS on port 443, and redirects plain
HTTP on port 80 to HTTPS. Caddy makes its own internal certificate, so no internet
is needed once the container images are on the server. Browsers show a certificate
warning for that internal certificate until you trust Caddy's root certificate or
use your own certificate.

Clouds
  --clouds <list>              Which clouds to simulate: aws (always), and azure, gcp and oci if you add them,
                               for example aws,azure or aws,azure,gcp. Each one adds a small container
                               and makes the web image larger (its CLI and Terraform provider).
                               The choice is remembered. --clouds aws turns the others off again.
  --all-clouds                 Every cloud this version supports. Same as --clouds aws,azure,gcp,oci today.

TLS modes
  (default)                    Internal certificate from Caddy (tls internal), for a LAN or
                               internal server. Works for the server IP and its host name.
  --domain <name>              Host name people will use, for example cloudsim.corp.local.
                               Added to the internal certificate, or the name for Let's Encrypt.
  --cert <file> --key <file>   Use your own (for example corporate) certificate and private key.
  --letsencrypt                Get a free Let's Encrypt certificate for --domain. Needs a public
                               DNS name that points to this server, and ports 80 and 443 open
                               to the internet.

Ports
  --https-port <port>          HTTPS port (default 443).
  --http-port <port|none>      HTTP port that redirects to HTTPS (default 80). Use "none" to
                               not open an HTTP port. When --https-port is not 443 and you do
                               not give --http-port, no HTTP port is opened.
  --no-tls                     Plain HTTP only, no Caddy.
  --port <port>                HTTP port for --no-tls (default 8088).

Settings
  --password <pass>            Ask for this password in the browser (any user name works).
                               Use --password "" to remove the password.
  --admin-password <pass>      Password for the Admin dashboard (server status, pause,
                               resume and delete workspaces). Without it, APP_PASSWORD
                               opens the dashboard; with neither, the dashboard is off.
                               Use --admin-password "" to remove it.
  --concurrency <n>            Terraform runs at the same time (default 2, about 0.5 GB each).
  --idle-timeout <minutes>     Pause a sandbox after this many minutes without activity (default 30).
                               Its simulated resources are saved and freed, and restored when the
                               trainee comes back. 0 turns auto-pause off. Other values: 5 to 1440.
  --no-docker-sock             Do not mount /var/run/docker.sock into LocalStack. Only running
                               Lambda functions on LocalStack stops working.

Server setup
  --install-deps               Install Docker, Compose and other missing tools first (Ubuntu, Debian, Fedora,
                               RHEL, Rocky Linux, AlmaLinux). This is automatic when you run it as root.
  --no-install-deps            Never install packages. Stop when something is missing.
  --keep-settings              Start from the choices of the last run: certificate, host name, ports.
                               Options you add still win. Updates use this.
  --no-build                   Start the container images that are already on this server, without building.
  --no-updater                 Do not install the service behind Install update in the web page.
                               It is installed when you run this as root on a system with systemd.

Air-gapped / restricted networks
  --bundle <out.tar.gz>        On an internet-connected computer: build and download every
                               image, then save the images and this folder into one file.
  --load <bundle.tar.gz>       On the offline server: load the images from the bundle and
                               install without building or downloading anything.

Remove
  --uninstall                  Stop and remove the containers. Trainee data is kept.
  --purge                      With --uninstall: also delete trainee data and certificates.

Examples
  ./install.sh
  ./install.sh --clouds aws,azure,gcp,oci
  ./install.sh --domain cloudsim.corp.local --password 'choose-a-password'
  ./install.sh --cert /etc/pki/cloudsim.crt --key /etc/pki/cloudsim.key --no-docker-sock
  ./install.sh --domain cloudsim.example.com --letsencrypt
  ./install.sh --https-port 8443                 (ports 80 and 443 are used by something else)
  ./install.sh --no-tls --port 8088
  ./install.sh --bundle cloud-simulator-bundle.tar.gz              (add --clouds aws,azure,gcp,oci to include them)
  ./install.sh --load cloud-simulator-bundle.tar.gz --password 'choose-a-password'
  ./install.sh --uninstall
EOF
}

need_arg() { [ "$2" -ge 2 ] || fail "$1 needs a value. See ./install.sh --help"; }

while [ $# -gt 0 ]; do
  case "$1" in
    --domain)        need_arg "$1" $#; DOMAIN="$2"; shift 2 ;;
    --domain=*)      DOMAIN="${1#*=}"; shift ;;
    --cert)          need_arg "$1" $#; CERT="$2"; shift 2 ;;
    --cert=*)        CERT="${1#*=}"; shift ;;
    --key)           need_arg "$1" $#; KEY="$2"; shift 2 ;;
    --key=*)         KEY="${1#*=}"; shift ;;
    --letsencrypt)   TLS_MODE=letsencrypt; shift ;;
    --https-port)    need_arg "$1" $#; HTTPS_PORT="$2"; shift 2 ;;
    --https-port=*)  HTTPS_PORT="${1#*=}"; shift ;;
    --http-port)     need_arg "$1" $#; HTTP_PORT="$2"; HTTP_PORT_SET=1; shift 2 ;;
    --http-port=*)   HTTP_PORT="${1#*=}"; HTTP_PORT_SET=1; shift ;;
    --no-tls)        TLS=0; shift ;;
    --port)          need_arg "$1" $#; NO_TLS_PORT="$2"; shift 2 ;;
    --port=*)        NO_TLS_PORT="${1#*=}"; shift ;;
    --password)      need_arg "$1" $#; PASSWORD="$2"; PASSWORD_SET=1; shift 2 ;;
    --password=*)    PASSWORD="${1#*=}"; PASSWORD_SET=1; shift ;;
    --admin-password) need_arg "$1" $#; ADMIN_PW="$2"; ADMIN_PW_SET=1; shift 2 ;;
    --admin-password=*) ADMIN_PW="${1#*=}"; ADMIN_PW_SET=1; shift ;;
    --concurrency)   need_arg "$1" $#; CONCURRENCY="$2"; shift 2 ;;
    --concurrency=*) CONCURRENCY="${1#*=}"; shift ;;
    --idle-timeout)  need_arg "$1" $#; IDLE="$2"; shift 2 ;;
    --idle-timeout=*) IDLE="${1#*=}"; shift ;;
    --no-docker-sock) NO_SOCK=1; shift ;;
    --clouds)        need_arg "$1" $#; CLOUDS="$2"; [ -n "$CLOUDS" ] || fail "--clouds needs a value, for example aws,azure,gcp."; shift 2 ;;
    --clouds=*)      CLOUDS="${1#*=}"; [ -n "$CLOUDS" ] || fail "--clouds needs a value, for example aws,azure,gcp."; shift ;;
    --all-clouds)    CLOUDS="aws,azure,gcp,oci"; shift ;;
    --install-deps)  DEPS=yes; shift ;;
    --no-install-deps) DEPS=no; shift ;;
    --keep-settings) KEEP=1; shift ;;
    --no-build)      NO_BUILD=1; shift ;;
    --no-updater)    UPDATER=0; shift ;;
    --bundle)        need_arg "$1" $#; BUNDLE="$2"; shift 2 ;;
    --bundle=*)      BUNDLE="${1#*=}"; shift ;;
    --load)          need_arg "$1" $#; LOAD="$2"; shift 2 ;;
    --load=*)        LOAD="${1#*=}"; shift ;;
    --uninstall)     UNINSTALL=1; shift ;;
    --purge)         PURGE=1; shift ;;
    -h|--help)       usage; exit 0 ;;
    *) fail "Unknown option: $1. See ./install.sh --help" ;;
  esac
done

[ -f docker-compose.yml ] || fail "docker-compose.yml is not in $APP_DIR. Run install.sh from the app folder."

is_port() { [[ "$1" =~ ^[0-9]+$ ]] && [ "$1" -ge 1 ] && [ "$1" -le 65535 ]; }

# ---------- existing settings ----------
stateget() { sed -n "s/^$1=//p" .install-state 2>/dev/null | tail -n 1 || true; }
envget() { # last value of KEY in .env, without surrounding quotes
  local v
  v="$(sed -n "s/^$1=//p" .env 2>/dev/null | tail -n 1 || true)"
  case "$v" in
    \"*\") v="${v#\"}"; v="${v%\"}" ;;
    \'*\') v="${v#\'}"; v="${v%\'}" ;;
  esac
  printf '%s' "$v"
}

if [ "$KEEP" -eq 1 ] && [ -f .install-state ]; then
  if [ "$(stateget TLS)" = 0 ]; then
    [ -n "$DOMAIN$CERT$KEY$HTTPS_PORT$HTTP_PORT$TLS_MODE" ] || TLS=0
  elif [ "$TLS" -eq 1 ]; then
    [ -n "$DOMAIN" ] || DOMAIN="$(stateget DOMAIN)"
    if [ -z "$TLS_MODE$CERT$KEY" ]; then
      case "$(stateget TLS_MODE)" in
        letsencrypt) TLS_MODE=letsencrypt ;;
        custom) CERT=certs/cert.pem KEY=certs/key.pem ;;
      esac
    fi
    if [ -z "$HTTPS_PORT" ]; then
      HTTPS_PORT="$(stateget HTTPS_PORT)"
      if [ "$HTTP_PORT_SET" -eq 0 ]; then HTTP_PORT="$(stateget HTTP_PORT)"; HTTP_PORT_SET=1; fi
    fi
  fi
fi
if [ "$KEEP" -eq 1 ] && [ "$(stateget UPDATER)" = 0 ]; then UPDATER=0; fi

# ---------- clouds ----------
# Order: the option, then the choice from an earlier run, then what an offline bundle was made with, then AWS only.
[ -n "$CLOUDS" ] || CLOUDS="$(stateget CLOUDS)"
[ -n "$CLOUDS" ] || CLOUDS="$(cat .bundle-clouds 2>/dev/null || true)"
AZURE=0 GCP=0 OCI=0
for c in $(printf '%s' "${CLOUDS:-aws}" | tr 'A-Z,' 'a-z '); do
  case "$c" in
    aws) ;;
    azure) AZURE=1 ;;
    gcp) GCP=1 ;;
    oci) OCI=1 ;;
    *) fail "--clouds does not know \"$c\". Use a list of aws, azure, gcp and oci, for example aws,azure,gcp,oci." ;;
  esac
done
CLOUDS=aws   # the AWS engines are always part of the app
[ "$AZURE" -eq 0 ] || CLOUDS=$CLOUDS,azure
[ "$GCP" -eq 0 ] || CLOUDS=$CLOUDS,gcp
[ "$OCI" -eq 0 ] || CLOUDS=$CLOUDS,oci

# ---------- prerequisites ----------
check_docker() {
  command -v docker >/dev/null 2>&1 || fail "Docker is not installed. Run this again as root (sudo ./install.sh) to install it, or see https://docs.docker.com/engine/install/"
  ! is_podman || fail "The docker command on this server is Podman. Run this again as root (sudo ./install.sh) to replace it with Docker Engine."
  docker info >/dev/null 2>&1 || fail "Cannot talk to Docker. Is the Docker service running (sudo systemctl enable --now docker)? If it is, add your user to the docker group: sudo usermod -aG docker \"${USER:-$(id -un)}\" and log in again."
  compose_ok || fail "Docker Compose 2.24 or newer is needed. Run this again as root (sudo ./install.sh) to install it, or install docker-compose-plugin."
  command -v curl >/dev/null 2>&1 || fail "curl is not installed. Install it with your package manager (apt install curl / dnf install curl)."
}

ready_host() {
  if [ "$UNINSTALL" -eq 0 ] && { [ "$DEPS" = yes ] || { [ "$DEPS" = auto ] && [ "$(id -u)" -eq 0 ]; }; }; then prepare_host; fi
  check_docker
}

image_of() { sed -n 's/^ *image: *//p' "$1" | grep -m1 "$2"; }
WEB_IMAGE="$(image_of docker-compose.yml web)"
IMAGES=(localstack/localstack:4.14.0 motoserver/moto:5.2.7)
BUILD_FILES=(-f docker-compose.yml)
if [ "$AZURE" -eq 1 ]; then
  WEB_IMAGE="$(image_of docker-compose.azure.yml web)"
  IMAGES+=("$(image_of docker-compose.azure.yml floci)")
  BUILD_FILES+=(-f docker-compose.azure.yml)
fi
if [ "$GCP" -eq 1 ]; then
  WEB_IMAGE="$(image_of docker-compose.gcp.yml web)"
  IMAGES+=("$(image_of docker-compose.gcp.yml floci)")
  BUILD_FILES+=(-f docker-compose.gcp.yml)
fi
if [ "$OCI" -eq 1 ]; then
  WEB_IMAGE="$(image_of docker-compose.oci.yml web)"
  IMAGES+=("$(image_of docker-compose.oci.yml floci)")
  BUILD_FILES+=(-f docker-compose.oci.yml)
fi
# Two or more optional clouds share one web image, named after the clouds in it.
EXTRA=""
[ "$AZURE" -eq 0 ] || EXTRA="$EXTRA-azure"
[ "$GCP" -eq 0 ] || EXTRA="$EXTRA-gcp"
[ "$OCI" -eq 0 ] || EXTRA="$EXTRA-oci"
if [ $((AZURE + GCP + OCI)) -ge 2 ]; then
  EXTRA="${EXTRA#-}"
  WEB_IMAGE="$(image_of "docker-compose.${EXTRA}.yml" web)"
  BUILD_FILES+=(-f "docker-compose.${EXTRA}.yml")
fi

# ---------- bundle (internet-connected computer) ----------
if [ -n "$BUNDLE" ]; then
  ready_host
  case "$BUNDLE" in /*) ;; *) BUNDLE="$PWD/$BUNDLE" ;; esac
  say "Building the web image ($WEB_IMAGE)"
  docker compose "${BUILD_FILES[@]}" build web
  for img in "${IMAGES[@]}" caddy:2-alpine; do
    say "Getting $img"
    docker pull -q "$img" >/dev/null || docker image inspect "$img" >/dev/null 2>&1 || fail "Could not download $img"
  done
  TMP="$(mktemp -d)"
  trap 'rm -rf "$TMP"' EXIT
  mkdir -p "$TMP/cloud-simulator-bundle/app"
  say "Saving the images"
  docker save -o "$TMP/cloud-simulator-bundle/images.tar" "$WEB_IMAGE" "${IMAGES[@]}" caddy:2-alpine
  say "Copying the app folder"
  tar -C "$APP_DIR" --exclude=./node_modules --exclude=./.data --exclude=./.env --exclude=./Caddyfile \
      --exclude=./certs --exclude=./.install-state --exclude=./docker-compose.tls-no-http.yml \
      --exclude='*.tar.gz' --exclude=./test/node_modules --exclude=./update-trigger --exclude='./.update-*' -cf - . \
    | tar -C "$TMP/cloud-simulator-bundle/app" -xf -
  chmod +x "$TMP/cloud-simulator-bundle/app/install.sh"
  echo "$CLOUDS" > "$TMP/cloud-simulator-bundle/app/.bundle-clouds"   # so --load needs no --clouds
  cat > "$TMP/cloud-simulator-bundle/README-BUNDLE.txt" <<'EOF'
Cloud Simulator offline bundle

On the offline server (Docker with the Compose plugin must already be installed):
  tar xzf <this file>
  cd cloud-simulator-bundle/app
  ./install.sh --load ../images.tar

Add options such as --password, --domain, --cert/--key or --no-docker-sock as needed.
You can also pass the .tar.gz itself to --load, from inside an extracted copy of the app folder.
EOF
  tar -C "$TMP" -czf "$BUNDLE" cloud-simulator-bundle
  say "Bundle written: $BUNDLE ($(du -h "$BUNDLE" | cut -f1), clouds: $CLOUDS)"
  note "Copy it to the offline server, then there:"
  note "  tar xzf $(basename "$BUNDLE") && cd cloud-simulator-bundle/app && ./install.sh --load ../images.tar"
  exit 0
fi

ready_host

# ---------- load (offline server) ----------
if [ -n "$LOAD" ]; then
  [ -f "$LOAD" ] || fail "Bundle not found: $LOAD"
  say "Loading container images from $LOAD"
  if tar -tzf "$LOAD" >/dev/null 2>&1; then
    TMP="$(mktemp -d)"
    tar -xzf "$LOAD" -C "$TMP"
    IMG_TAR="$(find "$TMP" -name images.tar -type f | head -n 1)"
    [ -n "$IMG_TAR" ] || { rm -rf "$TMP"; fail "$LOAD does not contain images.tar. Was it made with ./install.sh --bundle?"; }
    docker load -i "$IMG_TAR"
    rm -rf "$TMP"
  else
    docker load -i "$LOAD"   # an images.tar taken out of the bundle
  fi
  NO_BUILD=1
fi

# ---------- updater ----------
# A small root service on the host. The web page only leaves a request for it in update-trigger/.
UPDATER_BIN=/usr/local/sbin/cloud-simulator-update UPDATER_CONF=/etc/cloud-simulator-update.conf UNITS=/etc/systemd/system
own_updater() { [ -f "$UPDATER_CONF" ] && [ "$(sed -n 's/^APP_DIR=//p' "$UPDATER_CONF")" = "$APP_DIR" ]; }
remove_updater() {
  own_updater || return 0
  if [ "$(id -u)" -ne 0 ]; then note "The update service stays. Run this as root to remove it."; return 0; fi
  systemctl disable --now cloud-simulator-update.path >/dev/null 2>&1 || true
  rm -f "$UNITS/cloud-simulator-update.path" "$UNITS/cloud-simulator-update.service" "$UPDATER_BIN" "$UPDATER_CONF" update-trigger/host.json
  systemctl daemon-reload >/dev/null 2>&1 || true
}
install_updater() {
  mkdir -p update-trigger
  [ "$(id -u)" -eq 0 ] || return 0
  chown 1000:1000 update-trigger   # the user in the web container
  if [ "$UPDATER" -eq 0 ]; then remove_updater; return 0; fi
  [ -d /run/systemd/system ] || return 0
  if ! [[ "$APP_DIR" =~ ^/[A-Za-z0-9._/-]+$ ]]; then warn "Install update in the web page needs a folder name without spaces or special characters. Everything else works."; return 0; fi
  # Move it into place: during an update the old copy is still running.
  install -m 0755 -o root -g root updater/cloud-simulator-update.sh "$UPDATER_BIN.new" && mv -f "$UPDATER_BIN.new" "$UPDATER_BIN"
  printf 'APP_DIR=%s\n' "$APP_DIR" > "$UPDATER_CONF"
  sed "s|@APP_DIR@|$APP_DIR|" updater/cloud-simulator-update.path > "$UNITS/cloud-simulator-update.path"
  cp updater/cloud-simulator-update.service "$UNITS/cloud-simulator-update.service"
  chmod 644 "$UPDATER_CONF" "$UNITS/cloud-simulator-update.path" "$UNITS/cloud-simulator-update.service"
  if command -v restorecon >/dev/null 2>&1; then restorecon "$UPDATER_BIN" "$UPDATER_CONF" "$UNITS"/cloud-simulator-update.* 2>/dev/null || true; fi
  "$UPDATER_BIN" --announce
  if systemctl daemon-reload && systemctl enable --quiet cloud-simulator-update.path && systemctl restart cloud-simulator-update.path; then note "Update service installed. Updates can be started from the web page."
  else warn "The update service did not start. Updates still work with: sudo cloud-simulator-update"; fi
}

# ---------- uninstall ----------
ALL_FILES=(-f docker-compose.yml -f docker-compose.tls.yml -f docker-compose.no-sock.yml -f docker-compose.azure.yml -f docker-compose.gcp.yml -f docker-compose.oci.yml -f docker-compose.azure-gcp.yml -f docker-compose.azure-oci.yml -f docker-compose.gcp-oci.yml -f docker-compose.azure-gcp-oci.yml)
[ ! -f docker-compose.tls-no-http.yml ] || ALL_FILES+=(-f docker-compose.tls-no-http.yml)
if [ "$UNINSTALL" -eq 1 ]; then
  say "Stopping and removing Cloud Simulator containers"
  if [ "$PURGE" -eq 1 ]; then
    docker compose "${ALL_FILES[@]}" down -v --remove-orphans
    rm -f .install-state
    note "Trainee data and Caddy certificates were deleted."
  else
    docker compose "${ALL_FILES[@]}" down --remove-orphans
    note "Trainee data was kept. Add --purge to delete it too."
  fi
  remove_updater
  exit 0
fi
[ "$PURGE" -eq 0 ] || fail "--purge only works together with --uninstall."
# Keep the no-Docker-socket choice from an earlier run, unless this is a fresh install folder.
if [ "$NO_SOCK" -eq 0 ] && [ "$(stateget NO_SOCK)" = 1 ]; then NO_SOCK=1; fi

# ---------- work out the settings ----------
if [ "$TLS" -eq 1 ]; then
  [ -z "$NO_TLS_PORT" ] || fail "--port is only for --no-tls. For HTTPS use --https-port."
  [ -z "$CERT" ] || [ -n "$KEY" ] || fail "--cert needs --key as well."
  [ -z "$KEY" ] || [ -n "$CERT" ] || fail "--key needs --cert as well."
  if [ -n "$CERT" ] && [ "$TLS_MODE" = letsencrypt ]; then fail "Use either --cert/--key or --letsencrypt, not both."; fi
  if [ -n "$CERT" ]; then TLS_MODE=custom
  elif [ "$TLS_MODE" = letsencrypt ]; then :
  else TLS_MODE=internal; fi
  if [ -n "$DOMAIN" ]; then [[ "$DOMAIN" =~ ^[A-Za-z0-9.-]+$ ]] || fail "--domain may only contain letters, digits, dots and dashes."; fi
  if [ "$TLS_MODE" = letsencrypt ]; then
    [ -n "$DOMAIN" ] || fail "--letsencrypt needs --domain <public name>, for example --domain cloudsim.example.com --letsencrypt"
    [[ "$DOMAIN" == *.* ]] || fail "--domain $DOMAIN does not look like a public DNS name."
  fi

  [ -n "$HTTPS_PORT" ] || HTTPS_PORT=443
  is_port "$HTTPS_PORT" || fail "--https-port must be a port number from 1 to 65535."
  if [ "$HTTP_PORT_SET" -eq 0 ]; then
    if [ "$HTTPS_PORT" = 443 ]; then HTTP_PORT=80; else HTTP_PORT=none; fi
  fi
  if [ "$HTTP_PORT" != none ]; then
    is_port "$HTTP_PORT" || fail "--http-port must be a port number, or none."
    [ "$HTTP_PORT" != "$HTTPS_PORT" ] || fail "--http-port and --https-port cannot be the same port."
  fi
  if [ "$TLS_MODE" = letsencrypt ] && { [ "$HTTPS_PORT" != 443 ] || [ "$HTTP_PORT" != 80 ]; }; then
    fail "Let's Encrypt needs the standard ports 80 and 443. Use the internal certificate or --cert/--key on other ports."
  fi
  WEB_PORT="$(envget WEB_PORT)"; [ -n "$WEB_PORT" ] || WEB_PORT=8088
  is_port "$WEB_PORT" || WEB_PORT=8088
else
  [ -z "$DOMAIN$CERT$KEY$HTTPS_PORT" ] || fail "--no-tls cannot be combined with TLS options."
  [ "$TLS_MODE" != letsencrypt ] || fail "--no-tls cannot be combined with --letsencrypt."
  [ "$HTTP_PORT_SET" -eq 0 ] || fail "--http-port is for HTTPS mode. For --no-tls use --port."
  [ -n "$NO_TLS_PORT" ] || NO_TLS_PORT="$(envget WEB_PORT)"
  [ -n "$NO_TLS_PORT" ] || NO_TLS_PORT=8088
  is_port "$NO_TLS_PORT" || fail "--port must be a port number from 1 to 65535."
  WEB_PORT="$NO_TLS_PORT"
fi

if [ -n "$CONCURRENCY" ]; then [[ "$CONCURRENCY" =~ ^[1-9][0-9]*$ ]] || fail "--concurrency must be a whole number, 1 or more."; fi
if [ -n "$IDLE" ]; then
  [[ "$IDLE" =~ ^(0|[0-9]+)$ ]] || fail "--idle-timeout must be a whole number of minutes: 0 (off) or 5 to 1440."
  IDLE=$((10#$IDLE))
  if [ "$IDLE" -ne 0 ] && { [ "$IDLE" -lt 5 ] || [ "$IDLE" -gt 1440 ]; }; then fail "--idle-timeout must be a whole number of minutes: 0 (off) or 5 to 1440."; fi
fi

# ---------- certificate files ----------
if [ "$TLS" -eq 1 ] && [ "$TLS_MODE" = custom ]; then
  [ -f "$CERT" ] || fail "Certificate file not found: $CERT"
  [ -f "$KEY" ] || fail "Key file not found: $KEY"
  [ -r "$CERT" ] || fail "Cannot read certificate file: $CERT"
  [ -r "$KEY" ] || fail "Cannot read key file: $KEY"
  if command -v openssl >/dev/null 2>&1; then
    openssl x509 -in "$CERT" -noout >/dev/null 2>&1 || fail "$CERT is not a PEM certificate. If it is DER, convert it: openssl x509 -inform der -in $CERT -out cert.pem"
    if grep -q 'ENCRYPTED' "$KEY"; then fail "$KEY is protected by a passphrase. Caddy needs it without one: openssl pkey -in $KEY -out key.pem"; fi
    openssl pkey -in "$KEY" -noout >/dev/null 2>&1 || fail "$KEY is not a PEM private key."
    c_pub="$(openssl x509 -in "$CERT" -noout -pubkey | openssl pkey -pubin -outform DER 2>/dev/null | sha256sum)"
    k_pub="$(openssl pkey -in "$KEY" -pubout -outform DER 2>/dev/null | sha256sum)"
    [ "$c_pub" = "$k_pub" ] || fail "The certificate $CERT and the key $KEY do not match."
    if ! openssl x509 -in "$CERT" -noout -checkend 0 >/dev/null 2>&1; then warn "The certificate $CERT has expired. Browsers will show an error."; fi
    note "Certificate: $(openssl x509 -in "$CERT" -noout -subject -enddate | tr '\n' ' ')"
  else
    warn "openssl is not installed, so the certificate and key were not checked."
  fi
  mkdir -p certs
  cp "$CERT" certs/cert.pem.new && mv -f certs/cert.pem.new certs/cert.pem
  cp "$KEY" certs/key.pem.new && chmod 644 certs/key.pem.new && mv -f certs/key.pem.new certs/key.pem
  chmod 644 certs/cert.pem certs/key.pem
  chmod 755 certs
fi

# ---------- server names ----------
detect_ip() {
  local ip=""
  ip="$(ip -4 route get 1.1.1.1 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1 || true)"
  [ -n "$ip" ] || ip="$(hostname -I 2>/dev/null | awk '{print $1}' || true)"
  printf '%s' "$ip"
}
SERVER_IP="$(detect_ip)"
HOST_SHORT="$(hostname -s 2>/dev/null || hostname 2>/dev/null || true)"
HOST_FQDN="$(hostname -f 2>/dev/null || true)"

# ---------- port conflicts ----------
port_users() { # names of containers publishing this host port
  docker ps --format '{{.Names}}\t{{.Ports}}' 2>/dev/null | awk -v p=":$1->" 'index($0, p) {print $1}' | paste -sd, - || true
}
port_busy() {
  if command -v ss >/dev/null 2>&1; then
    [ -n "$(ss -ltnH "sport = :$1" 2>/dev/null)" ]
  elif command -v netstat >/dev/null 2>&1; then
    netstat -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$1\$"
  else
    return 1
  fi
}
check_port() { # port, what for
  local p="$1" users
  port_busy "$p" || return 0
  users="$(port_users "$p")"
  case ",$users," in
    *",cloud-packet-tracer-"*) note "Port $p is used by this Cloud Simulator install; it will be reused."; return 0 ;;
  esac
  printf '\nERROR: Port %s (%s) is already used by another program%s.\n' "$p" "$2" "${users:+ (container: $users)}" >&2
  if command -v ss >/dev/null 2>&1; then ss -ltnpH "sport = :$p" 2>/dev/null | sed 's/^/    /' >&2 || true; fi
  if [ "$TLS" -eq 1 ]; then
    echo "    Pick other ports, for example: ./install.sh --https-port 8443   (then open https://<server>:8443)" >&2
    echo "    Or use --http-port none to skip the HTTP redirect port." >&2
  else
    echo "    Pick another port, for example: ./install.sh --no-tls --port 8090" >&2
  fi
  exit 1
}

say "Checking ports"
if [ "$TLS" -eq 1 ]; then
  check_port "$HTTPS_PORT" "HTTPS"
  if [ "$HTTP_PORT" != none ]; then check_port "$HTTP_PORT" "HTTP redirect"; fi
  # The web app is also published on this server only, so it must not clash with the public ports.
  if [ "$WEB_PORT" = "$HTTPS_PORT" ] || [ "$WEB_PORT" = "$HTTP_PORT" ]; then
    WEB_PORT=18088
    while port_busy "$WEB_PORT"; do WEB_PORT=$((WEB_PORT + 1)); done
  fi
else
  check_port "$WEB_PORT" "web page"
fi

# ---------- write .env ----------
set_env() { # key value ; replaces or appends the line, keeping other lines
  local k="$1" v="$2" q="$2" esc
  case "$v" in
    *[[:space:]\#\"\'\$\\]*|"")
      esc="$(printf '%s' "$v" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e 's/\$/$$/g')"
      q="\"$esc\"" ;;
  esac
  touch .env
  if grep -q "^$k=" .env; then
    awk -v k="$k" -v line="$k=$q" 'index($0, k "=") == 1 { if (!done) { print line; done=1 }; next } { print }' .env > .env.tmp
    cat .env.tmp > .env; rm -f .env.tmp
  else
    printf '%s=%s\n' "$k" "$q" >> .env
  fi
}
if [ ! -f .env ]; then
  if [ -f .env.example ]; then grep -v '^WEB_BIND=' .env.example > .env || true; else touch .env; fi
fi
chmod 600 .env
set_env WEB_PORT "$WEB_PORT"
if [ "$TLS" -eq 1 ]; then
  set_env WEB_BIND 127.0.0.1
  set_env HTTPS_PORT "$HTTPS_PORT"
  if [ "$HTTP_PORT" != none ]; then set_env HTTP_PORT "$HTTP_PORT"; else set_env HTTP_PORT 80; fi
else
  set_env WEB_BIND 0.0.0.0
fi
[ "$PASSWORD_SET" -eq 0 ] || set_env APP_PASSWORD "$PASSWORD"
[ "$ADMIN_PW_SET" -eq 0 ] || set_env ADMIN_PASSWORD "$ADMIN_PW"
[ -z "$CONCURRENCY" ] || set_env TF_CONCURRENCY "$CONCURRENCY"
[ -z "$IDLE" ] || set_env IDLE_TIMEOUT_MINUTES "$IDLE"
chmod 600 .env

# ---------- compose files ----------
COMPOSE=(-f docker-compose.yml)
[ "$TLS" -eq 0 ] || COMPOSE+=(-f docker-compose.tls.yml)
if [ "$TLS" -eq 1 ] && [ "$HTTP_PORT" = none ]; then
  cat > docker-compose.tls-no-http.yml <<'EOF'
# Written by install.sh --http-port none: Caddy opens only the HTTPS port.
services:
  caddy:
    ports: !override
      - "${HTTPS_PORT:-443}:443/tcp"
EOF
  COMPOSE+=(-f docker-compose.tls-no-http.yml)
else
  rm -f docker-compose.tls-no-http.yml
fi
[ "$NO_SOCK" -eq 0 ] || COMPOSE+=(-f docker-compose.no-sock.yml)
[ "$AZURE" -eq 0 ] || COMPOSE+=(-f docker-compose.azure.yml)
[ "$GCP" -eq 0 ] || COMPOSE+=(-f docker-compose.gcp.yml)
[ "$OCI" -eq 0 ] || COMPOSE+=(-f docker-compose.oci.yml)
if [ $((AZURE + GCP + OCI)) -ge 2 ]; then
  NAME=""
  [ "$AZURE" -eq 0 ] || NAME="$NAME-azure"
  [ "$GCP" -eq 0 ] || NAME="$NAME-gcp"
  [ "$OCI" -eq 0 ] || NAME="$NAME-oci"
  NAME="${NAME#-}"
  COMPOSE+=(-f "docker-compose.${NAME}.yml")
fi
{
  echo "# Written by install.sh. Used by --uninstall and --keep-settings."
  echo "TLS=$TLS"
  echo "TLS_MODE=$TLS_MODE"
  echo "NO_SOCK=$NO_SOCK"
  echo "HTTP_PORT=$HTTP_PORT"
  echo "HTTPS_PORT=$HTTPS_PORT"
  echo "DOMAIN=$DOMAIN"
  echo "CLOUDS=$CLOUDS"
  echo "UPDATER=$UPDATER"
  echo "IDLE_TIMEOUT_MINUTES=${IDLE:-$(envget IDLE_TIMEOUT_MINUTES)}"
} > .install-state

# ---------- Caddyfile ----------
if [ "$TLS" -eq 1 ]; then
  PROXY_BLOCK="$(cat <<'EOF'
	encode zstd gzip
	reverse_proxy web:8088 {
		# Send command output to the browser as it happens (streamed Terraform and AWS CLI output).
		flush_interval -1
		transport http {
			read_timeout 1h
		}
	}
	header {
		X-Content-Type-Options nosniff
		Referrer-Policy no-referrer
		X-Frame-Options DENY
		-Server
	}
	request_body {
		# Workspace imports can be up to 6 MB; leave room above that.
		max_size 64MB
	}
EOF
)"
  REDIR_SUFFIX=""
  [ "$HTTPS_PORT" = 443 ] || REDIR_SUFFIX=":$HTTPS_PORT"
  HTTP_SITE=""
  if [ "$HTTP_PORT" != none ] && [ "$TLS_MODE" != letsencrypt ]; then
    HTTP_SITE="http:// {
	redir https://{host}$REDIR_SUFFIX{uri} 308
}

"
  fi
  GLOBAL=""
  # default_sni: clients that open https://<IP address> send no server name, and Caddy then needs a
  # certificate to fall back to. Without it the TLS handshake fails for plain IP addresses.
  [ "$TLS_MODE" = letsencrypt ] || GLOBAL="{
	# install.sh adds its own redirect, so it works on any HTTPS port.
	auto_https disable_redirects
	default_sni 127.0.0.1
}

"
  {
    printf '# Written by install.sh. Changes are overwritten the next time install.sh runs.\n'
    printf '%s' "$GLOBAL"
    printf '%s' "$HTTP_SITE"
    case "$TLS_MODE" in
      internal)
        NAMES=()
        add_name() { local n="$1" x; [ -n "$n" ] || return 0; for x in ${NAMES[@]+"${NAMES[@]}"}; do [ "$x" = "$n" ] && return 0; done; NAMES+=("$n"); }
        add_name "$DOMAIN"
        add_name "$SERVER_IP"
        add_name "$HOST_FQDN"
        add_name "$HOST_SHORT"
        add_name localhost
        add_name 127.0.0.1
        SITE=""; for n in "${NAMES[@]}"; do SITE="${SITE:+$SITE, }https://$n"; done
        printf '%s {\n\ttls internal\n%s\n}\n\n' "$SITE" "$PROXY_BLOCK"
        printf '# Any other name or address the server is reached by.\n:443 {\n\ttls internal\n%s\n}\n' "$PROXY_BLOCK"
        ;;
      custom)
        printf ':443 {\n\ttls /etc/caddy/certs/cert.pem /etc/caddy/certs/key.pem\n%s\n}\n' "$PROXY_BLOCK"
        ;;
      letsencrypt)
        printf '%s {\n%s\n}\n' "$DOMAIN" "$PROXY_BLOCK"
        ;;
    esac
  } > Caddyfile
  chmod 644 Caddyfile
  mkdir -p certs
fi

# ---------- firewall ----------
fw() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo -n "$@"; fi; }
open_fw() {
  local p="$1"
  if command -v ufw >/dev/null 2>&1 && fw ufw status 2>/dev/null | grep -q '^Status: active'; then
    if fw ufw status | grep -qE "^$p/tcp +ALLOW"; then note "Firewall (ufw) already allows $p/tcp"
    elif fw ufw allow "$p/tcp" comment 'Cloud Simulator' >/dev/null 2>&1; then note "Opened $p/tcp in ufw"
    else warn "Could not open $p/tcp in ufw. Run: sudo ufw allow $p/tcp"; fi
  elif command -v firewall-cmd >/dev/null 2>&1 && fw firewall-cmd --state 2>/dev/null | grep -q running; then
    if fw firewall-cmd --query-port="$p/tcp" >/dev/null 2>&1 && fw firewall-cmd --permanent --query-port="$p/tcp" >/dev/null 2>&1; then note "Firewall (firewalld) already allows $p/tcp"
    elif fw firewall-cmd --permanent --add-port="$p/tcp" >/dev/null 2>&1 && fw firewall-cmd --add-port="$p/tcp" >/dev/null 2>&1; then note "Opened $p/tcp in firewalld"
    else warn "Could not open $p/tcp in firewalld. Run: sudo firewall-cmd --permanent --add-port=$p/tcp && sudo firewall-cmd --reload"; fi
  fi
}
if [ "$TLS" -eq 1 ]; then
  open_fw "$HTTPS_PORT"; if [ "$HTTP_PORT" != none ]; then open_fw "$HTTP_PORT"; fi
else
  open_fw "$WEB_PORT"
fi

install_updater

# ---------- start ----------
UP=(up -d --remove-orphans)
if [ "$NO_BUILD" -eq 1 ]; then
  for img in "$WEB_IMAGE" "${IMAGES[@]}"; do
    docker image inspect "$img" >/dev/null 2>&1 || fail "Image $img is not on this server. If you used a bundle: was it made with ./install.sh --clouds $CLOUDS --bundle?"
  done
  if [ "$TLS" -eq 1 ]; then docker image inspect caddy:2-alpine >/dev/null 2>&1 || fail "Image caddy:2-alpine is not loaded."; fi
  UP+=(--no-build --pull never)
  say "Starting with the images on this server"
else
  UP+=(--build)
  say "Building and starting (the first time takes a few minutes)"
fi
if [ "$TLS" -eq 0 ] && [ -n "$(docker ps -aq --filter name=cloud-packet-tracer-caddy 2>/dev/null)" ]; then
  docker compose -f docker-compose.yml -f docker-compose.tls.yml rm -sf caddy >/dev/null 2>&1 || true
fi
docker compose "${COMPOSE[@]}" "${UP[@]}"
if [ "$TLS" -eq 1 ] && docker compose "${COMPOSE[@]}" ps --services 2>/dev/null | grep -qx caddy; then
  # Pick up a changed Caddyfile or certificate even when the container itself did not change.
  docker compose "${COMPOSE[@]}" restart caddy >/dev/null
fi

# ---------- verify ----------
if [ "$TLS" -eq 1 ]; then
  URL="https://127.0.0.1:$HTTPS_PORT"
  CURL=(curl -kfsS -m 5 --noproxy '*')   # a company proxy cannot reach this server's own address
else
  URL="http://127.0.0.1:$WEB_PORT"
  CURL=(curl -fsS -m 5 --noproxy '*')
fi
say "Waiting for $URL/healthz"
TRIES=60; [ "$TLS_MODE" != letsencrypt ] || TRIES=90
for _ in $(seq 1 "$TRIES"); do
  BODY="$("${CURL[@]}" "$URL/healthz" 2>/dev/null || true)"
  if printf '%s' "$BODY" | grep -q '"ok": *true'; then
    docker compose "${COMPOSE[@]}" ps
    printf '\nCloud Simulator is running.\n'
    if [ "$TLS" -eq 1 ]; then
      HOSTSHOW="${DOMAIN:-${SERVER_IP:-<server>}}"
      if [ "$HTTPS_PORT" = 443 ]; then printf '  Open: https://%s/\n' "$HOSTSHOW"; else printf '  Open: https://%s:%s/\n' "$HOSTSHOW" "$HTTPS_PORT"; fi
      case "$TLS_MODE" in
        internal) printf '  Certificate: internal (made by Caddy). Browsers warn until the Caddy root certificate is trusted.\n'
                  printf '  Root certificate: docker compose %s cp caddy:/data/caddy/pki/authorities/local/root.crt .\n' "${COMPOSE[*]}" ;;
        custom)   printf '  Certificate: your own certificate (certs/cert.pem).\n' ;;
        letsencrypt) printf "  Certificate: Let's Encrypt. The first visit can take a few seconds while it is issued.\n" ;;
      esac
      if [ "$HTTP_PORT" != none ]; then
        if [ "$HTTP_PORT" = 80 ]; then printf '  http://%s/ redirects to HTTPS.\n' "$HOSTSHOW"; else printf '  http://%s:%s/ redirects to HTTPS.\n' "$HOSTSHOW" "$HTTP_PORT"; fi
      fi
    else
      printf '  Open: http://%s:%s/\n' "${SERVER_IP:-<server>}" "$WEB_PORT"
    fi
    if [ -n "$(envget APP_PASSWORD)" ]; then printf '  Password: on (any user name).\n'; else printf '  Password: off. Use --password to turn it on before sharing the server.\n'; fi
    if [ "$NO_SOCK" -eq 1 ]; then printf '  Docker socket: not mounted. Lambda functions on LocalStack cannot run; everything else works.\n'; fi
    case "$CLOUDS" in
      aws) printf '  Clouds: AWS. Add others in the Updates window of the page, or with ./install.sh --clouds aws,azure,gcp,oci\n' ;;
      *)   printf '  Clouds: %s. Switch between them at the top of the page.\n' "$(printf '%s' "$CLOUDS" | sed 's/aws/AWS/; s/azure/Azure/; s/gcp/Google Cloud/; s/oci/Oracle Cloud/; s/,/, /g')" ;;
    esac
    IDLESHOW="$(envget IDLE_TIMEOUT_MINUTES)"; [ -n "$IDLESHOW" ] || IDLESHOW=30
    if [ "$IDLESHOW" = 0 ]; then printf '  Idle auto-pause: off.\n'; else printf '  Idle auto-pause: sandboxes unused for %s minutes are paused and restored when the trainee comes back.\n' "$IDLESHOW"; fi
    printf '  The simulated AWS engines can take another minute. The dot at the top of the page turns green when they are ready.\n'
    printf '  Status and logs: docker compose %s ps   /   logs -f      Remove: ./install.sh --uninstall\n' "${COMPOSE[*]}"
    exit 0
  fi
  sleep 2
done
docker compose "${COMPOSE[@]}" ps || true
docker compose "${COMPOSE[@]}" logs --tail 40 2>/dev/null || true
fail "$URL/healthz did not return {\"ok\":true}. The log above says why."
