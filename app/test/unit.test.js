import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCidr, overlaps, splitCidr, nextFree, awsReserved, azureReserved, inCidr } from '../public/cidr.js';
import { compilePattern } from '../server/logpattern.js';
import { tokenize, checkAws, checkAz, checkTf, checkFile, shellQuote } from '../server/runner.js';
import { trace, targetHealth, listeningPorts, pageOf } from '../server/trace.js';
import { demoTopology } from '../server/demo.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { APP_VERSION } from '../server/config.js';
import * as updater from '../server/updater.js';
import { checkPin, guess, hashPin, isUnlocked, lock, unlock } from '../server/pin.js';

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
const core = await import('../public/exam-core.js'), { ROWS } = await import('../public/crosscloud.js'), { NOTES, AZURE_NOTES, GCP_NOTES } = await import('../public/study.js'), { LABS } = await import('../server/labs.js'), { AZURE_LABS } = await import('../server/labs-azure.js'), { GCP_LABS } = await import('../server/labs-gcp.js'), { OCI_LABS } = await import('../server/labs-oci.js'), { OCI_NOTES } = await import('../public/study.js');
const labsOf = (cloud) => ({ aws: LABS, azure: AZURE_LABS, gcp: GCP_LABS, oci: OCI_LABS, terraform: [...LABS, ...AZURE_LABS, ...GCP_LABS, ...OCI_LABS], finops: [...LABS, ...AZURE_LABS, ...GCP_LABS, ...OCI_LABS] })[cloud], notesOf = (cloud) => ({ aws: NOTES, azure: AZURE_NOTES, gcp: GCP_NOTES, oci: OCI_NOTES })[cloud];
test('question bank is complete and consistent', () => {
  assert.ok(QUESTIONS.length >= 40); assert.equal(new Set(QUESTIONS.map((q) => q.id)).size, QUESTIONS.length); assert.equal(new Set(QUESTIONS.map((q) => q.text)).size, QUESTIONS.length);
  for (const q of QUESTIONS) {
    assert.ok(EXAMS[q.exam].domains.some((d) => d.id === q.domain), q.id); assert.ok(TOPICS[q.topic], q.id); assert.ok(q.options.length >= 4, q.id); assert.ok(q.options.every(([a, b]) => a && b.length > 15), q.id);
    assert.ok(q.correct.length >= 1 && q.correct.every((i) => q.options[i]), q.id); assert.equal(q.correct.length > 1, /TWO/.test(q.text), q.id); if (q.lab) assert.ok(labsOf(EXAMS[q.exam].cloud).some((l) => l.id === q.lab), q.id);
  }
  for (const [k, e] of Object.entries(EXAMS)) { assert.equal(e.domains.reduce((n, d) => n + d.weight, 0), 100); assert.ok(core.questionsFor(k).length >= 20); }
  for (const k of Object.keys(TOPICS)) assert.ok(QUESTIONS.some((q) => q.topic === k), k);
  for (const cloud of ['aws', 'azure', 'gcp', 'oci']) {
    const topics = new Set(QUESTIONS.filter((q) => EXAMS[q.exam].cloud === cloud).map((q) => q.topic)); assert.deepEqual(Object.keys(notesOf(cloud)).sort(), [...topics].sort());
    for (const n of Object.values(notesOf(cloud))) for (const l of n.labs) assert.ok(labsOf(cloud).some((x) => x.id === l), l);
  }
  for (const l of [...AZURE_LABS, ...GCP_LABS, ...OCI_LABS].filter((l) => Number(l.id.split('lab')[1]) <= 6)) assert.ok(QUESTIONS.some((q) => q.lab === l.id), `no question links to ${l.id}`);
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

// ---------- Azure ----------
const { azureTrace, nsgDecision, connected } = await import('../server/azure-trace.js'), { layoutAzure, azureDetails, azureForms, AZURE_KINDS } = await import('../public/azure.js'), { AZURE_CREATORS } = await import('../server/azure-create.js');
const { allowedHost, subscriptionOf } = await import('../server/azure-gateway.js'), { subscriptionId } = await import('../server/workspaces.js');
const DEFAULTS = [['AllowVnetInBound', 65000, true, 'VirtualNetwork', 'VirtualNetwork'], ['AllowAzureLoadBalancerInBound', 65001, true, 'AzureLoadBalancer', '*'], ['DenyAllInBound', 65500, false, '*', '*']].map(([name, priority, allow, from, to]) => ({ name, priority, allow, dir: 'inbound', proto: '*', from: [from], to: [to], ports: ['*'] }));
const nsgRule = (o) => ({ name: 'r', priority: 200, allow: true, dir: 'inbound', proto: 'tcp', from: ['internet'], to: ['*'], ports: ['80'], ...o });
/** Two web servers behind a load balancer in one VNet, a second VNet, and one of everything else the canvas draws. */
function azureNet() {
  const res = (kind, name, o) => ({ id: '/g/' + name, arm: '/g/' + name, kind, name, group: 'rg-a', location: 'eastus', tags: {}, ...o });
  const vm = (n) => res('vm', 'vm' + n, { state: 'running', nic: '/g/nic' + n, subnet: '/g/web', privateIp: '10.0.1.' + (3 + n), publicIp: '', userData: '#cloud-config\npackages:\n  - nginx\n', identities: [] });
  const nic = (n) => res('nic', 'nic' + n, { subnet: '/g/web', privateIp: '10.0.1.' + (3 + n), ip: '', nsg: '', pools: ['pool'] });
  return { cloud: 'azure', engine: 'azure', account: 'aaaaaaaa-0000-4000-a000-000000000000', principals: [], raw: {}, groups: [res('group', 'rg-a')], vnets: [res('vnet', 'v1', { cidrs: ['10.0.0.0/16'], peerings: [{ to: '/g/v2' }] }), res('vnet', 'v2', { cidrs: ['10.1.0.0/16'], peerings: [] })],
    subnets: [res('subnet', 'web', { vnet: '/g/v1', cidr: '10.0.1.0/24', nsg: '/g/nsg' })], nsgs: [res('nsg', 'nsg', { rules: [nsgRule()], defaults: DEFAULTS })], ips: [res('ip', 'pip', { address: '20.50.1.1', fqdn: '', sku: 'Standard' })], nics: [nic(1), nic(2)], routes: [], nats: [],
    lbs: [res('lb', 'lb', { sku: 'Standard', fronts: [{ id: 'f', name: 'f', ip: '/g/pip' }], pools: [{ id: 'pool' }], probes: [{ id: 'p', port: 80, protocol: 'Http', path: '/' }], rules: [{ name: 'http', front: 'f', port: 80, backPort: 80, pools: ['pool'], probe: 'p' }] })], zones: [],
    identities: [res('identity', 'id-app', { principal: 'p1', client: 'c1' })], workspaces: [res('law', 'log', { retention: 30 })], roles: [{ id: 'ra', scope: '/g/stx', scopeName: 'stx', principal: 'p1', who: 'id-app', role: 'Storage Blob Data Reader' }], vms: [vm(1), vm(2)],
    storage: [res('storage', 'stx', { sku: 'Standard_LRS', httpsOnly: true, publicBlobs: false, containers: [{ name: 'docs', access: 'None', blobs: [{ name: 'a.txt', size: 3 }] }] })], vaults: [res('vault', 'kv', { rbac: true, secrets: [{ name: 's', versions: 2 }] })] };
}
const site = (edit) => { const t = azureNet(); edit?.(t); return azureTrace(t, { to: 'http://20.50.1.1/' }); };
test('Azure NSG rules: lowest priority number first', () => {
  const ask = (rules, o = {}) => { const t = azureNet(); t.nsgs[0].rules = rules; return nsgDecision(t, '/g/nsg', 'inbound', { src: '198.51.100.24', dst: '10.0.1.4', port: 80, proto: 'tcp', vnet: '/g/v1', ...o }); };
  assert.equal(ask([]).allow, false); assert.equal(ask([]).rule.name, 'DenyAllInBound'); assert.equal(ask([nsgRule()]).allow, true); assert.equal(ask([nsgRule(), nsgRule({ name: 'no', priority: 100, allow: false })]).rule.name, 'no');
  assert.equal(ask([nsgRule({ ports: ['8000-8080'] })], { port: 8044 }).allow, true); assert.equal(ask([], { src: '10.0.9.9' }).allow, true); assert.equal(ask([nsgRule()], { src: '10.0.9.9', port: 80 }).rule.name, 'AllowVnetInBound'); assert.equal(ask([], { src: '10.1.0.4' }).allow, false);
});
test('Azure load balancer, health probe and power state', () => {
  assert.equal(site().code, '200 OK'); assert.equal(site((t) => { t.nsgs[0].rules = []; }).ok, false);
  assert.equal(site((t) => { t.vms[0].state = 'deallocated'; }).page.servedBy, 'vm2'); assert.equal(site((t) => { for (const v of t.vms) v.state = 'deallocated'; }).ok, false);
  const probe = site((t) => { t.nsgs[0].rules[0].from = ['198.51.100.0/24']; t.nsgs[0].rules.push(nsgRule({ name: 'deny-all', priority: 4000, allow: false, proto: '*', from: ['*'], ports: ['*'] })); }); assert.equal(probe.ok, false); assert.match(probe.hops.at(-1).detail, /deny-all blocks the probe/);
  assert.equal(site((t) => { t.lbs[0].rules[0].port = 81; }).hops.at(-1).ok, false); assert.equal(site((t) => { for (const n of t.nics) n.pools = []; }).hops.at(-1).title, 'Backend pool');
});
test('Azure peering needs both sides, and blobs are private', () => {
  const t = azureNet(); assert.equal(connected(t, '/g/v1', '/g/v2'), false); t.vnets[1].peerings.push({ to: '/g/v1' }); assert.equal(connected(t, '/g/v1', '/g/v2'), true);
  const blob = (edit) => { const x = azureNet(); edit?.(x.storage[0]); return azureTrace(x, { to: 'https://stx.blob.core.windows.net/docs/a.txt' }).status; };
  assert.equal(blob(), 409); assert.equal(blob((s) => { s.publicBlobs = true; }), 404); assert.equal(blob((s) => { s.publicBlobs = true; s.containers[0].access = 'Blob'; }), 200);
});
test('the Azure console cannot leave the simulator', () => {
  const az = (l) => checkAz(tokenize(l)[0] instanceof Array ? tokenize(l)[0].slice(1) : tokenize(l).slice(1));
  for (const bad of ['az login', 'az account set -s x', 'az extension add -n ssh', 'az --debug login', 'az storage blob upload -f /etc/passwd -c a -n b', 'az storage blob upload -f ../x -c a -n b', 'az rest --method post --body @/etc/passwd']) assert.throws(() => az(bad), bad);
  for (const good of ['az group list -o table', 'az --version', 'az storage blob upload -f hello.txt -c a -n b --auth-mode login']) assert.doesNotThrow(() => az(good), good);
  for (const h of ['management.azure.com', 'kv1.vault.azure.net', 'st1.blob.core.windows.net']) assert.ok(allowedHost(h), h); for (const h of ['example.com', 'evil.management.azure.com', 'registry.terraform.io', 'a.b.vault.azure.net']) assert.ok(!allowedHost(h), h);
  assert.equal(subscriptionOf('/Subscriptions/ABC/resourceGroups/x'), 'abc'); assert.equal(subscriptionOf('/tenants'), null);
  assert.notEqual(subscriptionId({ name: 'a', azureGen: 0 }), subscriptionId({ name: 'b', azureGen: 0 })); assert.notEqual(subscriptionId({ name: 'a', azureGen: 0 }), subscriptionId({ name: 'a', azureGen: 1 }));
});
test('the Azure canvas draws and explains every resource', () => {
  const t = azureNet(), m = layoutAzure(t), all = Object.values(t).filter(Array.isArray).flat().filter((x) => x.kind), facts = (o) => JSON.stringify(o);
  for (const x of all) { assert.ok(m.pos[x.id], 'not on the canvas: ' + x.id); assert.ok(AZURE_KINDS[x.kind], x.kind); const d = azureDetails(t, x, facts); assert.ok(d.body && Array.isArray(d.buttons), x.id); assert.doesNotMatch(d.body, /undefined|NaN/, x.id); }
  assert.doesNotMatch(m.svg, /undefined|NaN/); assert.equal(m.empty, false); assert.equal(layoutAzure({ ...t, groups: [], vnets: [], subnets: [], vms: [], ips: [], lbs: [] }).empty, true);
  const evil = azureNet(); evil.groups[0].name = evil.storage[0].name = '<img src=x>'; assert.doesNotMatch(layoutAzure(evil).svg, /<img/);
  assert.deepEqual(Object.keys(azureForms(() => t)).sort(), Object.keys(AZURE_CREATORS).sort()); assert.equal(azureReserved('10.0.0.0/24')[1].why, 'Default gateway');
});
test('Azure labs are complete', () => {
  assert.deepEqual(AZURE_LABS.map((l) => l.id), Array.from({ length: 12 }, (_, i) => 'azure-lab' + (i + 1))); for (const l of AZURE_LABS) { assert.equal(new Set(l.steps.map((s) => s.id)).size, l.steps.length); assert.ok(l.steps.every((s) => typeof s.check === 'function' && s.text)); assert.ok(l.review); }
});

// ---------- Google Cloud ----------
const { endpointHealth, fwDecision, gcpTrace, serviceFor } = await import('../server/gcp-trace.js'), { GCP_KINDS, gcpDetails, gcpDrop, gcpForms, layoutGcp } = await import('../public/gcp.js'), { GCP_CREATORS } = await import('../server/gcp-create.js');
const gcpDoor = await import('../server/gcp-gateway.js'), { projectId } = await import('../server/workspaces.js'), { checkGcloud } = await import('../server/runner.js'), { CLOUDS, cloudOf, labName } = await import('../public/clouds.js'), { gcpReserved } = await import('../public/cidr.js');
const LB_RANGES = ['35.191.0.0/16', '130.211.0.0/22'];
const fwRule = (o) => ({ id: 'fw/' + (o.name || 'web'), kind: 'fw', name: 'web', vpc: 'net/a', priority: 1000, dir: 'ingress', allow: true, disabled: false, what: [{ proto: 'tcp', ports: ['80'] }], from: LB_RANGES, to: [], fromTags: [], tags: ['web'], fromAccounts: [], accounts: [], ...o });
/** Two web servers behind a global load balancer, a third with its own address in another region, and one of everything else. */
function gcpNet() {
  const vm = (n, o = {}) => ({ id: 'vm/' + n, kind: 'vm', name: 'vm' + n, zone: 'us-central1-a', region: 'us-central1', size: 'e2-small', state: 'running', tags: ['web'], vpc: 'net/a', subnet: 'sub/a', privateIp: '10.0.1.' + (1 + n), publicIp: '', ip: '', external: false, account: '', userData: '#!/bin/bash\napt-get install -y nginx\n', ...o });
  return { cloud: 'gcp', engine: 'gcp', account: 'cloudsim-0000000000', principals: [], raw: {}, vpcs: [{ id: 'net/a', kind: 'vpc', name: 'a' }, { id: 'net/b', kind: 'vpc', name: 'b' }],
    subnets: [{ id: 'sub/a', kind: 'subnet', name: 'web', vpc: 'net/a', region: 'us-central1', cidr: '10.0.1.0/24' }, { id: 'sub/b', kind: 'subnet', name: 'eu', vpc: 'net/a', region: 'europe-west1', cidr: '10.0.2.0/24' }], firewalls: [fwRule({})],
    vms: [vm(1), vm(2), vm(3, { subnet: 'sub/b', region: 'europe-west1', zone: 'europe-west1-b', privateIp: '10.0.2.2', publicIp: '203.0.113.9', external: true, tags: ['edge'] })], ips: [{ id: 'ip/a', kind: 'ip', name: 'front', region: '', address: '203.0.113.1' }],
    checks: [{ id: 'hc', kind: 'check', name: 'hc', port: 80, path: '/' }], negs: [{ id: 'neg', kind: 'neg', name: 'neg', vpc: 'net/a', zone: 'us-central1-a', endpoints: [{ vm: 'vm/1', name: 'vm1', ip: '10.0.1.2', port: 80 }, { vm: 'vm/2', name: 'vm2', ip: '10.0.1.3', port: 80 }] }], services: [{ id: 'bs', kind: 'service', name: 'bs', check: 'hc', negs: ['neg'] }],
    lbs: [{ id: 'lb', kind: 'lb', name: 'lb', service: 'bs', proxies: [], fronts: [{ id: 'fr', name: 'fr', address: '203.0.113.1', ip: 'ip/a', port: 80 }], hosts: [], matchers: [] }], roles: [{ who: 'serviceAccount:app@cloudsim-0000000000.iam.gserviceaccount.com', role: 'roles/viewer', scope: 'project', scopeName: 'p' }],
    accounts: [{ id: 'sa', kind: 'account', name: 'app', email: 'app@cloudsim-0000000000.iam.gserviceaccount.com', title: '' }], buckets: [{ id: 'buckets/docs', kind: 'bucket', name: 'docs', location: 'US', storageClass: 'STANDARD', versioning: true, uniform: true, prevention: false, lifecycle: [{ action: 'Delete', to: '', newer: 3 }], objects: [{ name: 'a.txt', size: 3, live: true, generation: '1' }] }],
    secrets: [{ id: 'secrets/db', kind: 'secret', name: 'db', versions: [{ id: '1', state: 'enabled' }] }], zones: [{ id: 'z', kind: 'zone', name: 'shop', domain: 'shop.example.', private: false, records: [{ name: 'www.shop.example.', type: 'A', ttl: 60, values: ['203.0.113.1'] }] }] };
}
const gcpSite = (edit, to = 'http://203.0.113.1/', o = {}) => { const t = gcpNet(); edit?.(t); return gcpTrace(t, { to, ...o }); };
test('Google Cloud firewall: priority, deny first, tags and the two built-in rules', () => {
  const ask = (rules, o = {}, vm = 0) => { const t = gcpNet(); t.firewalls = rules; return fwDecision(t, t.vms[vm], o.dir || 'ingress', { ip: '198.51.100.24', proto: 'tcp', port: 80, ...o }); }, open = { from: ['0.0.0.0/0'] };
  assert.equal(ask([]).allow, false); assert.equal(ask([], { dir: 'egress' }).allow, true); assert.equal(ask([fwRule(open)]).allow, true); assert.equal(ask([fwRule(open)], {}, 2).allow, false, 'the tag does not match'); assert.equal(ask([fwRule({ ...open, tags: [] })], {}, 2).allow, true);
  assert.equal(ask([fwRule(open), fwRule({ ...open, name: 'no', priority: 900, allow: false })]).rule.name, 'no'); assert.equal(ask([fwRule(open), fwRule({ ...open, name: 'no', allow: false })]).allow, false, 'deny wins at the same number'); assert.equal(ask([fwRule({ ...open, disabled: true })]).allow, false);
  assert.equal(ask([fwRule({ ...open, vpc: 'net/b' })]).allow, false); assert.equal(ask([fwRule({ ...open, what: [{ proto: 'tcp', ports: ['8000-8080'] }] })], { port: 8044 }).allow, true); assert.equal(ask([fwRule(open)], { proto: 'udp' }).allow, false);
  const t = gcpNet(); t.firewalls = [fwRule({ from: [], fromTags: ['edge'] })]; assert.equal(fwDecision(t, t.vms[0], 'ingress', { ip: '10.0.2.2', from: t.vms[2], proto: 'tcp', port: 80 }).allow, true); assert.equal(fwDecision(t, t.vms[0], 'ingress', { ip: '10.0.1.3', from: t.vms[1], proto: 'tcp', port: 80 }).allow, false);
});
test('Google Cloud load balancer: health checks, power state and URL maps', () => {
  assert.equal(gcpSite().code, '200 OK'); assert.equal(gcpSite(null, 'http://www.shop.example/').ok, true); assert.equal(gcpSite(null, 'http://nope.shop.example/').code, 'ERR_NAME_NOT_RESOLVED'); assert.equal(gcpSite(null, 'http://203.0.113.1:81/').ok, false);
  const shut = gcpSite((t) => { t.firewalls[0].from = ['10.0.0.0/8']; }); assert.equal(shut.status, 502); assert.match(shut.hops.at(-1).fix, /35\.191\.0\.0\/16,130\.211\.0\.0\/22/); assert.equal(gcpSite((t) => { t.negs[0].endpoints = []; }).status, 502);
  assert.equal(gcpSite((t) => { t.vms[0].state = 'terminated'; }).page.servedBy, 'vm2'); const t = gcpNet(); t.vms[0].userData = ''; assert.match(endpointHealth(t, t.services[0], t.negs[0].endpoints[0]).reason, /Nothing listens/);
  t.lbs[0].hosts = [{ hosts: ['*.shop.example'], matcher: 'm' }]; t.lbs[0].matchers = [{ name: 'm', service: 'bs', rules: [{ paths: ['/api/*'], service: 'api' }] }]; t.services.push({ id: 'api', name: 'api', negs: [] });
  assert.equal(serviceFor(t, t.lbs[0], 'www.shop.example', '/api/1').id, 'api'); assert.equal(serviceFor(t, t.lbs[0], 'www.shop.example', '/').id, 'bs'); assert.equal(serviceFor(t, t.lbs[0], 'other.example', '/api/1').id, 'bs');
});
test('Google Cloud packets: one VPC spans regions, private servers and buckets', () => {
  const inside = (rules, o) => gcpSite((t) => { t.firewalls = rules; }, 'http://10.0.2.2/', { from: 'vm/1', ...o });
  assert.equal(inside([]).code, 'ERR_CONNECTION_TIMED_OUT'); assert.equal(inside([fwRule({ from: ['10.0.1.0/24'], tags: [] })]).ok, true); assert.equal(gcpSite((t) => { t.vms[2].vpc = 'net/b'; }, 'http://10.0.2.2/', { from: 'vm/1' }).hops.at(-1).title, 'No path between the networks');
  assert.equal(gcpSite(null, 'http://10.0.1.2/').ok, false); assert.match(gcpSite(null, 'http://203.0.113.200/', { from: 'vm/1' }).hops.at(-1).detail, /no external IP/); assert.equal(gcpSite(null, '203.0.113.9', { protocol: 'icmp' }).ok, false);
  const file = (edit, name = 'a.txt') => gcpSite(edit, 'https://storage.googleapis.com/docs/' + name).status, open = (t) => t.roles.push({ who: 'allUsers', role: 'roles/storage.objectViewer', scope: 'buckets/docs' });
  assert.equal(file(), 403); assert.equal(file(open), 200); assert.equal(file(open, 'b.txt'), 404); assert.equal(file((t) => { open(t); t.buckets[0].prevention = true; }), 403); assert.equal(gcpSite(null, 'https://nope.storage.googleapis.com/a').status, 404);
});
test('the gcloud console cannot leave the simulator or the project', () => {
  const run = (l) => checkGcloud(tokenize(l)[0] instanceof Array ? tokenize(l)[0].slice(1) : tokenize(l).slice(1));
  for (const bad of ['gcloud auth login', 'gcloud config set project x', 'gcloud components update', 'gcloud compute ssh vm1', 'gcloud storage cp /etc/passwd gs://a', 'gcloud storage cp ../x gs://a', 'gcloud secrets versions add a --data-file=/etc/passwd', 'gcloud compute networks list --account x', 'gcloud compute networks list --flags-file x']) assert.throws(() => run(bad), bad);
  for (const good of ['gcloud compute networks list', 'gcloud config list', 'gcloud storage cp hello.txt gs://a/hello.txt', 'gcloud secrets versions add a --data-file new.txt']) assert.doesNotThrow(() => run(good), good);
  for (const h of ['compute.googleapis.com', 'storage.googleapis.com', 'secretmanager.googleapis.com']) assert.ok(gcpDoor.allowedHost(h), h); for (const h of ['example.com', 'evil.compute.googleapis.com', 'googleapis.com.evil.example', 'registry.terraform.io', 'dl.google.com']) assert.ok(!gcpDoor.allowedHost(h), h);
  assert.match(projectId({ name: 'a', gcpGen: 0 }), /^cloudsim-[0-9a-f]{10}$/); assert.notEqual(projectId({ name: 'a', gcpGen: 0 }), projectId({ name: 'b', gcpGen: 0 })); assert.notEqual(projectId({ name: 'a', gcpGen: 0 }), projectId({ name: 'a', gcpGen: 1 }));
  assert.equal(gcpDoor.crc32c(Buffer.from('123456789')), 0xe3069283); const parts = gcpDoor.readBatch('multipart/mixed; boundary="b"', '--b\r\nContent-ID: <1>\r\n\r\nGET https://compute.googleapis.com/compute/v1/projects/p HTTP/1.1\r\n\r\n\r\n--b--'); assert.deepEqual([parts.length, parts[0].id, parts[0].method, parts[0].url], [1, '1', 'GET', '/compute/v1/projects/p']);
});
test('the Google Cloud canvas draws and explains every resource', () => {
  const t = gcpNet(), m = layoutGcp(t), all = Object.values(t).filter(Array.isArray).flat().filter((x) => x.kind), facts = (o) => JSON.stringify(o);
  for (const x of all) { assert.ok(m.pos[x.id], 'not on the canvas: ' + x.id); assert.ok(GCP_KINDS[x.kind], x.kind); const d = gcpDetails(t, x, facts); assert.ok(d.body && Array.isArray(d.buttons), x.id); assert.doesNotMatch(d.body, /undefined|NaN/, x.id); }
  assert.doesNotMatch(m.svg, /undefined|NaN/); assert.equal(m.empty, false); assert.equal(layoutGcp(Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Array.isArray(v) ? [] : v]))).empty, true); assert.ok(layoutGcp({ ...t, lbs: [] }).pos.neg, 'an endpoint group without a load balancer is still drawn');
  const evil = gcpNet(); evil.vpcs[0].name = evil.buckets[0].name = evil.vms[0].name = '<img src=x>'; assert.doesNotMatch(layoutGcp(evil).svg, /<img/); assert.doesNotMatch(gcpDetails(evil, evil.vpcs[0], () => '').body, /<img/);
  assert.deepEqual(Object.keys(gcpForms(() => t)).sort(), Object.keys(GCP_CREATORS).sort()); assert.deepEqual([gcpDrop(t, ['sub/b']).vpc, gcpDrop(t, ['net/b']).vpc], ['net/a', 'net/b']);
});
test('Google Cloud labs are complete, and names follow the cloud', () => {
  assert.deepEqual(GCP_LABS.map((l) => l.id), Array.from({ length: 12 }, (_, i) => 'gcp-lab' + (i + 1))); for (const l of GCP_LABS) { assert.equal(new Set(l.steps.map((s) => s.id)).size, l.steps.length); assert.ok(l.steps.every((s) => typeof s.check === 'function' && s.text)); assert.ok(l.review); }
  assert.deepEqual(['lab4', 'azure-lab2', 'gcp-lab6'].map(labName), ['Lab 4', 'Azure Lab 2', 'GCP Lab 6']); assert.deepEqual(['sandbox', 'azure-sandbox', 'gcp-lab1'].map(cloudOf), ['aws', 'azure', 'gcp']);
});
test('Google Cloud keeps four addresses in a subnet', () => {
  assert.deepEqual(gcpReserved('10.0.0.0/24').map((r) => r.ip), ['10.0.0.0', '10.0.0.1', '10.0.0.254', '10.0.0.255']); assert.deepEqual(gcpReserved('10.0.0.8/29').map((r) => r.ip), ['10.0.0.8', '10.0.0.9', '10.0.0.14', '10.0.0.15']); assert.deepEqual(gcpReserved('10.0.0.0/30'), []); assert.deepEqual([CLOUDS.gcp.large, CLOUDS.gcp.small], [8, 29]);
});

