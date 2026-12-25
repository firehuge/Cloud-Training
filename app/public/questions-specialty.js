// New Cert Prep tracks for v2.6.0: Terraform Associate and the networking, security and operations exams of each cloud.
// Same shape as questions.js: every option has its own explanation. Written for this app: these are not real exam questions.
// HashiCorp and Oracle do not publish domain weights, so those weights are estimates. Microsoft publishes ranges; the values here are inside them.

export const SPECIALTY_EXAMS = {
  tf003: { cloud: 'terraform', name: 'Terraform Associate', code: 'TA-003', questions: 57, minutes: 60, domains: [
    { id: 'iac', name: 'Infrastructure as code and the purpose of Terraform', weight: 15 }, { id: 'basics', name: 'Terraform basics: providers and resources', weight: 15 },
    { id: 'workflow', name: 'The core Terraform workflow', weight: 15 }, { id: 'config', name: 'Reading, generating and modifying configuration', weight: 20 },
    { id: 'modules', name: 'Terraform modules', weight: 12 }, { id: 'state', name: 'State and backends', weight: 13 }, { id: 'maintain', name: 'Maintaining infrastructure and HCP Terraform', weight: 10 }] },
  soa: { cloud: 'aws', name: 'CloudOps Engineer Associate', code: 'SOA-C03', questions: 65, minutes: 130, pass: 720, domains: [
    { id: 'monitor', name: 'Monitoring, logging, analysis, remediation, and performance optimization', weight: 22 }, { id: 'reliability', name: 'Reliability and business continuity', weight: 22 },
    { id: 'deploy', name: 'Deployment, provisioning, and automation', weight: 22 }, { id: 'security', name: 'Security and compliance', weight: 16 }, { id: 'network', name: 'Networking and content delivery', weight: 18 }] },
  ans: { cloud: 'aws', name: 'Advanced Networking Specialty', code: 'ANS-C01', questions: 65, minutes: 170, pass: 750, domains: [
    { id: 'design', name: 'Network design', weight: 30 }, { id: 'implement', name: 'Network implementation', weight: 26 },
    { id: 'operate', name: 'Network management and operation', weight: 20 }, { id: 'security', name: 'Network security, compliance, and governance', weight: 24 }] },
  scs: { cloud: 'aws', name: 'Security Specialty', code: 'SCS-C02', questions: 65, minutes: 170, pass: 750, domains: [
    { id: 'detect', name: 'Threat detection and incident response', weight: 14 }, { id: 'logging', name: 'Security logging and monitoring', weight: 18 }, { id: 'infra', name: 'Infrastructure security', weight: 20 },
    { id: 'iam', name: 'Identity and access management', weight: 16 }, { id: 'data', name: 'Data protection', weight: 18 }, { id: 'govern', name: 'Management and security governance', weight: 14 }] },
  az700: { cloud: 'azure', name: 'Network Engineer Associate', code: 'AZ-700', questions: 50, minutes: 100, pass: 700, domains: [
    { id: 'core', name: 'Core networking infrastructure', weight: 28 }, { id: 'connect', name: 'Connectivity services', weight: 22 }, { id: 'delivery', name: 'Application delivery services', weight: 18 },
    { id: 'private', name: 'Private access to Azure services', weight: 14 }, { id: 'security', name: 'Network security services', weight: 18 }] },
  az500: { cloud: 'azure', name: 'Security Engineer Associate', code: 'AZ-500', questions: 50, minutes: 100, pass: 700, domains: [
    { id: 'identity', name: 'Secure identity and access', weight: 18 }, { id: 'network', name: 'Secure networking', weight: 22 },
    { id: 'resources', name: 'Secure compute, storage, and databases', weight: 25 }, { id: 'defend', name: 'Defender for Cloud and Sentinel', weight: 35 }] },
  pcne: { cloud: 'gcp', name: 'Professional Cloud Network Engineer', code: 'PCNE', questions: 50, minutes: 120, domains: [
    { id: 'design', name: 'Designing and planning a network', weight: 26 }, { id: 'vpc', name: 'Implementing VPC networks', weight: 22 }, { id: 'services', name: 'Configuring managed network services', weight: 21 },
    { id: 'hybrid', name: 'Hybrid network interconnectivity', weight: 18 }, { id: 'operate', name: 'Managing, monitoring, and troubleshooting', weight: 13 }] },
  pcse: { cloud: 'gcp', name: 'Professional Cloud Security Engineer', code: 'PCSE', questions: 50, minutes: 120, domains: [
    { id: 'access', name: 'Configuring access', weight: 25 }, { id: 'boundary', name: 'Securing communications and boundary protection', weight: 22 }, { id: 'data', name: 'Ensuring data protection', weight: 23 },
    { id: 'operate', name: 'Managing operations', weight: 19 }, { id: 'comply', name: 'Supporting compliance requirements', weight: 11 }] },
  ocinet: { cloud: 'oci', name: 'OCI Networking Professional', code: '1Z0-1124', questions: 55, minutes: 90, domains: [
    { id: 'vcn', name: 'Design and deploy VCNs', weight: 10 }, { id: 'apps', name: 'Network solutions and application services', weight: 20 }, { id: 'hybrid', name: 'Hybrid networking architectures', weight: 20 },
    { id: 'transit', name: 'Transitive routing', weight: 10 }, { id: 'secure', name: 'Secure networking and connectivity', weight: 20 }, { id: 'migrate', name: 'Migrate workloads to OCI', weight: 10 }, { id: 'trouble', name: 'Troubleshoot networking and connectivity', weight: 10 }] },
  ocisec: { cloud: 'oci', name: 'OCI Security Professional', code: '1Z0-1104', questions: 55, minutes: 90, domains: [
    { id: 'identity', name: 'Identity and access management', weight: 25 }, { id: 'data', name: 'Data protection, Vault and secrets', weight: 25 },
    { id: 'detect', name: 'Security posture, detection and response', weight: 25 }, { id: 'infra', name: 'Infrastructure, network and workload security', weight: 25 }] },
};

