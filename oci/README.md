# Oracle Cloud Infrastructure (OCI) Training Simulator (v1.2)

`oci-simulator.html` is a single offline HTML file. Open it in any browser; nothing else is needed.

![OCI simulator](preview-oci.png)

## New in v1.2

- **Native log queries:** the log page runs the OCI Logging query language, for example `search "oci_lb_access" | where data.status = 502`, `search "oci_vcn_flow_logs" | where data.action = 'REJECT' | summarize count() by data.dstPort`. It supports `search`, `where`, `sort by`, `top`, `dedup` and `summarize count() by`, with `and`, `or`, `not` and `*` wildcards. The page tells you if a query is valid and points out mistakes. A cheat sheet holds 16 examples that run with one click.
- **TLS certificates:** an OCI Certificates page to create, attach, edit, expire and renew certificates. A valid `*.company.local` certificate is ready in the full environment. The browser on port 443 shows a green padlock with the certificate details, or the real error:

  | Problem on the HTTPS listener | Browser result |
  |---|---|
  | No certificate | `ERR_SSL_PROTOCOL_ERROR` |
  | Expired | `ERR_CERT_DATE_INVALID` |
  | Name not covered | `ERR_CERT_COMMON_NAME_INVALID` |
  | Valid and matching | Green padlock |

- **Scenario & Lab Library:** 25 entries (24 tickets and one blank playground) with a story, hints and objectives that check themselves. Filter by difficulty, category and certification.
- **Exam topics:** scenarios and service pages are tagged with OCI Foundations Associate (1Z0-1085) and OCI Architect Associate (1Z0-1072) topics. This is unofficial practice, not exam questions.
- Terraform and `oci` CLI exports include OCI Certificates (imported, or issued by a private CA) attached to the listener.

![Padlock and certificate details](preview-tls.png)
![Scenario library](preview-scenarios.png)
![Log queries and cheat sheet](preview-logs.png)

## Added in v1.1

- **Web Browser page** (top bar and sidebar): type `https://app.company.local/` and follow the request through DNS, the internet, the load balancer port, the WAF policy and a healthy backend. A failed step shows the real browser error (`ERR_NAME_NOT_RESOLVED`, `ERR_CONNECTION_TIMED_OUT`, 403, 429, 502 / 503), the exact cause and the fix. The page content is editable, and Refresh shows round robin.
- **OCI DNS**: zones with A and CNAME records that point to a load balancer, an instance or a custom IP.
- **OCI WAF**: allow and deny rules by source IP and path, plus rate limits. Policies can be turned on and off.
- **CIDR calculator**: network, broadcast, usable range and the 3 addresses OCI reserves, an overlap checker, and a subnet planner that creates free subnets with one click.
- **Overlap protection**: DRG attachments with overlapping ranges are blocked, with an explanation.
- **VNIC page**: see and edit the primary VNIC of each instance (public IP, NSGs) and every rule that applies to it.
- **Reference architectures**: public load-balanced web app, hub and spoke with a DRG, and serverless with Object Storage. Each has teaching notes and a one-click load.
- The Terraform and `oci` CLI exports include DNS, WAF and HTTPS.

## What's inside

- **Services:** VCNs and subnets, route tables, Internet / NAT / Service Gateways, Security Lists, Network Security Groups (NSGs), Dynamic Routing Gateway (DRG), compute instances, Load Balancer with backend sets and health checks, Functions, Object Storage, Autonomous Database, IAM (users, groups, dynamic groups, policies), and Logging with filtering.
- **Traffic simulator:** hop-by-hop trace with the reason and fix when a request fails.
- **25 scenarios:** see the list below.
- **IaC:** exports **OCI Resource Manager Terraform HCL** and an **`oci` CLI** deployment script.

## Scenarios

