import { SPECIALTY_EXAMS, addSpecialtyQuestions } from './questions-specialty.js';
import { FINOPS_EXAMS, addFinOpsQuestions } from './questions-finops.js';
// The practice bank for Cert Prep. Every option has its own explanation, because knowing why the
// others are wrong is most of the exam. Written for this app: these are not real exam questions.
export const EXAMS = {
  clf: { cloud: 'aws', name: 'Cloud Practitioner', code: 'CLF-C02', questions: 65, minutes: 90, pass: 700, domains: [
    { id: 'concepts', name: 'Cloud Concepts', weight: 24 }, { id: 'security', name: 'Security and Compliance', weight: 30 },
    { id: 'tech', name: 'Cloud Technology and Services', weight: 34 }, { id: 'billing', name: 'Billing, Pricing, and Support', weight: 12 }] },
  saa: { cloud: 'aws', name: 'Solutions Architect Associate', code: 'SAA-C03', questions: 65, minutes: 130, pass: 720, domains: [
    { id: 'secure', name: 'Design Secure Architectures', weight: 30 }, { id: 'resilient', name: 'Design Resilient Architectures', weight: 26 },
    { id: 'performing', name: 'Design High-Performing Architectures', weight: 24 }, { id: 'cost', name: 'Design Cost-Optimized Architectures', weight: 20 }] },
  // Microsoft gives ranges for its weights and "40 to 60" questions. These are values inside those ranges that add up to 100.
  az900: { cloud: 'azure', name: 'Azure Fundamentals', code: 'AZ-900', questions: 50, minutes: 45, pass: 700, domains: [
    { id: 'concepts', name: 'Cloud concepts', weight: 28 }, { id: 'services', name: 'Azure architecture and services', weight: 39 },
    { id: 'manage', name: 'Azure management and governance', weight: 33 }] },
  az104: { cloud: 'azure', name: 'Azure Administrator', code: 'AZ-104', questions: 50, minutes: 100, pass: 700, domains: [
    { id: 'identity', name: 'Identities and governance', weight: 24 }, { id: 'storage', name: 'Storage', weight: 19 }, { id: 'compute', name: 'Compute', weight: 24 },
    { id: 'network', name: 'Virtual networking', weight: 19 }, { id: 'monitor', name: 'Monitor and maintain', weight: 14 }] },
  // The weights are from Google's exam guides. Google says "50 to 60" questions and does not publish a pass mark.
  ace: { cloud: 'gcp', name: 'Associate Cloud Engineer', code: 'ACE', questions: 55, minutes: 120, domains: [
    { id: 'setup', name: 'Setting up an environment', weight: 20 }, { id: 'build', name: 'Planning and implementing', weight: 30 },
    { id: 'operate', name: 'Successful operation', weight: 30 }, { id: 'access', name: 'Access and security', weight: 20 }] },
  pca: { cloud: 'gcp', name: 'Professional Cloud Architect', code: 'PCA', questions: 55, minutes: 120, domains: [
    { id: 'design', name: 'Designing and planning', weight: 25 }, { id: 'provision', name: 'Managing and provisioning', weight: 17.5 }, { id: 'secure', name: 'Security and compliance', weight: 17.5 },
    { id: 'optimize', name: 'Analyzing and optimizing', weight: 15 }, { id: 'implement', name: 'Managing implementation', weight: 12.5 }, { id: 'excel', name: 'Operations excellence', weight: 12.5 }] },
  ocif: { cloud: 'oci', name: 'OCI Foundations', code: '1Z0-1085', questions: 55, minutes: 85, domains: [
    { id: 'concepts', name: 'Cloud concepts', weight: 15 }, { id: 'core', name: 'Core OCI services', weight: 45 },
    { id: 'security', name: 'Security and compliance', weight: 20 }, { id: 'pricing', name: 'Pricing, billing and support', weight: 20 }] },
  ocia: { cloud: 'oci', name: 'OCI Architect Associate', code: '1Z0-1072', questions: 55, minutes: 90, domains: [
    { id: 'identity', name: 'Identity and access', weight: 20 }, { id: 'network', name: 'Networking', weight: 30 },
    { id: 'compute', name: 'Compute', weight: 20 }, { id: 'storage', name: 'Storage', weight: 15 }, { id: 'balance', name: 'Load balancing and databases', weight: 15 }] },
};
export const TOPICS = { finops: 'FinOps framework and practice', allocation: 'Tagging, allocation and showback', focus: 'FOCUS cost and usage data', billing: 'Billing and pricing', shared: 'Shared responsibility', wellarch: 'Well-Architected', storage: 'Storage tiers and lifecycle', databases: 'Managed databases', network: 'Networking and hybrid', security: 'IAM and security', serverless: 'Serverless and decoupling', dr: 'Disaster recovery', basics: 'Cloud basics and service types', governance: 'Governance and infrastructure as code', compute: 'Virtual machines and web apps', monitor: 'Monitoring and backup', terraform: 'Terraform and infrastructure as code' };

const list = [];
/** right and wrong are lists of [answer, why]. */
const q = (id, domain, topic, lab, text, right, wrong) => {
  // A fixed shuffle per question: the letters stay the same between visits, but the right answer is not always first.
  let seed = [...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7);
  const options = [...right.map((o) => [...o, true]), ...wrong.map((o) => [...o, false])];
  for (let i = options.length - 1; i > 0; i--) { seed = (seed * 1103515245 + 12345) >>> 0; const j = (seed >>> 8) % (i + 1); [options[i], options[j]] = [options[j], options[i]]; }
  list.push({ id, exam: id.split('-')[0], domain, topic, lab, text, options: options.map(([t, why]) => [t, why]), correct: options.flatMap((o, i) => (o[2] ? [i] : [])) });
};

// ---------- CLF-C02: Cloud Concepts ----------
q('clf-01', 'concepts', 'wellarch', null, 'A shop buys servers for its busiest week of the year. They sit almost idle for the other 51 weeks. Which benefit of the cloud solves this most directly?',
  [['Stop guessing capacity', 'You add capacity when demand rises and remove it when demand falls, so you never pay all year for the peak.']],
  [['Go global in minutes', 'That is about deploying near customers in other countries. The shop has a sizing problem, not a location problem.'], ['Benefit from massive economies of scale', 'True of AWS prices in general, but it does not explain why idle servers go away.'], ['Stop spending money running data centers', 'Helpful, but a company can leave its data center and still run too many servers.']]);
q('clf-02', 'concepts', 'billing', null, 'A finance director asks what "trade fixed expense for variable expense" means. Which example fits?',
  [['Paying by the second for instances instead of buying servers for three years', 'The upfront purchase (fixed) becomes a bill that follows use (variable).']],
  [['Paying three years upfront for a Reserved Instance', 'That turns a variable cost back into a commitment. It is cheaper, but it is the opposite of this idea.'], ['Hiring staff to maintain a data center', 'Salaries are a fixed cost you keep, whatever the workload does.'], ['Moving from one colocation provider to another', 'You would still pay a fixed fee for space and hardware.']]);
q('clf-03', 'concepts', 'wellarch', 'lab6', 'A team changes production by hand and cannot say who changed what. They want every change reviewed and repeatable. Which Well-Architected pillar covers this most directly?',
  [['Operational Excellence', 'It covers operations as code, small reversible changes and learning from failures.']],
  [['Performance Efficiency', 'That pillar is about choosing and sizing the right resources.'], ['Sustainability', 'That pillar is about lowering the environmental impact of the workload.'], ['Cost Optimization', 'That pillar is about not paying for what you do not need.']]);
q('clf-04', 'concepts', 'wellarch', null, 'Which TWO are pillars of the AWS Well-Architected Framework?',
  [['Reliability', 'One of the six. It covers recovering from failure and meeting demand.'], ['Sustainability', 'The sixth pillar, added in 2021.']],
  [['Elasticity', 'An important cloud property, but not a pillar. It supports several of them.'], ['Agility', 'A benefit of the cloud, not a pillar.'], ['Portability', 'Useful when you avoid lock-in, but it is not one of the six pillars.']]);
q('clf-05', 'concepts', 'dr', 'lab7', 'A website runs on two instances in two Availability Zones behind a load balancer. One zone loses power and customers notice nothing. Which concept is this?',
  [['High availability', 'The system keeps working when one part fails, because a healthy copy is already running elsewhere.']],
  [['Scalability', 'That is about handling more load. The load did not change here.'], ['Durability', 'That is about not losing stored data.'], ['Edge caching', 'That is about answering from a location near the user.']]);
q('clf-06', 'concepts', 'wellarch', null, 'A company wants to move an application to AWS quickly and change nothing about it for now. Which migration strategy is this?',
  [['Rehost', 'Also called lift and shift: the same servers, now on EC2.']],
  [['Refactor', 'This redesigns the application, for example into serverless functions. It takes the longest.'], ['Repurchase', 'This replaces the application with another product, usually software as a service.'], ['Replatform', 'This makes a few targeted improvements on the way, such as moving the database to RDS.']]);
q('clf-07', 'concepts', 'shared', null, 'A startup wants to run code without managing servers, operating systems or scaling. Which cloud model describes AWS Lambda best for them?',
  [['A managed, serverless compute service', 'AWS runs the servers and the scaling. The startup brings only its code and settings.']],
  [['Infrastructure as a service, like EC2', 'With EC2 the customer still patches the operating system and plans scaling.'], ['Software as a service', 'That is a finished application for end users, such as web mail.'], ['A private cloud', 'That is infrastructure used by a single organisation.']]);

// ---------- CLF-C02: Security and Compliance ----------
q('clf-08', 'security', 'shared', 'lab3', 'A company runs a database that it installed itself on an EC2 instance. A critical operating system patch comes out. Who installs it?',
  [['The customer', 'With EC2, AWS looks after the hardware and the hypervisor. Everything from the guest operating system up belongs to the customer.']],
  [['AWS, automatically', 'AWS never logs in to your instances. It patches the hosts underneath them.'], ['AWS, once the customer opens a support case', 'Support can advise, but does not patch the guest operating system.'], ['Nobody, because the instance is replaced every month', 'EC2 instances are not replaced on a schedule.']]);
q('clf-09', 'security', 'shared', 'lab9', 'The same company moves that database to Amazon RDS. Which task is still theirs?',
  [['Deciding who may connect, with security groups and database users', 'Access and data always stay with the customer, even with managed services.']],
  [['Patching the operating system', 'With RDS this moves to AWS. You choose the maintenance window.'], ['Replacing failed disks', 'Hardware is always the job of AWS.'], ['Installing the database engine', 'AWS installs it when you create the instance.']]);
q('clf-10', 'security', 'shared', null, 'Which TWO are always the responsibility of AWS?',
  [['Physical security of the data centers', 'Security "of" the cloud: buildings, power, hardware and the global network.'], ['Destroying disks that are taken out of service', 'AWS handles storage hardware from delivery to destruction.']],
  [['Classifying customer data', 'Only the customer knows what the data is and how sensitive it is.'], ['Turning on MFA for IAM users', 'IAM settings belong to the customer.'], ['Choosing which ports a security group opens', 'Network settings belong to the customer.']]);
q('clf-11', 'security', 'security', 'lab4', 'An application on EC2 has to read files from S3. What is the recommended way to give it access?',
  [['An IAM role attached to the instance', 'The instance gets temporary credentials that renew by themselves. Nothing is stored on the disk.']],
  [['Access keys in a configuration file on the instance', 'Long-lived keys leak through backups, images and code repositories.'], ['The root user access key', 'The root user can do everything. It should have no access keys at all.'], ['A public bucket', 'Then the whole internet can read the files, not only this application.']]);
q('clf-12', 'security', 'security', null, 'What should you do FIRST to protect a new AWS account?',
  [['Turn on MFA for the root user, and stop using it for daily work', 'The root user cannot be limited by IAM policies, so it needs the strongest protection.']],
  [['Share the root password with the operations team', 'Shared credentials make it impossible to tell who did what.'], ['Create access keys for the root user', 'Root keys are the most dangerous credentials you can have.'], ['Buy AWS Shield Advanced', 'That is for large DDoS risks. It does nothing for account sign-in.']]);
q('clf-13', 'security', 'security', null, 'A security team wants AWS to watch its accounts continuously and report signs of attack, such as an instance contacting a known malware server. Which service fits?',
  [['Amazon GuardDuty', 'It analyses CloudTrail events, VPC flow logs and DNS logs, and reports suspicious behaviour.']],
  [['Amazon Inspector', 'It looks for known software vulnerabilities and unintended network exposure, not for attacks in progress.'], ['AWS Artifact', 'It is the place to download compliance reports.'], ['Amazon Macie', 'It finds sensitive data, such as credit card numbers, in S3.']]);
q('clf-14', 'security', 'security', 'lab12', 'Attackers send SQL injection attempts to a website behind an Application Load Balancer. Which service blocks those requests?',
  [['AWS WAF', 'It inspects each HTTP request and blocks patterns such as SQL injection and cross-site scripting.']],
  [['AWS Shield Standard', 'It protects against common network and transport layer DDoS attacks. It does not look inside the request.'], ['Security groups', 'They filter by address and port. An attack over allowed HTTPS looks like any other visitor.'], ['AWS KMS', 'It manages encryption keys.']]);
q('clf-15', 'security', 'security', null, 'An auditor asks for the SOC 2 report of AWS. Where do you get it?',
  [['AWS Artifact', 'The self-service portal for AWS compliance reports and agreements.']],
  [['AWS Config', 'It records how your own resources are set up and checks them against rules.'], ['AWS CloudTrail', 'It records API calls made in your account.'], ['AWS Trusted Advisor', 'It gives recommendations about your account.']]);
q('clf-16', 'security', 'security', 'lab5', 'Someone deleted a production security group yesterday. Which service shows who did it, and when?',
  [['AWS CloudTrail', 'It records API calls: who made the call, from which address, and when.']],
  [['Amazon CloudWatch metrics', 'They show numbers such as CPU load, not who did something.'], ['VPC Flow Logs', 'They record network traffic, not API calls.'], ['AWS Health Dashboard', 'It shows events on the AWS side that affect you.']]);
q('clf-17', 'security', 'security', 'lab8', 'An IAM user has one policy that allows s3:* and another that denies s3:DeleteObject. What happens when the user deletes an object?',
  [['The request is denied', 'An explicit deny always wins, no matter how many policies allow the action.']],
  [['The request is allowed, because the allow is broader', 'How broad a statement is does not matter. Deny beats allow.'], ['The request is allowed, because the allow was attached first', 'The order of policies has no effect.'], ['AWS asks an administrator to decide', 'There is no such step. The decision is automatic.']]);

