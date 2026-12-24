# Azure Training Simulator (v1.2)

`azure-simulator.html` is a single offline HTML file. Open it in any browser; nothing else is needed.

![Azure simulator](preview-azure.png)
![Web browser](preview-browser.png)
![Scenario library](preview-scenarios.png)
![Certificate padlock](preview-certificate.png)
![KQL cheat sheet](preview-logs.png)

## New in v1.2

- **Scenario & Lab Library:** the 6 labs plus 19 new scenarios. Each has a ticket or outage story, a level, exam tags, a Load Scenario button, hints, and objectives that tick themselves as you work. Filter by level, category and exam area, or search. The Senior Admin outages have four faults each.
- **Blank Playground:** one click starts an empty subscription with no goals.
- **Exam alignment:** every page and scenario names the exam areas it trains. The library has a certification map that also lists what is not simulated.
- **KQL in Azure Monitor Logs:** `where`, `sort by`, `take`, `top`, `count`, `distinct`, `project` and `summarize count() by`, with `and`, `or`, `not()`, `==`, `!=`, `=~`, `contains`, `has`, `startswith`, `in`, `between`, `matches regex` and `ago()`. The KQL Cheat Sheet has examples that run with one click. A wrong query gets the position and a suggestion. The simple search from v1.0 still works.
- **Key Vault Certificates:** create or import a certificate, complete a pending request, bind it to an Application Gateway HTTPS listener, or simulate an expired one.
- **TLS in the Web Browser:** a padlock shows the certificate's names, issuer and dates. Without a certificate you get `ERR_SSL_PROTOCOL_ERROR`, with an expired or pending one `ERR_CERT_DATE_INVALID`, and with the wrong name `ERR_CERT_COMMON_NAME_INVALID`. The Full Working Architecture comes with a valid `*.company.local` certificate.

## Scenarios

| # | Scenario | Level | Category | Exam areas |
|---|---|---|---|---|
| 1 | Deploy a public web VM | Beginner | Networking | AZ-900 2; AZ-104 3, 4 |
| 2 | Application Gateway and unhealthy probes | Beginner | Load Balancing & TLS | AZ-900 2; AZ-104 5; AZ-700 3 |
| 3 | Hub-and-spoke with Virtual WAN | Intermediate | Networking | AZ-900 2; AZ-104 4; AZ-700 2 |
| 4 | Function, Blob Storage and managed identity | Intermediate | Serverless & Storage | AZ-900 2; AZ-104 1, 2 |
| 5 | Production outage: find three faults | Intermediate | Outage Troubleshooting | AZ-104 4, 5; AZ-700 1 |
| 6 | Lock down storage and apply least privilege | Intermediate | Security & IAM | AZ-900 2; AZ-104 1, 2 |
| 7 | The private server that cannot download patches | Beginner | Networking | AZ-900 2; AZ-104 4; AZ-700 1 |
| 8 | The Allow rule that is ignored | Beginner | Networking | AZ-900 2; AZ-104 4; AZ-700 5 |
| 9 | Two names, two broken DNS records | Beginner | Networking | AZ-900 2; AZ-104 4; AZ-700 1 |
| 10 | The route that swallows traffic | Intermediate | Networking | AZ-104 4, 5; AZ-700 1 |
| 11 | Asymmetric routing through the Virtual WAN hub | Senior Admin | Networking | AZ-104 4; AZ-700 1, 2 |
| 12 | Two companies, one address range | Intermediate | Networking | AZ-104 4; AZ-700 1 |
| 13 | The certificate expired overnight | Beginner | Load Balancing & TLS | AZ-900 2; AZ-104 5; AZ-700 3 |
| 14 | One certificate, three names | Intermediate | Load Balancing & TLS | AZ-700 1, 3 |
| 15 | Add HTTPS to a site that has only HTTP | Intermediate | Load Balancing & TLS | AZ-104 4; AZ-700 3, 5 |
| 16 | Healthy servers, unhealthy probes | Intermediate | Load Balancing & TLS | AZ-104 4, 5; AZ-700 3, 5 |
| 17 | The firewall that blocked paying customers | Intermediate | Security & IAM | AZ-900 2; AZ-104 5; AZ-700 5 |
| 18 | A managed identity that cannot read a file | Intermediate | Security & IAM | AZ-900 2; AZ-104 1, 2 |
| 19 | Lock down the leaked invoices | Beginner | Serverless & Storage | AZ-900 2; AZ-104 1, 2 |
| 20 | The function that fails in silence | Intermediate | Serverless & Storage | AZ-104 1, 2, 5 |
| 21 | Survive the loss of a zone | Beginner | Load Balancing & TLS | AZ-900 1, 2; AZ-104 3; AZ-700 3 |
| 22 | Log detective: hunt the scanner with KQL | Intermediate | Outage Troubleshooting | AZ-900 3; AZ-104 5; AZ-700 5 |
| 23 | Black Friday: four faults at once | Senior Admin | Outage Troubleshooting | AZ-104 3, 4, 5; AZ-700 1, 3, 5 |
| 24 | The hardening change that took down the portal | Senior Admin | Outage Troubleshooting | AZ-104 1, 2, 4, 5; AZ-700 3, 5 |
| 25 | Migration weekend: the hub outage | Senior Admin | Outage Troubleshooting | AZ-104 4, 5; AZ-700 1, 2, 3 |

Exam areas are numbered in the order of the official study guides: AZ-900 (Fundamentals) and AZ-700 (Network Engineer) of July 2026, and AZ-104 (Administrator) of April 2026. AZ-700 is included because Application Gateway, WAF and Virtual WAN belong to that exam, not to AZ-104.

## New in v1.1

