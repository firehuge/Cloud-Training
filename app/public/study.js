// Short notes for each exam topic: what to remember, and which service to pick when.
export const NOTES = {
  billing: { labs: [], points: [
    'On-Demand: full price, no commitment. Spot: up to 90% off, but AWS can take the instance back with two minutes of notice.',
    'Savings Plans: commit to dollars per hour for one or three years. Compute Savings Plans also cover Fargate and Lambda, in any Region. EC2 Instance Savings Plans give a bigger discount for one family in one Region.',
    'Reserved Instances: a commitment to an instance type. RDS and ElastiCache have them too.',
    'Pricing Calculator estimates before you build. Cost Explorer shows and forecasts what you spend. Budgets alerts you. The Cost and Usage Report has every detail.',
    'You pay for data going out to the internet and between Regions. Data coming in is generally free.',
    'Support plans changed in 2026: the paid plans are now Business Support+, Enterprise Support and Unified Operations. The old Developer, Business and Enterprise On-Ramp plans end on January 1, 2027.'],
    pick: [['Steady load, may change instance family', 'Compute Savings Plans'], ['Work that can be interrupted', 'Spot'], ['Short and unpredictable', 'On-Demand'], ['Licence tied to a physical server', 'Dedicated Hosts']] },
  shared: { labs: ['lab3', 'lab9'], points: [
    'AWS is responsible for security OF the cloud: buildings, hardware, network and the hypervisor.',
    'You are responsible for security IN the cloud: your data, who has access, and how you set services up.',
    'The line moves with the service. On EC2 you patch the operating system. On RDS, AWS does. On Lambda you bring only code and permissions.',
    'Always yours: data, identities, access rules and the choice to encrypt. Always AWS: physical security and hardware disposal.'],
    pick: [['Operating system patches on EC2', 'You'], ['Operating system patches on RDS', 'AWS'], ['Security group rules', 'You'], ['Destroying old disks', 'AWS']] },
  wellarch: { labs: ['lab1', 'lab6'], points: [
    'Operational Excellence: operations as code, small changes, learn from failure.',
    'Security: least privilege, protect data in transit and at rest, keep records.',
    'Reliability: recover automatically, test recovery, stop guessing capacity.',
    'Performance Efficiency: the right resource for the job, serverless where it fits.',
    'Cost Optimization: pay only for what you use, and measure it.',
    'Sustainability: use less, and use it well.'],
    pick: [['"Reviewed, repeatable changes"', 'Operational Excellence'], ['"Survive a zone failure"', 'Reliability'], ['"Right-size the instances"', 'Cost Optimization or Performance Efficiency: read what the question wants to improve']] },
  storage: { labs: ['lab2', 'lab8'], points: [
    'S3 Standard: read often. Standard-IA: read rarely but needed at once, with a retrieval fee and a 30-day minimum. One Zone-IA: the same in one zone, for data you can recreate.',
    'Glacier Instant Retrieval: milliseconds, 90-day minimum. Flexible Retrieval: minutes to hours, 90 days. Deep Archive: up to 12 hours with standard retrieval, 180 days, and the lowest price.',
    'Intelligent-Tiering: for unknown patterns. A small monitoring fee, and no retrieval fees.',
    'Lifecycle rules move objects to cheaper classes and delete them later, by themselves.',
    'EBS: a disk for one instance in one zone. Snapshots go to S3. gp3 for most work, io2 for demanding databases, st1 and sc1 for large sequential files.',
    'EFS: shared files for many Linux instances across zones. Instance store: fastest, but lost when the instance stops.'],
    pick: [['Pattern unknown', 'S3 Intelligent-Tiering'], ['Kept seven years, almost never read', 'S3 Glacier Deep Archive'], ['Shared between Linux servers', 'EFS'], ['High, steady IOPS', 'EBS io2']] },
  databases: { labs: ['lab9'], points: [
    'Multi-AZ is for availability: a synchronous standby that takes over under the same name. It does not make reads faster.',
    'Read replicas are for read performance: asynchronous copies, each with its own endpoint. They can be in another Region.',
    'Aurora keeps six copies of the data in three zones. Global Database adds other Regions. Serverless v2 changes size by itself and can pause.',
    'DynamoDB: key-value, serverless, single-digit milliseconds. DAX caches it in microseconds. Global tables work in several Regions. On-demand capacity for unpredictable traffic.',
    'ElastiCache for caching, Redshift for analytics, Neptune for graphs.'],
    pick: [['Survive a zone failure', 'RDS Multi-AZ'], ['Reports slow down the database', 'Read replica'], ['Key-value at any scale', 'DynamoDB'], ['Relational, several Regions', 'Aurora Global Database']] },
  network: { labs: ['lab1', 'lab7', 'lab8', 'lab11'], points: [
    'A subnet is public when its route table sends 0.0.0.0/0 to an internet gateway. AWS keeps five addresses in every subnet.',
    'Security groups are stateful and only allow. Network ACLs are stateless, are read in number order, and can deny.',
    'Gateway endpoints are free, and exist for S3 and DynamoDB only. Interface endpoints (PrivateLink) put a private address in your subnet and cost money.',
    'VPC peering joins two networks and is not transitive. A transit gateway joins many. Neither works with overlapping ranges.',
    'Site-to-Site VPN: encrypted, over the internet, ready in minutes. Direct Connect: a private line with steady bandwidth, which takes weeks to order and is not encrypted by itself.'],
    pick: [['Private servers need updates from the internet', 'NAT gateway'], ['Private access to S3, no cost', 'Gateway endpoint'], ['Offer one service to many VPCs', 'PrivateLink'], ['Many VPCs and offices', 'Transit gateway']] },
  security: { labs: ['lab4', 'lab8', 'lab12'], points: [
    'Everything is denied until a policy allows it. An explicit Deny always wins.',
    'Roles give temporary credentials. Prefer them to access keys. Protect the root user with MFA, and do not use it daily.',
    'KMS manages keys. With a customer managed key you control the policy. Secrets Manager rotates passwords by itself.',
    'GuardDuty finds attacks. Inspector finds vulnerabilities. Macie finds sensitive data in S3. CloudTrail records API calls. Config records settings.',
    'WAF filters web requests (SQL injection, cross-site scripting). Shield protects against DDoS: Standard is free and always on, Advanced is paid.',
    'Service control policies limit whole accounts, even their administrators.'],
    pick: [['Who deleted it?', 'CloudTrail'], ['Block SQL injection', 'WAF'], ['Rotate a database password', 'Secrets Manager'], ['Download the SOC 2 report', 'Artifact']] },
  serverless: { labs: ['lab6', 'lab10'], points: [
    'Lambda runs up to 15 minutes. You pay per request and for the run time. Provisioned concurrency removes cold starts.',
    'SQS holds messages for up to 14 days until a worker deletes them. Standard queues can deliver twice. FIFO queues keep order and remove duplicates.',
    'The visibility timeout must be longer than the work takes. A dead-letter queue catches messages that keep failing.',
    'SNS pushes one message to many subscribers. SNS with several SQS queues is the fan-out pattern.',
    'EventBridge sends events by rules, from AWS services and other vendors, and runs schedules. Step Functions runs a workflow with several steps.'],
    pick: [['Absorb a peak', 'SQS'], ['One event, many receivers', 'SNS, or SNS with SQS'], ['React to events from AWS services', 'EventBridge'], ['Strict order', 'SQS FIFO']] },
  dr: { labs: ['lab7'], points: [
    'RPO: how much data you can lose, measured in time. RTO: how long you can be down.',
    'Backup and restore: cheapest, back in hours.',
    'Pilot light: data is replicated and the core is ready, but servers are off. Tens of minutes.',
    'Warm standby: a small full copy always runs. Minutes.',
    'Multi-site active/active: both sides serve traffic. Close to zero, and the most expensive.'],
    pick: [['Lowest cost, hours are fine', 'Backup and restore'], ['Core ready, servers off', 'Pilot light'], ['Small copy always running', 'Warm standby'], ['Almost no downtime', 'Multi-site active/active']] },
};