// ---------- CLF-C02: Cloud Technology and Services ----------
q('clf-18', 'tech', 'storage', 'lab2', 'A company must keep audit files for seven years. They are almost never read, and waiting 12 hours for one is fine. Which S3 storage class costs least?',
  [['S3 Glacier Deep Archive', 'The lowest storage price. Standard retrieval takes up to 12 hours and the minimum storage time is 180 days.']],
  [['S3 Standard', 'Made for data you read often. It would cost many times more here.'], ['S3 Standard-IA', 'Cheaper than Standard, but it still gives access in milliseconds, which nobody needs here.'], ['S3 Glacier Instant Retrieval', 'You would pay for millisecond access that is not needed.']]);
q('clf-19', 'tech', 'storage', null, 'Several Linux servers in different Availability Zones must read and write the same files at the same time. Which service fits?',
  [['Amazon EFS', 'A shared network file system that many instances in several zones can mount together.']],
  [['Amazon EBS', 'A disk for one instance in one zone. Multi-Attach exists, but only within one zone and for special file systems.'], ['Instance store', 'Temporary storage inside one host. It is lost when the instance stops.'], ['Amazon S3 Glacier Deep Archive', 'An archive for objects, not a file system.']]);
q('clf-20', 'tech', 'databases', 'lab9', 'A game needs a key-value database with single-digit millisecond answers at any scale and no servers to manage. Which service fits?',
  [['Amazon DynamoDB', 'A serverless NoSQL database made for exactly this.']],
  [['Amazon RDS for MySQL', 'A relational database on instances whose size you choose and manage.'], ['Amazon Redshift', 'A data warehouse for analysing large amounts of data.'], ['Amazon Neptune', 'A graph database for highly connected data.']]);
q('clf-21', 'tech', 'network', 'lab1', 'What makes a subnet public?',
  [['Its route table sends 0.0.0.0/0 to an internet gateway', 'The route decides. The name and the size of the subnet do not matter.']],
  [['Its name contains "public"', 'A name is only a label. This is a common and expensive mistake.'], ['Its security group allows port 80', 'Security groups belong to instances, not subnets, and they do not create a path to the internet.'], ['Its route table sends 0.0.0.0/0 to a NAT gateway', 'That is typical of a private subnet: it can go out, but nobody can come in.']]);
q('clf-22', 'tech', 'network', null, 'A bank needs a private connection from its data center to AWS with steady bandwidth, and it must not use the public internet. Which service fits?',
  [['AWS Direct Connect', 'A dedicated line between your network and AWS.']],
  [['AWS Site-to-Site VPN', 'Encrypted and quick to set up, but it runs over the public internet.'], ['Amazon CloudFront', 'A content delivery network for visitors.'], ['VPC peering', 'It connects two VPCs, not a data center.']]);
q('clf-23', 'tech', 'serverless', 'lab10', 'An online shop loses orders when its order processor is down. Orders must wait safely until the processor is back. Which service helps?',
  [['Amazon SQS', 'The queue keeps every message until a worker has processed and deleted it, for up to 14 days.']],
  [['Amazon CloudFront', 'It caches content near visitors and does not store orders.'], ['Amazon Route 53', 'It answers DNS questions.'], ['Elastic Load Balancing', 'It spreads requests over servers. If none is healthy, the request fails.']]);
q('clf-24', 'tech', 'serverless', 'lab10', 'One "order paid" message has to reach the invoice, shipping and email systems at the same time. Which service is made for this?',
  [['Amazon SNS', 'Publish once, and every subscriber gets its own copy.']],
  [['Amazon SQS with one queue', 'Each message goes to one worker, so the three systems would take messages from each other.'], ['AWS Step Functions', 'It runs steps in a workflow. It can do this, but it is not a publish and subscribe service.'], ['Amazon EFS', 'It is a file system.']]);
q('clf-25', 'tech', 'network', 'lab7', 'Visitors reach a site through www.example.com. Which AWS service turns that name into an address?',
  [['Amazon Route 53', 'The DNS service of AWS.']],
  [['AWS Certificate Manager', 'It issues TLS certificates for names, but does not answer DNS queries.'], ['Amazon VPC', 'It is your private network.'], ['AWS Global Accelerator', 'It gives you fixed addresses that lead to the nearest healthy location. It is not DNS.']]);
q('clf-26', 'tech', 'wellarch', 'lab1', 'A team wants to describe its AWS resources in template files using a service that belongs to AWS. Which one?',
  [['AWS CloudFormation', 'The AWS service for infrastructure as code. Terraform, used in these labs, does the same job but comes from HashiCorp.']],
  [['AWS Config', 'It records and checks configuration. It does not create your infrastructure.'], ['Amazon Athena', 'It runs SQL queries on files in S3.'], ['AWS Systems Manager Session Manager', 'It opens a shell on an instance without SSH.']]);
q('clf-27', 'tech', 'network', null, 'A video site has viewers around the world who complain about slow loading. The files are in S3 in one Region. What helps most?',
  [['Put Amazon CloudFront in front of the bucket', 'Copies are kept at edge locations close to the viewers.']],
  [['Use larger EC2 instances', 'The files come from S3, and distance is the problem.'], ['Move the bucket to another Availability Zone', 'S3 Standard already uses at least three zones, and zones are close together.'], ['Turn on S3 Versioning', 'It keeps old copies of files. It does not make them faster.']]);

// ---------- CLF-C02: Billing, Pricing, and Support ----------
q('clf-28', 'billing', 'billing', null, 'A nightly job can be interrupted and started again without harm. Which EC2 purchasing option is cheapest?',
  [['Spot Instances', 'Spare capacity at up to 90% off. AWS can take it back with two minutes of notice, which this job can handle.']],
  [['On-Demand Instances', 'No commitment, but the full price.'], ['Dedicated Hosts', 'A whole physical server for you. Useful for some licences, and expensive.'], ['A three-year Reserved Instance', 'You commit to steady use around the clock, but this job runs only at night.']]);
q('clf-29', 'billing', 'billing', null, 'A manager wants an email before this month\'s AWS cost passes $500. Which tool does that?',
  [['AWS Budgets', 'It compares actual or forecast cost with a limit you set, and sends an alert.']],
  [['AWS Cost Explorer', 'It shows and forecasts spending in charts, but it is a tool you look at. Alerts on a limit are the job of Budgets.'], ['AWS Pricing Calculator', 'It estimates the cost of something you have not built yet.'], ['AWS Cost and Usage Report', 'The most detailed data about your costs, delivered as files.']]);
q('clf-30', 'billing', 'billing', null, 'A company will use a steady amount of compute for three years, but expects to switch instance families and to move some work to Lambda. Which discount fits best?',
  [['Compute Savings Plans', 'You commit to an amount of dollars per hour. It applies to EC2 of any family, size or Region, and to Fargate and Lambda.']],
  [['Standard Reserved Instances', 'They are tied to an instance family and do not cover Lambda.'], ['EC2 Instance Savings Plans', 'A bigger discount, but only for one instance family in one Region.'], ['Spot Instances', 'Cheap, but AWS can take them back, so they do not suit a steady base load.']]);
q('clf-31', 'billing', 'billing', null, 'A company has 12 AWS accounts and wants one bill and shared volume discounts. What should it use?',
  [['Consolidated billing in AWS Organizations', 'Use from all accounts is added up on one bill, which reaches volume discounts sooner.']],
  [['One IAM user per department', 'Users live inside an account. They do not join bills together.'], ['AWS Budgets in every account', 'It sends alerts, but does not combine anything.'], ['VPC peering between the accounts', 'It connects networks, not bills.']]);
q('clf-32', 'billing', 'billing', null, 'Which TWO usually add to an AWS bill?',
  [['Data transferred out from AWS to the internet', 'You pay per gigabyte after a free monthly amount.'], ['Storage that no instance uses, such as an unattached EBS volume', 'You pay for the space you reserved, whether or not anything uses it.']],
  [['Data transferred in from the internet', 'Data into AWS is generally free.'], ['IAM users and roles', 'IAM has no charge.'], ['An S3 gateway endpoint', 'Gateway endpoints for S3 and DynamoDB are free.']]);
q('clf-33', 'billing', 'billing', null, 'A team is planning an application and wants to estimate its monthly cost before building anything. Which tool should it use?',
  [['AWS Pricing Calculator', 'You enter the services you plan to use, and it estimates the cost. No account is needed.']],
  [['AWS Cost Explorer', 'It analyses what you have already spent.'], ['AWS Trusted Advisor', 'It checks resources that already exist.'], ['AWS Budgets', 'It tracks real costs against a limit.']]);
q('clf-34', 'billing', 'billing', null, 'A small company runs production on AWS. It wants to reach support engineers by phone and chat at any hour, for the lowest price. Which option fits?',
  [['AWS Business Support+', 'The lowest-priced paid plan, with round-the-clock access to engineers. It takes the place of the older Developer and Business plans.']],
  [['AWS Basic Support', 'It is free and comes with every account, but technical cases with engineers are not included.'], ['AWS Enterprise Support', 'It adds a technical account manager and faster response, at a much higher price.'], ['AWS re:Post', 'A free community site for questions. Nobody there promises an answer.']]);

// ---------- SAA-C03: Design Secure Architectures ----------
q('saa-01', 'secure', 'network', 'lab8', 'Instances in private subnets read large files from S3 through a NAT gateway. Security says the traffic must not go through the internet, and finance wants lower costs. What should you do?',
  [['Create a gateway endpoint for S3 and add it to the route tables of the private subnets', 'Traffic stays inside the AWS network, the endpoint is free, and the NAT gateway no longer charges for that data.']],
  [['Move the instances to public subnets', 'This exposes the servers and still uses public S3 addresses.'], ['Create an interface endpoint for S3 in every subnet', 'It works and is private, but it costs money per hour and per gigabyte. The gateway endpoint is free.'], ['Replace the NAT gateway with a NAT instance', 'The traffic still leaves through the internet gateway.']]);
q('saa-02', 'secure', 'security', 'lab8', 'A role allows s3:GetObject on a bucket. The bucket policy denies all requests that do not come through one VPC endpoint. A developer uses the role from a laptop. What happens?',
  [['Access is denied, because the explicit deny in the bucket policy applies', 'The request does not carry the right aws:SourceVpce, so the Deny statement matches. An explicit deny beats every allow.']],
  [['Access is allowed, because the role allows it', 'An allow in one policy never cancels a deny in another.'], ['Access is allowed, because bucket policies only affect other accounts', 'They apply to every request to the bucket, including from the same account.'], ['Access is allowed after the developer signs in with MFA', 'Nothing in these policies mentions MFA.']]);
q('saa-03', 'secure', 'databases', 'lab9', 'Web, application and database servers run in one VPC. Only the application servers may reach the database. Servers are added and removed all day. What is the best rule for the database security group?',
  [['Allow port 5432 from the security group of the application servers', 'Every current and future member of that group is covered. There are no addresses to maintain.']],
  [['Allow port 5432 from the CIDR range of the VPC', 'Then the web servers could also reach the database.'], ['Allow port 5432 from the current IP address of each application server', 'The list would be out of date as soon as a server is replaced.'], ['Allow port 5432 from 0.0.0.0/0 and rely on the password', 'This opens the database port to anyone who can reach it. A password should never be the only barrier.']]);
q('saa-04', 'secure', 'security', null, 'An application uses a database password that must change every 30 days without a new deployment. Which solution takes the least effort?',
  [['Store it in AWS Secrets Manager and turn on automatic rotation', 'Rotation is built in for RDS, and the application reads the current value when it needs it.']],
  [['Store it in an environment variable and redeploy every month', 'This is manual work, and it needs the deployment you wanted to avoid.'], ['Store it in the source code, encrypted', 'Every change still needs a new release.'], ['Store it in Systems Manager Parameter Store as a SecureString', 'It is encrypted, but Parameter Store has no built-in rotation.']]);
q('saa-05', 'secure', 'security', null, 'Company policy says: encrypt S3 data with a key that we control, and record every use of that key. Which option meets both needs?',
  [['SSE-KMS with a customer managed key', 'You write the key policy, and CloudTrail records each use of the key.']],
  [['SSE-S3', 'S3 manages the key. You cannot control it or see its use.'], ['SSE-KMS with the AWS managed key', 'Its use is recorded, but you cannot change its policy.'], ['S3 Versioning', 'It keeps old versions of objects. It is not encryption.']]);
q('saa-06', 'secure', 'network', 'lab9', 'Servers in a private subnet must download updates from the internet, but nobody on the internet may open a connection to them. What do you add?',
  [['A NAT gateway in a public subnet, and a 0.0.0.0/0 route to it from the private subnet', 'It allows connections out and the replies back in, and nothing else.']],
  [['A NAT gateway in the private subnet', 'A public NAT gateway needs a route to an internet gateway, so it has to be in a public subnet.'], ['An internet gateway route in the private subnet', 'That makes the subnet public, and the servers still have no public address.'], ['An S3 gateway endpoint', 'It reaches S3 only, not the update servers of other companies.']]);
q('saa-07', 'secure', 'security', 'lab12', 'A site runs on an Application Load Balancer. It needs HTTPS with a certificate that renews by itself, and protection from SQL injection. Which TWO do you add?',
  [['An ACM certificate on an HTTPS listener', 'Public ACM certificates cost nothing with a load balancer, and renew by themselves while the validation record stays in DNS.'], ['An AWS WAF web ACL associated with the load balancer', 'WAF inspects requests and blocks SQL injection.']],
  [['A self-signed certificate on each web server', 'Browsers would show a warning, and nothing would renew it.'], ['AWS Shield Advanced', 'It is for DDoS protection, not for SQL injection by itself.'], ['A network ACL that blocks port 80', 'It cannot see SQL injection, which arrives over HTTPS.']]);
q('saa-08', 'secure', 'security', null, 'A company uses AWS Organizations. No account except the security account may ever turn off CloudTrail, not even an administrator in that account. What do you use?',
  [['A service control policy that denies cloudtrail:StopLogging and cloudtrail:DeleteTrail', 'An SCP limits everyone in a member account, including administrators and the root user.']],
  [['An IAM policy on each administrator', 'Administrators can remove policies from themselves.'], ['A security group', 'It filters network traffic, not API calls.'], ['An AWS Config rule', 'It reports the problem after it has happened. It does not prevent it.']]);
q('saa-09', 'secure', 'network', 'lab8', 'A SaaS provider wants to offer its service to hundreds of customer VPCs privately. Some customers use the same address ranges. Which solution fits?',
  [['AWS PrivateLink: the provider creates an endpoint service, and customers create interface endpoints', 'Each customer sees a private address in its own VPC, so overlapping ranges do not matter. Only this one service is exposed.']],
  [['VPC peering with each customer', 'Peering does not work with overlapping ranges, and it would open the whole network.'], ['One transit gateway for all customers', 'It cannot route between networks with the same addresses.'], ['A public Network Load Balancer', 'The service would then be on the internet.']]);