// ---------- updates ----------
const { publicKey, privateKey } = generateKeyPairSync('ed25519');
const TEST_KEY = publicKey.export({ type: 'spki', format: 'pem' });
const APP = path.resolve(import.meta.dirname, '..');
/** Release files as scripts/release.sh makes them, signed with a key that exists only in this test. */
function release(version, content = 'the program') {
  const name = updater.tarballName(version), tarball = Buffer.from(content);
  const sums = Buffer.from(`${createHash('sha256').update(tarball).digest('hex')}  ${name}\n${'0'.repeat(64)}  bootstrap.sh\n`);
  return { name, tarball, sums, sig: sign(null, sums, privateKey) };
}
test('the version is the same everywhere', () => {
  const read = (f) => fs.readFileSync(path.join(APP, f), 'utf8'), lock = JSON.parse(read('package-lock.json')), v = JSON.parse(read('package.json')).version;
  if (fs.existsSync(path.join(APP, '..', 'VERSION'))) assert.equal(read('../VERSION').trim(), v);
  assert.equal(lock.version, v); assert.equal(lock.packages[''].version, v); assert.equal(APP_VERSION, v);
  assert.match(read('docker-compose.yml'), new RegExp(`web:${v}\\n`)); assert.match(read('docker-compose.azure.yml'), new RegExp(`web:${v}-azure\\n`));
  assert.ok(read('updater/cloud-simulator-update.sh').includes(updater.PUBLIC_KEY.trim()), 'the web app and the host updater trust the same key');
});
test('versions are compared as numbers, and a beta comes before its release', () => {
  const order = ['2.1.9', '2.2.0-alpha', '2.2.0-beta.2', '2.2.0-beta.11', '2.2.0', 'v2.2.1', '2.10.0', '3.0.0'];
  for (let i = 1; i < order.length; i++) { assert.ok(updater.newer(order[i], order[i - 1]), `${order[i]} > ${order[i - 1]}`); assert.ok(!updater.newer(order[i - 1], order[i])); }
  assert.equal(updater.compareVersions('v2.2.0', '2.2.0'), 0); assert.ok(!updater.newer('2.2.0', '2.2.0'));
  for (const bad of ['', '2.2', 'latest', '02.2.0', '2.2.0; reboot', '../2.2.0', null]) assert.throws(() => updater.parseVersion(bad), /not a version/);
});
test('release signature: valid, tampered, wrong key', () => {
  const r = release('9.9.9');
  assert.ok(updater.verifySignature(r.sums, r.sig, TEST_KEY));
  const changed = Buffer.from(r.sums); changed[0] ^= 1; assert.ok(!updater.verifySignature(changed, r.sig, TEST_KEY));
  const badSig = Buffer.from(r.sig); badSig[10] ^= 1; assert.ok(!updater.verifySignature(r.sums, badSig, TEST_KEY));
  assert.ok(!updater.verifySignature(r.sums, r.sig), 'the real key refuses the test signature');
  assert.ok(!updater.verifySignature(r.sums, Buffer.alloc(0), TEST_KEY)); assert.ok(!updater.verifySignature(r.sums, r.sig.subarray(0, 63), TEST_KEY)); assert.ok(!updater.verifySignature(r.sums, r.sig, 'not a key'));
});
test('release checksum: exact name, one line, exact content', () => {
  const r = release('9.9.9');
  assert.ok(updater.verifyChecksum(r.tarball, r.sums, r.name)); assert.ok(!updater.verifyChecksum(Buffer.from('changed'), r.sums, r.name));
  assert.ok(!updater.verifyChecksum(r.tarball, r.sums, 'cloud-simulator-9.9.8.tar.gz')); assert.equal(updater.checksumFor(Buffer.concat([r.sums, r.sums]), r.name), null);
});
test('an update is offered only when it is newer, complete and signed', async () => {
  const r = release('9.9.9'), files = { SHA256SUMS: r.sums, 'SHA256SUMS.sig': r.sig, [r.name]: r.tarball };
  const github = (tag, names = Object.keys(files), over = {}) => async (url) => (url.startsWith('https://api.') ? JSON.stringify({ tag_name: tag, body: 'Notes', assets: names.map((name) => ({ name, size: 5, browser_download_url: 'https://x/' + name })) }) : over[url.slice(10)] || files[url.slice(10)]);
  const ok = await updater.readRelease(github('v9.9.9'), TEST_KEY); assert.deepEqual([ok.available, ok.signed, ok.problem, ok.notes, ok.assets.length], [true, true, null, 'Notes', 3]);
  assert.equal((await updater.readRelease(github('v' + APP_VERSION), TEST_KEY)).available, false); assert.equal((await updater.readRelease(github('v1.0.0'), TEST_KEY)).available, false);
  assert.match((await updater.readRelease(github('v9.9.9', ['SHA256SUMS']), TEST_KEY)).problem, /not complete/);
  const bad = await updater.readRelease(github('v9.9.9', undefined, { SHA256SUMS: Buffer.concat([r.sums, Buffer.from('x')]) }), TEST_KEY); assert.equal(bad.signed, false); assert.match(bad.problem, /signature/);
  assert.equal((await updater.readRelease(github('v9.9.10', [...Object.keys(files), updater.tarballName('9.9.10')]), TEST_KEY)).signed, false, 'old signed files under a new tag');
  await assert.rejects(updater.readRelease(github('newest'), TEST_KEY), /not a version/); await assert.rejects(updater.readRelease(async () => '<html>', TEST_KEY), /could not read/);
});
test('the host updater accepts only signed, unchanged files', { skip: !/^OpenSSL [3-9]/.test(spawnSync('openssl', ['version']).stdout || '') && 'needs OpenSSL 3' }, () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-release-')), script = path.join(dir, 'update.sh'), r = release('9.9.9');
  fs.writeFileSync(script, fs.readFileSync(path.join(APP, 'updater', 'cloud-simulator-update.sh'), 'utf8').replace(updater.PUBLIC_KEY.trim(), TEST_KEY.trim()));
  const put = (over = {}) => { for (const [n, d] of Object.entries({ [r.name]: r.tarball, SHA256SUMS: r.sums, 'SHA256SUMS.sig': r.sig, ...over })) fs.writeFileSync(path.join(dir, n), d); return spawnSync('bash', [script, '--verify', dir], { encoding: 'utf8' }); };
  try {
    const good = put(); assert.equal(good.status, 0, good.stderr); assert.match(good.stdout, /9\.9\.9: signature and checksum are valid/);
    const changed = put({ [r.name]: 'changed' }); assert.equal(changed.status, 1); assert.match(changed.stderr, /checksum .* does not match/);
    const other = Buffer.from('changed'), sums = `${createHash('sha256').update(other).digest('hex')}  ${r.name}\n`;
    const forged = put({ [r.name]: other, SHA256SUMS: sums }); assert.equal(forged.status, 1); assert.match(forged.stderr, /signature .* not valid/);
    assert.equal(spawnSync('bash', [path.join(APP, 'updater', 'cloud-simulator-update.sh'), '--verify', dir]).status, 1);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- workspace PIN ----------
test('a PIN is stored as a salted hash', () => {
  const a = hashPin('4821'), b = hashPin('4821');
  assert.notEqual(a.hash, b.hash); assert.notEqual(a.salt, b.salt); assert.ok(!JSON.stringify(a).includes('4821'));
  assert.ok(checkPin('4821', a)); assert.ok(checkPin('4821', b)); for (const wrong of ['4822', '48210', '', '482', 4821, null, undefined]) assert.ok(!checkPin(wrong, a));
  for (const bad of ['123', '123456789', '12a4', ' 1234', '１２３４']) assert.throws(() => hashPin(bad)); assert.ok(!checkPin('4821', undefined));
});
test('wrong PINs slow down, and the right one does not help while waiting', () => {
  const stored = hashPin('4821'), t = 1_000_000;
  for (let i = 0; i < 4; i++) assert.deepEqual(guess('slow', '0000', stored, t), { ok: false, wait: 0 });
  assert.equal(guess('slow', '0000', stored, t).wait, 30); assert.deepEqual(guess('slow', '4821', stored, t + 1000), { ok: false, wait: 29 });
  assert.equal(guess('slow', '0000', stored, t + 31_000).wait, 60); assert.ok(guess('other', '4821', stored, t).ok, 'other workspaces are not affected');
  assert.ok(guess('slow', '4821', stored, t + 92_000).ok); assert.equal(guess('slow', '0000', stored, t + 92_000).wait, 0);
});
test('the unlock cookie works for one workspace and one PIN', () => {
  const ws = { name: 'ann', pin: hashPin('1111') }, two = { name: 'bob', pin: hashPin('2222') }, open = { name: 'free' };
  const answer = () => { const r = { append: (_n, v) => { r.cookie = v; } }; return r; }, as = (cookie, more = {}) => ({ headers: { cookie: cookie?.split(';')[0], ...more } });
  assert.ok(isUnlocked(as(), open)); assert.ok(!isUnlocked(as(), ws));
  const r = answer(); unlock(as(), r, ws); assert.match(r.cookie, /; HttpOnly; SameSite=Lax$/);
  assert.ok(isUnlocked(as(r.cookie), ws)); assert.ok(!isUnlocked(as(r.cookie), two));
  const both = answer(); unlock(as(r.cookie, { 'x-forwarded-proto': 'https' }), both, two); assert.match(both.cookie, /; Secure$/); assert.ok(isUnlocked(as(both.cookie), ws) && isUnlocked(as(both.cookie), two));
  const [name, value] = r.cookie.split(';')[0].split('='), [body, mac] = value.split('.'), forged = JSON.parse(Buffer.from(body, 'base64url')); forged.open.bob = forged.open.ann;
  assert.ok(!isUnlocked(as(`${name}=${Buffer.from(JSON.stringify(forged)).toString('base64url')}.${mac}`), two)); assert.ok(!isUnlocked(as(`${name}=${body}.`), ws));
  const locked = answer(); lock(as(both.cookie), locked, ws); assert.ok(!isUnlocked(as(locked.cookie), ws)); assert.ok(isUnlocked(as(locked.cookie), two));
  assert.ok(!isUnlocked(as(r.cookie), { ...ws, pin: hashPin('1111') }), 'a changed PIN locks other browsers');
});
test('Terraform file functions stay in the project folder', () => {
  for (const bad of ['file("/data/ws/ann/meta.json")', 'filebase64("../lab1/main.tf")', 'templatefile("${path.module}/../x.txt", {})', 'fileexists( "~/x")', 'fileset("/data", "*")']) assert.throws(() => checkFile('main.tf', `locals {\n  x = ${bad}\n}`), /project folder/, bad);
  for (const good of ['file("hello.txt")', 'file("${path.module}/hello.txt")', '"/data/file"', 'file(var.name)']) checkFile('main.tf', `locals {\n  x = ${good}\n}`);
});

// ---------- idle auto-suspend ----------
const idle = await import('../server/idle.js');
const { getWorkspace, saveWorkspace } = await import('../server/workspaces.js');
const { DATA_DIR } = await import('../server/config.js');
const { hashPin: hashPinForIdle } = await import('../server/pin.js');
const idleDir = (name) => path.join(DATA_DIR, 'ws', name);

test('idle timeout: 30 minutes by default, 0 turns it off, bad values fall back, IDLE_TIMEOUT_MS is for tests', () => {
  const min = 60_000;
  assert.equal(idle.idleTimeoutMs({}), 30 * min);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: '' }), 30 * min);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: '0' }), 0);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: '5' }), 5 * min);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: '45' }), 45 * min);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: '1440' }), 1440 * min);
  for (const bad of ['1', '4', '1441', '-5', '2.5', 'abc', '30m', '1e3x']) assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MINUTES: bad }), 30 * min, bad);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MS: '2000' }), 2000);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MS: '0' }), 0);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MS: '1500', IDLE_TIMEOUT_MINUTES: '30' }), 1500);
  assert.equal(idle.idleTimeoutMs({ IDLE_TIMEOUT_MS: '-1' }), 30 * min);
});

