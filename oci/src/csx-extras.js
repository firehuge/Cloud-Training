const CLOUD_NAMES = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const c = (service, cli, terraform) => ({ service, cli, terraform });
const row = (category, job, aws, azure, gcp, oci, note = '') => ({ category, job, aws, azure, gcp, oci, note });

const CATEGORIES = [
  'Networking',
  'Compute and serverless',
  'Load balancing, DNS and TLS',
  'Storage, databases and secrets',
  'IAM, identities and policies',
  'Logging, monitoring and FinOps',
];

const ROSETTA = [
  row('Networking', 'Private network',
    c('VPC', 'aws ec2 create-vpc --cidr-block 10.0.0.0/16', 'aws_vpc'),
    c('Virtual Network (VNet)', 'az network vnet create --name app --resource-group rg --address-prefix 10.0.0.0/16', 'azurerm_virtual_network'),
    c('VPC network', 'gcloud compute networks create app --subnet-mode=custom', 'google_compute_network'),
    c('Virtual Cloud Network (VCN)', 'oci network vcn create --compartment-id <compartment> --cidr-block 10.0.0.0/16', 'oci_core_vcn'),
    'Azure resources live in a resource group. OCI resources live in a compartment. A Google Cloud VPC is global.'),
  row('Networking', 'Subnet',
    c('Subnet', 'aws ec2 create-subnet --vpc-id <vpc> --cidr-block 10.0.1.0/24', 'aws_subnet'),
    c('Subnet', 'az network vnet subnet create --name web --vnet-name app --resource-group rg --address-prefixes 10.0.1.0/24', 'azurerm_subnet'),
    c('Subnetwork', 'gcloud compute networks subnets create web --network app --region us-central1 --range 10.0.1.0/24', 'google_compute_subnetwork'),
    c('Subnet', 'oci network subnet create --vcn-id <vcn> --compartment-id <compartment> --cidr-block 10.0.1.0/24', 'oci_core_subnet'),
    'An AWS subnet sits in one Availability Zone. A Google Cloud subnet is regional.'),
  row('Networking', 'Reserved public IP',
    c('Elastic IP', 'aws ec2 allocate-address --domain vpc', 'aws_eip'),
    c('Public IP address', 'az network public-ip create --name web-ip --resource-group rg --sku Standard', 'azurerm_public_ip'),
    c('Static external IP', 'gcloud compute addresses create web-ip --region us-central1', 'google_compute_address'),
    c('Reserved public IP', 'oci network public-ip create --compartment-id <compartment> --lifetime RESERVED', 'oci_core_public_ip'),
    'A reserved address stays yours when the server is stopped. An ephemeral address can change.'),
  row('Networking', 'Internet gateway',
    c('Internet gateway', 'aws ec2 create-internet-gateway', 'aws_internet_gateway'),
    c('Internet access through a public IP', 'az network public-ip create --name web-ip --resource-group rg', 'azurerm_public_ip'),
    c('Default internet gateway route', 'gcloud compute routes create internet --network app --destination-range 0.0.0.0/0 --next-hop-gateway default-internet-gateway', 'google_compute_route'),
    c('Internet gateway', 'oci network internet-gateway create --vcn-id <vcn> --compartment-id <compartment>', 'oci_core_internet_gateway'),
    'Azure has no separate internet gateway object. A public IP on the resource provides internet access.'),
  row('Networking', 'Outbound internet for private servers',
    c('NAT gateway', 'aws ec2 create-nat-gateway --subnet-id <subnet> --allocation-id <eip>', 'aws_nat_gateway'),
    c('NAT Gateway', 'az network nat gateway create --name nat --resource-group rg', 'azurerm_nat_gateway'),
    c('Cloud NAT', 'gcloud compute routers nats create nat --router router --region us-central1 --auto-allocate-nat-external-ips --nat-all-subnet-ip-ranges', 'google_compute_router_nat'),
    c('NAT gateway', 'oci network nat-gateway create --vcn-id <vcn> --compartment-id <compartment>', 'oci_core_nat_gateway')),
  row('Networking', 'Join two private networks',
    c('VPC peering', 'aws ec2 create-vpc-peering-connection --vpc-id <vpc> --peer-vpc-id <peer>', 'aws_vpc_peering_connection'),
    c('VNet peering', 'az network vnet peering create --name to-hub --vnet-name app --remote-vnet <hub> --resource-group rg', 'azurerm_virtual_network_peering'),
    c('VPC Network Peering', 'gcloud compute networks peerings create to-hub --network app --peer-network hub', 'google_compute_network_peering'),
    c('Local peering gateway', 'oci network local-peering-gateway create --vcn-id <vcn> --compartment-id <compartment>', 'oci_core_local_peering_gateway'),
    'Peering is not transitive. Overlapping CIDR ranges cannot be peered.'),
  row('Networking', 'Hub for many networks',
    c('Transit Gateway', 'aws ec2 create-transit-gateway', 'aws_ec2_transit_gateway'),
    c('Virtual WAN', 'az network vwan create --name hub --resource-group rg', 'azurerm_virtual_wan'),
    c('Network Connectivity Center', 'gcloud network-connectivity hubs create hub', 'google_network_connectivity_hub'),
    c('Dynamic Routing Gateway', 'oci network drg create --compartment-id <compartment>', 'oci_core_drg')),
  row('Networking', 'Firewall rules',
    c('Security group', 'aws ec2 authorize-security-group-ingress --group-id <sg> --protocol tcp --port 443 --cidr 10.0.0.0/16', 'aws_security_group'),
    c('Network security group', 'az network nsg rule create --nsg-name web --resource-group rg --name https --priority 100 --destination-port-ranges 443 --access Allow --protocol Tcp', 'azurerm_network_security_group'),
    c('VPC firewall rule', 'gcloud compute firewall-rules create allow-https --network app --allow tcp:443 --source-ranges 10.0.0.0/16', 'google_compute_firewall'),
    c('Security list or network security group', 'oci network nsg rules add --nsg-id <nsg> --security-rules file://rules.json', 'oci_core_network_security_group'),
    'AWS security groups are stateful. Azure NSG rules have a priority. OCI security lists apply to a subnet, and NSGs apply to chosen VNICs.'),

  row('Compute and serverless', 'Virtual machine',
    c('EC2', 'aws ec2 run-instances --image-id <ami> --instance-type t3.micro', 'aws_instance'),
    c('Virtual Machines', 'az vm create --name web --resource-group rg --image Ubuntu2204', 'azurerm_linux_virtual_machine'),
    c('Compute Engine', 'gcloud compute instances create web --zone us-central1-a', 'google_compute_instance'),
    c('Compute instance', 'oci compute instance launch --compartment-id <compartment> --availability-domain <ad> --shape VM.Standard.E4.Flex', 'oci_core_instance')),
  row('Compute and serverless', 'Group that grows and shrinks',
    c('EC2 Auto Scaling', 'aws autoscaling create-auto-scaling-group --auto-scaling-group-name web --min-size 2 --max-size 6', 'aws_autoscaling_group'),
    c('VM Scale Sets', 'az vmss create --name web --resource-group rg --instance-count 2', 'azurerm_linux_virtual_machine_scale_set'),
    c('Managed instance group', 'gcloud compute instance-groups managed create web --size 2 --template web --zone us-central1-a', 'google_compute_instance_group_manager'),
    c('Instance pool', 'oci compute-management instance-pool create --compartment-id <compartment> --instance-configuration-id <config> --size 2', 'oci_core_instance_pool')),
  row('Compute and serverless', 'Functions',
    c('Lambda', 'aws lambda create-function --function-name hello --runtime nodejs22.x --handler index.handler --role <role> --zip-file fileb://app.zip', 'aws_lambda_function'),
    c('Functions', 'az functionapp create --name hello --resource-group rg --consumption-plan-location eastus --runtime node', 'azurerm_linux_function_app'),
    c('Cloud Run functions', 'gcloud functions deploy hello --runtime nodejs22 --trigger-http', 'google_cloudfunctions2_function'),
    c('Functions', 'oci fn function create --application-id <app> --display-name hello --image <image> --memory-in-mbs 256', 'oci_functions_function')),
  row('Compute and serverless', 'Containers without managing servers',
    c('ECS on Fargate', 'aws ecs create-service --cluster app --service-name web --task-definition web --launch-type FARGATE', 'aws_ecs_service'),
    c('Container Apps', 'az containerapp create --name web --resource-group rg --image <image>', 'azurerm_container_app'),
    c('Cloud Run', 'gcloud run deploy web --image <image> --region us-central1', 'google_cloud_run_v2_service'),
    c('Container Instances', 'oci container-instances container-instance create --compartment-id <compartment> --shape CI.Standard.E4.Flex', 'oci_container_instances_container_instance')),
  row('Compute and serverless', 'Kubernetes',
    c('EKS', 'aws eks create-cluster --name app --role-arn <role> --resources-vpc-config subnetIds=<subnet>', 'aws_eks_cluster'),
    c('AKS', 'az aks create --name app --resource-group rg --node-count 2', 'azurerm_kubernetes_cluster'),
    c('GKE', 'gcloud container clusters create app --zone us-central1-a', 'google_container_cluster'),
    c('OKE', 'oci ce cluster create --compartment-id <compartment> --name app --vcn-id <vcn> --kubernetes-version <version>', 'oci_containerengine_cluster')),

  row('Load balancing, DNS and TLS', 'Web load balancer (layer 7)',
    c('Application Load Balancer', 'aws elbv2 create-load-balancer --name web --subnets <subnet-a> <subnet-b>', 'aws_lb'),
    c('Application Gateway', 'az network application-gateway create --name web --resource-group rg', 'azurerm_application_gateway'),
    c('Application Load Balancer', 'gcloud compute url-maps create web --default-service <backend>', 'google_compute_url_map'),
    c('Load Balancer', 'oci lb load-balancer create --compartment-id <compartment> --display-name web --shape-name flexible --subnet-ids <subnet>', 'oci_load_balancer_load_balancer')),
  row('Load balancing, DNS and TLS', 'DNS zone',
    c('Route 53', 'aws route53 create-hosted-zone --name example.com --caller-reference unique', 'aws_route53_zone'),
    c('Azure DNS', 'az network dns zone create --name example.com --resource-group rg', 'azurerm_dns_zone'),
    c('Cloud DNS', 'gcloud dns managed-zones create example --dns-name example.com. --description "public zone"', 'google_dns_managed_zone'),
    c('DNS', 'oci dns zone create --compartment-id <compartment> --name example.com --zone-type PRIMARY', 'oci_dns_zone')),
  row('Load balancing, DNS and TLS', 'TLS certificate',
    c('Certificate Manager', 'aws acm request-certificate --domain-name www.example.com --validation-method DNS', 'aws_acm_certificate'),
    c('Key Vault certificate', 'az keyvault certificate create --vault-name vault --name web --policy "$(az keyvault certificate get-default-policy)"', 'azurerm_key_vault_certificate'),
    c('Certificate Manager', 'gcloud certificate-manager certificates create web --domains www.example.com', 'google_certificate_manager_certificate'),
    c('Certificates', 'oci certs-mgmt certificate create-by-importing-config --compartment-id <compartment> --name web', 'oci_certificates_management_certificate'),
    'A public certificate must be validated, often with a DNS record, before a load balancer can use it.'),

  row('Storage, databases and secrets', 'Object storage',
    c('S3', 'aws s3 mb s3://example-bucket', 'aws_s3_bucket'),
    c('Blob Storage', 'az storage container create --name files --account-name <account>', 'azurerm_storage_container'),
    c('Cloud Storage', 'gcloud storage buckets create gs://example-bucket', 'google_storage_bucket'),
    c('Object Storage', 'oci os bucket create --compartment-id <compartment> --name example-bucket', 'oci_objectstorage_bucket'),
    'Azure blobs live in a container inside a storage account.'),
  row('Storage, databases and secrets', 'Lifecycle rules for old objects',
    c('S3 lifecycle', 'aws s3api put-bucket-lifecycle-configuration --bucket example-bucket --lifecycle-configuration file://lifecycle.json', 'aws_s3_bucket_lifecycle_configuration'),
    c('Storage management policy', 'az storage account management-policy create --account-name <account> --policy @lifecycle.json', 'azurerm_storage_management_policy'),
    c('Cloud Storage lifecycle', 'gcloud storage buckets update gs://example-bucket --lifecycle-file=lifecycle.json', 'google_storage_bucket'),
    c('Object lifecycle policy', 'oci os object-lifecycle-policy put --bucket-name example-bucket --items file://lifecycle.json', 'oci_objectstorage_object_lifecycle_policy')),
  row('Storage, databases and secrets', 'Relational database',
    c('RDS', 'aws rds create-db-instance --db-instance-identifier app --engine postgres --allocated-storage 20 --master-username app', 'aws_db_instance'),
    c('Azure Database for PostgreSQL', 'az postgres flexible-server create --name app --resource-group rg', 'azurerm_postgresql_flexible_server'),
    c('Cloud SQL', 'gcloud sql instances create app --database-version POSTGRES_16 --region us-central1', 'google_sql_database_instance'),
    c('Autonomous Database', 'oci db autonomous-database create --compartment-id <compartment> --db-name app --cpu-core-count 1', 'oci_database_autonomous_database')),
  row('Storage, databases and secrets', 'Secrets',
    c('Secrets Manager', 'aws secretsmanager create-secret --name db-password --secret-string <secret>', 'aws_secretsmanager_secret'),
    c('Key Vault secret', 'az keyvault secret set --vault-name vault --name db-password --value <secret>', 'azurerm_key_vault_secret'),
    c('Secret Manager', 'gcloud secrets create db-password --replication-policy automatic', 'google_secret_manager_secret'),
    c('Vault secret', 'oci vault secret create-base64 --compartment-id <compartment> --vault-id <vault> --key-id <key> --secret-name db-password', 'oci_vault_secret')),

  row('IAM, identities and policies', 'Who may do what',
    c('IAM policy and role', 'aws iam create-role --role-name app --assume-role-policy-document file://trust.json', 'aws_iam_role'),
    c('Azure RBAC role assignment', 'az role assignment create --assignee <principal> --role Reader --scope <scope>', 'azurerm_role_assignment'),
    c('Cloud IAM binding', 'gcloud projects add-iam-policy-binding <project> --member user:ana@example.com --role roles/viewer', 'google_project_iam_member'),
    c('IAM policy', 'oci iam policy create --compartment-id <compartment> --name readers --statements file://statements.json', 'oci_identity_policy')),
  row('IAM, identities and policies', 'Identity for a workload, with no stored password',
    c('Instance profile', 'aws iam create-instance-profile --instance-profile-name app', 'aws_iam_instance_profile'),
    c('Managed identity', 'az identity create --name app --resource-group rg', 'azurerm_user_assigned_identity'),
    c('Service account', 'gcloud iam service-accounts create app --display-name app', 'google_service_account'),
    c('Dynamic group', 'oci iam dynamic-group create --compartment-id <compartment> --name app --matching-rule "ALL {instance.compartment.id = compartment}"', 'oci_identity_dynamic_group')),
  row('IAM, identities and policies', 'Separate teams, projects and bills',
    c('Organizations account', 'aws organizations create-account --email team@example.com --account-name team', 'aws_organizations_account'),
    c('Management group', 'az account management-group create --name team', 'azurerm_management_group'),
    c('Project', 'gcloud projects create team-project', 'google_project'),
    c('Compartment', 'oci iam compartment create --compartment-id <tenancy> --name team --description team', 'oci_identity_compartment')),

  row('Logging, monitoring and FinOps', 'Metrics and alarms',
    c('CloudWatch', 'aws cloudwatch put-metric-alarm --alarm-name high-cpu --metric-name CPUUtilization --namespace AWS/EC2 --statistic Average --period 300 --threshold 80 --comparison-operator GreaterThanThreshold --evaluation-periods 1', 'aws_cloudwatch_metric_alarm'),
    c('Azure Monitor', 'az monitor metrics alert create --name high-cpu --resource-group rg --scopes <id> --condition "avg Percentage CPU > 80"', 'azurerm_monitor_metric_alert'),
    c('Cloud Monitoring', 'gcloud monitoring policies create --policy-from-file=policy.json', 'google_monitoring_alert_policy'),
    c('Monitoring alarm', 'oci monitoring alarm create --compartment-id <compartment> --display-name high-cpu --metric-compartment-id <compartment> --namespace oci_computeagent --query-text "CpuUtilization[1m].mean() > 80" --severity CRITICAL --destinations <topic>', 'oci_monitoring_alarm')),
  row('Logging, monitoring and FinOps', 'Record of who changed what',
    c('CloudTrail', 'aws cloudtrail lookup-events --max-results 10', 'aws_cloudtrail'),
    c('Activity Log', 'az monitor activity-log list --max-events 10', 'azurerm_monitor_diagnostic_setting'),
    c('Cloud Audit Logs', 'gcloud logging read "logName:cloudaudit.googleapis.com" --limit 10', 'google_project_iam_audit_config'),
    c('Audit', 'oci audit event list --compartment-id <compartment>', 'oci_audit_configuration')),
  row('Logging, monitoring and FinOps', 'Spending alerts',
    c('AWS Budgets', 'aws budgets create-budget --account-id <account> --budget file://budget.json', 'aws_budgets_budget'),
    c('Cost Management budget', 'az consumption budget create --budget-name monthly --amount 100 --category Cost --time-grain Monthly', 'azurerm_consumption_budget_subscription'),
    c('Cloud Billing budget', 'gcloud billing budgets create --billing-account <account> --display-name monthly --budget-amount 100', 'google_billing_budget'),
    c('Budgets', 'oci budgets budget create --compartment-id <compartment> --amount 100 --reset-period MONTHLY', 'oci_budget_budget')),
  row('Logging, monitoring and FinOps', 'Detailed billing export for FinOps and FOCUS',
    c('Cost and Usage Report', 'aws cur describe-report-definitions', 'aws_cur_report_definition'),
    c('Cost Management export', 'az costmanagement export list --scope <scope>', 'azurerm_subscription_cost_management_export'),
    c('Cloud Billing export to BigQuery', 'bq ls --project_id <project> billing_export', 'google_bigquery_dataset'),
    c('Cost reports', 'oci usage-api usage-summary request-summarized-usages --tenant-id <tenancy> --time-usage-started <start> --time-usage-ended <end>', 'oci_usage_proxy_subscription'),
    'FOCUS maps these exports onto common columns such as BilledCost, EffectiveCost, ServiceCategory and Tags.'),
];

