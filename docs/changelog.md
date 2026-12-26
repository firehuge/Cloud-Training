# Changelog

## v1.0 (2026-12-23): initial release of the four offline HTML simulators

- **AWS** (`aws/aws-simulator.html`): VPC, subnets, route tables, IGW/NAT, Security Groups, NACLs, Transit Gateway, EC2, ALB with target groups and health checks, Lambda, S3, IAM, traffic simulator, filterable CloudWatch / flow / access logs, 6 guided labs, CloudFormation and Terraform export/import. 86/86 browser checks, 92 engine/template checks; cfn-lint and terraform validate passed.
- **Azure** (`azure/azure-simulator.html`): VNets, subnets, route tables, NAT Gateway, NSGs, peering, Virtual WAN hub, VMs, Application Gateway with probes, Functions, Blob Storage, managed identities, RBAC, logs, traffic simulator, 6 guided labs, Bicep, ARM, and Terraform export. 172/172 browser checks; Bicep compiler and terraform validate passed for 9 test sets.
- **GCP** (`gcp/gcp-simulator.html`): VPC networks, subnets, routes, Cloud NAT, firewall rules, NCC, Compute Engine, load balancing with backend health, Cloud Functions, Cloud Storage, IAM, Logging, traffic simulator, 6 guided labs, Terraform and gcloud export. 107/107 browser checks; terraform validate and gcloud validation passed.
- **OCI** (`oci/oci-simulator.html`): VCNs, subnets, route tables, gateways, Security Lists, NSGs, DRG, compute, Load Balancer with backend health, Functions, Object Storage, Autonomous Database, IAM, Logging, traffic simulator, 6 guided labs, Resource Manager Terraform and oci CLI export. 136/136 browser checks; terraform validate (11 environments) and oci CLI validation passed.
- Added source parts, tests, preview screenshots, per-cloud READMEs, and project docs.

### Planned
- **v1.1:** CIDR/subnet calculator, IP overlap checks, ENI/NIC controls, reference architectures, teaching notes, visual polish.
- **Phase 2:** interactive "Cloud Packet Tracer" app with real AWS CLI and Terraform labs against simulated accounts.

## v1.1 (2026-12-23)
Upgraded all four offline HTML simulators (`aws/`, `azure/`, `gcp/`, `oci/`) with end-to-end web testing, networking guardrails, and repo-relative build/test paths:
- **Simulated Web Browser + DNS + WAF/Firewall:** Route 53 / Azure DNS / Cloud DNS / OCI DNS zones & records, WAF/Firewall rules, and a built-in mini-browser (`https://app.company.local/`) rendering live backend webpages with round-robin refresh and realistic error pages (`ERR_NAME_NOT_RESOLVED`, `403`, `429`, `ERR_CONNECTION_TIMED_OUT`, `502`/`503`) pointing to the exact failing hop.
- **CIDR & Subnet Calculator + IP Overlap Detection:** Subnet math with cloud-specific reserved IPs (AWS 5, Azure 5, GCP 4, OCI 3), 1-click subnet creation, and CIDR overlap blocking across TGW / Virtual WAN Hub / NCC / VPC Peering / DRG attachments.
- **Explicit ENI / NIC / VNIC controls** and **3 Reference Architectures** per cloud with teaching notes.
- **Verification:** 1,137 total automated checks passing (AWS 380/380, Azure 354/354, GCP 183/183, OCI 220/220), zero external network requests, and updated IaC validations (Terraform, CloudFormation, Bicep/ARM, gcloud, OCI CLI).

## Phase 2 — Cloud Packet Tracer App (2026-12-24)
Added the Dockerized interactive **Cloud Packet Tracer** web app in `app/`:
- Runs real `terraform` (`init`/`plan`/`apply`/`destroy`) and `aws` CLI commands against two switchable local simulated AWS engines: **LocalStack 4.14.0** (pinned because `latest` requires an account token; runs real Lambda) and **Moto 5.2.7** (adds ELBv2/ALB support).
- Live SVG topology canvas, hop-by-hop packet and web page tracer, CloudWatch log viewer, CIDR calculator, optional `APP_PASSWORD` protection, and **7 auto-verified labs** (including Lab 6 drift/destroy and Lab 7 DNS → ALB → web server fault troubleshooting).
- Includes `deploy-ubuntu.sh` for single-command Ubuntu deployment on port `8088`.
- **Verification:** 348/348 automated tests passing (14 unit, 232 API across both engines, 61 LocalStack/Lambda, 41 headless Chrome UI).

