# Cloud Simulators: architecture and notes

## Design goals

- **Free training aid.** Cloud training courses and lab accounts can be expensive. These tools let learners and their peers learn cloud basics hands-on at no cost.
- **"Cisco Packet Tracer for cloud."** Like Packet Tracer, people should be able to build a topology, send test traffic, watch what happens, break things, and fix them, and the skills should translate directly to real cloud environments.
- **Offline and zero install.** Phase 1 is one HTML file per cloud that opens in any browser, including locked-down work PCs that only allow HTML-based tools.
- **Realistic, portal-like feel.** Not an exact copy of each console, but laid out so learners recognize the real portal.
- **Teach, don't just simulate.** Teaching notes, guided labs, common reference architectures, and day-to-day tasks: build a network, create subnets, deploy a VM, attach a NIC with a security group, change security rules, send test traffic and read the logs, create storage and upload a file.
- **Real IaC.** Each cloud's native IaC alongside Terraform, so what learners build maps to deployable templates.
- **Accurate IP behavior.** A CIDR/subnet calculator and overlap detection so address ranges cannot conflict, for example when several networks attach to a hub (TGW, Virtual WAN, NCC, DRG), just like a live account.
- **Version controlled.** All code, notes, and history live in this repository, [`firehuge/Cloud-Training`](https://github.com/firehuge/Cloud-Training).

## Cross-cloud service mapping

| Concept | AWS | Azure | Google Cloud | Oracle OCI |
|---|---|---|---|---|
| Private network | VPC | Virtual Network (VNet) | VPC network | Virtual Cloud Network (VCN) |
| Subnet | Subnet (zonal) | Subnet | Subnet (regional) | Subnet (regional or AD-specific) |
| Routing | Route table | Route table (UDR) | Routes | Route table |
| Internet access | Internet Gateway | Public IP / Internet routing | Default internet gateway route | Internet Gateway |
| Outbound-only internet | NAT Gateway | NAT Gateway | Cloud NAT | NAT Gateway |
| Private access to storage | Gateway VPC Endpoint | Service Endpoint / Private Endpoint | Private Google Access | Service Gateway |
| Instance firewall | Security Group (stateful) | NSG (stateful) | VPC firewall rules (stateful) | NSG (stateful) |
| Subnet firewall | Network ACL (stateless) | NSG on subnet | n/a (VPC-level rules) | Security List |
| Network interface | Elastic Network Interface (ENI) | Network Interface (NIC) | Network interface (vNIC) | VNIC |
| Hub connectivity | Transit Gateway | Virtual WAN hub / VNet peering | Network Connectivity Center / VPC peering | Dynamic Routing Gateway (DRG) / peering |
| Layer 7 load balancer | Application Load Balancer | Application Gateway | Application Load Balancer | Load Balancer |
| Health status | Target group health | Backend pool / probe health | Backend health | Backend set health (OK / WARNING / CRITICAL) |
| Virtual machine | EC2 | Virtual Machine | Compute Engine | Compute instance |
| Object storage | S3 | Blob Storage (Storage Account) | Cloud Storage | Object Storage |
| Serverless | Lambda | Azure Functions | Cloud Functions | OCI Functions |
| Identity and access | IAM users, roles, policies | Entra ID, managed identities, RBAC | IAM, service accounts | IAM users, groups, dynamic groups, policies |
| Workload identity | IAM role on instance | Managed identity | Service account on VM | Instance principal / dynamic group |
| Logs | CloudWatch Logs, VPC Flow Logs | Monitor logs / diagnostics, NSG flow logs | Cloud Logging, VPC Flow Logs | Logging, VCN Flow Logs |
| Native IaC | CloudFormation | Bicep / ARM templates | Deployment Manager (retired 2026-04-01), Infrastructure Manager | Resource Manager (Terraform) |
| CLI | `aws` | `az` | `gcloud` | `oci` |

## IaC coverage (v1.0)

| Cloud | Terraform | Native |
|---|---|---|
| AWS | Export / import HCL | CloudFormation YAML (export / import) |
| Azure | Export HCL (`azurerm` 4.x) | Bicep and ARM JSON |
| GCP | Export HCL (Google provider) | `gcloud` CLI commands; Deployment Manager export-only |
| OCI | Export HCL (Resource Manager) | `oci` CLI deployment script |

## Accuracy findings from v1.0 testing

- **GCP:** Deployment Manager was retired on April 1, 2026; the simulator marks it export-only and points to Terraform. Load balancer health checks come from `35.191.0.0/16` and `130.211.0.0/22`.
- **Azure:** Application Gateway health probes originate from the gateway's own subnet, not from the `AzureLoadBalancer` service tag. Role IDs, NSG priorities, and route priorities were checked against Microsoft docs.
- **AWS:** The Full Working Architecture preset starts with `web-2` failing its ALB health check, so learners see an unhealthy target right away.
- **OCI:** Exported Terraform and every generated `oci` CLI command were validated against Oracle's real provider and CLI.

## Phase 2: "Cloud Packet Tracer" app

- **Where:** A Linux server with Docker and Docker Compose installed (tested in a lab on Ubuntu 24.04). The recommended installer serves HTTPS on port 443; see [`app/README.md`](../app/README.md).
- **What:** an interactive app that reuses the Phase 1 simulation engines and adds real tooling:
  - Real `aws` CLI and Terraform labs that deploy into simulated cloud accounts (for example LocalStack for AWS), so learners write Terraform, run `plan`/`apply`, and inspect the result.
  - Start with AWS, then Azure, GCP, and OCI.
  - Visual topology, traffic simulation, health, and logs like the HTML tools, with a "cloud Packet Tracer" canvas.
- **Priority:** if the app runs into trouble, finish and polish the AWS simulator first, then the others. Terraform training is a major bonus.

## v1.1 plan (HTML)

- CIDR / subnet calculator.
- Overlap detection across hub attachments.
- Explicit ENI / NIC attachment with security groups.
- Reference architecture gallery and deeper teaching notes.
- Visual polish toward a native portal feel.
