# Cloud Training

Free, open cloud training tools built to feel like **"Cisco Packet Tracer for cloud"**: a place where learners can build, break, and troubleshoot realistic cloud environments without paying for expensive courses or risking a live cloud bill.

This repository has two parts:

1. **Offline single-file HTML simulators** for **AWS, Azure, Google Cloud, and Oracle Cloud (OCI)**. Download one file and open it in any browser. Nothing to install, no server, no cloud account, and no internet connection needed.
2. **Cloud Simulator interactive web app** (`app/`), a Dockerized Linux server app that runs **real Terraform, the real AWS CLI, Azure CLI, Google Cloud (`gcloud`) CLI, and Oracle Cloud (`oci`) CLI** against isolated, simulated AWS accounts, Azure subscriptions, GCP projects, and OCI tenancies, with hands-on labs and certification prep.

## Repository structure

```
Cloud-Training/
├── README.md            this guide
├── aws/                 AWS Training Simulator (aws-simulator.html), previews, README.md, src/, test/
├── azure/               Azure Training Simulator (azure-simulator.html), previews, README.md, src/
├── gcp/                 GCP Training Simulator (gcp-simulator.html), previews, README.md, src/, test/
├── oci/                 OCI Simulator (oci-simulator.html), previews, README.md, src/, test/
├── app/                 Cloud Simulator interactive web app (install.sh, Docker Compose, labs, tests)
└── docs/                architecture-and-notes.md, changelog.md
```

| Folder | What it is | Clouds covered |
|---|---|---|
| [`aws/`](aws/) | Offline HTML simulator | AWS |
| [`azure/`](azure/) | Offline HTML simulator | Azure |
| [`gcp/`](gcp/) | Offline HTML simulator | Google Cloud |
| [`oci/`](oci/) | Offline HTML simulator | Oracle Cloud (OCI) |
| [`app/`](app/) | Interactive web app (Linux installer or containers) | **AWS, Azure, Google Cloud, and Oracle Cloud (OCI)** (plus a 4-cloud Cross-Cloud Translator) |
| [`docs/`](docs/) | Design notes and changelog | All |

---

## Part 1: Offline single-file HTML simulators

| Cloud | Simulator | Guide | Previews |
|---|---|---|---|
| Amazon Web Services | [`aws/aws-simulator.html`](aws/aws-simulator.html) | [aws/README.md](aws/README.md) | [topology](aws/preview-topology.png), [browser](aws/preview-browser.png), [scenarios](aws/preview-scenarios.png), [certificates](aws/preview-certificate.png), [logs](aws/preview-logs.png) |
| Microsoft Azure | [`azure/azure-simulator.html`](azure/azure-simulator.html) | [azure/README.md](azure/README.md) | [overview](azure/preview-azure.png), [browser](azure/preview-browser.png), [scenarios](azure/preview-scenarios.png), [certificates](azure/preview-certificate.png), [logs](azure/preview-logs.png) |
| Google Cloud | [`gcp/gcp-simulator.html`](gcp/gcp-simulator.html) | [gcp/README.md](gcp/README.md) | [overview](gcp/preview-gcp.png), [scenarios](gcp/preview-scenarios.png), [TLS](gcp/preview-tls.png), [logs](gcp/preview-logs.png) |
| Oracle Cloud (OCI) | [`oci/oci-simulator.html`](oci/oci-simulator.html) | [oci/README.md](oci/README.md) | [overview](oci/preview-oci.png), [scenarios](oci/preview-scenarios.png), [TLS](oci/preview-tls.png), [logs](oci/preview-logs.png) |

### How to run them (completely offline)

1. Download the `.html` file for the cloud you want (or clone this repository).
2. Open it in Chrome, Edge, Firefox, or Safari.

That is all. There is nothing to install, no server, and no dependencies, and the files make **zero external network requests**, so they work on locked-down or air-gapped computers. Use each tool's **Export / Import** to save and share environments as JSON.

### What each simulator includes

