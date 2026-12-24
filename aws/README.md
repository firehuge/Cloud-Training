# AWS Training Simulator (v1.2)

`aws-simulator.html` is a single offline HTML file. Open it in any browser; nothing else is needed.

![Topology](preview-topology.png)
![Web browser](preview-browser.png)
![ALB traffic](preview-alb-traffic.png)
![CloudWatch Logs](preview-cloudwatch.png)
![Scenario library](preview-scenarios.png)
![Certificate padlock](preview-certificate.png)
![Log filter cheat sheet](preview-logs.png)

## New in v1.2

- **Scenario & Lab Library:** the 6 labs plus 19 new scenarios. Each has a ticket or outage story, a level, exam tags, a Load Scenario button, hints, and objectives that tick themselves as you work. Filter by level, category and exam area, or search. The three Senior Admin outages at the end have four faults each.
- **Blank Playground:** one click starts an empty account with no goals.
- **Exam alignment:** every page and scenario names the exam areas it trains. The library has a certification map that also lists what is not simulated.
- **CloudWatch filter patterns:** the log search accepts the native syntax: `ERROR -DEBUG`, `?ERROR ?WARN`, `"exact phrase"`, space-delimited patterns such as `[..., status_code = 5*, ...]`, and JSON patterns such as `{ $.statusCode = 502 }`. A cheat sheet has examples that run with one click, and a wrong pattern gets an explanation. The simple search from v1.0 still works.
- **Certificate Manager (ACM):** request a certificate, validate it by DNS or email, attach it to an HTTPS listener, or simulate an expired one.
- **TLS in the Web Browser:** a padlock shows the certificate's names, issuer and dates. Without a certificate you get `ERR_SSL_PROTOCOL_ERROR`, with an expired or pending one `ERR_CERT_DATE_INVALID`, and with the wrong name `ERR_CERT_COMMON_NAME_INVALID`. The Full Working Architecture comes with a valid `*.company.local` certificate.

## Scenarios

| # | Scenario | Level | Category | Exam areas |
|---|---|---|---|---|
| 1 | Deploy a public web server in a VPC | Beginner | Networking | CLF-C02 3; SAA-C03 1; SOA-C03 5 |
| 2 | ALB high availability and unhealthy targets | Beginner | Load Balancing & TLS | CLF-C02 3; SAA-C03 2; SOA-C03 2 |
| 3 | Multi-VPC networking with Transit Gateway | Intermediate | Networking | SAA-C03 3; SOA-C03 5 |
| 4 | Serverless: Lambda, S3 and IAM | Beginner | Serverless & Storage | CLF-C02 3; SAA-C03 1, 2 |
| 5 | Production outage troubleshooting | Intermediate | Outage Troubleshooting | SAA-C03 2; SOA-C03 1, 5 |
| 6 | S3 and IAM least privilege | Beginner | Security & IAM | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 7 | Build a two-tier network from scratch | Beginner | Networking | CLF-C02 3; SAA-C03 1; SOA-C03 5 |
| 8 | Retire a server without dropping customers | Beginner | Load Balancing & TLS | CLF-C02 3; SAA-C03 2; SOA-C03 2 |
| 9 | The network ACL that forgot the way back | Intermediate | Networking | SAA-C03 1; SOA-C03 5, 1 |
| 10 | The private server that cannot download patches | Intermediate | Networking | CLF-C02 3; SAA-C03 1; SOA-C03 5 |
| 11 | The certificate expired overnight | Intermediate | Load Balancing & TLS | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 12 | One certificate, two names | Intermediate | Load Balancing & TLS | SAA-C03 1; SOA-C03 4, 5 |
| 13 | Two broken DNS records | Beginner | Networking | CLF-C02 3; SAA-C03 2; SOA-C03 5 |
| 14 | The firewall that blocked paying customers | Intermediate | Security & IAM | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 15 | Works in one zone, fails in the other | Senior Admin | Networking | SAA-C03 2, 3; SOA-C03 5 |
| 16 | Two companies, one address range | Senior Admin | Networking | SAA-C03 1, 3; SOA-C03 5 |
| 17 | An Allow that does not work | Intermediate | Security & IAM | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 18 | Take the access keys off the server | Intermediate | Security & IAM | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 19 | A public bucket that is not public | Intermediate | Serverless & Storage | CLF-C02 2; SAA-C03 1; SOA-C03 4 |
| 20 | The function that fails in silence | Intermediate | Serverless & Storage | CLF-C02 3; SAA-C03 1; SOA-C03 1 |
| 21 | The load balancer is fine, so why 503? | Beginner | Load Balancing & TLS | CLF-C02 2; SAA-C03 1; SOA-C03 5 |
| 22 | Log detective: find the scanner | Intermediate | Security & IAM | SAA-C03 1; SOA-C03 1, 4 |
| 23 | Black Friday: four faults at once | Senior Admin | Outage Troubleshooting | SAA-C03 1, 2; SOA-C03 1, 5 |
| 24 | The hardening change that took down the portal | Senior Admin | Outage Troubleshooting | SAA-C03 1, 2; SOA-C03 2, 5 |
| 25 | Migration weekend: the hybrid outage | Senior Admin | Outage Troubleshooting | SAA-C03 1, 2; SOA-C03 1, 4, 5 |