## v1.2 (2026-12-24)
Upgraded all four offline HTML simulators (`aws/`, `azure/`, `gcp/`, `oci/`) to mid-level/semi-senior cert-aligned training depth:
- **25 Cert-Aligned Scenarios + Blank Playground per cloud:** Filterable scenario library with outage/ticket stories, hints, and live self-checking objectives tagged to AWS CLF-C02/SAA-C03/SOA-C03, Azure AZ-900/AZ-104/AZ-700, GCP Cloud Digital Leader/ACE, and OCI Foundations/Architect Associate topics.
- **Native Console Log Filter Syntax:** Real query parsers with clickable cheat sheets and syntax-error feedback (AWS CloudWatch filter patterns, Azure KQL, GCP Cloud Logging, OCI Logging Search).
- **TLS Certificates on HTTPS 443 Listeners:** AWS ACM, Azure Key Vault Certificates, GCP Certificate Manager, and OCI Certificates with browser padlock inspection and realistic `ERR_CERT_DATE_INVALID`, `ERR_CERT_COMMON_NAME_INVALID`, and `ERR_SSL_PROTOCOL_ERROR` errors.
- **Verification:** 2,806 total automated browser/engine/scenario checks passing with 0 console errors and 0 external network requests (AWS 1,054/1,054, Azure 1,156/1,156, GCP 279/279, OCI 317/317), plus Terraform, CloudFormation, Bicep/ARM, and OCI CLI validations.

## Phase 2 — Cloud Simulator v2.0 (2026-12-24)
Rebranded from Cloud Packet Tracer to **Cloud Simulator** and expanded `app/` into a complete cert-and-hands-on training platform:
- **Cert Prep Center:** 68 original scenario questions (34 CLF-C02, 34 SAA-C03) with explanations for every option, domain/topic filters, 20-question timed mock exam, per-domain readiness scores, study notes, and deep links to hands-on labs.
- **Cross-Cloud Translator:** 35 cloud services mapped side-by-side across AWS, Azure, GCP, and OCI with CLI commands and Terraform resources.
- **IAM Policy Evaluator & "Run as":** Evaluates Allow / Explicit Deny / Implicit Deny with the exact deciding policy statement, supports draft policy testing, and enforces IAM on "Run as" CLI commands and packet traces.
- **Expanded AWS Services & Browser TLS/WAF:** Added VPC Endpoints, VPC Peering, RDS, DynamoDB, SQS, SNS, ACM TLS certificates, and WAF (`ERR_CERT_DATE_INVALID`, `ERR_CERT_COMMON_NAME_INVALID`, `403 WAF Blocked`, and green padlock).
- **Labs 8–12 (12 total auto-verified labs):** Private S3 VPC Endpoint + IAM least privilege, Three-tier Web -> RDS/DynamoDB SG chaining, Event-driven SQS -> Lambda + DLQ, Multi-VPC Peering & CIDR overlap, and Senior Production Outage Capstone (DNS + TLS + WAF + ALB + SG + routes).
- **Progress Dashboard + Workspace Export/Import** (JSON or ZIP).
- **Verification:** 26/26 unit, 94/94 headless Chrome UI (0 console errors, 0 external requests), 223/223 LocalStack 4.14.0 API (with real Lambda execution), all Moto 5.2.7 labs/checks passing, and 93/93 post-deploy checks after `deploy-ubuntu.sh --here`.