- **Interactive visual topology.** A live, portal-style diagram of your VPCs/VNets/VCNs, subnets, gateways, load balancers, instances, and services, with health status. Click anything to inspect it, then send test traffic and watch it hop by hop.
- **CIDR and subnet calculator with IP overlap guard.** Subnet math with each cloud's reserved addresses (AWS 5, Azure 5, GCP 4, OCI 3), one-click subnet creation, and overlap blocking across hub and peering attachments (Transit Gateway, Virtual WAN, NCC, DRG).
- **Simulated web browser.** Open `https://app.company.local/` and follow the request through DNS, WAF/firewall, the load balancer (HTTPS 443 with ACM, Key Vault, Certificate Manager, or OCI Certificates), and the backend web server. You get a green padlock when everything is valid, or a realistic browser error (`ERR_NAME_NOT_RESOLVED`, `ERR_CERT_DATE_INVALID`, `ERR_CERT_COMMON_NAME_INVALID`, `ERR_SSL_PROTOCOL_ERROR`, `403`, `429`, `ERR_CONNECTION_TIMED_OUT`, `502`/`503`) that names the failing hop and the fix.
- **Native log query parsers.** Real console filter syntax with clickable cheat sheets and syntax-error feedback: AWS CloudWatch Logs filter patterns, Azure KQL, GCP Cloud Logging queries, and OCI Logging Search.
- **Terraform and native IaC/CLI generation.** Generates real Terraform plus each cloud's native format: CloudFormation (AWS), Bicep and ARM (Azure), `gcloud` CLI (GCP), and `oci` CLI deployment scripts (OCI).
- **25 real-world scenarios + Blank Playground per cloud.** A filterable library of ticket and outage scenarios with hints and live self-checking objectives, plus 3 reference architectures and a blank playground.
- **Certification exam alignment.** Scenarios are mapped to **AWS CLF-C02 / SAA-C03 / SOA-C03**, **Azure AZ-900 / AZ-104 / AZ-700**, **GCP Cloud Digital Leader / Associate Cloud Engineer**, and **OCI Foundations / Architect Associate** topics.
- **Core cloud services.** Networking (routes with longest-prefix match, internet/NAT gateways, security groups/NSGs/firewall rules/NACLs, network interfaces), load balancers with health checks, compute lifecycle, object storage, serverless functions, IAM/RBAC with a policy simulator, DNS, and WAF/firewall.
- **Cross-Cloud Rosetta Stone.** A **Rosetta** button in the toolbar opens the same 27-row reference used by the web app: each job side by side on AWS, Azure, Google Cloud, and Oracle Cloud, with the service name, a CLI command, and the Terraform resource. Search, filter by 6 categories, see this simulator's cloud column highlighted, and copy any command or resource with one click.
- **Live FinOps Monthly Cost Estimator.** A **FinOps Cost** button reads the resources currently on the canvas (compute instances, NAT gateways / Cloud NAT, load balancers / Application Gateway, storage, databases, Transit Gateway / Virtual WAN / NCC / DRG, WAF, DNS zones, public IPs) and shows an itemized **USD/mo** estimate with clearly labeled *illustrative on-demand list prices* (730 hours/month), the monthly total and annual run rate, a 1-year / 3-year commitment savings preview, and FinOps optimization tips based on what is on the canvas (stopped instances still paying for disks, multiple NAT gateways, cross-AZ NAT traffic, unattached public IPs, larger sizes). It updates live as resources are added, stopped, or removed. Still 100% offline.

| Cloud | Verified checks |
|---|---|
| AWS | 1,054/1,054 passed, plus Terraform `validate`/`fmt` and `cfn-lint` |
| Azure | 1,156/1,156 passed, plus 316/316 Bicep/ARM/Terraform checks |
| GCP | 279/279 browser checks, plus 54/54 Terraform `validate`/`fmt` |
| OCI | 317/317 browser checks, plus 31/31 Terraform and 1,584 `oci` CLI checks |

---

