import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './config.js';
import { LABS } from './labs.js';
import { AZURE_LABS } from './labs-azure.js';
import { GCP_LABS } from './labs-gcp.js';
import { OCI_LABS } from './labs-oci.js';

// Progressive hints and reference solutions for the 48 labs.
// Solutions live in labs/_solutions/<lab>.tf (and solutions/lab10.worker.py), kept apart from the lab folders, so "Restore files" never copies them into a project.

export const ALL_LABS = { aws: LABS, azure: AZURE_LABS, gcp: GCP_LABS, oci: OCI_LABS };
export const labCloud = (id) => (id.startsWith('azure-') ? 'azure' : id.startsWith('gcp-') ? 'gcp' : id.startsWith('oci-') ? 'oci' : 'aws');
export const findLab = (id) => (ALL_LABS[labCloud(id)] || []).find((l) => l.id === id) || null;

const SOLUTIONS = path.join(ROOT, 'labs', '_solutions');
export function solutionFiles(id) {
  if (!findLab(id)) return null;
  const files = { 'main.tf': fs.readFileSync(path.join(SOLUTIONS, `${id}.tf`), 'utf8') };
  const worker = path.join(SOLUTIONS, `${id}.worker.py`);
  if (fs.existsSync(worker)) files['worker.py'] = fs.readFileSync(worker, 'utf8');
  return files;
}
export const SOLUTION_DIR = SOLUTIONS;

