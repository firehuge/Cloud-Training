import { ociTrace } from './oci-trace.js';
import { ran, say, tf } from './labs-kit.js';

// Oracle Cloud labs. They use only resource types that were checked against the pinned simulator version.
const vcn = (c, name) => c.t.vcns.find((v) => v.name === name);
const bucket = (c, name) => c.t.buckets.find((b) => b.name === name);
const vm = (c, name) => c.t.instances.find((v) => v.name === name);
const secret = (c, name) => c.t.secrets.find((s) => s.name === name);
const opens = (c, ip) => !!ip && ociTrace(c.t, { to: `http://${ip}/` }).ok;
const portOpen = (c, v, port) => {
  const subnet = c.t.subnets.find((s) => s.id === v?.subnet); if (!subnet) return false;
  const lists = c.t.securityLists.filter((s) => (subnet.securityLists.length ? subnet.securityLists.includes(s.id) : s.id === vcn(c, '')?.defaultSecurityList || s.vcn === subnet.vcn));
  return lists.some((s) => s.ingress.some((r) => (r.proto === 'tcp' || r.proto === 'all') && (!r.ports.length || r.ports.some((p) => { const [a, b = a] = p.split('-').map(Number); return port >= a && port <= b; })) && (!r.source || r.source === '0.0.0.0/0' || r.source === subnet.cidr)));
};
const sshWorld = (c, v) => {
  const subnet = c.t.subnets.find((s) => s.id === v?.subnet); if (!subnet) return false;
  return c.t.securityLists.filter((s) => s.vcn === subnet.vcn).some((s) => s.ingress.some((r) => r.proto === 'tcp' && r.source === '0.0.0.0/0' && r.ports.some((p) => { const [a, b = a] = p.split('-').map(Number); return 22 >= a && 22 <= b; })));
};

