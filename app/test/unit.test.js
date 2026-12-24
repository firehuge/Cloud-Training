import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCidr, overlaps, splitCidr, nextFree, awsReserved, inCidr } from '../public/cidr.js';
import { compilePattern } from '../server/logpattern.js';
import { tokenize, checkAws, checkTf, checkFile, shellQuote } from '../server/runner.js';
import { trace, targetHealth, listeningPorts, pageOf } from '../server/trace.js';
import { demoTopology } from '../server/demo.js';

test('CIDR maths', () => {
  assert.equal(parseCidr('10.0.0.5/24').cidr, '10.0.0.0/24');
  assert.equal(parseCidr('10.0.0.5/24').aligned, false);
  for (const bad of ['10.0.0/24', '10.0.0.256/24', '10.0.0.0/33', 'x', '10.0.0.0']) assert.equal(parseCidr(bad), null, bad);
  assert.equal(inCidr('192.168.255.255', '192.168.0.0/16'), true);
  assert.equal(overlaps('10.0.0.0/16', '10.0.255.0/24'), true);
  assert.equal(overlaps('10.0.0.0/16', '10.1.0.0/16'), false);
  assert.deepEqual(splitCidr('10.0.0.0/22', 24), ['10.0.0.0/24', '10.0.1.0/24', '10.0.2.0/24', '10.0.3.0/24']);
  assert.equal(nextFree('10.0.0.0/16', ['10.0.0.0/24', '10.0.1.0/25'], 24), '10.0.2.0/24');
  assert.deepEqual(awsReserved('10.0.1.0/24').map((r) => r.ip), ['10.0.1.0', '10.0.1.1', '10.0.1.2', '10.0.1.3', '10.0.1.255']);
});

test('CloudWatch filter patterns', () => {
  const m = (p, s) => compilePattern(p)(s);
  assert.ok(m('ERROR', 'an ERROR here')); assert.ok(!m('ERROR', 'an error here'));
  assert.ok(m('ERROR timeout', 'timeout ERROR')); assert.ok(!m('ERROR timeout', 'ERROR'));
  assert.ok(m('?ERROR ?WARN', 'WARN x')); assert.ok(!m('?ERROR ?WARN', 'INFO x'));
  assert.ok(!m('ERROR -timeout', 'ERROR timeout')); assert.ok(m('"db timeout"', 'a db timeout'));
  assert.ok(m('%status=5\\d\\d%', 'status=502')); assert.throws(() => compilePattern('%(a+)+%'));
  assert.throws(() => compilePattern('status=500'), /quotes/);
  const j = JSON.stringify({ level: 'ERROR', status: 502, u: { ip: '10.0.0.1' }, ok: false });
  assert.ok(m('{ $.status >= 500 }', j)); assert.ok(!m('{ $.status > 502 }', j)); assert.ok(m('{ $.u.ip = "10.*" }', j));
  assert.ok(m('{ $.level = "WARN" || ($.level = "ERROR" && $.status = 502) }', j)); assert.ok(m('{ $.nope NOT EXISTS }', j)); assert.ok(m('{ $.ok IS FALSE }', j));
  assert.ok(!m('{ $.status >= 500 }', 'plain text'));
  const line = '127.0.0.1 - frank [10/Oct/2026:13:25:15 -0700] "GET /index.html HTTP/1.0" 404 1534';
  assert.ok(m('[ip, id, user, time, request, status=4*, bytes > 1000]', line)); assert.ok(!m('[ip, id, user, time, request, status=5*, bytes]', line)); assert.ok(m('[..., status=404, bytes]', line)); assert.ok(!m('[a, b]', line));
});

