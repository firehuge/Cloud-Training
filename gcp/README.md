# Google Cloud Training Simulator (v1.2)

`gcp-simulator.html` is a single offline HTML file. Open it in any browser; nothing else is needed.

![GCP simulator](preview-gcp.png)

## New in v1.2

- **Native log queries:** the log page runs the Cloud Logging query language, for example `severity>=ERROR AND httpRequest.status=503`, `jsonPayload.disposition="DENIED"`, `textPayload=~"vm-web-[12]"`. It supports comparison, `:` (has), `=~`, `AND` / `OR` / `NOT`, brackets, a leading minus and timestamps. `NOT` binds first, then `OR`, then `AND`, as in the real language. The page tells you if a query is valid and points out mistakes. A cheat sheet holds 18 examples that run with one click.
- **TLS certificates:** a Certificate Manager page to create, attach, edit, expire and renew certificates. A valid `*.company.local` certificate is ready in the full environment. The browser on port 443 shows a green padlock with the certificate details, or the real error:

  | Problem on the HTTPS frontend | Browser result |
  |---|---|
  | No certificate | `ERR_SSL_PROTOCOL_ERROR` |
  | Expired | `ERR_CERT_DATE_INVALID` |
  | Name not covered | `ERR_CERT_COMMON_NAME_INVALID` |
  | Valid and matching | Green padlock |

- **Scenario & Lab Library:** 25 entries (24 tickets and one blank playground) with a story, hints and objectives that check themselves. Filter by difficulty, category and certification.
- **Exam topics:** scenarios and service pages are tagged with Associate Cloud Engineer and Cloud Digital Leader exam guide sections. This is unofficial practice, not exam questions.
- Terraform and `gcloud` exports include Certificate Manager certificates, DNS authorizations and certificate maps. Import reads them back, along with classic managed SSL certificates.

![Padlock and certificate details](preview-tls.png)
![Scenario library](preview-scenarios.png)
![Log queries and cheat sheet](preview-logs.png)

## Added in v1.1

- **Web Browser page** (top bar and sidebar): type `https://app.company.local/` and follow the request through DNS, the internet, the load balancer port, the Cloud Armor policy and a healthy backend. A failed step shows the real browser error (`ERR_NAME_NOT_RESOLVED`, `ERR_CONNECTION_TIMED_OUT`, 403, 429, 503), the exact cause and the fix. The page content is editable, and Refresh shows round robin.
- **Cloud DNS**: zones with A and CNAME records that point to a load balancer, a VM or a custom IP.
- **Cloud Armor**: allow and deny rules by source IP and path, plus rate limits. Policies can be turned on and off.
- **CIDR calculator**: network, broadcast, usable range and the 4 addresses GCP reserves, an overlap checker, and a subnet planner that creates free subnets with one click.
- **Overlap protection**: NCC spokes and VPC peerings with overlapping ranges are blocked, with an explanation.
- **Network interface page**: see and edit `nic0` on each VM (internal IP, external IP, network tags) and the firewall rules that apply to it.
- **Reference architectures**: public load-balanced web app, hub and spoke with NCC, and serverless with Cloud Storage. Each has teaching notes and a one-click load.
- The Terraform and `gcloud` exports include DNS, Cloud Armor and HTTPS.

## What's inside

- **Services:** VPC networks and subnets, routes, Cloud NAT, VPC firewall rules, Network Connectivity Center (NCC), Compute Engine VMs, Cloud Load Balancing with backend health, Cloud Functions, Cloud Storage, databases, IAM (service accounts, roles), and Cloud Logging with filtering.
- **Traffic simulator:** hop-by-hop trace with the reason and fix when a request fails.
- **25 scenarios:** see the list below.
- **IaC:** exports **Terraform HCL** (Google provider) and **`gcloud` CLI** commands. The Deployment Manager view is export-only (see accuracy notes).

## Scenarios

