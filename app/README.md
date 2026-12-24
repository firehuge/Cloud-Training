# Cloud Simulator (AWS)

Packet Tracer, but for cloud. You build a network with real Terraform and the real AWS CLI, see it drawn as you build it, then send a packet or open a simulated web page and find out which hop blocks it.

![The capstone lab: 200 OK with a valid certificate](preview-app.png)

Everything runs against a simulated AWS account. No AWS account, key or bill is involved.

## What is inside

| Part | What it does |
| --- | --- |
| Canvas | Live drawing of the simulated account: VPCs, subnets, gateways, endpoints, peering, instances, load balancers, databases, queues, topics, certificates, web firewalls, DNS. Click anything to inspect or change it. |
| Add resources | Create common resources from a form. Each one shows the matching AWS CLI command. |
| Send packet | Traces a connection hop by hop through routes, NACLs, security groups, NAT, Transit Gateway or peering and load balancers, in both directions. It names the rule that allowed or blocked it. A web address opens in a small simulated browser, with a padlock or the certificate error a real browser would show. |
| Terraform | Edit `.tf` files, then run init, plan, apply and destroy. |
| AWS CLI | Run `aws ...` commands. `aws <service> <command> help` works too. **Run as** sends them with the permissions of a role or user you choose. |
| IAM | Ask whether a role or user may do something. The answer is Allow, Explicit Deny or Implicit Deny, with the exact policy statement that decided it. You can try a draft policy without saving it. |
| CloudWatch | Read log groups and test filter patterns. Every trace also writes VPC Flow Logs lines to `/packet-tracer/vpc-flow-logs`. |
| Subnet calculator | Usable AWS addresses, subnet splits, and an overlap check for networks that will be joined. |
| Cert Prep | 68 scenario questions for AWS Cloud Practitioner (CLF-C02) and Solutions Architect Associate (SAA-C03), study notes, a timed mock exam, and a translator between AWS, Azure, Google Cloud and Oracle Cloud. |
| Progress | Finished labs, exam readiness, and export or import of the workspace. |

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
| `TF_CONCURRENCY` | 2 | Terraform runs at the same time, about 0.5 GB of memory each |

### Before you share it

- **There is no login by default.** Set `APP_PASSWORD` if people you do not know can reach the server.
- **Workspaces are not private.** Anyone who types a workspace name can open it.
- **Docker ports bypass `ufw`.** A `ufw deny` rule does not close 8088. Limit it with `WEB_BIND` or at your firewall.
- **LocalStack can control Docker on the server.** It needs the Docker socket to run Lambda functions. Remove that line from `docker-compose.yml` if you do not want this; only Lambda on LocalStack stops working.
- Keep it on your internal network. It is a training tool, not a hardened public service.

## HTTPS on port 443 (install.sh)