test('the console parses commands without a shell', () => {
  assert.deepEqual(tokenize(`aws s3 cp "my file.txt" s3://b/ | grep -i 'up load'`), [['aws', 's3', 'cp', 'my file.txt', 's3://b/'], ['grep', '-i', 'up load']]);
  assert.deepEqual(tokenize('aws ec2 \\\n describe-vpcs'), [['aws', 'ec2', 'describe-vpcs']]);
  for (const bad of ['aws s3 ls; id', 'aws s3 ls && id', 'aws s3 ls > x', 'aws $(id)', 'aws `id`', 'aws "x', '']) assert.throws(() => tokenize(bad), undefined, bad);
  assert.equal(shellQuote("it's"), "'it'\\''s'");
  assert.deepEqual(tokenize('aws ' + shellQuote('{"a":"it\'s"}'))[0][1], '{"a":"it\'s"}');
});

test('the console cannot leave the simulator', () => {
  const ok = (l) => checkAws(tokenize(l)[0].slice(1)), no = (l) => assert.throws(() => ok(l), undefined, l);
  ok('aws logs filter-log-events --log-group-name /etc/app --end-time 5'); ok('aws s3 cp hello.txt s3://b/etc/x'); ok('aws lambda create-function --zip-file fileb://function.zip');
  no('aws s3 ls --endpoint-url https://s3.amazonaws.com'); no('aws s3 ls --endpoint https://x'); no('aws s3 ls --end=https://x'); no('aws --profile x s3 ls'); no('aws configure');
  no('aws s3 cp /etc/passwd s3://b/'); no('aws s3 cp ../../x s3://b/'); no('aws iam create-role --assume-role-policy-document file:///etc/passwd'); no('aws s3api put-object --body /etc/passwd'); no('aws s3api put-object --body=/etc/passwd');
  checkTf(['apply', '-auto-approve', '-var=a=b']); checkTf(['state', 'show', 'aws_vpc.main']);
  for (const bad of [['console'], ['-chdir=/', 'init'], ['init', '-plugin-dir=x'], ['plan', '-state=/x'], ['apply', '../x'], ['login']]) assert.throws(() => checkTf(bad), undefined, bad.join(' '));
});

test('learner files', () => {
  checkFile('main.tf', '# provisioner "local-exec"\nresource "aws_vpc" "a" {}'); checkFile('hello.txt', 'x');
  for (const n of ['../a.tf', '.terraformrc', 'terraform.tfstate.json', 'a.sh', 'x.tf.json', 'simulator_override.tf', 'a/b.tf']) assert.throws(() => checkFile(n, ''), undefined, n);
  assert.throws(() => checkFile('a.tf', 'resource "aws_vpc" "a" {\n  provisioner "local-exec" {}\n}'));
  assert.throws(() => checkFile('a.tf', 'terraform {\n backend "http" {}\n}')); assert.throws(() => checkFile('a.tf', 'module "x" { source = "git::https://x" }'));
});

const shop = 'http://www.shop.example/';
const fresh = (edit) => { const t = demoTopology('moto'); edit?.(t); for (const g of t.tgs) for (const x of g.targets) Object.assign(x, targetHealth(t, t.albs[0], g, x)); return t; };
const run = (edit, req = { to: shop }) => trace(fresh(edit), req);
const last = (r) => r.hops.at(-1);
const cert = (o = {}) => ({ id: 'acm:c', arn: 'arn:c', names: ['www.shop.example'], status: 'ISSUED', type: 'AMAZON_ISSUED', issuer: 'Amazon', from: Date.UTC(2026, 0, 1), to: Date.UTC(2099, 0, 1), selfSigned: false, validation: [], ...o });