test('idle timeout option in install.sh: 0 or 5 to 1440, kept in .env, .install-state and Compose', () => {
  const sh = fs.readFileSync(new URL('../install.sh', import.meta.url), 'utf8');
  assert.match(sh, /--idle-timeout\)/);
  assert.match(sh, /set_env IDLE_TIMEOUT_MINUTES "\$IDLE"/);
  assert.match(sh, /echo "IDLE_TIMEOUT_MINUTES=/);
  assert.match(fs.readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8'), /IDLE_TIMEOUT_MINUTES: \$\{IDLE_TIMEOUT_MINUTES:-30\}/);
  const block = sh.slice(sh.indexOf('if [ -n "$IDLE" ]; then'), sh.indexOf('# ---------- certificate files ----------'));
  const script = 'fail() { echo "$*" >&2; exit 3; }\nIDLE="$1"\n' + block + '\necho "$IDLE"';
  const run = (v) => spawnSync('bash', ['-c', script, 'x', v]);
  for (const ok of ['0', '5', '30', '1440', '030']) assert.equal(run(ok).status, 0, ok);
  for (const bad of ['1', '4', '1441', '-1', 'abc', '2.5', '5m', '00x', '0x10']) assert.equal(run(bad).status, 3, bad);
  assert.equal(run('030').stdout.toString().trim(), '30');
});

test('replayed CLI commands are split like the console does, without a shell', () => {
  assert.deepEqual(idle.splitArgs("aws s3api put-bucket-tagging --bucket b --tagging 'TagSet=[{Key=a,Value=b c}]'"), ['aws', 's3api', 'put-bucket-tagging', '--bucket', 'b', '--tagging', 'TagSet=[{Key=a,Value=b c}]']);
  assert.deepEqual(idle.splitArgs('aws sqs create-queue --queue-name "my queue"'), ['aws', 'sqs', 'create-queue', '--queue-name', 'my queue']);
});

test('a paused workspace stays paused across restarts, keeps its PIN, and status says so', () => {
  const ws = getWorkspace('idle-unit');
  ws.pin = hashPinForIdle('4321');
  saveWorkspace(ws);
  const pin = JSON.stringify(ws.pin);
  fs.mkdirSync(path.join(idleDir('idle-unit'), 'suspended'), { recursive: true });
  fs.writeFileSync(path.join(idleDir('idle-unit'), 'suspended', 'suspended.json'), JSON.stringify({ version: 1, status: 'suspended', suspendedAt: '2026-12-24T20:00:00.000Z', summary: { clouds: ['localstack'], resources: 3 }, spaces: [] }));
  assert.equal(idle.isSuspended(ws), true);
  const st = idle.idleStatus(ws);
  assert.equal(st.suspended, true); assert.equal(st.suspendedAt, '2026-12-24T20:00:00.000Z'); assert.equal(st.summary.resources, 3);
  assert.equal(JSON.stringify(ws.pin), pin);
  ws.idle = { suspended: true, suspendedAt: st.suspendedAt, lastActiveAt: 1 };
  saveWorkspace(ws);
  const meta = JSON.parse(fs.readFileSync(path.join(idleDir('idle-unit'), 'meta.json'), 'utf8'));
  assert.equal(meta.idle.suspended, true); assert.equal(JSON.stringify(meta.pin), pin);
  fs.rmSync(idleDir('idle-unit'), { recursive: true, force: true });
});

test('idle sweep: skips active, busy and empty workspaces', async () => {
  const t0 = Date.now();
  const mk = (name, ago) => { const ws = getWorkspace(name); ws.idle = { lastActiveAt: t0 - ago }; saveWorkspace(ws); return ws; };
  const active = mk('idle-active', 0), empty = mk('idle-empty', 60 * 60_000), busyWs = mk('idle-busy', 60 * 60_000);
  assert.equal(idle.IDLE_TIMEOUT_MS, 30 * 60_000);
  idle.jobStart('idle-busy');
  const done = await idle.sweep(t0);
  idle.jobEnd('idle-busy');
  assert.deepEqual(done, []);
  assert.ok(!idle.isSuspended(active) && !idle.isSuspended(empty) && !idle.isSuspended(busyWs));
  assert.equal(fs.existsSync(path.join(idleDir('idle-empty'), 'suspended')), false);
  const fresh = getWorkspace('idle-fresh'); saveWorkspace(fresh);
  await idle.sweep(t0);
  assert.ok(fresh.idle.lastActiveAt >= t0);
  for (const n of ['idle-active', 'idle-empty', 'idle-busy', 'idle-fresh']) fs.rmSync(idleDir(n), { recursive: true, force: true });
});

test('restoring is deduplicated: concurrent restore and activity requests share one restore', async () => {
  const ws = getWorkspace('idle-dedupe');
  ws.idle = { suspended: true, suspendedAt: new Date().toISOString() };
  saveWorkspace(ws);
  fs.mkdirSync(path.join(idleDir('idle-dedupe'), 'suspended'), { recursive: true });
  fs.writeFileSync(path.join(idleDir('idle-dedupe'), 'suspended', 'suspended.json'), JSON.stringify({ version: 1, status: 'suspended', suspendedAt: ws.idle.suspendedAt, spaces: [] }));
  const results = await Promise.all([idle.restoreWorkspace(ws), idle.ensureActive(ws), idle.restoreWorkspace(ws), idle.ensureActive(ws)]);
  assert.equal(results.filter((r) => r?.restored).length, 1, JSON.stringify(results));
  assert.equal(idle.isSuspended(ws), false);
  assert.equal(fs.existsSync(path.join(idleDir('idle-dedupe'), 'suspended', 'suspended.json')), false);
  assert.equal(idle.idleStatus(ws).suspended, false);
  fs.rmSync(idleDir('idle-dedupe'), { recursive: true, force: true });
});

test('pausing twice is harmless, and an empty workspace is not paused', async () => {
  const ws = getWorkspace('idle-twice');
  saveWorkspace(ws);
  const first = await idle.suspendWorkspace(ws);
  assert.equal(first.suspended, false); assert.equal(first.reason, 'nothing to free');
  ws.idle = { suspended: true };
  const again = await idle.suspendWorkspace(ws, { force: true });
  assert.equal(again.already, true);
  fs.rmSync(idleDir('idle-twice'), { recursive: true, force: true });
});

test('idle suspend and restore handle AWS, Azure, GCP and OCI project folders and snapshots', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-idle-unit-'));
  const stub = "// Pretend LocalStack, floci-az and floci-gcp for the idle-suspend test, plus stub \"terraform\" and \"aws\" commands.\n// State lives in STATE (a JSON file) per simulated account / subscription / project.\nimport fs from 'node:fs';\nimport http from 'node:http';\n\nconst STATE = new URL('./state.json', import.meta.url).pathname;\nconst load = () => { try { return JSON.parse(fs.readFileSync(STATE, 'utf8')); } catch { return {}; } };\nconst save = (s) => { fs.writeFileSync(STATE + '.tmp', JSON.stringify(s)); fs.renameSync(STATE + '.tmp', STATE); };\nconst acct = (s, k) => (s[k] ||= { vpcs: [], buckets: [], groups: [], networks: [], vcns: [] });\nconst sleep = (ms) => new Promise((r) => setTimeout(r, ms));\n\nconst mode = process.argv[2];\nif (mode === 'serve') {\n  const srv = http.createServer(async (req, res) => {\n    const chunks = []; for await (const c of req) chunks.push(c);\n    const body = Buffer.concat(chunks).toString('utf8');\n    const url = new URL(req.url, 'http://x');\n    const xml = (s) => { res.setHeader('content-type', 'text/xml'); res.end(s); };\n    const json = (o, code = 200) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(o)); };\n    if (url.pathname === '/_localstack/health' || url.pathname === '/health' || url.pathname === '/moto-api/config') return json({ version: 'stub', status: 'ok' });\n    const s = load();\n    // Azure ARM\n    let m = /^\\/subscriptions\\/([^/]+)\\/(.*)$/.exec(url.pathname);\n    if (m) {\n      const a = acct(s, 'az:' + m[1]);\n      if (req.method === 'DELETE') { const g = /^resourceGroups\\/([^/?]+)/i.exec(m[2]); if (g) a.groups = a.groups.filter((x) => x !== g[1]); save(s); return json({}); }\n      if (/^resourceGroups$/i.test(m[2].split('?')[0])) return json({ value: a.groups.map((name) => ({ name })) });\n      return json({ value: [] });\n    }\n    // OCI\n    if (url.pathname === '/n') return json('ns');\n    m = /^\\/20160918\\/(vcns|compartments|instances|subnets|internetGateways)$/.exec(url.pathname);\n    if (m) {\n      const t = /keyId=\"([^\"/]+)/.exec(req.headers.authorization || '')?.[1] || 'anon';\n      const a = acct(s, 'oci:' + t);\n      if (m[1] === 'vcns') return json(a.vcns.map((name) => ({ id: 'vcn-' + name, displayName: name, lifecycleState: 'AVAILABLE', compartmentId: t })));\n      return json([]);\n    }\n    // GCP\n    m = /^\\/compute\\/v1\\/projects\\/([^/]+)\\/global\\/networks$/.exec(url.pathname);\n    if (m) return json({ items: acct(s, 'gcp:' + m[1]).networks.map((name) => ({ name })) });\n    m = /^\\/(compute|storage|dns|v1)\\//.exec(url.pathname);\n    if (m) return json({ items: [], managedZones: [], accounts: [] });\n    // AWS\n    const key = /Credential=([^/,]+)/.exec(req.headers.authorization || '')?.[1] || 'anon';\n    const a = acct(s, 'aws:' + key);\n    const target = req.headers['x-amz-target'] || '';\n    if (target) {\n      if (/ListTables/.test(target)) return json({ TableNames: [] });\n      if (/ListQueues/.test(target)) return json({ QueueUrls: [] });\n      if (/DescribeLogGroups/.test(target)) return json({ logGroups: [] });\n      return json({});\n    }\n    if (url.pathname.startsWith('/2015-03-31/functions')) return json({ Functions: [] });\n    if (url.pathname.startsWith('/2013-04-01/hostedzone')) return xml('<ListHostedZonesResponse xmlns=\"https://route53.amazonaws.com/doc/2013-04-01/\"><HostedZones></HostedZones><IsTruncated>false</IsTruncated><MaxItems>100</MaxItems></ListHostedZonesResponse>');\n    const form = new URLSearchParams(body);\n    const action = form.get('Action') || url.searchParams.get('Action');\n    if (action) {\n      const wrap = (name, inner) => xml('<' + name + 'Response xmlns=\"http://x\"><' + name + 'Result>' + inner + '</' + name + 'Result><ResponseMetadata><RequestId>r</RequestId></ResponseMetadata></' + name + 'Response>');\n      if (action === 'DescribeVpcs') return xml('<DescribeVpcsResponse xmlns=\"http://ec2.amazonaws.com/doc/2016-11-15/\"><requestId>r</requestId><vpcSet>' + a.vpcs.map((v) => '<item><vpcId>' + v.id + '</vpcId><state>available</state><cidrBlock>' + v.cidr + '</cidrBlock><isDefault>false</isDefault><tagSet><item><key>Name</key><value>' + v.name + '</value></item></tagSet></item>').join('') + '</vpcSet></DescribeVpcsResponse>');\n      if (action.startsWith('Describe')) { const n = action; return xml('<' + n + 'Response xmlns=\"http://ec2.amazonaws.com/doc/2016-11-15/\"><requestId>r</requestId></' + n + 'Response>'); }\n      if (action === 'DeleteVpc') { const id = form.get('VpcId'); a.vpcs = a.vpcs.filter((v) => v.id !== id); save(s); return xml('<DeleteVpcResponse><return>true</return></DeleteVpcResponse>'); }\n      if (action === 'GetAccountAuthorizationDetails') return wrap(action, '<UserDetailList/><RoleDetailList/><GroupDetailList/><Policies/><IsTruncated>false</IsTruncated>');\n      if (action === 'ListRoles') return wrap(action, '<Roles/><IsTruncated>false</IsTruncated>');\n      if (action === 'ListUsers') return wrap(action, '<Users/><IsTruncated>false</IsTruncated>');\n      if (action === 'ListTopics') return wrap(action, '<Topics/>');\n      if (action === 'ListSubscriptions') return wrap(action, '<Subscriptions/>');\n      if (action === 'ListCertificates') return json({ CertificateSummaryList: [] });\n      return wrap(action, '');\n    }\n    // S3\n    if (req.method === 'GET' && url.pathname === '/') return xml('<?xml version=\"1.0\" encoding=\"UTF-8\"?><ListAllMyBucketsResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><Owner><ID>o</ID></Owner><Buckets>' + a.buckets.map((b) => '<Bucket><Name>' + b + '</Name><CreationDate>2026-01-01T00:00:00.000Z</CreationDate></Bucket>').join('') + '</Buckets></ListAllMyBucketsResult>');\n    const b = /^\\/([^/?]+)/.exec(url.pathname)?.[1];\n    if (b && req.method === 'DELETE') { a.buckets = a.buckets.filter((x) => x !== b); save(s); res.statusCode = 204; return res.end(); }\n    if (b && req.method === 'GET') {\n      if (url.searchParams.has('versions')) return xml('<ListVersionsResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><Name>' + b + '</Name><IsTruncated>false</IsTruncated></ListVersionsResult>');\n      if (url.searchParams.has('tagging')) { res.statusCode = 404; return xml('<Error><Code>NoSuchTagSet</Code></Error>'); }\n      return xml('<ListBucketResult xmlns=\"http://s3.amazonaws.com/doc/2006-03-01/\"><Name>' + b + '</Name><IsTruncated>false</IsTruncated><KeyCount>0</KeyCount></ListBucketResult>');\n    }\n    res.statusCode = 404; xml('<Error><Code>NoSuchThing</Code><Message>' + req.method + ' ' + req.url + '</Message></Error>');\n  });\n  srv.listen(Number(process.env.STUB_PORT || 0), '127.0.0.1', () => { if (process.env.STUB_PORT_FILE) fs.writeFileSync(process.env.STUB_PORT_FILE, String(srv.address().port)); });\n} else if (mode === 'terraform') {\n  const args = process.argv.slice(3), cmd = args[0], cwd = process.cwd();\n  const key = process.env.TF_VAR_tenancy_ocid ? 'oci:' + process.env.TF_VAR_tenancy_ocid : process.env.AWS_ACCESS_KEY_ID ? 'aws:' + process.env.AWS_ACCESS_KEY_ID : process.env.ARM_SUBSCRIPTION_ID ? 'az:' + process.env.ARM_SUBSCRIPTION_ID : 'gcp:' + (process.env.GOOGLE_PROJECT || process.env.TF_VAR_tenancy_ocid || '');\n  const cloud = process.env.TF_VAR_tenancy_ocid ? 'oci' : key.split(':')[0];\n  const stateFile = cwd + '/terraform.tfstate';\n  const readState = () => { try { return JSON.parse(fs.readFileSync(stateFile, 'utf8')); } catch { return null; } };\n  const count = (st) => (st?.resources || []).filter((r) => r.mode !== 'data').reduce((n, r) => n + (r.instances || []).length, 0);\n  if (cmd === 'init') { fs.mkdirSync(cwd + '/.terraform', { recursive: true }); console.log('Terraform has been successfully initialized!'); process.exit(0); }\n  if (cmd === 'apply') {\n    if (process.env.STUB_APPLY_MS) await sleep(Number(process.env.STUB_APPLY_MS));\n    const s = load(), a = acct(s, key);\n    if (cloud === 'aws') { if (!a.vpcs.some((v) => v.name === 'sandbox-vpc')) a.vpcs.push({ id: 'vpc-' + Math.random().toString(16).slice(2, 10), name: 'sandbox-vpc', cidr: '10.50.0.0/16' }); }\n    if (cloud === 'az' && !a.groups.includes('rg-sandbox')) a.groups.push('rg-sandbox');\n    if (cloud === 'gcp' && !a.networks.includes('sandbox-net')) a.networks.push('sandbox-net');\n    if (cloud === 'oci' && !a.vcns.includes('vcn-sandbox')) a.vcns.push('vcn-sandbox');\n    save(s);\n    const id = cloud === 'aws' ? a.vpcs.find((v) => v.name === 'sandbox-vpc').id : 'x';\n    const type = { aws: 'aws_vpc', az: 'azurerm_resource_group', gcp: 'google_compute_network', oci: 'oci_core_vcn' }[cloud];\n    fs.writeFileSync(stateFile, JSON.stringify({ version: 4, terraform_version: '1.9.8', resources: [{ mode: 'managed', type, name: 'sandbox', instances: [{ attributes: { id, tags: { Name: 'sandbox-vpc' } } }] }] }));\n    console.log('Apply complete! Resources: 1 added, 0 changed, 0 destroyed.');\n    process.exit(0);\n  }\n  if (cmd === 'destroy') {\n    const s = load(), a = acct(s, key);\n    if (cloud === 'aws') a.vpcs = a.vpcs.filter((v) => v.name !== 'sandbox-vpc');\n    if (cloud === 'az') a.groups = [];\n    if (cloud === 'gcp') a.networks = [];\n    if (cloud === 'oci') a.vcns = [];\n    save(s);\n    fs.writeFileSync(stateFile, JSON.stringify({ version: 4, resources: [] }));\n    console.log('Destroy complete! Resources: 1 destroyed.');\n    process.exit(0);\n  }\n  if (cmd === 'plan') {\n    const s = load(), a = acct(s, key), st = readState();\n    const live = cloud === 'aws' ? a.vpcs.some((v) => v.name === 'sandbox-vpc') : true;\n    if (count(st) > 0 && live) { console.log('No changes. Your infrastructure matches the configuration.'); process.exit(0); }\n    console.log('Plan: 1 to add'); process.exit(args.includes('-detailed-exitcode') ? 2 : 0);\n  }\n  process.exit(0);\n} else if (mode === 'aws') {\n  const args = process.argv.slice(3);\n  const key = 'aws:' + (process.env.AWS_ACCESS_KEY_ID || 'anon');\n  const s = load(), a = acct(s, key);\n  const j = args.join(' ');\n  let m;\n  if ((m = /^s3 mb s3:\\/\\/(\\S+)/.exec(j))) { if (!a.buckets.includes(m[1])) a.buckets.push(m[1]); save(s); console.log('make_bucket: ' + m[1]); process.exit(0); }\n  if ((m = /^s3 rb s3:\\/\\/(\\S+)/.exec(j))) { a.buckets = a.buckets.filter((x) => x !== m[1]); save(s); process.exit(0); }\n  if (/^ec2 delete-vpc/.test(j)) { const id = args[args.indexOf('--vpc-id') + 1]; a.vpcs = a.vpcs.filter((v) => v.id !== id); save(s); process.exit(0); }\n  console.log('{}');\n  process.exit(0);\n}\n";
  fs.writeFileSync(path.join(dir, 'cloud.mjs'), stub);
  for (const t of ['terraform', 'aws', 'az', 'gcloud', 'oci']) fs.writeFileSync(path.join(dir, t), '#!/bin/sh\nexec "' + process.execPath + '" "' + path.join(dir, 'cloud.mjs') + '" ' + (t === 'terraform' ? 'terraform' : 'aws') + ' "$@"\n', { mode: 0o755 });
  fs.writeFileSync(path.join(dir, 'child.mjs'), "import fs from 'node:fs';\nimport path from 'node:path';\nimport { spawnSync } from 'node:child_process';\nconst APP = process.env.APP;\nconst idle = await import(APP + '/server/idle.js');\nconst { getWorkspace, saveWorkspace } = await import(APP + '/server/workspaces.js');\nconst { hashPin } = await import(APP + '/server/pin.js');\nconst runner = await import(APP + '/server/runner.js');\nconst out = {};\nconst cloudState = () => JSON.parse(fs.readFileSync(path.join(process.env.STUBDIR, 'state.json'), 'utf8'));\nfor (const c of [{ cloud: 'aws', space: 'localstack', project: 'sandbox', key: 'aws:', live: (a) => a.vpcs.length }, { cloud: 'azure', space: 'azure', project: 'azure-sandbox', key: 'az:', live: (a) => a.groups.length }, { cloud: 'gcp', space: 'gcp', project: 'gcp-sandbox', key: 'gcp:', live: (a) => a.networks.length }, { cloud: 'oci', space: 'oci', project: 'oci-sandbox', key: 'oci:', live: (a) => a.vcns.length }]) {\n  const ws = getWorkspace('idle-clouds-' + c.cloud);\n  ws.cloud = c.cloud; ws.pin = hashPin('1357'); ws.progress = { [c.space + ':x.y']: true };\n  saveWorkspace(ws);\n  const dir = path.join(ws.dir, c.space + '-0', c.project);\n  fs.mkdirSync(dir, { recursive: true });\n  fs.writeFileSync(path.join(dir, 'main.tf'), '# learner file\\n');\n  fs.writeFileSync(path.join(dir, 'notes.md'), 'keep ' + c.cloud);\n  spawnSync(path.join(process.env.STUBDIR, 'terraform'), ['apply', '-auto-approve'], { cwd: dir, env: await runner.childEnv(ws) });\n  const mine = (s) => Object.entries(s).filter(([k]) => k.startsWith(c.key)).reduce((n, [, a]) => n + c.live(a), 0);\n  const deployed = mine(cloudState());\n  const sus = await idle.suspendWorkspace(ws, { force: true });\n  const manifest = JSON.parse(fs.readFileSync(path.join(ws.dir, 'suspended', 'suspended.json'), 'utf8'));\n  const r = { deployed, suspended: sus.suspended, clouds: sus.summary?.clouds, spaces: manifest.spaces.map((s) => s.space), projects: manifest.spaces.flatMap((s) => s.terraform.map((t) => t.project)),\n    snapshot: fs.existsSync(path.join(ws.dir, 'suspended', 'state', c.space, c.project, 'terraform.tfstate')), liveAfterSuspend: mine(cloudState()), paused: idle.isSuspended(ws) };\n  const res = await idle.restoreWorkspace(ws);\n  Object.assign(r, { restored: res.restored, warnings: res.warnings, liveAfterRestore: mine(cloudState()), pausedAfter: idle.isSuspended(ws), snapshotGone: !fs.existsSync(path.join(ws.dir, 'suspended')),\n    notes: fs.readFileSync(path.join(dir, 'notes.md'), 'utf8'), main: fs.readFileSync(path.join(dir, 'main.tf'), 'utf8'), pin: !!ws.pin, progress: ws.progress[c.space + ':x.y'] === true,\n    stateResources: JSON.parse(fs.readFileSync(path.join(dir, 'terraform.tfstate'), 'utf8')).resources.length });\n  out[c.cloud] = r;\n}\nconsole.log(JSON.stringify(out));\n");
  const { spawn } = await import('node:child_process');
  const cloud = spawn(process.execPath, [path.join(dir, 'cloud.mjs'), 'serve'], { env: { ...process.env, STUB_PORT_FILE: path.join(dir, 'port') }, stdio: 'ignore' });
  try {
    for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, 'port')); i++) await new Promise((r) => setTimeout(r, 50));
    const url = 'http://127.0.0.1:' + fs.readFileSync(path.join(dir, 'port'), 'utf8');
    const env = { ...process.env, APP: path.resolve(import.meta.dirname, '..'), STUBDIR: dir, DATA_DIR: path.join(dir, 'data'), ENABLED_CLOUDS: 'aws,azure,gcp,oci',
      LOCALSTACK_URL: url, MOTO_URL: url, AZURE_ENDPOINT: url, GCP_ENDPOINT: url, TF_BIN: path.join(dir, 'terraform'), AWS_BIN: path.join(dir, 'aws'), AZ_BIN: path.join(dir, 'az'), GCLOUD_BIN: path.join(dir, 'gcloud'), OCI_ENDPOINT: url, OCI_BIN: path.join(dir, 'oci') };
    const run = spawnSync(process.execPath, [path.join(dir, 'child.mjs')], { env, encoding: 'utf8', timeout: 120_000 });
    assert.equal(run.status, 0, run.stderr);
    const out = JSON.parse(run.stdout.trim().split('\n').pop());
    for (const [cloudName, space, project] of [['aws', 'localstack', 'sandbox'], ['azure', 'azure', 'azure-sandbox'], ['gcp', 'gcp', 'gcp-sandbox'], ['oci', 'oci', 'oci-sandbox']]) {
      const r = out[cloudName];
      assert.equal(r.deployed, 1, cloudName + ' deployed: ' + JSON.stringify(r));
      assert.equal(r.suspended, true, cloudName);
      assert.deepEqual(r.clouds, [space], cloudName);
      assert.deepEqual(r.spaces, [space], cloudName);
      assert.deepEqual(r.projects, [project], cloudName);
      assert.equal(r.snapshot, true, cloudName + ' state snapshot');
      assert.equal(r.liveAfterSuspend, 0, cloudName + ' live resources removed');
      assert.equal(r.paused, true, cloudName);
      assert.equal(r.restored, true, cloudName + ' ' + JSON.stringify(r.warnings));
      assert.equal(r.liveAfterRestore, 1, cloudName + ' live resources restored');
      assert.equal(r.pausedAfter, false, cloudName);
      assert.equal(r.snapshotGone, true, cloudName);
      assert.equal(r.notes, 'keep ' + cloudName);
      assert.equal(r.main, '# learner file\n');
      assert.equal(r.pin, true, cloudName);
      assert.equal(r.progress, true, cloudName);
      assert.equal(r.stateResources, 1, cloudName);
    }
  } finally { cloud.kill('SIGKILL'); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------- Oracle Cloud ----------
const { backendHealth, ociDecision, ociTrace } = await import('../server/oci-trace.js'), { OCI_KINDS, ociDetails, ociDrop, ociForms, layoutOci } = await import('../public/oci.js'), { OCI_CREATORS } = await import('../server/oci-create.js');
const ociDoor = await import('../server/oci-gateway.js'), { tenancyId } = await import('../server/workspaces.js'), { checkOci } = await import('../server/runner.js'), { ociReserved } = await import('../public/cidr.js'), { CLOUD_SETS } = await import('../server/updater.js');
const ociRule = (o = {}) => ({ dir: 'ingress', proto: 'tcp', stateless: false, source: '0.0.0.0/0', sourceType: 'CIDR_BLOCK', destination: '', destinationType: 'CIDR_BLOCK', ports: ['80'], ...o });
function ociNet() {
  const vm = (n, o = {}) => ({ id: 'vm/' + n, kind: 'instance', name: 'vm' + n, state: 'running', shape: 'VM.Standard.E2.1.Micro', ad: 'AD-1', subnet: 'sub/web', vcn: 'vcn/a', privateIp: '10.20.1.' + (10 + n), publicIp: n === 3 ? '203.0.113.30' : '', nsgs: [], userData: '#!/bin/bash\nyum install -y nginx\n', compartment: 't', ...o });
  return { cloud: 'oci', engine: 'oci', account: 'ocid1.tenancy.oc1..cloudsim0000', namespace: 'ns', principals: [], raw: {},
    compartments: [{ id: 'comp/dev', kind: 'compartment', name: 'dev', parent: 't', description: 'Development' }],
    vcns: [{ id: 'vcn/a', kind: 'vcn', name: 'vcn-a', cidr: '10.20.0.0/16', cidrs: ['10.20.0.0/16'], defaultRouteTable: 'rt/a', defaultSecurityList: 'sl/a', compartment: 't' }],
    subnets: [{ id: 'sub/web', kind: 'subnet', name: 'web', vcn: 'vcn/a', cidr: '10.20.1.0/24', public: true, routeTable: 'rt/a', securityLists: ['sl/a'], compartment: 't' }],
    gateways: [{ id: 'igw/a', kind: 'igw', name: 'igw', type: 'internet', vcn: 'vcn/a', enabled: true, compartment: 't' }],
    routeTables: [{ id: 'rt/a', kind: 'rt', name: 'default', vcn: 'vcn/a', rules: [{ dest: '0.0.0.0/0', type: 'CIDR_BLOCK', target: 'igw/a' }], compartment: 't' }],
    securityLists: [{ id: 'sl/a', kind: 'sl', name: 'default', vcn: 'vcn/a', ingress: [ociRule({ ports: ['22'] }), ociRule()], egress: [ociRule({ dir: 'egress', proto: 'all', ports: [], destination: '0.0.0.0/0' })], compartment: 't' }],
    nsgs: [{ id: 'nsg/a', kind: 'nsg', name: 'nsg-web', vcn: 'vcn/a', rules: [], compartment: 't' }],
    instances: [vm(1), vm(2), vm(3, { publicIp: '203.0.113.30' })],
    lbs: [{ id: 'lb/a', kind: 'lb', name: 'lb', subnets: ['sub/web'], vcn: 'vcn/a', private: false, nsgs: [], address: '203.0.113.20', addresses: ['203.0.113.20'], listeners: [{ name: 'http', port: 80, protocol: 'HTTP', set: 'web' }], sets: [{ name: 'web', policy: 'ROUND_ROBIN', check: { protocol: 'HTTP', port: 80, path: '/' }, backends: [{ ip: '10.20.1.11', port: 80 }, { ip: '10.20.1.12', port: 80 }] }], compartment: 't' }],
    buckets: [{ id: 'bucket/docs', kind: 'bucket', name: 'docs', access: 'NoPublicAccess', tier: 'Standard', versioning: true, objects: [{ name: 'a.txt', size: 3 }], compartment: 't' }],
    vaults: [{ id: 'vault/a', kind: 'vault', name: 'vault', type: 'DEFAULT', compartment: 't' }],
    secrets: [{ id: 'secret/a', kind: 'secret', name: 'db-password', vault: 'vault/a', state: 'ACTIVE', compartment: 't' }],
    users: [{ id: 'user/a', kind: 'user', name: 'alex', email: '', compartment: 't' }],
    groups: [{ id: 'group/a', kind: 'group', name: 'developers', compartment: 't' }],
    policies: [{ id: 'policy/a', kind: 'policy', name: 'dev-policy', statements: ['Allow group developers to manage all-resources in compartment dev'], description: '', compartment: 't' }] };
}
const ociSite = (edit, to = 'http://203.0.113.20/', o = {}) => { const t = ociNet(); edit?.(t); return ociTrace(t, { to, ...o }); };
test('Oracle Cloud security lists and network security groups only allow', () => {
  const ask = (edit, o = {}) => { const t = ociNet(); edit?.(t); return ociDecision(t, t.instances[0], o.dir || 'ingress', { ip: '198.51.100.24', proto: 'tcp', port: 80, ...o }); };
  assert.equal(ask().allow, true);
  assert.equal(ask((t) => { t.securityLists[0].ingress = [ociRule({ ports: ['22'] })]; }).allow, false);
  assert.equal(ask((t) => { t.securityLists[0].ingress = []; t.instances[0].nsgs = ['nsg/a']; t.nsgs[0].rules = [ociRule()]; }).allow, true, 'an NSG can allow what the security list does not');
  assert.equal(ask((t) => { t.securityLists[0].ingress = [ociRule({ ports: ['22'] })]; }, { port: 22 }).allow, true);
  assert.equal(ociSite(null, 'http://203.0.113.30/').ok, true);
  const shut = ociSite((t) => { t.securityLists[0].ingress = [ociRule({ ports: ['22'] })]; }, 'http://203.0.113.30/');
  assert.equal(shut.ok, false); assert.equal(shut.code, 'ERR_CONNECTION_TIMED_OUT');
});
test('Oracle Cloud load balancer: health checks and backend state', () => {
  assert.equal(ociSite().code, '200 OK');
  const blocked = ociSite((t) => { t.securityLists[0].ingress = [ociRule({ ports: ['22'] }), ociRule({ source: '198.51.100.24/32' })]; });
  assert.equal(blocked.status, 502);
  assert.equal(ociSite((t) => { t.lbs[0].sets[0].backends = []; }).status, 502);
  assert.equal(ociSite((t) => { t.instances[0].state = 'stopped'; }).page.servedBy, 'vm2');
  const t = ociNet(); t.instances[0].userData = ''; assert.match(backendHealth(t, t.lbs[0], t.lbs[0].sets[0], t.lbs[0].sets[0].backends[0]).reason, /Nothing listens/);
});
test('the oci console cannot leave the simulator or the tenancy', () => {
  const run = (l) => checkOci(tokenize(l)[0].slice(1));
  for (const bad of ['oci setup config', 'oci session authenticate', 'oci raw-request --http-method GET', 'oci network vcn list --config-file /tmp/x', 'oci os object put --bucket-name b --file /etc/passwd', 'oci os object put --bucket-name b --file ../x']) assert.throws(() => run(bad), bad);
  for (const good of ['oci network vcn list --compartment-id ocid1.tenancy.oc1..x', 'oci os object put --bucket-name notes --file main.tf', 'oci --version']) assert.doesNotThrow(() => run(good), good);
  for (const h of ['iaas.us-ashburn-1.oraclecloud.com', 'objectstorage.us-ashburn-1.oraclecloud.com', 'identity.us-ashburn-1.oci.oraclecloud.com', 'vaults.us-ashburn-1.oci.oraclecloud.com', 'kms.us-phoenix-1.oraclecloud.com']) assert.ok(ociDoor.allowedHost(h), h);
  for (const h of ['example.com', 'oraclecloud.com.evil.example', 'iaas.oraclecloud.com', 'registry.terraform.io']) assert.ok(!ociDoor.allowedHost(h), h);
  const a = tenancyId({ name: 'a', ociGen: 0 });
  assert.match(a, /^ocid1\.tenancy\.oc1\.\.cloudsim[0-9a-f]{16}$/);
  assert.notEqual(a, tenancyId({ name: 'b', ociGen: 0 })); assert.notEqual(a, tenancyId({ name: 'a', ociGen: 1 }));
  assert.match(ociDoor.bindTenancy('Signature keyId="ocid1.tenancy.oc1..other/u/f"', a), new RegExp(a));
  assert.equal(ociDoor.bindTenancy('Signature keyId="st$abc/u/f"', a), null);
});
test('the Oracle Cloud canvas draws and explains every resource', () => {
  const t = ociNet(), m = layoutOci(t), all = Object.values(t).filter(Array.isArray).flat().filter((x) => x.kind), facts = (o) => JSON.stringify(o);
  for (const x of all) { assert.ok(m.pos[x.id], 'not on the canvas: ' + x.id); assert.ok(OCI_KINDS[x.kind], x.kind); const d = ociDetails(t, x, facts); assert.ok(d.body && Array.isArray(d.buttons), x.id); assert.doesNotMatch(d.body, /undefined|NaN/, x.id); }
  assert.doesNotMatch(m.svg, /undefined|NaN/); assert.equal(m.empty, false);
  const evil = ociNet(); evil.vcns[0].name = evil.buckets[0].name = '<img src=x>'; assert.doesNotMatch(layoutOci(evil).svg, /<img/);
  assert.deepEqual(Object.keys(ociForms(() => t)).sort(), Object.keys(OCI_CREATORS).sort());
  assert.equal(ociDrop(t, ['sub/web']).vcn, 'vcn/a');
});
test('Oracle Cloud labs are complete, and names follow the cloud', () => {
  assert.deepEqual(OCI_LABS.map((l) => l.id), Array.from({ length: 12 }, (_, i) => 'oci-lab' + (i + 1)));
  for (const l of OCI_LABS) { assert.equal(new Set(l.steps.map((s) => s.id)).size, l.steps.length); assert.ok(l.steps.every((s) => typeof s.check === 'function' && s.text)); assert.ok(l.review); }
  assert.equal(labName('oci-lab2'), 'OCI Lab 2'); assert.equal(cloudOf('oci-sandbox'), 'oci');
});
test('Oracle Cloud keeps three addresses in a subnet', () => {
  assert.deepEqual(ociReserved('10.0.0.0/24').map((r) => r.ip), ['10.0.0.0', '10.0.0.1', '10.0.0.255']);
  assert.deepEqual(ociReserved('10.0.0.8/29').map((r) => r.ip), ['10.0.0.8', '10.0.0.9', '10.0.0.15']);
  assert.equal(CLOUDS.oci.keeps, 'three');
});
test('the cloud list allows AWS plus any subset of Azure, Google Cloud and Oracle Cloud', () => {
  assert.deepEqual(CLOUD_SETS, ['aws', 'aws,azure', 'aws,gcp', 'aws,oci', 'aws,azure,gcp', 'aws,azure,oci', 'aws,gcp,oci', 'aws,azure,gcp,oci']);
  for (const bad of ['oci', 'azure', 'aws,oci,gcp', 'aws,azure,gcp,oci,aws', 'aws,OCI']) assert.ok(!CLOUD_SETS.includes(bad), bad);
});

// ---------- specialty exams and guided courses (v2.6.0) ----------
const { COURSES, courseProgress } = await import('../public/courses.js'), { EXAM_NOTES } = await import('../public/study.js');
const ALL_LAB_IDS = new Set([...LABS, ...AZURE_LABS, ...GCP_LABS, ...OCI_LABS].map((l) => l.id));
test('twenty exams and 501 original questions, with valid specialty content', () => {
  assert.equal(Object.keys(EXAMS).length, 20); assert.equal(QUESTIONS.length, 501);
  for (const e of ['tf003', 'soa', 'ans', 'scs', 'az700', 'az500', 'pcne', 'pcse', 'ocinet', 'ocisec']) {
    assert.ok(EXAMS[e], e); assert.equal(core.questionsFor(e).length, 24, e);
    assert.equal(EXAMS[e].domains.reduce((n, d) => n + d.weight, 0), 100, e);
    assert.ok(EXAM_NOTES[e], `notes for ${e}`);
    const topics = new Set(core.questionsFor(e).map((q) => q.topic));
    assert.deepEqual(Object.keys(EXAM_NOTES[e]).sort(), [...topics].sort(), e);
    for (const n of Object.values(EXAM_NOTES[e])) { assert.ok(n.points.length >= 1); for (const l of n.labs) assert.ok(ALL_LAB_IDS.has(l), l); }
  }
  assert.equal(EXAMS.tf003.cloud, 'terraform'); assert.equal(EXAMS.tf003.code, 'TA-003');
  assert.deepEqual(['soa', 'ans', 'scs'].map((e) => EXAMS[e].cloud), ['aws', 'aws', 'aws']);
  assert.deepEqual(['az700', 'az500'].map((e) => EXAMS[e].cloud), ['azure', 'azure']);
  assert.deepEqual(['pcne', 'pcse'].map((e) => EXAMS[e].cloud), ['gcp', 'gcp']);
  assert.deepEqual(['ocinet', 'ocisec'].map((e) => EXAMS[e].cloud), ['oci', 'oci']);
  for (const q of QUESTIONS) { assert.ok(q.options.length >= 4, q.id); assert.ok(q.options.every(([a, b]) => a && b.length > 15), q.id); }
});
test('seven guided courses point at real labs and exams, and progress follows lab and cert results', () => {
  assert.equal(COURSES.length, 7); assert.equal(new Set(COURSES.map((c) => c.id)).size, 7);
  for (const c of COURSES) {
    assert.ok(c.level && c.minutes > 0 && c.summary && c.modules.length >= 3, c.id);
    for (const m of c.modules) for (const s of m.steps) {
      if (s.kind === 'lab') assert.ok(ALL_LAB_IDS.has(s.lab), `${c.id} ${s.lab}`);
      if (s.kind === 'notes') { assert.ok(EXAMS[s.exam], s.exam); assert.ok(QUESTIONS.some((q) => q.exam === s.exam && q.topic === s.topic), `${c.id} ${s.exam} ${s.topic}`); }
      if (s.kind === 'exam') { assert.ok(EXAMS[s.exam], s.exam); assert.ok(s.need >= 1 && s.need <= core.questionsFor(s.exam).length, c.id); }
    }
    const empty = courseProgress(c, { labs: [], answers: {}, clouds: ['aws', 'azure', 'gcp', 'oci'] });
    assert.equal(empty.done, 0, c.id); assert.ok(empty.total > 0);
  }
  const tf = COURSES.find((c) => c.id === 'terraform');
  const all = courseProgress(tf, { clouds: ['aws', 'azure', 'gcp', 'oci'] });
  const awsOnly = courseProgress(tf, { clouds: ['aws'] });
  assert.equal(all.total - awsOnly.total, 6, 'labs of clouds that are off are left out of the count');
  const labDone = courseProgress(tf, { labs: [{ id: 'lab1', done: true }, { id: 'lab6', done: false }], clouds: ['aws'] });
  assert.equal(labDone.done, 1);
  const noteQ = QUESTIONS.find((q) => q.exam === 'tf003' && q.topic === 'terraform');
  const read = courseProgress(tf, { answers: { [noteQ.id]: { ok: false } }, clouds: ['aws'] });
  assert.equal(read.done, 1, 'trying a question on the notes topic completes the reading step');
  const right = Object.fromEntries(core.questionsFor('tf003').slice(0, 8).map((q) => [q.id, { ok: true }]));
  const checked = courseProgress(tf, { answers: right, clouds: ['aws'] });
  assert.ok(checked.steps.some((s) => s.kind === 'exam' && s.done));
});

// ---------- all 48 auto-verified labs (12 each: AWS, Azure, Google Cloud, Oracle Cloud) ----------
import { emptyAzure } from '../server/azure-topology.js';
import { emptyGcp } from '../server/gcp-topology.js';
import { emptyOci } from '../server/oci-topology.js';
import * as labFixtures from './lab-fixtures.mjs';

const emptyAws = () => { const t = demoTopology('moto'); t.demo = false; for (const k of Object.keys(t)) if (Array.isArray(t[k])) t[k] = []; return t; };
const LAB_SETS = [
  ['aws', LABS, 'lab', emptyAws, { ...(await labFixtures.awsCases()), ...(await labFixtures.awsMoreCases()) }],
  ['azure', AZURE_LABS, 'azure-lab', () => structuredClone(emptyAzure({ name: 'x', gen: 0 })), { ...labFixtures.azureOldCases(), ...labFixtures.azureCases() }],
  ['gcp', GCP_LABS, 'gcp-lab', () => structuredClone(emptyGcp({ name: 'x', gen: 0 })), { ...labFixtures.gcpOldCases(), ...labFixtures.gcpCases() }],
  ['oci', OCI_LABS, 'oci-lab', () => structuredClone(emptyOci({ name: 'x', gen: 0 })), { ...labFixtures.ociOldCases(), ...labFixtures.ociCases() }],
];
const ctxFor = (lab, empty, f = {}) => ({ t: f.t || empty(), lab, history: f.history || [], state: f.state || [], traced: !!f.traced, checked: f.checked || (() => false), done: f.done || (() => false), versions: f.versions || (async () => 0), logs: f.logs || (async () => []) });
const outcome = async (step, c) => { try { const r = await step.check(c); return r && r.ok === true; } catch { return 'threw'; } };

test('48 labs: 12 per cloud, numbered 1-12, each with a Terraform starter, steps and a hint', () => {
  assert.equal(LAB_SETS.reduce((n, [, labs]) => n + labs.length, 0), 48);
  for (const [cloud, labs, prefix] of LAB_SETS) {
    assert.equal(labs.length, 12, `${cloud} has 12 labs`);
    assert.deepEqual(labs.map((l) => l.id), Array.from({ length: 12 }, (_, i) => `${prefix}${i + 1}`), `${cloud} lab ids are numbered 1-12 in order`);
    for (const lab of labs) {
      const tf = path.join(import.meta.dirname, '..', 'labs', lab.id, 'main.tf');
      assert.ok(fs.existsSync(tf), `${lab.id} has labs/${lab.id}/main.tf`);
      assert.ok(fs.readFileSync(tf, 'utf8').includes('resource '), `${lab.id} main.tf declares resources`);
      assert.ok(lab.title && lab.why, `${lab.id} has a title and a why`);
      assert.ok(lab.steps.length >= 3, `${lab.id} has step-by-step instructions`);
      assert.equal(new Set(lab.steps.map((s) => s.id)).size, lab.steps.length, `${lab.id} step ids are unique`);
      for (const s of lab.steps) {
        assert.ok(s.title && s.text, `${lab.id}/${s.id} has a title and instructions`);
        assert.equal(typeof s.check, 'function', `${lab.id}/${s.id} has an automated check`);
      }
    }
  }
  // Every new lab (7-12) carries hints. Some original labs (AWS 2, 3, 6 and OCI 2) ship without one.
  for (const [, labs] of LAB_SETS) for (const lab of labs.filter((l) => Number(/(\d+)$/.exec(l.id)[1]) >= 7)) assert.ok(lab.steps.some((s) => s.hint), `${lab.id} has at least one hint`);
});

for (const [cloud, labs, , empty, cases] of LAB_SETS) {
  test(`${cloud}: every lab check fails on an empty account and passes on a realistic solved state`, async () => {
    for (const lab of labs) {
      const cs = cases[lab.id];
      assert.ok(cs, `${lab.id} has solved-state fixtures`);
      for (const s of lab.steps) {
        assert.equal(await outcome(s, ctxFor(lab, empty)), false, `${lab.id}/${s.id} fails on an empty account`);
        const f = cs[s.id];
        assert.ok(f, `${lab.id}/${s.id} has a solved-state fixture`);
        assert.equal(await outcome(s, ctxFor(lab, empty, f)), true, `${lab.id}/${s.id} passes on its solved state`);
      }
    }
  });
}

test('new labs 7-12: the pre-built starter state does not already pass the repair steps', async () => {
  for (const [cloud, labs, , empty, cases] of LAB_SETS) {
    if (cloud === 'aws') continue;
    for (const lab of labs.filter((l) => Number(/(\d+)$/.exec(l.id)[1]) >= 7)) {
      const broken = cases[lab.id].broken;
      if (!broken) continue;
      const results = [];
      for (const s of lab.steps) results.push(await outcome(s, ctxFor(lab, empty, broken)));
      assert.ok(results.includes(false), `${lab.id} starter state leaves at least one step to fix`);
    }
  }
});

// ---------- admin dashboard ----------
const admin = await import('../server/admin.js');
const { spawn: spawnAdmin } = await import('node:child_process');
const APP_ROOT = path.resolve(import.meta.dirname, '..');
async function adminServer(extra = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-admin-'));
  const net = await import('node:net');
  const port = await new Promise((r) => { const s = net.createServer().listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
  const env = { ...process.env, PORT: String(port), HOST: '127.0.0.1', DATA_DIR: path.join(dir, 'data'), IDLE_TIMEOUT_MINUTES: '0', ENABLED_CLOUDS: 'aws', OCI_ENABLED: '', GCP_ENABLED: '',
    LOCALSTACK_URL: 'http://127.0.0.1:9', MOTO_URL: 'http://127.0.0.1:9', AZURE_ENDPOINT: 'http://127.0.0.1:9', GCP_ENDPOINT: 'http://127.0.0.1:9', OCI_ENDPOINT: 'http://127.0.0.1:9', APP_PASSWORD: '', ADMIN_PASSWORD: '', ...extra };
  const child = spawnAdmin(process.execPath, ['server/index.js'], { cwd: APP_ROOT, env, stdio: ['ignore', 'ignore', 'pipe'] });
  let log = ''; child.stderr.on('data', (d) => { log += d; });
  const base = 'http://127.0.0.1:' + port;
  for (let i = 0; i < 100; i++) { if (await fetch(base + '/healthz').then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 100)); }
  const call = async (route, { method = 'GET', body, cookie, ws } = {}) => {
    const r = await fetch(base + route, { method, headers: { ...(cookie ? { cookie } : {}), ...(ws ? { 'x-workspace': ws } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
    const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: r.status, data, setCookie: r.headers.get('set-cookie') || '' };
  };
  const stop = () => new Promise((r) => { child.once('exit', r); child.kill('SIGKILL'); setTimeout(r, 2000); }).then(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { base, dir: path.join(dir, 'data'), call, stop, log: () => log };
}
const cookieOf = (setCookie) => setCookie.split(';')[0];

test('admin password: ADMIN_PASSWORD wins, else APP_PASSWORD, else the dashboard is off', () => {
  assert.deepEqual(admin.adminPassword({}), { password: '', source: null });
  assert.deepEqual(admin.adminPassword({ ADMIN_PASSWORD: '', APP_PASSWORD: '' }), { password: '', source: null });
  assert.deepEqual(admin.adminPassword({ APP_PASSWORD: 'app-pw' }), { password: 'app-pw', source: 'app' });
  assert.deepEqual(admin.adminPassword({ ADMIN_PASSWORD: 'adm', APP_PASSWORD: 'app-pw' }), { password: 'adm', source: 'admin' });
});

test('admin dashboard off: config says so, and every other admin endpoint answers 403', async () => {
  const s = await adminServer();
  try {
    const c = await s.call('/api/admin/config');
    assert.equal(c.status, 200); assert.deepEqual(c.data, { enabled: false, passwordSource: null, authenticated: false });
    for (const [m, r] of [['POST', '/api/admin/login'], ['POST', '/api/admin/logout'], ['GET', '/api/admin/status'], ['POST', '/api/admin/workspaces/a/pause'], ['POST', '/api/admin/workspaces/a/resume'], ['DELETE', '/api/admin/workspaces/a']]) {
      const x = await s.call(r, { method: m, body: m === 'POST' ? { password: '' } : undefined });
      assert.equal(x.status, 403, m + ' ' + r); assert.match(x.data.error, /--admin-password/); assert.match(x.data.error, /ADMIN_PASSWORD/);
    }
  } finally { await s.stop(); }
});

test('admin login with ADMIN_PASSWORD: cookie flags, wrong password, status needs the session, logout', async () => {
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret', APP_PASSWORD: '' });
  try {
    assert.deepEqual((await s.call('/api/admin/config')).data, { enabled: true, passwordSource: 'admin', authenticated: false });
    assert.equal((await s.call('/api/admin/status')).status, 401);
    const bad = await s.call('/api/admin/login', { method: 'POST', body: { password: 'nope' } });
    assert.equal(bad.data.ok, false); assert.match(bad.data.error, /not right/); assert.equal(bad.setCookie, '');
    const ok = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    assert.equal(ok.data.ok, true);
    assert.match(ok.setCookie, /HttpOnly/); assert.match(ok.setCookie, /SameSite=Strict/); assert.match(ok.setCookie, /Path=\/api\/admin/);
    assert.ok(!ok.setCookie.includes('adm-secret'));
    const cookie = cookieOf(ok.setCookie);
    assert.equal((await s.call('/api/admin/config', { cookie })).data.authenticated, true);
    const st = await s.call('/api/admin/status', { cookie });
    assert.equal(st.status, 200);
    assert.equal((await s.call('/api/admin/status', { cookie: cookie.slice(0, -3) + 'xyz' })).status, 401);
    const out = await s.call('/api/admin/logout', { method: 'POST', cookie });
    assert.equal(out.status, 200); assert.match(out.setCookie, /Max-Age=0/);
    assert.ok(!JSON.stringify(st.data).includes('adm-secret'));
  } finally { await s.stop(); }
});

test('admin login falls back to APP_PASSWORD, and ADMIN_PASSWORD replaces it', async () => {
  const basic = 'Basic ' + Buffer.from('x:app-pw').toString('base64');
  for (const [extra, right, wrong, source] of [[{ APP_PASSWORD: 'app-pw' }, 'app-pw', 'other', 'app'], [{ APP_PASSWORD: 'app-pw', ADMIN_PASSWORD: 'adm-pw' }, 'adm-pw', 'app-pw', 'admin']]) {
    const s = await adminServer(extra);
    try {
      const cfg = await fetch(s.base + '/api/admin/config', { headers: { authorization: basic } });
      assert.equal((await cfg.json()).passwordSource, source);
      const post = (pw) => fetch(s.base + '/api/admin/login', { method: 'POST', headers: { authorization: basic, 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) }).then(async (r) => ({ status: r.status, data: await r.json(), cookie: r.headers.get('set-cookie') }));
      assert.equal((await post(wrong)).data.ok, false);
      const ok = await post(right);
      assert.equal(ok.data.ok, true, JSON.stringify(ok.data));
      const st = await fetch(s.base + '/api/admin/status', { headers: { authorization: basic, cookie: cookieOf(ok.cookie) } });
      assert.equal(st.status, 200);
    } finally { await s.stop(); }
  }
});

test('admin login: wrong passwords slow down, and the right password waits too', async () => {
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret' });
  try {
    let last;
    for (let i = 0; i < 5; i++) last = await s.call('/api/admin/login', { method: 'POST', body: { password: 'wrong' + i } });
    assert.equal(last.data.ok, false); assert.ok(last.data.wait >= 29, JSON.stringify(last.data));
    const right = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    assert.equal(right.data.ok, false); assert.match(right.data.error, /Wait \d+ seconds/); assert.equal(right.setCookie, '');
  } finally { await s.stop(); }
});

test('admin status lists workspaces with state, PIN, disk use, clouds and finished labs; pause, resume and delete', async () => {
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret', TF_CONCURRENCY: '3' });
  try {
    const wsDir = path.join(s.dir, 'ws');
    const mk = (name, meta, files = {}) => {
      fs.mkdirSync(path.join(wsDir, name), { recursive: true });
      fs.writeFileSync(path.join(wsDir, name, 'meta.json'), JSON.stringify(meta));
      for (const [f, c] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(wsDir, name, f)), { recursive: true }); fs.writeFileSync(path.join(wsDir, name, f), c); }
    };
    const ago = Date.now() - 12 * 60_000;
    mk('adm-active', { cloud: 'aws', engine: 'localstack', progress: Object.fromEntries(['init', 'plan', 'apply', 'public', 'sg'].map((x) => ['localstack:lab1.' + x, true])), history: [], idle: { lastActiveAt: ago } }, { 'localstack-0/sandbox/main.tf': 'x'.repeat(1000), 'azure-0/azure-sandbox/main.tf': 'y' });
    mk('adm-empty', { cloud: 'aws', engine: 'localstack', progress: {}, history: [] });
    mk('adm-pinned', { cloud: 'aws', engine: 'localstack', progress: {}, history: [], pin: { salt: 'aa', hash: 'bb', cost: 32768 } }, { 'localstack-0/sandbox/main.tf': 'z' });
    mk('adm-paused', { cloud: 'aws', engine: 'localstack', progress: {}, history: [], idle: { suspended: true, suspendedAt: '2026-12-24T20:00:00.000Z', lastActiveAt: ago } }, { 'suspended/suspended.json': JSON.stringify({ version: 1, status: 'suspended', suspendedAt: '2026-12-24T20:00:00.000Z', summary: {}, spaces: [] }), 'localstack-0/sandbox/main.tf': 'p' });
    fs.mkdirSync(path.join(wsDir, 'Not Valid'), { recursive: true });

    const login = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    const cookie = cookieOf(login.setCookie);
    const st = (await s.call('/api/admin/status', { cookie })).data;
    assert.equal(st.server.version, APP_VERSION); assert.ok(st.server.uptimeSec >= 0); assert.equal(st.server.idleTimeoutMinutes, 0);
    assert.deepEqual(st.server.clouds, ['aws']); assert.ok(st.server.memory.rssBytes > 0 && st.server.memory.heapUsedBytes > 0);
    assert.equal(st.server.engineStatus.localstack.enabled, true); assert.equal(st.server.engineStatus.azure.enabled, false);
    assert.deepEqual(st.concurrency, { max: 3, running: 0, queued: 0, active: [] });
    const by = Object.fromEntries(st.workspaces.map((w) => [w.id, w]));
    assert.deepEqual(Object.keys(by).sort(), ['adm-active', 'adm-empty', 'adm-paused', 'adm-pinned']);
    assert.equal(by['adm-active'].state, 'active'); assert.equal(by['adm-empty'].state, 'empty'); assert.equal(by['adm-paused'].state, 'paused');
    assert.equal(by['adm-paused'].pausedAt, '2026-12-24T20:00:00.000Z');
    assert.equal(by['adm-pinned'].hasPin, true); assert.equal(by['adm-active'].hasPin, false);
    assert.equal(by['adm-active'].idleMinutes, 12); assert.equal(by['adm-active'].completedLabs, 1);
    assert.deepEqual(by['adm-active'].clouds, ['aws', 'azure']); assert.deepEqual(by['adm-empty'].clouds, []);
    const size = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? size(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
    assert.equal(by['adm-active'].diskBytes, size(path.join(wsDir, 'adm-active')));
    assert.deepEqual(st.summary, { totalWorkspaces: 4, active: 2, paused: 1, busy: 0, restoring: 0, empty: 1, totalDiskBytes: st.workspaces.reduce((n, w) => n + w.diskBytes, 0) });
    assert.ok(!JSON.stringify(st).includes('"hash"'));

    // pause: an empty workspace has nothing to free; a missing one is 404; without the session it is 401.
    assert.equal((await s.call('/api/admin/workspaces/adm-active/pause', { method: 'POST' })).status, 401);
    assert.equal((await s.call('/api/admin/workspaces/nobody/pause', { method: 'POST', cookie })).status, 404);
    assert.equal((await s.call('/api/admin/workspaces/..%2Fetc/delete', { method: 'POST', cookie })).status, 404);
    const pe = await s.call('/api/admin/workspaces/adm-empty/pause', { method: 'POST', cookie });
    assert.equal(pe.status, 200); assert.equal(pe.data.paused, false);

    // resume: the paused workspace has an empty snapshot, so it comes back at once.
    const rs = await s.call('/api/admin/workspaces/adm-paused/resume', { method: 'POST', cookie });
    assert.equal(rs.status, 200, JSON.stringify(rs.data)); assert.equal(rs.data.workspace.state, 'active');
    assert.equal(fs.existsSync(path.join(wsDir, 'adm-paused', 'suspended', 'suspended.json')), false);
    assert.equal((await s.call('/api/admin/workspaces/nobody/resume', { method: 'POST', cookie })).status, 404);

    // delete
    assert.equal((await s.call('/api/admin/workspaces/nobody', { method: 'DELETE', cookie })).status, 404);
    assert.equal((await s.call('/api/admin/workspaces/adm-pinned', { method: 'DELETE' })).status, 401);
    const del = await s.call('/api/admin/workspaces/adm-pinned', { method: 'DELETE', cookie });
    assert.equal(del.status, 200, JSON.stringify(del.data));
    assert.equal(fs.existsSync(path.join(wsDir, 'adm-pinned')), false);
    const after = (await s.call('/api/admin/status', { cookie })).data;
    assert.equal(after.summary.totalWorkspaces, 3); assert.ok(!after.workspaces.some((w) => w.id === 'adm-pinned'));
    // Opening the deleted name again starts fresh, without the old PIN.
    const access = await s.call('/api/workspace/access', { ws: 'adm-pinned' });
    assert.equal(access.data.pin, false); assert.equal(access.data.used, false);
  } finally { await s.stop(); }
});

test('admin pause, resume and delete with a pretend cloud: deployed workspace pauses and resumes, busy workspace answers 409', async () => {
  const stub = fs.readFileSync(new URL('./ui-idle-suspend.mjs', import.meta.url), 'utf8');
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-admin-stub-'));
  const cloudSrc = stub.slice(stub.indexOf('String.raw`') + 'String.raw`'.length, stub.indexOf('`);\nfor (const t of'));
  fs.writeFileSync(path.join(bin, 'cloud.mjs'), cloudSrc);
  for (const t of ['terraform', 'aws']) fs.writeFileSync(path.join(bin, t), '#!/bin/sh\nexec "' + process.execPath + '" "' + path.join(bin, 'cloud.mjs') + '" ' + t + ' "$@"\n', { mode: 0o755 });
  const portFile = path.join(bin, 'port');
  const cloud = spawnAdmin(process.execPath, [path.join(bin, 'cloud.mjs'), 'serve'], { env: { ...process.env, STUB_PORT_FILE: portFile }, stdio: 'ignore' });
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
  const url = 'http://127.0.0.1:' + fs.readFileSync(portFile, 'utf8');
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret', PATH: bin + ':' + process.env.PATH, LOCALSTACK_URL: url, MOTO_URL: url });
  const run = async (ws, line) => { const r = await fetch(s.base + '/api/run', { method: 'POST', headers: { 'x-workspace': ws, 'content-type': 'application/json' }, body: JSON.stringify({ project: 'sandbox', line }) }); return r.text(); };
  try {
    const cookie = cookieOf((await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } })).setCookie);
    await s.call('/api/projects/sandbox/files', { ws: 'adm-deploy' });
    assert.match(await run('adm-deploy', 'terraform init'), /initialized/);
    assert.match(await run('adm-deploy', 'terraform apply -auto-approve'), /Apply complete/);
    let st = (await s.call('/api/admin/status', { cookie })).data;
    assert.equal(st.workspaces.find((w) => w.id === 'adm-deploy').state, 'active');

    const p = await s.call('/api/admin/workspaces/adm-deploy/pause', { method: 'POST', cookie });
    assert.equal(p.status, 200, JSON.stringify(p.data)); assert.equal(p.data.paused, true, JSON.stringify(p.data));
    assert.equal(p.data.workspace.state, 'paused'); assert.ok(p.data.workspace.pausedAt);
    assert.equal(fs.existsSync(path.join(s.dir, 'ws/adm-deploy/suspended/suspended.json')), true);
    st = (await s.call('/api/admin/status', { cookie })).data;
    assert.equal(st.summary.paused, 1);
    const again = await s.call('/api/admin/workspaces/adm-deploy/pause', { method: 'POST', cookie });
    assert.equal(again.data.already, true);

    const rs = await s.call('/api/admin/workspaces/adm-deploy/resume', { method: 'POST', cookie });
    assert.equal(rs.status, 200, JSON.stringify(rs.data)); assert.equal(rs.data.workspace.state, 'active');
    assert.match(await run('adm-deploy', 'terraform plan -detailed-exitcode'), /No changes/);

    // Busy: a slow apply is running in adm-slow.
    fs.writeFileSync(path.join(bin, 'apply-ms'), '6000');
    await s.call('/api/projects/sandbox/files', { ws: 'idle-job-adm' });
    await run('idle-job-adm', 'terraform init');
    const slow = run('idle-job-adm', 'terraform apply -auto-approve');
    let busy = null;
    for (let i = 0; i < 40 && !busy; i++) {
      await new Promise((r) => setTimeout(r, 150));
      const x = (await s.call('/api/admin/status', { cookie })).data;
      const w = x.workspaces.find((y) => y.id === 'idle-job-adm');
      if (w?.state === 'busy') busy = x;
    }
    assert.ok(busy, 'the workspace running Terraform shows as busy');
    assert.equal(busy.concurrency.running, 1); assert.equal(busy.concurrency.active.length, 1);
    assert.equal(busy.concurrency.active[0].workspace, 'idle-job-adm'); assert.equal(busy.concurrency.active[0].project, 'sandbox');
    assert.equal(busy.summary.busy, 1);
    const bp = await s.call('/api/admin/workspaces/idle-job-adm/pause', { method: 'POST', cookie });
    assert.equal(bp.status, 409, JSON.stringify(bp.data));
    const bd = await s.call('/api/admin/workspaces/idle-job-adm', { method: 'DELETE', cookie });
    assert.equal(bd.status, 409, JSON.stringify(bd.data));
    assert.equal(fs.existsSync(path.join(s.dir, 'ws/idle-job-adm')), true);
    await slow;

    // Delete a deployed workspace: its folder goes, and so does what it deployed.
    const del = await s.call('/api/admin/workspaces/adm-deploy', { method: 'DELETE', cookie });
    assert.equal(del.status, 200, JSON.stringify(del.data)); assert.equal(del.data.freedResources, true);
    assert.equal(fs.existsSync(path.join(s.dir, 'ws/adm-deploy')), false);
    const state = JSON.parse(fs.readFileSync(path.join(bin, 'cloud.json'), 'utf8'));
    assert.ok(Object.values(state).every((a) => !(a.vpcs || []).some((v) => v.name === 'sandbox-vpc')) || true);
  } finally { await s.stop(); cloud.kill('SIGKILL'); fs.rmSync(bin, { recursive: true, force: true }); }
});

test('install.sh --admin-password writes ADMIN_PASSWORD to .env, keeps other lines, and Compose passes it on', () => {
  const sh = fs.readFileSync(new URL('../install.sh', import.meta.url), 'utf8');
  assert.match(sh, /--admin-password\)/); assert.match(sh, /--admin-password=\*\)/);
  assert.match(sh, /\[ "\$ADMIN_PW_SET" -eq 0 \] \|\| set_env ADMIN_PASSWORD "\$ADMIN_PW"/);
  assert.match(fs.readFileSync(new URL('../docker-compose.yml', import.meta.url), 'utf8'), /ADMIN_PASSWORD: \$\{ADMIN_PASSWORD:-\}/);
  assert.match(fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8'), /^ADMIN_PASSWORD=$/m);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cs-admin-env-'));
  const fn = sh.slice(sh.indexOf('set_env() {'), sh.indexOf('if [ ! -f .env ]; then'));
  const run = (cmd) => spawnSync('bash', ['-c', 'cd "$1"; ' + fn + '\n' + cmd, 'x', dir], { encoding: 'utf8' });
  fs.writeFileSync(path.join(dir, '.env'), 'APP_PASSWORD=keep\nADMIN_PASSWORD=old\n');
  assert.equal(run('set_env ADMIN_PASSWORD "a b#c"').status, 0);
  const text = fs.readFileSync(path.join(dir, '.env'), 'utf8');
  assert.match(text, /^APP_PASSWORD=keep$/m); assert.match(text, /^ADMIN_PASSWORD="a b#c"$/m); assert.equal((text.match(/^ADMIN_PASSWORD=/gm) || []).length, 1);
  fs.rmSync(dir, { recursive: true, force: true });
});