## Part 2: Cloud Simulator interactive web app (`app/`)

![Cloud Simulator: the capstone lab with a 200 OK and a valid certificate](app/preview-app.png)

The web app, **Cloud Simulator**, goes beyond the in-browser simulations: trainees type **real Terraform, AWS CLI, Azure CLI, `gcloud` CLI, and `oci` CLI commands**, and the app runs them against an isolated **simulated AWS account, Azure subscription, GCP project, or OCI tenancy**. It then draws the result as a live topology and traces packets and web requests hop by hop. No cloud account, keys, or bill is involved.

- **Real AWS CLI + real Terraform** (`init`, `plan`, `apply`, `destroy`) against two switchable simulated AWS engines, **LocalStack 4.14.0** and **Moto 5.2.7**.
- **Azure, Google Cloud, and Oracle Cloud (optional)** via `--clouds aws,azure,gcp,oci` (or any combination with AWS) — or toggled directly from the **Updates** panel in the web UI: real Azure CLI + `azurerm` against **floci-az 0.20.0**, real `gcloud` CLI + `google` provider against **floci-gcp 0.16.0**, and real `oci` CLI + `oracle/oci` provider against **floci-oci 0.9.1**, with a cloud switch at the top of the page.
- **48 auto-verified hands-on labs**: 12 each for AWS, Azure, Google Cloud, and Oracle Cloud (OCI), including multi-tier security, hybrid peering/routing, private secrets/storage, priority/shadowing faults, Terraform drift/lifecycle, and senior production outage capstones. Each lab comes with **Check** buttons that inspect the real simulated resources.
- **Cert Prep Center (20 certification tracks, 501 original questions)** covering **AWS** (`CLF-C02`, `SAA-C03`, `SOA-C03`, `ANS-C01`, `SCS-C02`), **Azure** (`AZ-900`, `AZ-104`, `AZ-700`, `AZ-500`), **Google Cloud** (`ACE`, `PCA`, `PCNE`, `PCSE`), **Oracle Cloud** (`1Z0-1085`, `1Z0-1072`, `1Z0-1124`, `1Z0-1104`), **HashiCorp Terraform Associate (`TA-003`)**, and **FinOps** (FinOps Certified Practitioner `FOCP` and FinOps Certified FOCUS Analyst `FOCUS`), with per-option explanations, study notes, timed mock exams, and readiness scores.
- **7 Guided Courses / Learning Paths:** structured tracks (*Cloud Networking 101*, *Load Balancing/TLS/Outage Troubleshooting*, *IAM & Zero Trust*, *Terraform from Scratch*, *Hybrid & Enterprise Networking*, *Multi-Cloud Architect Track*, and *FinOps & Cloud Cost Optimization*) combining study notes, labs, and exam checkpoints with live completion tracking, plus a **Cross-Cloud Rosetta Stone** (27 side-by-side AWS/Azure/GCP/OCI service, CLI, and Terraform comparisons) and self-contained **Printable Progress Reports**.
- **12 Break-Fix Incident Drills** (3 per cloud) with `SEV-1`/`SEV-2` tickets, symptoms, CLI clues, broken Terraform stacks, 3-tier hints, diff-vs-fix, and automated verification.
- **3-tier Progressive Lab Hints** (`Hint 1/3` to `3/3`) and a **Diff vs. Solution** viewer on all 48 labs, plus an **Interactive Topology Resource Inspector** (click a resource for its attributes and a copyable native CLI command) with **1-click SVG export**.
- **Custom Lab Builder & Shareable JSON Lab Packs:** create, edit, run, export, and import custom Terraform labs (`cloud-simulator-lab-pack-v1`) with 3 progressive hints and safe verification checks.
- **Timed Mock Exams** with Flag for Review, a Question Navigator Grid, Pause/Resume, a scaled `100–1000` score, and domain-by-domain breakdowns; **Weak-Domain Adaptive Drill** with a Domain Mastery readout; and **120 Study Flashcards** (24 per track across AWS, Azure, Google Cloud, Oracle Cloud, and FinOps/FOCUS).
- **Cross-Cloud Translator**: 35 cloud services mapped side by side across AWS, Azure, GCP, and OCI, with CLI commands and Terraform resources.
- **IAM Policy Evaluator** and **Run as**: Allow / Explicit Deny / Implicit Deny with the exact deciding statement.
- **Multi-user workspaces**: each trainee picks a workspace name and gets a separate simulated account, Terraform files, and progress. An optional PIN protects one workspace, and an optional shared password protects the site.
- **Progress Dashboard** with workspace export/import (JSON or ZIP).
- Live topology canvas, packet and web page tracer with TLS/WAF, CloudWatch log viewer, and subnet calculator.