test('DNS to load balancer to server', () => {
  const r = run(); assert.equal(r.code, '200 OK'); assert.match(r.page.html, /Hello from web-/); assert.equal(r.flows[0].action, 'ACCEPT');
  const t = fresh(), names = new Set([1, 2, 3, 4].map(() => trace(t, { to: shop }).page.servedBy)); assert.equal(names.size, 2);
});
test('each broken piece gives the error a real browser shows', () => {
  assert.equal(run((t) => { t.zones = []; }).code, 'ERR_NAME_NOT_RESOLVED');
  assert.equal(run((t) => { t.zones[0].private = true; }).code, 'ERR_NAME_NOT_RESOLVED');
  let r = run((t) => { t.sgs[0].ingress = []; }); assert.equal(r.code, 'ERR_CONNECTION_TIMED_OUT'); assert.match(last(r).title, /Load balancer security group/);
  r = run((t) => { t.igws = []; }); assert.equal(r.code, 'ERR_CONNECTION_TIMED_OUT'); assert.match(last(r).title, /Internet gateway/);
  r = run((t) => { t.rts[0].routes.pop(); }); assert.match(last(r).title, /Route table/);
  r = run((t) => { t.sgs[1].ingress = []; }); assert.equal(r.status, 504); assert.equal(r.flows[0].action, 'REJECT');
  r = run((t) => { for (const i of t.instances) i.userData = ''; }); assert.equal(r.status, 502);
  assert.equal(run((t) => { t.tgs[0].targets = []; }).status, 503);
  assert.equal(run((t) => { for (const i of t.instances) i.state = 'stopped'; }).status, 503);
  r = run((t) => { t.instances[0].state = 'stopped'; }); assert.equal(r.page.servedBy, 'web-2');
  assert.equal(run(null, { to: 'https://www.shop.example/' }).code, 'ERR_CONNECTION_TIMED_OUT');
  assert.equal(run((t) => { t.sgs[0].egress = []; }).status, 504);
  assert.equal(run((t) => { t.albs[0].scheme = 'internal'; }).code, 'ERR_CONNECTION_TIMED_OUT');
});
test('health checks report the reason AWS would', () => {
  assert.equal(fresh((t) => { t.tgs[0].hc.path = '/healthz'; }).tgs[0].targets[0].reason, 'Health checks failed with these codes: [404]');
  assert.equal(fresh((t) => { t.sgs[1].ingress = []; }).tgs[0].targets[0].reason, 'Request timed out');
});
test('HTTP to HTTPS redirect is followed', () => {
  const r = run((t) => { const l = t.albs[0].listeners[0]; t.albs[0].listeners = [{ ...l, actions: [{ type: 'redirect', redirect: { Protocol: 'HTTPS', Port: '443' } }] }, { ...l, port: 443, protocol: 'HTTPS', certs: ['arn:c'] }]; t.certs = [cert()]; t.sgs[0].ingress.push({ ...t.sgs[0].ingress[0], from: 443, to: 443 }); });
  assert.equal(r.code, '200 OK'); assert.equal(r.target.https, true);
});
test('network ACLs are stateless', () => {
  const acl = (out) => (t) => { t.nacls = [{ id: 'acl-1', subnets: ['subnet-democ', 'subnet-demod'], entries: [{ num: 100, egress: false, proto: '-1', allow: true, cidr: '0.0.0.0/0' }, ...out] }]; };
  const r = run(acl([])); assert.equal(r.status, 504); assert.match(last(r).title, /reply/);
  assert.equal(run(acl([{ num: 100, egress: true, proto: '6', allow: true, cidr: '0.0.0.0/0', from: 1024, to: 65535 }])).status, 200);
  assert.equal(run(acl([{ num: 90, egress: true, proto: '-1', allow: false, cidr: '10.0.0.0/8' }, { num: 100, egress: true, proto: '-1', allow: true, cidr: '0.0.0.0/0' }])).status, 504);
});
test('private servers reach the internet only through NAT', () => {
  const req = { from: 'i-demo1', to: 'https://example.com/' };
  let r = run(null, req); assert.match(last(r).detail, /no route/);
  const nat = (subnet) => (t) => { t.nats = [{ id: 'nat-1', subnet, vpc: 'vpc-demo', ip: '203.0.113.9' }]; t.rts[1].routes.push({ dest: '0.0.0.0/0', target: 'nat-1', state: 'active' }); };
  assert.equal(run(nat('subnet-demoa'), req).status, 200);
  assert.match(last(run(nat('subnet-demod'), req)).detail, /public subnet/);
});
const twoVpcs = (cidr, routes) => (t) => {
  t.vpcs.push({ id: 'vpc-b', name: 'b', cidr }); t.subnets.push({ id: 'subnet-b', vpc: 'vpc-b', cidr, az: 'us-east-1a' }); t.sgs.push({ id: 'sg-b', name: 'b', vpc: 'vpc-b', ingress: [{ proto: 'icmp', from: -1, to: -1, cidrs: ['10.0.0.0/8'], sgs: [] }], egress: [] });
  t.instances.push({ ...t.instances[0], id: 'i-b', name: 'b', vpc: 'vpc-b', subnet: 'subnet-b', privateIp: '10.1.0.10', sgs: ['sg-b'], eni: 'eni-b' });
  t.tgws = [{ id: 'tgw-1', attachments: [{ vpc: 'vpc-demo' }, { vpc: 'vpc-b' }] }];
  t.rts.push({ id: 'rtb-b', vpc: 'vpc-b', main: true, subnets: [], routes: routes > 1 ? [{ dest: '10.0.0.0/16', target: 'tgw-1', state: 'active' }] : [] });
  if (routes > 0) t.rts[1].routes.push({ dest: '10.1.0.0/16', target: 'tgw-1', state: 'active' });
};
test('transit gateway needs routes on both sides', () => {
  const req = { from: 'i-demo1', to: '10.1.0.10', protocol: 'icmp' };
  assert.match(last(run(twoVpcs('10.1.0.0/16', 0), req)).title, /sender side/);
  assert.match(last(run(twoVpcs('10.1.0.0/16', 1), req)).title, /return path/);
  assert.equal(run(twoVpcs('10.1.0.0/16', 2), req).ok, true);
  assert.match(last(run((t) => { twoVpcs('10.1.0.0/16', 2)(t); t.tgws[0].attachments.pop(); }, req)).detail, /not attached/);
});
test('S3 is private until a policy says otherwise', () => {
  const b = (x) => (t) => { t.buckets = [{ id: 's3:pics', name: 'pics', objects: [{ key: 'a.txt' }], policy: null, blockPublic: null, website: null, ...x }]; };
  const policy = { Statement: [{ Effect: 'Allow', Principal: '*', Action: 's3:GetObject', Resource: 'arn:aws:s3:::pics/*' }] }, req = { to: 'https://pics.s3.amazonaws.com/a.txt' };
  assert.equal(run(b({}), req).status, 403); assert.equal(run(b({ policy }), req).status, 200);
  assert.equal(run(b({ policy, blockPublic: { RestrictPublicBuckets: true } }), req).status, 403);
  assert.equal(run(b({ policy }), { to: 'https://pics.s3.amazonaws.com/nope' }).status, 403);
});
test('user_data decides what listens and what the page says', () => {
  assert.deepEqual(listeningPorts({ userData: '' }), [22]); assert.deepEqual(listeningPorts({ userData: 'python3 -m http.server 8080' }), [22, 8080]); assert.deepEqual(listeningPorts({ userData: '', tags: { 'sim:listen': '80, 443' } }), [80, 443]);
  assert.equal(pageOf({ privateIp: '10.0.0.4', userData: 'yum install httpd\necho "<h1>Hi $(hostname)</h1>" > /var/www/html/index.html' }), '<h1>Hi ip-10-0-0-4.ec2.internal</h1>');
  assert.equal(pageOf({ userData: "nginx\ncat > /usr/share/nginx/html/index.html <<'EOF'\n<p>x</p>\nEOF\n" }), '<p>x</p>');
});