## Phase 2 — Cloud Simulator v2.1 (2026-12-24)
Added **Azure** to the web app, next to AWS. It is optional: `./install.sh --clouds aws,azure`. The default install is still AWS only and starts no Azure container.
- **Real Azure CLI 2.94.1 and Terraform with `azurerm` 5.16.0** against the simulator `floci/floci-az:0.20.0`. Each workspace has its own simulated subscription. A local gateway answers the real Azure host names and refuses all other addresses.
- **6 Azure labs and an Azure Sandbox:** virtual network, storage, virtual machine and NSG, Key Vault, managed identity, and a broken load-balanced site to repair.
- **Cloud switch** at the top of the page, with an Azure canvas, resource forms, packet trace, subnet calculator and CLI examples.
- **Cert Prep for AZ-900 and AZ-104:** 49 original questions (24 and 25) with every option explained, domain filters, a timed mock exam, study notes and links to labs. It works without the Azure simulator.
- **Server sizing** table in both READMEs.
- **Fixed:** the Reset button in the sandbox window did nothing after you confirmed it. This also affected AWS in v2.0.
- **Verification on the installed containers:** 32/32 unit; Azure labs, `az` commands and workspace separation 171/171; Azure browser test 102/102; AWS-only install browser test 25/25; AWS browser test 94/94 on both an AWS-only and an AWS and Azure install; AWS labs on LocalStack 4.14.0 (with real Lambda execution) and Moto 5.2.7 500/500. 0 console errors and 0 external requests in every browser test. Also checked: turning Azure on and off again on a running install, uninstall, and an offline install from a bundle.

## Phase 2 — Cloud Simulator v2.2 (2026-12-24)
Easier installation, updates from the web page, and an optional PIN for each workspace.
- **One-line install** for a new server: `curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash`. Add `-s -- --clouds aws,azure` for Azure. It installs Docker CE, Compose and other missing tools on Ubuntu, Debian, Fedora, RHEL and Rocky Linux, opens the ports in `ufw` or `firewalld`, and sets SELinux labels on the shared folders.
- **Updates button:** checks GitHub Releases, verifies an Ed25519 signature and SHA-256 checksum, installs with live progress, and puts the previous version back if the new one does not start. Also on the command line as `cloud-simulator-update`, with `--from` for servers without internet.
- **Workspace PIN:** optional, 4 to 8 digits, stored only as a salted scrypt hash. Workspaces without a PIN work as before.
- **`install.sh --keep-settings`** keeps the certificate, host name and ports of the last run.
- **Security:** Terraform file functions with a literal absolute, `~` or `..` path are refused, because they could read another workspace's files.
- **Verification:** 42/42 unit; Updates window and PIN browser test 58/58; AWS browser test 94/94 on Fedora 44 and on Ubuntu 24.04; Azure browser test 102/102 on Fedora 44. 0 console errors in those runs. On both systems: one-line install, running it again, an update from the web page, and a broken release that was rolled back. Tampered, wrongly signed and older releases were refused.
- **Not tested yet:** SELinux in enforcing mode, Debian, RHEL and Rocky Linux, and an offline update that also loads an image bundle.

## Phase 2 — Cloud Simulator v2.3 (2026-12-24)
Added **Google Cloud (GCP)** to the web app alongside AWS and Azure, plus cloud checkboxes in the **Updates** panel so admins can turn optional clouds on or off directly from the browser.
- **Google Cloud simulator (`--clouds aws,gcp` or `--clouds aws,azure,gcp`):** real `gcloud` CLI and Terraform with the `hashicorp/google` provider against `floci/floci-gcp:0.16.0`. Each workspace gets its own isolated GCP project, routed through a local HTTPS gateway that answers Google API host names and blocks external addresses.
- **6 GCP labs and a GCP Sandbox:** VPC network and subnets, Cloud Storage bucket, Compute Engine VM and firewall rules, Secret Manager, IAM service account, and a broken load-balanced web app to repair, with auto-verified **Check** buttons.
- **GCP canvas, forms, packet tracer, and subnet calculator:** click-to-inspect GCP topology, resource creation forms with matching `gcloud` commands, hop-by-hop packet/HTTP tracing through forwarding rules and firewall rules, and GCP CIDR math (4 reserved addresses per subnet).
- **Cert Prep for GCP ACE and PCA:** 48 new original practice questions (24 Associate Cloud Engineer, 24 Professional Cloud Architect — 165 total across AWS, Azure, and GCP) with every option explained, domain filters, timed mock exam, study notes, and deep links to hands-on labs.
- **GUI cloud selector in the Updates panel:** choose which optional clouds (Azure, Google Cloud) are installed on your server directly from the **Updates** dialog — either together with a new signed release or on the current version — with automatic rollback if a rebuild or health check fails.
- **Verification:** 49/49 unit tests, 185/185 GCP API tests (`gcloud` CLI, Terraform apply/destroy, workspace isolation), 171/171 Azure API tests, 87/87 GCP browser UI tests, 102/102 Azure browser UI tests, 96/96 Updates & PIN UI tests, 94/94 AWS browser UI tests (0 console errors and 0 external requests across every browser test), and clean `bash -n` / `shellcheck` on all installer and updater scripts.

