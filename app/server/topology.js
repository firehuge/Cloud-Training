import { ACMClient, ListCertificatesCommand, DescribeCertificateCommand, GetCertificateCommand } from '@aws-sdk/client-acm';
import { WAFV2Client, ListWebACLsCommand, GetWebACLCommand, GetWebACLForResourceCommand, ListIPSetsCommand, GetIPSetCommand } from '@aws-sdk/client-wafv2';
import { RDSClient, DescribeDBInstancesCommand } from '@aws-sdk/client-rds';
import { DynamoDBClient, ListTablesCommand, DescribeTableCommand } from '@aws-sdk/client-dynamodb';
import { SQSClient, ListQueuesCommand, GetQueueAttributesCommand } from '@aws-sdk/client-sqs';
import { SNSClient, ListTopicsCommand, GetTopicAttributesCommand, ListSubscriptionsCommand } from '@aws-sdk/client-sns';
import { X509Certificate, createHash } from 'node:crypto';
import { EC2Client, DescribeManagedPrefixListsCommand, DescribeNetworkInterfacesCommand, DescribeVpcsCommand, DescribeSubnetsCommand, DescribeInternetGatewaysCommand, DescribeNatGatewaysCommand, DescribeRouteTablesCommand, DescribeSecurityGroupsCommand, DescribeNetworkAclsCommand, DescribeInstancesCommand, DescribeInstanceAttributeCommand, DescribeVpcPeeringConnectionsCommand, DescribeTransitGatewaysCommand, DescribeTransitGatewayVpcAttachmentsCommand, DescribeVpcEndpointsCommand } from '@aws-sdk/client-ec2';
import { S3Client, ListBucketsCommand, ListObjectsV2Command, GetBucketVersioningCommand, GetBucketPolicyCommand, GetPublicAccessBlockCommand, GetBucketWebsiteCommand, GetBucketTaggingCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { IAMClient, GetAccountAuthorizationDetailsCommand, GetPolicyCommand, GetPolicyVersionCommand } from '@aws-sdk/client-iam';
import { LambdaClient, ListFunctionsCommand, ListEventSourceMappingsCommand } from '@aws-sdk/client-lambda';
import { CloudWatchLogsClient, DescribeLogGroupsCommand, FilterLogEventsCommand, CreateLogGroupCommand, CreateLogStreamCommand, PutLogEventsCommand } from '@aws-sdk/client-cloudwatch-logs';
import { ElasticLoadBalancingV2Client, DescribeLoadBalancersCommand, DescribeTargetGroupsCommand, DescribeListenersCommand, DescribeRulesCommand, DescribeTargetHealthCommand, DescribeListenerCertificatesCommand } from '@aws-sdk/client-elastic-load-balancing-v2';
import { Route53Client, ListHostedZonesCommand, ListResourceRecordSetsCommand, GetHostedZoneCommand } from '@aws-sdk/client-route-53';
import { ENGINES, REGION } from './config.js';
import { credentials, accountId } from './workspaces.js';
import { targetHealth, isPublicSubnet } from './trace.js';
import { parseCidr, overlaps, inCidr } from '../public/cidr.js';

export async function clients(ws) {
  const cfg = { endpoint: ENGINES[ws.engine].url, region: REGION, credentials: await credentials(ws), maxAttempts: 2 };
  return {
    ec2: new EC2Client(cfg), s3: new S3Client({ ...cfg, forcePathStyle: true }), iam: new IAMClient(cfg), lambda: new LambdaClient(cfg),
    logs: new CloudWatchLogsClient(cfg), elb: new ElasticLoadBalancingV2Client(cfg), r53: new Route53Client(cfg),
    acm: new ACMClient(cfg), waf: new WAFV2Client(cfg), rds: new RDSClient(cfg), ddb: new DynamoDBClient(cfg), sqs: new SQSClient(cfg), sns: new SNSClient(cfg),
  };
}
const nameOf = (x, fallback) => x.Tags?.find((t) => t.Key === 'Name')?.Value || fallback;
const tagsOf = (x) => Object.fromEntries((x.Tags || []).map((t) => [t.Key, t.Value]));
const perms = (list = []) => list.map((p) => ({
  proto: { 6: 'tcp', 17: 'udp', 1: 'icmp' }[p.IpProtocol] || p.IpProtocol, from: p.FromPort, to: p.ToPort,
  cidrs: (p.IpRanges || []).map((r) => r.CidrIp), sgs: (p.UserIdGroupPairs || []).map((g) => g.GroupId),
  prefixLists: (p.PrefixListIds || []).map((g) => g.PrefixListId),
}));
const userDataCache = new Map(), managedDocs = new Map();
const parseDoc = (s) => { if (!s) return null; if (typeof s === 'object') return s; for (const f of [(x) => x, decodeURIComponent]) { try { return JSON.parse(f(s)); } catch { /* try the next form */ } } return null; };

/** Users and roles with every policy that applies to them, ready for the IAM evaluator. */
async function readIam(c, account) {
  const all = { users: [], roles: [], groups: [], policies: [] }; let Marker;
  do {
    const r = await c.iam.send(new GetAccountAuthorizationDetailsCommand({ Marker, Filter: ['User', 'Role', 'Group', 'LocalManagedPolicy'] }));
    all.users.push(...(r.UserDetailList || [])); all.roles.push(...(r.RoleDetailList || [])); all.groups.push(...(r.GroupDetailList || [])); all.policies.push(...(r.Policies || [])); Marker = r.IsTruncated ? r.Marker : undefined;
  } while (Marker);
  const local = new Map(all.policies.filter((p) => !p.Arn.startsWith('arn:aws:iam::aws:')).map((p) => [p.Arn, p]));
  const docOf = async (arn) => {
    const mine = local.get(arn); if (mine) return parseDoc((mine.PolicyVersionList || []).find((v) => v.IsDefaultVersion)?.Document);
    if (!managedDocs.has(arn)) managedDocs.set(arn, (async () => { const { Policy: p } = await c.iam.send(new GetPolicyCommand({ PolicyArn: arn })); return parseDoc((await c.iam.send(new GetPolicyVersionCommand({ PolicyArn: arn, VersionId: p.DefaultVersionId }))).PolicyVersion.Document); })().catch(() => { managedDocs.delete(arn); return null; }));
    return managedDocs.get(arn);
  };
  const attached = (l = []) => Promise.all(l.map(async (p) => ({ name: p.PolicyName, arn: p.PolicyArn, type: p.PolicyArn.startsWith('arn:aws:iam::aws:') ? 'AWS managed policy' : 'Customer managed policy', doc: await docOf(p.PolicyArn) })));
  const inline = (l = []) => l.map((p) => ({ name: p.PolicyName, type: 'Inline policy', doc: parseDoc(p.PolicyDocument) }));
  const boundary = async (b) => (b?.PermissionsBoundaryArn ? { name: b.PermissionsBoundaryArn.split('/').pop(), doc: await docOf(b.PermissionsBoundaryArn) } : null);
  const groups = new Map(await Promise.all(all.groups.map(async (g) => [g.GroupName, [...inline(g.GroupPolicyList), ...(await attached(g.AttachedManagedPolicies))].map((p) => ({ ...p, type: `${p.type} from group ${g.GroupName}` }))])));
  const roles = await Promise.all(all.roles.map(async (r) => ({ id: 'role:' + r.RoleName, type: 'role', name: r.RoleName, arn: r.Arn, account, trust: parseDoc(r.AssumeRolePolicyDocument), profiles: (r.InstanceProfileList || []).map((p) => p.InstanceProfileName), boundary: await boundary(r.PermissionsBoundary), policies: [...inline(r.RolePolicyList), ...(await attached(r.AttachedManagedPolicies))] })));
  const users = await Promise.all(all.users.map(async (u) => ({ id: 'user:' + u.UserName, type: 'user', name: u.UserName, arn: u.Arn, account, groups: u.GroupList || [], boundary: await boundary(u.PermissionsBoundary), policies: [...inline(u.UserPolicyList), ...(await attached(u.AttachedManagedPolicies)), ...(u.GroupList || []).flatMap((g) => groups.get(g) || [])] })));
  return { principals: [...roles, ...users], policies: [...local.values()] };
}
/** A stable private address inside a subnet, for things the simulator does not give one. */
function addressIn(cidr, seed) { const n = parseCidr(cidr), h = createHash('sha256').update(seed).digest().readUInt32BE(0), v = n.base + 4 + (h % Math.max(1, n.size - 5)); return [24, 16, 8, 0].map((s) => Math.floor(v / 2 ** s) % 256).join('.'); }
/** WAF statements as plain JSON: search strings arrive as bytes. */
const plain = (x) => (x instanceof Uint8Array ? Buffer.from(x).toString('utf8') : Array.isArray(x) ? x.map(plain) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).filter(([, v]) => v !== undefined).map(([k, v]) => [k, plain(v)])) : x);