q('saa-10', 'secure', 'security', 'lab4', 'An auditor from another company needs read access to your account for two weeks. What is the safest way?',
  [['Create a role that trusts the auditor\'s account, with an external ID, and delete it afterwards', 'The auditor gets temporary credentials. The external ID prevents the "confused deputy" problem.']],
  [['Create an IAM user and email the access keys', 'Long-lived keys by email are easily leaked and easily forgotten.'], ['Give the auditor the root password', 'The root user has no limits at all.'], ['Make the needed resources public', 'Then everyone can read them.']]);

// ---------- SAA-C03: Design Resilient Architectures ----------
q('saa-11', 'resilient', 'databases', 'lab9', 'A production RDS database must keep working if an Availability Zone fails, with no change to the application. What do you use?',
  [['A Multi-AZ deployment', 'A standby in another zone is kept up to date synchronously. On failure, the same endpoint name points to the standby.']],
  [['A read replica in the same Region', 'It is copied asynchronously, has a different endpoint, and has to be promoted by hand. It is for read traffic.'], ['Daily snapshots', 'Restoring takes time, and you lose what was written after the snapshot.'], ['A larger instance class', 'One large instance is still one instance in one zone.']]);
q('saa-12', 'resilient', 'dr', null, 'A company needs its application back within minutes if a whole Region fails, and will pay for a small copy that always runs in another Region. Which strategy is this?',
  [['Warm standby', 'A small but complete copy runs all the time, and you scale it up when you need it.']],
  [['Backup and restore', 'The cheapest option, but rebuilding everything from backups takes hours.'], ['Pilot light', 'Only the core, such as the replicated data, is running. Servers must first be started, so it is slower.'], ['Multi-site active/active', 'Both Regions serve full traffic all the time. It is the fastest, and costs much more than a small copy.']]);
q('saa-13', 'resilient', 'dr', null, 'A company accepts losing at most 15 minutes of data, and at most 4 hours of downtime. Which statement is correct?',
  [['The RPO is 15 minutes and the RTO is 4 hours', 'The recovery point objective is about data loss. The recovery time objective is about downtime.']],
  [['The RTO is 15 minutes and the RPO is 4 hours', 'These are the wrong way round. Remember: P for the point in time you go back to.'], ['Both are 4 hours', 'The 15 minutes is a separate limit, for data loss.'], ['The SLA is 15 minutes', 'An SLA is a promise a provider makes to customers.']]);
q('saa-14', 'resilient', 'serverless', 'lab10', 'A web tier sends image jobs straight to a processing tier. When traffic peaks, jobs are lost. What makes the design more resilient with the least effort?',
  [['Put an SQS queue between the tiers and scale the workers on queue length', 'The queue absorbs the peak, and jobs wait instead of failing.']],
  [['Use bigger web servers', 'The processing tier is what falls behind.'], ['Have the web tier try again forever', 'Retries add load at the worst moment, and jobs still disappear if the web server stops.'], ['Send the jobs by email', 'Email gives no reliable way to process, retry or count work.']]);
q('saa-15', 'resilient', 'serverless', 'lab10', 'A Lambda function reads an SQS queue. One badly formed message fails again and again, and holds up the work. What should you set up?',
  [['A dead-letter queue with a maximum receive count', 'After a set number of tries the message moves aside, where you can inspect it and send it back later.']],
  [['A longer message retention period', 'The bad message would only stay longer.'], ['A shorter visibility timeout', 'The message would come back faster and fail more often.'], ['A second Lambda function on the same queue', 'It would fail on the same message.']]);
q('saa-16', 'resilient', 'network', 'lab7', 'An Auto Scaling group runs two instances in one Availability Zone behind an Application Load Balancer. What is the most effective change for availability?',
  [['Spread the group over at least two Availability Zones', 'One zone can then fail while the other still serves visitors.']],
  [['Use a Network Load Balancer instead', 'The type of load balancer does not help if every server is in one zone.'], ['Double the number of instances in the same zone', 'All of them would still fail together.'], ['Turn on detailed monitoring', 'You would learn about the failure sooner, but it would still happen.']]);
q('saa-17', 'resilient', 'storage', 'lab2', 'Users sometimes overwrite or delete important files in S3 by mistake. What protects the data with the least effort?',
  [['Turn on S3 Versioning', 'Overwritten and deleted objects keep their earlier versions, so you can bring them back.']],
  [['Use S3 One Zone-IA', 'It keeps the data in a single zone. It is less resilient, not more.'], ['Copy the bucket to EBS every night', 'This is extra work, and changes made during the day are lost.'], ['Turn on S3 Transfer Acceleration', 'It speeds up uploads over long distances.']]);
q('saa-18', 'resilient', 'databases', null, 'A global application needs a relational database with fast local reads on three continents, and recovery from a Region failure in about a minute. What fits?',
  [['Amazon Aurora Global Database', 'It replicates to other Regions, usually in under a second, and a secondary Region can take over.']],
  [['RDS Multi-AZ', 'It protects against a zone failure inside one Region only.'], ['DynamoDB global tables', 'They work across Regions, but DynamoDB is not a relational database.'], ['ElastiCache in each Region', 'A cache is not the main database.']]);
q('saa-19', 'resilient', 'network', 'lab7', 'Route 53 should send visitors to a backup site when the main site stops answering. Which TWO do you need?',
  [['A health check on the main site', 'Route 53 has to know when the main site is down.'], ['Failover routing with a primary and a secondary record', 'The secondary record is used while the primary is unhealthy.']],
  [['Weighted routing with 50/50 weights', 'Half of the visitors would go to the backup site all the time.'], ['A private hosted zone', 'It only answers inside your VPCs, not for public visitors.'], ['A longer TTL on the records', 'It makes failover slower, because clients keep the old answer.']]);

// ---------- SAA-C03: Design High-Performing Architectures ----------
q('saa-20', 'performing', 'databases', null, 'Reports slow down a busy RDS for PostgreSQL database. The reports only read data, and may be a few seconds behind. What do you do?',
  [['Create a read replica and point the reports at it', 'The reading work moves to another instance. Copying is asynchronous, so a few seconds of delay is normal.']],
  [['Turn on Multi-AZ and use the standby for reports', 'The standby of a Multi-AZ instance deployment does not accept connections. Only a Multi-AZ cluster has readable standbys.'], ['Take a snapshot before every report', 'This is slow, and needs a restored database each time.'], ['Move the database to S3 Glacier', 'Glacier is an archive, not a database.']]);
q('saa-21', 'performing', 'databases', null, 'A DynamoDB table gets millions of repeated reads of the same popular items and needs microsecond answers. What do you add?',
  [['DynamoDB Accelerator (DAX)', 'A cache made for DynamoDB. It answers in microseconds with little change to the code.']],
  [['A global secondary index', 'It helps to query by another attribute. It does not cache.'], ['An RDS read replica', 'Read replicas belong to RDS, not to DynamoDB.'], ['DynamoDB Streams', 'They report changes to items. They do not speed up reads.']]);
q('saa-22', 'performing', 'network', 'lab11', 'Twenty VPCs and two data centers all have to reach each other. Which design is easiest to manage?',
  [['A transit gateway with an attachment for each VPC and each VPN or Direct Connect', 'A hub: one attachment per network, instead of a connection for every pair.']],
  [['VPC peering between every pair', 'Twenty VPCs need 190 peering connections, and peering does not pass traffic on to a third network.'], ['One internet gateway shared by all VPCs', 'An internet gateway belongs to one VPC, and this traffic should stay private.'], ['A NAT gateway in each VPC', 'NAT gateways give access out to the internet. They do not join networks.']]);
q('saa-23', 'performing', 'network', 'lab11', 'VPC A is peered with VPC B, and VPC B is peered with VPC C. Servers in A cannot reach C. Why?',
  [['VPC peering is not transitive', 'A needs its own peering with C, or all three need a transit gateway.']],
  [['Peering works in one direction only', 'It works both ways, as long as both sides have routes.'], ['Security groups cannot allow traffic from another VPC', 'They can, by address range.'], ['VPC B needs an internet gateway', 'Peering traffic never uses the internet.']]);
q('saa-24', 'performing', 'storage', null, 'A database on EC2 needs steady 60,000 IOPS with very low latency, and must survive an instance stop. Which storage fits?',
  [['EBS Provisioned IOPS SSD (io2 Block Express)', 'Made for critical databases that need high and predictable IOPS. The data stays when the instance stops.']],
  [['Instance store', 'Very fast, but the data is lost when the instance stops.'], ['EBS Throughput Optimized HDD (st1)', 'Good for large sequential reads such as logs. It has very low IOPS.'], ['Amazon S3 Standard', 'Object storage cannot be the disk of a database.']]);
q('saa-25', 'performing', 'network', null, 'A multiplayer game uses UDP and needs very low latency and fixed IP addresses. Which load balancer do you choose?',
  [['Network Load Balancer', 'It works at layer 4, supports UDP, and has a fixed address in each zone.']],
  [['Application Load Balancer', 'It handles HTTP, HTTPS and gRPC, not UDP, and its addresses change.'], ['Gateway Load Balancer', 'It is for running firewalls and other network appliances.'], ['Classic Load Balancer', 'An old generation, with no UDP support.']]);
q('saa-26', 'performing', 'serverless', 'lab10', 'When a file arrives in S3, three separate teams must each process it at their own speed, and may each fall behind. Which design is best?',
  [['S3 sends the event to an SNS topic, with one SQS queue for each team', 'The fan-out pattern: each team gets its own copy and its own buffer.']],
  [['All three teams read one SQS queue', 'Each message would reach only one of them.'], ['S3 calls three Lambda functions one after another', 'A failure in one would hold up the others, and nothing buffers the work.'], ['The teams list the bucket every minute', 'It is slow, costs requests, and makes it easy to miss or repeat files.']]);
q('saa-27', 'performing', 'serverless', null, 'An API on Lambda is fast most of the time, but slow for the first user after a quiet period. Which feature fixes this directly?',
  [['Provisioned concurrency', 'It keeps a set number of environments started, so there is no cold start.']],
  [['Reserved concurrency', 'It guarantees and limits how many copies can run. It does not start them early.'], ['A longer timeout', 'The slow request would still be slow.'], ['A dead-letter queue', 'It keeps events that failed. It has no effect on speed.']]);

// ---------- SAA-C03: Design Cost-Optimized Architectures ----------
q('saa-28', 'cost', 'storage', 'lab2', 'Logs in S3 are read often for 30 days, rarely for the next 60, and must then be kept for one year. Which setup costs least with no manual work?',
  [['A lifecycle rule: Standard, then Standard-IA after 30 days, Glacier Flexible Retrieval after 90, and delete after one year', 'Each stage matches how the data is used, and the rule runs by itself.']],
  [['Keep everything in S3 Standard', 'You would pay the highest storage price for data that nobody reads.'], ['Upload straight to Glacier Deep Archive', 'The first 30 days need quick, frequent access. Deep Archive takes hours, and charges for retrieval.'], ['A person moves the files every month', 'It is manual work, and easily forgotten.']]);
q('saa-29', 'cost', 'storage', null, 'Objects in a bucket are read in ways nobody can predict. The team wants to save money with no retrieval fees and no tuning. Which storage class fits?',
  [['S3 Intelligent-Tiering', 'It moves each object between tiers based on real use, for a small monitoring fee and with no retrieval charges.']],
  [['S3 Standard-IA', 'It charges for each retrieval, which gets expensive if objects turn out to be popular.'], ['S3 One Zone-IA', 'It has retrieval fees too, and only one zone.'], ['S3 Glacier Flexible Retrieval', 'You would wait minutes or hours for objects.']]);
q('saa-30', 'cost', 'billing', null, 'A web application always needs four instances, sometimes ten, and runs a batch job at night that can restart. What is the cheapest sensible mix?',
  [['Savings Plans for the four, On-Demand for the extra web servers, Spot for the batch job', 'Commit to the steady base, pay the full price only for the peaks, and use Spot where interruptions do no harm.']],
  [['On-Demand for everything', 'Flexible, but it gives up every discount.'], ['Spot for everything', 'AWS could take back all the web servers at once.'], ['Reserved Instances for ten instances', 'You would pay for six that are idle most of the time.']]);
q('saa-31', 'cost', 'network', 'lab8', 'The bill shows high NAT gateway data processing charges. Flow logs show that most of the traffic goes to S3 and DynamoDB in the same Region. What saves the most?',
  [['Gateway endpoints for S3 and DynamoDB', 'They are free, and that traffic no longer passes through the NAT gateway.']],
  [['A second NAT gateway', 'You would pay another hourly fee, and the same price per gigabyte.'], ['Interface endpoints for both', 'Cheaper than NAT per gigabyte, but not free. Gateway endpoints cost nothing.'], ['AWS Direct Connect', 'It connects a data center to AWS. It has nothing to do with this traffic.']]);
q('saa-32', 'cost', 'databases', null, 'A development database is used for a few hours on workdays, at times nobody can predict. The team wants to pay very little when it is idle. Which option fits?',
  [['Amazon Aurora Serverless v2 with automatic pause', 'Capacity follows the load and can drop to zero when nobody is connected. You then pay for storage only.']],
  [['A large RDS instance with Multi-AZ', 'You pay for two instances around the clock.'], ['A three-year Reserved Instance', 'You commit to paying for all those idle hours.'], ['A DynamoDB table with high provisioned capacity', 'It is not relational, and provisioned capacity costs money while it is idle.']]);
q('saa-33', 'cost', 'serverless', 'lab6', 'A small service gets a few hundred requests a day, each taking 200 ms. It runs on an EC2 instance that is almost always idle. What costs least?',
  [['Move it to AWS Lambda', 'You pay per request and for the run time. This volume costs close to nothing.']],
  [['Move it to a larger instance', 'It would be idle even more of the time.'], ['Run two instances behind a load balancer', 'It is more available, but costs several times as much.'], ['Move it to a Dedicated Host', 'The most expensive way to run a small service.']]);
q('saa-34', 'cost', 'wellarch', null, 'Many instances look too large for their work. Which service recommends better sizes, based on real use?',
  [['AWS Compute Optimizer', 'It studies CloudWatch metrics and recommends instance types, volumes and Lambda memory sizes.']],
  [['AWS Pricing Calculator', 'It estimates prices for a design. It does not look at your servers.'], ['Amazon Inspector', 'It looks for vulnerabilities.'], ['AWS Artifact', 'It holds compliance reports.']]);