## Phase 2 — Cloud Simulator v2.4 (2026-12-24)
Added **automatic 30-minute idle workspace suspend and restore** so shared multi-user servers automatically free simulated cloud resources when learners step away, then bring everything back seamlessly when they return.
- **Idle timeout (default 30 minutes):** configurable via `IDLE_TIMEOUT_MINUTES` or `./install.sh --idle-timeout <minutes>` (`0` disables it; `5` to `1440` minutes supported) and preserved across `--keep-settings` runs and updates.
- **Safe auto-suspend:** tracks real user interaction without letting background canvas refreshes keep an abandoned tab alive, skips any workspace with a command or Terraform run in flight, saves a snapshot of deployed resources under the workspace folder, tears down live simulated resources (respecting `--concurrency`), and keeps all learner files, lab progress, and workspace PINs intact across restarts.
- **Automatic restore on return:** opening or using a paused workspace (after PIN unlock if protected) automatically restores Terraform configs, recorded CLI commands, and saved S3 objects, displaying a live restoring banner in the browser and refreshing the canvas when ready. Also adds manual **Pause now** / **Resume now** controls in the workspace dialog and paused banner.
- **Verification:** 57/57 unit tests (including AWS, Azure, and GCP suspend/restore snapshots, PIN preservation, restart persistence, and restore deduplication), 39/39 headless Chrome idle-suspend/restore UI tests across 3 consecutive runs (0 console errors, 0 external requests), 96/96 Updates & PIN UI tests, manual end-to-end Terraform VPC and CLI S3/SQS suspend/restore against LocalStack 4.14, and clean `bash -n` / `shellcheck -x` on `install.sh`.

## Phase 2 — Cloud Simulator v2.5 (2026-12-24)
Added **Oracle Cloud (OCI)** to the web app — completing full interactive four-cloud support (**AWS, Azure, Google Cloud, and Oracle Cloud**) with real CLIs, real Terraform providers, auto-verified labs, Cert Prep, and GUI cloud toggles in the **Updates** panel.
- **Oracle Cloud simulator (`--clouds ...,oci` or toggled in the Updates dialog):** real `oci` CLI 3.99.1 and Terraform with the `oracle/oci` 10.1.0 provider against `floci/floci-oci:0.9.1` (x86_64 image). Each workspace gets its own isolated OCI tenancy/compartment routed through a local HTTPS gateway that answers OCI API host names and blocks external addresses.
- **6 OCI labs and an OCI Sandbox:** VCN and subnets, Object Storage bucket, Compute instance with Security List/NSG, Vault and Secrets, IAM compartment and policy, and a broken load-balanced web app to repair, with auto-verified **Check** buttons.
- **OCI canvas, forms, packet tracer, subnet calculator, and idle auto-suspend:** click-to-inspect OCI topology, resource creation forms with matching `oci` CLI commands, hop-by-hop packet/HTTP tracing through load balancers, route tables, security lists, and NSGs, OCI CIDR math (3 reserved addresses per subnet), and full 30-minute idle suspend/restore support.
- **Cert Prep for OCI Foundations (1Z0-1085) and Architect Associate (1Z0-1072):** 48 new original practice questions (24 each — 213 total across all four clouds) with explanations for every option, study notes, timed mock exam, and deep links to hands-on labs.
- **Verification:** 64/64 unit tests, 99/99 live OCI API tests against `floci/floci-oci:0.9.1` (`oci` CLI, Terraform apply/destroy, workspace isolation, labs 1–6), 15/15 OCI browser UI tests (0 console errors), 97/97 Updates & PIN UI tests, 39/39 idle-suspend UI tests, full Docker image build (`INSTALL_OCI=1` and default) with offline `--network none` `oci --version` and `terraform init` smoke verification, and clean `bash -n` / `shellcheck -x` on all installer and updater scripts.