// The same for the Azure exams.
export const AZURE_NOTES = {
  basics: { labs: [], points: [
    'IaaS: you run the operating system. PaaS: you bring the code. SaaS: you only use the product.',
    'Public cloud: at the provider. Private cloud: only for you. Hybrid cloud: both, connected.',
    'High availability keeps things up when something breaks. Scalability means you can add capacity. Elasticity adds and removes it by itself.',
    'Scale up: a bigger machine. Scale out: more machines.'],
    pick: [['"Without managing servers"', 'PaaS or serverless'], ['"Runs for seconds when something happens"', 'Azure Functions'], ['"Some systems must stay on site"', 'Hybrid cloud']] },
  shared: { labs: ['azure-lab3', 'azure-lab5'], points: [
    'Always yours: data, devices, accounts and who has access. Always Microsoft: buildings, network and physical servers.',
    'On a VM you patch the operating system. With App Service or Azure SQL Database, Azure does that.'],
    pick: [['Patches inside a VM', 'You'], ['Patches of the hypervisor', 'Microsoft'], ['NSG rules', 'You']] },
  governance: { labs: ['azure-lab1'], points: [
    'The order is management group, subscription, resource group, resource. Access and policy are inherited downward.',
    'Azure Policy checks how resources are set up. Role-based access control decides who may do something. Locks stop deletes or changes, even by an Owner.',
    'Policy effects: audit reports, deny refuses, modify and deployIfNotExists repair. Existing resources need a remediation task.',
    'Resources do not inherit tags from their group by themselves.',
    'Bicep and ARM templates describe resources in a file. what-if shows the changes first, as terraform plan does.'],
    pick: [['"Only in these regions"', 'Azure Policy'], ['"Nobody may delete this"', 'Delete lock'], ['"Servers outside Azure"', 'Azure Arc']] },
  billing: { labs: [], points: [
    'The pricing calculator estimates before you build. Cost Management shows what you spend. Budgets warn you, but they do not stop anything by themselves.',
    'Reservations and savings plans: a lower price for a commitment of one or three years. Spot VMs: cheap, but Azure can take them back.',
    'Data coming in is free. Data going out to the internet or between regions is generally billed.',
    'Tags let you split the bill by department or project.'],
    pick: [['Work that can be interrupted', 'Spot VMs'], ['Runs day and night for years', 'Reservation or savings plan'], ['Cost of each department', 'Tags and Cost Management']] },
  security: { labs: ['azure-lab4', 'azure-lab5'], points: [
    'Microsoft Entra ID says who you are. Azure roles say what you may do with resources. A role assignment is who, which role and where.',
    'Owner does everything. Contributor does everything except giving access. Reader looks. User Access Administrator gives access.',
    'Reader on a storage account does not open the blobs. That takes a data role, such as Storage Blob Data Reader.',
    'A managed identity gives an app an account without a password for you to look after.',
    'Key Vault: soft delete lets you undo a delete, and purge protection makes sure nobody can cut that time short.'],
    pick: [['App needs access to Azure services', 'Managed identity'], ['Second factor only in some cases', 'Conditional Access'], ['Passwords, keys, certificates', 'Key Vault']] },
  storage: { labs: ['azure-lab2'], points: [
    'LRS: one datacenter. ZRS: three zones. GRS: a second region. GZRS: zones and a second region. RA- in front: you can always read the second region.',
    'Tiers: Hot, Cool (30 days minimum), Cold (90 days), Archive (180 days, offline, hours to bring back).',
    'Lifecycle rules move and delete blobs by age. Versioning and snapshots keep old content. Soft delete brings back what was deleted.',
    'A SAS gives limited access for a limited time. A stored access policy lets you end a service SAS early. A user delegation SAS uses Entra ID instead of the account key.'],
    pick: [['Survive a lost region', 'GRS or GZRS'], ['Undo an overwrite', 'Versioning or a snapshot'], ['File share for many servers', 'Azure Files'], ['Give one supplier access for a week', 'SAS']] },
  compute: { labs: ['azure-lab3'], points: [
    'Stopped from inside: compute is still billed. Deallocated: it is not. Disks are billed in both cases.',
    'Scale sets add and remove identical VMs. App Service scales the plan, and all apps in the plan share it.',
    'Deployment slots need the Standard tier or higher. A swap puts a warm version live.',
    'Container Instances: one container, quickly. Container Apps: several services that scale, also to zero. AKS: full Kubernetes.'],
    pick: [['"Test, then go live without downtime"', 'Deployment slot'], ['"Add VMs when CPU is high"', 'Scale set with autoscale'], ['"Size is not offered"', 'Deallocate first']] },
  network: { labs: ['azure-lab1', 'azure-lab3', 'azure-lab6'], points: [
    'Azure keeps five addresses in every subnet. A /24 leaves 251.',
    'NSG rules run by priority, lowest number first, and the first match decides. Subnet and network card must both allow the traffic.',
    'Peering is not transitive, needs both sides, and does not work with overlapping ranges.',
    'Probes come from the AzureLoadBalancer tag. A Deny rule that blocks them takes healthy servers out.',
    'A service endpoint still uses the public address of the service. A private endpoint gives it an address in your subnet.',
    'VPN: encrypted over the internet. ExpressRoute: a private circuit.'],
    pick: [['Web traffic with path rules or a WAF', 'Application Gateway'], ['TCP or UDP in one region', 'Load Balancer'], ['SSH without a public IP', 'Azure Bastion'], ['Send everything through a firewall', 'User-defined route']] },
  monitor: { labs: ['azure-lab6'], points: [
    'Metrics are numbers over time. Logs go to a Log Analytics workspace, where you query them with KQL.',
    'The Activity log shows who changed a resource. Resource logs need a diagnostic setting before they are kept.',
    'An alert rule says when. An action group says who hears about it and what runs.',
    'Network Watcher: IP flow verify checks NSGs, Next hop checks routes, Connection troubleshoot checks the whole path.',
    'Service Health is about Azure. Advisor is about how you use it.'],
    pick: [['"Who deleted the VM?"', 'Activity log'], ['"Which NSG rule blocks this?"', 'IP flow verify'], ['"Planned maintenance"', 'Service Health']] },
  dr: { labs: [], points: [
    'Availability set: 99.95 percent, against rack faults and updates. Availability zones: 99.99 percent, against the loss of a datacenter.',
    'Azure Backup restores data from an earlier moment. Site Recovery keeps a copy of VMs ready in another region.',
    'RPO: how much data you can lose, measured in time. RTO: how long you can be down.'],
    pick: [['Loss of a datacenter', 'Availability zones'], ['Loss of a region', 'Site Recovery'], ['File deleted last week', 'Azure Backup']] },
};

