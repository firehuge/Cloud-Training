// The practice bank for Cert Prep. Every option has its own explanation, because knowing why the
// others are wrong is most of the exam. Written for this app: these are not real exam questions.
export const EXAMS = {
  clf: { name: 'Cloud Practitioner', code: 'CLF-C02', questions: 65, minutes: 90, pass: 700, domains: [
    { id: 'concepts', name: 'Cloud Concepts', weight: 24 }, { id: 'security', name: 'Security and Compliance', weight: 30 },
    { id: 'tech', name: 'Cloud Technology and Services', weight: 34 }, { id: 'billing', name: 'Billing, Pricing, and Support', weight: 12 }] },
  saa: { name: 'Solutions Architect Associate', code: 'SAA-C03', questions: 65, minutes: 130, pass: 720, domains: [
    { id: 'secure', name: 'Design Secure Architectures', weight: 30 }, { id: 'resilient', name: 'Design Resilient Architectures', weight: 26 },
    { id: 'performing', name: 'Design High-Performing Architectures', weight: 24 }, { id: 'cost', name: 'Design Cost-Optimized Architectures', weight: 20 }] },
};
export const TOPICS = { billing: 'Billing and pricing', shared: 'Shared responsibility', wellarch: 'Well-Architected', storage: 'Storage tiers and lifecycle', databases: 'Managed databases', network: 'Networking and hybrid', security: 'IAM and security', serverless: 'Serverless and decoupling', dr: 'Disaster recovery' };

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

export const QUESTIONS = list;