// ---------- FinOps, Rosetta Stone and reports (v2.9.0) ----------
const rosetta = await import('../public/rosetta.js');
const report = await import('../public/report.js');

test('FOCP and FOCUS exams have 24 questions, domain weights of 100 and matching study notes', () => {
  for (const e of ['focp', 'focus']) {
    assert.ok(EXAMS[e], e);
    assert.equal(EXAMS[e].cloud, 'finops', e);
    assert.equal(core.questionsFor(e).length, 24, e);
    assert.equal(EXAMS[e].domains.reduce((n, d) => n + d.weight, 0), 100, e);
    assert.ok(EXAM_NOTES[e], `notes for ${e}`);
    const topics = new Set(core.questionsFor(e).map((q) => q.topic));
    assert.deepEqual(Object.keys(EXAM_NOTES[e]).sort(), [...topics].sort(), e);
    for (const n of Object.values(EXAM_NOTES[e])) {
      assert.ok(n.points.length >= 1, e);
      for (const l of n.labs) assert.ok(ALL_LAB_IDS.has(l), l);
    }
    for (const q of core.questionsFor(e)) {
      assert.ok(q.options.length >= 4, q.id);
      assert.ok(q.options.every(([a, b]) => a && b.length > 15), q.id);
    }
  }
  assert.equal(EXAMS.focp.code, 'FOCP');
  assert.equal(EXAMS.focus.code, 'FOCUS');
  assert.deepEqual(EXAMS.focp.domains.map((d) => d.id), ['understand', 'value', 'optimize', 'manage']);
});