![Cert Prep Center practice question with every option explained](app/preview-cert-prep.png)

Full details are in [`app/README.md`](app/README.md).

### Cloud provider support and roadmap

| | AWS | Azure | Google Cloud | Oracle Cloud (OCI) |
|---|---|---|---|---|
| Offline HTML simulators | Yes | Yes | Yes | Yes |
| Interactive web app (`app/`) | **Yes** | **Yes** (optional) | **Yes** (optional) | **Yes** (optional) |

The four offline HTML simulators cover **AWS, Azure, GCP, and OCI**. The interactive **Cloud Simulator web app supports all four clouds — AWS, Azure, Google Cloud (GCP), and Oracle Cloud (OCI)** — for hands-on CLI and Terraform work, plus the 4-cloud Cross-Cloud Translator. AWS is on by default; Azure, Google Cloud, and Oracle Cloud can be enabled at install time (`--clouds aws,azure,gcp,oci`) or toggled from the **Updates** dialog in the web UI.

- **30-minute idle workspace auto-suspend and restore:** inactive workspaces automatically pause after 30 minutes (configurable via `--idle-timeout <minutes>`, or `0` to disable) to free simulated resources on shared servers, while preserving all files, lab progress, and PINs — and automatically restore everything when the user returns.
- **Admin Server Status Dashboard:** optional password-protected (`ADMIN_PASSWORD` / `./install.sh --admin-password`, falling back to `APP_PASSWORD`) view showing active vs. auto-paused workspaces, per-workspace and total disk usage, Terraform concurrency queue depth, installed clouds, idle timeout status, one-click Pause, Resume, and Delete for abandoned workspaces, authenticated CSV export (`GET /api/admin/export.csv`), optional **cohort tags**, and a color-coded **48-Lab + 12-Drill Completion Heatmap** that highlights the most-stuck / lowest-completion labs and can be filtered by cohort.
- **Per-workspace PINs** and **Ed25519-signed in-app updates** (see Updating above).

---

## Installing the web app (Linux server or containers)

**One-line install on a new Ubuntu or Fedora server.** It installs Docker and everything else that is missing, opens the firewall ports, and starts the app.

AWS only:

```bash
curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash
```

AWS and Azure:

```bash
curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash -s -- --clouds aws,azure
```

