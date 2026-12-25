import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';

// Break-fix incident drills: 3 per cloud. Each drill is a project folder of its own
// (drill1..drill3 on AWS, azure-drill1.. on Azure, and so on), filled with the broken Terraform.

const DIR = path.join(ROOT, 'labs', '_drills');
const read = (id, kind) => fs.readFileSync(path.join(DIR, `${id}.${kind}.tf`), 'utf8');

/** Removes comments so a commented-out fix does not count. Keeps strings intact. */
export function stripComments(src) {
  let out = '', s = String(src ?? ''), i = 0, str = false, heredoc = null;
  while (i < s.length) {
    const c = s[i];
    if (str) { out += c; if (c === '\\') { out += s[i + 1] ?? ''; i += 2; continue; } if (c === '"') str = false; i++; continue; }
    if (c === '"') { str = true; out += c; i++; continue; }
    if (c === '#' || (c === '/' && s[i + 1] === '/')) { while (i < s.length && s[i] !== '\n') i++; continue; }
    if (c === '/' && s[i + 1] === '*') { const e = s.indexOf('*/', i + 2); i = e < 0 ? s.length : e + 2; continue; }
    out += c; i++;
  }
  return out;
}

/** Brace, bracket and parenthesis balance, ignoring strings and comments. */
export function hclBalanced(src) {
  const s = stripComments(src);
  let depth = 0, str = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (str) { if (c === '\\') i++; else if (c === '"') str = false; continue; }
    if (c === '"') str = true;
    else if ('{[('.includes(c)) depth++;
    else if ('}])'.includes(c)) { depth--; if (depth < 0) return false; }
  }
  return depth === 0 && !str;
}

/** The body of every block whose header matches, with nested braces kept. */
export function blocks(src, headerRe) {
  const s = stripComments(src), out = [];
  const re = new RegExp(headerRe.source, headerRe.flags.includes('g') ? headerRe.flags : headerRe.flags + 'g');
  for (const m of s.matchAll(re)) {
    const open = s.indexOf('{', m.index + m[0].length - 1);
    if (open < 0) continue;
    let depth = 0, k = open, str = false;
    for (; k < s.length; k++) {
      const c = s[k];
      if (str) { if (c === '\\') k++; else if (c === '"') str = false; continue; }
      if (c === '"') str = true;
      else if (c === '{') depth++;
      else if (c === '}') { depth--; if (depth === 0) break; }
    }
    out.push({ header: m[0], body: s.slice(open + 1, k) });
  }
  return out;
}
const resources = (src, type, label) => blocks(src, new RegExp(`resource\\s+"${type}"\\s+"${label || '[^\"]+'}"`));
const has = (text, re) => re.test(text);
const portIn = (text, key, port) => new RegExp(`${key}\\s*=\\s*\\[?[^\\]\\n]*\\b${port}\\b`).test(text) || new RegExp(`${key}\\s*=\\s*${port}\\b`).test(text);