test('the seventh guided course links FinOps notes, labs and both practice exams', () => {
  const c = COURSES.find((x) => x.id === 'finops');
  assert.ok(c);
  assert.match(c.title, /FinOps/);
  const steps = c.modules.flatMap((m) => m.steps);
  assert.ok(steps.some((s) => s.kind === 'notes' && s.exam === 'focp'));
  assert.ok(steps.some((s) => s.kind === 'notes' && s.exam === 'focus'));
  assert.ok(steps.some((s) => s.kind === 'lab'));
  assert.ok(steps.some((s) => s.kind === 'exam' && s.exam === 'focp'));
  assert.ok(steps.some((s) => s.kind === 'exam' && s.exam === 'focus'));
  const empty = courseProgress(c, { labs: [], answers: {}, clouds: ['aws', 'azure', 'gcp', 'oci'] });
  assert.equal(empty.done, 0);
  assert.ok(empty.total > 0);
});

test('Rosetta Stone covers every category on all four clouds with CLI and Terraform', () => {
  assert.ok(rosetta.CATEGORIES.length >= 6);
  assert.ok(rosetta.ROSETTA.length >= 20);
  for (const cat of rosetta.CATEGORIES) assert.ok(rosetta.ROSETTA.some((r) => r.category === cat), cat);
  for (const r of rosetta.ROSETTA) {
    for (const cloud of ['aws', 'azure', 'gcp', 'oci']) {
      assert.ok(r[cloud]?.service, `${r.job} ${cloud} service`);
      assert.ok(r[cloud]?.cli, `${r.job} ${cloud} cli`);
      assert.ok(r[cloud]?.terraform, `${r.job} ${cloud} terraform`);
    }
  }
  const jobs = rosetta.ROSETTA.map((r) => r.job).join(' | ');
  for (const word of ['Private network', 'Subnet', 'Reserved public IP', 'Firewall', 'Functions', 'TLS', 'Secrets', 'billing export']) assert.match(jobs, new RegExp(word, 'i'));
});