// ---------------------------------------------------------------------------
// Cross-Cloud Rosetta Stone + live FinOps Monthly Cost Estimator.
// Added to the offline single-file simulators. Everything is inline: no network, no CDN.
// The current cloud comes from data-cloud on <html>.
// ---------------------------------------------------------------------------
(function () {
  'use strict';
  const CLOUD = document.documentElement.getAttribute('data-cloud') || 'aws';
  const CLOUDS = ['aws', 'azure', 'gcp', 'oci'];
  const HRS = 730;
  const x = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const usd = (n) => '$' + (Math.round(n * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const L = (v) => !v ? [] : Array.isArray(v) ? v : typeof v === 'object' ? Object.values(v) : [];
  const low = (s) => String(s || '').toLowerCase();

  // ----- toolbar buttons -------------------------------------------------
  function header() { return document.querySelector('body > header'); }
  function addButtons() {
    const h = header();
    if (!h || document.getElementById('csx-rosetta')) return;
    const mk = (id, label, title) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'b csx-tb'; b.id = id; b.textContent = label; b.title = title; return b; };
    const r = mk('csx-rosetta', 'Rosetta', 'Cross-Cloud Rosetta Stone: the same job on AWS, Azure, Google Cloud and Oracle Cloud');
    const c = mk('csx-cost', 'FinOps Cost', 'FinOps monthly cost estimate for the resources on this canvas');
    r.addEventListener('click', openRosetta);
    c.addEventListener('click', openCost);
    const anchor = h.querySelector('select');
    if (anchor) { h.insertBefore(r, anchor); h.insertBefore(c, anchor); } else { h.appendChild(r); h.appendChild(c); }
  }

  // ----- dialog ------------------------------------------------------------
  let dlg = null, mode = '', timer = 0, lastSig = '';
  function dialog() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog');
    dlg.id = 'csx-dlg';
    dlg.setAttribute('aria-labelledby', 'csx-title');
    dlg.addEventListener('close', () => { stopWatch(); mode = ''; });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    document.body.appendChild(dlg);
    return dlg;
  }
  function show() { const d = dialog(); if (!d.open) d.showModal(); }

  async function copyText(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch (e) { ok = false; }
    if (!ok) {
      const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', '');
      t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      t.remove();
    }
    btn.textContent = ok ? 'Copied' : 'Copy failed';
    setTimeout(() => { if (btn.isConnected) btn.textContent = 'Copy'; }, 1200);
  }

  // ----- Rosetta Stone -----------------------------------------------------
  let find = '', category = 'all';
  function rosettaRows() {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return ROSETTA.filter((r) => (category === 'all' || r.category === category) && words.every((w) =>
      [r.job, r.category, r.note, ...CLOUDS.flatMap((k) => [r[k].service, r[k].cli, r[k].terraform])].join(' ').toLowerCase().includes(w)));
  }
  function snippet(kind, text) {
    return '<div class="csx-snip"><span>' + kind + '</span><code>' + x(text) + '</code><button type="button" class="csx-copy" data-copy="' + x(text) + '" aria-label="Copy ' + kind + ' ' + x(text) + '">Copy</button></div>';
  }
  function drawRosetta(keepFocus) {
    const d = dialog();
    const rows = rosettaRows();
    const at = keepFocus ? d.querySelector('#csx-find')?.selectionStart : null;
    d.innerHTML = '<div class="csx-head"><div><h2 id="csx-title">Cross-Cloud Rosetta Stone</h2><p>The same job on AWS, Azure, Google Cloud and Oracle Cloud, with a CLI command and the Terraform resource. The <b>' + x(CLOUD_NAMES[CLOUD]) + '</b> column is this simulator.</p></div><button type="button" class="b csx-close" data-csx-close>Close</button></div>' +
      '<div class="csx-tools"><label>Search <input id="csx-find" type="search" placeholder="e.g. NAT, bucket, kubectl" value="' + x(find) + '" autocomplete="off"></label>' +
      '<label>Category <select id="csx-cat"><option value="all">All categories</option>' + CATEGORIES.map((c) => '<option' + (c === category ? ' selected' : '') + '>' + x(c) + '</option>').join('') + '</select></label>' +
      '<span class="csx-dim" id="csx-count">' + rows.length + ' of ' + ROSETTA.length + ' rows</span></div>' +
      '<div class="csx-body"><table class="csx-ros" id="csx-rosetta-table"><thead><tr><th>Job</th>' + CLOUDS.map((k) => '<th class="' + (k === CLOUD ? 'csx-cur' : '') + '" data-cloud="' + k + '">' + CLOUD_NAMES[k] + (k === CLOUD ? ' <small>(this simulator)</small>' : '') + '</th>').join('') + '</tr></thead><tbody>' +
      (rows.map((r) => '<tr data-category="' + x(r.category) + '"><td><b>' + x(r.job) + '</b><p class="csx-dim">' + x(r.category) + '</p>' + (r.note ? '<p class="csx-note">' + x(r.note) + '</p>' : '') + '</td>' +
        CLOUDS.map((k) => '<td class="' + (k === CLOUD ? 'csx-cur' : '') + '" data-cloud="' + k + '"><b>' + x(r[k].service) + '</b>' + snippet('CLI', r[k].cli) + snippet('Terraform', r[k].terraform) + '</td>').join('') + '</tr>').join('') ||
        '<tr><td colspan="5" class="csx-dim">Nothing matches. Try a shorter word.</td></tr>') +
      '</tbody></table></div>';
    d.querySelector('[data-csx-close]').onclick = () => d.close();
    const box = d.querySelector('#csx-find');
    box.oninput = () => { find = box.value; drawRosetta(true); };
    d.querySelector('#csx-cat').onchange = (e) => { category = e.target.value; drawRosetta(false); };
    for (const b of d.querySelectorAll('[data-copy]')) b.onclick = () => copyText(b.getAttribute('data-copy'), b);
    if (keepFocus) { const again = d.querySelector('#csx-find'); again.focus(); if (at != null) again.setSelectionRange(at, at); }
  }
  function openRosetta() { stopWatch(); mode = 'rosetta'; find = ''; category = 'all'; drawRosetta(false); show(); dialog().querySelector('#csx-find')?.focus(); }

  // ----- FinOps cost model ---------------------------------------------------
  // Illustrative on-demand list prices in USD, 730 hours per month. Not a quote.
  const P = {
    aws: {
      ec2: { 't3.nano': 0.0052, 't3.micro': 0.0104, 't3.small': 0.0208, 't3.medium': 0.0416, 't3.large': 0.0832, 't3.xlarge': 0.1664, 't3.2xlarge': 0.3328, 't2.micro': 0.0116, 't2.small': 0.023, 'm5.large': 0.096, 'm5.xlarge': 0.192, 'm5.2xlarge': 0.384, 'c5.large': 0.085, 'c5.xlarge': 0.17 },
      ebsGb: 0.08, ebsSize: 8, natHr: 0.045, albHr: 0.0225, tgwAttHr: 0.05, ipv4Hr: 0.005, s3Gb: 0.023, zone: 0.50, wafAcl: 5, wafRule: 1,
    },
    azure: {
      vm: { Standard_B1s: 0.0104, Standard_B2s: 0.0416, Standard_D2s_v5: 0.096, Standard_D4s_v5: 0.192, Standard_D8s_v5: 0.384 },
      disk: 2.40, natHr: 0.045, appgwHr: 0.246, pipHr: 0.005, vwanHr: 0.25, vwanConnHr: 0.05, blobGb: 0.0184, zone: 0.50,
    },
    gcp: {
      vm: { 'e2-micro': 0.00838, 'e2-small': 0.01675, 'e2-medium': 0.03351, 'e2-standard-2': 0.067, 'n2-standard-2': 0.0971, 'n2-standard-4': 0.1942 },
      disk: 1.00, natHr: 0.044, lbHr: 0.025, sqlHr: 0.0510, nccSpokeHr: 0.05, extIpHr: 0.005, gcsGb: 0.020, zone: 0.20, armorPolicy: 5, armorRule: 1,
    },
    oci: {
      ocpu: { 'VM.Standard.E4.Flex': 0.025, 'VM.Standard.E5.Flex': 0.03, 'VM.Standard.A1.Flex': 0.01, 'VM.Standard3.Flex': 0.04 },
      memGb: { 'VM.Standard.A1.Flex': 0.0015 }, memDefault: 0.0015,
      boot: 1.28, lbHr: 0.0113, adbHr: 0.1613, storageGb: 0.0255,
    },
  };
  const bytes = (objs, key) => L(objs).reduce((a, o) => a + (Number(o && (o.size ?? (o[key] || '').length)) || 0), 0);
  const gb = (b) => b / 1e9;

  function estimate(cloud, S) {
    const items = [], tips = [];
    const add = (service, name, detail, monthly, commit, kind) => items.push({ service, name, detail, monthly, commit: !!commit, kind: kind || '' });
    const tip = (level, title, text) => tips.push({ level, title, text });
    if (cloud === 'aws') {
      const p = P.aws, ec2 = L(S.ec2), nats = L(S.nats), subs = L(S.subnets);
      let stopped = 0;
      for (const i of ec2) {
        const hr = p.ec2[i.type] ?? 0.0416, run = i.state === 'running';
        if (run) add('EC2 instance', i.name, i.type + ' on-demand, ' + HRS + ' h', hr * HRS, true, 'compute');
        else { stopped++; add('EC2 instance (stopped)', i.name, i.type + ' stopped: no compute charge', 0, false, 'compute'); }
        add('EBS volume', i.name + ' root volume', p.ebsSize + ' GiB gp3 (assumed), billed even when stopped', p.ebsGb * p.ebsSize, false, 'storage');
        if (i.pub) add('Public IPv4 address', i.name, 'in-use public IPv4 ' + i.pub, p.ipv4Hr * HRS, false, 'ip');
      }
      for (const n of nats) {
        add('NAT gateway', n.name, 'hourly charge, ' + HRS + ' h (data processing extra)', p.natHr * HRS, false, 'nat');
        if (n.eip) add('Public IPv4 address', n.name + ' Elastic IP', 'Elastic IP ' + n.eip, p.ipv4Hr * HRS, false, 'ip');
      }
      for (const a of L(S.albs)) add('Application Load Balancer', a.name, a.scheme + ', hourly charge (LCU usage extra)', p.albHr * HRS, false, 'lb');
      for (const t of L(S.tgws)) { const n = (t.atts || []).length; if (n) add('Transit Gateway', t.name, n + ' VPC attachment' + (n === 1 ? '' : 's') + ' x ' + usd(p.tgwAttHr * HRS), n * p.tgwAttHr * HRS, false, 'hub'); }
      for (const b of L(S.buckets)) { const g = Math.max(gb(bytes(b.objects)), 0.001); add('S3 bucket', b.name, 'S3 Standard storage, about ' + g.toFixed(3) + ' GB (requests extra)', g * p.s3Gb, false, 'storage'); }
      for (const f of L(S.lambdas)) add('Lambda function', f.name, (f.mem || 128) + ' MB, usage-based (requests and GB-seconds not estimated)', 0, false, 'serverless');
      for (const z of L(S.zones)) add('Route 53 hosted zone', z.name, 'per hosted zone per month', p.zone, false, 'dns');
      for (const w of L(S.wafs)) { const r = (w.rules || []).length; add('AWS WAF web ACL', w.name, 'web ACL ' + usd(p.wafAcl) + ' + ' + r + ' rule' + (r === 1 ? '' : 's') + ' x ' + usd(p.wafRule), p.wafAcl + r * p.wafRule, false, 'waf'); }
      if (stopped) tip('warn', stopped + ' stopped instance' + (stopped === 1 ? '' : 's') + ' still paying for storage', 'A stopped EC2 instance has no compute charge, but its EBS volumes keep billing. Snapshot and terminate instances you no longer need.');
      if (nats.length > 1) tip('warn', nats.length + ' NAT gateways', 'Each NAT gateway costs about ' + usd(p.natHr * HRS) + '/mo before data processing. Share one per Availability Zone only where the resilience is needed, and send S3/DynamoDB traffic through free gateway VPC endpoints.');
      else if (nats.length === 1) tip('info', 'Check NAT gateway data processing', 'NAT gateways also charge per GB processed. Gateway VPC endpoints for S3 and DynamoDB are free and keep that traffic off the NAT gateway.');
      const natAz = nats.map((n) => subs.find((s) => s.id === n.subnet)).filter(Boolean);
      const crossAz = natAz.length && subs.some((s) => !s.pub && natAz.some((n) => n.vpc === s.vpc && n.az !== s.az) && ec2.some((i) => i.subnet === s.id));
      if (crossAz) tip('info', 'Cross-AZ traffic through the NAT gateway', 'Private instances in another Availability Zone (' + [...new Set(subs.filter((s) => !s.pub && natAz.some((n) => n.vpc === s.vpc && n.az !== s.az)).map((s) => s.az))].join(', ') + ') pay cross-AZ data transfer to reach the NAT gateway. A NAT gateway per AZ avoids that, at the cost of another hourly charge.');
      const big = ec2.filter((i) => /\.(xlarge|2xlarge|4xlarge|8xlarge)$/.test(i.type) || /^m5\.large$/.test(i.type));
      if (big.length) tip('info', 'Review larger instance types', big.map((i) => i.name + ' (' + i.type + ')').join(', ') + ': check CPU and memory use in CloudWatch before keeping a larger size, and consider Graviton (t4g/m7g) for lower prices.');
      if (ec2.some((i) => i.pub) && L(S.albs).length) tip('info', 'Public IPv4 addresses add up', 'Every public IPv4 address costs ' + usd(p.ipv4Hr * HRS) + '/mo. Instances behind a load balancer usually do not need their own public IP.');
    } else if (cloud === 'azure') {
      const p = P.azure, vms = L(S.vms);
      let stopped = 0;
      for (const m of vms) {
        const hr = p.vm[m.size] ?? 0.096, run = m.status === 'Running';
        if (run) add('Virtual machine', m.name, m.size + ' pay-as-you-go, ' + HRS + ' h', hr * HRS, true, 'compute');
        else { stopped++; add('Virtual machine (deallocated)', m.name, m.size + ' ' + m.status + ': no compute charge', 0, false, 'compute'); }
        add('Managed disk', m.name + ' OS disk', 'Standard SSD OS disk (assumed), billed even when deallocated', p.disk, false, 'storage');
      }
      for (const n of L(S.natgws)) add('NAT Gateway', n.name, 'hourly charge, ' + HRS + ' h (data processed extra)', p.natHr * HRS, false, 'nat');
      for (const g of L(S.appgws)) add('Application Gateway', g.name, 'Standard_v2 fixed hourly charge' + (g.status !== 'Running' ? ' (stopped gateways are not billed for gateway hours)' : ''), g.status === 'Running' ? p.appgwHr * HRS : 0, true, 'lb');
      const used = new Set([...L(S.natgws).map((n) => n.pipId), ...L(S.appgws).map((g) => g.pipId), ...vms.map((m) => m.pipId)].filter(Boolean));
      const loose = [];
      for (const ip of L(S.pips)) { const att = used.has(ip.id); if (!att) loose.push(ip); add(att ? 'Public IP address' : 'Public IP address (unattached)', ip.name, 'Standard SKU ' + ip.ip + (att ? '' : ', not attached to anything'), p.pipHr * HRS, false, 'ip'); }
      for (const h of L(S.hubs)) { const n = (h.connections || []).length; add('Virtual WAN hub', h.name, 'hub deployment' + (n ? ' + ' + n + ' VNet connection' + (n === 1 ? '' : 's') : ''), p.vwanHr * HRS + n * p.vwanConnHr * HRS, false, 'hub'); }
      for (const s of L(S.storage)) { const bl = (s.containers || []).flatMap((c) => c.blobs || []); const g = Math.max(gb(bytes(bl)), 0.001); add('Storage account', s.name, 'Hot LRS blob storage, about ' + g.toFixed(3) + ' GB (operations extra)', g * p.blobGb, false, 'storage'); }
      for (const f of L(S.functions)) add('Function app', f.name, 'Consumption plan assumed, usage-based (executions not estimated)', 0, false, 'serverless');
      for (const z of L(S.dnsZones)) add('DNS zone', z.name, 'public zone per month (queries extra)', p.zone, false, 'dns');
      for (const w of L(S.wafs)) add('WAF policy', w.name, 'no separate hourly charge on Application Gateway WAF_v2 (gateway tier covers it)', 0, false, 'waf');
      if (stopped) tip('warn', stopped + ' deallocated VM' + (stopped === 1 ? '' : 's') + ' still paying for disks', 'A deallocated VM has no compute charge, but its managed disks keep billing. Delete or snapshot disks you no longer need.');
      if (loose.length) tip('warn', loose.length + ' unattached public IP' + (loose.length === 1 ? '' : 's'), loose.map((i) => i.name).join(', ') + ' ' + (loose.length === 1 ? 'is' : 'are') + ' not attached to a VM, NAT gateway or Application Gateway, but Standard public IPs are billed anyway. Delete unused addresses.');
      const nats = L(S.natgws);
      if (nats.length > 1) tip('warn', nats.length + ' NAT gateways', 'Each NAT gateway is about ' + usd(p.natHr * HRS) + '/mo plus data processed. Consolidate outbound traffic where possible.');
      const se = L(S.subnets).filter((s) => s.natId && s.serviceEndpoint);
      if (se.length) tip('info', 'Service endpoints next to a NAT gateway', se.map((s) => s.name).join(', ') + ' use a NAT gateway and have a service endpoint. Storage and Key Vault traffic over a service endpoint or private endpoint avoids NAT data processing charges.');
      else if (nats.length) tip('info', 'Check NAT gateway data processing', 'NAT gateways also charge per GB processed. Service endpoints and private endpoints keep Azure PaaS traffic off the NAT gateway.');
      const big = vms.filter((m) => /D4|D8|D16|E4|E8/.test(m.size));
      if (big.length) tip('info', 'Review larger VM sizes', big.map((m) => m.name + ' (' + m.size + ')').join(', ') + ': check CPU and memory metrics before keeping a larger size.');
      if (L(S.hubs).length) tip('info', 'Virtual WAN hub hours', 'A Virtual WAN hub bills about ' + usd(p.vwanHr * HRS) + '/mo plus each VNet connection. For two or three VNets, plain VNet peering is cheaper.');
    } else if (cloud === 'gcp') {
      const p = P.gcp, vms = L(S.vms);
      let stopped = 0;
      for (const m of vms) {
        const hr = p.vm[m.machine] ?? 0.0335, run = m.state === 'RUNNING';
        if (run) add('Compute Engine VM', m.name, m.machine + ' on-demand, ' + HRS + ' h', hr * HRS, true, 'compute');
        else { stopped++; add('Compute Engine VM (stopped)', m.name, m.machine + ' ' + m.state + ': no compute charge', 0, false, 'compute'); }
        add('Persistent disk', m.name + ' boot disk', '10 GiB balanced persistent disk (assumed), billed even when stopped', p.disk, false, 'storage');
        if (m.ext || m.extIp) add('External IP address', m.name, 'in-use external IPv4' + (m.extIp ? ' ' + m.extIp : ''), p.extIpHr * HRS, false, 'ip');
      }
      for (const n of L(S.nats)) add('Cloud NAT', n.name, 'gateway hourly charge, ' + HRS + ' h (data processing extra)', p.natHr * HRS, false, 'nat');
      for (const l of L(S.lbs)) add('Cloud Load Balancing', l.name, l.scheme + ' forwarding rule hourly charge (data extra)', p.lbHr * HRS, false, 'lb');
      for (const s of L(S.sqls)) add('Cloud SQL', s.name, s.engine + ', small instance assumed' + (s.state && s.state !== 'RUNNABLE' ? ' (' + s.state + ')' : ''), s.state && s.state !== 'RUNNABLE' ? 0 : p.sqlHr * HRS, true, 'db');
      const spokes = L(S.spokes);
      for (const h of L(S.hubs)) { const n = spokes.filter((s) => s.hub === h.id).length; if (n) add('Network Connectivity Center', h.name, n + ' VPC spoke' + (n === 1 ? '' : 's') + ' x ' + usd(p.nccSpokeHr * HRS), n * p.nccSpokeHr * HRS, false, 'hub'); }
      for (const b of L(S.buckets)) { const g = Math.max(gb(bytes(b.objects)), 0.001); add('Cloud Storage bucket', b.name, 'Standard storage, about ' + g.toFixed(3) + ' GB (operations extra)', g * p.gcsGb, false, 'storage'); }
      for (const f of L(S.functions)) add('Cloud Run function', f.name, 'usage-based (invocations and GB-seconds not estimated)', 0, false, 'serverless');
      for (const z of L(S.zones)) add('Cloud DNS zone', z.name, 'managed zone per month (queries extra)', p.zone, false, 'dns');
      for (const w of L(S.wafs)) { const r = (w.rules || []).length; add('Cloud Armor policy', w.name, 'policy ' + usd(p.armorPolicy) + ' + ' + r + ' rule' + (r === 1 ? '' : 's') + ' x ' + usd(p.armorRule), p.armorPolicy + r * p.armorRule, false, 'waf'); }
      if (stopped) tip('warn', stopped + ' stopped VM' + (stopped === 1 ? '' : 's') + ' still paying for disks', 'A stopped VM has no compute charge, but its persistent disks and reserved static IPs keep billing.');
      const nats = L(S.nats);
      if (nats.length > 1) tip('warn', nats.length + ' Cloud NAT gateways', 'Each Cloud NAT gateway adds hourly charges. One gateway per region can serve several subnets.');
      const noPga = L(S.subnets).filter((s) => !s.pga && nats.some((n) => n.vpc === s.vpc && n.region === s.region));
      if (noPga.length) tip('info', 'Private Google Access is off', noPga.map((s) => s.name).join(', ') + ': turning on Private Google Access lets VMs without external IPs reach Google APIs such as Cloud Storage without Cloud NAT.');
      else if (nats.length) tip('info', 'Check Cloud NAT data processing', 'Cloud NAT also charges per GB processed. Private Google Access keeps Google API traffic off Cloud NAT.');
      const big = vms.filter((m) => /standard-(4|8|16)|highmem/.test(m.machine));
      if (big.length) tip('info', 'Review larger machine types', big.map((m) => m.name + ' (' + m.machine + ')').join(', ') + ': check utilization and consider custom machine types or rightsizing recommendations.');
      if (vms.length >= 2 && vms.every((m) => m.state === 'RUNNING')) tip('info', 'Sustained use discounts', 'Compute Engine applies sustained use discounts automatically to VMs that run most of the month; committed use discounts save more for steady workloads.');
    } else {
      const p = P.oci, insts = L(S.insts);
      let stopped = 0;
      for (const m of insts) {
        const o = p.ocpu[m.shape] ?? 0.025, mg = p.memGb[m.shape] ?? p.memDefault, run = m.state === 'RUNNING';
        const hr = (Number(m.ocpus) || 1) * o + (Number(m.mem) || 0) * mg;
        const shape = m.shape + ' (' + (m.ocpus || 1) + ' OCPU, ' + (m.mem || 0) + ' GB)';
        if (run) add('Compute instance', m.name, shape + ', ' + HRS + ' h', hr * HRS, !/A1/.test(m.shape), 'compute');
        else { stopped++; add('Compute instance (stopped)', m.name, shape + ' ' + m.state + ': no compute charge', 0, false, 'compute'); }
        add('Boot volume', m.name + ' boot volume', '50 GB balanced boot volume (assumed), billed even when stopped', p.boot, false, 'storage');
      }
      for (const n of L(S.nats)) add('NAT gateway', n.name, 'no hourly charge on OCI', 0, false, 'nat');
      for (const g of L(S.sgws)) add('Service gateway', g.name, 'no charge', 0, false, 'nat');
      for (const l of L(S.lbs)) add('Load balancer', l.name, 'flexible load balancer minimum bandwidth, hourly', p.lbHr * HRS, false, 'lb');
      for (const d of L(S.drgs)) add('Dynamic Routing Gateway', d.name, 'no charge for the DRG or its VCN attachments', 0, false, 'hub');
      for (const b of L(S.buckets)) { const g = Math.max(gb(bytes(b.objects)), 0.001); add('Object Storage bucket', b.name, 'Standard tier, about ' + g.toFixed(3) + ' GB (requests extra)', g * p.storageGb, false, 'storage'); }
      for (const f of L(S.fns)) add('Functions', f.name, 'usage-based (invocations and GB-seconds not estimated)', 0, false, 'serverless');
      for (const d of L(S.adbs)) add('Autonomous Database', d.name, '1 ECPU serverless assumed' + (d.state && d.state !== 'AVAILABLE' ? ' (' + d.state + ')' : '') + ', storage extra', d.state && d.state !== 'AVAILABLE' ? 0 : p.adbHr * HRS, true, 'db');
      for (const z of L(S.zones)) add('DNS zone', z.name, (z.vis || 'public') + ' zone (queries extra)', 0, false, 'dns');
      for (const w of L(S.wafs)) add('WAF policy', w.name, 'included with the load balancer WAF in this estimate', 0, false, 'waf');
      if (stopped) tip('warn', stopped + ' stopped instance' + (stopped === 1 ? '' : 's') + ' still paying for boot volumes', 'A stopped compute instance has no OCPU or memory charge, but its boot and block volumes keep billing.');
      const a1 = insts.filter((m) => /A1/.test(m.shape));
      if (a1.length) tip('info', 'Ampere A1 Flex', a1.map((m) => m.name).join(', ') + ' run on Ampere A1, which has lower OCPU prices and an Always Free allowance. Check the software supports Arm.');
      const big = insts.filter((m) => (Number(m.ocpus) || 1) >= 4 || (Number(m.mem) || 0) >= 64);
      if (big.length) tip('info', 'Review larger shapes', big.map((m) => m.name + ' (' + m.ocpus + ' OCPU, ' + m.mem + ' GB)').join(', ') + ': flexible shapes can be resized down without rebuilding.');
      const noSgw = L(S.nats).filter((n) => !L(S.sgws).some((g) => g.vcn === n.vcn));
      if (noSgw.length) tip('info', 'Add a service gateway', 'NAT gateway ' + noSgw.map((n) => n.name).join(', ') + ' has no service gateway in its VCN. A service gateway reaches Object Storage privately at no charge.');
    }
    const total = items.reduce((a, i) => a + i.monthly, 0);
    const eligible = items.filter((i) => i.commit).reduce((a, i) => a + i.monthly, 0);
    if (!items.length) tip('info', 'Nothing billable on the canvas', 'Add resources, or load the Full Working Architecture preset, to see an estimate.');
    if (eligible > 0) tip('info', 'Commitment discounts', 'Compute and databases that run all month are the usual candidates for 1-year or 3-year commitments. Check the workload is steady before committing.');
    return { items, tips, total, eligible, one: total - eligible * 0.30, three: total - eligible * 0.50 };
  }

  function stateSig() { try { const s = { ...S }; delete s.logs; return JSON.stringify(s); } catch (e) { return String(Date.now()); } }

  function drawCost() {
    const d = dialog();
    let est;
    try { est = estimate(CLOUD, S); } catch (e) { est = { items: [], tips: [{ level: 'warn', title: 'Could not read the canvas', text: String(e && e.message || e) }], total: 0, eligible: 0, one: 0, three: 0 }; }
    lastSig = stateSig();
    const scroll = d.querySelector('.csx-body')?.scrollTop || 0;
    d.innerHTML = '<div class="csx-head"><div><h2 id="csx-title">FinOps Monthly Cost Estimator <span class="csx-live" id="csx-live">Live</span></h2><p>Reads the resources on this ' + x(CLOUD_NAMES[CLOUD]) + ' canvas and updates as you add, stop or remove them. <b>Illustrative on-demand list prices</b> in USD, ' + HRS + ' hours per month. Not a quote or a bill.</p></div><button type="button" class="b csx-close" data-csx-close>Close</button></div>' +
      '<div class="csx-body">' +
      '<div class="csx-cards" id="csx-summary">' +
      '<div class="csx-card"><span>Estimated monthly</span><b id="csx-monthly">' + usd(est.total) + '</b><small>USD/mo on-demand</small></div>' +
      '<div class="csx-card"><span>Annual run rate</span><b id="csx-annual">' + usd(est.total * 12) + '</b><small>monthly x 12</small></div>' +
      '<div class="csx-card"><span>1-yr commitment preview</span><b id="csx-1yr">' + usd(est.one) + '</b><small>USD/mo, about 30% off compute and databases</small></div>' +
      '<div class="csx-card"><span>3-yr commitment preview</span><b id="csx-3yr">' + usd(est.three) + '</b><small>USD/mo, about 50% off compute and databases</small></div>' +
      '</div>' +
      '<h3>Itemized estimate <span class="csx-dim" id="csx-items">' + est.items.length + ' line' + (est.items.length === 1 ? '' : 's') + '</span></h3>' +
      '<table class="csx-cost" id="csx-cost-table"><thead><tr><th>Service</th><th>Resource</th><th>Basis (illustrative)</th><th class="num">USD/mo</th></tr></thead><tbody>' +
      (est.items.map((i) => '<tr data-kind="' + x(i.kind) + '"><td>' + x(i.service) + '</td><td>' + x(i.name) + '</td><td class="csx-dim">' + x(i.detail) + '</td><td class="num">' + usd(i.monthly) + '</td></tr>').join('') || '<tr><td colspan="4" class="csx-dim">No billable resources on the canvas.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="3"><b>Total estimated monthly cost</b></td><td class="num" id="csx-total"><b>' + usd(est.total) + '</b></td></tr></tfoot></table>' +
      '<h3>FinOps optimization tips <span class="csx-dim">' + est.tips.length + '</span></h3>' +
      '<ul class="csx-tips" id="csx-tips">' + est.tips.map((t) => '<li class="' + t.level + '"><b>' + x(t.title) + '</b><span>' + x(t.text) + '</span></li>').join('') + '</ul>' +
      '<p class="csx-dim csx-foot">Prices are rounded illustrative list prices for learning, based on public on-demand pricing. Data transfer, per-request charges, support plans, taxes and negotiated discounts are not included. Commitment previews apply an approximate discount to compute and database lines only.</p>' +
      '</div>';
    d.querySelector('[data-csx-close]').onclick = () => d.close();
    const body = d.querySelector('.csx-body'); if (body) body.scrollTop = scroll;
  }
  function stopWatch() { if (timer) { clearInterval(timer); timer = 0; } }
  function openCost() {
    mode = 'cost'; drawCost(); show();
    stopWatch();
    timer = setInterval(() => { if (mode !== 'cost' || !dlg || !dlg.open) return stopWatch(); if (stateSig() !== lastSig) drawCost(); }, 400);
  }

  // ----- styles ------------------------------------------------------------
  const CSS = `
.csx-tb{padding-left:9px!important;padding-right:9px!important}
#csx-dlg{width:min(1240px,96vw);max-width:96vw;height:min(860px,92vh);max-height:92vh;padding:0;border-radius:10px;overflow:hidden;color:inherit}
#csx-dlg[open]{display:flex;flex-direction:column}
#csx-dlg::backdrop{background:#000a}
#csx-dlg .csx-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start;padding:14px 18px;border-bottom:1px solid #8884}
#csx-dlg h2{margin:0;font-size:18px}#csx-dlg h3{margin:16px 0 6px;font-size:14px}
#csx-dlg .csx-head p{margin:4px 0 0;font-size:13px;opacity:.8;max-width:100ch}
#csx-dlg .csx-tools{display:flex;gap:10px 16px;align-items:center;flex-wrap:wrap;padding:10px 18px;border-bottom:1px solid #8884}
#csx-dlg .csx-tools label{display:flex;gap:8px;align-items:center;font-size:13px}
#csx-dlg .csx-tools input{width:min(340px,60vw)}#csx-dlg .csx-tools select{width:auto}
#csx-dlg .csx-body{overflow:auto;padding:0 18px 16px;flex:1;min-height:0}
#csx-dlg .csx-dim{opacity:.72;font-size:12.5px}
#csx-dlg table{border-collapse:collapse;width:100%;font-size:13px}
#csx-dlg th,#csx-dlg td{border-bottom:1px solid #8883;padding:7px 8px;text-align:left;vertical-align:top}
#csx-dlg thead th{position:sticky;top:0;background:inherit;z-index:1}
#csx-dlg .csx-ros{min-width:980px}
#csx-dlg .csx-ros td:first-child{width:17%}
#csx-dlg .csx-ros p{margin:2px 0 0}
#csx-dlg .csx-note{font-size:12px;opacity:.8}
#csx-dlg .csx-cur{background:#3b82f626;box-shadow:inset 2px 0 0 #3b82f6,inset -2px 0 0 #3b82f6}
#csx-dlg .csx-snip{display:grid;grid-template-columns:62px 1fr auto;gap:6px;align-items:start;margin-top:5px}
#csx-dlg .csx-snip span{font-size:11px;opacity:.7;padding-top:2px}
#csx-dlg .csx-snip code{font-size:11.5px;white-space:pre-wrap;overflow-wrap:anywhere;background:#8882;border-radius:4px;padding:1px 4px}
#csx-dlg .csx-copy{font:inherit;font-size:11px;padding:1px 6px;border-radius:4px;border:1px solid #8886;background:transparent;color:inherit;cursor:pointer}
#csx-dlg .csx-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:10px;margin:14px 0 4px}
#csx-dlg .csx-card{border:1px solid #8884;border-radius:8px;padding:10px 12px;display:flex;flex-direction:column;gap:2px}
#csx-dlg .csx-card span{font-size:12.5px;opacity:.8}#csx-dlg .csx-card b{font-size:22px}#csx-dlg .csx-card small{font-size:11.5px;opacity:.7}
#csx-dlg td.num,#csx-dlg th.num{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
#csx-dlg tfoot td{border-top:2px solid #8886}
#csx-dlg .csx-tips{list-style:none;margin:0;padding:0;display:grid;gap:8px}
#csx-dlg .csx-tips li{border:1px solid #8884;border-left:4px solid #3b82f6;border-radius:6px;padding:8px 10px;display:flex;flex-direction:column;gap:2px}
#csx-dlg .csx-tips li.warn{border-left-color:#f59e0b}
#csx-dlg .csx-tips li span{font-size:12.5px;opacity:.85}
#csx-dlg .csx-live{font-size:11px;font-weight:600;vertical-align:middle;border:1px solid #22c55e;color:#22c55e;border-radius:10px;padding:0 7px;margin-left:6px}
#csx-dlg .csx-foot{margin-top:12px}
@media(max-width:760px){#top{overflow-x:auto}.csx-tb{flex:none}}
@media(max-width:1100px) and (min-width:861px){#top{overflow-x:auto}.csx-tb{flex:none}}
@media(max-width:1100px){.csx-tb{padding-left:6px!important;padding-right:6px!important;font-size:12px!important}}
`;
  function boot() {
    const st = document.createElement('style'); st.id = 'csx-style'; st.textContent = CSS; document.head.appendChild(st);
    addButtons();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
  window.CSX = { estimate: (cloud) => estimate(cloud || CLOUD, S), rows: () => ROSETTA.length, cloud: CLOUD };
})();