const META = [
  {
    id: 'aws-drill1', cloud: 'aws', project: 'drill1', severity: 'SEV-1', title: 'Web server unreachable: security group and network ACL',
    summary: 'Customers report that http://drill-aws1-web times out. The instance drill-aws1-web is running.',
    symptoms: ['Synthetic monitor: connection to port 80 timed out for 15 minutes.', 'The instance state is running and nginx answers on the instance itself.', 'A change last night replaced the default network ACL of the public subnet with drill-aws1-public-acl.'],
    clues: ['Send a packet from the internet to the public IP in the browser bar, and read the hop that drops it.', 'aws ec2 describe-security-groups --filters Name=group-name,Values=drill-aws1-web-sg', 'aws ec2 describe-network-acls --filters Name=tag:Name,Values=drill-aws1-public-acl'],
    hints: [
      'Two filters decide whether a visitor reaches the server: the security group on the instance, and the network ACL on the subnet. Check both, and remember that replies leave on high ports.',
      'Look for an inbound rule for TCP 80 on aws_security_group / aws_vpc_security_group_ingress_rule, and at the egress block of aws_network_acl "public" for ports 1024-65535.',
      'Add aws_vpc_security_group_ingress_rule "http" with from_port = 80, to_port = 80, ip_protocol = "tcp", cidr_ipv4 = "0.0.0.0/0". In the network ACL egress block for 1024-65535, change action = "deny" to action = "allow".',
    ],
    checks: [
      { id: 'sg-http', kind: 'static', title: 'The security group allows HTTP (TCP 80) in', test: (tf) => resources(tf, 'aws_vpc_security_group_ingress_rule').some((b) => /from_port\s*=\s*80\b/.test(b.body) && /to_port\s*=\s*80\b/.test(b.body)) || resources(tf, 'aws_security_group', 'web').some((b) => blocks(b.body, /ingress/).some((i) => /from_port\s*=\s*80\b/.test(i.body))) },
      { id: 'nacl-reply', kind: 'static', title: 'The network ACL lets replies out on ports 1024-65535', test: (tf) => resources(tf, 'aws_network_acl', 'public').some((b) => blocks(b.body, /egress/).some((e) => /action\s*=\s*"allow"/.test(e.body) && /from_port\s*=\s*1024\b/.test(e.body))) },
    ],
    live: [
      { id: 'live-sg', title: 'Live: drill-aws1-web-sg allows TCP 80', test: (t) => (t.sgs || []).some((g) => g.name === 'drill-aws1-web-sg' && g.ingress.some((r) => r.proto === 'tcp' && r.from <= 80 && r.to >= 80)) },
      { id: 'live-nacl', title: 'Live: the public network ACL allows outbound replies', test: (t) => { const v = (t.vpcs || []).find((x) => x.name === 'drill-aws1-vpc'); const n = (t.nacls || []).find((x) => v && x.vpc === v.id && !x.isDefault); return !!n && n.entries.some((e) => e.egress && e.allow && (e.proto === '-1' || (e.from <= 1024 && e.to >= 65535))); } },
    ],
  },
  {
    id: 'aws-drill2', cloud: 'aws', project: 'drill2', severity: 'SEV-2', title: 'Private subnet blackhole: missing NAT route',
    summary: 'The app server drill-aws2-app in the private subnet cannot download packages or reach outside APIs.',
    symptoms: ['Package installs on drill-aws2-app hang until they time out.', 'The NAT gateway drill-aws2-nat is available in the public subnet.', 'A NAT gateway was deleted and recreated last week.'],
    clues: ['aws ec2 describe-route-tables --filters Name=tag:Name,Values=drill-aws2-private-rt', 'aws ec2 describe-nat-gateways --filter Name=tag:Name,Values=drill-aws2-nat', 'Look at the route table on the canvas: a blackhole route is drawn in red.'],
    hints: [
      'A private server reaches the internet through a NAT gateway. Check where the default route of the private route table points, and whether that target still exists.',
      'In aws_route_table "private", the route for 0.0.0.0/0 has a nat_gateway_id written as a fixed ID of a gateway that no longer exists.',
      'Change nat_gateway_id = "nat-0123456789abcdef0" to nat_gateway_id = aws_nat_gateway.main.id, so the route follows the NAT gateway that exists now.',
    ],
    checks: [
      { id: 'nat-route', kind: 'static', title: 'The private route table sends 0.0.0.0/0 to the NAT gateway in the code', test: (tf) => resources(tf, 'aws_route_table', 'private').some((b) => /nat_gateway_id\s*=\s*aws_nat_gateway\.main\.id/.test(b.body)) || /resource\s+"aws_route"[\s\S]*?nat_gateway_id\s*=\s*aws_nat_gateway\.main\.id/.test(stripComments(tf)) },
      { id: 'no-dead-nat', kind: 'static', title: 'No route points at the deleted NAT gateway', test: (tf) => !/nat-0123456789abcdef0/.test(stripComments(tf)) },
    ],
    live: [
      { id: 'live-route', title: 'Live: the private route table has an active route to a NAT gateway', test: (t) => { const rt = (t.rts || []).find((r) => r.name === 'drill-aws2-private-rt'); const nats = new Set((t.nats || []).map((n) => n.id)); return !!rt && rt.routes.some((r) => r.dest === '0.0.0.0/0' && nats.has(r.target) && r.state !== 'blackhole'); } },
    ],
  },
  {
    id: 'aws-drill3', cloud: 'aws', project: 'drill3', severity: 'SEV-2', title: 'Static site publisher: IAM access denied',
    summary: 'The publishing job, which uses the role drill-aws3-publisher, gets AccessDenied when it reads site/index.html.',
    symptoms: ['The publish step fails with AccessDenied on s3:GetObject.', 'The bucket drill-aws3-site exists and holds site/index.html.', 'An audit freeze from last quarter added a Deny statement.'],
    clues: ['Open the IAM tab, pick drill-aws3-publisher, and test s3:GetObject on the site object.', 'aws iam get-role-policy --role-name drill-aws3-publisher --policy-name drill-aws3-site-access', 'aws s3api get-bucket-policy --bucket <bucket>'],
    hints: [
      'An explicit Deny always wins over an Allow. Also check that the Allow follows least privilege instead of granting every S3 action on every resource.',
      'In aws_iam_role_policy "publisher", the statement AuditFreeze denies s3:GetObject, and ReadTheSite allows s3:* on *.',
      'Delete the AuditFreeze Deny statement. Change ReadTheSite to Action = ["s3:GetObject", "s3:ListBucket"] and Resource = [aws_s3_bucket.site.arn, "${aws_s3_bucket.site.arn}/site/*"].',
    ],
    checks: [
      { id: 'no-deny', kind: 'static', title: 'The audit Deny statement is removed', test: (tf) => !/"Deny"/.test(stripComments(tf)) && !/AuditFreeze/.test(stripComments(tf)) },
      { id: 'least', kind: 'static', title: 'The role may read the site objects, without s3:* on *', test: (tf) => { const p = resources(tf, 'aws_iam_role_policy', 'publisher')[0]; return !!p && /s3:GetObject/.test(p.body) && !/s3:\*/.test(p.body) && /aws_s3_bucket\.site\.arn/.test(p.body) && !/Resource\s*=\s*"\*"/.test(p.body); } },
    ],
    live: [
      { id: 'live-role', title: 'Live: the role drill-aws3-publisher exists and its policy has no Deny', test: (t) => { const r = (t.principals || []).find((p) => p.name === 'drill-aws3-publisher'); return !!r && !(r.policies || []).some((p) => JSON.stringify(p.doc || {}).includes('"Deny"')); } },
    ],
  },
  {
    id: 'azure-drill1', cloud: 'azure', project: 'azure-drill1', severity: 'SEV-1', title: 'NSG priority lockout blocking HTTPS 443',
    summary: 'Customers cannot open the HTTPS site on vm-web. SSH from the admin address still works.',
    symptoms: ['Browsers time out on port 443.', 'The NSG nsg-drill-az1 shows a rule allow-https at priority 200.', 'An incident rule was added last month and never removed.'],
    clues: ['Send a packet to the public IP on TCP port 443 and read the NSG hop.', 'az network nsg rule list -g rg-drill-az1 --nsg-name nsg-drill-az1 -o table', 'Sort the rules by priority: the lowest number is read first.'],
    hints: [
      'Azure reads NSG rules from the lowest priority number upward, and the first match decides. A Deny with a lower number beats a later Allow.',
      'In azurerm_network_security_group, the security_rule deny-https-incident has priority 100 and denies TCP 443, before allow-https at priority 200.',
      'Delete the whole security_rule block named deny-https-incident, then apply. allow-https at priority 200 then lets 443 in.',
    ],
    checks: [
      { id: 'no-deny', kind: 'static', title: 'The Deny rule deny-https-incident is removed', test: (tf) => !/deny-https-incident/.test(stripComments(tf)) },
      { id: 'allow-443', kind: 'static', title: 'The Allow rule for HTTPS 443 is still there', test: (tf) => resources(tf, 'azurerm_network_security_group').some((b) => blocks(b.body, /security_rule/).some((r) => /name\s*=\s*"allow-https"/.test(r.body) && /access\s*=\s*"Allow"/.test(r.body) && /destination_port_range\s*=\s*"443"/.test(r.body))) },
    ],
    live: [
      { id: 'live-nsg', title: 'Live: no Deny rule blocks 443 before the Allow', test: (t) => { const g = (t.nsgs || []).find((x) => x.name === 'nsg-drill-az1'); if (!g) return false; const inb = (g.rules || []).filter((r) => r.dir === 'inbound' && (r.ports.includes('443') || r.ports.includes('*'))); const first = inb.sort((a, b) => a.priority - b.priority)[0]; return !!first && first.allow; } },
    ],
  },
  {
    id: 'azure-drill2', cloud: 'azure', project: 'azure-drill2', severity: 'SEV-2', title: 'VNet subnet overlap and broken peering',
    summary: 'vm-spoke cannot reach vm-hub. The hub holds shared services that the spoke team needs.',
    symptoms: ['Requests from vm-spoke to the private IP of vm-hub time out.', 'Both virtual networks show the address space 10.80.0.0/16.', 'Only the peering hub-to-spoke exists.'],
    clues: ['Send a request from vm-spoke to the private IP of vm-hub and read the hop that fails.', 'az network vnet list -o table', 'az network vnet peering list -g rg-drill-az2 --vnet-name vnet-spoke -o table'],
    hints: [
      'Peered networks must not share addresses, and peering needs a connection on each side. Check the ranges first, then the peerings.',
      'azurerm_virtual_network "spoke" uses 10.80.0.0/16 like the hub, and only azurerm_virtual_network_peering "hub_to_spoke" exists.',
      'Set the spoke address_space = ["10.81.0.0/16"] and azurerm_subnet.spoke address_prefixes = ["10.81.1.0/24"]. Add azurerm_virtual_network_peering "spoke_to_hub" with virtual_network_name = azurerm_virtual_network.spoke.name and remote_virtual_network_id = azurerm_virtual_network.hub.id.',
    ],
    checks: [
      { id: 'ranges', kind: 'static', title: 'The spoke uses 10.81.0.0/16 and its subnet 10.81.1.0/24', test: (tf) => resources(tf, 'azurerm_virtual_network', 'spoke').some((b) => /10\.81\.0\.0\/16/.test(b.body)) && resources(tf, 'azurerm_subnet', 'spoke').some((b) => /10\.81\.1\.0\/24/.test(b.body)) },
      { id: 'peering', kind: 'static', title: 'A peering from the spoke back to the hub exists', test: (tf) => resources(tf, 'azurerm_virtual_network_peering').some((b) => /virtual_network_name\s*=\s*azurerm_virtual_network\.spoke\.name/.test(b.body) && /remote_virtual_network_id\s*=\s*azurerm_virtual_network\.hub\.id/.test(b.body)) && resources(tf, 'azurerm_virtual_network_peering').length >= 2 },
    ],
    live: [
      { id: 'live-peer', title: 'Live: the hub and spoke ranges do not overlap, and both peerings are connected', test: (t) => { const h = (t.vnets || []).find((v) => v.name === 'vnet-hub'), s = (t.vnets || []).find((v) => v.name === 'vnet-spoke'); return !!h && !!s && !s.cidrs.includes(h.cidrs[0]) && (h.peerings || []).length > 0 && (s.peerings || []).length > 0; } },
    ],
  },
  {
    id: 'azure-drill3', cloud: 'azure', project: 'azure-drill3', severity: 'SEV-1', title: 'Storage account public access and RBAC misconfiguration',
    summary: 'Security found the reports container readable by anyone with the link, and the app identity can change every resource in the group.',
    symptoms: ['An anonymous request downloaded a report.', 'The storage account allows nested items to be public, and the container access type is blob.', 'The identity id-drill-az3-app has Contributor on the resource group.'],
    clues: ['Open a report in the browser bar as a stranger.', 'az storage account show -g rg-drill-az3 -n <account> --query allowBlobPublicAccess', 'az role assignment list -g rg-drill-az3 -o table'],
    hints: [
      'Public access needs both the account setting and the container access type. Separately, the app should only read blobs, and only on the storage account.',
      'Change allow_nested_items_to_be_public on azurerm_storage_account "reports" and container_access_type on azurerm_storage_container "reports". Change scope and role_definition_name on azurerm_role_assignment "app".',
      'Set allow_nested_items_to_be_public = false and container_access_type = "private". Set scope = azurerm_storage_account.reports.id and role_definition_name = "Storage Blob Data Reader". Giving the app Key Vault Secrets User on the vault is optional.',
    ],
    checks: [
      { id: 'private', kind: 'static', title: 'The storage account and the container are private', test: (tf) => /allow_nested_items_to_be_public\s*=\s*false/.test(stripComments(tf)) && /container_access_type\s*=\s*"private"/.test(stripComments(tf)) },
      { id: 'rbac', kind: 'static', title: 'The app identity is a blob reader on the storage account, not Contributor', test: (tf) => resources(tf, 'azurerm_role_assignment', 'app').some((b) => /role_definition_name\s*=\s*"Storage Blob Data Reader"/.test(b.body) && /scope\s*=\s*azurerm_storage_account\.reports\.id/.test(b.body)) },
    ],
    live: [
      { id: 'live-storage', title: 'Live: the storage account does not allow public blob access', test: (t) => { const s = (t.storage || [])[0]; return !!s && (s.publicBlobs === false); } },
    ],
  },
  {
    id: 'gcp-drill1', cloud: 'gcp', project: 'gcp-drill1', severity: 'SEV-1', title: 'VPC firewall blocks load balancer health checks',
    summary: 'The load balancer returns 502. Both web servers are running, but none is healthy.',
    symptoms: ['Every backend shows UNHEALTHY.', 'The firewall rule allow-lb allows port 80 only from 10.0.0.0/8.', 'SSH is open to 0.0.0.0/0.'],
    clues: ['Open the load balancer in the browser bar and read the last hop.', 'gcloud compute firewall-rules list --format="table(name,sourceRanges,targetTags,allowed)"', 'gcloud compute backend-services get-health <backend-service> --global'],
    hints: [
      'Google health checks and load balancers reach your VMs from fixed Google ranges, not from your own VPC range. Also look at who may use SSH and whether both servers are endpoints.',
      'google_compute_firewall "web" (allow-lb) has source_ranges = ["10.0.0.0/8"]. google_compute_firewall "ssh" allows 0.0.0.0/0, and only web1 is a google_compute_network_endpoint.',
      'Set allow-lb source_ranges = ["35.191.0.0/16", "130.211.0.0/22"]. Set allow-ssh source_ranges = ["35.235.240.0/20"]. Copy google_compute_network_endpoint "web1" as "web2" using google_compute_instance.web2.',
    ],
    checks: [
      { id: 'health', kind: 'static', title: 'allow-lb lets in the Google health check ranges', test: (tf) => resources(tf, 'google_compute_firewall', 'web').some((b) => /35\.191\.0\.0\/16/.test(b.body) && /130\.211\.0\.0\/22/.test(b.body)) },
      { id: 'ssh', kind: 'static', title: 'SSH is limited to Identity-Aware Proxy (35.235.240.0/20)', test: (tf) => resources(tf, 'google_compute_firewall', 'ssh').some((b) => /35\.235\.240\.0\/20/.test(b.body) && !/"0\.0\.0\.0\/0"/.test(b.body)) },
      { id: 'web2', kind: 'static', title: 'vm-web2 is in the endpoint group', test: (tf) => resources(tf, 'google_compute_network_endpoint').some((b) => /google_compute_instance\.web2\b/.test(b.body)) },
    ],
    live: [
      { id: 'live-fw', title: 'Live: a firewall rule allows the health check ranges', test: (t) => (t.firewalls || t.fws || []).some((f) => (f.from || []).includes('35.191.0.0/16')) },
    ],
  },
  {
    id: 'gcp-drill2', cloud: 'gcp', project: 'gcp-drill2', severity: 'SEV-2', title: 'Subnet secondary range overlaps the primary range',
    summary: 'The GKE cluster cannot create pods, and on-premises routers do not learn the pod range from the Cloud Router.',
    symptoms: ['Pod creation fails with an IP allocation error.', 'The subnet drill-gcp2-gke has primary range 10.230.0.0/20.', 'The secondary range pods is 10.230.8.0/21.'],
    clues: ['gcloud compute networks subnets describe drill-gcp2-gke --region us-central1', 'gcloud compute routers describe drill-gcp2-router --region us-central1', 'Compare the primary range with each secondary range.'],
    hints: [
      'Secondary ranges for pods and services must not overlap the primary range of the subnet or each other. A secondary range cannot be changed in place, so it is replaced.',
      'In google_compute_subnetwork "gke", the secondary_ip_range named pods uses ip_cidr_range 10.230.8.0/21, which lies inside 10.230.0.0/20.',
      'Change the pods secondary range to ip_cidr_range = "10.232.0.0/16". Keep services at 10.231.0.0/22 and leave the Cloud Router as it is.',
    ],
    checks: [
      { id: 'pods', kind: 'static', title: 'The pods secondary range no longer overlaps 10.230.0.0/20', test: (tf) => { const s = resources(tf, 'google_compute_subnetwork', 'gke')[0]; if (!s) return false; const pods = blocks(s.body, /secondary_ip_range/).find((b) => /range_name\s*=\s*"pods"/.test(b.body)); return !!pods && !/10\.230\./.test(pods.body) && /ip_cidr_range\s*=\s*"\d+\.\d+\.\d+\.\d+\/\d+"/.test(pods.body); } },
      { id: 'services', kind: 'static', title: 'The services secondary range is kept', test: (tf) => resources(tf, 'google_compute_subnetwork', 'gke').some((b) => /range_name\s*=\s*"services"/.test(b.body)) },
    ],
    live: [],
  },
  {
    id: 'gcp-drill3', cloud: 'gcp', project: 'gcp-drill3', severity: 'SEV-1', title: 'Bucket is public and the app has Editor',
    summary: 'Security found the reports bucket readable by anyone on the internet, and the reports app can change anything in the project.',
    symptoms: ['An anonymous download of a report succeeded.', 'The bucket IAM policy includes allUsers.', 'The service account has roles/editor on the project.'],
    clues: ['Open a report in the browser bar as a stranger.', 'gcloud storage buckets get-iam-policy <bucket>', 'gcloud projects get-iam-policy <project>'],
    hints: [
      'Remove the public grant and enforce public access prevention. Then replace the project-wide Editor role with read-only access on the reports bucket, and let the app read its one secret.',
      'Delete google_storage_bucket_iam_member "public" (member allUsers), set public_access_prevention = "enforced", and replace google_project_iam_member "app" with google_storage_bucket_iam_member.',
      'Delete the public member block and change "inherited" to "enforced". Change the project IAM member to google_storage_bucket_iam_member with bucket = google_storage_bucket.reports.name and role = "roles/storage.objectViewer". Add google_secret_manager_secret_iam_member for roles/secretmanager.secretAccessor on the db secret.',
    ],
    checks: [
      { id: 'private', kind: 'static', title: 'allUsers is removed and public access prevention is enforced', test: (tf) => !/allUsers/.test(stripComments(tf)) && /public_access_prevention\s*=\s*"enforced"/.test(stripComments(tf)) },
      { id: 'least', kind: 'static', title: 'The app is an object viewer on the reports bucket, not Editor', test: (tf) => !/roles\/editor/.test(stripComments(tf)) && resources(tf, 'google_storage_bucket_iam_member').some((b) => /roles\/storage\.objectViewer/.test(b.body) && /google_storage_bucket\.reports\.name/.test(b.body)) },
      { id: 'secret', kind: 'static', title: 'The app may read its secret', test: (tf) => resources(tf, 'google_secret_manager_secret_iam_member').some((b) => /secretAccessor/.test(b.body)) },
    ],
    live: [],
  },
  {
    id: 'oci-drill1', cloud: 'oci', project: 'oci-drill1', severity: 'SEV-1', title: 'Security list missing HTTP ingress, stateless egress',
    summary: 'Visitors cannot open vm-web. The web subnet uses the security list sl-web.',
    symptoms: ['Connections to port 80 time out.', 'sl-web allows SSH from the office only.', 'The egress rule of sl-web is marked stateless.'],
    clues: ['Open the public IP in the browser bar and read the security list hop.', 'oci network security-list list --compartment-id <tenancy> --vcn-id <vcn>', 'Check the stateless flag on each rule.'],
    hints: [
      'A security list must allow the request in. If its rules are stateless, the reply also needs its own rule in the other direction, because stateless rules remember nothing.',
      'oci_core_security_list "web" has no ingress_security_rules for TCP 80, and its egress_security_rules block sets stateless = true.',
      'Add an ingress_security_rules block with protocol = "6", source = "0.0.0.0/0" and tcp_options { min = 80, max = 80 }. In the egress rule set protocol = "all" and stateless = false.',
    ],
    checks: [
      { id: 'http', kind: 'static', title: 'sl-web allows TCP 80 in', test: (tf) => resources(tf, 'oci_core_security_list', 'web').some((b) => blocks(b.body, /ingress_security_rules/).some((r) => /min\s*=\s*80\b/.test(r.body))) || resources(tf, 'oci_core_default_security_list').some((b) => /min\s*=\s*80\b/.test(b.body)) },
      { id: 'stateful', kind: 'static', title: 'The egress rule is stateful', test: (tf) => resources(tf, 'oci_core_security_list', 'web').some((b) => blocks(b.body, /egress_security_rules/).every((r) => !/stateless\s*=\s*true/.test(r.body))) },
    ],
    live: [],
  },
  {
    id: 'oci-drill2', cloud: 'oci', project: 'oci-drill2', severity: 'SEV-1', title: 'Route table missing the internet gateway route',
    summary: 'vm-web10 has a public IP, but visitors time out. The internet gateway is enabled.',
    symptoms: ['Connections from the internet time out before any security rule is checked.', 'The default route table has no route rules.', 'Port 80 is not in the default security list either.'],
    clues: ['Open the public IP in the browser bar and read the hop that fails.', 'oci network route-table list --compartment-id <tenancy> --vcn-id <vcn>', 'oci network security-list list --compartment-id <tenancy> --vcn-id <vcn>'],
    hints: [
      'A public subnet reaches the internet only through a route to the internet gateway. After that, the security list must also allow the web port.',
      'oci_core_default_route_table "main" has no route_rules, and the default security list is not managed, so it allows only SSH and ping.',
      'Add route_rules { destination = "0.0.0.0/0", destination_type = "CIDR_BLOCK", network_entity_id = oci_core_internet_gateway.main.id }. Add oci_core_default_security_list "main" with ingress rules for TCP 22, ICMP and TCP 80.',
    ],
    checks: [
      { id: 'route', kind: 'static', title: 'The default route table sends 0.0.0.0/0 to the internet gateway', test: (tf) => resources(tf, 'oci_core_default_route_table', 'main').some((b) => /destination\s*=\s*"0\.0\.0\.0\/0"/.test(b.body) && /network_entity_id\s*=\s*oci_core_internet_gateway\.main\.id/.test(b.body)) },
      { id: 'http', kind: 'static', title: 'A security list allows TCP 80 in', test: (tf) => [...resources(tf, 'oci_core_default_security_list'), ...resources(tf, 'oci_core_security_list')].some((b) => blocks(b.body, /ingress_security_rules/).some((r) => /min\s*=\s*80\b/.test(r.body))) },
    ],
    live: [],
  },
  {
    id: 'oci-drill3', cloud: 'oci', project: 'oci-drill3', severity: 'SEV-2', title: 'Compartment policy and public Object Storage bucket',
    summary: 'The finance reports bucket can be read by anyone, and the finance-team policy grants access to the whole tenancy.',
    symptoms: ['An anonymous request downloaded a finance report.', 'The bucket access_type is ObjectRead.', 'The policy statement ends with "in tenancy".'],
    clues: ['Open a report in the browser bar as a stranger.', 'oci os bucket get --bucket-name <bucket>', 'oci iam policy list --compartment-id <tenancy>'],
    hints: [
      'A bucket with ObjectRead lets anyone read its objects. A policy that says "in tenancy" applies to every compartment, not only finance.',
      'Change access_type on oci_objectstorage_bucket "reports", and change the statements of oci_identity_policy "finance".',
      'Set access_type = "NoPublicAccess". Change the statement to "Allow group finance-team to manage all-resources in compartment finance".',
    ],
    checks: [
      { id: 'private', kind: 'static', title: 'The bucket is not publicly readable', test: (tf) => resources(tf, 'oci_objectstorage_bucket', 'reports').some((b) => /access_type\s*=\s*"NoPublicAccess"/.test(b.body)) },
      { id: 'policy', kind: 'static', title: 'The finance policy is limited to the finance compartment', test: (tf) => resources(tf, 'oci_identity_policy', 'finance').some((b) => /in compartment finance/.test(b.body) && !/in tenancy/.test(b.body)) },
    ],
    live: [],
  },
];

