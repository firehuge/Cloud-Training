# Cloud Simulator (AWS, Azure, Google Cloud, and Oracle Cloud)

Packet Tracer, but for cloud. You build a network with real Terraform and the real AWS CLI, Azure CLI, Google Cloud (`gcloud`) CLI, or Oracle Cloud (`oci`) CLI, see it drawn as you build it, then send a packet or open a simulated web page and find out which hop blocks it.

![The capstone lab: 200 OK with a valid certificate](preview-app.png)

Everything runs against a simulated AWS account, Azure subscription, GCP project, or OCI tenancy. No cloud account, key or bill is involved.

AWS is always on. Azure, Google Cloud (GCP), and Oracle Cloud (OCI) are optional and off by default: turn them on with `--clouds` (for example `--clouds aws,azure,gcp,oci`) or toggle them directly in the web UI under **Updates**.

## What is inside

| Part | What it does |
| --- | --- |
| AWS / Azure switch | At the top of the page. Each cloud keeps its own resources, projects and lab progress. |
| Canvas | Live drawing of the simulated account: VPCs, subnets, gateways, endpoints, peering, instances, load balancers, databases, queues, topics, certificates, web firewalls, DNS. On Azure: resource groups, virtual networks, subnets, network security groups, virtual machines, load balancers, storage accounts, key vaults, managed identities. Click anything to inspect or change it. |
| Add resources | Create common resources from a form. Each one shows the matching AWS CLI or Azure CLI command. |
| Send packet | Traces a connection hop by hop through routes, NACLs, security groups, NAT, Transit Gateway or peering and load balancers, in both directions. On Azure it follows public IPs, load balancer rules and probes, and network security group rules in priority order. It names the rule that allowed or blocked it. A web address opens in a small simulated browser, with a padlock or the certificate error a real browser would show. |
| Terraform | Edit `.tf` files, then run init, plan, apply and destroy. |
| AWS CLI | Run `aws ...` commands. `aws <service> <command> help` works too. **Run as** sends them with the permissions of a role or user you choose. |
| Azure CLI | Run `az ...` commands. You are signed in already. |
| IAM (AWS) | Ask whether a role or user may do something. The answer is Allow, Explicit Deny or Implicit Deny, with the exact policy statement that decided it. You can try a draft policy without saving it. |
| CloudWatch (AWS) | Read log groups and test filter patterns. Every trace also writes VPC Flow Logs lines to `/packet-tracer/vpc-flow-logs`. |
| Subnet calculator | Usable addresses on AWS or Azure, subnet splits, and an overlap check for networks that will be joined. |
| Cert Prep | 501 scenario questions across 20 certification tracks (AWS, Azure, Google Cloud, Oracle Cloud, HashiCorp Terraform Associate, and FinOps: `FOCP` and `FOCUS`) plus 7 Guided Courses / Learning Paths. Also study notes, timed mock exams (flag for review, question navigator, pause/resume, 100–1000 scaled score, domain breakdown), weak-domain drills, 120 flashcards, and a translator between AWS, Azure, Google Cloud and Oracle Cloud. |
| Labs and drills | 48 auto-verified labs (12 per cloud), 12 Break-Fix Incident Drills (3 per cloud), 3-tier progressive hints and Diff vs. Solution on every lab, and a Custom Lab Builder with shareable JSON lab packs. |
| Rosetta Stone | 27 rows comparing AWS, Azure, Google Cloud and Oracle Cloud services, CLI commands and Terraform resources, with search, category filter and Copy buttons. |
| Admin | Optional Admin Server Status Dashboard with cohort tags, a 48-lab + 12-drill completion heatmap, Pause/Resume/Delete, and CSV export. |
| Progress | Finished labs, exam readiness, and export or import of the workspace. |

## Quick install

On a new Ubuntu or Fedora server, this installs Docker and everything else that is missing, then starts the app on `https://<server IP>/`:

```bash
# AWS only
curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash

# AWS and Azure
curl -fsSL https://raw.githubusercontent.com/firehuge/Cloud-Training/main/app/bootstrap.sh | sudo bash -s -- --clouds aws,azure
```

The project goes to `/opt/cloud-simulator` (change it with `--dir`). Every other option goes to [`install.sh`](#https-on-port-443-installsh). Run the line again to update. Settings and saved work are kept, and if you edited project files, your changes are saved as a patch in `/var/backups` first.

## Legacy: plain HTTP on port 8088 (deploy-ubuntu.sh)

The recommended way to deploy is **HTTPS on port 443** with [`install.sh`](#https-on-port-443-installsh) below. `deploy-ubuntu.sh` is the older script that serves plain HTTP on port `8088`; it is kept for local development and testing.

You need Docker with the Compose plugin, `curl` and `git`. Allow about 6 GB of disk for the images.

**From GitHub:**

```bash
git clone https://github.com/firehuge/Cloud-Training.git ~/cloud-training
bash ~/cloud-training/app/deploy-ubuntu.sh
```

**Without GitHub.** Copy this `app` folder to the server and run this inside it:

```bash
./deploy-ubuntu.sh --here
```

Then open `http://<server-ip>:8088`. Run the same script again to update.

| Port | Used for | Who can reach it |
| --- | --- | --- |
| 8088 | Web page | Your network |
| 4566 | LocalStack | The server itself only |

This script does not use ports 80 and 443, and it refuses to bind to them. Use `install.sh` for HTTPS on 443.

Useful commands, run from the `app` folder:

```bash
docker compose ps              # status
docker compose logs -f web     # logs
docker compose down            # stop, keep trainee files
docker compose down -v         # stop and erase trainee files
```

### Settings

Copy `.env.example` to `.env`. Every setting is optional.

| Setting | Default | Meaning |
| --- | --- | --- |
| `WEB_PORT` | 8088 | Port of the web page |
| `WEB_BIND` | 0.0.0.0 | Server address the web page listens on |
| `APP_PASSWORD` | empty | Set it to ask for a password. Any user name works. |
| `DEFAULT_ENGINE` | localstack | Engine for new workspaces |
| `LOCALSTACK_BIND` | 127.0.0.1 | `0.0.0.0` lets other computers call LocalStack. It has no login. |
| `TF_CONCURRENCY` | 2 | Terraform runs at the same time. See [Server sizing](#server-sizing). |

### Before you share it

- **There is no login by default.** Set `APP_PASSWORD` if people you do not know can reach the server.
- **Workspaces are open unless they have a PIN.** Anyone who types a workspace name can open it. See [Workspace PIN](#workspace-pin).
- **Docker ports bypass `ufw`.** A `ufw deny` rule does not close 8088. Limit it with `WEB_BIND` or at your firewall.
- **LocalStack can control Docker on the server.** It needs the Docker socket to run Lambda functions. Remove that line from `docker-compose.yml` if you do not want this; only Lambda on LocalStack stops working.
- Keep it on your internal network. It is a training tool, not a hardened public service.

## HTTPS on port 443 (install.sh)

`install.sh` is the recommended installer for a Linux server that several people will use, for example a shared training server. It supports Ubuntu, Debian, Fedora, RHEL, Rocky Linux and AlmaLinux. Ubuntu 24.04 and Fedora 44 were tested; the others were not. By default it puts **HTTPS on port 443** in front of the app, with plain HTTP on port 80 redirected to HTTPS. It uses [Caddy](https://caddyserver.com/) as the HTTPS server, added by `docker-compose.tls.yml`.

Run as root, it installs Docker Engine, the Compose plugin and other missing tools. Without root, or with `--no-install-deps`, it installs nothing and stops if Docker, Compose 2.24 or newer, or `curl` is missing. Allow about 6 GB of disk for the images, or about 8 GB with Azure. See [Server sizing](#server-sizing) for CPU and memory.

```bash
cd Cloud-Training/app
sudo ./install.sh
```

Then open `https://<server IP>/`. The default certificate is made by Caddy itself (`tls internal`), so browsers show a warning until Caddy's root certificate is trusted on each computer, or until you use your own certificate. The installer's last lines show the command that copies the root certificate out of the container.

Other one-line examples:

```bash
./install.sh --clouds aws,azure                           # add the simulated Azure cloud
./install.sh --domain cloudsim.corp.local                 # add an internal host name to the certificate
./install.sh --cert /etc/pki/cloudsim.crt --key /etc/pki/cloudsim.key   # your own (corporate) certificate
./install.sh --domain cloudsim.example.com --letsencrypt  # free Let's Encrypt certificate (public DNS name, ports 80 and 443 open to the internet)
./install.sh --password 'choose-a-password'               # ask for a password in the browser
./install.sh --no-docker-sock                             # do not give LocalStack the Docker socket
./install.sh --https-port 8443                            # when ports 80 and 443 are used by something else
./install.sh --no-tls --port 8088                         # plain HTTP, no Caddy
./install.sh --uninstall                                 # stop and remove containers, keep trainee data (--purge deletes it)
./install.sh --help                                      # every option
```

| Port | Used for | Who can reach it |
| --- | --- | --- |
| 443 (or `--https-port`) | HTTPS web page, through Caddy | Your network |
| 80 (or `--http-port`) | Redirect to HTTPS | Your network |
| 8088 | Web app, behind Caddy | The server itself only (`127.0.0.1`) |
| 4566 | LocalStack | The server itself only |

What the installer does:

- As root, installs Docker CE, Compose and other missing tools, and starts Docker at every boot. It keeps a Docker that is already there, and removes only `podman-docker`, which takes over the `docker` command.
- As root on a system with systemd, installs the service behind [Install update](#updates). `--no-updater` leaves it out.
- Checks with `ss` whether the ports are already used. If they are, it stops and tells you which port and what to do.
- Writes `.env` (readable only by you, mode 600) with `WEB_BIND=127.0.0.1`, and writes the `Caddyfile`. Both are ignored by git, as is `certs/`, where your certificate and key are copied.
- With `--cert/--key`, checks that both files exist, are PEM files, and match (with `openssl`, if installed).
- Opens the ports in `ufw` or `firewalld` if one of them is active and the script can use `sudo` without a password.
- Starts the stack and waits until `https://127.0.0.1:<https port>/healthz` returns `{"ok":true}`.

When `--https-port` is not 443 and you do not give `--http-port`, no HTTP port is opened, so a server that already uses ports 80 and 443 is not disturbed. `--http-port none` does the same on port 443.

The proxy passes streamed command output straight to the browser, allows uploads larger than the 6 MB workspace import limit, and adds the headers `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options`.

`--no-docker-sock` adds `docker-compose.no-sock.yml`, which removes the `/var/run/docker.sock` mount from LocalStack. LocalStack only uses the socket to run Lambda functions, so only running Lambda on LocalStack stops working. Every other service, and all of Moto, works as before. The choice is kept when you run `install.sh` again; to undo it, set `NO_SOCK=0` in `.install-state`.

To change a setting later, run `install.sh` again with the new option. The clouds, the password and `--no-docker-sock` are remembered. The certificate, host name and ports go back to their defaults unless you name them again or add `--keep-settings`:

```bash
sudo ./install.sh --keep-settings --concurrency 4
```

The one-line install and the updater use `--keep-settings` for you.

The older `deploy-ubuntu.sh` script (HTTP on port 8088) and `docker-compose.yml` are unchanged. Running `docker compose up -d` without the extra files still serves plain HTTP on 8088.

## Updates

Press **Updates** at the top of the page. The app contacts GitHub only when someone presses **Check for updates**. **Install update** then:

1. asks a systemd service on the server to install that version;
2. downloads the release from GitHub and checks its Ed25519 signature and SHA-256 checksum;
3. saves a copy of the installed version in `/var/backups/cloud-simulator`;
4. installs the new version with the same settings and shows the progress.

If the new version does not start, the previous one is put back. Trainee files are kept either way. The page is away for a short time, and PINs must be typed again afterwards. Update outside class hours: containers may restart, and that erases the simulated resources in them.

The web container has no root rights and no Docker socket. It can only name a version. The service on the server does the download and the checks itself, and refuses anything that is unsigned or not newer. **Anyone who can open the page can start such an update.** Use `--password`, or install with `--no-updater` to turn the button off.

On the server:

```bash
sudo cloud-simulator-update                      # install the newest release
sudo cloud-simulator-update --version 2.3.0      # install this release
sudo tail -f /var/log/cloud-simulator-update.log
```

**Without internet.** Copy `cloud-simulator-<version>.tar.gz`, `SHA256SUMS` and `SHA256SUMS.sig` from the GitHub release into one folder on the server. The server also needs the new container images. Make them with `install.sh --bundle` from the same version on a connected computer, and use the same `--clouds` choice.

```bash
cloud-simulator-update --verify ./release
sudo cloud-simulator-update --from ./release --images cloud-simulator-bundle.tar.gz
```

The signature covers the release files, not the image bundle, so only use a bundle you made yourself.

**Making a release** (maintainers): `scripts/release.sh` builds and signs the files, and `--publish` creates the GitHub release. The private key is never in this repository.

## Workspace PIN

A PIN is optional. Workspaces without one open as before. To set, change or remove it, click the workspace name at the top right.

- A PIN has 4 to 8 digits. The server stores only a salted scrypt hash of it.
- The browser stays unlocked until it is closed. Restarting or updating the server also locks it again.
- After 5 wrong PINs in a row, the workspace waits 30 seconds, then longer each time, up to 15 minutes.
- Nobody can look up a forgotten PIN. An administrator can remove it by deleting the `pin` entry from the workspace's `meta.json` in the `web` container (`/data/ws/<name>/meta.json`) and restarting that container.
- It keeps trainees out of each other's work. It does not protect against someone who controls the server, and Terraform code that builds a file path from a variable may still read another workspace's files. Do not put real secrets in a workspace.

## Azure (--clouds aws,azure)

```bash
./install.sh --clouds aws,azure
```

Works for a new install and for one that is already running. Trainee data is kept, and the choice is remembered the next time you run `install.sh`. To go back to AWS only, run `./install.sh --clouds aws`. Azure work is kept on disk in case you turn it on again.

What it adds:

- One more container, [floci-az](https://github.com/floci-io/floci-az) `0.20.0`, a free Azure simulator. It has no published port, no Docker socket and no way to the internet. Only the web container can reach it.
- A larger web image (`2.6.0-azure`) that also holds Azure CLI 2.94.1 and the `azurerm` provider 5.16.0, so `terraform init` works offline.
- A small gateway inside the web container. Terraform and `az` keep using real Azure host names, such as `management.azure.com`. The gateway answers those names itself, keeps every workspace in its own subscription, and refuses all other addresses. Nothing is ever sent to Microsoft.

Without this option, no Azure container is started and nothing for Azure is downloaded. The Azure button on the page then shows the command above. AZ-900 and AZ-104 practice works either way, because the questions do not need a simulator.

By hand, without the installer: `docker compose -f docker-compose.yml -f docker-compose.azure.yml up -d --build`.

## Air-gapped or restricted network

If the target server cannot reach the internet, build a bundle on a computer that can:

```bash
./install.sh --bundle cloud-simulator-bundle.tar.gz
```

This builds the web image, downloads `localstack/localstack:4.14.0`, `motoserver/moto:5.2.7` and `caddy:2-alpine`, and saves all four images plus this `app` folder into one file (about 1 GB). Add `--clouds aws,azure` to put Azure in the bundle too; the file is then larger.

Copy the file to the offline server, then there:

```bash
tar xzf cloud-simulator-bundle.tar.gz
cd cloud-simulator-bundle/app
./install.sh --load ../images.tar --password 'choose-a-password'
```

`--load` also accepts the `.tar.gz` bundle itself. It loads the images with `docker load` and starts the stack with `--no-build --pull never`, so nothing is built or downloaded. Docker and the Compose plugin must already be installed on the offline server. The other options, such as `--domain`, `--cert/--key`, `--https-port` and `--no-docker-sock`, work with `--load` too.

## Several users at once, and sizing

- Each person picks a **workspace** name and gets a separate simulated AWS account on each engine and a separate Azure subscription, separate Terraform folders and state, and separate lab and Cert Prep progress. There are no per-user logins: `APP_PASSWORD` is one shared password, and anyone who knows a workspace name can open it unless it has a [PIN](#workspace-pin).
- Only a set number of Terraform runs happen at the same time on the whole server. The rest wait in a queue, and the console says so.
- The engines keep their simulated resources in memory. Restarting an engine container erases them, so avoid restarting the stack during a class.

## Server sizing

Pick the row for the most people you expect to be working at the same moment.

| Server | Install with | Trainees at the same time |
| --- | --- | --- |
| 4 vCPU, 8 GB RAM | `./install.sh --concurrency 2` | About 10 to 20 |
| 8 vCPU, 16 GB RAM | `./install.sh --concurrency 4` (or `5`) | About 30 to 50 |
| 16 vCPU, 32 GB RAM | `./install.sh --concurrency 8` | About 75 to 100 or more |

These are planning estimates, not load-test results. Try your own class size before a big session.

- **Terraform is the main load.** Plan for 400 to 700 MB of memory and 1 to 2 vCPUs for each active run, for about 10 to 30 seconds. `--concurrency` (`TF_CONCURRENCY` in `.env`, default 2) sets how many run at once. The rest wait in a queue, so a busy class gets slower instead of running out of memory.
- **Idle engines are small, except LocalStack.** `floci-az` uses about 55 MB and Moto about 50 MB. LocalStack was at about 1 GB during our tests, and it grows as people create resources.
- **Lambda costs extra.** With the Docker socket, LocalStack starts a separate container for each Lambda function, which uses more memory and disk than the services inside LocalStack. Leave room for that if the class does labs 6 and 10.
- **Azure lab 4 holds a queue place for about 3 minutes**, because creating a vault is slow. If everyone starts it together, use a higher `--concurrency` or let people start at different times.
- **Disk:** about 6 GB for the images, or about 8 GB with Azure, plus space for trainee files.

What we measured on an 8 vCPU, 16 GB computer with `--concurrency 2`: two runs together used about 0.8 GB at their peak. When 10 people started lab 1 in the same second, the last one had to wait about 2.5 minutes on AWS and 2 minutes on Azure. Normal use is spread out, so waits are usually shorter.

## The two simulated AWS engines

Switch at the top of the page. Each engine is a separate account, so resources do not carry over.

| | LocalStack 4.14.0 | Moto 5.2.7 |
| --- | --- | --- |
| Use it for | Labs 1 to 6, 8, 10 and 11 | Labs 1 to 9, 11 and 12 |
| Load balancer, RDS, WAF | No, they are paid features | Yes |
| Lambda | Create and really run | Create only |
| Token or sign-up | None | None |

Do not change LocalStack to `latest`. Newer releases stop at startup without an account token; 4.14.0 is the last one that does not need it. The AWS provider is held at 6.22.1 because later versions use S3 addresses that do not resolve against these engines.

Tool versions: Terraform 1.17.3, AWS CLI 2.44.8, AWS provider 6.22.1. With Azure: Azure CLI 2.94.1 and Azure provider 5.16.0. The providers are stored in the image, so `terraform init` works offline.

## Labs

Each step has a **Check** button that looks at the real simulated resources, not at what you clicked.

### AWS

| Lab | Topic | Minutes | Tools |
| --- | --- | --- | --- |
| 1 | Your first VPC, subnet and security group | 20 | Terraform |
| 2 | S3 bucket, versioning and file upload | 20 | Terraform, AWS CLI |
| 3 | Launch EC2 and control its security group | 25 | Terraform, AWS CLI, packet trace |
| 4 | IAM roles, least privilege and STS | 20 | Terraform, AWS CLI |
| 5 | CloudWatch Logs and filtering | 15 | Terraform, AWS CLI, log viewer |
| 6 | Multi-tier build, drift and destroy | 30 | Terraform, AWS CLI |
| 7 | Website from DNS to server, with a planted fault (Moto only) | 35 | Terraform, packet trace |
| 8 | Private S3 access and least privilege | 35 | Terraform, IAM evaluator, packet trace |
| 9 | Three tiers: lock down the database (Moto only) | 40 | Terraform, packet trace, DynamoDB |
| 10 | Queues, workers and dead letters (LocalStack only) | 35 | Terraform, SQS, Lambda, CloudWatch Logs |
| 11 | VPC peering and overlapping ranges | 30 | Terraform, CIDR planner, packet trace |
| 12 | Capstone: production is down (Moto only) | 60 | Terraform, packet trace, everything so far |

### Azure

These need `--clouds aws,azure`.

| Lab | Topic | Minutes | Tools |
| --- | --- | --- | --- |
| 1 | Resource group, virtual network and subnets | 20 | Terraform, Azure CLI |
| 2 | Storage account, snapshots and redundancy | 20 | Terraform, Azure CLI |
| 3 | Virtual machine and network security group | 25 | Terraform, Azure CLI, packet trace |
| 4 | Key Vault: store and rotate a secret | 25 | Terraform, Azure CLI |
| 5 | Managed identity and least privilege | 25 | Terraform, Azure CLI |
| 6 | Troubleshooting: a load-balanced site is down | 40 | Terraform, Azure CLI, packet trace |

Creating the vault in lab 4 takes about 3 minutes, because the Azure provider checks many times that a new vault answers. It does that on real Azure too.

### Sandboxes and reset

There is also a free-form sandbox for each cloud. Each trainee picks a **workspace** name and gets a separate simulated account, Terraform folder and progress. **Reset** gives that workspace a new empty account in the cloud you are looking at. The other cloud is not touched.

## Cert Prep

![A practice question with every option explained](preview-cert-prep.png)

| Exam | Questions | Mock exam pace |
| --- | --- | --- |
| AWS Cloud Practitioner (CLF-C02) | 34 | 20 questions in about 28 minutes |
| AWS Solutions Architect Associate (SAA-C03) | 34 | 20 questions in 40 minutes |
| Azure Fundamentals (AZ-900) | 24 | 20 questions in 18 minutes |
| Azure Administrator (AZ-104) | 25 | 20 questions in 40 minutes |

The Azure questions follow Microsoft's published skill lists: AZ-900 as of July 20, 2026 and AZ-104 as of April 17, 2026. The Azure sets are small, so a second mock exam repeats most questions.

- **Practice:** filter by exam, domain and topic. Every option is explained, and most questions link to a lab.
- **Mock exam:** 20 questions, chosen by the exam's domain weights, at the pace of the real exam. Explanations come at the end.
- **Readiness:** the share of questions you last answered correctly, weighted by domain. It is not an AWS or Microsoft score, because they do not publish how they turn answers into one.
- **Translator:** 35 services with their CLI command and Terraform resource in all four clouds.

The questions were written for this app. They are not real exam questions.

## Move or back up a workspace

Progress has two exports. The JSON file holds Terraform files, lab progress and exam answers, and any server that runs this app can import it. The ZIP file also has each Terraform project as a normal folder.

Cloud resources and Terraform state are not included. After an import, run `terraform apply` again. Things made from the palette or with CLI commands have to be made again.

Your `.tf` files stay as you would write them for the real cloud. On AWS the app adds one generated file, `simulator_override.tf` or `simulator_provider.tf`, that points Terraform at the simulator. On Azure it is `simulator_azure_override.tf` or `simulator_azure_provider.tf`.

## Where it differs from real AWS

- Servers do not boot. Open ports and web pages are read from the instance's `user_data`.
- Traffic results are calculated from AWS's documented rules. No real packets are sent.
- The console works as an administrator. IAM is enforced for commands sent with **Run as**, and for packet traces to S3 and other services. Terraform always runs as the administrator.
- The IAM evaluator covers identity, group, boundary, resource and trust policies with the common conditions. Organization policies (SCPs) and session policies are not covered.
- Certificates are issued by the simulator at once, and expiry is shown by moving the date of the visit.
- WAF checks path, query, address and common SQL injection and script patterns. It does not count requests, so rate rules never block.
- Restarting an engine erases its simulated resources, but Terraform state files remain. Use **Reset** afterwards.
- Databases have a network address but no data inside. Network Firewall, Terraform modules, remote state and provisioners are not available.
- Traffic, limits and costs are not simulated. Region is always us-east-1.

## Where it differs from real Azure

- Azure roles are recorded and shown, but not enforced. Every command runs as the subscription owner.
- Virtual machines do not boot. Open ports and web pages are read from the VM's `custom_data`. Traffic results are calculated from Azure's documented rules.
- floci-az gives every network card and public IP the same address. The gateway replaces them with free ones, as Azure would.
- Things that take minutes on Azure are done at once, except where the provider itself waits (lab 4).
- Restarting floci-az erases its simulated resources. Use **Reset** afterwards.
- The packet trace covers public IPs, NSGs, virtual machines and load balancers. Azure Firewall, Application Gateway, VPN and Private Endpoint are not traced.

## How it is built

```
browser ── web (Node, Express, :8088) ──┬── LocalStack (:4566)
             runs terraform, aws, az    ├── Moto (internal only)
                                        └── floci-az (internal only, with --clouds aws,azure)
```

| Folder | Contents |
| --- | --- |
| `server/` | API, command runner, topology reader, packet trace, IAM evaluator, lab checks |
| `public/` | Web page, exam questions and translator, with no framework and no outside downloads |
| `labs/` | Starter files for each lab |
| `terraform/` | Provider versions and offline mirror settings |
| `test/` | Unit, API and browser tests |

The trace works on a plain description of the network, not on AWS calls. Each cloud has its own topology reader, filtering rules and labs. Azure shows the pattern to copy for GCP or OCI: `server/azure-*.js`, `server/labs-azure.js` and `public/azure.js`.

## Tests

```bash
npm ci
npm test                                            # trace, IAM, certificate and WAF rules, exam content, PIN, update checks
CHROME=/usr/bin/google-chrome npm run test:ui-updates   # Updates window and PIN; starts its own server
BASE=http://127.0.0.1:8088 npm run test:api         # every AWS lab on both engines
BASE=http://127.0.0.1:8088 CHROME=/usr/bin/google-chrome npm run test:ui

# These two need a server started with --clouds aws,azure
BASE=http://127.0.0.1:8088 npm run test:api-azure   # all six Azure labs, the az commands, and separation between workspaces
BASE=http://127.0.0.1:8088 CHROME=/usr/bin/google-chrome npm run test:ui-azure
```

Add `INVOKE=1` to the API test to also run the Lambda code and lab 10 on LocalStack. The API and browser tests need the app running. They use their own workspaces.
