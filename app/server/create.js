import { nextFree, parseCidr } from '../public/cidr.js';
import { UserError } from './workspaces.js';

// The palette builds everything by running real AWS CLI commands, so the console shows learners
// exactly how to do the same thing by hand. aws(args) runs one command and returns its JSON.
const tag = (type, name, extra = '') => ['--tag-specifications', `ResourceType=${type},Tags=[{Key=Name,Value=${name}}${extra}]`];
const NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,60}$/;
const need = (v, what) => { if (!v) throw new UserError(`Pick ${what} first.`); return v; };
const nameOk = (v) => { if (!NAME.test(v || '')) throw new UserError('Names use letters, numbers, dots, dashes and spaces.'); return v; };
const portOk = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 65535) throw new UserError('Ports go from 0 to 65535.'); return String(n); };
const cidrOk = (v, min, max) => { const c = parseCidr(v); if (!c) throw new UserError(`${v} is not a valid CIDR range.`); if (!c.aligned) throw new UserError(`${v} has host bits set. The network address is ${c.cidr}.`); if (c.prefix < min || c.prefix > max) throw new UserError(`AWS allows /${min} to /${max} here.`); return v; };

export const WEB_USER_DATA = (name) => `#!/bin/bash
dnf install -y nginx
cat > /usr/share/nginx/html/index.html <<'HTML'
<h1>Hello from ${name}</h1>
<p>Your request made it all the way to the web server.</p>
HTML
systemctl enable --now nginx
`;