export const DRILLS = META.map((d) => ({ ...d, brokenTf: read(d.id, 'broken'), solutionTf: read(d.id, 'solution') }));
export const drillById = (id) => DRILLS.find((d) => d.id === id) || null;
export const drillByProject = (project) => DRILLS.find((d) => d.project === project) || null;
export const DRILL_PROJECT = /^(drill[1-3]|azure-drill[1-3]|gcp-drill[1-3]|oci-drill[1-3])$/;

/** Public view: no solutions and no check functions. */
export const publicDrill = (d, done) => ({ id: d.id, cloud: d.cloud, project: d.project, severity: d.severity, title: d.title, summary: d.summary, symptoms: d.symptoms, clues: d.clues, hints: d.hints, checks: [...d.checks, ...d.live].map((c) => ({ id: c.id, kind: c.kind || 'live', title: c.title })), done: !!done });

/** Runs the static checks on the learner's Terraform, and the live checks when the topology is real. */
export function verifyDrill(d, tf, topology) {
  const results = d.checks.map((c) => { let ok = false; try { ok = !!c.test(tf); } catch { ok = false; } return { id: c.id, kind: 'static', title: c.title, ok, detail: ok ? 'Found in your Terraform.' : 'Not fixed yet in your Terraform.' }; });
  const liveOk = topology && !topology.demo;
  for (const c of d.live) {
    if (!liveOk) { results.push({ id: c.id, kind: 'live', title: c.title, ok: null, detail: 'The simulated cloud is not running, so the live state was not checked.' }); continue; }
    let ok = false; try { ok = !!c.test(topology); } catch { ok = false; }
    results.push({ id: c.id, kind: 'live', title: c.title, ok, detail: ok ? 'The live resources match.' : 'The live resources do not show this yet. Apply your fix first.' });
  }
  const judged = results.filter((r) => r.ok !== null);
  return { results, passed: judged.length > 0 && judged.every((r) => r.ok), live: !!liveOk };
}