export function addSpecialtyQuestions(q) {

// ---------- TA-003: Terraform Associate ----------
q('tf003-01', 'iac', 'terraform', null, 'A team builds servers by clicking in a console, and nobody can rebuild the same setup twice. Which benefit of infrastructure as code helps most?',
  [['The setup is written in files that can be reviewed, versioned and applied again', 'Code describes the wanted state, so the same files rebuild the same setup and every change has a history.']],
  [['It makes every cloud provider use the same console', 'Infrastructure as code does not change provider consoles. It replaces clicking with files.'], ['It removes the need to test changes', 'Code still needs review and testing. It makes testing easier, not unnecessary.'], ['It stops people from changing resources by hand', 'Nothing stops a manual change. Terraform can only detect it later as drift.']]);
q('tf003-02', 'iac', 'terraform', 'lab6', 'Which statement best describes the difference between Terraform and a configuration management tool such as Ansible or Chef?',
  [['Terraform provisions and manages infrastructure, while configuration management mainly sets up software on machines that already exist', 'Terraform creates the networks, servers and services. Configuration management tools focus on what runs inside a server.']],
  [['Terraform can only configure software inside servers', 'That is the job configuration management tools are known for, not Terraform.'], ['Ansible keeps a state file and Terraform does not', 'It is the other way round: Terraform tracks resources in state.'], ['There is no difference, because both only work on AWS', 'Both work with many platforms, and they solve different problems.']]);
q('tf003-03', 'iac', 'terraform', null, 'A company runs AWS, Azure and Google Cloud and wants one workflow and one language for all three. Why does Terraform fit?',
  [['It is cloud agnostic and talks to each provider through a provider plugin, with the same workflow', 'One configuration language and the same init, plan and apply workflow work across providers.']],
  [['It converts CloudFormation templates into Azure templates', 'Terraform does not translate one vendor template language into another.'], ['It only works with HashiCorp clouds', 'Terraform works with many providers, including all the large clouds.'], ['Each cloud needs its own fork of Terraform', 'The same Terraform binary works with every provider plugin.']]);
q('tf003-04', 'iac', 'terraform', 'lab1', 'Which TWO are advantages of a declarative tool like Terraform over a shell script full of CLI create commands?',
  [['You describe the end state, and Terraform works out which changes are needed', 'Declarative means you write what you want, not every step to get there.'], ['Running it again when nothing changed makes no changes', 'Terraform compares configuration with state and the real resources, so it is safe to run again.']],
  [['It runs every command again and creates duplicates each time', 'A create script can fail or duplicate resources when run twice. Terraform does not.'], ['It must be written in the language of each cloud vendor', 'Terraform uses its own language, HCL, for every provider.']]);
q('tf003-05', 'basics', 'terraform', 'lab1', 'What does a provider do in Terraform?',
  [['It is a plugin that knows how to talk to the API of one platform, such as AWS or Azure', 'Providers translate resource blocks into API calls for the platform they support.']],
  [['It stores the state file in the cloud', 'That is the job of a backend, not a provider.'], ['It is the account that pays for the resources', 'Billing accounts are not providers in Terraform.'], ['It runs terraform apply on a schedule', 'Scheduling runs is not what a provider does.']]);
q('tf003-06', 'basics', 'terraform', 'lab1', 'A configuration needs the AWS provider version 5.x and nothing newer. Which version constraint says that?',
  [['version = "~> 5.0"', 'The pessimistic constraint ~> 5.0 allows 5.x releases but not 6.0 or later.']],
  [['version = ">= 5.0"', 'This allows 6.0 and every later major version too.'], ['version = "< 5.0"', 'This allows only versions older than 5.0.'], ['version = "!= 5.0"', 'This allows every version except 5.0, including newer major versions.']]);
q('tf003-07', 'basics', 'terraform', null, 'Where does terraform init download providers from by default, and where does it put them?',
  [['From the public Terraform Registry, into the .terraform directory of the working folder', 'Init finds the required providers, downloads them and records the chosen versions in the dependency lock file.']],
  [['From the state file, into the home directory', 'State does not hold provider plugins.'], ['From the operating system package manager, into /usr/bin', 'Terraform manages its own plugins and does not use the system package manager.'], ['From the .tfvars file, into memory only', 'Variable files hold values, not plugins, and plugins are stored on disk.']]);
q('tf003-08', 'basics', 'terraform', null, 'What is the dependency lock file .terraform.lock.hcl for?',
  [['It records the exact provider versions and checksums chosen, so later runs use the same ones', 'The lock file keeps provider selection repeatable across machines and runs.']],
  [['It locks the state so two people cannot apply at once', 'That is state locking, which a backend provides.'], ['It stores the values of sensitive variables', 'Variable values are not written to the lock file.'], ['It lists the resources that must not be destroyed', 'Terraform has lifecycle rules for that, not the lock file.']]);
q('tf003-09', 'workflow', 'terraform', 'lab1', 'Put the core workflow in order for a new configuration.',
  [['terraform init, terraform plan, terraform apply', 'Init prepares the folder and providers, plan shows the changes, and apply makes them.']],
  [['terraform apply, terraform init, terraform plan', 'Apply cannot run before the folder is initialized.'], ['terraform plan, terraform destroy, terraform init', 'Destroy removes resources, and init comes first.'], ['terraform validate, terraform destroy, terraform apply', 'Destroy is not part of building new infrastructure.']]);
q('tf003-10', 'workflow', 'terraform', 'lab6', 'Someone changed a security group by hand in the console. Which command shows that the real resource no longer matches the state?',
  [['terraform plan', 'Plan refreshes what it knows about real resources and shows the difference as drift, with the changes needed to match the configuration.']],
  [['terraform fmt', 'Fmt only rewrites files into the standard style.'], ['terraform init', 'Init downloads providers and sets up the backend. It does not compare resources.'], ['terraform output', 'Output prints values saved in state. It does not look for drift.']]);
q('tf003-11', 'workflow', 'terraform', 'lab6', 'What does terraform destroy do?',
  [['It removes all remote objects that this configuration manages, after showing a plan of the removal', 'Destroy is the reverse of apply for the resources tracked in this state.']],
  [['It deletes the configuration files from disk', 'Destroy deletes infrastructure, not your .tf files.'], ['It removes only the state file and leaves the resources', 'That would leave resources running but unmanaged. Destroy removes the resources.'], ['It uninstalls the provider plugins', 'Plugins stay in the .terraform directory.']]);
q('tf003-12', 'workflow', 'terraform', null, 'A pipeline must fail when a configuration file is not valid, before any credentials are used. Which command checks syntax and internal consistency without calling provider APIs?',
  [['terraform validate', 'Validate checks the configuration itself and does not need access to remote services.']],
  [['terraform apply', 'Apply changes real infrastructure.'], ['terraform refresh', 'Refresh reads real resources through the provider APIs.'], ['terraform import', 'Import brings an existing resource into state.']]);
q('tf003-13', 'config', 'terraform', 'lab1', 'A module needs the VPC ID created by another resource. How should the configuration refer to it?',
  [['aws_vpc.main.id', 'A reference to another resource attribute lets Terraform learn the dependency and create the VPC first.']],
  [['A copy of the ID typed in after the first apply', 'Hard-coding works once, but Terraform cannot see the dependency and the value goes stale.'], ['vpc.main.id without the resource type', 'A managed resource is referenced by type and name, such as aws_vpc.main.'], ['The name of the state file', 'The state file name is not a resource reference.']]);
q('tf003-14', 'config', 'terraform', null, 'You need one aws_subnet for each CIDR in a list, and removing one CIDR must not renumber the others. Which meta-argument fits?',
  [['for_each = toset(var.cidrs)', 'for_each keys each instance by its value, so removing one value removes only that subnet.']],
  [['count = length(var.cidrs)', 'Count keys instances by number, so removing an item in the middle shifts and recreates the ones after it.'], ['depends_on = var.cidrs', 'depends_on sets an order. It does not create copies.'], ['lifecycle { create_before_destroy = true }', 'This changes replacement order, not how many copies are made.']]);
q('tf003-15', 'config', 'terraform', null, 'A database password is passed in as a variable. How do you stop Terraform from printing it in plan and apply output?',
  [['Mark the variable with sensitive = true', 'Sensitive values are hidden in CLI output, and outputs that use them must be marked sensitive too.']],
  [['Mark the variable with nullable = false', 'Nullable only controls whether null is accepted.'], ['Put the password in a local value', 'A local does not hide anything by itself.'], ['Write the password in the resource name', 'That would show it even more clearly.']]);
q('tf003-16', 'config', 'terraform', null, 'Which block type lets a configuration look up an existing VPC that Terraform does not manage?',
  [['A data block', 'Data sources read information about existing objects without managing them.']],
  [['A resource block', 'A resource block manages an object and would try to create it.'], ['An output block', 'Outputs publish values from this configuration.'], ['A provider block', 'A provider block configures a plugin, not a lookup.']]);
q('tf003-17', 'config', 'terraform', null, 'A team wants the same configuration to build dev and prod with different instance sizes. What is the usual way?',
  [['Declare an input variable for the size and give each environment its own value, for example in a .tfvars file', 'Variables let one configuration take different values per environment.']],
  [['Copy the configuration into two folders and edit the size', 'Copies drift apart over time and double the maintenance.'], ['Change the size by hand after every apply', 'Manual changes are drift and are undone by the next apply.'], ['Use terraform fmt to set the size', 'Fmt only changes formatting.']]);
q('tf003-18', 'modules', 'terraform', null, 'What is a Terraform module?',
  [['A folder of .tf files that is used together, and every configuration is a module', 'Modules group resources. The folder where you run Terraform is the root module, and it can call child modules.']],
  [['A provider plugin stored in the registry', 'Providers are plugins, not modules.'], ['A saved plan file', 'A plan file is the output of terraform plan.'], ['A backend configuration', 'A backend decides where state is stored.']]);
q('tf003-19', 'modules', 'terraform', null, 'A child module creates a load balancer. The root module needs its DNS name. How does the root module get it?',
  [['The child module declares an output, and the root reads module.<name>.<output>', 'Outputs are how a module returns values to its caller.']],
  [['The root module reads the child module state file directly', 'Modules share values through outputs, not by reading files.'], ['The child module writes the name into a variable of the root', 'Variables pass values into a module, not out of it.'], ['The root module runs terraform output inside the child folder', 'Child modules are not separate folders that you run.']]);
q('tf003-20', 'modules', 'terraform', null, 'Which source points to a module in the public Terraform Registry?',
  [['source = "terraform-aws-modules/vpc/aws"', 'Registry modules use the form <namespace>/<name>/<provider>, often with a version argument.']],
  [['source = "./modules/vpc"', 'A path starting with ./ is a local module.'], ['source = "git::https://example.com/vpc.git"', 'This is a Git source, not the registry.'], ['source = "s3::https://s3.amazonaws.com/bucket/vpc.zip"', 'This is an S3 bucket source.']]);
q('tf003-21', 'state', 'terraform', 'lab6', 'Why does Terraform keep a state file?',
  [['To map the resources in the configuration to real objects and remember their attributes', 'State lets Terraform know what it manages, detect changes and plan updates or deletes.']],
  [['To store the provider plugins', 'Plugins are stored in the .terraform directory.'], ['To keep a log of every command a user typed', 'State is not a command history.'], ['To hold the credentials for the cloud', 'Credentials come from the environment or provider settings, and should not be put in state on purpose.']]);
q('tf003-22', 'state', 'terraform', null, 'Several engineers run Terraform against the same infrastructure. Which backend feature stops two applies from writing state at the same time?',
  [['State locking', 'A backend that supports locking lets only one operation write the state at a time.']],
  [['State encryption at rest', 'Encryption protects the data but does not stop concurrent writes.'], ['terraform fmt', 'Fmt only formats files.'], ['Provider version constraints', 'Constraints pick plugin versions and do nothing about locking.']]);
q('tf003-23', 'state', 'terraform', null, 'A bucket was created by hand and must now be managed by Terraform, without recreating it. What do you do?',
  [['Write a resource block for it and run terraform import, or use an import block', 'Import links the existing object to a resource address in state.']],
  [['Run terraform apply and let it create a second bucket', 'That creates a new bucket instead of adopting the old one.'], ['Run terraform destroy first', 'Destroy removes managed resources and does not adopt anything.'], ['Copy the bucket name into the lock file', 'The lock file holds provider versions, not resources.']]);
q('tf003-24', 'maintain', 'terraform', null, 'Which TWO are features of HCP Terraform (formerly Terraform Cloud)?',
  [['Remote runs and shared remote state for a team', 'HCP Terraform runs plans and applies remotely and stores state for the organization.'], ['Private module registry and policy checks before apply', 'Teams can share private modules and enforce rules with policy as code.']],
  [['It replaces the need for providers', 'HCP Terraform still uses providers to talk to platforms.'], ['It only works on a laptop with local state', 'It is a remote service built for teams.']]);

// ---------- SOA-C03: CloudOps Engineer Associate ----------
q('soa-01', 'monitor', 'wellarch', 'lab5', 'An operations team wants an email when the average CPU of a production instance stays above 80% for 10 minutes. What should they create?',
  [['A CloudWatch alarm on the CPUUtilization metric that notifies an SNS topic', 'Alarms watch a metric over a period and send the alarm action to SNS, which can email subscribers.']],
  [['A CloudTrail trail that logs CPU usage', 'CloudTrail records API calls, not performance metrics.'], ['An AWS Config rule for instance types', 'Config checks configuration compliance, not live CPU load.'], ['A VPC flow log on the subnet', 'Flow logs record network traffic metadata, not CPU.']]);
q('soa-02', 'monitor', 'wellarch', 'lab5', 'Application logs are in CloudWatch Logs, and the team wants to count how often the word ERROR appears and graph it. What is the simplest way?',
  [['Create a metric filter on the log group that turns matching lines into a CloudWatch metric', 'Metric filters search log events for a pattern and publish the count as a metric you can alarm on.']],
  [['Turn on S3 versioning for the log bucket', 'Versioning keeps file copies and does not count log lines.'], ['Add a route to the internet gateway', 'Routing has nothing to do with log analysis.'], ['Create an IAM user for each server', 'Users do not count errors in logs.']]);
q('soa-03', 'monitor', 'wellarch', null, 'Memory use and disk space inside an EC2 instance do not appear in CloudWatch by default. What collects them?',
  [['The CloudWatch agent installed on the instance', 'The agent publishes guest operating system metrics such as memory and disk use.']],
  [['AWS CloudTrail', 'CloudTrail records API activity.'], ['Amazon Route 53 health checks', 'Health checks test endpoints from outside.'], ['AWS Trusted Advisor', 'Trusted Advisor gives account recommendations, not per-instance memory metrics.']]);
q('soa-04', 'monitor', 'wellarch', null, 'A team wants one dashboard that shows metrics and alarms from several AWS accounts and Regions. Which feature fits?',
  [['CloudWatch cross-account observability with a monitoring account', 'A monitoring account can view metrics, logs and traces shared by source accounts.']],
  [['A separate NAT gateway in each account', 'NAT gateways give outbound internet access.'], ['S3 Transfer Acceleration', 'That speeds up uploads to a bucket.'], ['An EC2 placement group', 'Placement groups control how instances sit on hardware.']]);
q('soa-05', 'monitor', 'wellarch', null, 'Users report slow pages. The team needs to see which downstream service call adds the delay in a request. Which service is built for this?',
  [['AWS X-Ray or CloudWatch Application Signals traces', 'Traces follow one request across services and show where the time is spent.']],
  [['AWS Budgets', 'Budgets track spending.'], ['Amazon Macie', 'Macie finds sensitive data in S3.'], ['AWS Artifact', 'Artifact provides compliance reports.']]);
q('soa-06', 'reliability', 'dr', 'lab7', 'An Auto Scaling group keeps replacing instances that are actually healthy, because the load balancer marks them unhealthy too early. What should you check first?',
  [['The target group health check path, thresholds and the health check grace period', 'If the grace period is too short or the health check is wrong, healthy instances are replaced again and again.']],
  [['The S3 bucket policy of the log archive', 'Bucket policies do not affect instance health checks.'], ['The account alias', 'The alias is only a friendly name.'], ['The key pair name', 'Key pairs are for SSH login.']]);
q('soa-07', 'reliability', 'dr', null, 'A company needs nightly backups of EC2, EBS, RDS and DynamoDB with one backup plan and cross-Region copies. Which service fits?',
  [['AWS Backup', 'AWS Backup manages backup plans, retention and copies across Regions for many services.']],
  [['Amazon CloudFront', 'CloudFront is a content delivery network.'], ['AWS Systems Manager Session Manager', 'Session Manager gives shell access without SSH.'], ['Amazon SQS', 'SQS is a message queue.']]);
q('soa-08', 'reliability', 'dr', 'lab7', 'A web tier must grow when load rises and shrink when load falls, and always keep at least two instances. Which Auto Scaling settings do this?',
  [['Minimum capacity 2 with a target tracking scaling policy', 'The minimum keeps two instances, and target tracking adds or removes instances to hold a metric such as CPU at a target.']],
  [['Minimum capacity 0 with no scaling policy', 'The group could shrink to zero and would not react to load.'], ['A scheduled stop of all instances at night', 'That removes capacity instead of following load.'], ['A larger instance type only', 'A fixed bigger instance does not grow and shrink with demand.']]);
q('soa-09', 'reliability', 'dr', null, 'An RDS database must keep serving reads and writes quickly after the primary fails, with automatic failover in another Availability Zone. What should be enabled?',
  [['Multi-AZ deployment', 'Multi-AZ keeps a standby in another zone and fails over to it automatically.']],
  [['A read replica used only for reporting', 'Read replicas help read scaling. A Multi-AZ standby is the feature built for automatic failover.'], ['Automated snapshots only', 'Restoring a snapshot takes much longer than a failover.'], ['Deletion protection', 'Deletion protection stops accidental deletes, not failures.']]);
q('soa-10', 'reliability', 'dr', null, 'After a scaling event, new instances receive traffic before the application has finished starting. What fixes this?',
  [['Add a warm-up time or use an Elastic Load Balancing health check with a longer grace period', 'Warm-up and grace periods keep new instances out of the traffic or scaling metrics until they are ready.']],
  [['Turn off health checks', 'Without health checks, broken instances would also get traffic.'], ['Delete the launch template', 'The group needs a launch template to start instances.'], ['Move the instances to one Availability Zone', 'That lowers availability and does not fix startup timing.']]);
q('soa-11', 'deploy', 'wellarch', 'lab6', 'A stack update failed and CloudFormation stopped in UPDATE_ROLLBACK_FAILED. What is the usual next step after fixing the cause?',
  [['Continue the update rollback, and skip resources that cannot be rolled back if needed', 'ContinueUpdateRollback retries the rollback and can skip resources that keep failing.']],
  [['Delete the state file', 'CloudFormation does not use a Terraform state file.'], ['Create a new VPC', 'A new network does not repair a failed stack rollback.'], ['Run terraform apply', 'Terraform does not manage CloudFormation stack rollbacks.']]);
q('soa-12', 'deploy', 'wellarch', 'lab6', 'Before a risky CloudFormation change, the team wants to see which resources would be added, changed or replaced. What should they create?',
  [['A change set', 'A change set shows the planned changes before the stack is updated.']],
  [['A drift detection report only', 'Drift detection compares the stack with real resources, not with a new template.'], ['A new key pair', 'Key pairs do not preview stack changes.'], ['An S3 lifecycle rule', 'Lifecycle rules move or delete objects.']]);
q('soa-13', 'deploy', 'wellarch', null, 'Operations must run the same patch and command tasks on hundreds of EC2 instances without SSH. Which service fits?',
  [['AWS Systems Manager Run Command and Patch Manager', 'Systems Manager runs commands and patches through the agent, with no inbound SSH needed.']],
  [['Amazon Athena', 'Athena queries data in S3 with SQL.'], ['AWS Glue', 'Glue is a data integration service.'], ['Amazon Lightsail DNS', 'DNS hosting does not patch servers.']]);
q('soa-14', 'deploy', 'wellarch', null, 'A deployment must send new versions to 10% of instances at a time and stop if alarms fire. Which service supports this?',
  [['AWS CodeDeploy with a deployment configuration and automatic rollback on alarms', 'CodeDeploy rolls out in steps and can roll back when CloudWatch alarms trigger.']],
  [['Amazon Route 53 Resolver', 'Resolver handles DNS forwarding.'], ['AWS Snowball', 'Snowball moves large amounts of data physically.'], ['Amazon EFS', 'EFS is shared file storage.']]);
q('soa-15', 'deploy', 'wellarch', 'lab6', 'Terraform plan shows that a resource will be changed, although nobody edited the code. What is the most likely cause?',
  [['Someone changed the resource outside Terraform, so the plan brings it back to the configuration', 'This is drift. The next apply makes the real resource match the code again.']],
  [['The provider was downloaded twice', 'Downloading a provider does not change resources.'], ['The output values were renamed', 'Renaming an output does not change the resource itself.'], ['The state file is stored locally', 'Where state is stored does not cause a resource change by itself.']]);
q('soa-16', 'security', 'security', 'lab4', 'An auditor asks for a record of every API call made in the account, including who made it. Which service provides this?',
  [['AWS CloudTrail', 'CloudTrail records API activity with the identity, time and source of each call.']],
  [['Amazon CloudWatch metrics', 'Metrics show numbers over time, not who called which API.'], ['AWS Shield', 'Shield protects against DDoS attacks.'], ['Amazon Inspector', 'Inspector scans workloads for vulnerabilities.']]);
q('soa-17', 'security', 'security', null, 'A company wants to know when an S3 bucket becomes public, and to keep a history of configuration changes. Which service fits?',
  [['AWS Config', 'Config records configuration changes and evaluates rules such as s3-bucket-public-read-prohibited.']],
  [['Amazon SQS', 'SQS queues messages.'], ['AWS DataSync', 'DataSync moves data between storage systems.'], ['Amazon Polly', 'Polly turns text into speech.']]);
q('soa-18', 'security', 'security', null, 'Instances must get database passwords at run time, and the passwords must rotate automatically. Where should the passwords be kept?',
  [['AWS Secrets Manager', 'Secrets Manager stores secrets, controls access with IAM and can rotate them automatically.']],
  [['In the AMI as plain text', 'Anyone who can launch or copy the image could read them, and rotation is hard.'], ['In EC2 tags', 'Tags are visible to anyone who can describe instances.'], ['In a public S3 bucket', 'That exposes the passwords to everyone.']]);
q('soa-19', 'security', 'security', 'lab4', 'An application on EC2 needs to read from one S3 bucket. What is the safest way to give it credentials?',
  [['Attach an IAM role to the instance through an instance profile, with a policy for that bucket only', 'The role gives temporary credentials automatically, and the policy limits access to the one bucket.']],
  [['Put an IAM user access key in the application code', 'Long-term keys in code can leak and must be rotated by hand.'], ['Make the bucket public', 'That lets anyone read the data.'], ['Give the instance administrator access', 'That is far more access than the application needs.']]);
q('soa-20', 'network', 'network', 'lab7', 'A website name does not resolve after a DNS change. The record in the hosted zone points to an old load balancer. What should be checked?',
  [['The alias or CNAME record in the Route 53 hosted zone, and the TTL of cached answers', 'The record must point to the current load balancer, and resolvers may cache the old answer until the TTL ends.']],
  [['The EBS volume type', 'Disk types do not affect DNS answers.'], ['The IAM password policy', 'Password rules do not change DNS records.'], ['The CloudWatch log retention', 'Log retention does not affect name resolution.']]);
q('soa-21', 'network', 'network', 'lab7', 'An Application Load Balancer returns HTTP 502 errors. The targets are healthy. What is a likely cause?',
  [['The target closed the connection or sent a response the load balancer could not parse', 'A 502 from an ALB often means the target reset the connection or returned a malformed response.']],
  [['The hosted zone is private', 'A private zone affects who can resolve names, not how targets answer.'], ['The bucket has versioning on', 'Versioning is unrelated to load balancer errors.'], ['The alarm has no SNS topic', 'Alarm actions do not cause 502 errors.']]);
q('soa-22', 'network', 'network', 'lab9', 'Instances in a private subnet suddenly cannot reach the internet for updates. They used a NAT gateway. What should you check?',
  [['The private route table still sends 0.0.0.0/0 to a working NAT gateway, and the NAT gateway subnet has a route to an internet gateway', 'Private instances reach the internet through the NAT gateway, which itself needs a public route.']],
  [['The instance key pair', 'SSH keys do not route traffic.'], ['The CloudWatch dashboard layout', 'Dashboards do not affect routing.'], ['The S3 storage class', 'Storage classes do not affect outbound internet access.']]);
q('soa-23', 'network', 'network', 'lab3', 'A server can be reached on port 443 but not on port 22 from the office range. The route table is correct. What is the most likely cause?',
  [['The security group or network ACL does not allow port 22 from the office range', 'Security groups and network ACLs decide which ports and sources are allowed.']],
  [['The instance has too little memory', 'Memory does not block a port.'], ['The AMI is too old', 'The image age does not block SSH by itself.'], ['CloudTrail is turned off', 'CloudTrail logging does not allow or block traffic.']]);
q('soa-24', 'monitor', 'wellarch', null, 'Which TWO help a team find and fix an unhealthy instance automatically?',
  [['A CloudWatch alarm that runs an EC2 recover or reboot action', 'Alarm actions can recover or reboot an instance when a status check fails.'], ['An Auto Scaling group with ELB health checks that replaces unhealthy instances', 'With ELB health checks, the group replaces instances the load balancer finds unhealthy.']],
  [['A billing alarm in Cost Explorer', 'Billing alarms warn about cost, not instance health.'], ['An S3 inventory report', 'Inventory lists objects in buckets.']]);

// ---------- ANS-C01: Advanced Networking Specialty ----------
q('ans-01', 'design', 'network', 'lab11', 'A company has 40 VPCs that must all reach each other and the on-premises data center. VPC peering became hard to manage. What should they use?',
  [['AWS Transit Gateway', 'Transit Gateway is a hub that connects many VPCs and VPN or Direct Connect links, and route tables control which attachments can talk.']],
  [['One internet gateway per VPC', 'Internet gateways reach the internet, not private networks, and traffic would leave AWS.'], ['More VPC peering connections', 'Peering is not transitive and grows quickly with every new VPC.'], ['A larger CIDR in each VPC', 'Bigger ranges do not connect networks.']]);
q('ans-02', 'design', 'network', 'lab11', 'Two VPCs are peered, and a third VPC is peered with the second. Why can the first VPC not reach the third through the second?',
  [['VPC peering is not transitive', 'Traffic cannot pass through a peered VPC to reach another network. Each pair needs its own peering, or a transit hub.']],
  [['Peering only works across Regions', 'Peering works in the same Region and across Regions.'], ['The third VPC must use IPv6', 'The address family is not the reason.'], ['Peering requires a public subnet', 'Peering uses private routes and does not need public subnets.']]);
q('ans-03', 'design', 'network', 'lab11', 'Two VPCs that must be peered both use 10.0.0.0/16. What is the problem?',
  [['Overlapping CIDR ranges cannot be routed across a peering connection', 'Routing needs distinct destinations, so overlapping ranges must be changed or reached through NAT or PrivateLink.']],
  [['Peering needs ranges larger than /16', 'The prefix length is not the issue. The overlap is.'], ['Both VPCs must be in different accounts', 'Peering works in the same account or across accounts.'], ['The VPCs need the same DNS name', 'DNS names do not decide whether peering works.']]);
q('ans-04', 'design', 'network', null, 'A company needs a private, dedicated connection from its data center to AWS with consistent bandwidth. Which service fits?',
  [['AWS Direct Connect', 'Direct Connect is a dedicated private connection that does not use the public internet.']],
  [['An internet gateway', 'An internet gateway connects a VPC to the public internet.'], ['Amazon CloudFront', 'CloudFront caches content at edge locations.'], ['AWS Client VPN for one laptop', 'Client VPN is for individual remote users over the internet.']]);
q('ans-05', 'design', 'network', null, 'A hybrid design uses Direct Connect as the main path and a Site-to-Site VPN as backup. Which routing setup prefers Direct Connect?',
  [['BGP with the Direct Connect routes preferred, for example by more specific prefixes or local preference on the customer side', 'BGP attributes and prefix length decide which path is chosen, so the VPN is used only when Direct Connect fails.']],
  [['Static routes that point only to the internet gateway', 'That sends traffic to the internet, not to the private links.'], ['Turning off BGP on both links', 'Without BGP, dynamic failover between the links is harder to control.'], ['A network ACL that blocks the VPN', 'Blocking the backup link removes the backup.']]);
q('ans-06', 'design', 'network', null, 'Many VPCs need to share one set of Route 53 Resolver rules for on-premises domains. What should be used?',
  [['Route 53 Resolver forwarding rules shared with AWS RAM', 'Shared Resolver rules let many VPCs forward the same domains to on-premises DNS servers.']],
  [['A public hosted zone for every VPC', 'Public zones answer internet queries and do not forward to on-premises servers.'], ['An S3 gateway endpoint', 'That endpoint is for S3 traffic.'], ['A larger DHCP lease time', 'Lease times do not share DNS rules.']]);
q('ans-07', 'design', 'network', null, 'On-premises servers must resolve private names in a VPC, and VPC instances must resolve on-premises names. Which Route 53 Resolver endpoints are needed?',
  [['An inbound endpoint for queries from on-premises, and an outbound endpoint with forwarding rules for queries to on-premises', 'Inbound endpoints receive queries from outside the VPC, and outbound endpoints send queries to other DNS servers.']],
  [['Only a public hosted zone', 'A public zone does not answer private names for on-premises servers.'], ['Two internet gateways', 'Internet gateways do not forward DNS.'], ['An outbound endpoint only, for both directions', 'An outbound endpoint does not receive queries from on-premises.']]);
q('ans-08', 'implement', 'network', null, 'A Site-to-Site VPN tunnel keeps going down. Which TWO are common things to check?',
  [['The IKE and IPsec settings, such as pre-shared key, encryption and lifetime, match on both sides', 'Mismatched tunnel settings stop the tunnel from coming up or keep it flapping.'], ['The customer gateway device allows UDP 500 and UDP 4500, and ESP', 'IKE and NAT traversal use these ports, and IPsec uses ESP.']],
  [['The S3 bucket versioning state', 'Versioning has nothing to do with VPN tunnels.'], ['The EC2 instance type of the bastion host', 'The bastion size does not control the VPN tunnel.']]);
q('ans-09', 'implement', 'network', null, 'Private instances must reach S3 without going through the internet or a NAT gateway. What should be added?',
  [['A gateway VPC endpoint for S3, with the prefix list added to the route tables', 'A gateway endpoint sends S3 traffic over the AWS network through a route table entry.']],
  [['An internet gateway route in the private route table', 'That would send traffic to the internet, and private instances have no public IP.'], ['A public IP on each instance', 'Public IPs expose the instances and still use the internet.'], ['A CloudFront distribution', 'CloudFront serves content to viewers, not private S3 access from a VPC.']]);
q('ans-10', 'implement', 'network', 'lab8', 'Which statement about interface VPC endpoints (AWS PrivateLink) is true?',
  [['They create elastic network interfaces with private IP addresses in your subnets, protected by security groups', 'Interface endpoints put private addresses in the subnet, and security groups control who can use them.']],
  [['They are added only as route table prefix lists, like gateway endpoints', 'That describes gateway endpoints for S3 and DynamoDB.'], ['They require the instances to have public IP addresses', 'PrivateLink keeps traffic on private addresses.'], ['They work only for S3', 'Interface endpoints support many AWS services and partner services.']]);
q('ans-11', 'implement', 'network', null, 'A company wants its service in one VPC to be reached privately by consumer VPCs that may have overlapping CIDR ranges. What fits?',
  [['An endpoint service with AWS PrivateLink, placed behind a Network Load Balancer', 'PrivateLink exposes a service through endpoints, and overlapping ranges are not a problem because consumers connect to a local endpoint address.']],
  [['VPC peering between every consumer and the service VPC', 'Peering cannot route overlapping CIDR ranges.'], ['A public Application Load Balancer', 'That exposes the service to the internet.'], ['A larger CIDR for the consumer VPCs', 'Resizing does not remove an overlap that already exists.']]);
q('ans-12', 'implement', 'network', null, 'A Transit Gateway must keep production VPCs from reaching development VPCs, while both reach the shared services VPC. How?',
  [['Use separate Transit Gateway route tables and associate each attachment with the right one', 'Transit Gateway route tables decide which attachments learn which routes, so segmentation is done by association and propagation.']],
  [['Give every VPC the same CIDR', 'Overlapping ranges break routing.'], ['Delete the shared services VPC', 'That removes the network both need.'], ['Turn on S3 Block Public Access', 'That setting protects buckets, not Transit Gateway routing.']]);
q('ans-13', 'implement', 'network', null, 'An IPv6 workload in a subnet must start connections to the internet, but the internet must not start connections to it. What should be used?',
  [['An egress-only internet gateway', 'It allows outbound IPv6 traffic and blocks inbound connections, like NAT for IPv6.']],
  [['A NAT gateway', 'NAT gateways are for IPv4.'], ['An internet gateway only', 'An internet gateway allows inbound IPv6 connections if security rules permit them.'], ['A virtual private gateway', 'That is used for VPN connections.']]);
q('ans-14', 'operate', 'network', null, 'A network team wants to see accepted and rejected traffic for a VPC, including source, destination and port. What should they enable?',
  [['VPC Flow Logs', 'Flow logs record metadata about IP traffic to and from network interfaces.']],
  [['AWS CloudTrail data events only', 'CloudTrail records API calls, not packet flows.'], ['Amazon GuardDuty only', 'GuardDuty finds threats but does not give a full traffic record.'], ['S3 server access logs', 'Those logs record requests to buckets.']]);
q('ans-15', 'operate', 'network', null, 'Two servers cannot connect, and the team wants AWS to test the path between them, including security groups and routes, without sending real traffic. Which tool fits?',
  [['VPC Reachability Analyzer', 'It analyses the configuration of the path between a source and destination and reports where it is blocked.']],
  [['AWS Cost Explorer', 'Cost Explorer shows spending.'], ['Amazon Macie', 'Macie finds sensitive data.'], ['AWS Artifact', 'Artifact offers compliance documents.']]);
q('ans-16', 'operate', 'network', null, 'A Direct Connect connection shows high packet loss. Which CloudWatch metrics help confirm the problem on the connection?',
  [['ConnectionErrorCount, and the light level metrics such as ConnectionLightLevelRx and ConnectionLightLevelTx', 'These metrics show errors and optical signal levels on a Direct Connect connection.']],
  [['S3 BucketSizeBytes', 'That metric is about stored data.'], ['Lambda ConcurrentExecutions', 'That metric is about function concurrency.'], ['DynamoDB ConsumedReadCapacityUnits', 'That metric is about table reads.']]);
q('ans-17', 'operate', 'network', null, 'Route 53 must send users to the healthy Region and away from a Region that fails health checks. Which routing policy fits?',
  [['Failover routing with health checks', 'Failover routing sends traffic to the primary while it is healthy and to the secondary when it is not.']],
  [['Simple routing with one record', 'Simple routing returns one answer and does not fail over.'], ['A private hosted zone only', 'A private zone controls where names resolve, not failover between Regions.'], ['Geolocation routing without health checks', 'Geolocation sends users by location and does not move them when a Region fails.']]);
q('ans-18', 'operate', 'network', null, 'A team wants to capture full packets from an EC2 network interface for a short investigation. Which feature fits?',
  [['VPC Traffic Mirroring', 'Traffic Mirroring copies packets from a network interface to a monitoring target.']],
  [['VPC Flow Logs', 'Flow logs record metadata, not full packets.'], ['AWS Config', 'Config records resource configuration.'], ['Route 53 query logging', 'Query logs record DNS questions.']]);
q('ans-19', 'security', 'security', 'lab3', 'Which statement about network ACLs is correct?',
  [['They are stateless, apply to a subnet, and evaluate numbered rules in order, including deny rules', 'Return traffic must be allowed separately because network ACLs are stateless, and they can explicitly deny.']],
  [['They are stateful and apply to one network interface', 'That describes security groups.'], ['They can only allow traffic, never deny', 'Network ACLs support both allow and deny rules.'], ['They replace route tables', 'Route tables still decide where traffic goes.']]);
q('ans-20', 'security', 'security', null, 'A public web application must be protected from SQL injection and cross-site scripting. Which service fits?',
  [['AWS WAF on the Application Load Balancer or CloudFront distribution', 'AWS WAF inspects web requests and can block common web exploits with managed or custom rules.']],
  [['AWS Shield Standard only', 'Shield protects against DDoS attacks at the network and transport layers, not application exploits.'], ['Amazon GuardDuty', 'GuardDuty detects suspicious activity but does not filter web requests.'], ['VPC Flow Logs', 'Flow logs record traffic but do not block requests.']]);
q('ans-21', 'security', 'security', null, 'All traffic between VPCs and the internet must pass through inspection firewalls in a central VPC. Which design fits?',
  [['An inspection VPC with AWS Network Firewall or firewall appliances, and Transit Gateway route tables that steer traffic through it', 'Central inspection routes east-west and north-south traffic through the firewall before it reaches its destination.']],
  [['A security group on one instance', 'One security group cannot inspect traffic between all VPCs.'], ['S3 Block Public Access', 'That protects buckets only.'], ['A public hosted zone', 'DNS does not inspect traffic.']]);
q('ans-22', 'security', 'security', null, 'A company wants AWS Organizations to manage WAF rules and Shield Advanced protection across all member accounts. Which service does this?',
  [['AWS Firewall Manager', 'Firewall Manager applies WAF, Shield Advanced, security group and Network Firewall policies across accounts in an organization.']],
  [['AWS Secrets Manager', 'Secrets Manager stores secrets.'], ['Amazon Inspector', 'Inspector scans for vulnerabilities.'], ['AWS Systems Manager Parameter Store', 'Parameter Store holds configuration values.']]);
q('ans-23', 'security', 'security', 'lab9', 'A database subnet must never accept connections from the internet, even if someone adds a route by mistake. Which control adds a subnet-level deny?',
  [['A network ACL rule that denies inbound traffic from 0.0.0.0/0 on the database port, placed before any allow rule', 'Network ACLs can deny, and rules are checked in number order, so the deny must come first.']],
  [['A security group with no outbound rules', 'Security groups are stateful and cannot explicitly deny.'], ['An IAM policy on the database user', 'IAM controls API access, not packets to the database port.'], ['A Route 53 health check', 'Health checks do not filter traffic.']]);
q('ans-24', 'design', 'network', null, 'Which TWO are good reasons to choose Direct Connect over a Site-to-Site VPN?',
  [['More consistent network performance, because the traffic does not cross the public internet', 'A dedicated connection avoids internet congestion and changing paths.'], ['Higher bandwidth options, such as 1 Gbps, 10 Gbps or 100 Gbps dedicated connections', 'Direct Connect offers dedicated high-bandwidth ports.']],
  [['It encrypts traffic by default', 'Direct Connect is private but not encrypted by default. A VPN or MACsec can add encryption.'], ['It can be set up in minutes over the internet', 'Direct Connect needs a physical cross-connect, which takes longer. A VPN is the quick option.']]);

// ---------- SCS-C02: Security Specialty ----------
q('scs-01', 'detect', 'security', null, 'GuardDuty reports that an EC2 instance is talking to a known command-and-control server. What is the best first containment step?',
  [['Isolate the instance by replacing its security groups with one that allows no traffic, and take a snapshot for investigation', 'Isolation stops the attacker while keeping the instance and its disk for evidence.']],
  [['Terminate the instance at once', 'Terminating destroys evidence that the investigation needs.'], ['Make the instance public so the team can watch it', 'That gives the attacker more room.'], ['Delete the GuardDuty finding', 'Removing the finding hides the problem and does nothing to the instance.']]);
q('scs-02', 'detect', 'security', null, 'A security team wants findings from GuardDuty, Inspector and Macie in one place, with a standard format. Which service does this?',
  [['AWS Security Hub', 'Security Hub collects and normalizes findings from AWS security services and partners.']],
  [['AWS Artifact', 'Artifact provides compliance reports.'], ['Amazon CloudFront', 'CloudFront is a content delivery network.'], ['AWS Budgets', 'Budgets track cost.']]);
q('scs-03', 'detect', 'security', null, 'After a compromised access key is found, the team must know which API calls were made with it. Where do they look?',
  [['CloudTrail event history or the trail logs, filtered by the access key ID', 'CloudTrail records each API call with the access key that signed it.']],
  [['VPC Flow Logs', 'Flow logs show network metadata, not API calls or keys.'], ['The EC2 instance metadata', 'Instance metadata does not list past API calls.'], ['S3 Storage Lens', 'Storage Lens shows storage usage and activity metrics.']]);
q('scs-04', 'logging', 'security', null, 'Logs must be kept so that nobody, including administrators, can delete or change them for one year. Which S3 feature helps?',
  [['S3 Object Lock in compliance mode', 'In compliance mode, objects cannot be overwritten or deleted until the retention period ends, not even by the root user.']],
  [['S3 Transfer Acceleration', 'That only speeds up transfers.'], ['S3 Intelligent-Tiering', 'That moves objects between storage classes to save cost.'], ['A lifecycle rule that deletes objects after 30 days', 'That removes logs early instead of protecting them.']]);
q('scs-05', 'logging', 'security', null, 'How can a company confirm that CloudTrail log files were not changed after delivery?',
  [['Turn on CloudTrail log file integrity validation', 'It creates digest files signed by CloudTrail so you can check whether logs were changed or deleted.']],
  [['Turn on S3 versioning only', 'Versioning keeps copies but does not prove that files were unchanged.'], ['Enable VPC Flow Logs', 'Flow logs do not validate CloudTrail files.'], ['Use a shorter log retention', 'Retention length does not prove integrity.']]);
q('scs-06', 'logging', 'security', 'lab5', 'A team wants an alert when the root user signs in. Which combination works?',
  [['A CloudTrail trail to CloudWatch Logs, a metric filter for root console sign-in, and a CloudWatch alarm', 'The metric filter counts root sign-in events in the trail, and the alarm sends the alert.']],
  [['An S3 lifecycle rule on the log bucket', 'Lifecycle rules do not detect sign-ins.'], ['A security group rule that blocks root', 'Security groups filter network traffic, not console sign-ins.'], ['An EC2 status check alarm', 'Status checks watch instance health.']]);
q('scs-07', 'logging', 'security', null, 'All accounts in an organization must send CloudTrail logs to one security account, and member accounts must not be able to turn the trail off. What should be used?',
  [['An organization trail created in the management account', 'An organization trail logs every account, and member accounts cannot change or stop it.']],
  [['A separate trail created by each member account', 'Member accounts could stop their own trails.'], ['VPC Flow Logs in the security account', 'Flow logs do not record API calls from other accounts.'], ['AWS Config rules only', 'Config tracks configuration, not every API call.']]);
q('scs-08', 'infra', 'security', 'lab3', 'A security group allows SSH from 0.0.0.0/0. What is the best fix?',
  [['Allow SSH only from the company address range, or use Systems Manager Session Manager with no inbound SSH', 'Limiting the source, or removing SSH entirely, closes the open door.']],
  [['Add a second rule that allows SSH from ::/0', 'That opens SSH to even more addresses.'], ['Move the instance to a public subnet', 'The subnet does not limit who can connect on port 22.'], ['Rename the security group', 'The name does not change the rules.']]);
q('scs-09', 'infra', 'security', null, 'Instances in private subnets must download patches, but must not be reachable from the internet. What should be used?',
  [['A NAT gateway in a public subnet, with the private route table sending 0.0.0.0/0 to it', 'A NAT gateway lets private instances start outbound connections while blocking connections started from the internet.']],
  [['A public IP address on each instance', 'Public IPs make the instances reachable if rules allow it.'], ['An internet gateway route in the private route table', 'Without public IPs the route does not work, and it is not the private design.'], ['A VPC peering connection to the internet', 'The internet is not a VPC that can be peered.']]);
q('scs-10', 'infra', 'security', null, 'A company wants to scan EC2 instances and container images for software vulnerabilities and unintended network exposure. Which service fits?',
  [['Amazon Inspector', 'Inspector scans workloads for vulnerabilities and exposure.']],
  [['Amazon Macie', 'Macie finds sensitive data in S3.'], ['AWS Shield', 'Shield protects against DDoS.'], ['AWS Artifact', 'Artifact provides compliance reports.']]);
q('scs-11', 'infra', 'security', null, 'Which TWO protect a web application at the edge against attacks?',
  [['AWS WAF rules on CloudFront or an Application Load Balancer', 'WAF filters web requests, including SQL injection and cross-site scripting.'], ['AWS Shield Advanced for DDoS protection and response support', 'Shield Advanced adds stronger DDoS detection and access to the response team.']],
  [['S3 Glacier Deep Archive', 'That is long-term storage.'], ['An IAM password policy', 'Password rules do not filter web traffic.']]);
q('scs-12', 'infra', 'network', 'lab8', 'Traffic from a VPC to S3 must stay on the AWS network and be limited to one bucket. What should be used?',
  [['A gateway VPC endpoint for S3 with an endpoint policy that allows only that bucket', 'The endpoint keeps traffic private, and its policy limits which buckets can be reached.']],
  [['A NAT gateway', 'A NAT gateway sends traffic out to the public S3 endpoint and does not limit buckets.'], ['An internet gateway', 'That uses the internet.'], ['A public bucket policy', 'That opens the bucket instead of limiting access.']]);
q('scs-13', 'iam', 'security', 'lab4', 'A developer may create IAM roles, but must never be able to give those roles more permissions than the developer has. What enforces this?',
  [['A permissions boundary on the roles the developer creates', 'A permissions boundary sets the most permissions an identity can have, even if its policies allow more.']],
  [['A longer password policy', 'Password rules do not limit role permissions.'], ['An S3 bucket policy', 'Bucket policies control access to a bucket, not what roles can be granted.'], ['CloudTrail log validation', 'Validation checks log integrity.']]);
q('scs-14', 'iam', 'security', null, 'An organization wants to block every account in one OU from leaving the approved Regions, even for administrators. What should be used?',
  [['A service control policy attached to the OU that denies actions outside those Regions', 'SCPs set the maximum permissions for accounts in the organization.']],
  [['An IAM policy on one user', 'That limits only that user.'], ['A security group', 'Security groups filter traffic, not API permissions.'], ['A resource tag', 'A tag alone does not deny anything.']]);
q('scs-15', 'iam', 'security', 'lab4', 'An application in another AWS account must access a role in your account. What must the role have?',
  [['A trust policy that allows the other account or its principal to call sts:AssumeRole', 'The trust policy decides who may assume the role, and the permissions policy decides what the role can do.']],
  [['A public IP address', 'Roles are not network objects.'], ['An S3 lifecycle rule', 'Lifecycle rules manage objects.'], ['A Route 53 record', 'DNS records do not grant role access.']]);
q('scs-16', 'iam', 'security', null, 'Which TWO are IAM best practices?',
  [['Require multi-factor authentication for privileged users, including the root user', 'MFA adds a second check if a password is stolen.'], ['Give permissions to roles and groups instead of long-term access keys wherever possible', 'Temporary role credentials and group permissions are easier to control and rotate.']],
  [['Share one IAM user between the whole team', 'Shared users hide who did what and make removal hard.'], ['Create access keys for the root user', 'Root access keys are strongly discouraged.']]);
q('scs-17', 'data', 'security', null, 'A bucket must reject any upload that does not use encryption. Which policy condition does this?',
  [['A bucket policy that denies s3:PutObject when s3:x-amz-server-side-encryption is missing or not the required value', 'The condition checks the encryption header and denies unencrypted uploads.']],
  [['A lifecycle rule that moves objects to Glacier', 'Lifecycle rules do not check encryption on upload.'], ['S3 Transfer Acceleration', 'Acceleration does not enforce encryption.'], ['A security group on the bucket', 'Buckets do not have security groups.']]);
q('scs-18', 'data', 'security', null, 'A company wants to control its own KMS keys, including rotation and key policy, and to see every use of the key. What should it use?',
  [['A customer managed KMS key', 'Customer managed keys let you set the key policy, turn on rotation and see use in CloudTrail.']],
  [['An AWS owned key', 'AWS owned keys are used across accounts by AWS and cannot be viewed or controlled by you.'], ['An SSH key pair', 'SSH keys are for logging in to instances.'], ['A self-signed TLS certificate', 'Certificates protect connections but do not encrypt stored data with KMS controls.']]);
q('scs-19', 'data', 'security', null, 'Data in an S3 bucket must be encrypted with a key that is rotated every year, and the company must be able to disable the key at once if needed. Which option fits?',
  [['SSE-KMS with a customer managed key', 'You control rotation and can disable a customer managed key, which immediately stops its use.']],
  [['SSE-S3', 'SSE-S3 keys are managed by S3, and you cannot disable them.'], ['Client-side encryption with a key stored in the bucket', 'A key stored next to the data is not protected.'], ['No encryption, but a private bucket', 'Private access does not encrypt the data.']]);
q('scs-20', 'data', 'security', null, 'A public TLS certificate for an Application Load Balancer must renew automatically. Which service provides it?',
  [['AWS Certificate Manager', 'ACM issues public certificates and renews them automatically when they are used with supported services.']],
  [['AWS Secrets Manager rotation only', 'Secrets Manager rotates secrets, but ACM manages certificates for load balancers.'], ['AWS KMS', 'KMS manages encryption keys, not public TLS certificates for ALB.'], ['Amazon Macie', 'Macie finds sensitive data.']]);
q('scs-21', 'data', 'security', null, 'An application needs a database password that rotates every 30 days without code changes. Where should the password be stored?',
  [['AWS Secrets Manager with automatic rotation', 'Secrets Manager rotates supported secrets on a schedule, and the application reads the current value.']],
  [['In the source code repository', 'Rotation would need code changes, and the password can leak.'], ['In an EC2 tag', 'Tags are not secret and do not rotate.'], ['In a CloudFormation output', 'Outputs do not rotate secrets.']]);
q('scs-22', 'govern', 'security', null, 'New accounts in an organization must automatically get the same Config rules and guardrails. What should be used?',
  [['AWS Control Tower or organization-level Config and SCP guardrails', 'These apply guardrails to accounts as they are created.']],
  [['A manual checklist for each account', 'Manual steps are easy to miss for new accounts.'], ['A larger VPC CIDR', 'Network size does not apply guardrails.'], ['An S3 inventory report', 'Inventory lists objects.']]);
q('scs-23', 'govern', 'security', null, 'A security team wants to find sensitive data such as passport numbers stored in S3 buckets. Which service fits?',
  [['Amazon Macie', 'Macie uses machine learning and patterns to find sensitive data in S3.']],
  [['Amazon Inspector', 'Inspector looks for software vulnerabilities.'], ['AWS Shield', 'Shield protects against DDoS.'], ['AWS CloudTrail', 'CloudTrail records API calls.']]);
q('scs-24', 'govern', 'security', null, 'Which TWO help prove compliance to auditors?',
  [['AWS Artifact for downloading AWS compliance reports', 'Artifact gives on-demand access to AWS audit reports and agreements.'], ['AWS Audit Manager for collecting evidence against a framework', 'Audit Manager gathers evidence and maps it to controls.']],
  [['Amazon Polly', 'Polly is text to speech.'], ['EC2 Spot Instances', 'Spot Instances are spare compute capacity.']]);

// ---------- AZ-700: Network Engineer Associate ----------
q('az700-01', 'core', 'network', 'azure-lab1', 'A virtual network uses 10.10.0.0/16. Which subnet prefix is valid inside it?',
  [['10.10.4.0/24', 'A subnet must be inside the virtual network range, and /24 is inside 10.10.0.0/16.']],
  [['10.11.4.0/24', '10.11.4.0 is outside 10.10.0.0/16.'], ['10.10.0.0/8', 'A /8 is larger than the virtual network and cannot be a subnet of it.'], ['192.168.1.0/24', 'This range is not inside 10.10.0.0/16.']]);
q('az700-02', 'core', 'network', 'azure-lab1', 'How many IP addresses does Azure keep in every subnet?',
  [['Five', 'Azure reserves the network address, the default gateway, two for DNS mapping and the broadcast address.']],
  [['Three', 'Three is the number Oracle Cloud reserves.'], ['Two', 'AWS reserves five addresses, not two, and Azure also reserves five.'], ['None', 'Azure always reserves addresses in a subnet.']]);
q('az700-03', 'core', 'network', 'azure-lab1', 'Two virtual networks in different subscriptions must talk over the Microsoft backbone with low latency. What should be created?',
  [['Virtual network peering between the two virtual networks', 'Peering connects virtual networks privately, including across subscriptions and regions.']],
  [['A public IP on every virtual machine', 'Public IPs send traffic over the internet and expose the machines.'], ['A larger subnet in one network', 'Subnet size does not connect networks.'], ['An Azure DNS private zone only', 'DNS resolves names but does not route traffic.']]);
q('az700-04', 'core', 'network', 'azure-lab1', 'In a hub-and-spoke design, spoke virtual machines must send internet traffic through Azure Firewall in the hub. What is needed in the spoke subnets?',
  [['A user-defined route for 0.0.0.0/0 with next hop set to the firewall private IP, and peering that allows forwarded traffic', 'The route sends traffic to the firewall, and the hub peering must allow forwarded traffic.']],
  [['A route to the internet with next hop Internet', 'That sends traffic straight to the internet and skips the firewall.'], ['A public IP on the firewall only, with no routes', 'Without routes, spoke traffic does not reach the firewall.'], ['An NSG that allows all outbound traffic', 'An NSG filters traffic but does not change where it is sent.']]);
q('az700-05', 'core', 'network', null, 'A company has many branches and spokes and wants Microsoft to manage the hub routing and transit. Which service fits?',
  [['Azure Virtual WAN', 'Virtual WAN provides a managed hub for branches, VPN, ExpressRoute and virtual networks.']],
  [['Azure Bastion', 'Bastion gives browser-based RDP and SSH access.'], ['Azure DNS', 'DNS hosts name records.'], ['Azure Storage Explorer', 'That is a tool for storage accounts.']]);
q('az700-06', 'core', 'network', 'azure-lab3', 'Which statement about network security groups is correct?',
  [['They hold numbered rules that allow or deny traffic, and the lowest number is checked first', 'NSG rules are evaluated by priority, and the first match wins.']],
  [['They only allow traffic and can never deny', 'NSGs can deny traffic.'], ['They are attached only to storage accounts', 'NSGs are attached to subnets or network interfaces.'], ['They replace route tables', 'Route tables still decide the next hop.']]);
q('az700-07', 'core', 'network', 'azure-lab3', 'An NSG rule must allow port 443 from a group of web servers without listing every IP address. What can the rule use as its source?',
  [['An application security group that contains the web servers', 'Application security groups group network interfaces, so rules can refer to the group.']],
  [['A storage account name', 'Storage accounts are not NSG sources.'], ['A resource group tag only', 'Tags do not define traffic sources.'], ['The subscription ID', 'A subscription ID is not a traffic source.']]);
q('az700-08', 'connect', 'network', null, 'A company needs a private connection from its data center to Azure that does not go over the public internet. Which service fits?',
  [['Azure ExpressRoute', 'ExpressRoute is a private connection through a connectivity provider.']],
  [['A Site-to-Site VPN over the internet', 'A VPN is encrypted but travels over the public internet.'], ['Azure Front Door', 'Front Door is a global web entry point.'], ['Azure Bastion', 'Bastion is for remote administration.']]);
q('az700-09', 'connect', 'network', null, 'A Site-to-Site VPN must keep working if one tunnel fails. What should be configured?',
  [['Active-active VPN gateways or redundant tunnels with BGP', 'Redundant tunnels and BGP let traffic move to the other tunnel when one fails.']],
  [['One tunnel with a static route only', 'A single tunnel is a single point of failure.'], ['A public load balancer in front of the VPN', 'Public load balancers do not fail over VPN tunnels.'], ['A larger storage account', 'Storage does not affect VPN tunnels.']]);
q('az700-10', 'connect', 'network', null, 'On-premises servers must resolve names in an Azure private DNS zone. What should be deployed?',
  [['Azure DNS Private Resolver with an inbound endpoint', 'The inbound endpoint receives DNS queries from on-premises and answers from private zones.']],
  [['A public DNS zone', 'A public zone does not serve private zone names to on-premises servers.'], ['An NSG rule for port 53 only', 'A rule allows traffic but does not answer DNS queries.'], ['A NAT gateway', 'NAT gateways give outbound internet access.']]);
q('az700-11', 'connect', 'network', null, 'Virtual machines must resolve each other by name inside a virtual network, and the names must update automatically. What fits?',
  [['A private DNS zone linked to the virtual network with autoregistration', 'Autoregistration creates and updates records for virtual machines in the linked network.']],
  [['A public zone with manual records only', 'Manual public records do not update automatically and expose names.'], ['An ExpressRoute circuit', 'ExpressRoute is connectivity, not name resolution.'], ['A route table', 'Route tables forward packets.']]);
q('az700-12', 'connect', 'network', null, 'Which TWO can connect an on-premises network to Azure?',
  [['A Site-to-Site VPN through a VPN gateway', 'A Site-to-Site VPN connects a whole network over an encrypted tunnel.'], ['ExpressRoute', 'ExpressRoute connects privately through a provider.']],
  [['Azure Bastion', 'Bastion is for administrator access to virtual machines.'], ['A network security group', 'An NSG filters traffic and does not create a hybrid link.']]);
q('az700-13', 'delivery', 'network', 'azure-lab6', 'A public web app must balance HTTP traffic by URL path and host name, and end TLS. Which service fits?',
  [['Azure Application Gateway', 'Application Gateway is a layer 7 load balancer with path and host routing and TLS termination.']],
  [['Azure Load Balancer', 'Azure Load Balancer works at layer 4 and does not route by URL path.'], ['Azure NAT Gateway', 'NAT Gateway gives outbound internet access.'], ['Azure DNS', 'DNS does not balance HTTP paths.']]);
q('az700-14', 'delivery', 'monitor', 'azure-lab6', 'Application Gateway returns HTTP 502 errors. What is a common cause?',
  [['The backend servers are unhealthy or not responding on the probe path', 'When no backend is healthy, or backends fail, Application Gateway returns 502.']],
  [['The virtual network has too many subnets', 'The number of subnets does not cause 502 errors.'], ['The storage account uses geo-redundant storage', 'Storage redundancy is unrelated.'], ['The resource group is in another subscription', 'Subscription placement does not cause 502 errors.']]);
q('az700-15', 'delivery', 'network', null, 'A global web application needs routing based on the closest healthy region and web application firewall at the edge. Which service fits?',
  [['Azure Front Door', 'Front Door is a global layer 7 entry point with health-based routing and WAF.']],
  [['Azure Load Balancer in one region', 'A regional load balancer does not route globally by location.'], ['Azure Bastion', 'Bastion is for administration.'], ['A user-defined route', 'Routes do not provide global web delivery.']]);
q('az700-16', 'delivery', 'network', null, 'TCP traffic must be balanced with very low latency and the client IP kept unchanged. Which service fits?',
  [['Azure Load Balancer', 'Azure Load Balancer works at layer 4 and passes the client IP to the backend.']],
  [['Azure Application Gateway', 'Application Gateway works at layer 7 and is not the lowest-latency layer 4 choice.'], ['Azure Firewall', 'Azure Firewall filters traffic and is not a load balancer for this case.'], ['Azure DNS Private Resolver', 'The resolver answers DNS queries.']]);
q('az700-17', 'private', 'network', null, 'A virtual machine must reach a storage account over a private IP in the virtual network, without public access. What should be created?',
  [['A private endpoint for the storage account', 'A private endpoint gives the service a private IP in your subnet.']],
  [['A public IP on the storage account', 'Storage accounts are reached by name, and public access is what you want to avoid.'], ['A service tag in a route table only', 'Service tags are used in NSG rules and do not create a private IP.'], ['An internet gateway', 'Azure does not use internet gateways this way, and it would be public.']]);
q('az700-18', 'private', 'network', null, 'What is the difference between a service endpoint and a private endpoint?',
  [['A service endpoint keeps the public endpoint of the service but allows it from chosen subnets, while a private endpoint gives the service a private IP in your network', 'Private endpoints bring the service into the virtual network. Service endpoints restrict the public endpoint.']],
  [['They are the same thing with different names', 'They work differently, as the right answer explains.'], ['A private endpoint always uses the public internet', 'A private endpoint keeps traffic on the Microsoft network.'], ['A service endpoint creates a private IP for the service', 'That is what a private endpoint does.']]);
q('az700-19', 'private', 'network', null, 'After a private endpoint is created for a storage account, name resolution from on-premises must return the private IP. What is needed?',
  [['A private DNS zone such as privatelink.blob.core.windows.net, linked to the network, and DNS forwarding from on-premises', 'The private zone maps the service name to the private endpoint IP.']],
  [['A public DNS record that points to the public endpoint', 'That returns the public address.'], ['An NSG rule that allows port 443', 'A rule does not change DNS answers.'], ['A larger subnet', 'Subnet size does not change DNS.']]);
q('az700-20', 'private', 'storage', 'azure-lab2', 'A storage account firewall must allow only one subnet. What should be configured?',
  [['Storage account networking rules that allow the selected virtual network subnet', 'The storage firewall can allow chosen subnets, often together with service endpoints or private endpoints.']],
  [['A public container with anonymous access', 'That opens the data to everyone.'], ['A larger replication setting', 'Replication does not restrict network access.'], ['A blob lifecycle rule', 'Lifecycle rules move or delete blobs.']]);
q('az700-21', 'security', 'security', 'azure-lab3', 'A subnet must block inbound traffic from the internet on port 3389. Which control can do this?',
  [['A network security group rule that denies inbound TCP 3389 from the Internet service tag', 'NSG rules can deny traffic from a service tag such as Internet.']],
  [['A route table with no routes', 'Routes do not deny ports.'], ['A private DNS zone', 'DNS does not filter ports.'], ['A storage firewall', 'A storage firewall protects storage accounts, not virtual machine ports.']]);
q('az700-22', 'security', 'security', null, 'All outbound traffic from spokes must be filtered by application rules and threat intelligence in one place. Which service fits?',
  [['Azure Firewall in the hub', 'Azure Firewall is a managed stateful firewall with network and application rules and threat intelligence.']],
  [['Azure Load Balancer', 'A load balancer spreads traffic and does not filter by application rules.'], ['Azure Bastion', 'Bastion provides administration access.'], ['Azure DNS', 'DNS resolves names.']]);
q('az700-23', 'security', 'security', null, 'A public web application must be protected from common web attacks such as SQL injection. Which service fits?',
  [['Web Application Firewall on Application Gateway or Front Door', 'WAF inspects HTTP requests and blocks common web exploits.']],
  [['Azure Load Balancer', 'A layer 4 load balancer does not inspect HTTP content.'], ['Azure NAT Gateway', 'NAT Gateway is for outbound connections.'], ['A private endpoint', 'A private endpoint gives private access and does not inspect web requests.']]);
q('az700-24', 'security', 'security', null, 'Administrators must reach virtual machines with RDP or SSH without giving the machines public IP addresses. Which service fits?',
  [['Azure Bastion', 'Bastion connects through the Azure portal over TLS, so the virtual machines need no public IP.']],
  [['A public IP and an NSG open to 0.0.0.0/0', 'That exposes RDP and SSH to the internet.'], ['Azure Front Door', 'Front Door publishes web applications.'], ['ExpressRoute only', 'ExpressRoute connects networks, but Bastion is the managed admin access service.']]);

// ---------- AZ-500: Security Engineer Associate ----------
q('az500-01', 'identity', 'security', 'azure-lab5', 'An application on a virtual machine must read secrets from Key Vault without storing any password or key in code. What should be used?',
  [['A managed identity for the virtual machine, with a Key Vault role or access policy', 'A managed identity lets Azure handle the credentials, so nothing secret is stored in the code.']],
  [['A client secret saved in the application settings', 'A stored secret can leak and must be rotated.'], ['The storage account key in code', 'That is a secret in code and does not grant Key Vault access by itself.'], ['A public Key Vault with no authentication', 'Key Vault requires authentication.']]);
q('az500-02', 'identity', 'security', null, 'A user must manage virtual machines in one resource group, but must not change role assignments. Which built-in role fits?',
  [['Virtual Machine Contributor on that resource group', 'It manages virtual machines but cannot grant access to others.']],
  [['Owner on the subscription', 'Owner can manage everything and change role assignments.'], ['User Access Administrator', 'That role manages access, which the user must not do.'], ['Reader on the subscription', 'Reader cannot manage virtual machines.']]);
q('az500-03', 'identity', 'security', null, 'Administrators must get privileged roles only when needed, for a limited time, with approval. Which feature fits?',
  [['Microsoft Entra Privileged Identity Management', 'PIM gives eligible roles that are activated just in time, with approval and time limits.']],
  [['A permanent Owner assignment for every administrator', 'Permanent rights are the opposite of just-in-time access.'], ['A network security group', 'NSGs filter network traffic.'], ['Azure Backup', 'Backup protects data.']]);
q('az500-04', 'identity', 'security', null, 'Sign-ins from unknown locations must require multi-factor authentication. What should be configured?',
  [['A Conditional Access policy', 'Conditional Access can require MFA based on signals such as location, user and risk.']],
  [['A storage account firewall', 'That controls network access to storage.'], ['A route table', 'Routes do not control sign-in requirements.'], ['An Azure Policy that sets VM sizes', 'That does not control authentication.']]);
q('az500-05', 'network', 'security', 'azure-lab3', 'A network security group has an allow rule at priority 200 and a deny rule at priority 100 for the same traffic. What happens?',
  [['The traffic is denied, because the lower priority number is evaluated first', 'NSG rules are checked in priority order, and the first match decides.']],
  [['The traffic is allowed, because allow rules always win', 'NSGs do not prefer allow rules. Priority decides.'], ['The traffic is allowed, because the higher number wins', 'The lower number has higher priority.'], ['Both rules are ignored', 'The matching rule is applied.']]);
q('az500-06', 'network', 'security', null, 'Management ports on virtual machines must be open only when an administrator asks, and only for a short time. Which Defender for Cloud feature does this?',
  [['Just-in-time VM access', 'It opens the ports for a limited time and from chosen addresses, then closes them.']],
  [['Azure Bastion pricing tier only', 'Bastion gives access without public ports, but timed NSG opening is just-in-time VM access.'], ['A storage lifecycle policy', 'Lifecycle policies manage blobs.'], ['Azure DNS', 'DNS does not open ports.']]);
q('az500-07', 'network', 'security', null, 'Spoke networks must send all traffic through a central firewall that filters by domain name. Which service fits?',
  [['Azure Firewall with application rules, and user-defined routes from the spokes', 'Application rules filter outbound traffic by FQDN, and routes steer spoke traffic to the firewall.']],
  [['Azure Load Balancer', 'A load balancer does not filter by domain name.'], ['A private DNS zone', 'DNS resolves names and does not filter traffic.'], ['Azure Backup', 'Backup does not filter traffic.']]);
q('az500-08', 'network', 'security', null, 'A web application must be protected against SQL injection at the HTTP layer. What should be enabled?',
  [['Web Application Firewall on Application Gateway or Front Door', 'WAF inspects HTTP requests and blocks common web attacks.']],
  [['Azure DDoS Protection only', 'DDoS Protection handles volumetric attacks, not SQL injection in requests.'], ['A network security group', 'NSGs filter by address and port, not by HTTP content.'], ['Disk encryption', 'Disk encryption protects data at rest.']]);
q('az500-09', 'network', 'security', 'azure-lab3', 'Which TWO are true about application security groups?',
  [['They group network interfaces so NSG rules can use the group as source or destination', 'ASGs make rules easier to manage without listing IP addresses.'], ['They do not filter traffic by themselves', 'Traffic is filtered by NSG rules that refer to the ASG.']],
  [['They replace virtual networks', 'ASGs live inside a virtual network and do not replace it.'], ['They encrypt traffic between servers', 'ASGs do not encrypt anything.']]);
q('az500-10', 'resources', 'storage', 'azure-lab2', 'A storage account must not allow anonymous public access to blobs. What should be set?',
  [['Disable anonymous blob access on the storage account, and keep containers private', 'This setting blocks public anonymous access even if a container is set to public.']],
  [['Turn on geo-redundant storage', 'Redundancy copies data and does not control public access.'], ['Enable blob soft delete only', 'Soft delete helps recover deleted blobs.'], ['Add a lifecycle rule', 'Lifecycle rules move or delete blobs.']]);
q('az500-11', 'resources', 'security', 'azure-lab4', 'Secrets in Key Vault must be protected from accidental deletion. Which TWO features help?',
  [['Soft delete', 'Soft delete keeps deleted vaults and secrets for a retention period so they can be recovered.'], ['Purge protection', 'Purge protection stops permanent deletion during the retention period.']],
  [['A public endpoint with no firewall', 'That does not protect against deletion.'], ['A shorter retention period of zero days', 'That removes the recovery window.']]);
q('az500-12', 'resources', 'security', 'azure-lab4', 'An application must use a Key Vault key for encryption, but must not be able to delete keys. What should be granted?',
  [['Only the key permissions it needs, such as get, wrap and unwrap, through RBAC or an access policy', 'Least privilege gives the application the cryptographic operations and nothing more.']],
  [['Key Vault Administrator', 'That role can manage and delete keys.'], ['Owner on the subscription', 'Owner can do everything.'], ['Contributor on the resource group', 'Contributor can manage the vault resource.']]);
q('az500-13', 'resources', 'compute', 'azure-lab3', 'Disks of a virtual machine must be encrypted with a customer-managed key. What is needed?',
  [['A disk encryption set that uses a key in Key Vault', 'A disk encryption set links managed disks to a customer-managed key.']],
  [['A network security group', 'NSGs do not encrypt disks.'], ['A public IP address', 'Public IPs do not encrypt disks.'], ['A larger virtual machine size', 'Size does not control encryption keys.']]);
q('az500-14', 'resources', 'storage', 'azure-lab2', 'Access to a storage account from applications must use Microsoft Entra ID instead of account keys. What should be done?',
  [['Assign Azure RBAC data roles, such as Storage Blob Data Reader, and consider disabling shared key access', 'Entra ID roles give identity-based access, and disabling shared keys stops key-based access.']],
  [['Share the account key with every application', 'Shared keys give full access and are hard to track.'], ['Make the containers public', 'That removes access control.'], ['Turn on anonymous access', 'Anonymous access is the opposite of identity-based control.']]);
q('az500-15', 'resources', 'storage', null, 'An Azure SQL database must hide sensitive columns from some users without changing the data. Which feature fits?',
  [['Dynamic data masking', 'Masking hides data in query results for users who are not allowed to see it.']],
  [['Geo-replication', 'Replication copies the database.'], ['A larger compute tier', 'Size does not hide columns.'], ['A firewall rule', 'Firewall rules control which networks can connect.']]);
q('az500-16', 'defend', 'security', null, 'A company wants a secure score and recommendations to improve the security of its Azure resources. Which service provides this?',
  [['Microsoft Defender for Cloud', 'Defender for Cloud shows a secure score and recommendations.']],
  [['Azure Cost Management', 'That shows spending.'], ['Azure Monitor metrics only', 'Metrics do not give a secure score.'], ['Azure DNS', 'DNS does not assess security.']]);
q('az500-17', 'defend', 'security', null, 'Security alerts from many sources must be collected, investigated and answered with automated playbooks. Which service fits?',
  [['Microsoft Sentinel', 'Sentinel is a SIEM and SOAR service that collects alerts and runs playbooks.']],
  [['Azure Advisor cost recommendations', 'Advisor cost tips do not investigate security alerts.'], ['Azure Bastion', 'Bastion is remote access.'], ['Azure Files', 'Azure Files is file storage.']]);
q('az500-18', 'defend', 'security', null, 'Defender for Cloud recommends that management ports be restricted. Which change follows that recommendation?',
  [['Limit inbound RDP and SSH to known addresses, or use just-in-time access or Bastion', 'Restricting management ports reduces exposure to attacks.']],
  [['Open RDP to 0.0.0.0/0', 'That increases exposure.'], ['Turn off logging', 'Logging helps investigations.'], ['Give every user Owner', 'That increases risk.']]);
q('az500-19', 'defend', 'security', null, 'A regulatory standard must be tracked across subscriptions, with compliance shown per control. Where is this shown?',
  [['The regulatory compliance dashboard in Microsoft Defender for Cloud', 'It maps controls of standards to assessments and shows compliance.']],
  [['Azure Pricing Calculator', 'That estimates cost.'], ['A storage account inventory', 'Inventory lists blobs.'], ['Azure DNS analytics', 'DNS analytics is not compliance tracking.']]);
q('az500-20', 'defend', 'monitor', 'azure-lab6', 'Which TWO can send security logs to Microsoft Sentinel?',
  [['Microsoft Defender for Cloud alerts', 'Defender alerts can be connected to Sentinel.'], ['Azure Activity Log and Microsoft Entra sign-in logs through data connectors', 'Sentinel connectors collect these logs.']],
  [['A virtual machine screenshot', 'Screenshots are not a log source.'], ['A resource group name', 'A name is not a log source.']]);
q('az500-21', 'defend', 'security', null, 'Servers must be protected against malware and suspicious behaviour, with alerts in Defender for Cloud. Which plan helps?',
  [['Microsoft Defender for Servers', 'It adds endpoint protection and threat detection for servers.']],
  [['Azure Backup vault only', 'Backup protects data but does not detect malware behaviour.'], ['Azure Front Door', 'Front Door is global web delivery.'], ['A route table', 'Routes do not detect threats.']]);
q('az500-22', 'defend', 'security', null, 'An analyst wants to hunt for suspicious sign-ins with queries over collected logs. Which query language does Microsoft Sentinel use?',
  [['Kusto Query Language (KQL)', 'Sentinel uses KQL to query logs in the Log Analytics workspace.']],
  [['SQL only, as in Azure SQL', 'Sentinel hunting uses KQL, not T-SQL.'], ['HCL', 'HCL is the Terraform language.'], ['YAML', 'YAML is a configuration format.']]);
q('az500-23', 'identity', 'security', null, 'A guest user must be able to read one resource group and nothing else. What should be done?',
  [['Assign the Reader role to the guest at that resource group scope', 'Role assignments can be limited to a scope such as one resource group.']],
  [['Assign Owner at the management group', 'That gives far too much access.'], ['Add the guest to every subscription as Contributor', 'That allows changes everywhere.'], ['Share the tenant administrator password', 'That gives full control and is unsafe.']]);
q('az500-24', 'resources', 'security', null, 'Key Vault must be reachable only from a private network. What should be configured?',
  [['A private endpoint for the Key Vault and a firewall that blocks public access', 'The private endpoint gives a private IP, and the firewall closes public access.']],
  [['A public endpoint open to all networks', 'That allows public access.'], ['A larger key size only', 'Key size does not control network access.'], ['Soft delete only', 'Soft delete protects against deletion, not network exposure.']]);

// ---------- PCNE: Professional Cloud Network Engineer ----------
q('pcne-01', 'design', 'network', 'gcp-lab1', 'A company wants one VPC with subnets in several regions, and virtual machines in different regions to talk over private addresses. Which Google Cloud feature makes this possible?',
  [['A global VPC network', 'Google Cloud VPC networks are global, and subnets are regional, so private traffic can flow between regions in the same VPC.']],
  [['A separate VPC for each region, with no connection', 'Separate VPCs do not share private routing unless they are connected.'], ['A public IP on every virtual machine', 'Public IPs are not needed for private traffic inside a VPC.'], ['Cloud Storage buckets in each region', 'Buckets do not connect networks.']]);
q('pcne-02', 'design', 'network', 'gcp-lab1', 'A central team must manage the network, while other projects deploy virtual machines into its subnets. What should be used?',
  [['Shared VPC, with a host project and service projects', 'Shared VPC lets service projects use subnets of the host project.']],
  [['VPC peering between every project', 'Peering connects networks but does not give central subnet ownership in the same way.'], ['A public load balancer', 'A load balancer does not share subnets.'], ['Cloud DNS only', 'DNS does not share networks.']]);
q('pcne-03', 'design', 'network', null, 'Two VPC networks are peered. A third network is peered with the second. Why can the first not reach the third through the second?',
  [['VPC Network Peering is not transitive', 'Peering only connects the two networks that are peered. A hub such as Network Connectivity Center can provide transit.']],
  [['Peering works only with public IPs', 'Peering uses internal addresses.'], ['The third network must be in another organization', 'Organization placement is not the reason.'], ['Peering requires Cloud NAT', 'Cloud NAT is for outbound internet access.']]);
q('pcne-04', 'design', 'network', 'gcp-lab1', 'Which address range can be used for a subnet in a custom mode VPC?',
  [['10.20.0.0/20', 'Private ranges such as 10.0.0.0/8 can be used for subnets.']],
  [['A range that overlaps another subnet in the same VPC', 'Subnets in one VPC cannot overlap.'], ['The range of another subnet exactly', 'Duplicate ranges overlap and are not allowed.'], ['An invalid range such as 10.20.0.5/33', 'A prefix length cannot be larger than 32.']]);
q('pcne-05', 'design', 'network', null, 'Virtual machines without external IP addresses must download updates from the internet. What should be configured?',
  [['Cloud NAT on a Cloud Router', 'Cloud NAT gives outbound internet access to instances without external IP addresses.']],
  [['An external IP on each virtual machine', 'That gives them public addresses, which the design avoids.'], ['A firewall rule that allows all ingress', 'Ingress rules do not provide outbound translation.'], ['Cloud DNS', 'DNS does not translate outbound traffic.']]);
q('pcne-06', 'design', 'network', null, 'A company wants to connect many VPCs and on-premises sites through a managed hub with transitive routing. Which service fits?',
  [['Network Connectivity Center', 'Network Connectivity Center connects VPCs and hybrid sites through a hub, including transitive connectivity.']],
  [['Cloud Storage', 'Cloud Storage holds objects.'], ['Cloud Armor only', 'Cloud Armor protects applications at the edge.'], ['Secret Manager', 'Secret Manager stores secrets.']]);
q('pcne-07', 'vpc', 'network', 'gcp-lab3', 'A firewall rule must allow SSH only to virtual machines tagged bastion. What should the rule use?',
  [['A target tag of bastion, with TCP 22 allowed from the admin range', 'Target tags apply a firewall rule only to instances with that tag.']],
  [['A rule that allows TCP 22 to all instances from 0.0.0.0/0', 'That opens SSH on every instance to the world.'], ['A route with next hop internet gateway', 'Routes do not limit which instances receive SSH.'], ['A Cloud Storage lifecycle rule', 'Lifecycle rules manage objects.']]);
q('pcne-08', 'vpc', 'network', 'gcp-lab3', 'Which statement about Google Cloud VPC firewall rules is correct?',
  [['They are stateful, and each rule has a priority where a lower number is evaluated first', 'Firewall rules keep track of connections, and priority decides which rule applies.']],
  [['They are stateless and need return rules', 'VPC firewall rules are stateful.'], ['They apply only to load balancers', 'They apply to instances and other targets in the VPC.'], ['They cannot deny traffic', 'Firewall rules can deny traffic.']]);
q('pcne-09', 'vpc', 'network', null, 'A route must send traffic to a network virtual appliance in another subnet. What can the next hop be?',
  [['An instance or an internal passthrough Network Load Balancer in front of the appliances', 'Custom routes can use an instance or an internal passthrough Network Load Balancer as the next hop.']],
  [['A Cloud Storage bucket', 'Buckets are not next hops.'], ['A service account', 'Service accounts are identities.'], ['A Cloud DNS zone', 'DNS zones are not next hops.']]);
q('pcne-10', 'vpc', 'network', 'gcp-lab1', 'Virtual machines must reach Google APIs such as Cloud Storage without external IP addresses. What should be enabled on the subnet?',
  [['Private Google Access', 'Private Google Access lets instances without external IPs reach Google APIs.']],
  [['A public IP on every instance', 'That is what the design avoids.'], ['Cloud Armor', 'Cloud Armor filters incoming web traffic.'], ['A larger boot disk', 'Disk size does not change API access.']]);
q('pcne-11', 'vpc', 'security', null, 'Sensitive services must be protected so that data cannot be copied to projects outside a boundary, even by users with IAM rights. Which control fits?',
  [['VPC Service Controls', 'VPC Service Controls create a perimeter around services to reduce data exfiltration.']],
  [['A firewall rule for port 22', 'Firewall rules do not stop API-based data copies across projects.'], ['Cloud CDN', 'Cloud CDN caches content.'], ['A larger subnet', 'Subnet size does not create a data boundary.']]);
q('pcne-12', 'services', 'network', 'gcp-lab6', 'A global web application must route requests by URL path to different backends, with one anycast IP. Which load balancer fits?',
  [['The global external Application Load Balancer', 'It is global, uses one anycast IP and supports URL maps.']],
  [['An internal passthrough Network Load Balancer', 'That load balancer is regional and passes traffic through at layer 4.'], ['Cloud NAT', 'Cloud NAT is outbound translation.'], ['Cloud Router', 'Cloud Router exchanges routes.']]);
q('pcne-13', 'services', 'monitor', 'gcp-lab6', 'A load balancer marks all backends unhealthy. What should be checked first?',
  [['The health check port, path and the firewall rule that allows Google health check ranges', 'Backends fail health checks if the probe is wrong or firewall rules block the health check ranges.']],
  [['The project billing account name', 'The name does not affect health checks.'], ['The Cloud Storage class', 'Storage class is unrelated.'], ['The VM label colour', 'Labels do not decide health.']]);
q('pcne-14', 'services', 'network', null, 'A public application must be protected from SQL injection and cross-site scripting. Which service fits?',
  [['Google Cloud Armor security policies on the backend service', 'Cloud Armor can block common web attacks with preconfigured WAF rules.']],
  [['Cloud NAT', 'Cloud NAT does not inspect web requests.'], ['Cloud DNS', 'DNS does not filter web attacks.'], ['Persistent Disk snapshots', 'Snapshots are backups.']]);
q('pcne-15', 'services', 'network', null, 'Private DNS names must be resolved only inside chosen VPC networks. What should be created?',
  [['A private Cloud DNS zone authorized for those VPC networks', 'Private zones answer only in the networks they are authorized for.']],
  [['A public Cloud DNS zone', 'Public zones answer from the internet.'], ['A firewall rule for port 53 only', 'A rule does not create DNS records.'], ['Cloud NAT', 'Cloud NAT does not host DNS zones.']]);
q('pcne-16', 'services', 'network', null, 'Which TWO are true about Cloud Load Balancing health checks?',
  [['They come from Google health check probe ranges, which firewall rules must allow', 'If those ranges are blocked, backends look unhealthy.'], ['They decide whether a backend receives new requests', 'Unhealthy backends are taken out of rotation.']],
  [['They are sent only from the client browser', 'Health checks are sent by Google probes.'], ['They replace firewall rules', 'Firewall rules still apply.']]);
q('pcne-17', 'hybrid', 'network', null, 'A data center must connect to Google Cloud with a dedicated private connection and high bandwidth. Which service fits?',
  [['Dedicated Interconnect', 'Dedicated Interconnect is a private physical connection to Google.']],
  [['Cloud VPN over the internet only', 'HA VPN is encrypted but uses the internet.'], ['Cloud NAT', 'Cloud NAT is outbound internet access.'], ['Cloud CDN', 'Cloud CDN caches content.']]);
q('pcne-18', 'hybrid', 'network', null, 'Which Google Cloud resource exchanges routes with on-premises routers over BGP for VPN and Interconnect?',
  [['Cloud Router', 'Cloud Router uses BGP to learn and advertise routes.']],
  [['Cloud NAT', 'Cloud NAT uses a Cloud Router but does not itself exchange BGP routes with on-premises.'], ['Cloud DNS', 'DNS does not exchange routes.'], ['Cloud Armor', 'Cloud Armor is a web firewall.']]);
q('pcne-19', 'hybrid', 'network', null, 'An HA VPN must provide a 99.99% availability SLA. What is required?',
  [['Two tunnels to the peer, with BGP on the Cloud Router', 'HA VPN meets the SLA when both interfaces are configured with tunnels and dynamic routing.']],
  [['One tunnel with a static route', 'A single tunnel does not meet the HA VPN SLA.'], ['A public load balancer', 'Load balancers do not terminate HA VPN.'], ['Cloud Storage dual-region buckets', 'Storage redundancy is unrelated.']]);
q('pcne-20', 'hybrid', 'network', null, 'On-premises DNS must resolve Google Cloud private zones, and Google Cloud must resolve on-premises names. Which TWO are used?',
  [['A DNS inbound server policy so on-premises can query Google Cloud', 'Inbound forwarding lets on-premises resolvers query Cloud DNS.'], ['A DNS forwarding zone or outbound policy to send queries to on-premises', 'Outbound forwarding sends chosen domains to on-premises DNS.']],
  [['A public zone for private names', 'That exposes private names.'], ['Cloud Armor', 'Cloud Armor does not forward DNS.']]);
q('pcne-21', 'operate', 'monitor', 'gcp-lab6', 'A network team wants to test connectivity between two virtual machines and see where packets are dropped. Which tool helps?',
  [['Connectivity Tests in Network Intelligence Center', 'Connectivity Tests analyse the path and show configuration problems such as firewall rules.']],
  [['Cloud Billing reports', 'Billing does not test connectivity.'], ['Secret Manager', 'Secret Manager stores secrets.'], ['Cloud Storage inventory', 'Inventory lists objects.']]);
q('pcne-22', 'operate', 'monitor', null, 'A team wants metadata about network flows, such as source, destination and bytes, for troubleshooting. What should be enabled?',
  [['VPC Flow Logs', 'VPC Flow Logs record sampled network flow metadata.']],
  [['Cloud Audit Logs only', 'Audit logs record API activity.'], ['Cloud DNS query logs only', 'Those logs record DNS queries.'], ['Billing export', 'Billing export shows cost.']]);
q('pcne-23', 'operate', 'network', 'gcp-lab3', 'A virtual machine cannot be reached on port 443 from the internet. The route is correct. What is the most likely cause?',
  [['No firewall rule allows TCP 443 to that virtual machine', 'Implied deny blocks ingress unless a rule allows it.']],
  [['The disk is too small', 'Disk size does not block a port.'], ['The instance name is too long', 'Names do not block ports.'], ['Cloud Logging is disabled', 'Logging does not allow or block traffic.']]);
q('pcne-24', 'operate', 'monitor', null, 'Which log shows who changed a firewall rule?',
  [['Cloud Audit Logs, admin activity', 'Admin activity audit logs record configuration changes such as firewall updates.']],
  [['VPC Flow Logs', 'Flow logs record traffic metadata, not who changed a rule.'], ['Cloud DNS logs', 'DNS logs record queries.'], ['Load balancer access logs only', 'Those logs record requests, not configuration changes.']]);

// ---------- PCSE: Professional Cloud Security Engineer ----------
q('pcse-01', 'access', 'security', 'gcp-lab5', 'An application on Compute Engine must read objects from one bucket without a downloaded key file. What should be used?',
  [['Attach a service account to the VM and grant it a storage role on that bucket', 'The VM gets short-lived credentials from its service account, and the role limits access to the bucket.']],
  [['Download a service account key and put it on the VM', 'Key files can leak and must be rotated.'], ['Make the bucket public', 'That lets anyone read the objects.'], ['Grant Owner to the default service account', 'Owner is far more access than reading one bucket.']]);
q('pcse-02', 'access', 'security', null, 'An organization wants to stop anyone from creating service account keys in all projects. Which control fits?',
  [['An organization policy constraint that disables service account key creation', 'Organization policies enforce constraints across the resource hierarchy.']],
  [['A firewall rule', 'Firewall rules filter traffic, not key creation.'], ['A Cloud Storage lifecycle rule', 'Lifecycle rules manage objects.'], ['A billing budget', 'Budgets alert on cost.']]);
q('pcse-03', 'access', 'security', 'gcp-lab5', 'Which statement about IAM roles is a least privilege practice?',
  [['Grant predefined roles for the job, or custom roles, instead of basic roles such as Owner', 'Predefined and custom roles give narrower permissions than basic roles.']],
  [['Grant Owner to every developer', 'Owner is the broadest basic role.'], ['Share one user account', 'Shared accounts hide who did what.'], ['Give Editor on the organization to service accounts', 'That is broad access at the top of the hierarchy.']]);
q('pcse-04', 'access', 'security', null, 'A group must be able to view resources but not change them. Which role fits?',
  [['Viewer', 'Viewer allows read-only access.']],
  [['Editor', 'Editor can change resources.'], ['Owner', 'Owner can change resources and IAM.'], ['Storage Admin', 'Storage Admin can manage storage.']]);
q('pcse-05', 'access', 'security', null, 'Access to a project must be granted to employees through their company groups, and removed when they leave the group. What should be done?',
  [['Grant IAM roles to Google groups instead of individual users', 'Group membership then controls access, which is easier to review.']],
  [['Create a service account key for each employee', 'Keys are credentials that can leak.'], ['Make the project public', 'That removes access control.'], ['Grant roles only on individual VMs by hand', 'That is harder to manage and does not follow group membership.']]);
q('pcse-06', 'access', 'governance', 'gcp-lab5', 'Which TWO are true about service accounts?',
  [['A service account is an identity for an application or workload', 'Workloads use service accounts to call Google Cloud APIs.'], ['Service account keys are long-lived and should be avoided when possible', 'Attached service accounts and workload identity avoid key files.']],
  [['A service account is a firewall rule', 'Service accounts are identities.'], ['A service account cannot be granted roles', 'Service accounts receive roles like other principals.']]);
q('pcse-07', 'boundary', 'network', 'gcp-lab3', 'Virtual machines must not have external IP addresses, but administrators still need SSH. What should be used?',
  [['Identity-Aware Proxy TCP forwarding, with a firewall rule that allows the IAP range', 'IAP lets administrators reach VMs without external IPs, and the firewall must allow the IAP source range.']],
  [['An external IP and SSH open to 0.0.0.0/0', 'That exposes SSH to the internet.'], ['Cloud NAT', 'Cloud NAT is for outbound connections, not inbound SSH.'], ['A public Cloud DNS zone', 'DNS does not provide SSH access.']]);
q('pcse-08', 'boundary', 'security', null, 'A public web application must be protected from common web exploits and from traffic from certain countries. Which service fits?',
  [['Google Cloud Armor', 'Cloud Armor security policies can block web attacks and traffic by location.']],
  [['Cloud NAT', 'Cloud NAT translates outbound traffic.'], ['Secret Manager', 'Secret Manager stores secrets.'], ['Cloud Storage', 'Cloud Storage holds objects.']]);
q('pcse-09', 'boundary', 'security', null, 'Data in BigQuery and Cloud Storage must not be copied outside a defined perimeter. Which control fits?',
  [['VPC Service Controls', 'A service perimeter limits access to services and reduces data exfiltration.']],
  [['A firewall rule for SSH', 'SSH rules do not control API access to data services.'], ['Cloud CDN', 'Cloud CDN caches content.'], ['A snapshot schedule', 'Snapshots are backups.']]);
q('pcse-10', 'boundary', 'network', null, 'Instances without external IPs must reach Google APIs privately. What should be enabled?',
  [['Private Google Access', 'It allows private instances to reach Google APIs.']],
  [['An external IP on each instance', 'That is not private access.'], ['Cloud Armor', 'Cloud Armor protects applications.'], ['A public bucket', 'A public bucket exposes data.']]);
q('pcse-11', 'boundary', 'network', 'gcp-lab3', 'Which TWO help reduce the attack surface of virtual machines?',
  [['Remove external IP addresses when they are not needed', 'No external IP means the internet cannot reach the VM directly.'], ['Allow management ports only from trusted ranges or IAP', 'Limiting SSH and RDP sources reduces exposure.']],
  [['Open all ports to 0.0.0.0/0', 'That increases the attack surface.'], ['Use the default service account with Owner', 'That increases the damage if the VM is compromised.']]);
q('pcse-12', 'data', 'security', 'gcp-lab4', 'An application needs a database password that is stored securely and can be rotated by adding new versions. Which service fits?',
  [['Secret Manager', 'Secret Manager stores secrets as versions and controls access with IAM.']],
  [['A text file in a public bucket', 'That exposes the password.'], ['Instance metadata as plain text', 'Metadata can be read by processes on the VM and is not a secret store.'], ['A firewall rule description', 'Descriptions are not secret storage.']]);
q('pcse-13', 'data', 'security', null, 'A company wants to manage its own encryption keys, including rotation, for data stored in Google Cloud. Which service fits?',
  [['Cloud KMS with customer-managed encryption keys', 'Cloud KMS lets you create, rotate and control keys used by other services.']],
  [['Cloud DNS', 'DNS does not manage encryption keys.'], ['Cloud NAT', 'Cloud NAT does not manage keys.'], ['Cloud Armor', 'Cloud Armor is a web firewall.']]);
q('pcse-14', 'data', 'security', null, 'By default, how is data at rest encrypted in Google Cloud?',
  [['Google encrypts data at rest by default', 'Google Cloud encrypts stored data by default, and you can choose customer-managed or customer-supplied keys.']],
  [['Data is not encrypted unless you turn it on', 'Encryption at rest is on by default.'], ['Only public buckets are encrypted', 'Encryption does not depend on public access.'], ['Only snapshots are encrypted', 'Stored data is encrypted, not only snapshots.']]);
q('pcse-15', 'data', 'security', 'gcp-lab2', 'A bucket must not become public through IAM or ACLs. Which setting helps?',
  [['Public access prevention on the bucket or through organization policy', 'Public access prevention blocks public access to buckets.']],
  [['A lifecycle rule that deletes old objects', 'Lifecycle rules do not control public access.'], ['Versioning only', 'Versioning keeps old copies.'], ['A larger storage class', 'Storage class does not control access.']]);
q('pcse-16', 'data', 'security', null, 'Sensitive fields must be hidden in a dataset while keeping the format, so analysts can still test with the data. Which service fits?',
  [['Sensitive Data Protection (Cloud DLP) de-identification', 'It can mask or tokenize sensitive data.']],
  [['Cloud NAT', 'Cloud NAT does not transform data.'], ['Cloud Router', 'Cloud Router exchanges routes.'], ['Cloud DNS', 'DNS does not mask data.']]);
q('pcse-17', 'operate', 'security', null, 'A security team wants one view of vulnerabilities, misconfigurations and threats across the organization. Which service fits?',
  [['Security Command Center', 'Security Command Center shows findings across the organization.']],
  [['Cloud Billing', 'Billing shows cost.'], ['Cloud DNS', 'DNS resolves names.'], ['Cloud CDN', 'Cloud CDN caches content.']]);
q('pcse-18', 'operate', 'monitor', null, 'Who deleted a firewall rule? Which logs answer this?',
  [['Cloud Audit Logs, admin activity', 'Admin activity logs record configuration changes and the identity that made them.']],
  [['VPC Flow Logs', 'Flow logs record traffic metadata.'], ['Load balancer logs', 'Those logs record requests.'], ['DNS query logs', 'Those logs record DNS queries.']]);
q('pcse-19', 'operate', 'security', null, 'Audit logs must be kept for years in a central project, and other projects must not be able to change them. What should be used?',
  [['An aggregated log sink to a locked Cloud Storage bucket or log bucket in a central project', 'A sink copies logs to a central destination, and retention or bucket lock protects them.']],
  [['Leave logs only in each project for 30 days', 'Short local retention does not meet long central retention.'], ['Turn off audit logs', 'That removes the evidence.'], ['Store logs on one VM disk', 'A single disk is not central or protected.']]);
q('pcse-20', 'operate', 'security', null, 'A finding shows a service account key was used from an unusual location. What is a good first step?',
  [['Disable or delete the key, review audit logs, and move the workload to attached service accounts', 'Disabling the key stops its use, and logs show what was done with it.']],
  [['Make the key public so it can be checked', 'That makes the problem worse.'], ['Grant the service account Owner', 'That increases risk.'], ['Delete the audit logs', 'That destroys evidence.']]);
q('pcse-21', 'comply', 'security', null, 'An organization must keep data in chosen regions to meet residency rules. Which control helps?',
  [['An organization policy that restricts resource locations', 'The resource locations constraint limits where resources can be created.']],
  [['A firewall rule for port 443', 'Firewall rules do not control where resources are created.'], ['Cloud CDN caching', 'Caching does not enforce residency.'], ['A billing alert', 'Budgets do not control location.']]);
q('pcse-22', 'comply', 'security', null, 'Which TWO help show compliance?',
  [['Security Command Center compliance views and findings', 'It can show compliance against standards.'], ['Cloud Audit Logs retained for the required period', 'Audit logs provide evidence of activity.']],
  [['Public buckets for audit reports', 'That exposes reports.'], ['Shared administrator passwords', 'Shared passwords weaken accountability.']]);
q('pcse-23', 'comply', 'governance', null, 'New projects must inherit the same security constraints, such as no external IPs. Where should the constraint be set?',
  [['At the organization or folder level with organization policy', 'Constraints set higher in the hierarchy are inherited by projects below.']],
  [['On one VM only', 'That does not cover new projects.'], ['In a Cloud Storage object', 'Objects do not enforce policy.'], ['In a DNS record', 'DNS does not enforce constraints.']]);
q('pcse-24', 'data', 'security', 'gcp-lab4', 'A secret must be readable by one application service account only. What should be done?',
  [['Grant the Secret Manager Secret Accessor role on that secret to that service account', 'A role on the single secret gives least privilege.']],
  [['Grant Secret Manager Admin on the project to all users', 'That is far too broad.'], ['Put the secret in the application source code', 'Secrets in code can leak.'], ['Make the secret public', 'That exposes it.']]);

// ---------- 1Z0-1124: OCI Networking Professional ----------
q('ocinet-01', 'vcn', 'network', 'oci-lab1', 'How many IP addresses does OCI reserve in every subnet?',
  [['Three: the network address, the default gateway and the broadcast address', 'OCI keeps three addresses in each subnet.']],
  [['Five', 'Five is the number AWS and Azure reserve.'], ['One', 'OCI reserves three.'], ['None', 'OCI always reserves addresses in a subnet.']]);
q('ocinet-02', 'vcn', 'network', 'oci-lab1', 'A VCN must let instances in a public subnet start and receive internet connections. Which gateway is needed?',
  [['An internet gateway, with a route for 0.0.0.0/0 to it', 'The internet gateway connects the VCN to the internet for public subnets.']],
  [['A NAT gateway only', 'A NAT gateway allows outbound connections only.'], ['A service gateway only', 'A service gateway reaches Oracle services privately.'], ['A dynamic routing gateway only', 'A DRG connects to other networks, not directly as the internet gateway for a public subnet.']]);
q('ocinet-03', 'vcn', 'network', 'oci-lab3', 'Private instances must download updates from the internet but must not be reachable from it. Which gateway fits?',
  [['A NAT gateway', 'A NAT gateway allows outbound connections and blocks inbound connections from the internet.']],
  [['An internet gateway', 'An internet gateway allows inbound connections if rules allow them.'], ['A local peering gateway', 'A local peering gateway connects VCNs.'], ['A service gateway', 'A service gateway is for Oracle services.']]);
q('ocinet-04', 'apps', 'monitor', 'oci-lab6', 'A public web application needs HTTP routing by path and TLS termination. Which load balancer fits?',
  [['The OCI Load Balancer, which works at layer 7', 'The flexible load balancer handles HTTP and HTTPS, including path routing and TLS.']],
  [['The Network Load Balancer only', 'The Network Load Balancer works at layer 4 and does not route by URL path.'], ['A NAT gateway', 'A NAT gateway is outbound translation.'], ['A service gateway', 'A service gateway reaches Oracle services.']]);
q('ocinet-05', 'apps', 'monitor', 'oci-lab6', 'A load balancer sends traffic to only one of two backend servers. What should be checked?',
  [['Whether the second server is in the backend set and passes health checks', 'Only healthy backends in the set receive traffic.']],
  [['Whether the bucket has versioning', 'Versioning is unrelated.'], ['Whether the compartment name is short', 'Names do not decide traffic.'], ['Whether the user has an API key', 'API keys do not decide backend health.']]);
q('ocinet-06', 'apps', 'network', null, 'DNS for a public application must send users to the closest healthy endpoint. Which OCI DNS feature fits?',
  [['Traffic management steering policies', 'Steering policies route DNS answers by health, location or other rules.']],
  [['A security list', 'Security lists filter traffic.'], ['A route table', 'Route tables forward packets.'], ['A vault secret', 'Secrets store sensitive values.']]);
q('ocinet-07', 'apps', 'network', null, 'Which load balancer keeps the client source IP and works at layer 4 for TCP and UDP?',
  [['The Network Load Balancer', 'It is a layer 4 load balancer and can preserve the source IP.']],
  [['The flexible Load Balancer at layer 7 only', 'The layer 7 load balancer does not preserve the client IP in the same way.'], ['A NAT gateway', 'NAT changes addresses.'], ['An internet gateway', 'An internet gateway is not a load balancer.']]);
q('ocinet-08', 'apps', 'monitor', 'oci-lab6', 'Which TWO can make a backend unhealthy?',
  [['The health check path returns an error', 'The health checker marks a backend unhealthy when the response is not what it expects.'], ['A security list or NSG blocks the health check', 'If probes cannot reach the backend, it fails health checks.']],
  [['The bucket is private', 'Bucket access does not affect backend health.'], ['The compartment has a long name', 'Names do not affect health checks.']]);
q('ocinet-09', 'hybrid', 'network', null, 'A company needs a private dedicated connection from its data center to OCI. Which service fits?',
  [['FastConnect', 'FastConnect is a private dedicated connection to OCI.']],
  [['A Site-to-Site VPN over the internet', 'A VPN is encrypted but uses the public internet.'], ['An internet gateway', 'An internet gateway connects to the public internet.'], ['A NAT gateway', 'A NAT gateway is outbound internet access.']]);
q('ocinet-10', 'hybrid', 'network', null, 'Which gateway connects a VCN to on-premises networks over FastConnect or Site-to-Site VPN?',
  [['A dynamic routing gateway (DRG)', 'The DRG is the path between a VCN and on-premises or other connected networks.']],
  [['An internet gateway', 'An internet gateway is for internet traffic.'], ['A NAT gateway', 'A NAT gateway is for outbound internet traffic.'], ['A service gateway', 'A service gateway reaches Oracle services.']]);
q('ocinet-11', 'hybrid', 'network', null, 'A Site-to-Site VPN uses BGP. What does BGP do?',
  [['It exchanges routes dynamically between OCI and the customer device', 'BGP lets both sides learn routes and fail over when a path changes.']],
  [['It encrypts the tunnel by itself', 'Encryption is done by IPsec, not by BGP.'], ['It assigns public IP addresses', 'BGP does not assign addresses.'], ['It replaces security lists', 'Security lists still filter traffic.']]);
q('ocinet-12', 'hybrid', 'network', null, 'Traffic over FastConnect must also be encrypted. What can be used?',
  [['IPsec over FastConnect', 'OCI supports IPsec encryption over FastConnect.']],
  [['A public internet gateway only', 'That does not encrypt FastConnect.'], ['A security list', 'Security lists do not encrypt.'], ['Object Storage versioning', 'Versioning does not encrypt network traffic.']]);
q('ocinet-13', 'hybrid', 'network', null, 'Which TWO are true about Site-to-Site VPN on OCI?',
  [['It uses IPsec tunnels over the internet', 'Site-to-Site VPN connects networks with IPsec.'], ['It terminates on a dynamic routing gateway', 'The DRG is the OCI endpoint for the VPN.']],
  [['It requires a physical cross-connect', 'A physical cross-connect is for FastConnect.'], ['It is only for Object Storage', 'VPN connects networks.']]);
q('ocinet-14', 'transit', 'network', null, 'Two VCNs in the same region must be peered privately without a DRG. What can be used?',
  [['A local peering gateway (LPG) in each VCN', 'Local peering gateways connect VCNs in the same region.']],
  [['An internet gateway in each VCN', 'Internet gateways do not privately peer VCNs.'], ['A NAT gateway', 'NAT gateways do not peer VCNs.'], ['A public load balancer', 'A load balancer does not peer networks.']]);
q('ocinet-15', 'transit', 'network', null, 'Several VCNs and on-premises networks must route through one hub, including transitive routing. What should be used?',
  [['A dynamic routing gateway with DRG route tables', 'A DRG can connect many attachments and control transitive routing with its route tables.']],
  [['Local peering gateways only, which are transitive', 'LPG peering is not transitive.'], ['A NAT gateway', 'NAT does not provide hub routing.'], ['A public subnet', 'A subnet does not route between networks.']]);
q('ocinet-16', 'secure', 'security', 'oci-lab3', 'Which statement compares security lists and network security groups?',
  [['Security lists apply to all VNICs in a subnet, while NSGs apply to chosen VNICs', 'NSGs let you group resources and write rules for that group.']],
  [['Security lists apply to one VNIC only', 'Security lists apply to the subnet.'], ['NSGs replace route tables', 'Route tables still decide routing.'], ['Both can only deny traffic', 'Both use allow rules, and traffic that is not allowed is dropped.']]);
q('ocinet-17', 'secure', 'security', null, 'A public web application must be protected from common web attacks. Which service fits?',
  [['OCI Web Application Firewall', 'WAF inspects HTTP requests and blocks common attacks.']],
  [['A NAT gateway', 'NAT does not inspect web requests.'], ['Object Storage', 'Object Storage holds files.'], ['A vault', 'A vault stores keys and secrets.']]);
q('ocinet-18', 'secure', 'security', null, 'Administrators must reach private instances without opening SSH to the internet. Which service fits?',
  [['OCI Bastion', 'Bastion provides time-limited secure access to private resources.']],
  [['A public IP and SSH open to 0.0.0.0/0', 'That exposes SSH.'], ['A service gateway', 'A service gateway is for Oracle services.'], ['A bucket', 'A bucket stores files.']]);
q('ocinet-19', 'secure', 'security', null, 'Traffic between resources must be controlled by policies that follow identity rather than only IP addresses. Which OCI feature fits?',
  [['Zero Trust Packet Routing', 'ZPR uses security attributes and policies to control traffic.']],
  [['A larger CIDR', 'Address size does not add identity-based policy.'], ['Object Storage lifecycle', 'Lifecycle rules manage objects.'], ['A public DNS zone', 'DNS does not enforce packet policy.']]);
q('ocinet-20', 'secure', 'security', 'oci-lab3', 'SSH is open to 0.0.0.0/0 in the default security list. What is the best fix?',
  [['Change the source to a trusted range, or use Bastion', 'Limiting the source closes SSH to the internet.']],
  [['Add another rule for ::/0', 'That opens more access.'], ['Delete the VCN', 'That removes the network.'], ['Make the subnet public only', 'The subnet type does not limit the SSH source.']]);
q('ocinet-21', 'migrate', 'network', null, 'A company moves from a data center to OCI and needs predictable private bandwidth. Which connection fits best?',
  [['FastConnect', 'FastConnect gives private, predictable connectivity.']],
  [['Only public internet access', 'The internet is less predictable.'], ['A NAT gateway', 'NAT is outbound access from a VCN.'], ['A local peering gateway', 'LPG connects VCNs, not a data center.']]);
q('ocinet-22', 'migrate', 'network', null, 'A migration from another cloud needs private connectivity to OCI. What is a common approach?',
  [['Use a partner or interconnect option, or VPN, to connect the other cloud to OCI', 'Multicloud connectivity can use FastConnect partners or IPsec VPN.']],
  [['Make every resource public', 'That exposes the workloads.'], ['Use only local peering gateways', 'LPGs connect VCNs inside OCI.'], ['Disable routing', 'Without routing the clouds cannot connect.']]);
q('ocinet-23', 'trouble', 'monitor', 'oci-lab6', 'A private instance cannot reach the internet through a NAT gateway. What should be checked?',
  [['The subnet route table has 0.0.0.0/0 to the NAT gateway, and security rules allow the outbound traffic', 'Routing and security rules both have to allow the path.']],
  [['The bucket versioning state', 'Versioning is unrelated.'], ['The user password policy', 'Passwords do not route traffic.'], ['The compartment description', 'A description does not route traffic.']]);
q('ocinet-24', 'trouble', 'monitor', null, 'A network team wants logs of accepted and rejected traffic for a subnet. What should be enabled?',
  [['VCN flow logs', 'Flow logs record traffic metadata for troubleshooting and security.']],
  [['Object Storage access only', 'Those logs are about buckets.'], ['A vault rotation schedule', 'Rotation does not log traffic.'], ['A DNS steering policy', 'Steering policies route DNS answers.']]);

// ---------- 1Z0-1104: OCI Security Professional ----------
q('ocisec-01', 'identity', 'security', 'oci-lab5', 'A new user in OCI cannot do anything. What is missing?',
  [['A policy that grants the user group permissions', 'In OCI, a user has no access until a policy allows the group to do something.']],
  [['A public IP address', 'Public IPs do not grant IAM permissions.'], ['A bucket', 'A bucket does not grant permissions.'], ['An internet gateway', 'A gateway does not grant permissions.']]);
q('ocisec-02', 'identity', 'governance', 'oci-lab5', 'Resources of one team must be separated, and policies must limit access to that team. What should be used?',
  [['A compartment, with policies scoped to that compartment', 'Compartments group resources, and policies can be limited to one compartment.']],
  [['A larger VCN', 'Network size does not separate IAM access.'], ['A public bucket', 'That exposes data.'], ['A single policy that grants manage all-resources in tenancy', 'That gives access to everything.']]);
q('ocisec-03', 'identity', 'security', null, 'Compute instances must call OCI APIs without stored API keys. What should be used?',
  [['A dynamic group of those instances, with a policy that grants the dynamic group access', 'Dynamic groups match instances by rules, and policies can grant them permissions.']],
  [['An API key saved on each instance', 'Stored keys can leak.'], ['A public bucket with the keys', 'That exposes the keys.'], ['A security list rule', 'Security lists do not grant IAM permissions.']]);
q('ocisec-04', 'identity', 'security', 'oci-lab5', 'Which TWO are good IAM practices in OCI?',
  [['Grant permissions to groups, not to individual users by name', 'Groups are easier to review and change.'], ['Limit policies to the compartment that needs them', 'A smaller scope limits damage from mistakes.']],
  [['Give every group manage all-resources in tenancy', 'That is too much access.'], ['Share one administrator account', 'Shared accounts hide who did what.']]);
q('ocisec-05', 'identity', 'security', null, 'A policy says: Allow group auditors to read all-resources in tenancy. What can auditors do?',
  [['Read resources in the tenancy, but not change them', 'The verb read allows inspection, not changes.']],
  [['Delete any resource', 'Read does not allow delete.'], ['Manage IAM policies', 'Read does not allow managing policies.'], ['Create new compartments', 'Read does not allow creating compartments.']]);
q('ocisec-06', 'identity', 'security', null, 'Users must sign in with multi-factor authentication. What should be enabled?',
  [['MFA for the users in the identity domain or IAM', 'MFA adds a second factor to sign-in.']],
  [['A public subnet', 'Subnets do not control sign-in factors.'], ['Bucket versioning', 'Versioning keeps file copies.'], ['A route table', 'Routes do not control authentication.']]);
q('ocisec-07', 'data', 'security', 'oci-lab4', 'Where should database passwords be stored so applications can read them securely?',
  [['OCI Vault secrets', 'Vault stores secrets, encrypted with keys, and controls access with IAM.']],
  [['In source code', 'Secrets in code can leak.'], ['In a public bucket', 'That exposes the passwords.'], ['In a security list description', 'Descriptions are not secret storage.']]);
q('ocisec-08', 'data', 'security', 'oci-lab4', 'Which OCI service stores the master encryption keys used to encrypt secrets and data?',
  [['Vault', 'Vault holds encryption keys and secrets.']],
  [['A route table', 'Route tables forward packets.'], ['A load balancer', 'Load balancers spread traffic.'], ['An internet gateway', 'Gateways connect networks.']]);
q('ocisec-09', 'data', 'storage', 'oci-lab2', 'A bucket must not be readable by the public. Which setting should it keep?',
  [['NoPublicAccess', 'Buckets are private by default with NoPublicAccess.']],
  [['Public read access', 'That allows public reads.'], ['A public security list only', 'Bucket visibility is a bucket setting.'], ['Versioning turned off', 'Versioning does not control public access.']]);
q('ocisec-10', 'data', 'storage', 'oci-lab2', 'Someone overwrote a file in a bucket. How can the old file be recovered if versioning was on?',
  [['Restore or download the previous object version', 'Versioning keeps earlier versions.']],
  [['Create a new VCN', 'A network does not restore files.'], ['Stop the instance', 'Stopping a server does not restore objects.'], ['Change the route table', 'Routes do not keep versions.']]);
q('ocisec-11', 'data', 'security', null, 'A key in Vault must be rotated. What does rotation do?',
  [['It creates a new key version, and new encryptions use the new version', 'Rotation adds a key version while older versions can still decrypt older data.']],
  [['It deletes all encrypted data', 'Rotation does not delete data.'], ['It makes the key public', 'Rotation does not publish keys.'], ['It removes IAM policies', 'Rotation does not change policies.']]);
q('ocisec-12', 'data', 'security', 'oci-lab4', 'Which TWO protect secrets?',
  [['Store them in Vault and grant access only to the groups or dynamic groups that need them', 'Vault and least privilege limit who can read secrets.'], ['Rotate secrets and keys on a schedule', 'Rotation limits the time a leaked secret is useful.']],
  [['Put secrets in instance metadata as plain text', 'Metadata is not a protected secret store.'], ['Email secrets to the whole team', 'That spreads the secret.']]);
q('ocisec-13', 'detect', 'security', null, 'A security team wants to find problems such as public buckets and open security lists, and get recommendations. Which service fits?',
  [['Cloud Guard', 'Cloud Guard detects security problems and can recommend or run responses.']],
  [['A NAT gateway', 'NAT does not detect misconfigurations.'], ['A load balancer', 'Load balancers do not report security posture.'], ['Object Storage lifecycle', 'Lifecycle rules manage objects.']]);
q('ocisec-14', 'detect', 'security', null, 'A compartment must prevent users from creating public buckets or opening security lists to the internet. Which feature fits?',
  [['A security zone', 'Security zones enforce security policies on resources in a compartment.']],
  [['A larger subnet', 'Subnet size does not enforce security rules.'], ['A public DNS zone', 'DNS does not enforce resource security.'], ['A route table', 'Routes do not prevent public buckets.']]);
q('ocisec-15', 'detect', 'security', null, 'Cloud Guard finds a public bucket. What is a sensible response?',
  [['Make the bucket private and review who changed it', 'Closing public access fixes the exposure, and audit logs show the change.']],
  [['Make more buckets public', 'That increases exposure.'], ['Delete the audit logs', 'That removes evidence.'], ['Open SSH to the world', 'That is unrelated and unsafe.']]);
q('ocisec-16', 'detect', 'security', null, 'Which logs show who made API changes in the tenancy?',
  [['OCI Audit logs', 'Audit logs record API calls and the identity that made them.']],
  [['VCN flow logs only', 'Flow logs record network traffic metadata.'], ['Load balancer access logs only', 'Those logs record requests.'], ['Bucket inventory only', 'Inventory lists objects.']]);
q('ocisec-17', 'detect', 'security', null, 'Which TWO are Cloud Guard capabilities?',
  [['Detecting security problems with detector recipes', 'Detectors look for problems such as public resources.'], ['Responding with responder recipes', 'Responders can take action on problems.']],
  [['Replacing all IAM policies', 'Cloud Guard does not replace IAM.'], ['Acting as a load balancer', 'Cloud Guard is not a load balancer.']]);
q('ocisec-18', 'detect', 'security', null, 'A company wants vulnerability scanning of compute instances. Which service fits?',
  [['OCI Vulnerability Scanning', 'It scans hosts and images for vulnerabilities.']],
  [['A NAT gateway', 'NAT does not scan for vulnerabilities.'], ['A DNS zone', 'DNS does not scan hosts.'], ['A bucket lifecycle rule', 'Lifecycle rules manage objects.']]);
q('ocisec-19', 'infra', 'security', 'oci-lab3', 'A web server security list allows SSH from 0.0.0.0/0. What should be done?',
  [['Limit SSH to a trusted source range, or use Bastion', 'Limiting the source reduces exposure.']],
  [['Open all ports to the internet', 'That increases exposure.'], ['Add a public IP and leave the rule', 'That keeps SSH open.'], ['Delete the audit logs', 'That does not fix the rule.']]);
q('ocisec-20', 'infra', 'network', 'oci-lab3', 'Private instances must reach the internet for updates without being reachable from it. What should be used?',
  [['A NAT gateway', 'NAT allows outbound connections only.']],
  [['An internet gateway and public IPs', 'That can make instances reachable.'], ['A public bucket', 'Buckets do not provide updates routing.'], ['A local peering gateway', 'LPG connects VCNs.']]);
q('ocisec-21', 'infra', 'storage', 'oci-lab2', 'Which TWO help protect Object Storage data?',
  [['Keep buckets private', 'Private buckets stop public reads.'], ['Turn on versioning for important buckets', 'Versioning helps recover overwritten or deleted objects.']],
  [['Share pre-authenticated requests publicly without expiry', 'That can expose data.'], ['Put encryption keys in the bucket', 'Keys next to data are not protected.']]);
q('ocisec-22', 'infra', 'security', null, 'A public web application must be protected from SQL injection. Which service fits?',
  [['OCI Web Application Firewall', 'WAF inspects web requests.']],
  [['A NAT gateway', 'NAT does not inspect requests.'], ['A vault', 'Vault stores keys.'], ['A compartment', 'Compartments group resources.']]);
q('ocisec-23', 'infra', 'security', null, 'Instances must be managed without SSH keys stored on laptops, using short-lived access. Which service helps?',
  [['OCI Bastion', 'Bastion gives controlled, time-limited access to private resources.']],
  [['A public security list for SSH', 'That exposes SSH.'], ['A public bucket', 'Buckets do not provide admin access.'], ['A larger boot volume', 'Disk size does not control access.']]);
q('ocisec-24', 'identity', 'security', 'oci-lab5', 'A policy must allow a group to manage instances only in the compartment Dev. Which scope is right?',
  [['The Dev compartment', 'Scoping the policy to Dev limits the permission to that compartment.']],
  [['The whole tenancy', 'That allows managing instances everywhere.'], ['A public bucket', 'Buckets are not policy scopes.'], ['A route table', 'Route tables are not policy scopes.']]);
}