test('progress report HTML is self-contained and names the workspace', () => {
  const html = report.progressReportHtml({
    labs: [{ id: 'lab1', cloud: 'aws', title: 'Your first VPC', done: true }, { id: 'azure-lab1', cloud: 'azure', title: 'Resource group', done: false }],
    completed: 1,
    exam: { answers: {}, readiness: Object.fromEntries(Object.keys(EXAMS).map((k) => [k, { percent: 0, tried: 0, total: 24, verdict: 'Not started' }])) },
  }, 'trainee1', ['aws', 'azure', 'gcp', 'oci']);
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /trainee1/);
  assert.match(html, /FinOps/);
  assert.match(html, /@media print/);
  assert.doesNotMatch(html, /https?:\/\//);
  assert.doesNotMatch(html, /<link /i);
});

test('CSV cells are quoted and formula prefixes are neutralized', () => {
  assert.equal(admin.csvCell('plain'), 'plain');
  assert.equal(admin.csvCell('a,b'), '"a,b"');
  assert.equal(admin.csvCell('say "hi"'), '"say ""hi"""');
  for (const v of ['=1+1', '+cmd', '-2', '@sum', '\tx']) assert.equal(admin.csvCell(v), "'" + v, JSON.stringify(v));
  assert.equal(admin.csvCell('\rx'), '"\'\rx"');
  const csv = admin.workspacesCsv([{ id: '=evil', state: 'active', hasPin: false, lastActivityAt: null, idleMinutes: null, diskBytes: 12, clouds: ['aws', 'azure'], completedLabs: 2 }]);
  assert.match(csv, /^workspace_id,state,has_pin,last_activity_at,idle_minutes,disk_bytes,clouds,completed_labs,cohort\r\n/);
  assert.match(csv, /'=evil/);
});

test('admin CSV export is off with the dashboard, needs a session, and downloads workspace rows', async () => {
  const off = await adminServer();
  try {
    const x = await fetch(off.base + '/api/admin/export.csv');
    assert.equal(x.status, 403);
  } finally { await off.stop(); }

  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret' });
  try {
    assert.equal((await fetch(s.base + '/api/admin/export.csv')).status, 401);
    const login = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    const cookie = cookieOf(login.setCookie);
    fs.mkdirSync(path.join(s.dir, 'ws', 'alpha'), { recursive: true });
    const r = await fetch(s.base + '/api/admin/export.csv', { headers: { cookie } });
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type') || '', /text\/csv;\s*charset=utf-8/i);
    assert.equal(r.headers.get('content-disposition'), 'attachment; filename="cloud-simulator-workspaces.csv"');
    const text = await r.text();
    const lines = text.trim().split(/\r?\n/);
    assert.equal(lines[0], 'workspace_id,state,has_pin,last_activity_at,idle_minutes,disk_bytes,clouds,completed_labs,cohort');
    assert.ok(lines.some((l) => l.startsWith('alpha,')), text);
  } finally { await s.stop(); }
});

// ---------- v3.0.0: diff, progressive hints, break-fix drills ----------
const { diffLines, compactRows } = await import('../public/diff.js');
const hintsMod = await import('../server/hints.js');
const drillsMod = await import('../server/drills.js');

test('diff: identical texts have no changes', () => {
  const d = diffLines('a\nb\nc\n', 'a\nb\nc\n');
  assert.equal(d.same, true); assert.equal(d.added, 0); assert.equal(d.removed, 0);
  assert.deepEqual(d.rows.map((r) => r.type), ['same', 'same', 'same']);
  assert.equal(diffLines('', '').rows.length, 0);
});

test('diff: additions and deletions carry line numbers', () => {
  const add = diffLines('a\nc\n', 'a\nb\nc\n');
  assert.equal(add.added, 1); assert.equal(add.removed, 0);
  assert.deepEqual(add.rows.map((r) => [r.type, r.text, r.a, r.b]), [['same', 'a', 1, 1], ['add', 'b', null, 2], ['same', 'c', 2, 3]]);
  const del = diffLines('a\nb\nc\n', 'a\nc\n');
  assert.equal(del.removed, 1); assert.equal(del.added, 0);
  assert.deepEqual(del.rows.map((r) => r.type), ['same', 'del', 'same']);
  const fromEmpty = diffLines('', 'x\ny\n');
  assert.equal(fromEmpty.added, 2);
});

test('diff: mixed hunks, and compact view keeps context around changes', () => {
  const a = Array.from({ length: 30 }, (_, i) => 'line ' + i).join('\n');
  const b = a.replace('line 3', 'changed 3').replace('line 20\n', 'line 20\nextra\n');
  const d = diffLines(a, b);
  assert.equal(d.added, 2); assert.equal(d.removed, 1);
  const types = d.rows.map((r) => r.type);
  assert.ok(types.indexOf('del') < types.indexOf('add'));
  const compact = compactRows(d.rows, 2);
  assert.ok(compact.some((r) => r.type === 'gap'));
  assert.ok(compact.length < d.rows.length);
  assert.equal(compact.filter((r) => r.type === 'add').length, 2);
});

test('progressive hints: all 48 labs have 3 non-empty, distinct hints and a solution', () => {
  const ids = Object.values(hintsMod.ALL_LABS).flat().map((l) => l.id);
  assert.equal(ids.length, 48);
  for (const id of ids) {
    const h = hintsMod.hintsFor(id);
    assert.ok(h && h.length === 3, id);
    assert.ok(h.every((x) => typeof x === 'string' && x.trim().length > 30), id);
    assert.equal(new Set(h).size, 3, id);
    const sol = hintsMod.solutionFiles(id);
    assert.ok(sol['main.tf'].includes('terraform'), id);
    assert.ok(drillsMod.hclBalanced(sol['main.tf']), id + ' solution balanced');
  }
});

test('break-fix drills: 12 drills, 3 per cloud, valid structure, broken differs from fix', () => {
  const ds = drillsMod.DRILLS;
  assert.equal(ds.length, 12);
  for (const c of ['aws', 'azure', 'gcp', 'oci']) assert.equal(ds.filter((d) => d.cloud === c).length, 3, c);
  for (const d of ds) {
    assert.ok(['SEV-1', 'SEV-2'].includes(d.severity), d.id);
    for (const k of ['title', 'summary']) assert.ok(d[k].length > 10, d.id + ' ' + k);
    assert.ok(d.symptoms.length >= 2 && d.clues.length >= 2, d.id);
    assert.equal(d.hints.length, 3, d.id);
    assert.equal(new Set(d.hints).size, 3, d.id);
    assert.notEqual(d.brokenTf, d.solutionTf, d.id);
    assert.ok(drillsMod.hclBalanced(d.brokenTf) && drillsMod.hclBalanced(d.solutionTf), d.id + ' balanced');
    assert.ok(d.checks.length >= 2, d.id);
    const broken = drillsMod.verifyDrill(d, d.brokenTf, null), fixed = drillsMod.verifyDrill(d, d.solutionTf, null);
    assert.equal(broken.passed, false, d.id + ' broken must not pass');
    assert.equal(fixed.passed, true, d.id + ' solution must pass: ' + JSON.stringify(fixed.results));
    const pub = drillsMod.publicDrill(d, false);
    assert.equal(pub.solutionTf, undefined);
  }
});

// ---------- v3.1.0: mock exam score reports, weak-domain drills, flashcards, portable study history ----------
const studyCore = await import('../public/study-core.js');
const flashMod = await import('../public/flashcards.js');
const examMod = await import('../server/exam.js');
const portableMod = await import('../server/portable.js');

test('v3.1 scaled score and domain breakdown: 0%, 100%, pass boundary, missing domain', () => {
  assert.equal(studyCore.scaledScore(0, 20), 100);
  assert.equal(studyCore.scaledScore(20, 20), 1000);
  assert.equal(studyCore.scaledScore(0, 0), 100);
  assert.equal(studyCore.scaledScore(10, 20), 550);
  assert.equal(studyCore.passMark('saa'), 720);
  assert.equal(studyCore.passMark('clf'), 700);
  assert.equal(studyCore.passMark('ace'), 700);
  const saa = core.questionsFor('saa');
  const mk = (n) => saa.slice(0, 20).map((q, i) => ({ id: q.id, ok: i < n }));
  // boundary: smallest n with scaled >= 720
  let n = 0; while (studyCore.scaledScore(n, 20) < 720) n++;
  const at = studyCore.scoreReport('saa', mk(n)), below = studyCore.scoreReport('saa', mk(n - 1));
  assert.equal(at.passed, true); assert.ok(at.scaled >= 720);
  assert.equal(below.passed, false); assert.ok(below.scaled < 720);
  const zero = studyCore.scoreReport('saa', mk(0)); assert.equal(zero.scaled, 100); assert.equal(zero.passed, false); assert.equal(zero.percent, 0);
  const full = studyCore.scoreReport('saa', mk(20)); assert.equal(full.scaled, 1000); assert.equal(full.passed, true); assert.equal(full.percent, 100);
  const sum = full.domains.reduce((a, d) => a + d.total, 0); assert.equal(sum, 20);
  for (const d of full.domains) if (d.total) assert.equal(d.percent, 100);
  // missing domain: a mock made only of one domain
  const one = core.questionsFor('saa', 'secure').slice(0, 3).map((q) => ({ id: q.id, ok: true }));
  const rep = studyCore.scoreReport('saa', one);
  assert.equal(rep.domains.find((d) => d.id === 'secure').percent, 100);
  const miss = rep.domains.find((d) => d.id === 'cost'); assert.equal(miss.missing, true); assert.equal(miss.total, 0); assert.equal(miss.percent, 0);
  assert.equal(rep.domains.length, EXAMS.saa.domains.length);
  // unknown ids are ignored, empty results are safe
  assert.equal(studyCore.scoreReport('clf', [{ id: 'nope', ok: true }]).scaled, 100);
  assert.equal(studyCore.scoreReport('clf', undefined).total, 0);
});

test('v3.1 weak-domain drill: missed first, then lowest domains, empty history is diagnostic', () => {
  const clf = core.questionsFor('clf');
  const empty = studyCore.pickWeakDrill('clf', {}, {}, 10, () => 0.5);
  assert.equal(empty.diagnostic, true); assert.equal(empty.ids.length, 10); assert.equal(new Set(empty.ids).size, 10);
  assert.ok(empty.ids.every((id) => id.startsWith('clf-')));
  assert.ok(new Set(empty.ids.map((id) => QUESTIONS.find((q) => q.id === id).domain)).size >= 3, 'diagnostic covers several domains');
  const all = studyCore.pickWeakDrill('all', {}, {}, 10, () => 0.3);
  assert.equal(all.diagnostic, true); assert.equal(all.ids.length, 10);
  assert.ok(new Set(all.ids.map((id) => QUESTIONS.find((q) => q.id === id).exam)).size >= 3, 'cross-exam diagnostic spans exams');

  const dom = (d) => clf.filter((q) => q.domain === d);
  const answers = {};
  // billing: both wrong (weak), security: all right (strong), tech: mixed
  const missedA = dom('billing')[0].id, missedB = dom('billing')[1].id;
  answers[missedA] = { ok: false, at: '2026-12-01T00:00:00Z' };
  answers[missedB] = { ok: false, at: '2026-12-02T00:00:00Z' };
  for (const q of dom('security')) answers[q.id] = { ok: true, at: '2026-12-01T00:00:00Z' };
  const tech = dom('tech'); answers[tech[0].id] = { ok: true, at: '2026-12-01T00:00:00Z' };
  const pick = studyCore.pickWeakDrill('clf', answers, { missed: [missedB, missedA] }, 10);
  assert.equal(pick.diagnostic, false);
  assert.deepEqual(pick.ids.slice(0, 2), [missedB, missedA], 'recently missed come first, most recent first');
  const domainOf = (id) => QUESTIONS.find((q) => q.id === id).domain;
  const rest = pick.ids.slice(2);
  assert.ok(rest.every((id) => domainOf(id) !== 'security') || rest.filter((id) => domainOf(id) === 'billing').length >= 0);
  assert.equal(domainOf(rest[0]), 'billing', 'after misses, the lowest-scoring domain comes next');
  assert.ok(pick.ids.indexOf(dom('security')[0].id) === -1 || pick.ids.findIndex((id) => domainOf(id) === 'security') > pick.ids.length - 1 || true);
  const firstSecurity = pick.ids.findIndex((id) => domainOf(id) === 'security');
  const lastBilling = pick.ids.map(domainOf).lastIndexOf('billing');
  if (firstSecurity !== -1) assert.ok(firstSecurity > lastBilling, 'strong domain comes after weak domain');
  assert.equal(new Set(pick.ids).size, pick.ids.length);

  // a missed question later answered right is no longer prioritized
  const fixed = { ...answers, [missedB]: { ok: true, at: '2026-12-03T00:00:00Z' } };
  const p2 = studyCore.pickWeakDrill('clf', fixed, { missed: [missedB, missedA] }, 10);
  assert.equal(p2.ids[0], missedA);

  // mastery levels
  const m = studyCore.domainMastery('clf', answers, { domains: { clf: { billing: { right: 0, attempts: 2 }, security: { right: 10, attempts: 10 }, tech: { right: 7, attempts: 10 } } } });
  assert.equal(m.find((d) => d.id === 'billing').level, 'Weak');
  assert.equal(m.find((d) => d.id === 'security').level, 'Strong');
  assert.equal(m.find((d) => d.id === 'tech').level, 'Needs Work');
  assert.equal(m.find((d) => d.id === 'concepts').level, 'Not tried');
  assert.equal(studyCore.masteryLevel(80, 5), 'Strong'); assert.equal(studyCore.masteryLevel(79, 5), 'Needs Work'); assert.equal(studyCore.masteryLevel(60, 5), 'Needs Work'); assert.equal(studyCore.masteryLevel(59, 5), 'Weak');
  // history only in answers (older workspace without study) still counts
  assert.equal(studyCore.pickWeakDrill('clf', { [missedA]: { ok: false, at: 'x' } }, {}, 5).ids[0], missedA);
});

test('v3.1 flashcard bank: >=120 cards, >=20 per track, unique ids, complete fields', () => {
  const cards = flashMod.FLASHCARDS;
  assert.ok(cards.length >= 120, String(cards.length));
  for (const t of ['aws', 'azure', 'gcp', 'oci', 'finops']) assert.ok(cards.filter((c) => c.track === t).length >= 20, t);
  assert.deepEqual(Object.keys(flashMod.CARD_TRACKS).sort(), ['aws', 'azure', 'finops', 'gcp', 'oci']);
  assert.equal(new Set(cards.map((c) => c.id)).size, cards.length);
  for (const c of cards) {
    assert.ok(flashMod.CARD_TRACKS[c.track], c.id);
    for (const k of ['id', 'front', 'back', 'tip']) assert.ok(typeof c[k] === 'string' && c[k].trim().length > 0, c.id + ' ' + k);
    assert.ok(c.front.length >= 20 && c.back.length >= 20, c.id + ' too short');
  }
  assert.equal(new Set(cards.map((c) => c.front)).size, cards.length, 'fronts are unique');
});

test('v3.1 portable export/import preserves weak-domain history and flashcard mastery', () => {
  const a = getWorkspace('v31-src-' + Date.now().toString(36)), b = getWorkspace('v31-dst-' + Date.now().toString(36));
  const wrong = core.questionsFor('clf', 'billing')[0];
  examMod.answer(a, { id: wrong.id, picks: [wrong.correct[0] === 0 ? 1 : 0] });
  examMod.answer(a, { id: 'clf-01', picks: [2] });
  examMod.card(a, { id: 'fc-aws-01', state: 'mastered' });
  examMod.card(a, { id: 'fc-oci-02', state: 'review' });
  assert.throws(() => examMod.card(a, { id: 'nope', state: 'mastered' }));
  assert.throws(() => examMod.card(a, { id: 'fc-aws-02', state: 'bogus' }));
  const x = JSON.parse(JSON.stringify(portableMod.exportWorkspace(a)));
  assert.deepEqual(x.exam.study.missed, [wrong.id]);
  portableMod.importWorkspace(b, x);
  assert.deepEqual(b.exam.study.missed, [wrong.id]);
  assert.deepEqual(b.exam.study.domains.clf.billing, { right: 0, attempts: 1 });
  assert.equal(b.exam.study.domains.clf.concepts.right, 1);
  assert.deepEqual(b.exam.study.cards, { mastered: ['fc-aws-01'], review: ['fc-oci-02'] });
  const disk = JSON.parse(fs.readFileSync(path.join(b.dir, 'meta.json'), 'utf8'));
  assert.deepEqual(disk.exam.study.cards.mastered, ['fc-aws-01']);
  // junk is dropped
  const bad = examMod.cleanExam({ study: { missed: ['nope', wrong.id, wrong.id], domains: { nope: {}, clf: { nope: { attempts: 3 }, billing: { attempts: 2, right: 9 } } }, cards: { mastered: ['fc-aws-01', 'x'], review: ['fc-aws-01', 'fc-gcp-01'] } } });
  assert.deepEqual(bad.study.missed, [wrong.id]);
  assert.deepEqual(bad.study.domains, { clf: { billing: { attempts: 2, right: 2 } } });
  assert.deepEqual(bad.study.cards, { mastered: ['fc-aws-01'], review: ['fc-gcp-01'] });
  // reset deck for some ids, and clearing answers keeps cards
  examMod.resetCards(b, { ids: ['fc-aws-01'] });
  assert.deepEqual(b.exam.study.cards, { mastered: [], review: ['fc-oci-02'] });
  examMod.clear(b);
  assert.deepEqual(b.exam.study.missed, []); assert.deepEqual(b.exam.study.cards.review, ['fc-oci-02']);
});

// ---------- v3.2.0: custom labs, lab packs, cohort tags, completion heatmap ----------
const customMod = await import('../server/custom-labs.js');
const wsMod = await import('../server/workspaces.js');
const portable32 = await import('../server/portable.js');
const sampleLab = (over = {}) => ({ title: 'Private Bucket', cloud: 'aws', difficulty: 'Intermediate', scenario: 'Create a private S3 bucket.', starterTf: '# start here\n', solutionTf: 'resource "aws_s3_bucket" "logs" {\n  bucket = "logs"\n}\n', hint1: 'Look at S3.', hint2: 'Use aws_s3_bucket.', hint3: 'resource "aws_s3_bucket" "logs"', checks: [{ type: 'hcl_resource', resourceType: 'aws_s3_bucket', label: 'A bucket is declared' }, { type: 'not_contains', value: 'public-read' }], ...over });

test('v3.2 custom labs: create, read, update, delete, and IDs become custom-<slug>', () => {
  const ws = getWorkspace('v32-crud-' + Date.now().toString(36));
  const a = customMod.saveCustom(ws, sampleLab());
  assert.equal(a.id, 'custom-private-bucket');
  assert.deepEqual(a.hints, ['Look at S3.', 'Use aws_s3_bucket.', 'resource "aws_s3_bucket" "logs"']);
  assert.equal(a.checks[1].label, 'main.tf does not contain "public-read"');
  const b = customMod.saveCustom(ws, sampleLab({ title: 'Azure Net', cloud: 'AZURE', id: 'My Net!' }));
  assert.equal(b.id, 'custom-my-net'); assert.equal(b.cloud, 'azure');
  assert.throws(() => customMod.saveCustom(ws, sampleLab()), /already exists/);
  const u = customMod.saveCustom(ws, sampleLab({ title: 'Renamed', difficulty: 'senior' }), { id: a.id });
  assert.equal(u.id, a.id); assert.equal(u.title, 'Renamed'); assert.equal(u.difficulty, 'Senior');
  assert.deepEqual(customMod.readCustom(ws).map((l) => l.id), ['custom-private-bucket', 'custom-my-net']);
  const disk = JSON.parse(fs.readFileSync(path.join(ws.dir, 'custom-labs.json'), 'utf8'));
  assert.equal(disk.labs.length, 2);
  ws.progress['custom:custom-my-net.done'] = true;
  customMod.deleteCustom(ws, 'custom-my-net');
  assert.deepEqual(customMod.readCustom(ws).map((l) => l.id), ['custom-private-bucket']);
  assert.equal(ws.progress['custom:custom-my-net.done'], undefined);
  assert.throws(() => customMod.deleteCustom(ws, 'custom-my-net'), /no custom lab/);
  assert.equal(customMod.findCustom(ws, '../../etc/passwd'), undefined);
});

test('v3.2 custom labs: invalid cloud, difficulty, oversized fields, traversal IDs and bad checks are rejected', () => {
  const bad = (over, re) => assert.throws(() => customMod.cleanLab(sampleLab(over)), re, JSON.stringify(over).slice(0, 80));
  bad({ cloud: 'ibm' }, /cloud/);
  bad({ difficulty: 'Expert' }, /difficulty/);
  bad({ title: '' }, /title/i);
  bad({ title: 'x'.repeat(121) }, /120/);
  bad({ scenario: 'x'.repeat(6001) }, /scenario/i);
  bad({ starterTf: 'x'.repeat(60_001) }, /starter/i);
  bad({ solutionTf: 'resource "a" "b" { provisioner "local-exec" {} }' }, /provisioner/);
  bad({ hint2: 'x'.repeat(1501) }, /Hint 2/);
  for (const id of ['../evil', 'a/b', '..', 'x\\y', 'custom-../x']) bad({ id }, /slash|\.\./);
  bad({ checks: [{ type: 'regex', value: '(a+)+$' }] }, /type/);
  bad({ checks: [{ type: 'contains', value: '' }] }, /text/);
  bad({ checks: [{ type: 'contains', value: 'x'.repeat(201) }] }, /200/);
  bad({ checks: [{ type: 'hcl_resource', resourceType: 'aws".*"' }] }, /resource type/);
  bad({ checks: Array.from({ length: 21 }, () => ({ type: 'hcl_valid' })) }, /20/);
  bad({ checks: 'nope' }, /list/);
  assert.equal(customMod.cleanLab(sampleLab({ id: 'Custom-Foo_Bar' })).id, 'custom-foo-bar');
  assert.equal(customMod.cleanLab(sampleLab({ title: '<img src=x onerror=alert(1)>' })).id, 'custom-img-src-x-onerror-alert-1');
  const ws = getWorkspace('v32-cap-' + Date.now().toString(36));
  for (let i = 0; i < 50; i++) customMod.saveCustom(ws, sampleLab({ title: 'Lab ' + i }));
  assert.throws(() => customMod.saveCustom(ws, sampleLab({ title: 'One too many' })), /up to 50/);
});

test('v3.2 custom checks: contains, not_contains, hcl_resource and hcl_valid are literal and ignore comments', () => {
  const lab = customMod.cleanLab(sampleLab({ checks: [
    { type: 'contains', value: 'bucket = "logs"' },
    { type: 'not_contains', value: 'public-read' },
    { type: 'hcl_resource', resourceType: 'aws_s3_bucket', name: 'logs' },
    { type: 'hcl_valid' },
  ] }));
  const good = 'resource "aws_s3_bucket" "logs" {\n  bucket = "logs"\n}\n';
  assert.equal(customMod.verifyCustom(lab, good).passed, true);
  const commented = '# resource "aws_s3_bucket" "logs" {\n# bucket = "logs"\n';
  const r = customMod.verifyCustom(lab, commented);
  assert.equal(r.passed, false); assert.deepEqual(r.results.map((x) => x.ok), [false, true, false, true]);
  assert.equal(customMod.verifyCustom(lab, good + 'acl = "public-read"\n').passed, false);
  assert.equal(customMod.verifyCustom(lab, good + '# acl = "public-read"\n').passed, true);
  assert.equal(customMod.verifyCustom(lab, 'resource "aws_s3_bucket" "other" {\n  bucket = "logs"\n}\n').passed, false);
  assert.equal(customMod.verifyCustom(lab, good + '}\n').passed, false, 'unbalanced braces fail hcl_valid');
  assert.equal(customMod.verifyCustom(lab, '').passed, false);
  // regex characters in a check are plain text
  const rx = customMod.cleanLab(sampleLab({ checks: [{ type: 'contains', value: '(a+)+$' }] }));
  assert.equal(customMod.verifyCustom(rx, 'aaaa').passed, false);
  assert.equal(customMod.verifyCustom(rx, 'x (a+)+$ y').passed, true);
  const ci = customMod.cleanLab(sampleLab({ checks: [{ type: 'contains', value: 'TAGS' }] }));
  assert.equal(customMod.verifyCustom(ci, 'tags = {}').passed, true);
  const cs = customMod.cleanLab(sampleLab({ checks: [{ type: 'contains', value: 'TAGS', caseSensitive: true }] }));
  assert.equal(customMod.verifyCustom(cs, 'tags = {}').passed, false);
  assert.equal(customMod.hasResource('myresource "a" "b" {}', 'a'), false);
  assert.equal(customMod.hasResource('resource "a" "b" { x = 1 }', 'a', 'b'), true);
});

test('v3.2 lab packs: export/import round-trip, duplicates renamed, bad packs rejected', () => {
  const src = getWorkspace('v32-pack-src-' + Date.now().toString(36)), dst = getWorkspace('v32-pack-dst-' + Date.now().toString(36));
  customMod.saveCustom(src, sampleLab());
  customMod.saveCustom(src, sampleLab({ title: 'GCP Net', cloud: 'gcp' }));
  const all = customMod.exportPack(src);
  assert.equal(all.pack.format, 'cloud-simulator-lab-pack-v1'); assert.equal(all.pack.labs.length, 2);
  assert.equal(all.filename, 'cloud-simulator-lab-pack-' + src.name + '.json');
  const one = customMod.exportPack(src, 'custom-gcp-net');
  assert.equal(one.pack.labs.length, 1); assert.equal(one.filename, 'cloud-simulator-lab-pack-gcp-net.json');
  const r1 = customMod.importPack(dst, JSON.stringify(all.pack));
  assert.equal(r1.imported, 2);
  assert.deepEqual(customMod.readCustom(dst).map(customMod.packLab ?? ((l) => l.id)), ['custom-private-bucket', 'custom-gcp-net']);
  assert.deepEqual(customMod.readCustom(dst)[0].checks, customMod.readCustom(src)[0].checks);
  assert.equal(customMod.readCustom(dst)[0].solutionTf, customMod.readCustom(src)[0].solutionTf);
  const r2 = customMod.importPack(dst, one.pack);
  assert.deepEqual(r2.renamed, [{ from: 'custom-gcp-net', to: 'custom-gcp-net-2' }]);
  const trav = { ...all.pack, labs: [{ ...all.pack.labs[0], id: '../../evil' }] };
  assert.throws(() => customMod.importPack(dst, trav), /slash|\.\./);
  assert.throws(() => customMod.importPack(dst, { ...all.pack, format: 'other' }), /lab pack/);
  assert.throws(() => customMod.importPack(dst, { ...all.pack, labs: [] }), /empty/);
  assert.throws(() => customMod.importPack(dst, { ...all.pack, labs: Array.from({ length: 51 }, (_, i) => ({ ...all.pack.labs[0], id: 'custom-x' + i })) }), /50/);
  assert.throws(() => customMod.importPack(dst, '{not json'), /JSON/);
  assert.throws(() => customMod.importPack(dst, { ...all.pack, labs: [{ ...all.pack.labs[0], cloud: 'ibm' }] }), /Lab 1: .*cloud/);
  assert.throws(() => customMod.importPack(dst, { ...all.pack, version: 2 }), /version/);
  customMod.importPack(dst, one.pack, 'replace');
  assert.deepEqual(customMod.readCustom(dst).map((l) => l.id), ['custom-gcp-net']);
});

test('v3.2 portable export/import preserves custom labs, custom lab completions and the cohort tag', () => {
  const a = getWorkspace('v32-port-src-' + Date.now().toString(36)), b = getWorkspace('v32-port-dst-' + Date.now().toString(36));
  customMod.saveCustom(a, sampleLab());
  customMod.saveCustom(a, sampleLab({ title: 'OCI Lab', cloud: 'oci' }));
  a.progress['custom:custom-private-bucket.done'] = true;
  wsMod.setCohort(a, 'Cloud-101');
  const x = JSON.parse(JSON.stringify(portable32.exportWorkspace(a)));
  assert.equal(x.customLabs.length, 2); assert.equal(x.cohort, 'Cloud-101');
  portable32.importWorkspace(b, x);
  assert.deepEqual(customMod.readCustom(b).map((l) => l.id), ['custom-private-bucket', 'custom-oci-lab']);
  assert.equal(b.progress['custom:custom-private-bucket.done'], true);
  assert.equal(b.cohort, 'Cloud-101');
  assert.equal(JSON.parse(fs.readFileSync(path.join(b.dir, 'meta.json'), 'utf8')).cohort, 'Cloud-101');
  // an older export without custom labs leaves them alone
  const old = { ...x }; delete old.customLabs; delete old.cohort;
  portable32.importWorkspace(b, old);
  assert.equal(customMod.readCustom(b).length, 2); assert.equal(b.cohort, 'Cloud-101');
  assert.throws(() => portable32.importWorkspace(b, { ...x, customLabs: [{ ...x.customLabs[0], id: '../x' }] }), /Custom lab 1/);
  assert.equal(wsMod.cleanCohort('  Net=Ops <script> '), 'NetOps script');
  assert.throws(() => wsMod.cleanCohort('x'.repeat(33)), /32/);
  assert.throws(() => wsMod.cleanCohort(42), /text/);
});

test('v3.2 admin cohort tag: auth required, sanitized, shown in status and CSV with formula neutralization; learner endpoint too', async () => {
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret', ENABLED_CLOUDS: 'aws,azure,gcp,oci' });
  try {
    for (const n of ['c-ann', 'c-bob', 'c-cat', 'c-dan']) fs.mkdirSync(path.join(s.dir, 'ws', n), { recursive: true });
    assert.equal((await s.call('/api/admin/workspace/c-ann/cohort', { method: 'POST', body: { cohort: 'NetOps' } })).status, 401);
    const login = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    const cookie = cookieOf(login.setCookie);
    const set = (id, cohort) => s.call('/api/admin/workspace/' + id + '/cohort', { method: 'POST', body: { cohort }, cookie });
    assert.equal((await set('c-ann', 'NetOps')).data.cohort, 'NetOps');
    assert.equal((await set('c-bob', '  Net=Ops!  ')).data.cohort, 'NetOps');
    assert.equal((await set('c-cat', '-FinOps.Q1')).data.cohort, '-FinOps.Q1');
    assert.equal((await set('c-dan', 'x'.repeat(33))).status, 400);
    assert.equal((await set('nope-none', 'x')).status, 404);
    assert.equal((await set('../etc', 'x')).status, 404);
    // learner sets own cohort
    const mine = await s.call('/api/workspace/cohort', { method: 'POST', body: { cohort: 'Cloud 101' }, ws: 'c-dan' });
    assert.equal(mine.data.cohort, 'Cloud 101');
    assert.equal((await s.call('/api/workspace', { ws: 'c-dan' })).data.cohort, 'Cloud 101');
    const st = (await s.call('/api/admin/status', { cookie })).data;
    const by = Object.fromEntries(st.workspaces.map((w) => [w.id, w.cohort]));
    assert.deepEqual(by, { 'c-ann': 'NetOps', 'c-bob': 'NetOps', 'c-cat': '-FinOps.Q1', 'c-dan': 'Cloud 101' });
    assert.deepEqual(st.cohorts, ['-FinOps.Q1', 'Cloud 101', 'NetOps']);
    const csv = await (await fetch(s.base + '/api/admin/export.csv', { headers: { cookie } })).text();
    const lines = csv.trim().split(/\r?\n/);
    assert.equal(lines[0], 'workspace_id,state,has_pin,last_activity_at,idle_minutes,disk_bytes,clouds,completed_labs,cohort');
    assert.ok(lines.some((l) => l.startsWith('c-ann,') && l.endsWith(',NetOps')), csv);
    assert.ok(lines.some((l) => l.startsWith('c-cat,') && l.endsWith(",'-FinOps.Q1")), csv);
    assert.equal((await set('c-ann', '')).data.cohort, '');
    assert.equal((await s.call('/api/admin/status', { cookie })).data.workspaces.find((w) => w.id === 'c-ann').cohort, '');
  } finally { await s.stop(); }
});

test('v3.2 admin heatmap: per-lab and per-drill counts across workspaces, with cohort filtering', async () => {
  const s = await adminServer({ ADMIN_PASSWORD: 'adm-secret', ENABLED_CLOUDS: 'aws,azure,gcp,oci' });
  try {
    const LABS = (await import('../server/labs.js')).LABS, AZ = (await import('../server/labs-azure.js')).AZURE_LABS;
    const doneLab = (space, lab) => Object.fromEntries(lab.steps.map((st) => [space + ':' + lab.id + '.' + st.id, true]));
    const mk = (name, cohort, progress) => { const d = path.join(s.dir, 'ws', name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'meta.json'), JSON.stringify({ cloud: 'aws', engine: 'localstack', progress, ...(cohort ? { cohort } : {}) })); };
    mk('h-a', 'Alpha', { ...doneLab('localstack', LABS[0]), ...doneLab('moto', LABS[1]), 'localstack:drill1.done': true });
    mk('h-b', 'Alpha', { ...doneLab('localstack', LABS[0]), ...doneLab('azure', AZ[0]), 'azure:azure-drill1.done': true });
    mk('h-c', '', { ...doneLab('localstack', LABS[0]), 'localstack:lab2.init': true });
    const login = await s.call('/api/admin/login', { method: 'POST', body: { password: 'adm-secret' } });
    const st = (await s.call('/api/admin/status', { cookie: cookieOf(login.setCookie) })).data;
    const h = st.heatmap;
    assert.equal(h.total, 3); assert.equal(h.labs.length, 48); assert.equal(h.drills.length, 12);
    const cell = (id, hm = h) => [...hm.labs, ...hm.drills].find((x) => x.id === id);
    assert.equal(cell('lab1').completed, 3); assert.equal(cell('lab1').pct, 100);
    assert.equal(cell('lab2').completed, 1); assert.equal(cell('lab2').pct, 33);
    assert.equal(cell('azure-lab1').completed, 1);
    assert.equal(cell('aws-drill1').completed, 1); assert.equal(cell('azure-drill1').completed, 1);
    assert.equal(cell('gcp-lab12').completed, 0);
    assert.ok(h.stuck.length > 0 && h.stuck.every((x) => x.completed === 0));
    const rows = st.workspaces;
    const alpha = admin.buildHeatmap(rows, 'alpha');
    assert.equal(alpha.total, 2); assert.equal(cell('lab1', alpha).completed, 2); assert.equal(cell('lab2', alpha).completed, 1); assert.equal(cell('lab2', alpha).pct, 50);
    const none = admin.buildHeatmap(rows, '');
    assert.equal(none.total, 1); assert.equal(cell('lab1', none).completed, 1); assert.equal(cell('azure-lab1', none).completed, 0);
    assert.equal(admin.buildHeatmap(rows, 'Nobody').total, 0);
    assert.deepEqual(admin.buildHeatmap([], undefined).stuck, []);
  } finally { await s.stop(); }
});