// ---------- IAM ----------
const { evaluate, decide, denialMessage, wild } = await import('../server/iam-eval.js');
const { requestAction, denial } = await import('../server/iam-request.js');
const S = (Effect, Action, Resource = '*', more = {}) => ({ Effect, Action, Resource, ...more });
const role = (statements, more = {}) => ({ id: 'role:app', type: 'role', name: 'app', arn: 'arn:aws:iam::111122223333:role/app', account: '111122223333', policies: [{ name: 'p1', type: 'Inline policy', doc: { Version: '2012-10-17', Statement: statements } }], boundary: null, ...more });
const ask = (principal, action, resource = 'arn:aws:s3:::b/k', more = {}) => evaluate({ principal, action, resource, ...more });

test('IAM: implicit deny, allow and explicit deny', () => {
  assert.equal(ask(role([]), 's3:GetObject').decision, 'Implicit Deny');
  let r = ask(role([S('Allow', 's3:Get*', 'arn:aws:s3:::b/*', { Sid: 'Read' })]), 's3:GetObject'); assert.equal(r.decision, 'Allow'); assert.equal(r.matched.sid, 'Read'); assert.equal(r.matched.policy, 'p1');
  r = ask(role([S('Allow', '*'), S('Deny', 's3:DeleteObject', '*', { Sid: 'Keep' })]), 's3:DeleteObject'); assert.equal(r.decision, 'Explicit Deny'); assert.equal(r.matched.sid, 'Keep'); assert.equal(r.matched.index, 1);
  assert.match(denialMessage(r, 's3:DeleteObject', 'arn:aws:s3:::b/k'), /assumed-role\/app\/.* is not authorized to perform: s3:DeleteObject on resource: "arn:aws:s3:::b\/k" with an explicit deny in an identity-based policy/);
});
test('IAM: wildcards, NotAction and NotResource', () => {
  assert.ok(wild('s3:Get*', 's3:GetObject')); assert.ok(!wild('s3:Get?', 's3:GetObject'));
  assert.equal(ask(role([S('Allow', 'S3:getobject')]), 's3:GetObject').decision, 'Allow');
  const notAction = role([{ Effect: 'Allow', NotAction: 'iam:*', Resource: '*' }]); assert.equal(ask(notAction, 's3:GetObject').decision, 'Allow'); assert.equal(ask(notAction, 'iam:CreateUser', '*').decision, 'Implicit Deny');
  const notResource = role([S('Allow', 's3:*'), { Effect: 'Deny', Action: 's3:*', NotResource: 'arn:aws:s3:::b/*' }]); assert.equal(ask(notResource, 's3:GetObject').decision, 'Allow'); assert.equal(ask(notResource, 's3:GetObject', 'arn:aws:s3:::other/k').decision, 'Explicit Deny');
});
test('IAM: conditions', () => {
  const ip = role([S('Allow', 's3:*', '*', { Condition: { IpAddress: { 'aws:SourceIp': '10.0.0.0/8' } } })]);
  assert.equal(ask(ip, 's3:GetObject', undefined, { context: { 'aws:SourceIp': '10.1.2.3' } }).decision, 'Allow'); const no = ask(ip, 's3:GetObject', undefined, { context: { 'aws:SourceIp': '192.0.2.1' } }); assert.equal(no.decision, 'Implicit Deny'); assert.match(no.near[0].why, /condition/);
  const tls = role([S('Allow', 's3:*'), S('Deny', 's3:*', '*', { Condition: { Bool: { 'aws:SecureTransport': 'false' } } })]); assert.equal(ask(tls, 's3:GetObject').decision, 'Allow'); assert.equal(ask(tls, 's3:GetObject', undefined, { context: { 'aws:SecureTransport': 'false' } }).decision, 'Explicit Deny');
});
test('IAM: boundaries, resource policies and trust', () => {
  const capped = role([S('Allow', '*')], { boundary: { name: 'cap', doc: { Statement: [S('Allow', 's3:*')] } } }); assert.equal(ask(capped, 's3:GetObject').decision, 'Allow'); assert.equal(ask(capped, 'ec2:StopInstances', '*').decision, 'Implicit Deny');
  const bucket = (s) => ({ resourcePolicy: { name: 'b policy', type: 'Bucket policy', doc: { Statement: [s] } } });
  assert.equal(ask(role([]), 's3:GetObject', undefined, bucket(S('Allow', 's3:GetObject', 'arn:aws:s3:::b/*', { Principal: { AWS: 'arn:aws:iam::111122223333:role/app' } }))).decision, 'Allow');
  assert.equal(ask(role([S('Allow', 's3:*')]), 's3:GetObject', undefined, bucket(S('Deny', 's3:*', 'arn:aws:s3:::b/*', { Principal: '*', Condition: { StringNotEquals: { 'aws:SourceVpce': 'vpce-1' } } }))).decision, 'Explicit Deny');
  const target = { ...role([]), id: 'role:deploy', name: 'deploy', arn: 'arn:aws:iam::111122223333:role/deploy', trust: { Statement: [{ Effect: 'Allow', Principal: { Service: 'ec2.amazonaws.com' }, Action: 'sts:AssumeRole' }] } }, t = { buckets: [], principals: [role([S('Allow', 'sts:AssumeRole')]), target] };
  assert.equal(decide(t, { principal: 'role:app', action: 'sts:AssumeRole', resource: target.arn }).decision, 'Implicit Deny'); target.trust.Statement[0].Principal = { AWS: 'arn:aws:iam::111122223333:root' }; assert.equal(decide(t, { principal: 'role:app', action: 'sts:AssumeRole', resource: target.arn }).decision, 'Allow');
});
test('Run as reads the permission from the HTTP request', () => {
  const auth = (s) => ({ authorization: `AWS4-HMAC-SHA256 Credential=test/20261224/us-east-1/${s}/aws4_request, x` }), of = (method, url, svc, body = '', h = {}) => requestAction({ method, url, headers: { ...auth(svc), ...h }, body: Buffer.from(body), account: '1' })?.calls.map((c) => c.action + ' ' + c.resource);
  assert.deepEqual(of('GET', '/b/a/k.txt', 's3'), ['s3:GetObject arn:aws:s3:::b/a/k.txt']); assert.deepEqual(of('GET', '/b?list-type=2', 's3'), ['s3:ListBucket arn:aws:s3:::b']); assert.deepEqual(of('DELETE', '/b/k', 's3'), ['s3:DeleteObject arn:aws:s3:::b/k']);
  assert.deepEqual(of('POST', '/', 'ec2', 'Action=DescribeVpcs&Version=2016-11-15'), ['ec2:DescribeVpcs *']); assert.deepEqual(of('POST', '/', 'dynamodb', '{"TableName":"t"}', { 'x-amz-target': 'DynamoDB_20120810.PutItem' }), ['dynamodb:PutItem arn:aws:dynamodb:us-east-1:1:table/t']);
  assert.match(denial('s3', 'no <x>').body, /AccessDenied.*no &lt;x&gt;/); assert.equal(requestAction({ method: 'GET', url: '/', headers: {}, body: Buffer.alloc(0), account: '1' }), null);
});