// ---------- AZ-900: Cloud concepts ----------
q('az900-01', 'concepts', 'shared', 'azure-lab5', 'A company moves its email to a SaaS product. Which task is still its own responsibility?',
  [['Deciding which employees get an account', 'Accounts, access and data always stay with the customer, even with SaaS.']],
  [['Installing updates on the mail servers', 'With SaaS the provider runs and updates the whole application.'], ['Replacing broken disks', 'Hardware is the job of the provider in every cloud model.'], ['Patching the operating system', 'The customer only does this with IaaS, such as virtual machines.']]);
q('az900-02', 'concepts', 'shared', 'azure-lab3', 'You run a website on an Azure virtual machine. Which TWO tasks are yours?',
  [['Patching the operating system inside the VM', 'A VM is IaaS: Azure runs the host, and you look after everything from the guest operating system up.'], ['Deciding which ports the network security group opens', 'Network rules are part of your configuration, so they are yours.']],
  [['Replacing the physical server when it fails', 'Azure owns and repairs the hardware.'], ['Guarding the entrance of the datacenter', 'Physical security always belongs to Microsoft.'], ['Updating the hypervisor', 'The layer that runs the VMs belongs to Azure.']]);
q('az900-03', 'concepts', 'billing', null, 'A team needs a large test environment for three days a month. Why is that cheaper in the cloud than on servers it buys?',
  [['It pays only for the days it uses, as operating expense', 'Consumption-based pricing turns a big purchase up front into a small bill for real use.']],
  [['Cloud servers are always cheaper per hour', 'Not always. A server that runs day and night for years can cost more in the cloud.'], ['Microsoft pays for test environments', 'Some offers have credits, but test resources are normally billed like any other.'], ['It becomes capital expense', 'It is the other way round: buying servers is capital expense.']]);
q('az900-04', 'concepts', 'basics', null, 'A ticket shop adds servers by itself when a sale starts and removes them an hour later. What is this called?',
  [['Elasticity', 'Capacity follows demand in both directions, without anyone stepping in.']],
  [['High availability', 'That is about staying up when something breaks, not about following demand.'], ['Geo-distribution', 'That is about running close to users in different parts of the world.'], ['Governance', 'That is about rules for what people may create and how.']]);
q('az900-05', 'concepts', 'basics', null, 'Developers want to publish a web app without looking after an operating system. Which kind of service fits best?',
  [['Platform as a service (PaaS), such as App Service', 'You bring the code. Azure looks after the servers, the operating system and the runtime.']],
  [['Infrastructure as a service (IaaS), such as a virtual machine', 'The team would have to patch and secure the operating system itself.'], ['Software as a service (SaaS), such as Microsoft 365', 'That is a finished product. You cannot publish your own app code on it.'], ['Colocation in a rented rack', 'Then the team owns even the hardware, the opposite of what it wants.']]);
q('az900-06', 'concepts', 'basics', null, 'A hospital must keep patient records in its own building, but wants to use Azure for its public website and connect the two. Which model is this?',
  [['Hybrid cloud', 'Private systems and a public cloud work together as one environment.']],
  [['Public cloud', 'Then everything, including the records, would run at the provider.'], ['Private cloud', 'Then the website would run on the hospital\'s own equipment too.'], ['Community cloud', 'That is one environment shared by several organizations with the same needs.']]);
q('az900-07', 'concepts', 'basics', null, 'A small piece of code runs for two seconds whenever someone uploads a photo, about 50 times a day. What fits best?',
  [['Azure Functions on a consumption-based plan', 'Serverless code starts on an event, scales by itself, and costs nothing while it waits.']],
  [['A virtual machine that runs all day', 'You would pay for almost 24 idle hours a day.'], ['A virtual machine scale set', 'It scales, but at least one VM would normally stand ready and has to be maintained.'], ['An Azure Kubernetes Service cluster', 'Far too much to run and to learn for one small task.']]);

// ---------- AZ-900: Azure architecture and services ----------
q('az900-08', 'services', 'dr', null, 'An application has to keep running when one whole datacenter in its region loses power. What should you use?',
  [['Virtual machines in different availability zones', 'Zones are separate groups of datacenters in one region, each with its own power, cooling and network.']],
  [['An availability set', 'It spreads VMs over racks inside one datacenter, so all of them go down together.'], ['A bigger virtual machine', 'Size does not help when the building has no power.'], ['A second resource group', 'A resource group is a folder for management. It says nothing about where things run.']]);
q('az900-09', 'services', 'governance', 'azure-lab1', 'A project uses a network, two servers and a storage account. You want to delete all of it in one step when it ends. How do you organize it?',
  [['Put everything in one resource group', 'Deleting the group deletes everything in it. Resources that live and die together belong together.']],
  [['Give everything the same name prefix', 'Names help people, but you would still delete each resource by itself.'], ['Put each resource in its own subscription', 'That makes the clean-up longer, and splits the bill for no reason.'], ['Put everything in one availability zone', 'A zone is a physical location, not something you can delete.']]);
q('az900-10', 'services', 'storage', 'azure-lab2', 'Files must survive the loss of a whole region, and must stay readable from the second region without waiting for a failover. Which redundancy do you pick?',
  [['Read-access geo-redundant storage (RA-GRS)', 'It keeps copies in a second region and gives you an address there that you can always read from.']],
  [['Locally redundant storage (LRS)', 'All three copies are in one datacenter.'], ['Zone-redundant storage (ZRS)', 'It survives the loss of a datacenter, but all copies are in one region.'], ['Geo-redundant storage (GRS)', 'The copies are in the second region, but you can only read them there after a failover.']]);
q('az900-11', 'services', 'storage', 'azure-lab2', 'Old invoices have to be kept for seven years. Almost nobody opens them, and waiting some hours for one is fine. Which blob access tier costs least to store them?',
  [['Archive', 'It has the lowest storage price. The file is offline, and bringing it back can take hours.']],
  [['Hot', 'It has the highest storage price and the lowest price for reading. It is for files in daily use.'], ['Cool', 'Cheaper than Hot, but made for data you can open at once, so it costs more than Archive.'], ['Cold', 'Cheaper than Cool, yet still online, so it costs more than Archive.']]);
q('az900-12', 'services', 'network', null, 'A bank wants a private connection from its office to Azure that does not cross the public internet. Which service is that?',
  [['ExpressRoute', 'A connectivity provider links your network to Microsoft over a private circuit.']],
  [['Site-to-site VPN', 'The traffic is encrypted, but it does travel over the internet.'], ['Virtual network peering', 'It connects two networks inside Azure, not an office.'], ['Azure DNS', 'It answers questions about names. It does not carry traffic.']]);
q('az900-13', 'services', 'security', null, 'Employees should sign in once and then reach Microsoft 365, the Azure portal and other company apps. Which service does this?',
  [['Microsoft Entra ID', 'It is the identity service behind Azure and Microsoft 365, and offers single sign-on to many other apps.']],
  [['Azure Key Vault', 'It keeps secrets, keys and certificates. It does not sign people in.'], ['Azure Policy', 'It checks how resources are set up, not who a person is.'], ['A network security group', 'It filters network traffic by address and port.']]);
q('az900-14', 'services', 'security', null, 'People should give a second proof of identity only when they sign in from outside the office. What do you use?',
  [['Conditional Access', 'It looks at signals such as the location, then allows, blocks or asks for multifactor authentication.']],
  [['A resource lock', 'It stops people from deleting or changing a resource. It has nothing to do with signing in.'], ['Azure role-based access control', 'It decides what someone may do after signing in, not how they prove who they are.'], ['Azure DDoS Protection', 'It protects public addresses against floods of traffic.']]);
q('az900-15', 'services', 'network', 'azure-lab1', 'Servers in two Azure virtual networks have to talk to each other with private addresses. What is the simplest way?',
  [['Virtual network peering', 'It joins the two networks over the Microsoft backbone, as long as their address ranges do not overlap.']],
  [['A public IP address on every server', 'It would work only by opening the servers to the internet.'], ['A shared resource group', 'Resources in one group are not connected by that. Networks stay separate.'], ['A content delivery network', 'It brings web files closer to visitors. It does not join private networks.']]);
q('az900-16', 'services', 'security', 'azure-lab4', 'An app needs a database password. Where should it be kept?',
  [['In Azure Key Vault', 'The app fetches it when it needs it, access is controlled and logged, and you can change it in one place.']],
  [['In the source code', 'Everyone who can read the code can read the password, and it stays in the history forever.'], ['In a tag on the database', 'Tags are plain text, visible to everybody who can see the resource.'], ['In a public blob container', 'Then the whole internet can read it.']]);

// ---------- AZ-900: Azure management and governance ----------
q('az900-17', 'manage', 'billing', null, 'You want to know what a new environment will cost before you build it. Which tool do you use?',
  [['Azure pricing calculator', 'You pick services, sizes and regions, and it estimates the monthly bill.']],
  [['Cost analysis in Microsoft Cost Management', 'It shows what existing resources have cost. There is nothing to analyze yet.'], ['Azure Service Health', 'It reports outages and maintenance, not prices.'], ['Azure Monitor', 'It collects metrics and logs of running resources.']]);
q('az900-18', 'manage', 'governance', null, 'Company rules say that resources may only be created in two European regions. How do you enforce that?',
  [['Assign an Azure Policy with the allowed locations', 'Policy checks every request, and refuses resources that break the rule.']],
  [['Send everyone a document with the rules', 'People forget, and scripts do not read documents. Nothing is enforced.'], ['Give everyone the Reader role', 'Then nobody can create anything, in any region.'], ['Add a tag named region to each resource', 'A tag is only a label. It does not stop anyone.']]);
q('az900-19', 'manage', 'governance', null, 'Administrators must be able to change a production database but not delete it by accident. What do you add?',
  [['A Delete lock (CanNotDelete)', 'Changes still work, but a delete fails for everyone until someone removes the lock.']],
  [['A ReadOnly lock', 'It also blocks changes, which the administrators need to make.'], ['A budget', 'It sends a warning about cost. It does not protect a resource.'], ['A network security group', 'It filters traffic. Deleting a resource is a management action, not traffic.']]);
q('az900-20', 'manage', 'monitor', null, 'Which service gives you personal recommendations, for example to shut down virtual machines that are hardly used?',
  [['Azure Advisor', 'It studies your resources and suggests improvements for cost, security, reliability, performance and operations.']],
  [['Azure Service Health', 'It tells you about problems on the side of Azure, not about your own sizing.'], ['Azure Arc', 'It manages servers outside Azure from the portal.'], ['Microsoft Purview', 'It helps you find, classify and protect data.']]);
q('az900-21', 'manage', 'monitor', null, 'Where do you see whether planned maintenance in Azure will touch the resources you use?',
  [['Azure Service Health', 'It shows outages, maintenance and advisories for your own subscriptions, services and regions, and can send alerts.']],
  [['Azure Advisor', 'It recommends improvements to your setup. It is not a maintenance calendar.'], ['The Azure pricing calculator', 'It only estimates costs.'], ['Microsoft Cost Management', 'It shows what you spend, not what Microsoft plans.']]);
q('az900-22', 'manage', 'billing', null, 'Resources of several departments share one subscription. The finance team wants to see the cost of each department. What helps most?',
  [['Tags with the department name', 'Cost Management can group and filter the bill by tag.']],
  [['One availability zone per department', 'Zones are for surviving failures. The bill is not split that way.'], ['A resource lock per department', 'A lock protects against changes and does not appear in cost reports.'], ['A bigger subscription', 'Subscriptions have no size, and one more would not show who spent what by itself.']]);
q('az900-23', 'manage', 'governance', 'azure-lab1', 'A team builds the same environment again and again, and small differences keep causing faults. What solves this?',
  [['Infrastructure as code, such as Bicep files or ARM templates', 'The environment is described in a file, so every deployment gives the same result and changes can be reviewed.']],
  [['A checklist for clicking through the portal', 'Better than nothing, but people still skip steps and type things wrong.'], ['A larger virtual machine size', 'Power does not remove differences between environments.'], ['Azure Service Health alerts', 'They report problems at Azure. The faults here come from manual work.']]);
q('az900-24', 'manage', 'governance', null, 'A company wants to manage Linux servers in its own datacenter with the same policies as its Azure VMs. Which service extends Azure to them?',
  [['Azure Arc', 'It gives servers and clusters outside Azure a place in Azure, so policy, tags and monitoring work on them too.']],
  [['Azure Bastion', 'It gives safe RDP and SSH access to VMs in a virtual network.'], ['ExpressRoute', 'It is a private network connection. By itself it manages nothing.'], ['Azure Migrate', 'It helps to move servers to Azure. These servers are staying where they are.']]);

// ---------- AZ-104: Identities and governance ----------
q('az104-01', 'identity', 'security', 'azure-lab5', 'Dana has Reader on the subscription and Contributor on the resource group rg-web. What can she do?',
  [['Change resources in rg-web, and only look at everything else', 'Roles add up and are inherited. The group gets Reader from above plus its own Contributor.']],
  [['Only look at resources, because Reader is set at a higher level', 'A higher scope does not win. Azure adds the permissions of all assignments together.'], ['Change resources in the whole subscription', 'Contributor was only given on one resource group. It is inherited downward, not upward.'], ['Change resources in rg-web and give others access to it', 'Contributor cannot manage role assignments. That takes a role such as Owner.']]);
q('az104-02', 'identity', 'security', 'azure-lab5', 'An app with a managed identity has to read blobs in one storage account. Which assignment follows least privilege?',
  [['Storage Blob Data Reader on the storage account', 'It allows reading the data in that one account, and nothing more.']],
  [['Contributor on the resource group', 'It can change and delete everything in the group, which is far more than reading.'], ['Reader on the storage account', 'Reader shows the settings of the account. It does not open the blobs inside.'], ['Storage Blob Data Owner on the subscription', 'It gives full control over the blobs in every storage account.']]);
q('az104-03', 'identity', 'security', 'azure-lab5', 'A colleague must be able to give other people access to resources, but must not create or change the resources. Which built-in role fits best?',
  [['User Access Administrator', 'It manages role assignments and can read resources, without the right to change them.']],
  [['Owner', 'It can assign roles, but it can also change and delete every resource.'], ['Contributor', 'It is the reverse: it changes resources and cannot assign roles.'], ['Reader', 'It can only look. Assigning roles is a change.']]);
q('az104-04', 'identity', 'governance', null, 'You are Owner of a resource group, but deleting a storage account in it fails with "ScopeLocked". What do you do?',
  [['Remove the lock from the account, its resource group or its subscription, then delete it', 'Locks apply to everyone, Owners too, and are inherited from the levels above.']],
  [['Ask for the Global Administrator role', 'The role is not the problem. A lock stops administrators as well.'], ['Delete it with the Azure CLI instead of the portal', 'Locks are checked by Azure Resource Manager, so every tool gets the same answer.'], ['Wait until the lock expires', 'Locks have no end date. They stay until someone removes them.']]);