| # | Scenario | Difficulty | Category |
|---|---|---|---|
| 1 | Deploy a public web VM with firewall tags | Beginner | Networking |
| 2 | Load balancing and the health check firewall gotcha | Intermediate | Load Balancing & TLS |
| 3 | Connect two VPCs with Network Connectivity Center | Intermediate | Networking |
| 4 | Cloud Function, Cloud Storage and a service account | Intermediate | Serverless & Storage |
| 5 | Production outage: find and fix three faults | Senior Admin | Outage Troubleshooting |
| 6 | Lock down a public bucket with least privilege | Intermediate | Security & IAM |
| 7 | Blank playground | Beginner | Networking |
| 8 | Two-tier app from scratch with firewall tags | Intermediate | Networking |
| 9 | Stop, start and replace a VM without downtime | Beginner | Load Balancing & TLS |
| 10 | Health check range blocked by the firewall | Intermediate | Load Balancing & TLS |
| 11 | Wrong and expired certificate on an HTTPS load balancer | Intermediate | Load Balancing & TLS |
| 12 | Site not found: missing DNS record | Beginner | Networking |
| 13 | Cloud Armor blocks real customers with 403 and 429 | Senior Admin | Security & IAM |
| 14 | NCC hub with asymmetric routing | Senior Admin | Networking |
| 15 | Overlapping ranges block an NCC spoke | Senior Admin | Networking |
| 16 | A deny policy beats every allow | Senior Admin | Security & IAM |
| 17 | Service account with least privilege for Cloud Storage | Intermediate | Security & IAM |
| 18 | Public Access Prevention against allUsers | Intermediate | Serverless & Storage |
| 19 | Function fails with an IAM error: find it in the logs | Intermediate | Serverless & Storage |
| 20 | Private VM cannot reach the internet: no Cloud NAT | Beginner | Networking |
| 21 | Cloud SQL refuses an analyst: authorized networks | Beginner | Security & IAM |
| 22 | Senior outage: checkout down on Black Friday | Senior Admin | Outage Troubleshooting |
| 23 | Senior outage: HTTPS dead after a migration | Senior Admin | Outage Troubleshooting |
| 24 | Senior outage: the nightly reports stopped | Senior Admin | Outage Troubleshooting |
| 25 | Senior outage: the shared API is unreachable | Senior Admin | Outage Troubleshooting |

## Rebuild

```bash
cd gcp
node src/build.cjs     # writes gcp/gcp-simulator.html
```

## Tests

```bash
cd gcp/test
npm install playwright-core    # uses /usr/bin/google-chrome
node test.cjs                  # UI walkthrough incl. all labs (107 checks)
node v11.cjs                   # v1.1 features (77 checks)
node v12.cjs                   # v1.2 features and all scenarios (95 checks)
node polish.e2e.mjs gcp        # Reset confirmation and calculator limits (20 checks)
```

Paths are relative, so the folder can live anywhere. To use an existing copy of `playwright-core`, set `PLAYWRIGHT_CORE` to its folder. Screenshots go to `gcpval` in the system temp folder. `test/test.cjs` runs `src/test.cjs`, so there is one copy of the test.

## v1.2 verification

- 279 headless Chrome checks over `file://` passed (107 + 77 + 95), with zero console errors and zero network requests.
- All 25 scenarios run from the first objective to the last in `v12.cjs`. The original 6 labs are also walked through in `test.cjs`.
- Exported Terraform passed `terraform validate` and `terraform fmt` for 54 environments: the presets, every scenario before and after its fix, and extra certificate cases.
- The matching `gcloud` scripts passed a `bash -n` syntax check. The v1.1 commands also passed the linter in the real `gcloud` CLI; the new certificate commands have not been through it. Nothing was deployed to a live project.

## Accuracy notes

- Google retired **Deployment Manager on April 1, 2026**, so that tab is export-only and points learners to Terraform (Infrastructure Manager uses Terraform).
- Lab 2 teaches the real load balancer firewall requirement: allow `35.191.0.0/16` and `130.211.0.0/22` (health check probers) to the backends.
- GCP firewall rules are stateful and evaluated by priority; VPC firewall rules apply at the network level and can target by tags or service accounts.
- An external load balancer opens a port through its forwarding rule. VPC firewall rules do not open or close 443 on it. They decide whether health checks reach the VMs, so blocking them gives 503.
- Cloud Armor runs after the load balancer accepts the connection. A rate limit returns 429, not 403.
- `company.local` is a practice name, and the `simulator/browser` log exists only in the simulator.
- Google-managed wildcard certificates need Certificate Manager with DNS authorization. No public CA issues certificates for `.local` names, so the seeded `*.company.local` certificate is for practice only.
- Google Cloud needs a certificate before it creates an HTTPS frontend. The simulator lets you leave it off so you can see the error.
- A certificate that is still PROVISIONING shows `ERR_CERT_DATE_INVALID` here. This is a simplification: a real one is not served yet, so the connection usually fails earlier.
- Short filters such as `status=5xx` and `/regex/` exist only in this simulator. They are labelled in the cheat sheet.