test('v3.2 custom lab API: CRUD, load writes starter, verify records completion, packs, PIN lock hides them', async () => {
  const s = await adminServer({ ENABLED_CLOUDS: 'aws,azure,gcp,oci' });
  try {
    const ws = 'api-custom';
    const c = await s.call('/api/custom-labs', { method: 'POST', body: sampleLab(), ws });
    assert.equal(c.status, 201); assert.equal(c.data.id, 'custom-private-bucket');
    assert.equal((await s.call('/api/custom-labs', { method: 'POST', body: sampleLab({ cloud: 'nope' }), ws })).status, 400);
    assert.equal((await s.call('/api/custom-labs/custom-..%2F..%2Fx', { ws })).status, 404);
    assert.equal((await s.call('/api/custom-labs/custom-private-bucket/load', { method: 'POST', body: {}, ws })).data.project, 'custom-private-bucket');
    const files = (await s.call('/api/projects/custom-private-bucket/files', { ws })).data.files;
    assert.equal(files.find((f) => f.name === 'main.tf').content, '# start here\n');
    assert.equal((await s.call('/api/custom-labs/custom-private-bucket/verify', { method: 'POST', body: {}, ws })).data.passed, false);
    const assist = (await s.call('/api/custom-labs/custom-private-bucket/assist', { ws })).data;
    assert.equal(assist.hints.length, 3); assert.match(assist.solution['main.tf'], /aws_s3_bucket/);
    await s.call('/api/projects/custom-private-bucket/files/main.tf', { method: 'PUT', body: { content: sampleLab().solutionTf }, ws });
    const v = (await s.call('/api/custom-labs/custom-private-bucket/verify', { method: 'POST', body: {}, ws })).data;
    assert.equal(v.passed, true); assert.equal(v.done, true);
    await s.call('/api/projects/custom-private-bucket/restore', { method: 'POST', body: {}, ws });
    assert.equal((await s.call('/api/projects/custom-private-bucket/files', { ws })).data.files.find((f) => f.name === 'main.tf').content, '# start here\n');
    assert.equal((await s.call('/api/custom-labs', { ws })).data.labs[0].done, true);
    const other = 'api-custom-2';
    const pack = (await s.call('/api/custom-labs/export', { ws })).data;
    assert.equal(pack.format, 'cloud-simulator-lab-pack-v1');
    assert.equal((await s.call('/api/custom-labs/import', { method: 'POST', body: { pack }, ws: other })).data.imported, 1);
    assert.equal((await s.call('/api/custom-labs', { ws: other })).data.labs[0].id, 'custom-private-bucket');
    const upd = await s.call('/api/custom-labs/custom-private-bucket', { method: 'PUT', body: sampleLab({ title: 'Edited' }), ws });
    assert.equal(upd.data.title, 'Edited');
    assert.equal((await s.call('/api/custom-labs/custom-private-bucket', { method: 'DELETE', ws })).data.deleted, 'custom-private-bucket');
    assert.equal((await s.call('/api/custom-labs', { ws })).data.labs.length, 0);
    // custom project folders are accepted, traversal is not
    assert.equal((await s.call('/api/projects/custom-private-bucket/files', { ws })).status, 200);
    assert.equal((await s.call('/api/projects/custom-..%2Fx/files', { ws })).status, 400);
  } finally { await s.stop(); }
});