q('az104-05', 'identity', 'governance', null, 'Every resource must carry the tag costcenter of its resource group, including the hundreds that already exist. What do you do?',
  [['Assign a policy with the modify effect and run a remediation task', 'Modify adds the tag to new resources, and the remediation task repairs the ones that were there before.']],
  [['Assign a policy with the audit effect', 'Audit only reports what is wrong. It changes nothing.'], ['Assign a policy with the deny effect', 'Deny blocks new resources without the tag and leaves the existing ones as they are.'], ['Put the tag on the resource group and wait', 'Resources do not inherit tags from their group by themselves.']]);
q('az104-06', 'identity', 'security', null, 'You want to try self-service password reset with the help desk before the whole company gets it. How do you set it up?',
  [['Set self-service password reset to Selected and pick the help desk group', 'Only members of that group can use it. Later you change the setting to All.']],
  [['Set it to All and tell only the help desk', 'Then everyone can use it at once, whether you told them or not.'], ['Give the help desk the Password Administrator role', 'That lets them reset the passwords of others. It does not test self-service.'], ['Create a second tenant for the help desk', 'Then they would need new accounts, and the test says little about the real tenant.']]);

// ---------- AZ-104: Storage ----------
q('az104-07', 'storage', 'storage', null, 'You gave a supplier a service SAS that is based on a stored access policy. The link has leaked. How do you end it without disturbing other users of the account?',
  [['Delete the stored access policy on the container, or change its expiry', 'Every SAS that refers to the policy stops working, and nothing else is touched.']],
  [['Regenerate both account keys', 'It works, but it also breaks every app and every other SAS that uses those keys.'], ['Delete the link from the email', 'Copies of the link keep working until the SAS expires.'], ['Turn on soft delete', 'It helps you to undo a delete. It does not take away access.']]);
q('az104-08', 'storage', 'storage', 'azure-lab2', 'An app overwrites the same blob several times a day. You must be able to return to any earlier state without changing the app. What do you turn on?',
  [['Blob versioning', 'Azure keeps the previous version by itself on every write, and you can restore any of them.']],
  [['Geo-redundant storage', 'It copies the latest content to a second region, mistakes included.'], ['The Cool access tier', 'A tier changes the price of storage, not how much history is kept.'], ['A Delete lock on the account', 'It protects the storage account itself. Blobs inside it can still be overwritten.']]);
q('az104-09', 'storage', 'storage', null, 'Log files should move to the Cool tier after 30 days and to Archive after 180 days, with no manual work. What do you create?',
  [['A lifecycle management rule', 'It runs in the account and moves or deletes blobs by age.']],
  [['An object replication rule', 'It copies blobs to another storage account. It does not change their tier by age.'], ['A stored access policy', 'It sets the limits of a SAS. It does not move data.'], ['An autoscale rule', 'It changes the number of instances. Storage tiers are not part of it.']]);
q('az104-10', 'storage', 'storage', null, 'Apps use key1 of a storage account. You want to replace that key without downtime. What is the right order?',
  [['Change the apps to key2, then regenerate key1', 'An account has two keys so that one always works while the other is replaced.']],
  [['Regenerate key1, then change the apps to the new key1', 'Every app fails between those two steps.'], ['Regenerate key1 and key2 together', 'Then no key that the apps know is valid any more.'], ['Create a new storage account and move the data', 'It works, but it is a migration project instead of a small change.']]);

// ---------- AZ-104: Compute ----------
q('az104-11', 'compute', 'dr', null, 'Two web servers must qualify for the highest uptime agreement Azure gives for virtual machines. How do you place them?',
  [['In two availability zones of one region', 'With two or more VMs across zones, the agreement is 99.99 percent.']],
  [['In one availability set', 'It protects against a failing rack or an update, with an agreement of 99.95 percent.'], ['On one large VM with two network cards', 'It is still one machine, so one fault stops everything.'], ['In two resource groups in the same zone', 'Resource groups do not say where things run, so one datacenter fault can stop both.']]);
q('az104-12', 'compute', 'compute', 'azure-lab3', 'You want to give a running VM a larger size, but the size is not in the list. What do you try first?',
  [['Deallocate the VM, then look at the sizes again', 'A running VM can only use sizes on its present hardware. Once deallocated, it can move to other hardware.']],
  [['Delete the VM and build it again', 'Rarely needed. It costs time, and you risk losing settings.'], ['Restart the VM from inside', 'It stays on the same hardware, so the list stays the same.'], ['Attach a second network card', 'Network cards do not change which sizes are offered.']]);
q('az104-13', 'compute', 'compute', 'azure-lab3', 'Someone shuts down Windows inside a test VM every evening, but the compute cost does not go down. Why?',
  [['The VM is stopped but not deallocated, so Azure still keeps the hardware for it', 'Use Stop in the portal or "az vm deallocate". You then pay only for things like disks.']],
  [['Azure bills every VM for a full month', 'VMs are billed by the time they are allocated, not by the month.'], ['The operating system disk is too large', 'Disks do cost money, but they do not explain the compute charge.'], ['The network security group still allows traffic', 'Rules are free and do not keep a VM running.']]);
q('az104-14', 'compute', 'compute', null, 'You want to try a new version of an App Service web app with real settings, then put it live with almost no downtime and an easy way back. What do you use?',
  [['A deployment slot and a swap', 'You warm up the new version in the slot and swap. Swapping again brings the old one back. It needs the Standard tier or higher.']],
  [['A second App Service plan in another region', 'Useful for disasters, but it does not give you a quick swap between versions.'], ['A backup before you overwrite the live app', 'It is a way back, but a slow one, and visitors see the change while it happens.'], ['A larger pricing tier', 'More power does not give you a safe way to test. The slot does.']]);
q('az104-15', 'compute', 'compute', null, 'A group of identical VMs should grow when average CPU goes over 70 percent, and shrink at night. What do you set up?',
  [['A virtual machine scale set with autoscale rules', 'It adds and removes identical instances by metric or by schedule.']],
  [['An availability set', 'It spreads a fixed number of VMs. It never adds one.'], ['A load balancer', 'It divides the traffic over the servers you have. It does not create new ones.'], ['An Azure Monitor alert that sends an email', 'Then a person still has to add the servers.']]);
q('az104-16', 'compute', 'governance', 'azure-lab1', 'Before you deploy a changed Bicep file, you want to see which resources would be created, changed or deleted. What do you run?',
  [['az deployment group what-if', 'It compares the file with the resource group and shows the changes without making them, much like terraform plan.']],
  [['az deployment group create', 'This one really deploys, so you would see the effect too late.'], ['az group export', 'It writes the present resources to a template. It does not compare anything.'], ['az bicep build', 'It turns the Bicep file into an ARM template and never looks at your resources.']]);

// ---------- AZ-104: Virtual networking ----------
q('az104-17', 'network', 'network', 'azure-lab6', 'An NSG has "Deny port 443 from Internet" with priority 100 and "Allow port 443 from Internet" with priority 200. What happens to an HTTPS request from outside?',
  [['It is denied, because the rule with the lowest number is read first', 'The first rule that matches decides, and later rules are not read.']],
  [['It is allowed, because Allow rules win over Deny rules', 'NSGs have no such preference. Only the order of the priorities counts.'], ['It is allowed, because 200 is the higher priority', 'A lower number means a higher priority.'], ['It is denied, because an NSG cannot have two rules for one port', 'It can. Rules only need a different priority in the same direction.']]);
q('az104-18', 'network', 'network', 'azure-lab3', 'A VM has an NSG on its subnet that allows port 80, and another NSG on its network card with only the default rules. A visitor from the internet gets a timeout. Why?',
  [['Both NSGs have to allow the traffic, and the one on the network card does not', 'Inbound traffic passes the subnet NSG first and the network card NSG after that. The default rules deny the internet.']],
  [['The NSG on the subnet is ignored when the card has one', 'Both are always used, one after the other.'], ['An NSG on a network card only filters outbound traffic', 'It filters both directions, like an NSG on a subnet.'], ['A rule for the answers is missing', 'NSGs remember connections, so answers are let through without a rule.']]);
q('az104-19', 'network', 'network', 'azure-lab1', 'VNet A is peered with B, and B is peered with C. All peerings use the default settings. Can a VM in A reach a VM in C?',
  [['No, because peering is not transitive', 'Peer A with C directly, or route the traffic through a firewall or gateway in B.']],
  [['Yes, through B', 'B does not pass traffic on by itself.'], ['Yes, if both VMs are in the same region', 'The region does not matter. There is no peering between A and C.'], ['No, because a VNet can only have one peering', 'A VNet can have many. B already has two here.']]);
q('az104-20', 'network', 'network', 'azure-lab6', 'After someone adds an NSG rule "Deny all inbound" with priority 4000, every server behind a public load balancer is marked unhealthy, although port 80 is allowed from the office range 203.0.113.0/24. What is missing?',
  [['A rule that allows the AzureLoadBalancer tag', 'Health probes come from Azure itself, not from the office. The new rule is read before the default rule that let them in.']],
  [['A public IP address on every server', 'Servers behind a load balancer do not need one.'], ['A rule for port 443', 'The site and its probe use port 80 here.'], ['A second load balancer', 'It would send probes in the same way, and they would be blocked too.']]);
q('az104-21', 'network', 'network', null, 'A storage account must be reachable from a VNet through a private address, and no longer from the internet. Which TWO steps do you take?',
  [['Create a private endpoint for the account in the VNet', 'It gives the account a network card with a private address in your subnet.'], ['Disable public network access on the account', 'The private endpoint alone does not close the public address.']],
  [['Peer the VNet with the storage account', 'Peering connects two VNets. A storage account is not a VNet.'], ['Add a service endpoint to the subnet', 'Traffic would still go to the public address of the account, only over a shorter path.'], ['Move the account to the Archive tier', 'A tier changes price and speed, not who can reach the data.']]);

// ---------- AZ-104: Monitor and maintain ----------
q('az104-22', 'monitor', 'monitor', 'azure-lab6', 'Users cannot reach a VM on port 443. Which Network Watcher tool tells you at once whether an NSG blocks it, and names the rule?',
  [['IP flow verify', 'You give it an address, a port and a direction, and it answers Allow or Deny with the name of the rule.']],
  [['Next hop', 'It shows where the routes send a packet. It does not read NSG rules.'], ['Packet capture', 'It records traffic for study. You would have to work out the cause yourself.'], ['Topology', 'It draws your network, but does not test a connection.']]);
q('az104-23', 'monitor', 'monitor', null, 'When CPU stays over 90 percent, the on-call team should get a text message and a webhook should open a ticket. What do you attach to the alert rule?',
  [['An action group', 'It holds the list of people to notify and actions to start, and many alert rules can share it.']],
  [['A diagnostic setting', 'It sends logs and metrics somewhere for storage. It does not notify anyone.'], ['A resource lock', 'It stops changes to a resource. It has nothing to do with messages.'], ['A workbook', 'It is a report with charts that people have to open themselves.']]);
q('az104-24', 'monitor', 'dr', null, 'If a region fails, important VMs must be running in another region within an hour or so, with only minutes of data lost. Which service do you set up?',
  [['Azure Site Recovery', 'It keeps copying the VM disks to the other region, and starts the VMs there when you fail over.']],
  [['Azure Backup with one backup a day', 'You could lose up to a day of data, and restoring many VMs takes longer.'], ['An availability set', 'It protects against faults inside one datacenter, not against the loss of a region.'], ['Azure Advisor', 'It gives recommendations. It does not copy or start anything.']]);
q('az104-25', 'monitor', 'monitor', 'azure-lab6', 'You want to search the logs of 40 VMs with one query and keep them for 90 days. Where do you send the logs?',
  [['To a Log Analytics workspace', 'It collects logs from many resources, you query them with KQL, and you choose how long they stay.']],
  [['To the Activity log', 'It records management actions, such as who deleted a VM. It does not hold logs from inside VMs.'], ['To a disk on each VM', 'Then you would have to search 40 machines one by one.'], ['To an action group', 'It sends notifications. It stores nothing.']]);

// ---------- Google Cloud ACE: Setting up a cloud solution environment ----------
q('ace-1', 'setup', 'governance', 'gcp-lab1', 'A company has 30 projects. Every team in Finance needs the same access and rules in all Finance projects, also in projects made later. What do you set up?',
  [['A folder for Finance, with the roles and policies on the folder', 'Projects inherit roles and organization policies from their folder, so new projects get them at once.']],
  [['The same label on every Finance project', 'Labels sort costs and resources. They do not give access.'], ['One project that holds all Finance work', 'Then the teams share quotas, networks and rights, and one mistake reaches everyone.'], ['A script that copies the roles every night', 'New projects would wait a day, and any change by hand comes back later.']]);
q('ace-2', 'setup', 'billing', null, 'You want an email when a project has used 80 percent of its monthly budget. What do you create?',
  [['A budget with an alert threshold on the Cloud Billing account', 'A budget compares the spending with an amount you choose and sends an alert at each threshold.']],
  [['A quota on the number of VMs', 'A quota limits how much of a resource you can use. It does not look at money.'], ['A budget, because it shuts down the project at 80 percent', 'A budget only notifies. Stopping things needs automation that you build yourself.'], ['An uptime check', 'It tests whether a website answers. It knows nothing about costs.']]);
q('ace-3', 'setup', 'governance', 'gcp-lab1', 'A command that creates a VM in a new project fails with the message that compute.googleapis.com has not been used in this project before. What is missing?',
  [['The Compute Engine API has to be enabled in the project', 'Each service is an API that is turned on per project, for example with gcloud services enable compute.googleapis.com.']],
  [['The project needs a second region', 'Projects are global. You choose a region for each resource.'], ['Your account needs the Owner role on the organization', 'Far too much. The message is about the project, not about your rights.'], ['The gcloud CLI has to be installed again', 'The CLI works, because it reached the API and got an answer.']]);
q('ace-4', 'setup', 'billing', null, 'Finance wants to analyze Google Cloud costs with SQL, per label and per project. What do you turn on?',
  [['Export of Cloud Billing data to BigQuery', 'Billing data then lands in BigQuery tables, with labels and projects as columns that you can query.']],
  [['Audit logs for every service', 'They record who did what. They do not hold prices.'], ['The pricing calculator', 'It estimates a design before you build it. It does not show what you spent.'], ['A budget alert for every label', 'It sends messages at a threshold. You cannot run your own questions on it.']]);
q('ace-5', 'setup', 'governance', null, 'You work in two projects all day and keep running gcloud commands in the wrong one. What is the clean way to switch?',
  [['Make a named gcloud configuration for each project and activate the one you need', 'A configuration holds the project, account, region and zone, and gcloud config configurations activate switches them together.']],
  [['Install the gcloud CLI twice', 'One installation is enough, because it can hold many configurations.'], ['Move both workloads into one project', 'That mixes their access, quotas and costs only to save typing.'], ['Delete the other project while you work', 'This removes real resources. Projects are not a setting of your terminal.']]);

