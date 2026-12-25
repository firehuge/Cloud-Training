// Cross-Cloud Rosetta Stone: the same job on AWS, Azure, Google Cloud and Oracle Cloud,
// with the service name, a CLI command and the Terraform resource for each cloud.
export const CLOUD_NAMES = { aws: 'AWS', azure: 'Azure', gcp: 'Google Cloud', oci: 'Oracle Cloud' };
const c = (service, cli, terraform) => ({ service, cli, terraform });
const row = (category, job, aws, azure, gcp, oci, note = '') => ({ category, job, aws, azure, gcp, oci, note });

export const CATEGORIES = [
  'Networking',
  'Compute and serverless',
  'Load balancing, DNS and TLS',
  'Storage, databases and secrets',
  'IAM, identities and policies',
  'Logging, monitoring and FinOps',
];

export const ROSETTA = [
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

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

/** Searchable, filterable Rosetta Stone dialog. */
export function rosettaWindow(dlg) {
  let find = '', category = 'all';
  const clouds = Object.keys(CLOUD_NAMES);
  function matches() {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return ROSETTA.filter((r) => (category === 'all' || r.category === category) && words.every((w) => JSON.stringify(r).toLowerCase().includes(w)));
  }
  function snippet(label, text) {
    if (!text) return '';
    return `<div class="rosettaCode"><span class="dim">${label}</span><code>${esc(text)}</code><button type="button" class="ghost copy" data-copy="${esc(text)}" aria-label="Copy ${label}">Copy</button></div>`;
  }
  function draw() {
    const rows = matches();
    dlg.innerHTML = `<div class="adminHead"><h2 id="rosettaTitle">Cross-Cloud Rosetta Stone</h2><button type="button" class="ghost" data-close>Close</button></div>
      <p class="dim">The same job on AWS, Azure, Google Cloud and Oracle Cloud: the service, a CLI command and the Terraform resource.</p>
      <div class="filters"><input id="rosettaFind" type="search" placeholder="Search a service, command or Terraform resource" aria-label="Search the Rosetta Stone" value="${esc(find)}">
      <label>Category <select id="rosettaCategory" aria-label="Category"><option value="all">All categories</option>${CATEGORIES.map((g) => `<option value="${esc(g)}" ${g === category ? 'selected' : ''}>${esc(g)}</option>`).join('')}</select></label>
      <span class="dim" id="rosettaCount">${rows.length} of ${ROSETTA.length}</span></div>
      <div class="sheetWrap rosettaWrap"><table class="sheet rosetta"><thead><tr><th>Job</th>${clouds.map((k) => `<th>${CLOUD_NAMES[k]}</th>`).join('')}</tr></thead><tbody>
      ${rows.map((r) => `<tr data-category="${esc(r.category)}"><td><b>${esc(r.job)}</b><p class="dim">${esc(r.category)}</p>${r.note ? `<p>${esc(r.note)}</p>` : ''}</td>${clouds.map((k) => `<td><b>${esc(r[k].service)}</b>${snippet('CLI', r[k].cli)}${snippet('Terraform', r[k].terraform)}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="5" class="dim">Nothing matches. Try a shorter word.</td></tr>'}
      </tbody></table></div>`;
    dlg.querySelector('[data-close]').onclick = () => dlg.close();
    const box = dlg.querySelector('#rosettaFind');
    box.oninput = () => { find = box.value; const at = box.selectionStart; draw(); const again = dlg.querySelector('#rosettaFind'); again.focus(); again.setSelectionRange(at, at); };
    dlg.querySelector('#rosettaCategory').onchange = (e) => { category = e.target.value; draw(); };
    for (const b of dlg.querySelectorAll('[data-copy]')) b.onclick = async () => {
      const text = b.getAttribute('data-copy');
      try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; }
      catch {
        const t = document.createElement('textarea'); t.value = text; document.body.appendChild(t); t.select();
        try { document.execCommand('copy'); b.textContent = 'Copied'; } catch { b.textContent = 'Copy failed'; }
        t.remove();
      }
      setTimeout(() => { if (b.isConnected) b.textContent = 'Copy'; }, 1200);
    };
  }
  return {
    open: () => { find = ''; category = 'all'; draw(); if (!dlg.open) dlg.showModal(); dlg.querySelector('#rosettaFind')?.focus(); },
  };
}