Exam areas are the domain numbers in the official guides for CLF-C02 (Cloud Practitioner), SAA-C03 (Solutions Architect - Associate) and SOA-C03 (CloudOps Engineer - Associate).

## New in v1.1

- **Web Browser:** type `https://app.company.local` and press Go. The page shows each step: DNS, internet, firewall and WAF, load balancer listener and security groups, target health, web server. When a step fails it names the rule and offers the fix. Refresh shows load balancing between servers, and you can edit the page each server returns. Every request is logged.
- **DNS:** Route 53 hosted zones with A, alias and CNAME records.
- **Firewall and WAF:** AWS WAF attaches to an ALB; AWS Network Firewall attaches to a VPC. Both have an on/off switch and rules for source IP; WAF also matches paths and request rate.
- **Subnet Calculator:** network, broadcast and usable range, the five reserved addresses, a split planner, and a planner by machine count that can create the subnets. New subnets must fit their VPC and not overlap.
- **Overlap checks:** the simulator blocks Transit Gateway attachments between VPCs whose ranges overlap and explains why.
- **Network interfaces:** each EC2 instance shows its ENI, IPs and editable security groups.
- **Reference Architectures:** 3-tier public web app, hub and spoke, and serverless with object storage. Each has when-to-use notes and a Load Architecture button.
- **IaC:** DNS records and WAF rules are included in the CloudFormation and Terraform exports. AWS Network Firewall is not exported.

## What's inside

- **Services:** VPCs, subnets, route tables, Internet Gateways, NAT Gateways, Security Groups, Network ACLs, Transit Gateway, EC2, Application Load Balancer with target groups and health checks, Lambda, S3, IAM (users, roles, policies), VPC Flow Logs, ALB access logs, and CloudWatch Logs with filtering.
- **Traffic simulator:** hop-by-hop trace of a request with the reason and fix when it fails.
- **Presets:** Full Working Architecture (opens with `web-2` intentionally failing its health check so you can diagnose an unhealthy ALB target), Broken Prod Troubleshooting, and an empty sandbox.
- **25 scenarios and labs:** see the table above.
- **IaC:** exports and imports **CloudFormation (YAML)** and **Terraform HCL**.

## Rebuild

```bash
cd aws
node src/build.js      # joins src/ parts into aws/aws-simulator.html
```

## Tests

The browser tests use `playwright-core` and a local Google Chrome at `/usr/bin/google-chrome`.

