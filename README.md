# Cloud Training

Free, open cloud training tools built to feel like **"Cisco Packet Tracer for cloud"**: a place where learners can build, break, and troubleshoot realistic cloud environments without paying for expensive courses or risking a live cloud bill.

This repository has two parts:

1. **Offline single-file HTML simulators** for **AWS, Azure, Google Cloud, and Oracle Cloud (OCI)**. Download one file and open it in any browser. Nothing to install, no server, no cloud account, and no internet connection needed.
2. **Cloud Simulator interactive web app** (`app/`), a Dockerized Linux server app that runs the **real AWS CLI and real Terraform** against isolated, simulated AWS accounts, with hands-on labs and certification prep.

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
| [`app/`](app/) | Interactive web app (Linux installer or containers) | **AWS** (plus a 4-cloud Cross-Cloud Translator) |
| [`docs/`](docs/) | Design notes and changelog | All |

---

## Part 1: Offline single-file HTML simulators (v1.2)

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

| Cloud | Verified checks |
|---|---|
| AWS | 1,054/1,054 passed, plus Terraform `validate`/`fmt` and `cfn-lint` |
| Azure | 1,156/1,156 passed, plus 316/316 Bicep/ARM/Terraform checks |
| GCP | 279/279 browser checks, plus 54/54 Terraform `validate`/`fmt` |
| OCI | 317/317 browser checks, plus 31/31 Terraform and 1,584 `oci` CLI checks |

---

## Part 2: Cloud Simulator interactive web app (`app/`)

![Cloud Simulator: the capstone lab with a 200 OK and a valid certificate](app/preview-app.png)

The web app, **Cloud Simulator**, goes beyond the in-browser simulations: trainees type **real Terraform and real AWS CLI commands**, and the app runs them against an isolated **simulated AWS account**. It then draws the result as a live topology and traces packets and web requests hop by hop. No AWS account, keys, or bill is involved.

- **Real AWS CLI + real Terraform** (`init`, `plan`, `apply`, `destroy`) against two switchable simulated AWS engines, **LocalStack 4.14.0** and **Moto 5.2.7**.
- **12 auto-verified hands-on labs**, from a first VPC to a senior production-outage capstone, each with **Check** buttons that inspect the real simulated resources.
- **Cert Prep Center** for **AWS Cloud Practitioner (CLF-C02)** and **Solutions Architect Associate (SAA-C03)**: 68 original practice questions with explanations, study notes, a timed mock exam, and readiness scores.
- **Cross-Cloud Translator**: 35 cloud services mapped side by side across AWS, Azure, GCP, and OCI, with CLI commands and Terraform resources.
- **IAM Policy Evaluator** and **Run as**: Allow / Explicit Deny / Implicit Deny with the exact deciding statement.
- **Multi-user workspaces**: each trainee picks a workspace name and gets a separate simulated account, Terraform files, and progress. An optional shared password protects the site.
- **Progress Dashboard** with workspace export/import (JSON or ZIP).
- Live topology canvas, packet and web page tracer with TLS/WAF, CloudWatch log viewer, and subnet calculator.

![Cert Prep Center practice question with every option explained](app/preview-cert-prep.png)

Full details are in [`app/README.md`](app/README.md).

### Cloud provider support and roadmap

| | AWS | Azure | Google Cloud | Oracle Cloud (OCI) |
|---|---|---|---|---|
| Offline HTML simulators | Yes | Yes | Yes | Yes |
| Interactive web app (`app/`) | **Yes** | Roadmap | Roadmap | Roadmap |

The four offline HTML simulators cover **AWS, Azure, GCP, and OCI**. The interactive **Cloud Simulator web app currently supports AWS only** for hands-on CLI and Terraform work, plus the Cross-Cloud Translator, which covers all four clouds.

**Planned:** interactive backend support for **Azure, GCP, and OCI** in the web app. Azure and Google Cloud have partial local emulators (for example Azurite for Azure Storage, and Google's Pub/Sub, Firestore, and Cloud Storage emulators) that can be combined with lightweight local API mocks. OCI has no LocalStack-style emulator, so its core networking, compute, and IAM flows would use a focused mock backend.

---

## Installing the web app (Linux server or containers)

The web app can be installed **two ways**: with a **turnkey installer that runs straight on a Linux server**, or **directly in containers** with Docker Compose.

- The installer is **Linux-based** and has been **tested in a lab** (Ubuntu 24.04 LTS). Other distributions are on the test matrix below.
- The default is **HTTPS on port 443**, using a **self-signed internal TLS certificate** created automatically by Caddy. You can switch to a corporate certificate or Let's Encrypt later by re-running the installer.
- Plain **HTTP on port 80 redirects to HTTPS** on 443. Use `--http-port none` if port 80 is blocked.
- The internal app port **8088** and LocalStack port **4566** are bound to **`127.0.0.1`**, so outside users can only reach **port 443**. Moto stays internal to Docker.

**Requirements:** a Linux server with Docker Engine and the Docker Compose plugin (2.24 or newer), plus `curl`. Allow about 6 GB of disk for the container images.

### Option A: Turnkey Linux server installer (`./install.sh`)

```bash
git clone https://github.com/firehuge/Cloud-Training.git
cd Cloud-Training/app
```

**Default: HTTPS on 443 with a self-signed internal certificate**

```bash
./install.sh
```

Then open `https://<server-ip>/`. Browsers show a warning for the self-signed certificate until you trust Caddy's root certificate or install your own certificate. The installer's last lines show how to copy the root certificate out of the container.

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

**Air-gapped or offline server.** On an internet-connected computer, build one bundle (about 1 GB):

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

**Local development: plain HTTP on port 8088**

```bash
cd Cloud-Training/app
docker compose up -d --build
# open http://localhost:8088
```

### Linux OS compatibility matrix

| Operating system | Status | Notes |
|---|---|---|
| Ubuntu 24.04 LTS | **Tested in lab** | HTTPS 443, Docker Engine, UFW |
| Ubuntu 22.04 LTS | Planned / Untested | |
| Debian 12 (Bookworm) | Planned / Untested | |
| Rocky Linux 9 / RHEL 9 | Planned / Untested | |
| Amazon Linux 2023 | Planned / Untested | |
| Fedora Server | Planned / Untested | |

The installer targets Linux with Docker Engine and the Compose plugin. Additional Linux distributions will be tested and verified as lab resources are added. Windows and macOS are not supported by the installer at this time (the containers themselves are standard Docker images).

### Before you share it

- There is **no login by default**. Set a password (`--password`) if people you do not know can reach the server.
- **Workspaces are not private.** Anyone who knows a workspace name can open it.
- Keep it on your internal network. It is a training tool, not a hardened public service.
- Terraform providers come from a local mirror limited to the AWS, archive, and random providers, so `terraform init` works offline.

---

## Documentation

- [`docs/architecture-and-notes.md`](docs/architecture-and-notes.md): design goals and the cross-cloud service map.
- [`docs/changelog.md`](docs/changelog.md): release notes for the HTML simulators and the web app.
- [`app/README.md`](app/README.md): full web app guide, labs, settings, and tests.
- Per-cloud guides: [AWS](aws/README.md), [Azure](azure/README.md), [GCP](gcp/README.md), [OCI](oci/README.md).

AWS, Azure, Google Cloud, and Oracle Cloud are trademarks of their respective owners. This project is not affiliated with or endorsed by them.