// ---------- ACE: Planning and implementing a cloud solution ----------
q('ace-6', 'build', 'compute', null, 'A team has a container that answers web requests. Traffic drops to nothing at night, and nobody wants to manage servers. Where should it run?',
  [['Cloud Run', 'It runs containers, scales with the requests, goes down to zero, and you pay while it works.']],
  [['A managed instance group', 'It needs at least one running VM for most setups, and you look after the images.'], ['GKE Standard', 'You manage node pools and pay for the nodes at night too.'], ['One Compute Engine VM', 'It costs the same day and night, and it does not grow with the traffic.']]);
q('ace-7', 'build', 'storage', 'gcp-lab2', 'Files are read about once a year for an audit and must be kept for seven years. When they are needed, they must open at once. Which storage class is the cheapest that fits?',
  [['Archive', 'It has the lowest storage price and a minimum of 365 days, and files still open in milliseconds.']],
  [['Standard', 'It is made for data that is used often, and costs the most to store.'], ['Nearline', 'It is made for data that is read about once a month.'], ['Archive, after restoring the files for a few hours', 'That is how some other clouds work. In Cloud Storage no restore step is needed.']]);
q('ace-8', 'build', 'network', 'gcp-lab1', 'Servers in us-central1 and europe-west1 must reach each other over private addresses. Both are in the same VPC, in different subnets. What do you need between the regions?',
  [['Nothing more than firewall rules that allow the traffic', 'A VPC is global, and the routes between its subnets are there from the start.']],
  [['VPC Network Peering', 'It connects two VPCs. Here there is only one.'], ['A Cloud VPN tunnel', 'It links your VPC with a network outside it.'], ['An external IP address on each server', 'The traffic would use public addresses for no reason.']]);
q('ace-9', 'build', 'network', 'gcp-lab1', 'You make a VPC for production and later want to connect it to the office network. Which subnet mode do you choose?',
  [['Custom mode, so that you pick each region and range', 'You avoid ranges that the office already uses, and you get only the subnets you need.']],
  [['Auto mode, because it is faster', 'It takes fixed ranges in every region, and these can overlap with other networks.'], ['Auto mode, and change the ranges later', 'You cannot freely move ranges once servers use them.'], ['Legacy mode', 'Legacy networks have no subnets and can no longer be created for new work.']]);
q('ace-10', 'build', 'databases', null, 'An online shop uses PostgreSQL. It runs in one region, and the team wants backups, patches and failover to another zone without doing the work. What do you choose?',
  [['Cloud SQL for PostgreSQL with high availability', 'Google runs the database and keeps a standby in a second zone that takes over by itself.']],
  [['Bigtable', 'It is a NoSQL database for huge tables. PostgreSQL apps cannot use it as it is.'], ['PostgreSQL on a Compute Engine VM', 'It works, but then backups, patches and failover are your job.'], ['BigQuery', 'It is made for analysis over large data, not for the orders of a shop.']]);
q('ace-11', 'build', 'compute', null, 'A nightly batch job can stop and continue at any time. You want the lowest price for its VMs. What do you use?',
  [['Spot VMs', 'They use spare capacity at a large discount, and Google can stop them at short notice.']],
  [['Sole-tenant nodes', 'They reserve a whole server for you and cost more.'], ['VMs with a three-year commitment', 'A commitment pays off for work that runs all the time, not for a few hours at night.'], ['Larger VMs that finish sooner', 'The price grows with the size, so there is no real saving.']]);
q('ace-12', 'build', 'serverless', null, 'Each time a file arrives in a bucket, a small piece of code must run. Which TWO parts fit together without a server that waits?',
  [['An Eventarc trigger for new objects in the bucket', 'It delivers the event from Cloud Storage to your code.'], ['A Cloud Run function that handles the event', 'It runs only when the event arrives, so waiting costs nothing.']],
  [['A VM that lists the bucket every minute', 'It runs and costs money all day, also when nothing arrives.'], ['A Cloud SQL database that stores the files', 'A database does not react to files in a bucket.']]);

// ---------- ACE: Ensuring successful operation ----------
q('ace-13', 'operate', 'storage', 'gcp-lab2', 'Someone overwrote an important file in a bucket that has Object Versioning turned on. How do you get the old content back?',
  [['List all versions and copy the old generation over the current one', 'Every version has a generation number, and gs://BUCKET/FILE#NUMBER names exactly one of them.']],
  [['Ask Google support for the backup', 'Google does not keep a private backup for you. Your protection is versioning and soft delete.'], ['Turn versioning off and on again', 'That changes only what happens to later uploads.'], ['Nothing, because overwriting is final', 'Without versioning it might be. Here the old copy is still in the bucket.']]);
q('ace-14', 'operate', 'network', 'gcp-lab3', 'A VM runs a web server, but browsers time out. The VM has an external address and the tag "web". A firewall rule allows tcp:80 for the tag "www". What do you change?',
  [['Give the VM the tag "www", or use the tag "web" in the rule', 'A rule with a target tag counts only for VMs that have this exact tag.']],
  [['Add an allow rule for outgoing traffic', 'Rules are stateful, so answers to an allowed request may always leave.'], ['Restart the VM', 'Firewall rules and tags work at once. A restart changes nothing.'], ['Give the VM a second external address', 'The packet reaches the VM\'s address already. The firewall drops it.']]);
q('ace-15', 'operate', 'monitor', null, 'You need to know who deleted a firewall rule last Tuesday. Where do you look?',
  [['Admin Activity audit logs in Cloud Logging', 'They record every change to the settings of resources, are always on, and are kept for 400 days.']],
  [['Data Access audit logs', 'They record who reads data and settings. Most are off until you turn them on.'], ['VPC Flow Logs', 'They show network connections, not who changed a rule.'], ['Cloud Trace', 'It shows how long the parts of a request take.']]);
q('ace-16', 'operate', 'monitor', null, 'You want to see the memory use inside your Compute Engine VMs in Cloud Monitoring. What must you do first?',
  [['Install the Ops Agent on the VMs', 'Google sees processor and disk from outside, but memory use needs an agent inside the system.']],
  [['Open port 8125 to the internet', 'Monitoring needs no open port, and this one would only be a risk.'], ['Move the VMs to larger machine types', 'The size has no influence on which numbers are collected.'], ['Create a log bucket', 'It stores logs. It does not measure memory.']]);
q('ace-17', 'operate', 'compute', null, 'A managed instance group runs version 1 of an app. You want to bring in version 2 step by step, without downtime. What do you do?',
  [['Make a new instance template and start a rolling update', 'The group replaces a few VMs at a time, and you choose how many may be missing or extra.']],
  [['Edit the instance template that the group uses', 'Instance templates cannot be changed. You make a new one.'], ['Sign in to each VM and install version 2', 'When the group heals or grows, new VMs would still get version 1.'], ['Delete the group and create it again', 'The app is down until the new group is ready.']]);
q('ace-18', 'operate', 'dr', null, 'You want a copy of a VM\'s disk every night and want to keep each copy for 14 days. What is the simplest way?',
  [['Attach a snapshot schedule to the disk', 'Google takes the snapshots at the time you choose and deletes the old ones by itself.']],
  [['Run a script on your laptop every night', 'It fails when the laptop is off, and old snapshots pile up.'], ['Create a machine image by hand each evening', 'It works, but a person has to do it and to clean up.'], ['Use a larger disk', 'More space is not a second copy.']]);
q('ace-19', 'operate', 'governance', 'gcp-lab3', 'You made a firewall rule by hand, and now want Terraform to manage it without making it again. What do you do?',
  [['Write the resource in code, then run terraform import and check with a plan', 'Import writes the real rule into the state. A plan with no changes proves that code and reality match.']],
  [['Run terraform apply and ignore the error', 'Terraform tries to create a rule with a name that is taken, and stops.'], ['Delete the state file', 'Then Terraform forgets everything it manages, which makes it worse.'], ['Run terraform destroy, then apply', 'Terraform does not know the rule, and destroy would remove everything else.']]);

// ---------- ACE: Configuring access and security ----------
q('ace-20', 'access', 'security', 'gcp-lab5', 'An app on a VM only reads files from one bucket. How do you give it access?',
  [['Attach a service account to the VM, with Storage Object Viewer on that bucket', 'The app gets short-lived credentials by itself, and the role covers one bucket only.']],
  [['Give the default service account the Editor role on the project', 'The app could then change nearly everything in the project.'], ['Download a service account key and copy it to the VM', 'A key file can leak and stays valid until someone removes it.'], ['Make the bucket public', 'Then everyone can read it, not only your app.']]);
q('ace-21', 'access', 'security', 'gcp-lab3', 'Admins need SSH to VMs that have no external address. You do not want to open port 22 to the internet. What do you use?',
  [['Identity-Aware Proxy, with a firewall rule that allows its range 35.235.240.0/20', 'Admins sign in with their Google account first, and the VMs need no public address.']],
  [['A firewall rule that allows port 22 from 0.0.0.0/0', 'This opens SSH to the whole internet, and it does not help VMs without a public address.'], ['An external address on each VM only during office hours', 'The VMs would be open to the world for eight hours a day.'], ['Cloud NAT', 'It lets private VMs start connections to the outside. It does not let anyone in.']]);
q('ace-22', 'access', 'security', 'gcp-lab4', 'A password sits in the source code of an app. Where should it go, and how does the app get it?',
  [['In Secret Manager, read by the app\'s service account', 'Access is controlled by IAM for each secret, every value is a version, and reads can be logged.']],
  [['In a label on the VM', 'Everyone who can look at the VM can read its labels.'], ['In a public bucket with a name that is hard to guess', 'Anyone who finds the address can read it.'], ['In a comment in the Terraform code', 'It is still in Git, only in another file.']]);
q('ace-23', 'access', 'security', 'gcp-lab5', 'Which TWO are good habits when you give out roles?',
  [['Give roles to groups instead of single people', 'When someone changes teams, you change the group and not dozens of policies.'], ['Use predefined roles on the smallest resource that works', 'The person gets what the job needs, and nothing around it.']],
  [['Give Owner first, and remove it when there is trouble', 'The damage is done by then, and nobody remembers to remove it.'], ['Share one admin account in the team', 'The audit logs can then no longer say who did something.']]);
q('ace-24', 'access', 'security', 'gcp-lab5', 'A user has Viewer on the organization and Storage Admin on one project. What can the user do in that project?',
  [['See everything, and manage all buckets and files', 'Roles add up. What comes from above and what is set on the project count together.']],
  [['Only see things, because the organization has the last word', 'Inherited roles do not take anything away. Only a deny policy could do that.'], ['Only manage storage, because the project role replaces the other one', 'A role lower down never replaces an inherited one.'], ['Nothing, because the two roles conflict', 'Allow roles cannot conflict. They only add rights.']]);

// ---------- Google Cloud PCA: Designing and planning ----------
q('pca-1', 'design', 'databases', null, 'A payment system serves customers on three continents. It needs SQL, strong consistency everywhere and very high availability. Which database do you design for?',
  [['Spanner in a multi-region configuration', 'It is a relational database that keeps strong consistency across regions and grows by adding nodes.']],
  [['Cloud SQL with read replicas on each continent', 'Replicas can lag behind, and all writes still go to one region.'], ['Firestore with one database per continent', 'The copies would not know each other, and it is not a relational database.'], ['BigQuery', 'It analyzes large data. It is not made for many small payments.']]);
q('pca-2', 'design', 'network', null, 'A company needs a private connection of 10 Gbps or more between its data center and Google Cloud, with steady latency. Its data center is in a location where Google has a presence. What do you propose?',
  [['Dedicated Interconnect, with links in two places for availability', 'It is a direct physical connection of 10 Gbps or more that does not cross the public internet.']],
  [['One HA VPN tunnel', 'It uses the public internet, and one tunnel carries only a few Gbps.'], ['VPC Network Peering', 'It connects two VPCs. It does not reach a data center.'], ['A global external load balancer', 'It brings web users to your servers. It is no link between networks.']]);
q('pca-3', 'design', 'wellarch', 'gcp-lab6', 'A web app must stay up when a whole region fails. Users should always reach the closest healthy region at one address. What is the core of the design?',
  [['A global external Application Load Balancer with backends in several regions', 'One anycast address serves everyone, and the load balancer skips regions that fail their health checks.']],
  [['A VM in each region, and users pick one from a list', 'Users would have to notice the failure and switch by themselves.'], ['A regional load balancer in the largest region', 'It fails together with its region.'], ['One zone with more VMs', 'More servers in one place do not help when the place is gone.']]);
q('pca-4', 'design', 'serverless', null, 'Thousands of devices send readings, with sudden peaks. The part that processes them must not lose data when it is slow for a while. What do you put in between?',
  [['Pub/Sub', 'It accepts the messages at any speed and keeps them until the processing part has confirmed them.']],
  [['A larger database server', 'It moves the limit, but the next peak hits it again.'], ['Cloud CDN', 'It caches answers for readers. It does not hold messages that come in.'], ['A cron job that asks every device', 'Thousands of devices would have to be reachable, and readings get lost in between.']]);
q('pca-5', 'design', 'dr', null, 'The business says: after a disaster we may lose 15 minutes of data, and must be back within 4 hours. What do these two numbers tell you?',
  [['The recovery point objective is 15 minutes and the recovery time objective is 4 hours', 'The first decides how often you copy data. The second decides how much must be ready in the other region.']],
  [['The recovery time objective is 15 minutes and the recovery point objective is 4 hours', 'It is the other way round. The point is about data, and the time is about being back.'], ['Both are service level agreements of Google', 'They are goals of the business. Google\'s agreements are about its services.'], ['Backups once a day are enough', 'A daily backup can lose up to 24 hours of data.']]);
q('pca-6', 'design', 'compute', null, 'A company wants to move 200 VMs out of its data center within three months and improve them later. What do you suggest for the first step?',
  [['Move the VMs as they are with Migrate to Virtual Machines', 'It copies running VMs to Compute Engine with short downtime. Modernizing can follow when the deadline is met.']],
  [['Rewrite all apps for Cloud Run first', 'That is good later, but not for 200 systems in three months.'], ['Install each server again by hand', 'It is slow, and small differences will break some apps.'], ['Wait until all apps run in containers', 'The data center contract will not wait for that.']]);