```bash
cd aws/test
npm install             # installs playwright-core
node engine.test.js     # engine checks (no browser)
node web.test.js        # DNS, WAF, browser and subnet math (no browser)
node iac.test.js        # IaC export/import round trip; writes to <temp>/aws-sim-iac, or set OUT
node smoke.js           # every view: overflow and console errors
node e2e.js             # full UI walkthrough, including all labs
node web.e2e.js         # the v1.1 pages, driven in Chrome
node scenarios.test.js  # loads and solves scenarios 7-25 (no browser)
node v12.test.js        # filter patterns, certificates and TLS (no browser)
node v12.e2e.js         # the v1.2 pages and all 25 scenarios in Chrome
node polish.e2e.mjs aws # Reset and Clear logs confirmations, calculator limits (26 checks)
```

Validate exported templates with the real tools:

```bash
export OUT=/tmp/aws-sim-iac && node iac.test.js
cfn-lint $OUT/<name>.yaml
cd $OUT/<name> && terraform init && terraform validate && terraform fmt -check
```

## v1.2 verification

| Suite | Checks passed |
|---|---|
| `engine.test.js` | 58 |
| `web.test.js` | 109 |
| `iac.test.js` | 40 |
| `scenarios.test.js` | 330 |
| `v12.test.js` | 136 |
| `e2e.js` | 86 |
| `web.e2e.js` | 90 |
| `v12.e2e.js` | 205 |

- No check failed. The Chrome tests ran with no console errors and no network requests.
- The Terraform exports of the starting state of all 25 scenarios, plus the full architecture, passed `terraform validate` and `fmt`. `cfn-lint` reports no errors on their CloudFormation, except for scenarios 1 and 4, which start empty: CloudFormation requires at least one resource.
- **Changed in v1.2:** `https://` to the load balancer's own DNS name or IP address, or to a name two levels deep such as `a.dev.company.local`, now fails with a name mismatch, as in a real browser. Three v1.1 checks in `web.test.js` were updated for this.

## Accuracy notes

- Security Groups are stateful and Network ACLs are stateless, evaluated by rule number, as in AWS.
- Subnets are public only when their route table sends `0.0.0.0/0` to an Internet Gateway; private subnets reach the internet through a NAT Gateway.
- ALB health checks and target states follow target group settings; unhealthy targets are removed from routing, and an ALB with no healthy targets returns 503.
- Transit Gateway routing requires attachments and routes in both the TGW route table and the VPC route tables.
- IAM evaluation follows explicit deny > allow > implicit deny.
- If a web server's security group blocks the load balancer, the visitor gets **503**, not a timeout, because the ALB itself still answers. A timeout means the ALB's own security group blocked the visitor.
- **Simplified:** a real Transit Gateway accepts overlapping VPCs but cannot route to both; the simulator blocks the attachment so the mistake is visible.
- **Simplified:** Network Firewall is one switch per VPC, without its own subnets and routes. WAF managed rule groups and API Gateway are not simulated. Each instance has one network interface.
- Certificate names are checked as a browser does: a wildcard covers one level only, so `*.company.local` does not cover `company.local` or `a.b.company.local`. The name is checked before the date.
- Public ACM certificates are valid for 198 days, the limit since February 2026.
- **Simplified:** a real ALB refuses a certificate that is not issued. The simulator lets you attach a pending or expired one so that you can see the browser error. Each HTTPS listener has one certificate, without SNI. A public CA would not issue a certificate for a `.local` name.
- **Simplified:** when every target is unhealthy, a real ALB usually sends requests to all of them anyway (fail open). The simulator returns 503 so that the fault is easy to see. A real 503 most often means that the target group has no registered targets.
- **Simplified:** JSON patterns also match flow logs and ALB logs here. In real CloudWatch they work only on logs written as JSON, and ALB access logs go to S3 by default.
- Billing and pricing (CLF-C02 domain 4) and several services, such as RDS, DynamoDB, CloudFront and Auto Scaling, are not simulated.