/** Reads the whole simulated account through the AWS SDK and reshapes it for the canvas and the trace engine. */
export async function readTopology(ws) {
  const c = await clients(ws), raw = {}, errors = [];
  const safe = async (label, fn, fallback = []) => { try { return await fn(); } catch (e) { errors.push(`${label}: ${e.name}`); return fallback; } };
  const quiet = (p) => p.catch(() => null);
  const keep = (id, v) => { raw[id] = v; return id; };
  const ec2 = (label, Cmd, field) => safe(label, async () => (await c.ec2.send(new Cmd({})))[field] || []);

  const [vpcs, subnets, igws, nats, rts, sgs, nacls, reservations, peerings, tgws, tgwAtt, endpoints, buckets, iam, lambdas, logGroups, zones, lbs, tgs, prefixLists, enis, mappings, tables, queueUrls, topics, subscriptions, dbs, certArns, acls, ipSets] = await Promise.all([
    ec2('VPCs', DescribeVpcsCommand, 'Vpcs'), ec2('Subnets', DescribeSubnetsCommand, 'Subnets'),
    ec2('Internet gateways', DescribeInternetGatewaysCommand, 'InternetGateways'), ec2('NAT gateways', DescribeNatGatewaysCommand, 'NatGateways'),
    ec2('Route tables', DescribeRouteTablesCommand, 'RouteTables'), ec2('Security groups', DescribeSecurityGroupsCommand, 'SecurityGroups'),
    ec2('Network ACLs', DescribeNetworkAclsCommand, 'NetworkAcls'), ec2('Instances', DescribeInstancesCommand, 'Reservations'),
    ec2('Peering', DescribeVpcPeeringConnectionsCommand, 'VpcPeeringConnections'), ec2('Transit gateways', DescribeTransitGatewaysCommand, 'TransitGateways'),
    ec2('Transit gateway attachments', DescribeTransitGatewayVpcAttachmentsCommand, 'TransitGatewayVpcAttachments'),
    ec2('VPC endpoints', DescribeVpcEndpointsCommand, 'VpcEndpoints'),
    safe('S3', async () => (await c.s3.send(new ListBucketsCommand({}))).Buckets || []),
    safe('IAM', () => readIam(c, accountId(ws)), { principals: [], policies: [] }),
    safe('Lambda', async () => (await c.lambda.send(new ListFunctionsCommand({}))).Functions || []),
    safe('CloudWatch Logs', async () => (await c.logs.send(new DescribeLogGroupsCommand({}))).logGroups || []),
    safe('Route 53', async () => (await c.r53.send(new ListHostedZonesCommand({}))).HostedZones || []),
    ENGINES[ws.engine].alb ? safe('Load balancers', async () => (await c.elb.send(new DescribeLoadBalancersCommand({}))).LoadBalancers || []) : [],
    ENGINES[ws.engine].alb ? safe('Target groups', async () => (await c.elb.send(new DescribeTargetGroupsCommand({}))).TargetGroups || []) : [],
    ec2('Prefix lists', DescribeManagedPrefixListsCommand, 'PrefixLists'), ec2('Network interfaces', DescribeNetworkInterfacesCommand, 'NetworkInterfaces'),
    safe('Event source mappings', async () => (await c.lambda.send(new ListEventSourceMappingsCommand({}))).EventSourceMappings || []),
    safe('DynamoDB', async () => (await c.ddb.send(new ListTablesCommand({}))).TableNames || []),
    safe('SQS', async () => (await c.sqs.send(new ListQueuesCommand({}))).QueueUrls || []),
    safe('SNS', async () => (await c.sns.send(new ListTopicsCommand({}))).Topics || []),
    safe('SNS subscriptions', async () => (await c.sns.send(new ListSubscriptionsCommand({}))).Subscriptions || []),
    ENGINES[ws.engine].rds ? safe('RDS', async () => (await c.rds.send(new DescribeDBInstancesCommand({}))).DBInstances || []) : [],
    safe('Certificates', async () => (await c.acm.send(new ListCertificatesCommand({}))).CertificateSummaryList || []),
    ENGINES[ws.engine].waf ? safe('WAF', async () => (await c.waf.send(new ListWebACLsCommand({ Scope: 'REGIONAL' }))).WebACLs || []) : [],
    ENGINES[ws.engine].waf ? safe('WAF IP sets', async () => (await c.waf.send(new ListIPSetsCommand({ Scope: 'REGIONAL' }))).IPSets || []) : [],
  ]);

  const t = { engine: ws.engine, account: accountId(ws), region: REGION, demo: false, errors };
  t.vpcs = vpcs.map((v) => ({ id: keep(v.VpcId, v), name: nameOf(v, v.IsDefault ? 'default' : ''), cidr: v.CidrBlock, isDefault: !!v.IsDefault }));
  t.igws = igws.map((g) => ({ id: keep(g.InternetGatewayId, g), name: nameOf(g, ''), vpc: g.Attachments?.[0]?.VpcId || null }));
  t.nats = nats.filter((n) => !['deleted', 'deleting', 'failed'].includes(n.State)).map((n) => ({ id: keep(n.NatGatewayId, n), name: nameOf(n, ''), vpc: n.VpcId, subnet: n.SubnetId, ip: n.NatGatewayAddresses?.[0]?.PublicIp, private: n.ConnectivityType === 'private' }));
  t.rts = rts.map((r) => ({
    id: keep(r.RouteTableId, r), name: nameOf(r, ''), vpc: r.VpcId, main: (r.Associations || []).some((a) => a.Main), subnets: (r.Associations || []).filter((a) => a.SubnetId).map((a) => a.SubnetId),
    routes: (r.Routes || []).map((x) => ({ dest: x.DestinationCidrBlock || x.DestinationPrefixListId || x.DestinationIpv6CidrBlock, target: x.GatewayId || x.NatGatewayId || x.TransitGatewayId || x.VpcPeeringConnectionId || x.NetworkInterfaceId || x.InstanceId || 'unknown', state: x.State || 'active' })),
  }));
  t.sgs = sgs.map((g) => ({ id: keep(g.GroupId, g), name: g.GroupName, vpc: g.VpcId, ingress: perms(g.IpPermissions), egress: perms(g.IpPermissionsEgress) }));
  t.nacls = nacls.map((n) => ({
    id: keep(n.NetworkAclId, n), name: nameOf(n, ''), vpc: n.VpcId, isDefault: !!n.IsDefault, subnets: (n.Associations || []).map((a) => a.SubnetId),
    entries: (n.Entries || []).filter((e) => e.CidrBlock).map((e) => ({ num: e.RuleNumber, egress: !!e.Egress, proto: String(e.Protocol), allow: String(e.RuleAction).toLowerCase() === 'allow', cidr: e.CidrBlock, from: e.PortRange?.From, to: e.PortRange?.To })),
  }));
  t.subnets = subnets.map((s) => ({ id: keep(s.SubnetId, s), name: nameOf(s, ''), vpc: s.VpcId, cidr: s.CidrBlock, az: s.AvailabilityZone, autoPublicIp: !!s.MapPublicIpOnLaunch }));
  for (const s of t.subnets) s.public = isPublicSubnet(t, s.id);
  t.peerings = peerings.filter((p) => p.Status?.Code !== 'deleted').map((p) => ({ id: keep(p.VpcPeeringConnectionId, p), state: p.Status?.Code, a: p.RequesterVpcInfo?.VpcId, b: p.AccepterVpcInfo?.VpcId }));
  // Real AWS refuses to peer overlapping ranges and leaves the connection in the state "failed". The engines accept it, so correct that here.
  for (const p of t.peerings) { const a = t.vpcs.find((v) => v.id === p.a), b = t.vpcs.find((v) => v.id === p.b); if (a && b && overlaps(a.cidr, b.cidr)) { p.state = 'failed'; p.overlap = `${a.cidr} and ${b.cidr}`; } }
  t.tgws = tgws.filter((g) => !/delet/.test(g.State)).map((g) => ({ id: keep(g.TransitGatewayId, g), name: nameOf(g, ''), attachments: tgwAtt.filter((a) => a.TransitGatewayId === g.TransitGatewayId && !/delet/.test(a.State)).map((a) => ({ id: keep(a.TransitGatewayAttachmentId, a), vpc: a.VpcId, subnets: a.SubnetIds || [] })) }));
  t.endpoints = endpoints.filter((e) => !/delet/i.test(e.State || '')).map((e) => ({ id: keep(e.VpcEndpointId, e), name: nameOf(e, ''), vpc: e.VpcId, service: e.ServiceName, svc: e.ServiceName.split('.').pop(), type: e.VpcEndpointType || 'Gateway', rts: e.RouteTableIds || [], subnets: e.SubnetIds || [], sgs: (e.Groups || []).map((g) => g.GroupId), privateDns: !!e.PrivateDnsEnabled, policy: parseDoc(e.PolicyDocument), ips: (e.NetworkInterfaceIds || []).map((i) => enis.find((n) => n.NetworkInterfaceId === i)).filter(Boolean).map((n) => ({ subnet: n.SubnetId, eni: n.NetworkInterfaceId, ip: n.PrivateIpAddress })) }));
  // The engines give endpoint interfaces an address outside their subnet. Real AWS picks one inside it.
  for (const e of t.endpoints) for (const i of e.ips) { const s = t.subnets.find((x) => x.id === i.subnet); if (s && !inCidr(i.ip, s.cidr)) i.ip = addressIn(s.cidr, i.eni); }
  t.prefixLists = prefixLists.map((p) => ({ id: p.PrefixListId, name: p.PrefixListName }));

  const inst = reservations.flatMap((r) => r.Instances || []).filter((i) => !['terminated', 'shutting-down'].includes(i.State?.Name));
  t.instances = await Promise.all(inst.map(async (i) => {
    const key = `${t.engine}:${t.account}:${i.InstanceId}:${i.State?.Name}`;
    if (!userDataCache.has(key)) {
      const r = await quiet(c.ec2.send(new DescribeInstanceAttributeCommand({ InstanceId: i.InstanceId, Attribute: 'userData' })));
      userDataCache.set(key, r?.UserData?.Value ? Buffer.from(r.UserData.Value, 'base64').toString('utf8') : '');
    }
    const eni = i.NetworkInterfaces?.[0];
    return {
      id: keep(i.InstanceId, i), name: nameOf(i, i.InstanceId), type: i.InstanceType, state: i.State?.Name, vpc: i.VpcId, subnet: i.SubnetId, privateIp: i.PrivateIpAddress, publicIp: i.PublicIpAddress || eni?.Association?.PublicIp || null,
      sgs: [...new Set([...(i.SecurityGroups || []), ...(i.NetworkInterfaces || []).flatMap((n) => n.Groups || [])].map((g) => g.GroupId))], eni: eni?.NetworkInterfaceId || `eni-${i.InstanceId.slice(2)}`, userData: userDataCache.get(key), tags: tagsOf(i), profile: i.IamInstanceProfile?.Arn?.split('/').pop() || null,
    };
  }));

  t.buckets = await Promise.all(buckets.map(async (b) => {
    const Bucket = b.Name;
    const [objs, ver, pol, pab, web, tag] = await Promise.all([
      quiet(c.s3.send(new ListObjectsV2Command({ Bucket, MaxKeys: 100 }))), quiet(c.s3.send(new GetBucketVersioningCommand({ Bucket }))), quiet(c.s3.send(new GetBucketPolicyCommand({ Bucket }))),
      quiet(c.s3.send(new GetPublicAccessBlockCommand({ Bucket }))), quiet(c.s3.send(new GetBucketWebsiteCommand({ Bucket }))), quiet(c.s3.send(new GetBucketTaggingCommand({ Bucket }))),
    ]);
    let policy = null; try { policy = JSON.parse(pol?.Policy); } catch { /* none */ }
    const out = { id: 's3:' + Bucket, name: Bucket, versioning: ver?.Status || 'Off', objects: (objs?.Contents || []).map((o) => ({ key: o.Key, size: o.Size })), policy, blockPublic: pab?.PublicAccessBlockConfiguration || null, website: web?.IndexDocument?.Suffix || null, tags: tagsOf({ Tags: tag?.TagSet }) };
    keep(out.id, { ...b, Versioning: out.versioning, Objects: out.objects, Policy: policy, PublicAccessBlock: out.blockPublic, Website: web ? { IndexDocument: web.IndexDocument } : null, Tags: out.tags });
    return out;
  }));
  t.principals = iam.principals;
  for (const i of t.instances) i.role = i.profile ? t.principals.find((p) => p.type === 'role' && p.profiles.includes(i.profile))?.id || null : null;
  t.roles = t.principals.filter((p) => p.type === 'role').map((r) => { keep(r.id, { RoleName: r.name, Arn: r.arn, AssumeRolePolicyDocument: r.trust, PermissionsBoundary: r.boundary?.name, Policies: r.policies.map((p) => ({ Name: p.name, Type: p.type, Document: p.doc })) }); return { id: r.id, name: r.name, arn: r.arn, attached: r.policies.filter((p) => p.arn).map((p) => p.name), inline: r.policies.filter((p) => !p.arn).map((p) => p.name) }; });
  t.users = t.principals.filter((p) => p.type === 'user').map((u) => { keep(u.id, { UserName: u.name, Arn: u.arn, Groups: u.groups, Policies: u.policies.map((p) => ({ Name: p.name, Type: p.type, Document: p.doc })) }); return { id: u.id, name: u.name, arn: u.arn }; });
  t.policies = iam.policies.map((p) => ({ id: keep('policy:' + p.PolicyName, p), name: p.PolicyName, arn: p.Arn }));
  t.lambdas = lambdas.map((f) => ({ id: keep('lambda:' + f.FunctionName, f), name: f.FunctionName, runtime: f.Runtime, arn: f.FunctionArn, role: f.Role, vpc: f.VpcConfig?.VpcId || null }));
  t.logGroups = logGroups.map((g) => ({ id: keep('logs:' + g.logGroupName, g), name: g.logGroupName, retention: g.retentionInDays || null, bytes: g.storedBytes || 0 }));
  t.tables = (await Promise.all(tables.map((n) => quiet(c.ddb.send(new DescribeTableCommand({ TableName: n })))))).filter((r) => r?.Table).map(({ Table: x }) => ({ id: keep('ddb:' + x.TableName, x), name: x.TableName, arn: x.TableArn, status: x.TableStatus, items: x.ItemCount || 0, billing: x.BillingModeSummary?.BillingMode || 'PROVISIONED', keys: (x.KeySchema || []).map((k) => `${k.AttributeName} (${k.KeyType === 'HASH' ? 'partition key' : 'sort key'})`) }));
  t.queues = (await Promise.all(queueUrls.map(async (url) => {
    const a = (await quiet(c.sqs.send(new GetQueueAttributesCommand({ QueueUrl: url, AttributeNames: ['All'] }))))?.Attributes; if (!a) return null; const name = url.split('/').pop();
    return { id: keep('sqs:' + name, { QueueUrl: url, ...a }), name, url, arn: a.QueueArn, waiting: Number(a.ApproximateNumberOfMessages || 0), inFlight: Number(a.ApproximateNumberOfMessagesNotVisible || 0), visibility: Number(a.VisibilityTimeout || 30), fifo: name.endsWith('.fifo'), policy: parseDoc(a.Policy), dlq: parseDoc(a.RedrivePolicy)?.deadLetterTargetArn || null, maxReceive: Number(parseDoc(a.RedrivePolicy)?.maxReceiveCount) || null };
  }))).filter(Boolean);
  t.topics = await Promise.all(topics.map(async ({ TopicArn: arn }) => { const a = (await quiet(c.sns.send(new GetTopicAttributesCommand({ TopicArn: arn }))))?.Attributes || {}, name = arn.split(':').pop(); const subs = subscriptions.filter((s) => s.TopicArn === arn).map((s) => ({ protocol: s.Protocol, endpoint: s.Endpoint, pending: !/^arn:/.test(s.SubscriptionArn || '') })); return { id: keep('sns:' + name, { TopicArn: arn, ...a, Subscriptions: subs }), name, arn, policy: parseDoc(a.Policy), subs }; }));
  t.mappings = mappings.map((m) => ({ id: m.UUID, source: m.EventSourceArn, fn: m.FunctionArn, batch: m.BatchSize, on: !/Disabl/i.test(m.State || 'Enabled') }));
  t.dbs = dbs.filter((d) => d.DBInstanceStatus !== 'deleting').map((d) => {
    const subnets = (d.DBSubnetGroup?.Subnets || []).map((s) => s.SubnetIdentifier).filter((s) => t.subnets.some((x) => x.id === s)), first = t.subnets.filter((s) => subnets.includes(s.id)).sort((a, b) => (b.az === d.AvailabilityZone) - (a.az === d.AvailabilityZone) || a.az.localeCompare(b.az))[0], id = 'db:' + d.DBInstanceIdentifier, open = !!d.PubliclyAccessible;
    keep(id, { ...d, MasterUserPassword: undefined });
    return { id, name: d.DBInstanceIdentifier, engine: d.Engine, version: d.EngineVersion, cls: d.DBInstanceClass, status: d.DBInstanceStatus, host: d.Endpoint?.Address?.toLowerCase() || '', port: d.Endpoint?.Port, multiAz: !!d.MultiAZ, encrypted: !!d.StorageEncrypted, publicAccess: open, replicaOf: d.ReadReplicaSourceDBInstanceIdentifier?.split(':').pop() || null, vpc: first?.vpc || d.DBSubnetGroup?.VpcId || null, subnets, subnet: first?.id || null, privateIp: first ? addressIn(first.cidr, id) : null, publicIp: open && first ? addressIn('3.208.0.0/16', id + t.account) : null, sgs: (d.VpcSecurityGroups || []).map((g) => g.VpcSecurityGroupId), eni: 'eni-' + createHash('sha256').update(id + t.account).digest('hex').slice(0, 17), state: 'running', listen: [d.Endpoint?.Port] };
  });
  t.zones = await Promise.all(zones.map(async (z) => {
    const [rec, det] = await Promise.all([quiet(c.r53.send(new ListResourceRecordSetsCommand({ HostedZoneId: z.Id }))), z.Config?.PrivateZone ? quiet(c.r53.send(new GetHostedZoneCommand({ Id: z.Id }))) : null]);
    const records = (rec?.ResourceRecordSets || []).map((r) => ({ name: r.Name.replace(/\.$/, '').replace('\\052', '*'), type: r.Type, alias: r.AliasTarget?.DNSName?.replace(/\.$/, '') || null, values: (r.ResourceRecords || []).map((x) => x.Value) }));
    const out = { id: 'zone:' + z.Id.split('/').pop(), name: z.Name.replace(/\.$/, ''), private: !!z.Config?.PrivateZone, vpcs: (det?.VPCs || []).map((v) => v.VPCId), records };
    keep(out.id, { ...z, ResourceRecordSets: rec?.ResourceRecordSets, VPCs: det?.VPCs });
    return out;
  }));

  t.tgs = await Promise.all(tgs.map(async (g) => {
    const h = await quiet(c.elb.send(new DescribeTargetHealthCommand({ TargetGroupArn: g.TargetGroupArn })));
    return { id: keep('tg:' + g.TargetGroupName, g), arn: g.TargetGroupArn, name: g.TargetGroupName, vpc: g.VpcId, port: g.Port, protocol: g.Protocol, type: g.TargetType || 'instance', lbs: g.LoadBalancerArns || [], hc: { path: g.HealthCheckPath || '/', port: g.HealthCheckPort || 'traffic-port', protocol: g.HealthCheckProtocol || g.Protocol, matcher: g.Matcher?.HttpCode || '200' }, targets: (h?.TargetHealthDescriptions || []).map((d) => ({ id: d.Target.Id, port: d.Target.Port || g.Port })) };
  }));
  t.albs = await Promise.all(lbs.filter((l) => l.Type !== 'gateway').map(async (l) => {
    const ls = (await quiet(c.elb.send(new DescribeListenersCommand({ LoadBalancerArn: l.LoadBalancerArn }))))?.Listeners || [];
    const listeners = await Promise.all(ls.map(async (x) => ({
      arn: x.ListenerArn, port: x.Port, protocol: x.Protocol, certs: [...new Set([...(x.Certificates || []), ...(x.Protocol === 'HTTPS' ? (await quiet(c.elb.send(new DescribeListenerCertificatesCommand({ ListenerArn: x.ListenerArn }))))?.Certificates || [] : [])].map((k) => k.CertificateArn))], actions: (x.DefaultActions || []).map(action),
      rules: ((await quiet(c.elb.send(new DescribeRulesCommand({ ListenerArn: x.ListenerArn }))))?.Rules || []).filter((r) => !r.IsDefault)
        .map((r) => ({ priority: Number(r.Priority), conditions: (r.Conditions || []).map((k) => ({ field: k.Field, values: k.Values?.length ? k.Values : k.PathPatternConfig?.Values || k.HostHeaderConfig?.Values || [] })), actions: (r.Actions || []).map(action) })).sort((a, b) => a.priority - b.priority),
    })));
    return { id: keep('alb:' + l.LoadBalancerName, { ...l, Listeners: ls }), arn: l.LoadBalancerArn, name: l.LoadBalancerName, dns: l.DNSName, scheme: l.Scheme, vpc: l.VpcId, sgs: l.SecurityGroups || [], subnets: (l.AvailabilityZones || []).map((a) => a.SubnetId), listeners, type: l.Type || 'application' };
  }));
  const inUse = [...certArns.map((x) => x.CertificateArn), ...t.albs.flatMap((a) => a.listeners.flatMap((l) => l.certs))];
  t.certs = (await Promise.all([...new Set(inUse)].map(async (arn) => {
    const d = (await quiet(c.acm.send(new DescribeCertificateCommand({ CertificateArn: arn }))))?.Certificate; if (!d) return null;
    const out = { id: 'acm:' + arn.split('/').pop(), name: d.DomainName, arn, names: [...new Set([d.DomainName, ...(d.SubjectAlternativeNames || [])].filter(Boolean))], status: d.Status, type: d.Type, issuer: d.Type === 'IMPORTED' ? d.Issuer : 'Amazon', from: d.NotBefore?.getTime() || null, to: d.NotAfter?.getTime() || null, selfSigned: false, validation: d.DomainValidationOptions?.[0]?.ResourceRecord || null };
    if (d.Type === 'IMPORTED') {
      const pem = (await quiet(c.acm.send(new GetCertificateCommand({ CertificateArn: arn }))))?.Certificate;
      try { const x = new X509Certificate(pem); out.names = (x.subjectAltName || '').split(', ').filter((n) => n.startsWith('DNS:')).map((n) => n.slice(4)); out.from = Date.parse(x.validFrom); out.to = Date.parse(x.validTo); out.issuer = /CN=(.*)/.exec(x.issuer)?.[1] || x.issuer; out.selfSigned = x.issuer === x.subject; } catch { /* keep what ACM said */ }
    }
    keep(out.id, d); return out;
  }))).filter(Boolean);
  const sets = Object.fromEntries((await Promise.all(ipSets.map((s) => quiet(c.waf.send(new GetIPSetCommand({ Name: s.Name, Id: s.Id, Scope: 'REGIONAL' })))))).filter((r) => r?.IPSet).map((r) => [r.IPSet.ARN, r.IPSet.Addresses || []]));
  const guarded = ENGINES[ws.engine].waf ? await Promise.all(t.albs.map(async (a) => [a.id, (await quiet(c.waf.send(new GetWebACLForResourceCommand({ ResourceArn: a.arn }))))?.WebACL?.ARN])) : [];
  t.wafs = (await Promise.all(acls.map(async (w) => {
    const d = plain((await quiet(c.waf.send(new GetWebACLCommand({ Name: w.Name, Id: w.Id, Scope: 'REGIONAL' }))))?.WebACL); if (!d) return null;
    return { id: keep('waf:' + w.Name, d), name: w.Name, arn: d.ARN, wid: w.Id, defaultAction: d.DefaultAction?.Block ? 'block' : 'allow', rules: (d.Rules || []).map((r) => ({ name: r.Name, priority: r.Priority, action: Object.keys(r.Action || r.OverrideAction || { None: 1 })[0].toLowerCase(), statement: r.Statement })).sort((a, b) => a.priority - b.priority), ipSets: sets, albs: guarded.filter(([, arn]) => arn === d.ARN).map(([id]) => id) };
  }))).filter(Boolean);
  for (const g of t.tgs) {
    const alb = t.albs.find((a) => g.lbs.includes(a.arn) || a.listeners.some((l) => [...l.actions, ...l.rules.flatMap((r) => r.actions)].some((x) => x.tg === g.arn)));
    for (const x of g.targets) Object.assign(x, targetHealth(t, alb, g, x));
    g.alb = alb?.id || null;
    raw[g.id] = { ...g, note: undefined, Targets: g.targets, ...raw[g.id] };
  }
  t.raw = raw;
  return t;
}
function action(a) {
  return { type: a.Type, tg: a.TargetGroupArn || a.ForwardConfig?.TargetGroups?.[0]?.TargetGroupArn || null, redirect: a.RedirectConfig || null, fixed: a.FixedResponseConfig || null };
}