// ---------- certificates, WAF, databases and endpoints ----------
const https = (c, req = {}) => run((t) => { t.certs = c ? [cert(c)] : []; t.albs[0].listeners.push({ ...t.albs[0].listeners[0], port: 443, protocol: 'HTTPS', certs: ['arn:c'] }); t.sgs[0].ingress.push({ ...t.sgs[0].ingress[0], from: 443, to: 443 }); req.edit?.(t); }, { to: 'https://www.shop.example/', ...req });
test('browser certificate errors', () => {
  const ok = https({}); assert.equal(ok.code, '200 OK'); assert.equal(ok.tls.ok, true); assert.equal(https({ names: ['*.shop.example'] }).code, '200 OK');
  assert.equal(https({ names: ['shop.example'] }).code, 'ERR_CERT_COMMON_NAME_INVALID'); assert.equal(https({ to: Date.UTC(2026, 1, 1) }).code, 'ERR_CERT_DATE_INVALID'); assert.equal(https({}, { at: '2100-01-01' }).code, 'ERR_CERT_DATE_INVALID');
  assert.equal(https({ type: 'IMPORTED', selfSigned: true, issuer: 'me' }).code, 'ERR_CERT_AUTHORITY_INVALID'); assert.equal(https({ status: 'PENDING_VALIDATION' }).code, 'ERR_SSL_PROTOCOL_ERROR'); assert.equal(https(null).code, 'ERR_SSL_PROTOCOL_ERROR');
});
test('WAF rules decide in priority order', () => {
  const acl = (rules, d = 'allow') => ({ edit: (t) => { t.wafs = [{ id: 'waf:w', name: 'w', arn: 'w', defaultAction: d, rules, ipSets: {}, albs: [t.albs[0].id] }]; } }), path = (p, action, priority) => ({ name: p, priority, action, statement: { ByteMatchStatement: { SearchString: p, PositionalConstraint: 'STARTS_WITH', FieldToMatch: { UriPath: {} }, TextTransformations: [{ Priority: 0, Type: 'LOWERCASE' }] } } });
  let r = https({}, acl([path('/', 'block', 1)])); assert.equal(r.status, 403); assert.match(r.code, /WAF/); assert.equal(r.tls.ok, true);
  assert.equal(https({}, acl([path('/admin', 'block', 1)])).status, 200); assert.equal(https({}, { ...acl([path('/admin', 'block', 1)]), to: 'https://www.shop.example/ADMIN' }).status, 403); assert.equal(https({}, acl([path('/', 'allow', 1), path('/', 'block', 2)])).status, 200); assert.equal(https({}, acl([], 'block')).status, 403);
  r = https({}, { ...acl([{ name: 'sqli', priority: 1, action: 'block', statement: { SqliMatchStatement: { FieldToMatch: { QueryString: {} } } } }]), to: "https://www.shop.example/?id=1' OR '1'='1" }); assert.equal(r.status, 403);
});
const database = (o = {}, sgs = [{ proto: 'tcp', from: 5432, to: 5432, cidrs: [], sgs: ['sg-demoweb'], prefixLists: [] }]) => (t) => { t.sgs.push({ id: 'sg-db', name: 'db-sg', vpc: 'vpc-demo', ingress: sgs, egress: [] }); t.dbs = [{ id: 'db:d', name: 'd', engine: 'postgres', host: 'd.rds.amazonaws.com', port: 5432, publicAccess: false, vpc: 'vpc-demo', subnet: 'subnet-democ', subnets: ['subnet-democ'], privateIp: '10.0.11.50', publicIp: null, sgs: ['sg-db'], eni: 'eni-db', state: 'running', listen: [5432], ...o }]; };
test('databases answer on their port, to the right group only', () => {
  const app = (edit, port = 5432) => run(edit, { from: 'i-demo2', to: 'd.rds.amazonaws.com:' + port }), out = (edit) => run(edit, { to: 'd.rds.amazonaws.com:5432' });
  assert.equal(app(database()).ok, true); assert.equal(app(database(), 3306).ok, false); assert.equal(app(database({}, [])).code, 'ERR_CONNECTION_TIMED_OUT'); assert.equal(out(database()).ok, false);
  const open = [{ proto: 'tcp', from: 5432, to: 5432, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }], pub = { publicAccess: true, publicIp: '3.208.1.1', subnet: 'subnet-demoa', subnets: ['subnet-demoa'], privateIp: '10.0.1.50' };
  assert.equal(out(database(pub, open)).ok, true); assert.equal(out(database({ ...pub, subnet: 'subnet-democ' }, open)).ok, false);
});
test('S3 from a private server needs an endpoint and IAM', () => {
  const app = role([S('Allow', 's3:GetObject')]), build = (statements, ep) => (t) => { t.buckets = [{ id: 's3:b', name: 'b', objects: [{ key: 'k', size: 1 }], policy: null, blockPublic: null }]; t.principals = [{ ...app, policies: [{ ...app.policies[0], doc: { Statement: statements } }] }]; for (const i of t.instances) i.role = 'role:app'; if (ep) t.endpoints = [{ id: 'vpce-1', vpc: 'vpc-demo', svc: 's3', type: 'Gateway', rts: ['rtb-demomain'], subnets: [], sgs: [], ips: [], policy: ep === true ? null : ep }]; }, go = (...a) => run(build(...a), { from: 'i-demo1', to: 'https://b.s3.amazonaws.com/k' });
  assert.equal(go([S('Allow', 's3:*')], false).code, 'ERR_CONNECTION_TIMED_OUT'); assert.equal(go([S('Allow', 's3:GetObject')], true).status, 200); const r = go([S('Allow', 's3:*'), S('Deny', 's3:Get*')], true); assert.equal(r.status, 403); assert.equal(r.hops.at(-1).iam.action, 's3:GetObject');
  assert.equal(go([S('Allow', 's3:*')], { Statement: [{ Effect: 'Allow', Principal: '*', Action: 's3:PutObject', Resource: '*' }] }).status, 403);
});