export const CREATORS = {
  async vpc({ aws, p, t }) {
    nameOk(p.name); cidrOk(p.cidr, 16, 28);
    const { Vpc } = await aws(['ec2', 'create-vpc', '--cidr-block', p.cidr, ...tag('vpc', p.name)]);
    if (p.internet) {
      const { InternetGateway: g } = await aws(['ec2', 'create-internet-gateway', ...tag('internet-gateway', p.name + '-igw')]);
      await aws(['ec2', 'attach-internet-gateway', '--internet-gateway-id', g.InternetGatewayId, '--vpc-id', Vpc.VpcId]);
    }
    return Vpc.VpcId;
  },
  async subnet({ aws, p, t }) {
    nameOk(p.name); const vpc = t.vpcs.find((v) => v.id === need(p.vpc, 'a VPC'));
    const cidr = p.cidr || nextFree(vpc.cidr, t.subnets.filter((s) => s.vpc === vpc.id).map((s) => s.cidr), Math.max(24, parseCidr(vpc.cidr).prefix));
    if (!cidr) throw new UserError('No free /24 is left in this VPC. Enter a smaller range.');
    cidrOk(cidr, 16, 28);
    const { Subnet: s } = await aws(['ec2', 'create-subnet', '--vpc-id', vpc.id, '--cidr-block', cidr, '--availability-zone', p.az || 'us-east-1a', ...tag('subnet', p.name)]);
    if (p.public) {
      const igw = t.igws.find((g) => g.vpc === vpc.id);
      if (!igw) throw new UserError('The subnet was created, but it stays private: this VPC has no internet gateway. Add one from the palette, then add a route.');
      const { RouteTable: r } = await aws(['ec2', 'create-route-table', '--vpc-id', vpc.id, ...tag('route-table', p.name + '-rt')]);
      await aws(['ec2', 'create-route', '--route-table-id', r.RouteTableId, '--destination-cidr-block', '0.0.0.0/0', '--gateway-id', igw.id]);
      await aws(['ec2', 'associate-route-table', '--route-table-id', r.RouteTableId, '--subnet-id', s.SubnetId]);
      await aws(['ec2', 'modify-subnet-attribute', '--subnet-id', s.SubnetId, '--map-public-ip-on-launch']);
    }
    return s.SubnetId;
  },
  async igw({ aws, p, t }) {
    nameOk(p.name); need(p.vpc, 'a VPC');
    if (t.igws.some((g) => g.vpc === p.vpc)) throw new UserError('This VPC already has an internet gateway. AWS allows one per VPC.');
    const { InternetGateway: g } = await aws(['ec2', 'create-internet-gateway', ...tag('internet-gateway', p.name)]);
    await aws(['ec2', 'attach-internet-gateway', '--internet-gateway-id', g.InternetGatewayId, '--vpc-id', p.vpc]);
    return g.InternetGatewayId;
  },
  async nat({ aws, p, t }) {
    nameOk(p.name); const s = t.subnets.find((x) => x.id === need(p.subnet, 'a public subnet'));
    if (!s?.public) throw new UserError('A NAT gateway has to sit in a public subnet (one with a route to an internet gateway).');
    const eip = await aws(['ec2', 'allocate-address', '--domain', 'vpc']);
    const { NatGateway: n } = await aws(['ec2', 'create-nat-gateway', '--subnet-id', s.id, '--allocation-id', eip.AllocationId, ...tag('natgateway', p.name)]);
    if (p.private) {
      const { RouteTable: r } = await aws(['ec2', 'create-route-table', '--vpc-id', s.vpc, ...tag('route-table', p.name + '-private-rt')]);
      await aws(['ec2', 'create-route', '--route-table-id', r.RouteTableId, '--destination-cidr-block', '0.0.0.0/0', '--nat-gateway-id', n.NatGatewayId]);
      await aws(['ec2', 'associate-route-table', '--route-table-id', r.RouteTableId, '--subnet-id', p.private]);
    }
    return n.NatGatewayId;
  },
  async route({ aws, p }) {
    need(p.rt, 'a route table'); cidrOk(p.cidr, 0, 32); need(p.target, 'a target');
    const flag = { igw: '--gateway-id', nat: '--nat-gateway-id', tgw: '--transit-gateway-id', pcx: '--vpc-peering-connection-id' }[p.target.split('-')[0]];
    if (!flag) throw new UserError('That target is not supported.');
    await aws(['ec2', 'create-route', '--route-table-id', p.rt, '--destination-cidr-block', p.cidr, flag, p.target]);
    return p.rt;
  },
  async sg({ aws, p }) {
    nameOk(p.name); need(p.vpc, 'a VPC');
    const { GroupId } = await aws(['ec2', 'create-security-group', '--group-name', p.name, '--description', p.name, '--vpc-id', p.vpc]);
    if (p.port !== '' && p.port != null) await aws(['ec2', 'authorize-security-group-ingress', '--group-id', GroupId, '--protocol', 'tcp', '--port', portOk(p.port), '--cidr', cidrOk(p.cidr || '0.0.0.0/0', 0, 32)]);
    return GroupId;
  },
  async sgrule({ aws, p }) {
    need(p.sg, 'a security group');
    const verb = p.remove ? 'revoke' : 'authorize', src = String(p.source || '0.0.0.0/0').trim();
    const proto = ['tcp', 'udp', 'icmp'].includes(p.proto) ? p.proto : 'tcp';
    await aws(['ec2', `${verb}-security-group-ingress`, '--group-id', p.sg, '--protocol', proto, '--port', proto === 'icmp' ? '-1' : portOk(p.port), ...(src.startsWith('sg-') ? ['--source-group', src] : ['--cidr', cidrOk(src, 0, 32)])]);
    return p.sg;
  },
  async ec2({ aws, p, t }) {
    nameOk(p.name); const s = t.subnets.find((x) => x.id === need(p.subnet, 'a subnet')); need(p.sg, 'a security group');
    const images = await aws(['ec2', 'describe-images', '--owners', 'amazon', '--filters', 'Name=name,Values=al20*-ami-20*-x86_64,amzn2-ami-hvm-*-x86_64-gp2', '--query', 'sort_by(Images,&CreationDate)[-1:].{ImageId:ImageId,Name:Name}']);
    const ami = images?.[0]?.ImageId; if (!ami) throw new UserError('The simulator has no Amazon Linux image to start from.');
    const { Instances: [i] } = await aws(['ec2', 'run-instances', '--image-id', ami, '--instance-type', 't3.micro', '--subnet-id', s.id, '--security-group-ids', p.sg, p.publicIp ? '--associate-public-ip-address' : '--no-associate-public-ip-address', ...(p.web ? ['--user-data', WEB_USER_DATA(p.name)] : []), ...tag('instance', p.name)]);
    return i.InstanceId;
  },
  async s3({ aws, p }) {
    if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(p.name || '')) throw new UserError('Bucket names use 3-63 lowercase letters, numbers, dots and dashes.');
    await aws(['s3api', 'create-bucket', '--bucket', p.name]);
    if (p.versioning) await aws(['s3api', 'put-bucket-versioning', '--bucket', p.name, '--versioning-configuration', 'Status=Enabled']);
    return 's3:' + p.name;
  },
  async lambda({ aws, p, t, dir }) {
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(p.name || '')) throw new UserError('Function names use letters, numbers, dashes and underscores.');
    const role = p.name + '-role'; let arn = t.roles.find((r) => r.name === role)?.arn;
    if (!arn) arn = (await aws(['iam', 'create-role', '--role-name', role, '--assume-role-policy-document', JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Principal: { Service: 'lambda.amazonaws.com' }, Action: 'sts:AssumeRole' }] })])).Role.Arn;
    await dir.zip('function.zip', 'index.py', `def handler(event, context):\n    print("event:", event)\n    return {"statusCode": 200, "body": "Hello from ${p.name}"}\n`);
    await aws(['lambda', 'create-function', '--function-name', p.name, '--runtime', 'python3.13', '--handler', 'index.handler', '--role', arn, '--zip-file', 'fileb://function.zip']);
    return 'lambda:' + p.name;
  },
  async upload({ aws, p, t, dir }) {
    const b = t.buckets.find((x) => x.id === need(p.bucket, 'a bucket')), file = String(p.file || '');
    dir.write(file, String(p.text ?? ''));
    await aws(['s3', 'cp', file, `s3://${b.name}/${file}`]);
    return b.id;
  },
  async tgw({ aws, p, t }) {
    nameOk(p.name); const vpcs = (p.vpcs || []).map((id) => t.vpcs.find((v) => v.id === id)).filter(Boolean);
    if (vpcs.length < 2) throw new UserError('Pick at least two VPCs to connect.');
    for (const a of vpcs) for (const b of vpcs) if (a.id < b.id && overlap(a.cidr, b.cidr)) throw new UserError(`${a.name || a.id} (${a.cidr}) and ${b.name || b.id} (${b.cidr}) overlap. A transit gateway cannot route between networks that use the same addresses. Rebuild one of them with a different range.`);
    const subs = vpcs.map((v) => t.subnets.filter((s) => s.vpc === v.id)); vpcs.forEach((v, i) => { if (!subs[i].length) throw new UserError(`${v.name || v.id} needs a subnet for the attachment.`); });
    const { TransitGateway: g } = await aws(['ec2', 'create-transit-gateway', '--description', p.name, ...tag('transit-gateway', p.name)]);
    for (const [i, v] of vpcs.entries()) await aws(['ec2', 'create-transit-gateway-vpc-attachment', '--transit-gateway-id', g.TransitGatewayId, '--vpc-id', v.id, '--subnet-ids', subs[i][0].id]);
    if (p.routes) for (const v of vpcs) for (const r of t.rts.filter((x) => x.vpc === v.id)) for (const o of vpcs) if (o.id !== v.id) await aws(['ec2', 'create-route', '--route-table-id', r.id, '--destination-cidr-block', o.cidr, '--transit-gateway-id', g.TransitGatewayId]);
    return g.TransitGatewayId;
  },
  async alb({ aws, p, t }) {
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,30}$/.test(p.name || '')) throw new UserError('Load balancer names use up to 31 letters, numbers and dashes.');
    const subs = (p.subnets || []).map((id) => t.subnets.find((s) => s.id === id)).filter(Boolean); need(p.sg, 'a security group');
    if (new Set(subs.map((s) => s.az)).size < 2) throw new UserError('An Application Load Balancer needs subnets in at least two Availability Zones.');
    const { LoadBalancers: [lb] } = await aws(['elbv2', 'create-load-balancer', '--name', p.name, '--subnets', ...subs.map((s) => s.id), '--security-groups', p.sg, '--scheme', p.internal ? 'internal' : 'internet-facing']);
    const { TargetGroups: [g] } = await aws(['elbv2', 'create-target-group', '--name', p.name + '-tg', '--protocol', 'HTTP', '--port', '80', '--vpc-id', subs[0].vpc, '--health-check-path', '/']);
    if (p.targets?.length) await aws(['elbv2', 'register-targets', '--target-group-arn', g.TargetGroupArn, '--targets', ...p.targets.map((i) => 'Id=' + i)]);
    await aws(['elbv2', 'create-listener', '--load-balancer-arn', lb.LoadBalancerArn, '--protocol', 'HTTP', '--port', '80', '--default-actions', 'Type=forward,TargetGroupArn=' + g.TargetGroupArn]);
    return 'alb:' + p.name;
  },
  async dns({ aws, p, t }) {
    const host = String(p.host || '').toLowerCase(); if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) throw new UserError('Enter a full name such as www.shop.example.');
    need(p.target, 'a target'); const domain = host.split('.').slice(-2).join('.');
    let z = t.zones.filter((x) => !x.private && (host === x.name || host.endsWith('.' + x.name))).sort((a, b) => b.name.length - a.name.length)[0]?.id.slice(5);
    z ||= (await aws(['route53', 'create-hosted-zone', '--name', domain, '--caller-reference', 'cpt-' + Date.now()])).HostedZone.Id.split('/').pop();
    const alb = t.albs.find((a) => a.id === p.target), i = t.instances.find((x) => x.id === p.target);
    if (!alb && !i?.publicIp) throw new UserError('That instance has no public IP to point at.');
    const rr = alb ? { AliasTarget: { HostedZoneId: 'Z35SXDOTRQ7X7K', DNSName: alb.dns, EvaluateTargetHealth: false } } : { TTL: 60, ResourceRecords: [{ Value: i.publicIp }] };
    await aws(['route53', 'change-resource-record-sets', '--hosted-zone-id', z, '--change-batch', JSON.stringify({ Changes: [{ Action: 'UPSERT', ResourceRecordSet: { Name: host, Type: 'A', ...rr } }] })]);
    return 'zone:' + z;
  },
  async endpoint({ aws, p, t }) {
    need(p.vpc, 'a VPC'); if (!['s3', 'dynamodb', 'sqs', 'sns', 'secretsmanager', 'kms', 'logs'].includes(p.svc)) throw new UserError('Pick a service.');
    const service = 'com.amazonaws.us-east-1.' + p.svc, name = tag('vpc-endpoint', p.svc + '-endpoint');
    if (['s3', 'dynamodb'].includes(p.svc)) {
      if (t.endpoints.some((e) => e.vpc === p.vpc && e.svc === p.svc && e.type === 'Gateway')) throw new UserError('This VPC already has a gateway endpoint for that service.');
      return (await aws(['ec2', 'create-vpc-endpoint', '--vpc-id', p.vpc, '--vpc-endpoint-type', 'Gateway', '--service-name', service, '--route-table-ids', ...t.rts.filter((r) => r.vpc === p.vpc).map((r) => r.id), ...name])).VpcEndpoint.VpcEndpointId;
    }
    const s = t.subnets.find((x) => x.id === need(p.subnet, 'a subnet')); if (s?.vpc !== p.vpc) throw new UserError('Pick a subnet in the same VPC.'); need(p.sg, 'a security group that allows port 443');
    return (await aws(['ec2', 'create-vpc-endpoint', '--vpc-id', p.vpc, '--vpc-endpoint-type', 'Interface', '--service-name', service, '--subnet-ids', s.id, '--security-group-ids', p.sg, '--private-dns-enabled', ...name])).VpcEndpoint.VpcEndpointId;
  },
  async peering({ aws, p, t }) {
    nameOk(p.name); const [a, b, more] = (p.vpcs || []).map((id) => t.vpcs.find((v) => v.id === id)).filter(Boolean); if (!a || !b || more) throw new UserError('Pick exactly two VPCs.');
    if (overlap(a.cidr, b.cidr)) throw new UserError(`${a.cidr} and ${b.cidr} overlap. AWS does not peer networks that share addresses.`);
    const id = (await aws(['ec2', 'create-vpc-peering-connection', '--vpc-id', a.id, '--peer-vpc-id', b.id, ...tag('vpc-peering-connection', p.name)])).VpcPeeringConnection.VpcPeeringConnectionId;
    await aws(['ec2', 'accept-vpc-peering-connection', '--vpc-peering-connection-id', id]);
    if (p.routes) for (const [v, o] of [[a, b], [b, a]]) for (const r of t.rts.filter((x) => x.vpc === v.id)) await aws(['ec2', 'create-route', '--route-table-id', r.id, '--destination-cidr-block', o.cidr, '--vpc-peering-connection-id', id]);
    return id;
  },
  async rds({ aws, p, t }) {
    if (!/^[a-z][a-z0-9-]{0,40}$/.test(p.name || '')) throw new UserError('Database names start with a letter, and use lowercase letters, numbers and dashes.');
    const subs = (p.subnets || []).map((id) => t.subnets.find((s) => s.id === id)).filter(Boolean); need(p.sg, 'a security group'); if (!['postgres', 'mysql'].includes(p.engine)) throw new UserError('Pick a database engine.');
    if (new Set(subs.map((s) => s.az)).size < 2) throw new UserError('RDS needs subnets in at least two Availability Zones, even for a single database.');
    await aws(['rds', 'create-db-subnet-group', '--db-subnet-group-name', p.name + '-subnets', '--db-subnet-group-description', p.name, '--subnet-ids', ...subs.map((s) => s.id)]);
    await aws(['rds', 'create-db-instance', '--db-instance-identifier', p.name, '--engine', p.engine, '--db-instance-class', 'db.t4g.micro', '--allocated-storage', '20', '--storage-encrypted', '--master-username', 'dbadmin', '--manage-master-user-password', '--db-subnet-group-name', p.name + '-subnets', '--vpc-security-group-ids', p.sg, p.multiAz ? '--multi-az' : '--no-multi-az', '--no-publicly-accessible']);
    return 'db:' + p.name;
  },
  async ddb({ aws, p }) {
    if (!/^[A-Za-z0-9_.-]{3,80}$/.test(p.name || '') || !/^[A-Za-z0-9_-]{1,40}$/.test(p.key || '')) throw new UserError('Table names use 3 or more letters, numbers, dots, dashes and underscores. The key uses letters, numbers, dashes and underscores.');
    await aws(['dynamodb', 'create-table', '--table-name', p.name, '--attribute-definitions', `AttributeName=${p.key},AttributeType=S`, '--key-schema', `AttributeName=${p.key},KeyType=HASH`, '--billing-mode', 'PAY_PER_REQUEST']); return 'ddb:' + p.name;
  },
  async sqs({ aws, p, t }) {
    if (!/^[A-Za-z0-9_-]{1,70}$/.test(p.name || '')) throw new UserError('Queue names use letters, numbers, dashes and underscores.');
    const arn = (n) => `arn:aws:sqs:us-east-1:${t.account}:${n}`, attrs = { VisibilityTimeout: '30' };
    if (p.dlq) { await aws(['sqs', 'create-queue', '--queue-name', p.name + '-dlq']); attrs.RedrivePolicy = JSON.stringify({ deadLetterTargetArn: arn(p.name + '-dlq'), maxReceiveCount: '3' }); }
    await aws(['sqs', 'create-queue', '--queue-name', p.name, '--attributes', JSON.stringify(attrs)]);
    const fn = t.lambdas.find((f) => f.id === p.fn);
    if (fn) {
      await aws(['iam', 'put-role-policy', '--role-name', fn.role.split('/').pop(), '--policy-name', 'read-' + p.name, '--policy-document', JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect: 'Allow', Action: ['sqs:ReceiveMessage', 'sqs:DeleteMessage', 'sqs:GetQueueAttributes'], Resource: arn(p.name) }] })]);
      await aws(['lambda', 'create-event-source-mapping', '--function-name', fn.name, '--event-source-arn', arn(p.name), '--batch-size', '10']);
    }
    return 'sqs:' + p.name;
  },
  async sns({ aws, p, t }) {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(p.name || '')) throw new UserError('Topic names use letters, numbers, dashes and underscores.');
    const { TopicArn } = await aws(['sns', 'create-topic', '--name', p.name]);
    for (const q of (p.queues || []).map((id) => t.queues.find((x) => x.id === id)).filter(Boolean)) {
      const add = { Sid: 'From-' + p.name, Effect: 'Allow', Principal: { Service: 'sns.amazonaws.com' }, Action: 'sqs:SendMessage', Resource: q.arn, Condition: { ArnEquals: { 'aws:SourceArn': TopicArn } } };
      await aws(['sqs', 'set-queue-attributes', '--queue-url', q.url, '--attributes', JSON.stringify({ Policy: JSON.stringify({ Version: '2012-10-17', Statement: [...(q.policy?.Statement || []), add] }) })]);
      await aws(['sns', 'subscribe', '--topic-arn', TopicArn, '--protocol', 'sqs', '--notification-endpoint', q.arn, '--attributes', 'RawMessageDelivery=true']);
    }
    return 'sns:' + p.name;
  },
  async https({ aws, p, t }) {
    const host = String(p.host || '').toLowerCase(), alb = t.albs.find((a) => a.id === need(p.alb, 'a load balancer')); if (!/^(\*\.)?([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) throw new UserError('Enter a full name such as www.shop.example.');
    if (alb.listeners.some((l) => l.port === 443)) throw new UserError('This load balancer already has a listener on port 443.');
    const tg = alb.listeners.flatMap((l) => l.actions).find((a) => a.type === 'forward')?.tg; if (!tg) throw new UserError('This load balancer has no target group to send visitors to.');
    const zone = t.zones.filter((z) => !z.private && (host.replace('*.', '') === z.name || host.endsWith('.' + z.name))).sort((a, b) => b.name.length - a.name.length)[0]; if (!zone) throw new UserError('ACM checks that you own the name through DNS. Add a DNS record for it first, so the hosted zone exists.');
    const { CertificateArn: arn } = await aws(['acm', 'request-certificate', '--domain-name', host, '--validation-method', 'DNS']);
    const o = (await aws(['acm', 'describe-certificate', '--certificate-arn', arn])).Certificate?.DomainValidationOptions?.[0]?.ResourceRecord;
    if (o) await aws(['route53', 'change-resource-record-sets', '--hosted-zone-id', zone.id.slice(5), '--change-batch', JSON.stringify({ Changes: [{ Action: 'UPSERT', ResourceRecordSet: { Name: o.Name, Type: o.Type, TTL: 60, ResourceRecords: [{ Value: o.Value }] } }] })]);
    await aws(['acm', 'wait', 'certificate-validated', '--certificate-arn', arn]);
    await aws(['elbv2', 'create-listener', '--load-balancer-arn', alb.arn, '--protocol', 'HTTPS', '--port', '443', '--certificates', 'CertificateArn=' + arn, '--ssl-policy', 'ELBSecurityPolicy-TLS13-1-2-2021-06', '--default-actions', 'Type=forward,TargetGroupArn=' + tg]);
    return alb.id;
  },
  async waf({ aws, p, t }) {
    if (!/^[A-Za-z0-9_-]{1,60}$/.test(p.name || '')) throw new UserError('Names use letters, numbers, dashes and underscores.');
    const alb = t.albs.find((a) => a.id === need(p.alb, 'a load balancer')), see = (n) => ({ SampledRequestsEnabled: true, CloudWatchMetricsEnabled: true, MetricName: n });
    const statement = p.rule === 'path' ? { ByteMatchStatement: { SearchString: Buffer.from('/admin').toString('base64'), FieldToMatch: { UriPath: {} }, TextTransformations: [{ Priority: 0, Type: 'LOWERCASE' }], PositionalConstraint: 'STARTS_WITH' } } : { SqliMatchStatement: { FieldToMatch: { QueryString: {} }, TextTransformations: [{ Priority: 0, Type: 'URL_DECODE' }] } }, rule = p.rule === 'path' ? 'block-admin' : 'block-sql-injection';
    const { Summary } = await aws(['wafv2', 'create-web-acl', '--name', p.name, '--scope', 'REGIONAL', '--default-action', 'Allow={}', '--visibility-config', JSON.stringify(see(p.name)), '--rules', JSON.stringify([{ Name: rule, Priority: 1, Statement: statement, Action: { Block: {} }, VisibilityConfig: see(rule) }])]);
    await aws(['wafv2', 'associate-web-acl', '--web-acl-arn', Summary.ARN, '--resource-arn', alb.arn]);
    return 'waf:' + p.name;
  },
};
const overlap = (a, b) => { const x = parseCidr(a), y = parseCidr(b); return x.base <= y.last && y.base <= x.last; };

/** Inspector buttons. Same rule: real CLI commands. */
export async function act({ aws, t }, { id, verb }) {
  const kind = id.includes(':') ? id.split(':')[0] : id.split('-')[0], name = id.slice(id.indexOf(':') + 1);
  if (kind === 'i') return aws(['ec2', { start: 'start-instances', stop: 'stop-instances', delete: 'terminate-instances' }[verb], '--instance-ids', id]);
  if (verb !== 'delete') throw new UserError('That action is not available.');
  const simple = { vpc: ['delete-vpc', '--vpc-id'], subnet: ['delete-subnet', '--subnet-id'], sg: ['delete-security-group', '--group-id'], nat: ['delete-nat-gateway', '--nat-gateway-id'], rtb: ['delete-route-table', '--route-table-id'], tgw: ['delete-transit-gateway', '--transit-gateway-id'], vpce: ['delete-vpc-endpoints', '--vpc-endpoint-ids'], pcx: ['delete-vpc-peering-connection', '--vpc-peering-connection-id'] };
  if (simple[kind]) return aws(['ec2', simple[kind][0], simple[kind][1], id]);
  if (kind === 'igw') {
    const g = t.igws.find((x) => x.id === id);
    if (g?.vpc) await aws(['ec2', 'detach-internet-gateway', '--internet-gateway-id', id, '--vpc-id', g.vpc]);
    return aws(['ec2', 'delete-internet-gateway', '--internet-gateway-id', id]);
  }
  if (kind === 's3') return aws(['s3api', 'delete-bucket', '--bucket', name]);
  if (kind === 'lambda') return aws(['lambda', 'delete-function', '--function-name', name]);
  if (kind === 'logs') return aws(['logs', 'delete-log-group', '--log-group-name', name]);
  if (kind === 'alb') return aws(['elbv2', 'delete-load-balancer', '--load-balancer-arn', t.albs.find((a) => a.id === id)?.arn || '']);
  if (kind === 'db') return aws(['rds', 'delete-db-instance', '--db-instance-identifier', name, '--skip-final-snapshot']);
  if (kind === 'ddb') return aws(['dynamodb', 'delete-table', '--table-name', name]);
  if (kind === 'sqs') return aws(['sqs', 'delete-queue', '--queue-url', t.queues.find((q) => q.id === id)?.url || '']);
  if (kind === 'sns') return aws(['sns', 'delete-topic', '--topic-arn', t.topics.find((q) => q.id === id)?.arn || '']);
  if (kind === 'acm') return aws(['acm', 'delete-certificate', '--certificate-arn', t.certs.find((q) => q.id === id)?.arn || '']);
  if (kind === 'waf') {
    const w = t.wafs.find((x) => x.id === id); if (!w) throw new UserError('That web ACL no longer exists.');
    for (const a of w.albs) await aws(['wafv2', 'disassociate-web-acl', '--resource-arn', t.albs.find((x) => x.id === a)?.arn || '']);
    const { LockToken } = await aws(['wafv2', 'get-web-acl', '--name', w.name, '--scope', 'REGIONAL', '--id', w.wid]);
    return aws(['wafv2', 'delete-web-acl', '--name', w.name, '--scope', 'REGIONAL', '--id', w.wid, '--lock-token', LockToken]);
  }
  throw new UserError('Delete this one from the console or with terraform destroy.');
}