// The same for the Google Cloud exams.
export const GCP_NOTES = {
  governance: { labs: ['gcp-lab1', 'gcp-lab3'], points: [
    'The order is organization, folder, project, resource. Roles and organization policies are inherited downward.',
    'IAM decides who may do something. Organization policies decide what may be done at all, also by an Owner.',
    'Each service is an API that you turn on per project: gcloud services enable.',
    'Keep Terraform state in a Cloud Storage bucket with versioning. terraform import takes over things made by hand.'],
    pick: [['"The same rules for many projects"', 'A folder'], ['"Nobody may ever ..."', 'Organization policy'], ['"API has not been used in this project"', 'Enable the API']] },
  billing: { labs: [], points: [
    'A Cloud Billing account pays for projects. Budgets warn you, but they do not stop anything by themselves.',
    'Committed use discounts: a lower price for one or three years. Sustained use discounts come by themselves for some machine types. Spot VMs are cheap, but Google can stop them.',
    'Export billing data to BigQuery to study it with SQL. Labels split the bill by team or app.'],
    pick: [['Work that can be interrupted', 'Spot VMs'], ['Runs day and night for years', 'Committed use discount'], ['Own reports about costs', 'Billing export to BigQuery']] },
  compute: { labs: ['gcp-lab3'], points: [
    'Compute Engine: VMs in one zone. Managed instance group: equal VMs that heal, grow and update step by step.',
    'Cloud Run: containers that scale to zero. GKE Autopilot: Kubernetes without looking after nodes. GKE Standard: you control the nodes.',
    'Instance templates cannot be changed. For a new version, make a new template and start a rolling update.'],
    pick: [['"A container, no servers"', 'Cloud Run'], ['"Kubernetes, no node management"', 'GKE Autopilot'], ['"Move VMs as they are"', 'Migrate to Virtual Machines']] },
  network: { labs: ['gcp-lab1', 'gcp-lab3', 'gcp-lab6'], points: [
    'A VPC is global, a subnet belongs to one region. Subnets in one VPC reach each other in every region.',
    'Firewall rules belong to the VPC. Lowest priority number first, Deny beats Allow at the same number, and tags or service accounts pick the VMs.',
    'Google Cloud keeps four addresses in every subnet. Subnets can grow later, but not shrink.',
    'VPC peering is not transitive. Shared VPC lets many projects use one network.',
    'Cloud NAT: private VMs go out. Private Google Access: they reach Google\'s services without an external address.'],
    pick: [['Private link, 10 Gbps and more', 'Dedicated Interconnect'], ['Encrypted link over the internet', 'HA VPN'], ['One network, many projects', 'Shared VPC'], ['Health checks fail', 'Allow 35.191.0.0/16 and 130.211.0.0/22']] },
  security: { labs: ['gcp-lab4', 'gcp-lab5'], points: [
    'A binding is who, which role and where. Roles add up from the organization down to the resource.',
    'Avoid the basic roles Owner, Editor and Viewer. Give predefined roles to groups, on the smallest resource that works.',
    'Attach a service account to a VM or service instead of downloading a key. From outside Google Cloud, use Workload Identity Federation.',
    'Secret Manager stores passwords as versions. Cloud KMS manages encryption keys.'],
    pick: [['SSH without a public address', 'Identity-Aware Proxy'], ['Stop data from leaving through APIs', 'VPC Service Controls'], ['"We must control the key"', 'Customer-managed keys in Cloud KMS'], ['Attacks on a website', 'Cloud Armor']] },
  storage: { labs: ['gcp-lab2'], points: [
    'Standard, Nearline (30 days), Coldline (90 days), Archive (365 days). All of them answer in milliseconds, but reading from the colder ones costs more.',
    'Object Versioning keeps old copies, and each one has a generation number. Lifecycle rules move or delete files by age or number of versions.',
    'Uniform bucket-level access: permissions only with IAM. Public access prevention: nobody can open the bucket to the world.'],
    pick: [['Read once a year', 'Archive'], ['Old versions cost too much', 'Lifecycle rule'], ['Give someone a file for an hour', 'Signed URL']] },
  databases: { labs: [], points: [
    'Cloud SQL: MySQL, PostgreSQL and SQL Server in one region. Spanner: relational and worldwide. AlloyDB: PostgreSQL for heavy work.',
    'Firestore: documents for web and mobile apps. Bigtable: very many reads and writes with low latency. BigQuery: analysis with SQL.'],
    pick: [['SQL, worldwide, strongly consistent', 'Spanner'], ['An ordinary web shop', 'Cloud SQL'], ['Sensor data, millions per second', 'Bigtable'], ['Reports over terabytes', 'BigQuery']] },
  serverless: { labs: [], points: [
    'Pub/Sub holds messages until a receiver confirms them. One topic can have many subscriptions.',
    'Cloud Tasks calls one address at a speed you choose. Eventarc starts your code when something happens in Google Cloud. Cloud Scheduler is cron.'],
    pick: [['Absorb a peak', 'Pub/Sub'], ['React to a new file', 'Eventarc and a function'], ['No more than 10 calls per second', 'Cloud Tasks']] },
  monitor: { labs: ['gcp-lab6'], points: [
    'Admin Activity audit logs are always on. Data Access audit logs mostly have to be turned on.',
    'The Ops Agent collects memory use and logs from inside a VM.',
    'A service level objective is a goal you set for your own service. The error budget is what is left until you miss it.'],
    pick: [['"Who deleted this?"', 'Admin Activity audit logs'], ['"Which part of the request is slow?"', 'Cloud Trace'], ['Load balancer answers 502', 'No healthy backend']] },
  dr: { labs: [], points: [
    'RPO: how much data you can lose, measured in time. RTO: how long you can be down.',
    'Snapshot schedules copy disks by themselves and delete old copies. Test a restore regularly.',
    'A zone can fail, and so can a region. Spread VMs over zones first, then over regions if the business needs it.'],
    pick: [['Nightly copies of a disk', 'Snapshot schedule'], ['Database survives a zone failure', 'Cloud SQL high availability']] },
  wellarch: { labs: ['gcp-lab6'], points: [
    'The pillars: operational excellence, security, reliability, cost optimization, performance optimization and sustainability.',
    'Small automated changes, clear goals, and reviews without blame after an outage.',
    'A global load balancer with backends in several regions keeps one address alive when a region fails.'],
    pick: [['One address for the whole world', 'Global external Application Load Balancer'], ['After an outage', 'Review without blame, with tasks']] },
};

