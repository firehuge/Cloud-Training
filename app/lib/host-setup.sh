# shellcheck shell=bash
# Installs what Cloud Simulator needs on Ubuntu, Debian, Fedora, RHEL, Rocky Linux and AlmaLinux.
# shellcheck disable=SC1091
# install.sh loads this file. It uses say, note, warn and fail from there.

as_root() { if [ "$(id -u)" -eq 0 ]; then "$@"; else sudo "$@"; fi; }

# Sets OS_ID, OS_CODENAME, OS_NAME, PKG (apt, dnf or empty) and DOCKER_REPO (the folder on download.docker.com).
detect_os() {
  local id like
  OS_ID="" OS_CODENAME="" OS_NAME="this system" PKG="" DOCKER_REPO=""
  [ -r /etc/os-release ] || return 0
  id="$(. /etc/os-release; printf '%s' "${ID:-}")"
  like="$(. /etc/os-release; printf '%s' "${ID_LIKE:-}")"
  OS_ID="$id"
  OS_NAME="$(. /etc/os-release; printf '%s' "${PRETTY_NAME:-$id}")"
  OS_CODENAME="$(. /etc/os-release; printf '%s' "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}")"
  case "$id" in
    ubuntu)                       PKG=apt DOCKER_REPO=ubuntu ;;
    debian)                       PKG=apt DOCKER_REPO=debian ;;
    fedora)                       PKG=dnf DOCKER_REPO=fedora ;;
    rhel)                         PKG=dnf DOCKER_REPO=rhel ;;
    rocky|almalinux|centos|ol)    PKG=dnf DOCKER_REPO=centos ;;
    *) case " $like " in
         *" ubuntu "*) PKG=apt DOCKER_REPO=ubuntu ;;
         *" debian "*) PKG=apt DOCKER_REPO=debian ;;
         *" rhel "*)   PKG=dnf DOCKER_REPO=centos ;;
       esac ;;
  esac
}

APT_FRESH=0
pkg_install() { # packages...
  if [ "$PKG" = apt ]; then
    if [ "$APT_FRESH" -eq 0 ]; then as_root apt-get -o DPkg::Lock::Timeout=300 update -qq </dev/null || return 1; APT_FRESH=1; fi
    as_root env DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a apt-get -o DPkg::Lock::Timeout=300 install -y --no-install-recommends "$@" </dev/null
  else
    as_root dnf install -y "$@" </dev/null
  fi
}

install_tools() { # small command line tools, only the missing ones
  local need=() pair
  for pair in curl:curl git:git tar:tar gzip:gzip openssl:openssl find:findutils flock:util-linux; do
    command -v "${pair%%:*}" >/dev/null 2>&1 || need+=("${pair#*:}")
  done
  if ! command -v awk >/dev/null 2>&1; then need+=(gawk); fi
  if ! command -v ss >/dev/null 2>&1; then if [ "$PKG" = apt ]; then need+=(iproute2); else need+=(iproute); fi; fi
  if ! command -v flock >/dev/null 2>&1 && [ "$PKG" = dnf ] && [ "$OS_ID" = fedora ]; then need+=(util-linux-core); fi
  if [ "$PKG" = apt ]; then dpkg -s ca-certificates >/dev/null 2>&1 || need+=(ca-certificates)
  else rpm -q ca-certificates >/dev/null 2>&1 || need+=(ca-certificates); fi
  [ "${#need[@]}" -gt 0 ] || return 0
  say "Installing ${need[*]}"
  pkg_install "${need[@]}" || fail "Could not install ${need[*]}. Does this server reach its package repositories?"
}

# podman-docker is a "docker" command that runs Podman. Cloud Simulator needs the real Docker Engine.
is_podman() { docker --version 2>/dev/null | grep -qi podman; }
real_docker() { command -v docker >/dev/null 2>&1 && ! is_podman; }
compose_ok() { # Compose 2.24 or newer
  local v major minor
  v="$(docker compose version --short 2>/dev/null | sed 's/^v//')"
  major="${v%%.*}"; minor="${v#*.}"; minor="${minor%%.*}"
  [[ "$major" =~ ^[0-9]+$ ]] && [[ "$minor" =~ ^[0-9]+$ ]] || return 1
  [ "$major" -gt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -ge 24 ]; }
}

DOCKER_PACKAGES=(docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin)

add_docker_repo_apt() {
  local base="https://download.docker.com/linux/$DOCKER_REPO" arch
  [ -n "$OS_CODENAME" ] || return 1
  curl -fsSL -m 30 -o /dev/null "$base/dists/$OS_CODENAME/Release" || return 1
  arch="$(dpkg --print-architecture)"
  as_root install -m 0755 -d /etc/apt/keyrings || return 1
  curl -fsSL -m 60 "$base/gpg" | as_root tee /etc/apt/keyrings/docker.asc >/dev/null || return 1
  as_root chmod a+r /etc/apt/keyrings/docker.asc
  # Servers that already have Docker's repository keep their own file. Two different key settings stop apt.
  if ! grep -rqs "download.docker.com/linux/$DOCKER_REPO" /etc/apt/sources.list /etc/apt/sources.list.d; then
    printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] %s %s stable\n' "$arch" "$base" "$OS_CODENAME" | as_root tee /etc/apt/sources.list.d/docker.list >/dev/null || return 1
  fi
  APT_FRESH=0
}