| # | Scenario | Difficulty | Category |
|---|---|---|---|
| 1 | Deploy a public web instance | Beginner | Networking |
| 2 | Load Balancer and CRITICAL backends | Intermediate | Load Balancing & TLS |
| 3 | Connect two VCNs with a DRG | Intermediate | Networking |
| 4 | Function that writes to Object Storage | Intermediate | Serverless & Storage |
| 5 | Production outage: three real bugs | Senior Admin | Outage Troubleshooting |
| 6 | Private storage and least privilege | Intermediate | Security & IAM |
| 7 | Blank playground | Beginner | Networking |
| 8 | Public web server from scratch, down to the VNIC | Intermediate | Networking |
| 9 | Stop, start and terminate an instance without downtime | Beginner | Load Balancing & TLS |
| 10 | Stateless rule without a return rule | Senior Admin | Networking |
| 11 | Private Object Storage: Service Gateway or NAT Gateway | Intermediate | Serverless & Storage |
| 12 | Wrong and expired certificate on listener 443 | Intermediate | Load Balancing & TLS |
| 13 | Site not found: missing DNS record | Beginner | Networking |
| 14 | OCI WAF blocks real customers with 403 and 429 | Senior Admin | Security & IAM |
| 15 | DRG with asymmetric routing between two VCNs | Senior Admin | Networking |
| 16 | Overlapping CIDR blocks a DRG attachment | Senior Admin | Networking |
| 17 | Policy verbs: inspect, read, use and manage | Intermediate | Security & IAM |
| 18 | Dynamic Group and policy for a function | Intermediate | Security & IAM |
| 19 | Lock down a public bucket without breaking the site | Beginner | Serverless & Storage |
| 20 | Autonomous DB private endpoint is unreachable | Intermediate | Outage Troubleshooting |
| 21 | Hunt an outage with the Logging query language | Intermediate | Outage Troubleshooting |
| 22 | Senior outage: checkout down on Black Friday | Senior Admin | Outage Troubleshooting |
| 23 | Senior outage: HTTPS dead after a migration | Senior Admin | Outage Troubleshooting |
| 24 | Senior outage: uploaded files are never processed | Senior Admin | Outage Troubleshooting |
| 25 | Senior outage: the shared API is unreachable | Senior Admin | Outage Troubleshooting |

## Rebuild

```bash
cd oci
node src/build.mjs     # writes oci/oci-simulator.html
```

## Tests

```bash
cd oci/test
npm install playwright-core    # for the browser test (uses /usr/bin/google-chrome)
node oci-ui.mjs                # UI walkthrough incl. all labs (144 checks)
node v11.cjs                   # v1.1 features (78 checks)
node v12.cjs                   # v1.2 features and all scenarios (95 checks)
bash oci-iac-check.sh          # terraform validate + fmt, bash -n, and oci CLI flag checks
node polish.e2e.mjs oci        # Reset confirmation and calculator limits (20 checks)
```

`oci-cli-check.py` is called by `oci-iac-check.sh`.

Paths are relative, so the folder can live anywhere. To use an existing copy of `playwright-core`, set `PLAYWRIGHT_CORE` to its folder. `oci-iac-check.sh` still expects Terraform and the OCI CLI Python environment under `/tmp/ocitools`, and an initialised provider folder at `/tmp/ocitf/full`.

## v1.2 verification

- 317 headless Chrome checks over `file://` passed (144 + 78 + 95), with zero console errors and zero network requests.
- All 25 scenarios load, and the 19 new ones also run from the first objective to the last in `v12.cjs`. The original 6 labs are solved in `oci-ui.mjs`.
- Exported Terraform passed `terraform validate` and `terraform fmt` for 31 test environments, including every scenario's starting point.
- All 1,584 generated `oci` commands for those environments passed a flag check against the installed OCI CLI. Nothing was deployed to a live tenancy.

## Accuracy notes

- Security Lists are attached to subnets; NSGs attach to VNICs. Traffic is allowed only if the Security List or an NSG permits it, matching OCI behavior.
- Private access to Object Storage goes through a Service Gateway.
- Functions get identity through dynamic groups and permission through policies, with no stored passwords.
- OCI allows separate VCNs with the same range. This trainer blocks attaching both to one DRG, because they could not route to each other.
- OCI WAF runs inside the Load Balancer, after the listener accepts the connection. A rate limit returns 429, not 403. OCI Network Firewall is not simulated.
- The primary private IP of a VNIC cannot be changed in OCI, so it is read-only here.
- A real Load Balancer cannot call a function directly. Use OCI API Gateway. The exported code says so.
- `company.local` is a practice name, and the `simulator_dns` and `simulator_browser` logs exist only in the simulator.
- The console writes the log name as `"compartment/loggroup/log"`. Here the log group name is enough. Only the operators listed above run in the simulator.
- A Load Balancer needs a certificate before it accepts an HTTPS listener. The simulator lets you leave it off so you can see the error.
- Public browsers do not trust a certificate from an OCI private CA. The simulator checks dates and names, not who issued the certificate.
- No public CA issues certificates for `.local` names, so the seeded `*.company.local` certificate is for practice only.
- A PENDING certificate shows `ERR_CERT_DATE_INVALID` here. This is a simplification: a real one cannot be served yet.
- Short filters such as `status>=500` exist only in this simulator. They are labelled in the cheat sheet.
- Exam tags name topic areas only. Check Oracle's current exam page for the official objectives and weights.