`install.sh` is the recommended installer for a Linux server that several people will use, for example a shared training server. It runs on Ubuntu, Debian, RHEL, Rocky Linux and similar systems. By default it puts **HTTPS on port 443** in front of the app, with plain HTTP on port 80 redirected to HTTPS. It uses [Caddy](https://caddyserver.com/) as the HTTPS server, added by `docker-compose.tls.yml`.

You need Docker Engine with the Compose plugin (2.24 or newer) and `curl`. Allow about 6 GB of disk for the images.

```bash
cd Cloud-Training/app
./install.sh
```

Then open `https://<server IP>/`. The default certificate is made by Caddy itself (`tls internal`), so browsers show a warning until Caddy's root certificate is trusted on each computer, or until you use your own certificate. The installer's last lines show the command that copies the root certificate out of the container.

Other one-line examples:

```bash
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

- Checks Docker, Compose and `curl`, and checks with `ss` whether the ports are already used. If they are, it stops and tells you which port and what to do.
- Writes `.env` (readable only by you, mode 600) with `WEB_BIND=127.0.0.1`, and writes the `Caddyfile`. Both are ignored by git, as is `certs/`, where your certificate and key are copied.
- With `--cert/--key`, checks that both files exist, are PEM files, and match (with `openssl`, if installed).
- Opens the ports in `ufw` or `firewalld` if one of them is active and the script can use `sudo` without a password.
- Starts the stack and waits until `https://127.0.0.1:<https port>/healthz` returns `{"ok":true}`.

When `--https-port` is not 443 and you do not give `--http-port`, no HTTP port is opened, so a server that already uses ports 80 and 443 is not disturbed. `--http-port none` does the same on port 443.

The proxy passes streamed command output straight to the browser, allows uploads larger than the 6 MB workspace import limit, and adds the headers `X-Content-Type-Options`, `Referrer-Policy` and `X-Frame-Options`.

`--no-docker-sock` adds `docker-compose.no-sock.yml`, which removes the `/var/run/docker.sock` mount from LocalStack. LocalStack only uses the socket to run Lambda functions, so only running Lambda on LocalStack stops working. Every other service, and all of Moto, works as before. The choice is kept when you run `install.sh` again; to undo it, set `NO_SOCK=0` in `.install-state`.

To change a setting later, run `install.sh` again with the new option. Settings you do not mention are kept, including the password.

The older `deploy-ubuntu.sh` script (HTTP on port 8088) and `docker-compose.yml` are unchanged. Running `docker compose up -d` without the extra files still serves plain HTTP on 8088.

## Air-gapped or restricted network

If the target server cannot reach the internet, build a bundle on a computer that can:

```bash
./install.sh --bundle cloud-simulator-bundle.tar.gz
```

This builds the web image, downloads `localstack/localstack:4.14.0`, `motoserver/moto:5.2.7` and `caddy:2-alpine`, and saves all four images plus this `app` folder into one file (about 1 GB).

Copy the file to the offline server, then there:

```bash
tar xzf cloud-simulator-bundle.tar.gz
cd cloud-simulator-bundle/app
./install.sh --load ../images.tar --password 'choose-a-password'
```

`--load` also accepts the `.tar.gz` bundle itself. It loads the images with `docker load` and starts the stack with `--no-build --pull never`, so nothing is built or downloaded. Docker and the Compose plugin must already be installed on the offline server. The other options, such as `--domain`, `--cert/--key`, `--https-port` and `--no-docker-sock`, work with `--load` too.

## Several users at once, and sizing

- Each person picks a **workspace** name and gets a separate simulated AWS account on each engine, separate Terraform folders and state, and separate lab and Cert Prep progress. There are no per-user logins: `APP_PASSWORD` is one shared password, and anyone who knows a workspace name can open it.
- `TF_CONCURRENCY` (default 2, set with `--concurrency <n>`) is how many Terraform runs happen at the same time on the whole server. Extra runs wait in a queue. Each run needs about 0.5 GB of memory while it runs.
- Suggested size: for up to about 10 people at once, 2 CPUs and 4 GB of memory. For about 25 people, 4 CPUs and 8 GB, with `--concurrency 4`. Allow about 6 GB of disk for images, plus space for trainee files.
- The two engines keep their simulated resources in memory. Restarting an engine container erases them, so avoid restarting the stack during a class.

## The two simulated AWS engines

Switch at the top of the page. Each engine is a separate account, so resources do not carry over.

| | LocalStack 4.14.0 | Moto 5.2.7 |
| --- | --- | --- |
| Use it for | Labs 1 to 6, 8, 10 and 11 | Labs 1 to 9, 11 and 12 |
| Load balancer, RDS, WAF | No, they are paid features | Yes |
| Lambda | Create and really run | Create only |
| Token or sign-up | None | None |

Do not change LocalStack to `latest`. Newer releases stop at startup without an account token; 4.14.0 is the last one that does not need it. The AWS provider is held at 6.22.1 because later versions use S3 addresses that do not resolve against these engines.

Tool versions: Terraform 1.17.3, AWS CLI 2.44.8, AWS provider 6.22.1. The providers are stored in the image, so `terraform init` works offline.

## Labs

Each step has a **Check** button that looks at the real simulated resources, not at what you clicked.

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

There is also a free-form sandbox. Each trainee picks a **workspace** name and gets a separate simulated account, Terraform folder and progress. **Reset** gives that workspace a new empty account.

## Cert Prep

![A practice question with every option explained](preview-cert-prep.png)

- **Practice:** filter by exam, domain and topic. Every option is explained, and most questions link to a lab.
- **Mock exam:** 20 questions, chosen by the exam's domain weights, at the pace of the real exam. Explanations come at the end.
- **Readiness:** the share of questions you last answered correctly, weighted by domain. It is not an AWS score, because AWS does not publish how it turns answers into one.
- **Translator:** 35 services with their CLI command and Terraform resource in all four clouds.

The questions were written for this app. They are not real exam questions.

## Move or back up a workspace

Progress has two exports. The JSON file holds Terraform files, lab progress and exam answers, and any server that runs this app can import it. The ZIP file also has each Terraform project as a normal folder.

Cloud resources and Terraform state are not included. After an import, run `terraform apply` again. Things made from the palette or with CLI commands have to be made again.

Your `.tf` files stay as you would write them for real AWS. The app adds one generated file, `simulator_override.tf` or `simulator_provider.tf`, that points Terraform at the simulator.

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

## How it is built

```
browser ── web (Node, Express, :8088) ──┬── LocalStack (:4566)
             runs terraform and aws     └── Moto (internal only)
```

| Folder | Contents |
| --- | --- |
| `server/` | API, command runner, topology reader, packet trace, IAM evaluator, lab checks |
| `public/` | Web page, exam questions and translator, with no framework and no outside downloads |
| `labs/` | Starter files for each lab |
| `terraform/` | Provider versions and offline mirror settings |
| `test/` | Unit, API and browser tests |

The trace works on a plain description of the network, not on AWS calls. To add Azure, GCP or OCI, write a topology reader for that cloud, then add its own filtering rules and labs. For example, Azure NSG rules are ordered by priority, unlike AWS security groups.

## Tests

```bash
npm ci
npm test                                            # trace, IAM, certificate and WAF rules, exam content
BASE=http://127.0.0.1:8088 npm run test:api         # every lab on both engines
BASE=http://127.0.0.1:8088 CHROME=/usr/bin/google-chrome npm run test:ui
```

Add `INVOKE=1` to the API test to also run the Lambda code and lab 10 on LocalStack. The API and browser tests need the app running. They use their own workspaces.