export async function getObjectText(ws, bucket, key) {
  const c = await clients(ws);
  const r = await c.s3.send(new GetObjectCommand({ Bucket: bucket, Key: key, Range: 'bytes=0-65535' }));
  return { text: await r.Body.transformToString(), type: r.ContentType || '' };
}

export async function filterLogs(ws, { group, pattern, start, limit = 500 }) {
  const c = await clients(ws);
  const r = await c.logs.send(new FilterLogEventsCommand({ logGroupName: group, ...(pattern ? { filterPattern: pattern } : {}), ...(start ? { startTime: start } : {}), limit }));
  return (r.events || []).map((e) => ({ at: e.timestamp, stream: e.logStreamName, message: e.message }));
}

export const FLOW_GROUP = '/packet-tracer/vpc-flow-logs';
/** Writes trace results in the real VPC Flow Logs version 2 format, so learners can filter them like the real thing. */
export async function writeFlowLogs(ws, account, flows) {
  if (!flows.length) return;
  const c = await clients(ws), now = Date.now(), sec = Math.floor(now / 1000);
  await c.logs.send(new CreateLogGroupCommand({ logGroupName: FLOW_GROUP })).catch(() => {});
  const byEni = Map.groupBy(flows, (f) => f.eni);
  for (const [eni, list] of byEni) {
    const logStreamName = `${eni}-all`;
    await c.logs.send(new CreateLogStreamCommand({ logGroupName: FLOW_GROUP, logStreamName })).catch(() => {});
    await c.logs.send(new PutLogEventsCommand({
      logGroupName: FLOW_GROUP, logStreamName,
      logEvents: list.map((f) => ({ timestamp: now, message: `2 ${account} ${eni} ${f.src} ${f.dst} ${f.sport} ${f.dport} ${{ tcp: 6, udp: 17, icmp: 1 }[f.proto]} ${f.action === 'ACCEPT' ? 8 : 1} ${f.action === 'ACCEPT' ? 4720 : 60} ${sec} ${sec + 30} ${f.action} OK` })),
    }));
  }
}