export const OCI_NOTES = {
  basics: { labs: ['oci-lab1'], pick: [['Oracle Cloud', 'OCI']], points: ['A region is a geographic area with one or more availability domains. Fault domains separate hardware inside one availability domain.', 'You rent capacity and pay for what you use.'] },
  shared: { labs: ['oci-lab3'], pick: [['Oracle Cloud', 'OCI']], points: ['Oracle runs the cloud. You manage the operating system, the data and the access rules of what you create.'] },
  dr: { labs: ['oci-lab6'], pick: [['Oracle Cloud', 'OCI']], points: ['Spread instances across fault domains or availability domains, and put a load balancer in front of them.'] },
  network: { labs: ['oci-lab1', 'oci-lab3', 'oci-lab6'], pick: [['Oracle Cloud', 'OCI']], points: ['A VCN is your private network in one region. Subnets divide it.', 'OCI keeps three addresses in every subnet: the network address, the default gateway and the broadcast address.', 'An internet gateway plus a route for 0.0.0.0/0 lets a public subnet reach the internet. A NAT gateway lets a private subnet start outbound connections only.', 'Security lists and network security groups only allow. Traffic that no rule allows is dropped.'] },
  compute: { labs: ['oci-lab3'], pick: [['Oracle Cloud', 'OCI']], points: ['The shape sets the CPUs and memory. User data can install a web server at first boot.', 'Stop keeps the disks. Terminate deletes the instance.'] },
  storage: { labs: ['oci-lab2'], pick: [['Oracle Cloud', 'OCI']], points: ['Object Storage keeps files in buckets. Buckets are private with NoPublicAccess.', 'Versioning keeps the old copy when a file is overwritten.'] },
  databases: { labs: ['oci-lab6'], pick: [['Oracle Cloud', 'OCI']], points: ['Autonomous Database is managed by Oracle, including patching and tuning.'] },
  governance: { labs: ['oci-lab5'], pick: [['Oracle Cloud', 'OCI']], points: ['Compartments group resources. Policies can be limited to one compartment.', 'Terraform with the oracle/oci provider describes resources in files.'] },
  security: { labs: ['oci-lab4', 'oci-lab5'], pick: [['Oracle Cloud', 'OCI']], points: ['Users and groups live in the tenancy. A user may do nothing until a group policy allows it.', 'Keep passwords in vault secrets, not in code.'] },
  billing: { labs: ['oci-lab5'], pick: [['Oracle Cloud', 'OCI']], points: ['Pay as you go follows usage. A commitment can lower the price.', 'Compartments and tags help split a bill by team.'] },
  wellarch: { labs: ['oci-lab6'], pick: [['Oracle Cloud', 'OCI']], points: ['Two instances behind a load balancer keep a site up when one instance fails.'] },
  monitor: { labs: ['oci-lab6'], pick: [['Oracle Cloud', 'OCI']], points: ['A health check must be allowed by the security list, and every server that should answer must be in the backend set.'] },
};