## Phase 2 — Cloud Simulator v2.6 (2026-12-25)
Added **6 Guided Courses / Learning Paths** and **10 new specialty, networking, security, CloudOps, and Terraform Cert Prep tracks** (240 new questions — 453 total across 18 exams).
- **10 new Cert Prep tracks (24 original scenario questions each, every option explained):**
  - **HashiCorp Terraform Associate (`TA-003`)** under a new **Terraform** tab in Cert Prep.
  - **AWS:** CloudOps / SysOps (`SOA-C03`), Advanced Networking Specialty (`ANS-C01`), Security Specialty (`SCS-C02`).
  - **Azure:** Network Engineer Associate (`AZ-700`), Security Engineer Associate (`AZ-500`).
  - **Google Cloud:** Professional Cloud Network Engineer (`PCNE`), Professional Cloud Security Engineer (`PCSE`).
  - **Oracle Cloud (OCI):** OCI Networking Professional (`1Z0-1124`), OCI Security Professional (`1Z0-1104`).
  - Added dedicated per-exam study notes reachable directly from the Study notes tab and fixed the vendor score note for Oracle and HashiCorp.
- **6 Guided Courses (`Courses` button in the top bar):** *Cloud Networking 101*, *Load Balancing, TLS & Outage Troubleshooting*, *IAM, Least Privilege & Zero Trust*, *Terraform from Scratch*, *Hybrid & Enterprise Networking*, and *Multi-Cloud Architect Track* — each with difficulty badge, estimated time, live completion progress bar computed from existing lab and Cert Prep progress, and direct **Open Lab**, **Read Notes**, and **Practice Exam** links (gracefully marking disabled optional clouds as `Cloud off` while keeping notes and questions usable).
- **Verification:** 66/66 unit tests (validating all 18 exams, domain weights, and all 6 courses), 126/126 headless Chrome Courses & Certs UI tests (0 console errors, 0 external requests, including AWS-only mode), 97/97 Updates & PIN UI tests (including 1280px header fit), and 39/39 idle-suspend UI tests.

## Phase 2 — Cloud Simulator v2.7 (2026-12-25)
Expanded **Azure, Google Cloud (GCP), and Oracle Cloud (OCI)** from 6 to **12 auto-verified hands-on labs each** — bringing all four clouds to **48 total auto-verified labs** (12 per cloud) with full parity across AWS, Azure, GCP, and OCI.
- **18 new auto-verified labs (Labs 7–12 for Azure, GCP, and OCI), each with starter `main.tf`, step-by-step instructions, hints, and automated `Check` verifiers:**
  - **Azure 7–12:** three-tier NSG chaining, hub-and-spoke VNet peering & CIDR overlap resolution, private storage with managed identity and Key Vault, NSG priority conflict troubleshooting, Terraform drift/lifecycle convergence, and a senior production outage capstone.
  - **Google Cloud 7–12:** three-tier network tags & firewall chaining, multi-region VPC subnets, Secret Manager & service account isolation, deny-rule priority shadowing, Terraform state/drift convergence, and a senior production outage capstone.
  - **Oracle Cloud 7–12:** multi-tier VCN with Security Lists & NSGs, multi-subnet routing, compartment/Vault/private bucket isolation, missing route/rule fault diagnosis, Terraform lifecycle convergence, and a senior production outage capstone.
- **Guided Courses & Workspace Parity:** widened workspace/progress import validation from labs 1–6 to labs 1–12 across Azure, GCP, and OCI, wired Labs 7–11 into existing Guided Courses, and added a new **Senior outage capstones** module featuring all three new Lab 12 capstones.
- **Verification:** all 18 new `main.tf` starters pass `terraform validate`; 72/72 unit tests (verifying all 48 labs fail on empty accounts, pass on realistic solved fixtures, and leave at least one step to fix on starter states); 126/126 Courses & Certs UI tests (0 console errors, 0 external requests); 97/97 Updates & PIN UI tests; 39/39 idle-suspend UI tests; and 12-lab + sandbox UI listing checks for Azure, GCP, and OCI.