Then open `https://<server-ip>/`. You can also run the [installer from a clone](#option-a-turnkey-linux-server-installer-installsh) or use [Docker Compose yourself](#option-b-run-directly-in-containers-docker-compose).

- The installer is for **Linux**. What was tested on which distribution is in the [matrix below](#linux-os-compatibility-matrix).
- The default is **HTTPS on port 443**, using a **self-signed internal TLS certificate** created automatically by Caddy. You can switch to a corporate certificate or Let's Encrypt later by re-running the installer.
- Plain **HTTP on port 80 redirects to HTTPS** on 443. Use `--http-port none` if port 80 is blocked.
- The internal app port **8088** and LocalStack port **4566** are bound to **`127.0.0.1`**, so outside users can only reach **port 443**. Moto stays internal to Docker.

**Requirements:** a Linux server with systemd, internet access and `sudo`. Allow about 6 GB of disk for the container images, or about 8 GB with Azure.

**What the one-line install does**

- Installs what is missing: `git`, `curl`, `openssl`, Docker CE and the Compose plugin, from Docker's own package repository. A Docker that is already installed is kept.
- Uses Docker, not Podman. Podman itself stays installed, but the `podman-docker` package is removed because it takes over the `docker` command.
- Starts Docker now and at every boot, and adds your user to the `docker` group. Members of that group can control the whole server.
- Opens the web ports in `ufw` or `firewalld` when one of them is active.
- Puts the project in `/opt/cloud-simulator`. Choose another folder with `--dir /srv/cloud-simulator`.

Every `install.sh` option works after `-s --`, for example `--password 'choose-a-password'` or `--domain cloudsim.corp.local`. Run the same line again to update; settings and saved work are kept. To read the script first, open [`app/bootstrap.sh`](app/bootstrap.sh).

### Updating

Press **Updates** at the top of the page, then **Check for updates**. **Install update** downloads the new release from GitHub, checks its Ed25519 signature and checksum, and shows the progress. Saved work and settings are kept. If the new version does not start, the previous one is put back.

On the server you can do the same with `sudo cloud-simulator-update`. For servers without internet, see [offline updates](app/README.md#updates). Anyone who can open the page can start an update to a newer signed release; install with `--no-updater` to turn the button off.

### Server sizing

| Server | Install with | Trainees at the same time |
|---|---|---|
| 4 vCPU, 8 GB RAM | `--concurrency 2` | About 10 to 20 |
| 8 vCPU, 16 GB RAM | `--concurrency 4` (or `5`) | About 30 to 50 |
| 16 vCPU, 32 GB RAM | `--concurrency 8` | About 75 to 100 or more |

These are planning estimates, not load-test results. Each active Terraform run needs about 400 to 700 MB of memory and 1 to 2 vCPUs for about 10 to 30 seconds; `--concurrency` limits how many run at once and the rest wait in a queue. `floci-az` uses only about 55 MB, but Lambda functions on LocalStack run in containers of their own and use more memory and disk. More detail is in [`app/README.md`](app/README.md#server-sizing).

### Option A: Turnkey Linux server installer (`./install.sh`)

```bash
git clone https://github.com/firehuge/Cloud-Training.git
cd Cloud-Training/app
```

**Default: HTTPS on 443 with a self-signed internal certificate**

```bash
sudo ./install.sh
```

With `sudo` it also installs Docker and other missing tools, and the service behind **Install update**. Without `sudo` it installs no packages and stops if something is missing.

Then open `https://<server-ip>/`. Browsers show a warning for the self-signed certificate until you trust Caddy's root certificate or install your own certificate. The installer's last lines show how to copy the root certificate out of the container.

**AWS and Azure**

```bash
./install.sh --clouds aws,azure
```

This also works on a server that is already installed. Saved work is kept, and the choice is remembered.

**443-only firewall (do not open port 80)**

```bash
./install.sh --http-port none
```

**Corporate certificate, shared password, and no Docker socket** (recommended for a shared server with strict security requirements)

```bash
./install.sh --cert /path/to/fullchain.pem --key /path/to/privkey.pem --password "YourTeamPassword" --no-docker-sock
```

**Add your own certificate later.** Just re-run the installer with `--cert` and `--key`. Saved workspaces and lab progress are kept.

**Let's Encrypt** (needs a public DNS name pointing at the server, and ports 80 and 443 reachable from the internet)

```bash
./install.sh --domain cloudsim.example.com --letsencrypt
```

**Air-gapped or offline server.** On an internet-connected computer, build one bundle (about 1 GB, or 1.2 GB with `--clouds aws,azure`):

```bash
./install.sh --bundle cloud-simulator-bundle.tar.gz
```

Copy the bundle to the offline server (which must already have Docker and the Compose plugin), then:

```bash
./install.sh --load cloud-simulator-bundle.tar.gz
```

**Other useful options**

```bash
./install.sh --domain cloudsim.corp.local     # add an internal host name to the certificate
./install.sh --password "YourTeamPassword"    # require a shared password in the browser
./install.sh --concurrency 4                  # Terraform runs allowed at the same time
./install.sh --https-port 8443                # if ports 80 and 443 are used by something else
./install.sh --uninstall                      # stop and remove containers, keep trainee data (--purge deletes it)
./install.sh --help                           # every option
```

### Option B: Run directly in containers (`docker compose`)

**HTTPS on 443.** Docker Compose needs a `Caddyfile` next to `docker-compose.yml`. Create one with this self-signed internal certificate configuration:

```bash
cd Cloud-Training/app
cat > Caddyfile <<'EOF'
{
	auto_https disable_redirects
	default_sni 127.0.0.1
}

http:// {
	redir https://{host}{uri} 308
}

:443 {
	tls internal
	encode zstd gzip
	reverse_proxy web:8088 {
		flush_interval -1
	}
}
EOF
mkdir -p certs
docker compose -f docker-compose.yml -f docker-compose.tls.yml up -d --build
```

Then open `https://<server-ip>/`. To publish only 443, also create this small override and add `-f docker-compose.tls-no-http.yml` to the command, and remove the `http://` block from the `Caddyfile`:

```yaml
services:
  caddy:
    ports: !override
      - "${HTTPS_PORT:-443}:443/tcp"
```

To keep the Docker socket away from LocalStack, add `-f docker-compose.no-sock.yml` (only running Lambda on LocalStack stops working).

To add Azure, add `-f docker-compose.azure.yml` (last in the list).

**Local development: plain HTTP on port 8088**

```bash
cd Cloud-Training/app
docker compose up -d --build
# open http://localhost:8088
```

### Linux OS compatibility matrix

| Operating system | Status | Notes |
|---|---|---|
| Ubuntu 24.04 LTS | **Tested** | One-line install, HTTPS 443, own certificate, UFW, update and rollback |
| Ubuntu 22.04 LTS | Planned / Untested | |
| Fedora 44 | **Tested, except SELinux enforcing** | One-line install with Podman present, HTTPS 443, firewalld, AWS and Azure, update and rollback |
| Debian 12 (Bookworm) | Untested | The installer supports it |
| Rocky Linux 9 / RHEL 9 | **Tested** | One-line install (v2.5.0), SELinux Enforcing (including Docker SELinux labeling), HTTPS 443, firewalld, `terraform apply`, update check, and uninstall |
| Amazon Linux 2023 | Planned / Untested | |

Ubuntu 24.04 and Fedora 44 were tested as full systemd systems in isolated namespaces on one computer, not on separate servers. Additional Linux distributions will be tested and verified as lab resources are added. Windows and macOS are not supported by the installer at this time (the containers themselves are standard Docker images).

### Before you share it

- There is **no login by default**. Set a password (`--password`) if people you do not know can reach the server.
- **Workspaces are open unless they have a PIN.** Anyone who knows a workspace name can open it. To stop that, click the workspace name at the top right and set a PIN of 4 to 8 digits. It keeps classmates out of each other's work; it is not a strong password.
- Keep it on your internal network. It is a training tool, not a hardened public service.
- Terraform providers come from a local mirror limited to the AWS, archive, and random providers (plus `azurerm`, `google`, and `oracle/oci` when those clouds are enabled), so `terraform init` works offline.

---

## Documentation

- [`docs/architecture-and-notes.md`](docs/architecture-and-notes.md): design goals and the cross-cloud service map.
- [`docs/changelog.md`](docs/changelog.md): release notes for the HTML simulators and the web app.
- [`app/README.md`](app/README.md): full web app guide, labs, settings, and tests.
- Per-cloud guides: [AWS](aws/README.md), [Azure](azure/README.md), [GCP](gcp/README.md), [OCI](oci/README.md).

AWS, Azure, Google Cloud, and Oracle Cloud are trademarks of their respective owners. This project is not affiliated with or endorsed by them.