// Study notes for the specialty exams added in v2.6.0. Each exam has its own notes, keyed by topic like the cloud notes.
export const EXAM_NOTES = {
  tf003: {
    terraform: { labs: ['lab1', 'lab6'], points: [
      'Infrastructure as code describes the wanted state in files. Terraform is declarative: you write what you want, and it works out the changes.',
      'The core workflow is terraform init, terraform plan, then terraform apply. terraform destroy removes what this configuration manages.',
      'A provider is a plugin that talks to one platform. Version constraints such as ~> 5.0 limit which versions are allowed, and .terraform.lock.hcl records the versions chosen.',
      'State maps resources in the configuration to real objects. A remote backend can share state and lock it so two applies do not write at once.',
      'Drift is a change made outside Terraform. terraform plan shows it, and apply brings the resource back to the configuration.',
      'Modules are folders of configuration. A child module receives input variables and returns values through outputs, read as module.<name>.<output>.',
      'count keys copies by number. for_each keys them by value, so removing one item does not renumber the others.',
      'terraform import, or an import block, brings an existing resource into state without recreating it.',
      'Mark variables and outputs sensitive = true to hide secrets in CLI output. Sensitive does not mean the value is absent from state.',
      'HCP Terraform (formerly Terraform Cloud) adds remote runs, shared state, a private module registry and policy checks.'],
      pick: [['"Adopt an existing resource"', 'terraform import or an import block'], ['"Same versions on every machine"', '.terraform.lock.hcl'], ['"Two people apply at once"', 'A backend with state locking'], ['"Look up a resource Terraform does not manage"', 'A data source'], ['"One copy per item, stable names"', 'for_each']] },
  },
  soa: {
    wellarch: { labs: ['lab5', 'lab6'], points: [
      'CloudWatch collects metrics and logs. An alarm watches a metric and can notify an SNS topic or run an action.',
      'Metric filters turn matching log lines into metrics. The CloudWatch agent publishes memory and disk metrics from inside an instance.',
      'CloudFormation change sets preview an update. After UPDATE_ROLLBACK_FAILED, fix the cause and continue the rollback.',
      'Systems Manager Run Command and Patch Manager run tasks on instances without SSH. CodeDeploy rolls out versions in steps and can roll back on alarms.'],
      pick: [['"Alert when CPU stays high"', 'A CloudWatch alarm and SNS'], ['"Count ERROR lines"', 'A metric filter'], ['"Memory inside the instance"', 'The CloudWatch agent'], ['"Preview a stack update"', 'A change set']] },
    dr: { labs: ['lab7'], points: [
      'Auto Scaling groups replace unhealthy instances. Use ELB health checks and a grace period long enough for the application to start.',
      'Target tracking keeps a metric near a target. The minimum capacity keeps a floor, such as two instances.',
      'AWS Backup manages backup plans and cross-Region copies for many services. RDS Multi-AZ fails over to a standby automatically.'],
      pick: [['"Nightly backups for many services"', 'AWS Backup'], ['"Automatic database failover"', 'RDS Multi-AZ'], ['"Grow and shrink with load"', 'Target tracking']] },
    security: { labs: ['lab4'], points: [
      'CloudTrail records API calls and who made them. AWS Config records configuration changes and checks rules such as public buckets.',
      'Secrets Manager stores and rotates secrets. Instances should use IAM roles, not access keys in code.'],
      pick: [['"Who called this API"', 'CloudTrail'], ['"Did a bucket become public"', 'AWS Config'], ['"Rotate a database password"', 'Secrets Manager']] },
    network: { labs: ['lab7', 'lab9', 'lab3'], points: [
      'A DNS name fails when the record points to the wrong target, or while resolvers still cache the old answer for the TTL.',
      'An ALB 502 often means the target closed the connection or sent a bad response.',
      'Private instances reach the internet through a NAT gateway, which needs a route to an internet gateway. Security groups and network ACLs decide ports.'],
      pick: [['"Name points to the old load balancer"', 'Fix the Route 53 record and check the TTL'], ['"Private subnet lost internet"', 'NAT gateway and routes'], ['"Port 22 blocked"', 'Security group and network ACL']] },
  },
  ans: {
    network: { labs: ['lab11', 'lab8'], points: [
      'Transit Gateway is a hub for many VPCs, VPN and Direct Connect. Its route tables segment which attachments can talk.',
      'VPC peering is not transitive, and overlapping CIDR ranges cannot be peered.',
      'Direct Connect is a dedicated private connection. A Site-to-Site VPN is encrypted and runs over the internet. BGP chooses paths and supports failover.',
      'Route 53 Resolver inbound endpoints receive queries from on-premises. Outbound endpoints and forwarding rules send queries to on-premises DNS.',
      'Gateway endpoints serve S3 and DynamoDB through route tables. Interface endpoints (PrivateLink) put private IPs in subnets and work with overlapping ranges.',
      'An egress-only internet gateway allows outbound IPv6 and blocks inbound IPv6 connections', 
      'VPC Flow Logs record accepted and rejected traffic metadata. Traffic Mirroring copies full packets.',
      'Reachability Analyzer checks a path through security groups and routes without sending traffic.',
      'Route 53 failover routing moves users when health checks fail.'],
      pick: [['"Many VPCs and on-premises"', 'Transit Gateway'], ['"Peering through another VPC"', 'Not possible: peering is not transitive'], ['"Private S3 from a VPC"', 'Gateway VPC endpoint'], ['"Overlapping ranges to a service"', 'PrivateLink'], ['"Outbound IPv6 only"', 'Egress-only internet gateway'], ['"Accepted or rejected flows"', 'VPC Flow Logs'], ['"Full packets"', 'Traffic Mirroring'], ['"Is the path blocked"', 'Reachability Analyzer']] },
    security: { labs: ['lab3', 'lab9'], points: [
      'Network ACLs are stateless, apply to subnets, and can deny. Security groups are stateful and apply to network interfaces.',
      'AWS WAF blocks web attacks. An inspection VPC with Network Firewall can inspect traffic between VPCs.',
      'Firewall Manager applies WAF, Shield Advanced and firewall policies across an organization.'],
      pick: [['"Subnet-level deny"', 'Network ACL'], ['"SQL injection"', 'AWS WAF'], ['"Central inspection"', 'Inspection VPC and Transit Gateway'], ['"WAF rules for every account"', 'Firewall Manager']] },
  },
  scs: {
    security: { labs: ['lab3', 'lab4', 'lab8', 'lab5'], points: [
      'GuardDuty finds threats. Security Hub collects findings from GuardDuty, Inspector and Macie. Isolate a compromised instance and keep it for evidence.',
      'CloudTrail records API calls. Log file validation proves logs were not changed. An organization trail cannot be turned off by member accounts.',
      'S3 Object Lock in compliance mode stops deletion, even by the root user, until retention ends.',
      'Permissions boundaries limit the most permissions a role can get. SCPs limit accounts in an organization.',
      'Customer managed KMS keys can be rotated and disabled by you. ACM renews public certificates for load balancers.',
      'Macie finds sensitive data in S3. AWS Artifact provides compliance reports, and Audit Manager collects evidence.'],
      pick: [['"Compromised instance"', 'Isolate it and keep evidence'], ['"Logs nobody can delete"', 'S3 Object Lock compliance mode'], ['"Limit roles a developer creates"', 'Permissions boundary'], ['"Block Regions for an OU"', 'Service control policy'], ['"Find passport numbers in S3"', 'Amazon Macie']] },
    network: { labs: ['lab8'], points: [
      'Private instances use a NAT gateway for outbound internet. A gateway endpoint keeps S3 traffic on the AWS network, and an endpoint policy can limit buckets.'],
      pick: [['"S3 without the internet, one bucket only"', 'Gateway endpoint with an endpoint policy']] },
  },
  az700: {
    network: { labs: ['azure-lab1', 'azure-lab3', 'azure-lab6'], points: [
      'Azure reserves five IP addresses in every subnet. A subnet must sit inside the virtual network range.',
      'Virtual network peering connects networks privately. Hub-and-spoke spokes use user-defined routes to send traffic through the hub firewall.',
      'Virtual WAN is a managed hub for branches, VPN, ExpressRoute and virtual networks.',
      'NSG rules are checked by priority, lowest number first. Application security groups let rules refer to groups of servers.',
      'ExpressRoute is private. Site-to-Site VPN is encrypted over the internet. Redundant tunnels and BGP keep a VPN available.',
      'Application Gateway is layer 7 with path routing and TLS. Azure Load Balancer is layer 4. Front Door is the global entry point.',
      'A private endpoint gives a service a private IP. A service endpoint restricts the public endpoint to chosen subnets.',
      'Azure Bastion gives RDP and SSH without public IPs on the virtual machines.'],
      pick: [['"Path-based HTTP routing"', 'Application Gateway'], ['"Global web entry with WAF"', 'Front Door'], ['"Private IP for a storage account"', 'Private endpoint'], ['"Private connection to on-premises"', 'ExpressRoute'], ['"Admin access without public IPs"', 'Azure Bastion']] },
    monitor: { labs: ['azure-lab6'], points: ['Application Gateway returns 502 when backends are unhealthy or do not answer the probe. Check the health probe and the backend.'] ,
      pick: [['"502 from Application Gateway"', 'Backend health and the probe']] },
    storage: { labs: ['azure-lab2'], points: ['A storage account firewall can allow only selected subnets, often with service endpoints or private endpoints.'],
      pick: [['"Storage only from one subnet"', 'Storage firewall with selected networks']] },
    security: { labs: ['azure-lab3'], points: [
      'NSGs can deny traffic, for example inbound RDP from the Internet service tag.',
      'Azure Firewall filters traffic with network and application rules. WAF protects web apps from common web attacks.'],
      pick: [['"Block 3389 from the internet"', 'NSG deny rule'], ['"Filter outbound by domain"', 'Azure Firewall application rules'], ['"SQL injection"', 'Web Application Firewall']] },
  },
  az500: {
    security: { labs: ['azure-lab4', 'azure-lab5', 'azure-lab3'], points: [
      'Managed identities let Azure resources get tokens without stored secrets.',
      'RBAC roles are assigned at a scope. Virtual Machine Contributor manages VMs but cannot change access. PIM gives privileged roles just in time.',
      'Conditional Access can require MFA based on location, user or risk.',
      'Just-in-time VM access opens management ports only for a short time.',
      'Key Vault soft delete and purge protection protect against accidental deletion. Private endpoints keep Key Vault off the public internet.',
      'Defender for Cloud gives a secure score and recommendations. Microsoft Sentinel collects alerts and runs playbooks, and uses KQL.'],
      pick: [['"No secret in code"', 'Managed identity'], ['"Privileged role only when needed"', 'Privileged Identity Management'], ['"MFA from unknown locations"', 'Conditional Access'], ['"Secure score"', 'Defender for Cloud'], ['"SIEM and playbooks"', 'Microsoft Sentinel']] },
    storage: { labs: ['azure-lab2', 'azure-lab4'], points: [
      'Disable anonymous blob access on storage accounts. Use Entra ID data roles instead of account keys.',
      'Dynamic data masking hides sensitive columns in query results.',
      'Disk encryption sets use customer-managed keys in Key Vault.'],
      pick: [['"No anonymous blobs"', 'Disable anonymous blob access'], ['"Avoid account keys"', 'Azure RBAC data roles'], ['"Hide a column"', 'Dynamic data masking']] },
    compute: { labs: ['azure-lab3'], points: ['Managed disks can use a disk encryption set with a customer-managed key in Key Vault.'],
      pick: [['"Disk encryption with our key"', 'Disk encryption set']] },
    monitor: { labs: ['azure-lab6'], points: ['Sentinel data connectors collect Defender alerts, the Activity Log and Entra sign-in logs.'],
      pick: [['"Collect alerts for investigation"', 'Microsoft Sentinel connectors']] },
  },
  pcne: {
    network: { labs: ['gcp-lab1', 'gcp-lab3', 'gcp-lab6'], points: [
      'Google Cloud VPC networks are global. Subnets are regional.',
      'Shared VPC uses a host project for the network and service projects for the workloads.',
      'VPC Network Peering is not transitive. Network Connectivity Center can act as a hub.',
      'Cloud NAT gives outbound internet access to instances without external IPs. Private Google Access lets them reach Google APIs.',
      'Firewall rules are stateful and use priorities. Target tags apply a rule to tagged instances.',
      'The global external Application Load Balancer uses one anycast IP and URL maps. Health checks come from Google ranges that firewall rules must allow.',
      'Cloud Armor protects applications. Dedicated Interconnect is private. Cloud Router exchanges routes with BGP. HA VPN needs two tunnels for its SLA.',
      'VPC Service Controls build a perimeter that reduces data exfiltration.'],
      pick: [['"Subnets shared with other projects"', 'Shared VPC'], ['"Outbound internet, no external IP"', 'Cloud NAT'], ['"Reach Google APIs privately"', 'Private Google Access'], ['"Exchange routes with on-premises"', 'Cloud Router'], ['"Stop data leaving a perimeter"', 'VPC Service Controls']] },
    security: { labs: ['gcp-lab3'], points: ['VPC Service Controls limit data movement across a perimeter, even for users who have IAM permissions.'],
      pick: [['"Data exfiltration boundary"', 'VPC Service Controls']] },
    monitor: { labs: ['gcp-lab6'], points: [
      'Connectivity Tests check a path. VPC Flow Logs record flow metadata. Admin activity audit logs show who changed a firewall rule.',
      'If all backends are unhealthy, check the health check and the firewall rule for Google health check ranges.'],
      pick: [['"Where is the path blocked"', 'Connectivity Tests'], ['"Who changed a firewall rule"', 'Admin activity audit logs']] },
  },
  pcse: {
    security: { labs: ['gcp-lab4', 'gcp-lab5', 'gcp-lab2'], points: [
      'Attach a service account to a VM instead of downloading keys. Prefer predefined or custom roles over basic roles such as Owner.',
      'Organization policies enforce constraints, such as disabling service account key creation or limiting resource locations.',
      'IAP TCP forwarding gives SSH without external IPs. Cloud Armor protects web apps. VPC Service Controls reduce data exfiltration.',
      'Secret Manager stores secret versions. Cloud KMS manages customer-managed keys. Google encrypts data at rest by default.',
      'Security Command Center shows findings across the organization. Admin activity audit logs show who changed resources.'],
      pick: [['"No key file on the VM"', 'Attached service account'], ['"Stop key creation everywhere"', 'Organization policy'], ['"SSH without external IP"', 'Identity-Aware Proxy'], ['"Store a password"', 'Secret Manager'], ['"Organization findings"', 'Security Command Center']] },
    governance: { labs: ['gcp-lab5'], points: ['Grant roles to groups. Organization policies set at the organization or folder are inherited by projects.'],
      pick: [['"Same constraint for new projects"', 'Organization policy at folder or organization level']] },
    network: { labs: ['gcp-lab3'], points: ['Remove external IPs when they are not needed, and allow SSH only from trusted ranges or IAP. Private Google Access reaches Google APIs privately.'],
      pick: [['"Reduce VM attack surface"', 'No external IP, limited SSH sources']] },
    monitor: { labs: [], points: ['Admin activity audit logs record who changed configuration. Keep them in a central sink with retention.'],
      pick: [['"Who deleted a firewall rule"', 'Admin activity audit logs']] },
  },
  ocinet: {
    network: { labs: ['oci-lab1', 'oci-lab3', 'oci-lab6'], points: [
      'OCI reserves three addresses in every subnet.',
      'An internet gateway serves public subnets. A NAT gateway gives private subnets outbound internet only. A service gateway reaches Oracle services privately.',
      'A DRG connects a VCN to FastConnect, Site-to-Site VPN and other networks, and can route transitively. Local peering gateways connect VCNs in one region and are not transitive.',
      'FastConnect is private and dedicated. Site-to-Site VPN uses IPsec over the internet. BGP exchanges routes.',
      'Security lists apply to a subnet. NSGs apply to chosen VNICs.',
      'The flexible Load Balancer works at layer 7. The Network Load Balancer works at layer 4 and can keep the client IP.'],
      pick: [['"Private dedicated link"', 'FastConnect'], ['"Connect VCN to on-premises"', 'Dynamic routing gateway'], ['"Peer VCNs in one region"', 'Local peering gateways'], ['"Rules for chosen VNICs"', 'Network security groups'], ['"Outbound only from private subnet"', 'NAT gateway']] },
    monitor: { labs: ['oci-lab6'], points: ['A backend receives traffic only if it is in the backend set and healthy. Health checks must be allowed by security rules. VCN flow logs record accepted and rejected traffic.'],
      pick: [['"Backend not receiving traffic"', 'Backend set and health checks'], ['"Accepted and rejected flows"', 'VCN flow logs']] },
    security: { labs: ['oci-lab3'], points: ['Limit SSH sources. OCI Bastion gives access to private instances. WAF protects web applications. Zero Trust Packet Routing controls traffic with security attributes.'],
      pick: [['"SSH open to the world"', 'Limit the source or use Bastion'], ['"Web attacks"', 'OCI WAF']] },
  },
  ocisec: {
    security: { labs: ['oci-lab4', 'oci-lab5'], points: [
      'A user can do nothing until a policy allows the user group. Scope policies to the compartment that needs them.',
      'Dynamic groups match instances, so workloads can call APIs without stored keys.',
      'Vault stores keys and secrets. Rotation creates a new key version.',
      'Cloud Guard detects problems such as public buckets. Security zones stop insecure settings in a compartment.',
      'Audit logs show who made API changes.'],
      pick: [['"Instances call APIs without keys"', 'Dynamic group and policy'], ['"Prevent public buckets in a compartment"', 'Security zone'], ['"Find public buckets"', 'Cloud Guard'], ['"Store a password"', 'Vault secret']] },
    governance: { labs: ['oci-lab5'], points: ['Compartments separate teams, and policies can be written for one compartment.'],
      pick: [['"Separate one team"', 'A compartment with scoped policies']] },
    storage: { labs: ['oci-lab2'], points: ['Buckets are private with NoPublicAccess. Versioning keeps old object versions.'],
      pick: [['"Keep a bucket private"', 'NoPublicAccess'], ['"Recover an overwritten file"', 'Object versioning']] },
    network: { labs: ['oci-lab3'], points: ['Private instances use a NAT gateway for outbound internet. Limit SSH sources.'],
      pick: [['"Outbound only"', 'NAT gateway']] },
  },
};