## Phase 2 — Cloud Simulator v2.8 (2026-12-25)
Added a lightweight **Admin Server Status Dashboard** for shared multi-user servers (`Admin` button in the top bar).
- **Password-protected by default:** controlled via `ADMIN_PASSWORD` (or `./install.sh --admin-password <password>`, preserved across `--keep-settings` and updates), falling back to `APP_PASSWORD` when set. When neither is configured, admin endpoints remain disabled (`403`) and the modal shows setup instructions. Uses timing-safe password checks, failed-login backoff, and an `HttpOnly`, `SameSite=Strict` signed session cookie with Sign Out.
- **Live server & workspace visibility:** shows active vs. auto-paused/busy/empty workspace counts, Terraform concurrency queue depth (`running / queued / max`), total and per-workspace disk usage, Node memory, idle timeout configuration, installed clouds, status filters, search, and manual refresh.
- **One-click workspace management:** admins can **Pause** active workspaces, **Resume** paused workspaces, or **Delete** abandoned workspaces (with inline 2-step confirmation; frees deployed simulator resources first and refuses while a command is running).
- **Verification:** 80/80 unit tests (including 8 new admin auth, metrics, and action tests), 39/39 headless Chrome Admin UI tests (0 console errors, 0 external requests), 126/126 Courses & Certs UI tests, 97/97 Updates & PIN UI tests (1280px header fit verified), 39/39 idle-suspend UI tests, and clean `bash -n` / `shellcheck -x` on `app/install.sh`.

## Phase 2 — Cloud Simulator v2.9 (2026-12-25)
Added **FinOps & FOCUS Cert Prep + Guided Course**, the **Cross-Cloud Rosetta Stone & CLI Cheat Sheet**, **Printable Progress Reports & Admin CSV Export**, and **multi-cloud installer/OCI container fixes** caught during Rocky Linux 9 live testing.
- **FinOps & Cloud Cost Optimization (`FinOps` tab in Cert Prep + 7th Guided Course):**
  - Added two new original 24-question Cert Prep tracks with per-option explanations and dedicated study notes: **FinOps Certified Practitioner (`FOCP`)** and **FinOps Certified FOCUS Analyst (`FOCUS`)**, bringing the question bank to **501 original questions across 20 exams**.
  - Added the 7th Guided Course (*FinOps & Cloud Cost Optimization*) linking FinOps/FOCUS study notes, storage/lifecycle/tagging labs, and both practice exams.
- **Cross-Cloud Rosetta Stone & CLI Cheat Sheet:** searchable, category-filtered 27-row side-by-side reference comparing **AWS, Azure, Google Cloud, and Oracle Cloud** services, real CLI commands (`aws`, `az`, `gcloud`, `oci`), and Terraform resources with one-click Copy buttons, reachable from the Courses and Progress views without crowding the top bar.
- **Printable Progress Reports & Admin CSV Export:**
  - Learners can export a self-contained printable HTML summary (`cloud-simulator-progress-<workspace>.html`) of completed labs, Guided Courses, and Cert Prep readiness with zero external requests.
  - Admins can export workspace stats as RFC-4180 CSV (`GET /api/admin/export.csv`, auth-protected with spreadsheet formula-injection neutralization) directly from the Admin dashboard.
- **Multi-cloud installer & OCI container fixes (verified on Rocky Linux 9):**
  - Fixed `app/install.sh` multi-cloud compose filename construction (`docker-compose.${EXTRA#-}.yml` instead of `docker-compose-azure-gcp.yml`), added `docker-compose.azure-gcp.yml` to `ALL_FILES`, and updated `--all-clouds` to include `oci`.
  - Added `user: "1001:0"` to `floci-oci` in `app/docker-compose.oci.yml` so `floci-oci` boots cleanly under `cap_drop: [ALL]` alongside AWS, Azure, and GCP.
- **Verification:** 86/86 unit tests, 22/22 `ui-v29.mjs` (0 console errors, 0 external requests), 39/39 `ui-admin.mjs`, 137/137 `ui-courses-certs.mjs`, 97/97 `ui-updates-pin.mjs` (single-row header verified at 1024/1280/1920px), 39/39 `ui-idle-suspend.mjs`, clean `bash -n` / `shellcheck -x` on `app/install.sh`, and all 4 cloud containers verified healthy together on Rocky Linux 9.