// ---------- PCA: Managing and provisioning ----------
q('pca-7', 'provision', 'network', null, 'Many projects should use the same network, which one central team runs. App teams must keep control of their own VMs. What do you use?',
  [['Shared VPC', 'The host project owns the network, and service projects place their VMs in its subnets.']],
  [['The Owner role for all teams on one large project', 'Then every team could change the network and the VMs of the others.'], ['A separate VPC with the same range in every project', 'Networks with the same range can never be connected.'], ['External addresses for all traffic between projects', 'Private traffic would go over public addresses, and the central team controls nothing.']]);
q('pca-8', 'provision', 'network', null, 'Three VPCs are peered: A with B, and B with C. Servers in A cannot reach servers in C. Why?',
  [['VPC Network Peering is not transitive', 'A peering connects exactly two networks. A and C need their own peering, or another design such as Network Connectivity Center.']],
  [['B must have an external address', 'Peering uses only private addresses.'], ['The three VPCs are in different regions', 'A VPC is global, so regions do not matter for peering.'], ['A firewall in B blocks the traffic', 'The traffic never enters B, because there is no route from A to C.']]);
q('pca-9', 'provision', 'governance', null, 'Several engineers run Terraform for the same production project. Where do you keep the state file?',
  [['In a Cloud Storage bucket with versioning, as a remote backend', 'All use the same state, Terraform locks it during a change, and you can go back to an older version.']],
  [['In Git, next to the code', 'State can hold passwords, and Git does not stop two people from applying at once.'], ['On the laptop of the lead engineer', 'Nobody else can work, and a broken laptop loses the state.'], ['Nowhere, because Terraform finds the resources by itself', 'Without state Terraform would try to create everything again.']]);
q('pca-10', 'provision', 'compute', null, 'A team wants Kubernetes, but does not want to size, patch or pay for idle nodes. Which GKE mode fits?',
  [['Autopilot', 'Google runs the nodes, and in general you pay for what your pods request.']],
  [['Standard with one large node pool', 'You would still choose, watch and pay for the nodes.'], ['Kubernetes installed on Compute Engine VMs', 'Then the team runs the control plane as well.'], ['Standard with Spot nodes only', 'It is cheaper, but nodes can vanish, and you still manage the pools.']]);

// ---------- PCA: Security and compliance ----------
q('pca-11', 'secure', 'security', null, 'A company fears that someone with valid credentials copies data from BigQuery and Cloud Storage to a project outside the company. Which control is made for this?',
  [['VPC Service Controls', 'It puts a perimeter around Google\'s services, so data cannot leave it even when the user has the right role.']],
  [['Firewall rules that block outgoing traffic', 'They work on VMs. These services are reached through Google\'s APIs.'], ['Longer passwords', 'The person in this story already has valid credentials.'], ['Cloud Armor', 'It protects websites behind a load balancer against attacks from outside.']]);
q('pca-12', 'secure', 'security', null, 'A regulator demands that the company can make its data unreadable at any moment by turning off a key. What do you use?',
  [['Customer-managed encryption keys in Cloud KMS', 'You own the key. When you disable it, the services can no longer read the data.']],
  [['The default encryption at rest', 'It is always on, but Google manages the keys and you cannot turn them off.'], ['HTTPS for all connections', 'It protects data on its way, not the stored data.'], ['Uniform bucket-level access', 'It makes permissions simpler. It does not use a key of yours.']]);
q('pca-13', 'secure', 'governance', null, 'No VM in the whole company may ever get an external IP address, whoever creates it. How do you enforce this?',
  [['With an organization policy constraint on the organization', 'It refuses such VMs in every project below, also for project owners.']],
  [['With a wiki page for all teams', 'It asks nicely, but it stops nobody.'], ['By removing the Compute Admin role from everyone', 'Then nobody can create VMs at all.'], ['With a script that deletes external addresses each night', 'Until the script runs, the VM is open to the internet.']]);
q('pca-14', 'secure', 'security', 'gcp-lab5', 'A build pipeline outside Google Cloud deploys to your project. Today it uses a service account key that never expires. What is the better design?',
  [['Workload Identity Federation', 'The pipeline proves who it is with its own identity and gets a short-lived token. There is no key to steal.']],
  [['A new key each year', 'A stolen key would still work for months.'], ['The key in the source code, but encrypted', 'Then you have to hide the password for the encryption instead.'], ['The personal account of an engineer', 'The pipeline breaks when the engineer leaves, and the logs name the wrong person.']]);

// ---------- PCA: Analyzing and optimizing ----------
q('pca-15', 'optimize', 'billing', null, 'A set of VMs has run day and night for a year, and will keep running for at least three more. Which step lowers the cost the most without touching the app?',
  [['A three-year committed use discount', 'You promise to use the resources and pay much less for them than on demand.']],
  [['Spot VMs', 'They are cheap, but can stop at any moment, and this app must keep running.'], ['Moving the VMs to another project', 'The price is the same in every project of the billing account.'], ['Larger VMs', 'They cost more, and nobody asked for more power.']]);
q('pca-16', 'optimize', 'storage', 'gcp-lab2', 'Logs are read often in the first month, rarely until day 90, and never after one year. How do you cut the cost without daily work?',
  [['Lifecycle rules that move files to a colder class and delete them after a year', 'The rules run by themselves, and each file costs only what its age deserves.']],
  [['Keep everything in Standard, to be safe', 'This is the most expensive way to store files that nobody reads.'], ['Upload directly to Archive', 'Reading costs more there, and the files are read often in the first month.'], ['Ask the team to clean up each quarter', 'It will be forgotten, and mistakes delete the wrong files.']]);
q('pca-17', 'optimize', 'monitor', null, 'The product team and the operations team argue about whether the service is reliable enough to release new features. What gives them a shared answer?',
  [['A service level objective with an error budget', 'Both agree on a target. As long as errors stay below the budget, releases go on. If it is used up, reliability comes first.']],
  [['A goal of zero errors', 'It cannot be reached, and it would stop every release.'], ['The number of alerts per week', 'Alerts show how noisy the monitoring is, not how users feel.'], ['The service level agreement of Google', 'It covers Google\'s services, not your own app.']]);
q('pca-18', 'optimize', 'wellarch', null, 'Which TWO changes make a system easier to run, according to the Google Cloud Well-Architected Framework?',
  [['Automate deployments and make small changes often', 'Small, repeatable steps are easier to test, to understand and to undo.'], ['Define what healthy means, and watch it', 'You find problems before your users tell you.']],
  [['Change production by hand to save time', 'Nobody knows later what was changed, and it cannot be repeated.'], ['Collect all changes in one large release per year', 'A large release has many possible causes when something breaks.']]);

// ---------- PCA: Managing implementation ----------
q('pca-19', 'implement', 'governance', null, 'Terraform changes to production should be checked by a second person before they run. What process do you set up?',
  [['Changes come as pull requests, the pipeline shows the plan, and apply runs after approval', 'The reviewer sees the exact effect before it happens, and Git keeps the history.']],
  [['Everyone applies from a laptop and writes an email afterwards', 'The check comes too late, and nobody sees the plan.'], ['Only the console may be used', 'Clicks cannot be reviewed before they happen, and they cannot be repeated.'], ['Terraform runs each night without anyone looking', 'A mistake then reaches production while all are asleep.']]);
q('pca-20', 'implement', 'compute', null, 'You want to give a new version on Cloud Run to 5 percent of the users first, and go back at once if it fails. How?',
  [['Deploy it as a new revision without traffic, then split the traffic between the revisions', 'Old revisions stay available, so going back is only a change of the percentages.']],
  [['Deploy it, and ask 5 percent of the users to test', 'All users get the new version, whatever you ask.'], ['Make a second project with a copy of the app', 'It works, but you must split the users yourself and keep two setups equal.'], ['Delete the old revision, then deploy', 'You lose the quick way back, and there may be a gap.']]);
q('pca-21', 'implement', 'serverless', null, 'An app calls a slow partner service for each order, and customers wait for it. The partner accepts only 10 calls per second. What do you change?',
  [['Put the calls in a Cloud Tasks queue with a rate limit, and answer the customer at once', 'The queue calls the partner at the allowed speed and tries again when a call fails.']],
  [['Send all calls at the same time from more servers', 'The partner would refuse most of them.'], ['Make the customer\'s browser wait longer', 'It hides the problem and makes it worse for the customer.'], ['Store the orders in Cloud CDN', 'It caches web content. It cannot call a partner.']]);

// ---------- PCA: Solution and operations excellence ----------
q('pca-22', 'excel', 'monitor', 'gcp-lab6', 'A global load balancer answers 502 for all requests. The VMs run, and the app answers on each VM itself. What do you check first?',
  [['Whether the firewall lets 35.191.0.0/16 and 130.211.0.0/22 reach the VMs', 'The health checks come from these ranges. When they are blocked, no server counts as healthy.']],
  [['Whether the DNS name is right', 'The answer 502 comes from the load balancer, so the name already works.'], ['Whether the VMs have external addresses', 'Servers behind a load balancer do not need them.'], ['Whether the users have the right IAM role', 'IAM does not decide about ordinary visitors of a website.']]);
q('pca-23', 'excel', 'dr', null, 'Backups of a database run every night without errors. Why is that not enough to be sure that you can recover?',
  [['Nobody has tried a restore, so regular recovery tests are missing', 'Only a test shows whether the backup is complete and how long a restore takes.']],
  [['Backups must run every hour by law', 'How often depends on how much data the business may lose.'], ['Google deletes backups after a week', 'You choose how long backups are kept.'], ['Backups are useless in the cloud', 'Deletes, mistakes and attacks happen there too.']]);
q('pca-24', 'excel', 'wellarch', null, 'After an outage, what does a good review look like?',
  [['It looks for causes in the system without blaming people, and ends with tasks that have an owner', 'People then speak openly, and the same failure becomes less likely.']],
  [['It finds the person who made the mistake', 'People will hide problems next time, and the weak spot in the system stays.'], ['It is skipped when the service is back', 'The cause is still there and will return.'], ['It is written, but only for the managers', 'The teams who could prevent the next outage do not learn from it.']]);

// ---------- Oracle Cloud ----------
q("ocif-01", "concepts", "basics", "oci-lab1", "A team wants servers without buying hardware, and wants to pay only for what it uses. Which cloud idea is this?",
  [["Pay as you go for resources you rent","You rent capacity and pay for what you use, instead of buying machines up front."]],
  [["A private data center that you own","That is the opposite: you buy and run the hardware yourself."],["A fixed yearly license for every server","Cloud use is metered. A fixed license does not follow what you use."],["A backup tape stored off site","Off-site tapes are a backup method, not the cloud model."]]);
q("ocif-02", "concepts", "shared", "oci-lab5", "Who patches the operating system of a compute instance that you created in OCI?",
  [["You do. Oracle runs the cloud, and you manage what you put in it","In the shared responsibility model the customer patches the guest operating system of an instance."]],
  [["Oracle does, for every instance","Oracle maintains the hardware and the hypervisor, not the operating system you installed."],["Nobody, because instances patch themselves","Instances do not patch themselves unless you set that up."],["The internet provider","The provider of your internet connection has no role in patching your servers."]]);
q("ocif-03", "concepts", "basics", null, "What is an OCI region?",
  [["A geographic area with one or more availability domains","A region is a localized geographic area, and it contains availability domains."]],
  [["A single physical server","A region holds many data centers, not one server."],["A folder inside a compartment","Compartments are logical folders, not places."],["A billing account","Billing is separate from where resources run."]]);
q("ocif-04", "concepts", "dr", "oci-lab6", "You want a workload to survive the loss of one data center inside a region. What do you use?",
  [["Availability domains, or fault domains inside one availability domain","Availability domains are separate data centers. Fault domains separate hardware inside one of them."]],
  [["A second compartment in the same data center","A compartment does not move the workload to other hardware."],["A larger shape on the same host","A bigger shape on the same host still fails with that host."],["Object Storage versioning","Versioning keeps old copies of files. It does not keep servers running."]]);
q("ocif-05", "core", "network", "oci-lab1", "What is a VCN?",
  [["Your private virtual network in one region","A virtual cloud network is the private network where you place subnets and instances."]],
  [["A public bucket for files","Buckets belong to Object Storage."],["A user group","Groups are part of IAM."],["A billing report","A VCN is a network, not a report."]]);
q("ocif-06", "core", "network", "oci-lab1", "How many addresses does OCI keep in every subnet?",
  [["Three: the network address, the default gateway and the broadcast address","OCI reserves the first two addresses and the last one in each subnet."]],
  [["Five, the same as AWS","AWS reserves five. OCI reserves three."],["None, every address is usable","The network address, the gateway and the broadcast address are reserved."],["One, only the broadcast address","OCI also keeps the network address and the default gateway."]]);
q("ocif-07", "core", "network", "oci-lab3", "A public subnet needs to reach the internet. What must its route table contain?",
  [["A route for 0.0.0.0/0 that points to an internet gateway","The internet gateway is the door, and the route tells the subnet to use it."]],
  [["A route to a service gateway only","A service gateway reaches Oracle services, not the whole internet."],["A security list with no rules","An empty security list blocks traffic. It does not route it."],["A NAT gateway that is turned off","A disabled or missing path cannot carry internet traffic."]]);
q("ocif-08", "core", "compute", "oci-lab3", "What does a compute shape describe?",
  [["The CPUs, memory and network of an instance","The shape is the size of the instance: processor, memory and bandwidth."]],
  [["The operating system image only","The image is chosen separately from the shape."],["The name of the compartment","The compartment is where the instance lives."],["The public IP address","The address is assigned to the network card, not by the shape name."]]);
q("ocif-09", "core", "storage", "oci-lab2", "Which storage keeps files as objects in buckets?",
  [["Object Storage","Object Storage stores files as objects inside buckets."]],
  [["Block Volume","Block Volume is a disk attached to an instance."],["File Storage","File Storage is a shared file system mounted by instances."],["A security list","A security list is a firewall, not storage."]]);
q("ocif-10", "core", "storage", "oci-lab2", "A bucket must not be readable by strangers. Which access type do you keep?",
  [["NoPublicAccess","NoPublicAccess keeps the bucket private. Only signed requests that a policy allows can read it."]],
  [["ObjectRead","ObjectRead lets anyone read objects without signing in."],["ObjectReadWithoutList","This still lets anyone read an object if they know its name."],["PublicReadWrite","That would let strangers change the files too."]]);
q("ocif-11", "core", "databases", null, "Which OCI service is a managed Oracle Database that you do not install yourself?",
  [["Autonomous Database","Autonomous Database is managed by Oracle, including patching and tuning."]],
  [["A compute instance with a disk","You would install and manage the database yourself there."],["Object Storage","Object Storage holds files, not a running database."],["A load balancer","A load balancer spreads requests. It does not store data."]]);