- **Web Browser:** type `https://app.company.local` and press Go. The page shows each step: DNS, internet, firewall and WAF, load balancer listener and NSG, target health, web server. When a step fails it names the rule and offers the fix. Refresh shows load balancing between servers, and you can edit the page each server returns. Every request is logged.
- **DNS:** Azure DNS zones with A, alias and CNAME records.
- **Firewall and WAF:** a WAF policy attaches to an Application Gateway; Azure Firewall attaches to a VNet. Both have an on/off switch and rules for source IP; WAF also matches paths and request rate.
- **Subnet Calculator:** network, broadcast and usable range, the five reserved addresses, a split planner, and a planner by machine count that can create the subnets. New subnets must fit their VNet and not overlap.
- **Overlap checks:** VNet peering and Virtual WAN hub connections between overlapping ranges are blocked, with the reason and fix.
- **Network interfaces:** each VM shows its NIC, IPs, public IP and an editable NSG, plus the effective security rules.
- **Reference Architectures:** 3-tier public web app, hub and spoke, and serverless with object storage. Each has when-to-use notes and a Load Architecture button.
- **IaC:** DNS records and WAF policies are included in the Bicep, ARM and Terraform exports. Azure Firewall is not exported.

## What's inside

- **Services:** Virtual Networks and subnets, route tables (UDRs), NAT Gateway, Network Security Groups, VNet peering, Virtual WAN hub, Virtual Machines, Application Gateway with backend pools and health probes, Azure Functions, Storage Accounts (Blob), managed identities, RBAC roles and assignments, and logs with filtering.
- **Traffic simulator:** hop-by-hop trace with the reason and fix when a request fails.
- **25 scenarios and labs:** see the table above.
- **IaC:** exports **Bicep**, **ARM template JSON**, and **Terraform HCL** (`azurerm`).

## Rebuild

```bash
cd azure/src
node build.js
```

## Tests

```bash
cd azure/src/test
npm install            # installs playwright-core (uses /usr/bin/google-chrome)
node web.test.js       # DNS, WAF, browser and subnet math (no browser)
node smoke.js          # every page; also regenerates src/iac-out/
node e2e.js            # full UI walkthrough, including all labs
node web.e2e.js        # the v1.1 pages, driven in Chrome
node scenarios.test.js # loads and solves scenarios 7-25, and checks wrong repairs (no browser)
node v12.test.js       # KQL, certificates and TLS (no browser)
node v12.e2e.js        # the v1.2 pages and all 25 scenarios in Chrome
node polish.e2e.mjs azure # Reset confirmation and calculator limits (20 checks)
cd .. && bash validate.sh   # Bicep compiler + terraform validate on src/iac-out/
```

`validate.sh` uses `bicep` and `terraform` from your PATH, from `azure/src/tools/` (not committed), or from the `BICEP` and `TERRAFORM` variables. `src/iac-out/` holds the exported samples. The PNG files in `src/test/` are screenshots from the test runs.

## v1.2 verification

| Suite | Checks passed |
|---|---|
| `web.test.js` | 96 |
| `scenarios.test.js` | 246 |
| `v12.test.js` | 250 |
| `e2e.js` | 172 |
| `web.e2e.js` | 88 |
| `v12.e2e.js` | 304 |
| `validate.sh` (Bicep, ARM, Terraform) | 64 |

- No check failed. The Chrome tests ran with no console errors and no network requests.
- The Bicep, ARM and Terraform exports of the scenarios, both broken and repaired, passed another 252 compiler and `terraform validate` checks. Scenarios 1 and 4 start without a network and were left out.
- For one sample (`stress`), the Bicep decompiler cannot turn the ARM JSON back into Bicep because it reports a cycle between a hub and its route table. That sample's generated Bicep and Terraform both pass.
- **Changed in v1.2:** `https://` to the gateway's IP address, or to a name two levels deep such as `a.b.dev.company.local`, now fails with a name mismatch, as in a real browser. One v1.1 check in `web.test.js` was updated for this.

## Accuracy notes

- Role definition IDs, NSG rule priorities, and route priorities were checked against Microsoft documentation.
- NSGs have the built-in default rules (for example `DenyAllInBound`); lower priority numbers are evaluated first.
- Application Gateway health probes originate from the gateway's own subnet, not from the `AzureLoadBalancer` service tag, so NSGs on backend subnets must allow the gateway subnet.
- If a web server's NSG blocks the gateway, the visitor gets **502**, not a timeout, because the Application Gateway itself still answers. A timeout means the gateway's own NSG blocked the visitor.
- Alias records point at the gateway's public IP, as in Azure.
- **Simplified:** Azure Firewall is one switch per VNet, without its own subnet and routes. WAF managed rules and API Management are not simulated. Each VM has one NIC. The `BrowserRequests` and `DnsQueries` log tables exist only in the simulator.
- Certificate names are checked as a browser does: a wildcard covers one level only, so `*.company.local` does not cover `company.local` or `a.b.company.local`. The name is checked before the date.
- Contributor does not include blob data. Reading a blob with an identity needs a data role such as Storage Blob Data Reader.
- **Simplified:** real Azure checks the certificate when you save an HTTPS listener. The simulator lets you bind a pending or expired one, or none, so that you can see the browser error. A real gateway reads Key Vault with a user-assigned managed identity. Each listener has one certificate, and a public CA would not issue one for a `.local` name.
- **Simplified:** log tables have short column names such as `status` and `dport`, and a query may leave out the table name. In real Log Analytics a query starts with a table, and the column names are longer.
- **Simplified:** WAF rules here match the start of a path. Real WAF policies have more match types and managed rule sets.
- Certificates are not exported to IaC. The templates take the listener certificate as a parameter.
- Not simulated: Azure Load Balancer, VPN Gateway, ExpressRoute, private endpoints, scale sets, backup, Azure Policy, alerts and cost management.