// Study notes for the FinOps exams added in v2.9.0.
Object.assign(EXAM_NOTES, {
  focp: {
    finops: { labs: [], points: [
      'FinOps is a cultural practice and operating model that brings engineering, finance, procurement, product and leadership together to get the most value from cloud spending.',
      'Core personas: Engineering, Finance, Procurement, Product, Leadership and the FinOps Practitioner.',
      'Principles include teams taking ownership of their cloud usage, collaboration, a centralized team that drives FinOps, accessible and timely reports, and using the variable cost model of the cloud.',
      'The four domains are Understand Cloud Usage and Cost, Quantify Business Value, Optimize Cloud Usage and Cost, and Manage the FinOps Practice.',
      'Phases: Inform gives visibility into usage and cost. Optimize improves rates and usage. Operate acts on findings and improves the practice.',
      'Unit economics relates cloud cost to a business unit, such as cost per customer, order or transaction.'],
      pick: [['"Own the usage a team creates"', 'Teams take ownership of their cloud usage'], ['"Visibility into cost"', 'Inform'], ['"Lower the rate or the usage"', 'Optimize'], ['"Keep improving the practice"', 'Operate'], ['"Cost per customer"', 'Unit economics']] },
    allocation: { labs: ['lab2', 'oci-lab5'], points: [
      'Agree a small set of required tags, such as team, product and environment, and apply them consistently.',
      'Showback reports a team\'s cloud cost without charging its budget. Chargeback assigns the cost to that budget.',
      'Shared costs that cannot be tagged directly need an agreed allocation rule, such as a share of usage.',
      'Cost allocation is the base for unit economics: a cost per unit is only as good as the allocation behind it.'],
      pick: [['"Show the team its cost"', 'Showback'], ['"Charge the team budget"', 'Chargeback'], ['"Who owns this spend"', 'Required tags and cost allocation']] },
    billing: { labs: [], points: [
      'Commitment discounts reward steady usage: AWS Reserved Instances and Savings Plans, Azure Reservations, Google Cloud committed use discounts, and OCI Universal Credits.',
      'Interruptible capacity, such as Spot, suits work that can stop and resume.',
      'Anomaly detection flags spend that jumps away from the usual pattern, so the cause can be found quickly.',
      'Idle and unused resources, such as stopped-looking servers that still run and unattached disks, are common waste.'],
      pick: [['"Steady usage for a year"', 'A commitment discount'], ['"Can be interrupted"', 'Spot or other spare capacity'], ['"Spend jumped overnight"', 'Anomaly detection']] },
    storage: { labs: ['lab2', 'gcp-lab2'], points: [
      'Lifecycle rules move old objects to cheaper storage or delete them when policy allows.',
      'Keeping unread data in the hottest storage class is a common source of waste.'],
      pick: [['"Old objects nobody reads"', 'A lifecycle rule']] },
    compute: { labs: ['lab3'], points: [
      'Rightsize instances to the workload, and schedule development servers off when nobody uses them.',
      'A discount on an idle resource still pays for unused capacity. Remove the waste first.'],
      pick: [['"Running but almost no CPU"', 'Idle cleanup or a schedule']] },
  },
  focus: {
    focus: { labs: [], points: [
      'FOCUS, the FinOps Open Cost and Usage Specification, gives billing data common columns and meanings so AWS, Azure, Google Cloud and OCI costs can be analyzed together.',
      'BilledCost is the amount billed. EffectiveCost is the amortized cost, which spreads prepaid commitments over the period they cover. ListCost uses public list prices. ContractedCost uses the contracted unit price.',
      'ChargeCategory classifies usage, purchase, tax, credit or adjustment. ChargeClass marks a correction. PricingCategory is the pricing model, such as committed or dynamic. PricingUnit is the unit of the price.',
      'BillingPeriodStart and BillingPeriodEnd bound the invoice period. ChargePeriodStart and ChargePeriodEnd bound one charge.',
      'ServiceCategory groups services. ServiceName is the provider service name. ResourceId identifies the resource. ResourceType is its kind. SubAccountId is the account, subscription or project. RegionId and AvailabilityZone locate it.',
      'For comparisons, use the same cost column and the same time window for every provider. Separate large upfront purchases when you study usage patterns.'],
      pick: [['"Amortized commitment cost"', 'EffectiveCost'], ['"Amount on the invoice"', 'BilledCost'], ['"Public price before discounts"', 'ListCost'], ['"Usage, purchase, tax or credit"', 'ChargeCategory'], ['"This row is a correction"', 'ChargeClass'], ['"Invoice window"', 'BillingPeriodStart and BillingPeriodEnd'], ['"Window of one charge"', 'ChargePeriodStart and ChargePeriodEnd']] },
    allocation: { labs: ['oci-lab5'], points: [
      'FOCUS normalizes tags from AWS CUR, Azure Cost Exports, the Google Cloud BigQuery billing export and OCI cost reports into the Tags column.',
      'Group by a tag key in Tags, such as team, and sum EffectiveCost to compare amortized cost across providers.'],
      pick: [['"Tags from every provider in one column"', 'Tags'], ['"Amortized cost by team"', 'Group Tags by team and sum EffectiveCost']] },
  },
});