q("ocif-12", "core", "governance", "oci-lab5", "What is a compartment used for?",
  [["To group resources and control who can manage them","Compartments organize resources, and policies can be limited to one compartment."]],
  [["To give an instance a public address","Addresses come from the subnet and the network card."],["To store encryption keys","Keys are stored in a vault."],["To replace a region","A compartment is logical. It is not a location."]]);
q("ocif-13", "security", "security", "oci-lab5", "A new IAM user can sign in but cannot create anything. Why?",
  [["No policy gives the user permission yet","Users get no permissions until a group they belong to is allowed by a policy."]],
  [["The user must first create a VCN","Creating a VCN also needs a policy."],["Users are administrators by default","New users are not administrators by default."],["The tenancy has no region","A tenancy always has a home region."]]);
q("ocif-14", "security", "security", "oci-lab3", "How do security lists treat traffic?",
  [["They only allow. Traffic that no rule allows is dropped","Security lists have allow rules only. There is no deny rule."]],
  [["They deny first and then allow","OCI security lists do not have deny rules."],["They allow everything unless a rule denies it","The default is to drop what is not allowed."],["They apply only to buckets","Security lists apply to traffic in a subnet."]]);
q("ocif-15", "security", "security", "oci-lab4", "Where should an application keep a database password?",
  [["In a secret in a vault","Vault secrets keep passwords encrypted and out of the code."]],
  [["In the source code","Anyone who reads the code then has the password."],["In the instance name","Names are visible and are not encrypted secrets."],["In a public bucket","A public bucket would expose the password."]]);
q("ocif-16", "security", "security", "oci-lab5", "Which statement lets developers manage resources only in the dev compartment?",
  [["Allow group developers to manage all-resources in compartment dev","The statement names the group, the verb and the compartment."]],
  [["Allow group developers to manage all-resources in tenancy","That gives the group the whole tenancy, not only dev."],["Allow any-user to manage all-resources in compartment dev","That would let everyone manage dev."],["Deny group developers to inspect compartment dev","A deny is not how OCI grants access, and inspect is read only."]]);
q("ocif-17", "pricing", "billing", null, "Which pricing model charges less when you commit to use a service for a period?",
  [["A committed or universal credit commitment","A commitment lowers the price in exchange for agreeing to spend an amount."]],
  [["Pay as you go at the list price","Pay as you go has no commitment discount."],["The free tier only","The free tier is limited free usage, not a commitment discount."],["A support ticket","Support does not change the usage price by itself."]]);
q("ocif-18", "pricing", "billing", "oci-lab5", "How can a company see the cost of one department separately?",
  [["Put that department in its own compartment and filter the cost report by compartment","Compartments can separate usage in cost reports."]],
  [["Give every user a different region","Regions are locations, and they do not label a department."],["Turn off all tags and compartments","Then the costs cannot be separated."],["Use one public bucket for invoices","A bucket does not split the bill by department."]]);
q("ocif-19", "pricing", "billing", null, "What does the OCI free tier include?",
  [["A set of always-free services, plus trial credits for new accounts","New accounts get trial credits, and some services stay free within limits."]],
  [["Unlimited use of every service","The free tier has limits."],["Free support engineers on site","Support visits are not part of the free tier."],["A free physical server shipped to you","The free tier is cloud usage, not hardware."]]);
q("ocif-20", "pricing", "billing", null, "Who do you contact when a production service is down and you need Oracle to help?",
  [["Oracle Support, with a support request","Support requests are how you ask Oracle for help with a service problem."]],
  [["The compartment administrator of another company","Another company cannot open your Oracle support case."],["A security list","A security list cannot contact support."],["Object Storage","Storage does not handle support cases."]]);
q("ocif-21", "core", "network", "oci-lab6", "What does a load balancer do?",
  [["It sends requests to healthy backend servers","A load balancer spreads traffic across backends that pass health checks."]],
  [["It stores files","That is Object Storage."],["It creates users","Creating users is the job of IAM, not of a load balancer."],["It encrypts disks only","Encryption is not the job of a load balancer."]]);
q("ocif-22", "security", "security", "oci-lab3", "What is the difference between a security list and a network security group?",
  [["A security list applies to a subnet. A network security group applies to the network cards you attach it to","Both allow traffic, but they are attached at different places."]],
  [["A network security group applies to a whole region","An NSG belongs to a VCN and is attached to network cards."],["A security list can only deny traffic","Security lists only allow."],["They are the same object with two names","They are separate resources."]]);
q("ocif-23", "core", "governance", "oci-lab1", "Which tool describes OCI resources in files so you can create them again?",
  [["Terraform, with the oracle/oci provider","Terraform files describe the resources, and the provider creates them."]],
  [["A security list","A security list filters traffic."],["A health check","A health check tests backends."],["A budget alert","A budget warns about cost. It does not create resources."]]);
q("ocif-24", "concepts", "wellarch", null, "Which design keeps a web site up when one instance fails?",
  [["Two instances behind a load balancer","If one instance fails, the load balancer sends traffic to the other."]],
  [["One large instance","One instance is a single point of failure."],["A private bucket","A bucket does not serve the running site by itself."],["A stopped instance","A stopped instance serves nothing."]]);
q("ocia-01", "identity", "security", "oci-lab5", "Developers must manage instances in dev and nothing in prod. What do you create?",
  [["A group for developers and a policy that allows that group to manage instances in compartment dev","Group membership plus a policy scoped to dev gives exactly that access."]],
  [["A policy that allows developers to manage all-resources in tenancy","That is wider than dev."],["A public subnet","A subnet does not grant IAM permissions."],["A vault key","A key encrypts data. It does not grant access to manage instances."]]);
q("ocia-02", "identity", "governance", "oci-lab5", "Where do IAM users and groups live?",
  [["In the tenancy, not inside a compartment","Users and groups are tenancy-wide. Compartments hold other resources."]],
  [["Inside each subnet","Subnets hold network addresses."],["Inside a bucket","Buckets hold objects."],["On each instance","Instances do not store IAM users."]]);
q("ocia-03", "identity", "security", "oci-lab5", "An instance must read a bucket without storing a user key on it. What do you use?",
  [["A dynamic group of instances and a policy for that dynamic group","Dynamic groups let instances call services with their own identity."]],
  [["A public bucket","That would expose the files to everyone."],["The root user API key copied to the instance","A root key on a server is a large risk."],["An internet gateway","A gateway routes traffic. It does not identify the instance."]]);
q("ocia-04", "identity", "security", "oci-lab5", "Which policy verb allows reading a resource but not changing it?",
  [["inspect, or read when the contents are needed","inspect lists resources. read also shows their details. Neither changes them."]],
  [["manage","manage includes create, change and delete."],["use","use can change some things, but it is more than reading."],["delete","delete removes resources."]]);
q("ocia-05", "network", "network", "oci-lab1", "You need a subnet for web servers that can have public IP addresses. What do you create?",
  [["A public subnet, and an internet gateway with a default route","Public addresses work only when the subnet allows them and a route reaches an internet gateway."]],
  [["A private subnet with public addresses prohibited","That subnet cannot give instances public addresses."],["A bucket","A bucket is storage."],["A compartment only","A compartment does not route traffic."]]);
q("ocia-06", "network", "network", "oci-lab3", "Instances in a private subnet must download updates, but the internet must not start connections to them. What do you add?",
  [["A NAT gateway, and a route for 0.0.0.0/0 to it","A NAT gateway allows outbound connections only."]],
  [["An internet gateway","An internet gateway allows traffic both ways for public addresses."],["A public IP on each instance","A public IP lets the internet reach the instance if rules allow it."],["A second security list with no rules","That does not give outbound internet access."]]);
q("ocia-07", "network", "network", "oci-lab2", "Private instances must reach Object Storage without using the internet. What do you add?",
  [["A service gateway","A service gateway reaches Oracle services over the Oracle network."]],
  [["An internet gateway","That sends the traffic over the internet."],["A public bucket","Making the bucket public does not create a private path."],["A larger shape","The shape does not change the network path."]]);
q("ocia-08", "network", "network", "oci-lab3", "Web traffic to an instance times out. The instance is running and has a public IP. The route to the internet gateway exists. What do you check next?",
  [["Whether a security list or network security group allows TCP port 80","If the path exists, the firewall rules are the next reason traffic is dropped."]],
  [["Whether the bucket is versioned","Versioning does not affect web traffic to an instance."],["Whether the user has an email address","Email is unrelated to the packet path."],["Whether the vault is deleted","A vault does not filter port 80."]]);
q("ocia-09", "network", "network", "oci-lab1", "Two subnets in the same VCN cannot use overlapping ranges. Why?",
  [["Addresses inside one VCN must be unique so routing can tell them apart","Overlapping subnet ranges would make addresses ambiguous."]],
  [["Because buckets need unique names","Bucket names are unrelated to subnet ranges."],["Because each subnet must be a /16","Subnets can be smaller than the VCN."],["Because OCI allows only one subnet","A VCN can have many subnets."]]);
q("ocia-10", "network", "network", "oci-lab6", "A load balancer health check fails for every backend. The servers answer on port 80 from inside the subnet. What is a likely cause?",
  [["The security list does not allow the health check to reach port 80","Health checks are traffic too, and a security list can drop them."]],
  [["The bucket versioning is off","Versioning does not affect health checks."],["The compartment name is too short","Names do not block health checks."],["The tenancy has two regions","Regions do not block a health check inside one subnet."]]);
q("ocia-11", "network", "dr", "oci-lab6", "You want instances spread across separate hardware racks in one availability domain. What do you use?",
  [["Fault domains","Fault domains separate hardware inside an availability domain."]],
  [["Compartments","Compartments are logical folders."],["Namespaces","A namespace names Object Storage."],["Security lists","Security lists filter traffic."]]);
q("ocia-12", "compute", "compute", "oci-lab3", "You need to stop an instance but keep its boot volume. Which action do you use?",
  [["Stop","Stop keeps the instance and its disks. Terminate deletes the instance."]],
  [["Terminate","Terminate removes the instance."],["Delete the VCN","That removes the network, not a clean stop."],["Remove the public IP only","That changes reachability, not the running state."]]);
q("ocia-13", "compute", "compute", "oci-lab3", "A startup script should install a web server when the instance is created. Where do you put it?",
  [["In the instance metadata as user data","Cloud-init reads user data and runs the script at first boot."]],
  [["In a security list rule","A rule cannot install software."],["In the compartment description","A description is only text for people."],["In the route table","A route table only forwards packets."]]);
q("ocia-14", "compute", "compute", "oci-lab6", "Which shape choice fits a small test web server?",
  [["VM.Standard.E2.1.Micro","The micro shape is a small instance, enough for a test web server."]],
  [["A shape with no memory","Every shape has memory. This is not a real choice."],["A vault","A vault stores keys, not a server."],["A bucket","A bucket stores files, not a running server."]]);
q("ocia-15", "compute", "compute", "oci-lab3", "An instance has no public IP, and you did not ask for one. Can the internet open a connection to it?",
  [["No. Without a public IP the internet cannot reach it directly","A private address is not reachable from the internet."]],
  [["Yes, every instance is public","Instances are not public unless they have a public address and rules allow it."],["Yes, if the bucket is public","A bucket setting does not expose an instance."],["Yes, if the user is an administrator","IAM rights do not give the instance a public path."]]);
q("ocia-16", "storage", "storage", "oci-lab2", "Someone overwrote a file in a bucket with versioning enabled. How do you get the old file back?",
  [["Restore or download the previous version of the object","Versioning keeps earlier copies when a file is overwritten."]],
  [["Create a new VCN","A network does not restore files."],["Stop the instance","Stopping a server does not restore an object."],["Change the security list","A firewall rule does not keep file versions."]]);
q("ocia-17", "storage", "storage", "oci-lab2", "What is the Object Storage namespace?",
  [["The unique name of your tenancy in Object Storage, used in bucket paths","Buckets live inside the namespace of the tenancy."]],
  [["The name of a subnet","A subnet is a network range."],["A fault domain","A fault domain is hardware placement."],["A policy statement","A policy grants permissions."]]);
q("ocia-18", "storage", "storage", "oci-lab4", "Which service stores encryption keys that secrets use?",
  [["Vault","A vault holds the keys that encrypt secrets and other data."]],
  [["A route table","A route table forwards packets."],["An internet gateway","A gateway connects a VCN to the internet."],["A load balancer","A load balancer spreads requests."]]);
q("ocia-19", "storage", "storage", "oci-lab2", "You want to upload main.tf from your project folder to a bucket. Which command does that?",
  [["oci os object put --bucket-name notes --file main.tf","The object put command uploads a local file."]],
  [["oci os bucket delete --bucket-name notes","That deletes the bucket."],["oci network vcn list","That lists networks."],["oci iam user list","That lists users."]]);
q("ocia-20", "balance", "monitor", "oci-lab6", "A load balancer sends traffic to only one of two web servers. What do you check?",
  [["Whether the second server is in the backend set","A server receives traffic only if it is a backend."]],
  [["Whether the first server has a longer name","Names do not decide traffic."],["Whether versioning is on","Versioning is a bucket setting."],["Whether a compartment is empty","An empty compartment is unrelated."]]);
q("ocia-21", "balance", "monitor", "oci-lab6", "The site must keep working when one web server is stopped. What must be true?",
  [["The load balancer has another healthy backend","The remaining healthy backend can answer the requests."]],
  [["The stopped server keeps a public IP","A stopped server does not answer."],["The bucket is public","A public bucket does not replace a web server."],["SSH is open to the world","SSH access does not keep the site up."]]);
q("ocia-22", "balance", "databases", null, "Which database service patches and tunes itself?",
  [["Autonomous Database","Oracle manages patching and tuning for Autonomous Database."]],
  [["A database you install on a compute instance","Then you patch it yourself."],["Object Storage","Object Storage is not a database."],["A security list","A security list is a firewall."]]);
q("ocia-23", "balance", "monitor", "oci-lab6", "What does a backend set health check use to decide that a server is healthy?",
  [["It connects to the backend and checks the response, for example an HTTP path","The health checker uses the protocol, port and path you set."]],
  [["It reads the compartment description","Descriptions are not health checks."],["It counts the users in IAM","Users do not show whether a server answers."],["It checks the bucket versioning","Versioning is unrelated to server health."]]);
q("ocia-24", "identity", "security", "oci-lab5", "Which TWO are good habits for OCI policies?",
  [["Give access to a group, not to one user by name","Groups make access easier to review and change."],["Limit the policy to the compartment that needs it","A smaller scope limits the damage of a mistake."]],
  [["Give every group manage all-resources in tenancy","That is far more access than most groups need."],["Put API keys in a public bucket","That exposes the keys."]]);

addSpecialtyQuestions(q);
addFinOpsQuestions(q);
Object.assign(EXAMS, SPECIALTY_EXAMS, FINOPS_EXAMS);
export const QUESTIONS = list;
