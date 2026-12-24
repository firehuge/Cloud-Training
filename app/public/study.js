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