/** Three hints per lab: 1 a pointer to the idea, 2 the resource type and attribute, 3 the exact change or command. */
export const HINTS = {
  "lab1": [
    "The security group lab1-web-sg lets in HTTPS (443) only. Plain HTTP, which browsers also use, is port 80, and it should be allowed from anywhere.",
    "Look at the aws_security_group \"web\" resource: each open port is one ingress block with from_port, to_port, protocol and cidr_blocks.",
    "Copy the ingress block, paste it below the first one, and set from_port = 80 and to_port = 80. Keep protocol = \"tcp\" and cidr_blocks = [\"0.0.0.0/0\"]. The plan should say 1 to change."
  ],
  "lab2": [
    "Nothing in main.tf needs changing here. The work is done with the AWS CLI: upload hello.txt, overwrite it, and list the versions that versioning keeps.",
    "Use aws s3 cp to upload, and aws s3api list-object-versions to see every version of hello.txt in the bucket cpt-lab2-<account>.",
    "Run: aws s3 cp hello.txt s3://cpt-lab2-{{account}}/ and then aws s3api list-object-versions --bucket cpt-lab2-{{account}}. The bucket is private, so a stranger gets AccessDenied."
  ],
  "lab3": [
    "The web server runs, but its security group lab3-web-sg has no rule for the website port, so the packet is dropped and the browser times out.",
    "The missing rule is an inbound rule on the security group: TCP port 80 from 0.0.0.0/0. The group ID is in terraform output security_group_id.",
    "Run: aws ec2 authorize-security-group-ingress --group-id <security_group_id> --protocol tcp --port 80 --cidr 0.0.0.0/0. SSH stays limited to 203.0.113.0/24."
  ],
  "lab4": [
    "The app must also save reports, so the role needs to write objects as well as read them, without getting every S3 action.",
    "In aws_iam_policy \"read_reports\", the statement with Sid \"ReadTheObjects\" has a single Action, \"s3:GetObject\". An Action can also be a list.",
    "Change it to: Action = [\"s3:GetObject\", \"s3:PutObject\"]. Leave the Resource on the bucket objects (/*) and do not use s3:*. Then apply."
  ],
  "lab5": [
    "Nothing in main.tf needs changing. Slow requests are log lines whose JSON field \"ms\" is above 1000, and a CloudWatch filter pattern finds them.",
    "JSON filter patterns go in braces and compare a field written as $.field, for example { $.status >= 500 } from the earlier step.",
    "Use the pattern { $.ms > 1000 }, in the CloudWatch tab or with: aws logs filter-log-events --log-group-name /lab5/shop-api --filter-pattern '{ $.ms > 1000 }'"
  ],
  "lab6": [
    "Nothing in main.tf needs changing. A tag was changed by hand, which is drift: the real bucket no longer matches the code, and Terraform offers to undo the change.",
    "terraform plan compares the state and the real resources with the configuration; the bucket tags are the difference it reports.",
    "Run terraform plan to see the drift, then terraform apply -auto-approve to put the tags back. Finish with terraform destroy -auto-approve."
  ],
  "lab7": [
    "The load balancer sends requests to the web servers, but they never answer. Compare the port the security group allows from the load balancer with the port nginx listens on, which is 80.",
    "In aws_security_group \"web\" (lab7-web-sg), the ingress rule whose source is the load balancer security group allows port 8080 instead of 80.",
    "In that ingress block set from_port = 80 and to_port = 80, and keep security_groups = [aws_security_group.alb.id]. Do not open the servers to 0.0.0.0/0."
  ],
  "lab8": [
    "Two things stop lab8-app from reading the report: the private VPC has no route to S3, and then IAM refuses the read because of an explicit Deny and an Allow that is far too broad.",
    "First add an aws_vpc_endpoint of type Gateway for com.amazonaws.us-east-1.s3 on the private route table. Then edit the policy in aws_iam_role_policy \"app\".",
    "Add: resource \"aws_vpc_endpoint\" \"s3\" { vpc_id = aws_vpc.main.id, service_name = \"com.amazonaws.us-east-1.s3\", vpc_endpoint_type = \"Gateway\", route_table_ids = [aws_route_table.private.id] }. Then keep one statement: Effect \"Allow\", Action \"s3:GetObject\", Resource \"${aws_s3_bucket.reports.arn}/reports/*\", and delete the Deny statement."
  ],
  "lab9": [
    "The database is open to the whole internet and sits on public subnets, while the app server has no outbound rule to reach it. Chain the security groups, then make the database private.",
    "Change aws_vpc_security_group_ingress_rule \"db_postgres\" so it references the app security group, add an egress rule from the app group to the db group on 5432, point the db route table association at the private route table, and set publicly_accessible = false.",
    "In db_postgres replace cidr_ipv4 = \"0.0.0.0/0\" with referenced_security_group_id = aws_security_group.app.id. Add aws_vpc_security_group_egress_rule \"app_to_db\" on the app group with referenced_security_group_id = aws_security_group.db.id and tcp 5432. In aws_route_table_association \"db\" use aws_route_table.private.id, and set publicly_accessible = false."
  ],
  "lab10": [
    "The broken order has no quantity, and the worker reads order quantity directly, so it crashes and the message ends up in the dead-letter queue. The fix is in worker.py, not main.tf.",
    "In worker.py, read the quantity with a default, so a missing quantity becomes 1.",
    "Replace order['qty'] with order.get('qty', 1), save worker.py and apply. Then move the messages back from the dead-letter queue with aws sqs start-message-move-task."
  ],
  "lab11": [
    "The data VPC range 10.110.128.0/17 lies inside the shop range 10.110.0.0/16, so the networks overlap. After renumbering, the reply route in the data VPC points at the wrong range.",
    "Change the default of variable \"data_cidr\", then fix destination_cidr_block in aws_route \"data_to_shop\".",
    "Set default = \"10.111.0.0/16\" in variable \"data_cidr\", and in aws_route.data_to_shop set destination_cidr_block = aws_vpc.shop.cidr_block (the shop is 10.110.0.0/16, not 10.10.0.0/16)."
  ],
  "lab12": [
    "There are several faults: DNS points at a stopped server, the public route covers only half of the internet, the load balancer security group lacks 443, the HTTPS listener is on 8443, the certificate does not cover www, and the WAF blocks every path.",
    "Look at aws_route53_record \"www\" (make it an alias to the load balancer), the route cidr_block in aws_route_table \"public\", ingress on aws_security_group \"alb\", port on aws_lb_listener \"https\", subject_alternative_names on aws_acm_certificate \"shop\", and search_string in aws_wafv2_web_acl \"shop\".",
    "Make www an alias block: name = aws_lb.web.dns_name, zone_id = aws_lb.web.zone_id, evaluate_target_health = true, and remove ttl and records. Change 0.0.0.0/1 to 0.0.0.0/0. Add an alb ingress for 443 from 0.0.0.0/0. Set the https listener port to 443. Add subject_alternative_names = [\"www.${local.domain}\"]. Change the WAF search_string from \"/\" to \"/admin\"."
  ],
  "azure-lab1": [
    "The network has web and app subnets. Add a third subnet for data, in the same virtual network and resource group.",
    "Add a new azurerm_subnet resource with name \"data\" and address_prefixes = [\"10.20.3.0/24\"].",
    "Copy the resource \"azurerm_subnet\" \"app\" block, change the label and the name to data, and set address_prefixes = [\"10.20.3.0/24\"]. The plan should say 1 to add."
  ],
  "azure-lab2": [
    "LRS keeps three copies in one datacenter. To survive the loss of a whole region, the copies must also go to the paired region.",
    "In azurerm_storage_account \"main\", change the account_replication_type attribute.",
    "Change account_replication_type = \"LRS\" to account_replication_type = \"GRS\". The plan should say 1 to change and nothing to destroy."
  ],
  "azure-lab3": [
    "You opened port 80 with the CLI, but the code does not know about that rule, so the plan wants to remove it. Put the same rule in the code.",
    "Add a security_rule block to azurerm_network_security_group \"web\" for TCP port 80 from Internet.",
    "Add a security_rule with name = \"allow-http\", priority = 200, direction = \"Inbound\", access = \"Allow\", protocol = \"Tcp\", destination_port_range = \"80\", source_address_prefix = \"Internet\", then apply until plan says No changes."
  ],
  "azure-lab4": [
    "The vault holds db-password. Add a second, separate secret for the API key.",
    "Add another azurerm_key_vault_secret resource with name = \"api-key\" and the same key_vault_id.",
    "Copy the resource \"azurerm_key_vault_secret\" \"db\" block, change the label to \"api\" and the name to \"api-key\", and pick any value. Keep depends_on and the lifecycle ignore_changes."
  ],
  "azure-lab5": [
    "The app identity only reads reports, but it has Contributor on the whole resource group. Give it read-only access to the storage account only.",
    "In azurerm_role_assignment \"app\", change the scope and role_definition_name attributes.",
    "Set scope = azurerm_storage_account.reports.id and role_definition_name = \"Storage Blob Data Reader\". The plan replaces the assignment, because a role cannot be edited in place."
  ],
  "azure-lab6": [
    "Three mistakes: a Deny rule with a lower priority number beats the Allow for HTTP, vm-web2 is not in the backend pool, and SSH is open to the internet.",
    "Remove the security_rule block-old-campaign (priority 100), add a backend pool association for azurerm_network_interface.web2, and change source_address_prefix of the allow-ssh rule.",
    "Delete the whole security_rule block named block-old-campaign. Copy azurerm_network_interface_backend_address_pool_association \"web1\" and change web1 to web2 in the label and in network_interface_id. In allow-ssh set source_address_prefix = \"VirtualNetwork\"."
  ],
  "azure-lab7": [
    "The database port 5432 is open to any source. Only the web subnet should reach it, and an explicit Deny records that every other tier is refused.",
    "In nsg-db, change source_address_prefix of the rule for port 5432, then add a security_rule with access = \"Deny\" and a higher priority number.",
    "Rename allow-db-from-anywhere to allow-db-from-web and set its source_address_prefix = \"10.70.1.0/24\". Add a security_rule deny-db-others: priority 300, direction Inbound, access Deny, protocol Tcp, destination_port_range \"5432\", source_address_prefix \"*\"."
  ],
  "azure-lab8": [
    "The hub and the spoke both use 10.80.0.0/16, so their ranges overlap, and peering exists only from the hub to the spoke.",
    "Change address_space of azurerm_virtual_network \"spoke\" and address_prefixes of azurerm_subnet \"spoke\", then add a second azurerm_virtual_network_peering from the spoke.",
    "Set the spoke address_space = [\"10.81.0.0/16\"] and its subnet address_prefixes = [\"10.81.1.0/24\"]. Copy hub_to_spoke as spoke_to_hub with name \"spoke-to-hub\", virtual_network_name = azurerm_virtual_network.spoke.name and remote_virtual_network_id = azurerm_virtual_network.hub.id."
  ],
  "azure-lab9": [
    "The reports container is public, the app identity is Contributor on the whole resource group, and it has no separate grant to read the vault secret. Fix each with the smallest change.",
    "Change allow_nested_items_to_be_public on the storage account and container_access_type on the container, change scope and role_definition_name of azurerm_role_assignment \"app\", and add a second role assignment on the vault.",
    "Set allow_nested_items_to_be_public = false and container_access_type = \"private\". Set the app assignment to scope = azurerm_storage_account.reports.id and role_definition_name = \"Storage Blob Data Reader\". Add azurerm_role_assignment \"app_secret\" with scope = azurerm_key_vault.main.id, role_definition_name = \"Key Vault Secrets User\" and the same principal_id."
  ],
  "azure-lab10": [
    "A Deny at priority 150 is read before the Allow at priority 200, so HTTP is blocked even though an Allow exists. Separately, an outbound Deny stops the server from reaching the internet.",
    "Remove the security_rule blocks named deny-web-legacy and deny-outbound-internet from azurerm_network_security_group \"web\".",
    "Delete the whole security_rule block named deny-web-legacy and the whole security_rule block named deny-outbound-internet, then apply. Afterwards plan should say No changes."
  ],
  "azure-lab11": [
    "Four lifecycle tasks: tag the resource group, add an app subnet, resize the VM, and remove the legacy subnet.",
    "Add tags to azurerm_resource_group \"main\", add an azurerm_subnet \"app\", change size on azurerm_linux_virtual_machine \"web\", and delete azurerm_subnet \"legacy\".",
    "Add tags = { environment = \"prod\", owner = \"platform\" } to the resource group. Copy azurerm_subnet.web as app with address_prefixes = [\"10.110.2.0/24\"]. Set size = \"Standard_B2s\", then run terraform apply -replace=azurerm_linux_virtual_machine.web -auto-approve, because the simulator cannot resize a VM in place. Delete the resource \"azurerm_subnet\" \"legacy\" block."
  ],
  "azure-lab12": [
    "Four faults: a maintenance Deny blocks HTTP, the health probe checks port 8080, vm-web2 is missing from the backend pool, and SSH is open to the internet.",
    "Remove the security_rule deny-http-maintenance, set port in azurerm_lb_probe \"http\", add the backend pool association for web2, and change source_address_prefix of allow-ssh.",
    "Delete the security_rule block deny-http-maintenance. Set port = 80 in the probe. Copy the association \"web1\" as \"web2\" with azurerm_network_interface.web2.id. In allow-ssh set source_address_prefix = \"VirtualNetwork\"."
  ],
  "gcp-lab1": [
    "The VPC has a web subnet and a subnet in Europe. Add a third subnet called data in us-central1.",
    "Add a google_compute_subnetwork resource with name \"data\", region \"us-central1\" and ip_cidr_range = \"10.20.3.0/24\".",
    "Copy resource \"google_compute_subnetwork\" \"web\", change the label and the name to data, keep region = \"us-central1\", and set ip_cidr_range = \"10.20.3.0/24\"."
  ],
  "gcp-lab2": [
    "Versioning keeps old copies forever, and old versions cost as much as new ones. A lifecycle rule can delete a version once enough newer versions exist.",
    "Add a lifecycle_rule block to google_storage_bucket \"docs\", with a condition num_newer_versions and an action of type Delete.",
    "Inside the bucket add a lifecycle_rule block: condition { num_newer_versions = 3 } and action { type = \"Delete\" }, with each block on its own lines."
  ],
  "gcp-lab3": [
    "The VM is tagged web, and only SSH through Identity-Aware Proxy is allowed. Visitors need HTTP, which is port 80.",
    "Add a google_compute_firewall resource that allows tcp port 80 from 0.0.0.0/0 to target_tags = [\"web\"].",
    "Add: resource \"google_compute_firewall\" \"http\" { name = \"allow-http\", network = google_compute_network.main.name, source_ranges = [\"0.0.0.0/0\"], target_tags = [\"web\"], allow { protocol = \"tcp\", ports = [\"80\"] } }."
  ],
  "gcp-lab4": [
    "Two tasks: retire version 1 of db-password without destroying it, and add a second secret called api-key with one version.",
    "Set enabled = false on google_secret_manager_secret_version \"db\", and add a google_secret_manager_secret plus a google_secret_manager_secret_version for api-key.",
    "Add enabled = false below secret_data in the db version. Copy the secret and version blocks with the label \"api\", set secret_id = \"api-key\", and point the new version at google_secret_manager_secret.api.id."
  ],
  "gcp-lab5": [
    "report-app only reads reports, but it has the Editor role on the whole project. Move the grant onto the bucket and make it read-only.",
    "Replace google_project_iam_member \"app\" with google_storage_bucket_iam_member, which uses bucket instead of project, and set role = \"roles/storage.objectViewer\".",
    "Change the resource type to google_storage_bucket_iam_member, replace the project line with bucket = google_storage_bucket.reports.name, and set role = \"roles/storage.objectViewer\". Keep the member line."
  ],
  "gcp-lab6": [
    "The load balancer health checks come from Google ranges, not from 10.0.0.0/8, so no server is healthy. Also vm-web2 is not an endpoint, and SSH is open to the world.",
    "Change source_ranges of google_compute_firewall \"web\" (allow-lb), add google_compute_network_endpoint \"web2\", and change source_ranges of google_compute_firewall \"ssh\".",
    "Set allow-lb source_ranges = [\"35.191.0.0/16\", \"130.211.0.0/22\"]. Copy the network endpoint web1 as web2, using google_compute_instance.web2 in the instance and ip_address lines. Set allow-ssh source_ranges = [\"35.235.240.0/20\"]."
  ],
  "gcp-lab7": [
    "The database firewall rule allows port 5432 from the whole internet. Limit it to VMs tagged web, then explicitly deny everyone else with a lower-priority rule.",
    "In google_compute_firewall \"db\" replace source_ranges with source_tags, then add a google_compute_firewall with a deny block and priority 1100.",
    "Replace source_ranges = [\"0.0.0.0/0\"] with source_tags = [\"web\"]. Add google_compute_firewall \"deny\" named deny-db-others with priority = 1100, target_tags = [\"db\"], source_ranges = [\"0.0.0.0/0\"] and deny { protocol = \"tcp\", ports = [\"5432\"] }."
  ],
  "gcp-lab8": [
    "The VPC has subnets in Iowa and Belgium. Add a data subnet in us-central1 whose range does not overlap them.",
    "Add a google_compute_subnetwork with name \"lab8-data\", region \"us-central1\" and ip_cidr_range = \"10.80.3.0/24\".",
    "Copy resource \"google_compute_subnetwork\" \"iowa\", change the label to data, the name to lab8-data and ip_cidr_range to \"10.80.3.0/24\"."
  ],
  "gcp-lab9": [
    "The reports bucket can be read by allUsers, the app has Editor on the whole project, and it has no grant to read its secret.",
    "Remove google_storage_bucket_iam_member \"public\" and set public_access_prevention = \"enforced\"; replace google_project_iam_member with a bucket IAM member; add a google_secret_manager_secret_iam_member for the secret.",
    "Delete the public member block and change \"inherited\" to \"enforced\". Change the project IAM member to google_storage_bucket_iam_member with bucket = google_storage_bucket.reports.name and role = \"roles/storage.objectViewer\". Add google_secret_manager_secret_iam_member \"app\" with secret_id = google_secret_manager_secret.db.id, role = \"roles/secretmanager.secretAccessor\" and member = the app service account."
  ],
  "gcp-lab10": [
    "deny-http-old has priority 900, and lower numbers are read first, so it wins over allow-http at 1000 and HTTP is denied. SSH is also open to the internet.",
    "Remove the google_compute_firewall \"deny\" resource, and change source_ranges of google_compute_firewall \"ssh\".",
    "Delete the whole resource \"google_compute_firewall\" \"deny\" block, and set source_ranges = [\"35.235.240.0/20\"] in google_compute_firewall.ssh."
  ],
  "gcp-lab11": [
    "Four lifecycle tasks: add a data subnet, resize the VM, turn on bucket versioning, and remove the legacy subnet.",
    "Add google_compute_subnetwork \"data\", change machine_type on the VM, add a versioning block to google_storage_bucket \"data\", and delete google_compute_subnetwork \"legacy\".",
    "Copy the app subnetwork as data, named lab11-data, with 10.110.2.0/24. Set machine_type = \"e2-medium\". Add versioning { enabled = true } inside the bucket. Delete the resource \"google_compute_subnetwork\" \"legacy\" block."
  ],
  "gcp-lab12": [
    "Four faults: allow-lb targets the tag webserver instead of web, the health check uses port 8080, vm-web2 is not an endpoint, and SSH is open to the world.",
    "Change target_tags on google_compute_firewall \"web\", the port in the http_health_check block, add google_compute_network_endpoint \"web2\", and change source_ranges of the SSH rule.",
    "Set target_tags = [\"web\"]. Set the health check port = 80. Copy the network endpoint web1 as web2, using web2 in the instance and ip_address lines. Set allow-ssh source_ranges = [\"35.235.240.0/20\"]."
  ],
  "oci-lab1": [
    "The VCN has web and app subnets. Add a third subnet called data.",
    "Add an oci_core_subnet resource with display_name = \"data\" and cidr_block = \"10.20.3.0/24\".",
    "Copy resource \"oci_core_subnet\" \"app\", change the label, display_name and dns_label to data, and set cidr_block = \"10.20.3.0/24\"."
  ],
  "oci-lab2": [
    "Nothing in main.tf needs changing. The work is done with the OCI CLI: upload hello.txt and check that the private bucket refuses strangers.",
    "Use oci os object put to upload, and oci os object list to see the files in the bucket.",
    "Run: oci os object put --bucket-name <bucket> --file hello.txt. A stranger who opens the file is refused, because the bucket has no public access."
  ],
  "oci-lab3": [
    "The default security list of the VCN lets in SSH and ping only, so HTTP on port 80 is dropped and the browser times out.",
    "Manage the default security list with oci_core_default_security_list, and add an ingress_security_rules block for TCP port 80 while keeping the SSH and ICMP rules.",
    "Add resource \"oci_core_default_security_list\" \"main\" { manage_default_resource_id = oci_core_vcn.main.default_security_list_id } with ingress rules for TCP 22, ICMP (protocol \"1\") and TCP 80 (protocol \"6\", tcp_options min = 80, max = 80) from source \"0.0.0.0/0\"."
  ],
  "oci-lab4": [
    "The vault holds db-password. Add a second secret called api-key in the same vault.",
    "Add another oci_vault_secret resource with secret_name = \"api-key\" and the same vault_id and key_id.",
    "Copy the resource \"oci_vault_secret\" \"db\" block, change the label to \"api\" and secret_name to \"api-key\", change the content, and apply."
  ],
  "oci-lab5": [
    "The developers group may manage everything in the whole tenancy. Limit the policy to the dev compartment.",
    "In oci_identity_policy \"devs\", change the statements attribute.",
    "Change \"Allow group developers to manage all-resources in tenancy\" to \"Allow group developers to manage all-resources in compartment dev\"."
  ],
  "oci-lab6": [
    "Three mistakes: port 80 is not allowed to the servers, vm-web2 is missing from the backend set, and SSH is open to the whole internet.",
    "Manage the default security list with oci_core_default_security_list and allow TCP 80, add oci_load_balancer_backend \"web2\", and restrict the source of the SSH rule.",
    "Add the default security list with ingress rules for TCP 22 from 10.60.0.0/16, ICMP, and TCP 80 from 0.0.0.0/0. Copy oci_load_balancer_backend \"web1\" as \"web2\" with ip_address = oci_core_instance.web2.private_ip."
  ],
  "oci-lab7": [
    "The security list sl-db lets port 5432 in from anywhere. Limit it to the web subnet, and add a matching rule to the network security group nsg-db.",
    "Change source in the ingress rule of oci_core_security_list \"db\", and add an oci_core_network_security_group_security_rule with direction INGRESS for TCP 5432.",
    "Set source = \"10.70.1.0/24\" in the security list. Add resource \"oci_core_network_security_group_security_rule\" \"db\" with network_security_group_id = oci_core_network_security_group.db.id, direction = \"INGRESS\", protocol = \"6\", source = \"10.70.1.0/24\", and tcp_options { destination_port_range { min = 5432, max = 5432 } }."
  ],
  "oci-lab8": [
    "The private route table has no route rules, so private servers cannot start connections to the internet through the NAT gateway. Then add a data subnet.",
    "Add a route_rules block to oci_core_route_table \"private\" with the NAT gateway as network_entity_id, and add an oci_core_subnet \"data\" that uses rt-private.",
    "Inside rt-private add route_rules { destination = \"0.0.0.0/0\", destination_type = \"CIDR_BLOCK\", network_entity_id = oci_core_nat_gateway.main.id }. Copy the private subnet as data with display_name = \"data\" and cidr_block = \"10.80.3.0/24\", keeping route_table_id = oci_core_route_table.private.id."
  ],
  "oci-lab9": [
    "The bucket can be read by anyone, and the finance policy allows managing everything in the whole tenancy.",
    "Change access_type on the oci_objectstorage_bucket, and change the statements of the finance policy.",
    "Set access_type = \"NoPublicAccess\" (it is \"ObjectRead\" now), and change \"in tenancy\" to \"in compartment finance\" in the policy statement."
  ],
  "oci-lab10": [
    "Two mistakes: the default route table has no route to the internet gateway, and the default security list does not allow port 80.",
    "Add a route_rules block to oci_core_default_route_table \"main\", and manage the default security list with oci_core_default_security_list so it allows TCP 80.",
    "Add route_rules { destination = \"0.0.0.0/0\", destination_type = \"CIDR_BLOCK\", network_entity_id = oci_core_internet_gateway.main.id }. Add oci_core_default_security_list \"main\" with ingress rules for TCP 22, ICMP and TCP 80 from 0.0.0.0/0."
  ],
  "oci-lab11": [
    "Three lifecycle tasks: add a staging subnet, turn on bucket versioning, and remove the legacy subnet.",
    "Add oci_core_subnet \"staging\", set versioning = \"Enabled\" on oci_objectstorage_bucket \"data\", and delete oci_core_subnet \"legacy\".",
    "Copy oci_core_subnet.app as staging with display_name = \"staging\" and cidr_block = \"10.110.2.0/24\". Add versioning = \"Enabled\" inside the bucket. Delete the resource \"oci_core_subnet\" \"legacy\" block."
  ],
  "oci-lab12": [
    "Four faults: the health check uses port 8080, port 80 is closed to the servers, vm-web2 is missing from the backend set, and SSH is open to the world.",
    "Change port in the health_checker block, manage the default security list to allow TCP 80, add oci_load_balancer_backend \"web2\", and restrict the SSH rule source.",
    "Set the health_checker port = 80. Add oci_core_default_security_list with TCP 22 from 10.120.0.0/16, ICMP and TCP 80. Copy the backend web1 as web2 with ip_address = oci_core_instance.web2.private_ip."
  ]
};

export function hintsFor(id) {
  return Object.hasOwn(HINTS, id) ? [...HINTS[id]] : null;
}