## v3.0.0 (2026-12-25)
Added hands-on learning, debugging, and architecture inspection features across all 4 clouds:
- **Break-Fix Incident Drills:** 12 curated outage drills (3 per cloud across AWS, Azure, GCP, OCI) with `SEV-1`/`SEV-2` incident tickets, user-reported symptoms, CLI diagnostic clues, broken Terraform stacks, 3-tier hints, diff-vs-fix, and automated verification (completed drills saved in workspace progress and portable export/import).
- **Progressive Lab Hints & Diff vs. Solution:** Added 3-tier lab-specific hints (`Hint 1/3 → 3/3`) and a pure-JS unified diff viewer (`Diff vs. Solution` with `+X / -Y` line counts, Copy Solution, and optional Apply Solution) for all 48 auto-verified labs.
- **Interactive Topology Resource Inspector & SVG Export:** Clicking any resource node in Topology opens a Resource Inspector drawer with attributes and a copyable / runnable native CLI inspect command (`aws`, `az`, `gcloud`, `oci`), plus 1-click **Export SVG** producing a self-contained offline SVG with resolved inline styles.
- **Verification:** 91/91 unit tests, 50/50 `ui-v30.mjs`, 22/22 `ui-v29.mjs`, 39/39 `ui-admin.mjs`, 137/137 `ui-courses-certs.mjs`, 97/97 `ui-updates-pin.mjs`, 39/39 `ui-idle-suspend.mjs` (0 console errors, 0 external requests, single-row header at 1024/1280/1920px).

## v3.1.0 (2026-12-25)
Upgraded Cert Prep into a full exam simulator and flashcard study studio across all 5 tracks (AWS, Azure, Google Cloud, Oracle Cloud, FinOps/FOCUS):
- **Timed Mock Exam Upgrades (20 exams / 501 questions):** Added Flag for Review, clickable Question Navigator Grid with Review Flagged Only filter, Pause/Resume countdown timer (with under-5-minute warning and auto-submit at 00:00), scaled `100–1000` score report with pass/fail threshold, time taken, domain-by-domain breakdown bars, and a filterable Review Missed & Flagged walkthrough.
- **Weak-Domain Adaptive Drill:** Tracks per-domain accuracy and recently missed question IDs per workspace (persisted + portable export/import), adds a Domain Mastery readout (`Strong` / `Needs Work` / `Weak`), and offers per-exam and cross-exam Weak-Domain Drills prioritizing missed questions and lowest-scoring domains.
- **Interactive Study Flashcards (`public/flashcards.js`):** 120 curated flashcards (24 per track across AWS, Azure, GCP, OCI, FinOps/FOCUS) with track and deck filters (`All` / `Needs Review` / `Mastered`), accessible flip animation, keyboard shortcuts (`Space`, arrows, `K` Know It, `R` Review Again), Shuffle, Reset Deck, and persistent workspace mastery.
- **Verification:** 95/95 unit tests, 76/76 `ui-v31.mjs`, 50/50 `ui-v30.mjs`, 22/22 `ui-v29.mjs`, 39/39 `ui-admin.mjs`, 137/137 `ui-courses-certs.mjs`, 97/97 `ui-updates-pin.mjs`, 39/39 `ui-idle-suspend.mjs` (0 console errors, 0 external requests, single-row header at 1024/1280/1920px).