export const OCI_LABS = [
  {
    id: 'oci-lab1', title: 'A VCN with subnets', minutes: 20, tools: 'Terraform, OCI CLI',
    why: 'A virtual cloud network is your private network in Oracle Cloud. You will build one from code and learn the plan, apply loop.',
    steps: [
      { id: 'init', title: 'Download the Oracle Cloud provider', text: 'Read main.tf from top to bottom, then press Init. It installs oci, the plugin that lets Terraform talk to Oracle Cloud. You do this once per folder.', tf: tf('init'), check: (c) => say(ran(c, /^terraform init/), 'The folder is ready.', 'Run terraform init.') },
      { id: 'plan', title: 'Read the plan', text: 'Plan shows what would change without touching anything. It should add 3 resources: a VCN and two subnets.', tf: tf('plan'), check: (c) => say(ran(c, /^terraform plan/), 'You ran a plan.', 'Run terraform plan.') },
      { id: 'apply', title: 'Build it', text: 'Watch the canvas as the pieces appear. Both subnets are in the same VCN.', tf: tf('apply -auto-approve'), check: (c) => { const v = vcn(c, 'vcn-lab1'), n = c.t.subnets.filter((s) => s.vcn === v?.id).length; return say(v && n >= 2, `vcn-lab1 exists with ${n} subnets.`, 'No VCN named vcn-lab1 with two subnets yet. Run terraform apply -auto-approve.'); } },
      { id: 'list', title: 'Look at it with the OCI CLI', text: 'Ask Oracle Cloud itself what is in the network. Each /24 has 256 addresses, and Oracle keeps 3 of them: the network address, the default gateway and the broadcast address.', cmds: ["oci network subnet list --compartment-id {{account}} --vcn-id {{out:vcn_id}} --query 'data[].{name:\"display-name\", range:\"cidr-block\"}'"], check: (c) => say(ran(c, /^oci network subnet list/), 'You listed the subnets.', 'Run the oci command.') },
      { id: 'data', title: 'Your turn: add a data subnet', text: 'In main.tf, add a third subnet called data with the range 10.20.3.0/24, then plan and apply. The plan should say "1 to add".', hint: 'Copy the whole resource "oci_core_subnet" "app" block, paste it below, and change the label, the display name and the CIDR.', tf: tf('plan', 'apply -auto-approve'), check: (c) => { const s = c.t.subnets.find((x) => x.vcn === vcn(c, 'vcn-lab1')?.id && x.name === 'data'); return say(s?.cidr === '10.20.3.0/24', 'The data subnet is in place.', s ? `The data subnet has range ${s.cidr}, not 10.20.3.0/24.` : 'There is no subnet called data yet.'); } },
    ],
    review: 'A VCN lives in one region. Subnets can be regional, which is the default, or tied to one availability domain. Oracle keeps the first two addresses and the last one of every subnet.',
  },
  {
    id: 'oci-lab2', title: 'Object Storage: private buckets and files', minutes: 20, tools: 'Terraform, OCI CLI',
    why: 'Buckets hold backups, logs and data. You will create one with code, upload a file, and check that strangers stay out.',
    steps: [
      { id: 'apply', title: 'Create the bucket', text: 'Every tenancy has one Object Storage namespace. The bucket is private: access_type is NoPublicAccess.', tf: tf('init', 'apply -auto-approve'), check: (c) => say(bucket(c, 'lab2-docs'), `${bucket(c, 'lab2-docs')?.name} exists.`, 'The bucket does not exist yet.') },
      { id: 'upload', title: 'Upload a file', text: 'hello.txt is already in your project folder. Upload it, then list the bucket.', cmds: ['oci os object put --bucket-name lab2-docs --file hello.txt --force', 'oci os object list --bucket-name lab2-docs'], check: (c) => say(bucket(c, 'lab2-docs')?.objects.some((o) => o.name === 'hello.txt'), 'hello.txt is in the bucket.', 'hello.txt is not in the bucket yet.') },
      { id: 'stranger', title: 'Try it as a stranger', text: 'Open the file in the browser bar above the canvas. Object Storage answers "not found", because the browser is not signed in and the bucket is private. That is what you want.', url: 'https://objectstorage.us-ashburn-1.oraclecloud.com/n/{{out:namespace}}/b/lab2-docs/o/hello.txt', check: (c) => { const b = bucket(c, 'lab2-docs'); if (!b) return say(false, '', 'The bucket does not exist yet.'); return say(c.traced && !ociTrace(c.t, { to: `https://objectstorage.us-ashburn-1.oraclecloud.com/n/${c.t.namespace}/b/lab2-docs/o/hello.txt` }).ok, 'Strangers cannot read the file.', c.traced ? 'The file is public. Set the bucket back to NoPublicAccess.' : 'Open the address in the browser bar first.'); } },
      { id: 'versioning', title: 'Check versioning', text: 'Versioning is on, so overwriting a file keeps the old copy.', cmds: ['oci os bucket get --bucket-name lab2-docs --query "data.versioning"'], check: (c) => say(bucket(c, 'lab2-docs')?.versioning && ran(c, /^oci os bucket get/), 'The bucket keeps old versions.', 'Run the oci command, and check that versioning is enabled.') },
    ],
    review: 'Buckets are private by default. ObjectRead lets anyone read objects, and ObjectReadWithoutList lets anyone read an object whose name they know, without listing the bucket. Pre-authenticated requests give one person a link that expires.',
  },
  {
    id: 'oci-lab3', title: 'A web server behind a security list', minutes: 25, tools: 'Terraform, OCI CLI',
    why: 'Most "the site is down" calls end at a security rule. You will see a blocked packet, open exactly one port, and learn how security lists and network security groups work together.',
    steps: [
      { id: 'apply', title: 'Build the server', text: 'This makes a VCN, an internet gateway, a route to it, a public subnet and a small instance that installs a web server when it starts.', tf: tf('init', 'apply -auto-approve'), check: (c) => say(vm(c, 'vm-web')?.state === 'running', 'vm-web is running.', 'vm-web is not running yet.') },
      { id: 'blocked', title: 'Watch it fail', text: 'Open the server in the browser bar. The packet stops at the security list and the browser times out. The default security list lets in SSH and ping only.', url: 'http://{{out:public_ip}}/', check: (c) => say(c.traced && vm(c, 'vm-web')?.publicIp, 'You saw where the packet stops.', 'Open the address in the browser bar.') },
      { id: 'open', title: 'Your turn: open port 80', text: 'In main.tf, add an ingress rule for TCP port 80 from 0.0.0.0/0 to the default security list of the VCN, then apply. Security rules only allow. There is no deny rule.', hint: 'Add a resource "oci_core_default_security_list" that manages oci_core_vcn.main.default_security_list_id, and keep the default rules for SSH and ICMP when you write the ingress rules, or add a new oci_core_security_list and attach it to the subnet.', tf: tf('apply -auto-approve'), check: (c) => say(opens(c, vm(c, 'vm-web')?.publicIp), 'The site opens from the internet.', 'Port 80 is still closed for vm-web.') },
      { id: 'nsg', title: 'Look at network security groups', text: 'A network security group is a set of rules that you attach to a VNIC instead of to a subnet. List them.', cmds: ['oci network nsg list --compartment-id {{account}}'], check: (c) => say(ran(c, /^oci network nsg list/), 'You listed the network security groups.', 'Run the oci command.') },
    ],
    review: 'Security lists belong to the subnet. Network security groups belong to the VNIC. A packet is allowed if either one allows it. Both are stateful by default. For SSH, allow only the addresses that need it.',
  },
  {
    id: 'oci-lab4', title: 'Vault and secrets', minutes: 20, tools: 'Terraform, OCI CLI',
    why: 'Passwords in code end up in Git. You will keep one in a vault, read it back, and add a second secret.',
    steps: [
      { id: 'apply', title: 'Create the vault and the secret', text: 'A vault holds keys. A secret is encrypted with one key of the vault. The value is stored as base64.', tf: tf('init', 'apply -auto-approve'), check: (c) => say(c.t.vaults.some((v) => v.name === 'vault-lab4') && secret(c, 'db-password'), 'vault-lab4 and db-password exist.', 'The vault or the secret does not exist yet.') },
      { id: 'read', title: 'Read the secret', text: 'This is what an app does when it starts, so the password never has to be in its settings.', cmds: ["oci secrets secret-bundle get-secret-bundle-by-name --secret-name db-password --vault-id {{out:vault_id}} --query 'data.\"secret-bundle-content\".content'"], check: (c) => say(ran(c, /^oci secrets secret-bundle/), 'You read the secret.', 'Run the oci command.') },
      { id: 'second', title: 'Your turn: add a second secret', text: 'In main.tf, add a secret called api-key in the same vault, and apply.', hint: 'Copy the oci_vault_secret block, change the label to api, the secret_name to api-key, and the content.', tf: tf('plan', 'apply -auto-approve'), check: (c) => say(secret(c, 'api-key'), 'api-key is stored.', 'There is no secret called api-key yet.') },
    ],
    review: 'Deleting a vault, key or secret is scheduled, not instant, so a mistake can be cancelled for a while. Terraform writes secret values to its state file, so protect the state too.',
  },
  {
    id: 'oci-lab5', title: 'Compartments and policies', minutes: 25, tools: 'Terraform, OCI CLI',
    why: 'A login that can do too much turns a small mistake into a big one. You will put a team in a compartment and cut its rights down to that compartment.',
    steps: [
      { id: 'apply', title: 'Create the compartment', text: 'main.tf makes a compartment called dev and a group called developers, but the policy lets that group manage everything in the tenancy. Find that line before you go on.', tf: tf('init', 'apply -auto-approve'), check: (c) => say(c.t.compartments.some((x) => x.name === 'dev') && c.t.policies.some((p) => p.name === 'developers-policy'), 'The dev compartment and the policy exist.', 'Nothing has been built yet.') },
      { id: 'find', title: 'Find the problem', text: 'A policy is a list of statements. This prints them.', cmds: ['oci iam policy list --compartment-id {{account}} --query "data[].statements"'], check: (c) => say(ran(c, /^oci iam policy list/), 'You read the policies.', 'Run the oci command.') },
      { id: 'fix', title: 'Your turn: limit it to dev', text: 'In main.tf, change the statement to: Allow group developers to manage all-resources in compartment dev. Then plan and apply.', hint: 'Replace "in tenancy" with "in compartment dev".', tf: tf('plan', 'apply -auto-approve'), check: (c) => { const p = c.t.policies.find((x) => x.name === 'developers-policy'), s = (p?.statements || []).join(' '); return say(p && /compartment\s+dev/i.test(s) && !/in\s+tenancy/i.test(s), 'developers may manage only the dev compartment.', p ? 'The policy still reaches the whole tenancy, or does not name compartment dev.' : 'The policy does not exist.'); } },
      { id: 'list', title: 'List the compartments', text: 'Compartments can hold other compartments. The tenancy itself is the root compartment.', cmds: ['oci iam compartment list --compartment-id {{account}} --query "data[].name"'], check: (c) => say(ran(c, /^oci iam compartment list/), 'You listed the compartments.', 'Run the oci command.') },
    ],
    review: 'Policies are written as Allow <subject> to <verb> <resource> in <location>. Verbs are inspect, read, use and manage. Put resources in compartments, and write policies for the compartment, not the tenancy.',
  },
  {
    id: 'oci-lab6', title: 'Fix the broken load balancer', minutes: 35, tools: 'Terraform, OCI CLI',
    why: 'A load balancer answers 502 when no backend is healthy. You will find the causes one at a time and prove that the site survives a stopped server.',
    steps: [
      { id: 'apply', title: 'Build the broken site', text: 'Two web servers sit behind a public load balancer, but the site does not open.', tf: tf('init', 'apply -auto-approve'), check: (c) => say(c.t.lbs.some((l) => l.name === 'lb-lab6') && vm(c, 'vm-web1') && vm(c, 'vm-web2'), 'The load balancer and both servers exist.', 'Nothing has been built yet.') },
      { id: 'broken', title: 'See the error', text: 'Open the load balancer in the browser bar. A 502 means the load balancer answered, but no backend was healthy.', url: 'http://{{out:site_ip}}/', check: (c) => say(c.traced, 'You saw the error.', 'Open the address in the browser bar.') },
      { id: 'port', title: 'Mistake 1: port 80 is closed', text: 'The health check and the requests reach the servers on port 80. Add an ingress rule for TCP 80 from the subnet 10.60.1.0/24, or from 0.0.0.0/0, to the security list.', hint: 'Use oci_core_default_security_list, or a new security list attached to the subnet.', tf: tf('apply -auto-approve'), check: (c) => say(portOpen(c, vm(c, 'vm-web1'), 80), 'Port 80 is open to the servers.', 'Port 80 is still closed.') },
      { id: 'backend', title: 'Mistake 2: one server is missing', text: 'Only vm-web1 is a backend. Add vm-web2 to the backend set.', hint: 'Copy the oci_load_balancer_backend block, change the label to web2 and use oci_core_instance.web2.private_ip.', tf: tf('apply -auto-approve'), check: (c) => { const lb = c.t.lbs.find((l) => l.name === 'lb-lab6'), ips = lb?.sets.flatMap((s) => s.backends.map((b) => b.ip)) || []; return say(vm(c, 'vm-web2') && ips.includes(vm(c, 'vm-web2').privateIp), 'Both servers are backends.', 'vm-web2 is not a backend yet.'); } },
      { id: 'works', title: 'Open the site', text: 'Open the load balancer again. It should answer now.', url: 'http://{{out:site_ip}}/', check: (c) => { const lb = c.t.lbs.find((l) => l.name === 'lb-lab6'); return say(lb && opens(c, lb.address), 'The site opens.', 'The site is still down.'); } },
      { id: 'ssh', title: 'Mistake 3: SSH is open to the world', text: 'The default security list lets SSH in from 0.0.0.0/0. Change that source to a range you trust, for example 10.60.0.0/16.', hint: 'In the default security list, change the SSH rule source from 0.0.0.0/0.', tf: tf('apply -auto-approve'), check: (c) => say(vm(c, 'vm-web1') && !sshWorld(c, vm(c, 'vm-web1')), 'SSH is closed to the internet.', 'SSH is still open to 0.0.0.0/0.') },
      { id: 'fail', title: 'Prove that it survives a failure', text: 'Stop the first server and open the site once more. The health check notices, and vm-web2 answers.', cmds: ['oci compute instance action --instance-id <vm-web1 OCID> --action STOP'], url: 'http://{{out:site_ip}}/', check: (c) => { const off = vm(c, 'vm-web1') && vm(c, 'vm-web1').state !== 'running', lb = c.t.lbs.find((l) => l.name === 'lb-lab6'); return say(off && lb && opens(c, lb.address), 'vm-web1 is off and the site still works.', off ? 'vm-web1 is off, but the site is down.' : 'vm-web1 is still running.'); } },
    ],
    review: 'Go from the outside in: public address, listener, backend set, health check, security rules, then the program on the server. A 502 comes from the load balancer itself and nearly always means that no backend is healthy. A timeout means that something dropped the packet.',
  },
];