add_docker_repo_dnf() {
  local file="https://download.docker.com/linux/$DOCKER_REPO/docker-ce.repo"
  [ ! -f /etc/yum.repos.d/docker-ce.repo ] || return 0
  if dnf --version 2>/dev/null | grep -qi '^dnf5'; then
    # Fedora 41 and newer. The plugin is there by default except on small images.
    dnf config-manager --help >/dev/null 2>&1 || as_root dnf install -y dnf5-plugins </dev/null || true
    as_root dnf config-manager addrepo --from-repofile="$file" </dev/null || true
  else
    dnf config-manager --help >/dev/null 2>&1 || as_root dnf install -y dnf-plugins-core </dev/null || true
    as_root dnf config-manager --add-repo "$file" </dev/null || true
  fi
  # Both commands only save this file, so do that directly when they are not available.
  [ -f /etc/yum.repos.d/docker-ce.repo ] || curl -fsSL -m 60 "$file" | as_root tee /etc/yum.repos.d/docker-ce.repo >/dev/null
}

install_docker() {
  if command -v docker >/dev/null 2>&1 && is_podman; then
    say "Removing podman-docker (Podman itself stays)"
    if [ "$PKG" = apt ]; then as_root apt-get remove -y podman-docker </dev/null; else as_root dnf remove -y --noautoremove podman-docker </dev/null || as_root dnf remove -y podman-docker </dev/null; fi || fail "Could not remove podman-docker."
    hash -r
  fi
  if real_docker; then
    # Docker is already here, perhaps with running containers. Add Compose to it, and never swap the engine.
    say "Installing the Docker Compose plugin"
    if [ "$PKG" = apt ] && dpkg -s docker-ce >/dev/null 2>&1; then pkg_install docker-compose-plugin || true
    elif [ "$PKG" = apt ]; then pkg_install docker-compose-v2 || true
    elif rpm -q docker-ce >/dev/null 2>&1; then pkg_install docker-compose-plugin || true
    else pkg_install docker-compose || true; fi
    compose_ok || fail "Docker is installed, but not Docker Compose 2.24 or newer. This installer does not replace an existing Docker. See https://docs.docker.com/engine/install/"
    return 0
  fi
  say "Installing Docker Engine from download.docker.com ($OS_NAME)"
  if [ "$PKG" = apt ]; then
    if add_docker_repo_apt && pkg_install "${DOCKER_PACKAGES[@]}"; then :
    else
      warn "Docker's own packages did not install on $OS_NAME. Trying the ones from the system's repositories."
      as_root rm -f /etc/apt/sources.list.d/docker.list; APT_FRESH=0
      pkg_install docker.io docker-buildx docker-compose-v2 || pkg_install docker.io docker-compose || fail "Could not install Docker. See https://docs.docker.com/engine/install/"
    fi
  else
    add_docker_repo_dnf || true
    # Some systems have another containerd or runc that has to make room.
    if pkg_install "${DOCKER_PACKAGES[@]}" || pkg_install --allowerasing "${DOCKER_PACKAGES[@]}"; then :
    elif [ "$OS_ID" = fedora ]; then
      warn "Docker's own packages did not install on $OS_NAME. Trying the ones from Fedora."
      pkg_install --disablerepo='docker-ce*' moby-engine docker-compose || fail "Could not install Docker. See https://docs.docker.com/engine/install/fedora/"
    else fail "Could not install Docker. See https://docs.docker.com/engine/install/"; fi
  fi
  hash -r
}

start_docker() {
  if [ -d /run/systemd/system ]; then
    if ! systemctl is-enabled --quiet docker 2>/dev/null || ! systemctl is-active --quiet docker; then
      say "Starting Docker"
      if ! as_root systemctl enable --now docker; then
        as_root journalctl -u docker -n 15 --no-pager >&2 || true
        fail "Docker did not start. The lines above say why. On Rocky Linux and RHEL 10, installing kernel-modules-extra and restarting the server often helps."
      fi
    fi
  elif ! docker info >/dev/null 2>&1; then as_root service docker start >/dev/null 2>&1 || true; fi
  local i; for i in 1 2 3 4 5 6 7 8 9 10; do if as_root docker info >/dev/null 2>&1; then return 0; fi; sleep "$i"; done
}

# The person who ran sudo can then use docker without it. Members of this group control the whole server, like sudo.
add_docker_user() {
  local user="${SUDO_USER:-}"
  if [ "$(id -u)" -ne 0 ]; then user="$(id -un)"; fi
  if [ -z "$user" ] || [ "$user" = root ] || ! id "$user" >/dev/null 2>&1; then return 0; fi
  if id -nG "$user" | tr ' ' '\n' | grep -qx docker; then return 0; fi
  getent group docker >/dev/null 2>&1 || as_root groupadd --system docker
  if as_root usermod -aG docker "$user"; then note "Added $user to the docker group. It takes effect the next time $user logs in."; fi
}

prepare_host() {
  detect_os
  local fresh=0
  if [ -z "$PKG" ]; then
    if real_docker && compose_ok; then return 0; fi
    fail "This installer can install Docker on Ubuntu, Debian, Fedora, RHEL, Rocky Linux and AlmaLinux, but not on $OS_NAME. Install Docker Engine with the Compose plugin first: https://docs.docker.com/engine/install/"
  fi
  install_tools
  if ! real_docker || ! compose_ok; then install_docker; fresh=1; fi
  start_docker
  [ "$fresh" -eq 0 ] || add_docker_user
}