## v3.2.0 (2026-12-25)
Added instructor and team-training tools for authoring, sharing, and tracking cloud labs:
- **Custom Lab Builder & Shareable JSON Lab Packs (`server/custom-labs.js`, `public/custom-labs.js`):** Create, edit, run, export, and import custom Terraform labs (title, cloud, difficulty, scenario, starter/solution Terraform, 3 progressive hints, and safe verification checks `contains` / `not_contains` / `hcl_resource` / `hcl_valid`) as versioned `.json` packs (`cloud-simulator-lab-pack-v1`). Runs seamlessly inside the editor with Hints, Diff vs. Solution, Verify, and persistent workspace progress (included in portable export/import).
- **Admin Cohort Tags & Lab/Drill Completion Heatmap:** Added optional sanitized workspace cohort tags (editable by learners in Sandbox settings or inline by admins in the Admin Dashboard), Cohort filtering across both the workspace table and heatmap, a color-coded **48-Lab + 12-Drill Completion Heatmap** highlighting *Most Stuck / Lowest Completion* items, and the `cohort` column in Admin CSV exports (with formula-injection protection).
- **Verification:** 103/103 unit tests, 59/59 `ui-v32.mjs`, 76/76 `ui-v31.mjs`, 50/50 `ui-v30.mjs`, 22/22 `ui-v29.mjs`, 39/39 `ui-admin.mjs`, 137/137 `ui-courses-certs.mjs`, 97/97 `ui-updates-pin.mjs`, 39/39 `ui-idle-suspend.mjs` (0 console errors, 0 external requests, single-row header at 1024/1280/1920px).

## v3.2.1 (2026-12-25)
Upgraded all four standalone offline single-file HTML simulators (`aws/`, `azure/`, `gcp/`, `oci/`) and refreshed the public documentation:
- **Offline HTML Simulators — Cross-Cloud Rosetta Stone & Live FinOps Monthly Cost Estimator:** Added a searchable/filterable 27-row Cross-Cloud Rosetta Stone modal (highlighting the active cloud with Copy buttons for CLI & Terraform) and a live FinOps Monthly Cost Estimator (itemized illustrative on-demand monthly/annual estimate from live canvas resources, 1-yr/3-yr commitment previews, and context-aware optimization tips) to all four standalone single-file HTML simulators, rebuilt from source parts (`csx-extras.js`) with zero external dependencies.
- **Public Documentation Refresh:** Updated `README.md` and `app/README.md` to showcase all features through `v3.2.x` (48 labs, 12 Break-Fix Incident Drills, Custom Lab Builder & JSON Lab Packs, 501 exam questions across 20 tracks including FinOps/FOCUS, 120 Flashcards, Weak-Domain Drill, Rosetta Stone, Topology Inspector & SVG Export, and Admin Cohort Heatmap).
- **Verification:** All existing simulator suites pass plus 160/160 new `csx.e2e.mjs` checks (AWS 40/40, Azure 41/41, GCP 40/40, OCI 39/39; 0 console errors, 0 external requests), and `app/` `npm test` 103/103.

## v3.2.2 (2026-12-25)
Live Rocky Linux 9 multi-cloud emulator verification fixes across all 18 new Azure, Google Cloud, and Oracle Cloud labs (now **18/18 passing live**):
- **Database port 5432 listener (`azure-lab7`, `gcp-lab7`, `oci-lab7`):** Added `postgresql --port 5432 &` to the database VM startup script in both the starter and `_solutions/` files so the traffic tracer recognizes the database port listener.
- **GCP firewall tag parsing (`gcp-lab7`, `server/gcp-topology.js`):** Added `sourceRangesOf()` to ignore `floci-gcp`'s default `sourceRanges: ["0.0.0.0/0"]` when an ingress firewall rule specifies `sourceTags` or `sourceServiceAccounts`.
- **Azure VNet peering topology & CLI (`azure-lab8`, `server/azure-topology.js`, `server/labs-azure.js`):** Added `azureVnets()` to attach `floci-az` top-level peering entries back onto their parent VNets with inferred `Connected` / `Initiated` peering state, and updated the peering verification step to use `az network vnet peering show` (while still accepting `list`).
- **Azure VM resize & GCP instance update polish (`azure-lab11`, `gcp-lab11`, `server/labs-azure.js`, `server/hints.js`):** Updated `azure-lab11` resize guidance and hints to use `terraform apply -replace=azurerm_linux_virtual_machine.web` (working around `floci-az`'s missing `vmSizes` endpoint), and added `allow_stopping_for_update = true` to `vm-app11` in `gcp-lab11`.
- **Verification:** `app/` `npm test` 106/106 (including 3 new regression unit tests) and **18/18 live end-to-end pass** on Rocky Linux 9 across all Azure, GCP, and OCI labs 7–12.