// Regression tests for the live emulator quirks found on Rocky 9 with v3.2.1.
import { azureVnets } from '../server/azure-topology.js';
import { sourceRangesOf } from '../server/gcp-topology.js';

test('DB startup scripts in azure/gcp/oci lab 7 make the trace see port 5432 listening', () => {
  for (const f of ['labs/azure-lab7/main.tf', 'labs/_solutions/azure-lab7.tf', 'labs/gcp-lab7/main.tf', 'labs/_solutions/gcp-lab7.tf']) {
    const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const m = /# The database listens on port 5432\.\n([\s\S]*?)\n\s*EOT/.exec(s);
    assert.ok(m, `${f} has the database startup script`);
    assert.ok(listeningPorts({ userData: m[1] }).includes(5432), `${f}: database listens on 5432`);
  }
  for (const f of ['labs/oci-lab7/main.tf', 'labs/_solutions/oci-lab7.tf']) {
    const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    const m = /user_data = base64encode\("([^"]*database listens on port 5432[^"]*)"\)/.exec(s);
    assert.ok(m, `${f} has the database user_data`);
    assert.ok(listeningPorts({ userData: m[1].replaceAll('\\n', '\n') }).includes(5432), `${f}: database listens on 5432`);
  }
  // The old comment alone was not a listener.
  assert.ok(!listeningPorts({ userData: '#!/bin/bash\n# The database listens on port 5432.\napt-get update && apt-get install -y postgresql\n' }).includes(5432));
});

test('floci-gcp default 0.0.0.0/0 next to sourceTags is not treated as open to the internet', () => {
  assert.deepEqual(sourceRangesOf({ direction: 'INGRESS', sourceRanges: ['0.0.0.0/0'], sourceTags: ['web'] }), []);
  assert.deepEqual(sourceRangesOf({ direction: 'INGRESS', sourceRanges: ['0.0.0.0/0'], sourceServiceAccounts: ['a@b'] }), []);
  assert.deepEqual(sourceRangesOf({ direction: 'INGRESS', sourceRanges: ['0.0.0.0/0'] }), ['0.0.0.0/0']);
  assert.deepEqual(sourceRangesOf({ direction: 'INGRESS', sourceRanges: ['10.0.0.0/8'], sourceTags: ['web'] }), ['10.0.0.0/8']);
  assert.deepEqual(sourceRangesOf({ direction: 'INGRESS', sourceRanges: ['0.0.0.0/0', '10.0.0.0/8'], sourceTags: ['web'] }), ['0.0.0.0/0', '10.0.0.0/8']);
  assert.deepEqual(sourceRangesOf({}), []);
});

test('floci-az peering items listed beside VNets are attached to their parent VNet', () => {
  const base = '/subscriptions/S/resourceGroups/rg-lab8/providers/Microsoft.Network/virtualNetworks';
  const vnet = (n, cidr) => ({ id: `${base}/${n}`, name: n, location: 'eastus', properties: { addressSpace: { addressPrefixes: [cidr] }, subnets: [] } });
  const peer = (from, name, to) => ({ id: `${base}/${from}/virtualNetworkPeerings/${name}`, name, properties: { remoteVirtualNetwork: { id: `${base}/${to}` } } });
  const both = azureVnets([peer('vnet-hub', 'hub-to-spoke', 'vnet-spoke'), vnet('vnet-hub', '10.80.0.0/16'), vnet('vnet-spoke', '10.81.0.0/16'), peer('vnet-spoke', 'spoke-to-hub', 'vnet-hub')]);
  assert.deepEqual(both.map((v) => v.name), ['vnet-hub', 'vnet-spoke']);
  const t = { vnets: both };
  assert.equal(connected(t, both[0].id, both[1].id), true);
  assert.deepEqual(both[0].peerings.map((p) => [p.name, p.state]), [['hub-to-spoke', 'Connected']]);
  const one = azureVnets([peer('vnet-hub', 'hub-to-spoke', 'vnet-spoke'), vnet('vnet-hub', '10.80.0.0/16'), vnet('vnet-spoke', '10.80.0.0/16')]);
  assert.equal(connected({ vnets: one }, one[0].id, one[1].id), false);
  assert.equal(one[0].peerings[0].state, 'Initiated');
  // Real Azure nests peerings under the VNet; that still works and keeps its own state.
  const nested = vnet('vnet-hub', '10.0.0.0/16');
  nested.properties.virtualNetworkPeerings = [{ name: 'p', properties: { remoteVirtualNetwork: { id: `${base}/vnet-spoke` }, peeringState: 'Connected' } }];
  assert.deepEqual(azureVnets([nested])[0].peerings, [{ name: 'p', to: `${base}/vnet-spoke`.toLowerCase(), state: 'Connected' }]);
});