// ---------- exam content ----------
const { QUESTIONS, EXAMS, TOPICS } = await import('../public/questions.js');
const core = await import('../public/exam-core.js'), { ROWS } = await import('../public/crosscloud.js'), { NOTES } = await import('../public/study.js'), { LABS } = await import('../server/labs.js');
test('question bank is complete and consistent', () => {
  assert.ok(QUESTIONS.length >= 40); assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length); assert.equal(new Set(QUESTIONS.map((q) => q.text)).size, QUESTIONS.length);
  for (const q of QUESTIONS) {
    assert.ok(EXAMS[q.exam].domains.some((d) => d.id === q.domain), q.id); assert.ok(TOPICS[q.topic], q.id); assert.ok(q.options.length >= 4, q.id); assert.ok(q.options.every(([a, b]) => a && b.length > 15), q.id);
    assert.ok(q.correct.length >= 1 && q.correct.every((i) => q.options[i]), q.id); assert.equal(q.correct.length > 1, /TWO/.test(q.text), q.id); if (q.lab) assert.ok(LABS.some((l) => l.id === q.lab), q.id);
  }
  for (const [k, e] of Object.entries(EXAMS)) { assert.equal(e.domains.reduce((n, d) => n + d.weight, 0), 100); assert.ok(core.questionsFor(k).length >= 20); }
  for (const k of Object.keys(TOPICS)) { assert.ok(QUESTIONS.some((q) => q.topic === k), k); assert.ok(NOTES[k], k); for (const l of NOTES[k].labs) assert.ok(LABS.some((x) => x.id === l)); }
  for (const r of ROWS) for (const c of ['aws', 'azure', 'gcp', 'oci']) assert.ok(r[c][0], r.job);
});
test('exam scoring and mock selection', () => {
  const two = QUESTIONS.find((q) => q.correct.length === 2); assert.ok(core.grade(two, [...two.correct].reverse())); assert.ok(!core.grade(two, two.correct.slice(1))); assert.ok(!core.grade(two, [0, 1, 2]));
  for (const e of Object.keys(EXAMS)) { const m = core.pickMock(e, 20); assert.equal(new Set(m.map((q) => q.id)).size, 20); for (const d of EXAMS[e].domains) assert.ok(Math.abs(m.filter((q) => q.domain === d.id).length - (20 * d.weight) / 100) <= 1, d.id); }
  const all = Object.fromEntries(core.questionsFor('clf').map((q) => [q.id, { ok: true }])); assert.equal(core.readiness('clf', all).percent, 100); assert.equal(core.readiness('clf', {}).verdict, 'Not started'); assert.equal(core.readiness('saa', all).percent, 0); assert.equal(core.mockSeconds('saa', 65), 130 * 60);
});
test('labs are numbered and every step can be checked', () => {
  assert.deepEqual(LABS.map((l) => l.id), Array.from({ length: 12 }, (_, i) => 'lab' + (i + 1))); for (const l of LABS) { assert.equal(new Set(l.steps.map((s) => s.id)).size, l.steps.length); assert.ok(l.steps.every((s) => typeof s.check === 'function' && s.text)); assert.ok(l.review); }
});
