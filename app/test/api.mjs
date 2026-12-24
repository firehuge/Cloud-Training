// End-to-end test against a running server: does every lab the way a trainee would, on both engines.
// BASE=http://127.0.0.1:8088 ENGINES=localstack,moto LABS=lab1,... node test/api.mjs
import assert from 'node:assert/strict';

const BASE = process.env.BASE || 'http://127.0.0.1:8088', ws = 'test-' + Date.now().toString(36);
let passed = 0; const failures = [];
const check = (name, ok, info = '') => { if (ok) passed++; else { failures.push(name); console.log('  FAIL', name, String(info).slice(0, 900)); } };
async function call(path, method = 'GET', body, headers = {}) {
  const r = await fetch(BASE + '/api' + path, { method, headers: { 'x-workspace': ws, ...(body ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && JSON.stringify(body) });
  const text = await r.text(); let data; try { data = JSON.parse(text); } catch { data = text; }
  return { status: r.status, data };
}
async function stream(path, body) {
  const { data } = await call(path, 'POST', body), [text, tail] = String(data).split('\x1e');
  return { text, ...JSON.parse(tail || '{"code":99}') };
}
const run = (project, line, as) => stream('/run', { project, line, as });
const idOf = async (name) => (await call('/topology?fresh=1')).data.instances.find((i) => i.name === name)?.id;
const traceFrom = async (project, name, to, extra) => trace(project, to, { from: await idOf(name), ...extra });
const wait = async (what, fn, seconds = 60) => { for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 1500))) if (await fn()) return check(what, true); check(what, false, 'timed out'); };
const must = async (project, line, re) => { const r = await run(project, line); check(`${project}: ${line.slice(0, 90)}`, r.code === 0 && (!re || re.test(r.text)), r.text.slice(-900)); return r; };
const trace = async (project, to, extra = {}) => (await call('/trace', 'POST', { from: 'internet', to, project, ...extra })).data;
const verify = async (lab, want) => { const r = (await call(`/labs/${lab}/verify`, 'POST')).data, ok = r.steps.filter((s) => s.ok).map((s) => s.id); check(`${lab}: verified ${want}`, want === 'all' ? r.passed : JSON.stringify(ok) === JSON.stringify(want), JSON.stringify(r)); };
const edit = async (project, file, from, to) => { const f = (await call(`/projects/${project}/files`)).data.files.find((x) => x.name === file).content; assert.ok(from instanceof RegExp ? from.test(f) : f.includes(from), 'edit target missing'); await call(`/projects/${project}/files/${file}`, 'PUT', { content: f.replace(from, () => to) }); };
const labCmds = async (id) => (await call('/labs')).data.find((l) => l.id === id).steps;
const apply = async (p) => { await must(p, 'terraform init', /successfully initialized/); await must(p, 'terraform apply -auto-approve', /Apply complete/); const r = await run(p, 'terraform plan -detailed-exitcode'); check(`${p}: second plan is clean`, r.code === 0, r.text.slice(-900)); };

const LABS = {};
LABS.lab1 = async () => {
  await verify('lab1', []); await must('lab1', 'terraform init'); await must('lab1', 'terraform validate', /valid/); await must('lab1', 'terraform fmt'); await must('lab1', 'terraform plan', /6 to add/);
  await apply('lab1'); await must('lab1', (await labCmds('lab1'))[3].cmds[0], /igw-/); await verify('lab1', ['init', 'plan', 'apply', 'public']);
  await edit('lab1', 'main.tf', '  egress {', '  ingress {\n    from_port   = 80\n    to_port     = 80\n    protocol    = "tcp"\n    cidr_blocks = ["0.0.0.0/0"]\n  }\n\n  egress {');
  await must('lab1', 'terraform plan', /1 to change/); await must('lab1', 'terraform apply -auto-approve', /1 changed/); await verify('lab1', 'all');
};
LABS.lab2 = async () => {
  await apply('lab2'); const s = await labCmds('lab2');
  await must('lab2', s[1].cmds[0], /Enabled/); for (const c of s[2].cmds) await must('lab2', c); await edit('lab2', 'hello.txt', 'Hello', 'Second hello'); await must('lab2', s[3].cmds[0]); await must('lab2', s[3].cmds[1], /hello\.txt/);
  const r = await trace('lab2', s[4].url); check('lab2: a new bucket is private', r.status === 403, JSON.stringify(r)); await verify('lab2', 'all');
};
LABS.lab3 = async () => {
  await apply('lab3'); const s = await labCmds('lab3');
  let r = await trace('lab3', s[1].url); check('lab3: blocked first', r.code === 'ERR_CONNECTION_TIMED_OUT' && /Security group/.test(r.hops.at(-1).title), JSON.stringify(r));
  await must('lab3', s[2].cmds[0]); r = await trace('lab3', s[3].url); check('lab3: page loads', r.ok && /Lab 3 is live/.test(r.page?.html), JSON.stringify(r));
  r = await must('lab3', s[4].cmds[0], /REJECT/); check('lab3: the filter hides ACCEPT lines', !/ACCEPT/.test(r.text)); await must('lab3', s[5].cmds[0], /203\.0\.113\.0/); await verify('lab3', 'all');
};
LABS.lab4 = async () => {
  const s = await labCmds('lab4'); await must('lab4', s[0].cmds[0], /Account/); await apply('lab4'); for (const c of s[2].cmds) await must('lab4', c, /lab4-read-reports|s3:GetObject/); await must('lab4', s[3].cmds[0]);
  await edit('lab4', 'main.tf', 'Action   = "s3:GetObject"', 'Action   = ["s3:GetObject", "s3:PutObject"]'); await must('lab4', 'terraform apply -auto-approve', /1 changed/); await verify('lab4', 'all');
};
LABS.lab5 = async () => {
  await apply('lab5'); const s = await labCmds('lab5'); await must('lab5', s[1].cmds[0]);
  let r = await must('lab5', s[2].cmds[0], /ERROR/); check('lab5: only errors', !/INFO|WARN/.test(r.text), r.text); r = await must('lab5', s[3].cmds[0], /502/); check('lab5: only 5xx', !/401|:200/.test(r.text), r.text);
  r = await must('lab5', `aws logs filter-log-events --log-group-name /lab5/shop-api --filter-pattern '{ $.ms > 1000 }' --query 'length(events)'`, /^2$/m); await verify('lab5', 'all');
  const v = (await call('/logs?group=%2Flab5%2Fshop-api&pattern=' + encodeURIComponent('{ $.status >= 500 }'))).data; check('lab5: log viewer agrees', v.length === 2, JSON.stringify(v)); check('bad pattern is explained', (await call('/logs?group=x&pattern=a%3Db')).status === 400);
};
LABS.lab6 = async (engine) => {
  await apply('lab6'); const s = await labCmds('lab6'); await must('lab6', 'terraform state list', /aws_lambda_function\.fn/); await must('lab6', s[2].cmds[0]); await must('lab6', 'terraform plan', /changed-by-hand/); await verify('lab6', ['apply', 'state', 'drift', 'detect']);
  if (engine === 'localstack' && process.env.INVOKE) { const r = await run('lab6', 'aws lambda invoke --function-name lab6-resize out.json'); check('lab6: Lambda really runs', r.code === 0 && !/FunctionError/.test(r.text), r.text); await must('lab6', 'cat out.json', /Hello from Lambda/); }
  await must('lab6', 'terraform apply -auto-approve', /1 changed/); await verify('lab6', ['apply', 'state', 'drift', 'detect', 'repair']); await must('lab6', 'terraform destroy -auto-approve', /Destroy complete/); await verify('lab6', 'all');
};
LABS.lab7 = async (engine) => {
  if (engine !== 'moto') return;
  await apply('lab7'); const url = 'http://www.lab7-shop.example/'; let r = await trace('lab7', url); check('lab7: planted fault gives 504', r.status === 504, JSON.stringify(r)); await verify('lab7', ['apply', 'see']);
  await edit('lab7', 'main.tf', 'from_port       = 8080\n    to_port         = 8080', 'from_port       = 80\n    to_port         = 80'); await must('lab7', 'terraform apply -auto-approve', /1 changed/);
  const by = new Set(); for (let i = 0; i < 4; i++) { r = await trace('lab7', url); by.add(r.page?.servedBy); } check('lab7: both servers answer', r.ok && by.size === 2, JSON.stringify(r));
  const t = (await call('/topology?fresh=1')).data, w = t.instances.find((i) => i.name === 'lab7-web-1'); check('lab7: healthy on the canvas', t.tgs[0].targets.every((x) => x.health === 'healthy'));
  r = await stream('/act', { project: 'lab7', id: w.id, verb: 'stop' }); check('stop an instance', r.code === 0, r.text); r = await trace('lab7', url); check('lab7: survives one failure', r.ok && r.page.servedBy === 'lab7-web-2', JSON.stringify(r)); await verify('lab7', 'all'); await must('lab7', 'terraform destroy -auto-approve', /Destroy complete/);
};

const swap = async (p, pairs, re = /Apply complete/) => { for (const [a, b, f = 'main.tf'] of pairs) await edit(p, f, a, b); await must(p, 'terraform apply -auto-approve', re); const r = await run(p, 'terraform plan -detailed-exitcode'); check(`${p}: plan is clean after the fix`, r.code === 0, r.text.slice(-900)); };
const stops = (name, r, re, code) => check(name, !r.ok && re.test(`${r.hops?.at(-1)?.title} ${r.hops?.at(-1)?.detail}`) && (!code || r.code.startsWith(code) || r.status === code), JSON.stringify(r).slice(0, 900));

LABS.lab8 = async () => {
  await apply('lab8'); let s = await labCmds('lab8'); const url = s[1].url, role = 'role:lab8-app-role';
  stops('lab8: no route to S3', await traceFrom('lab8', 'lab8-app', url), /no route/, 'ERR_CONNECTION_TIMED_OUT'); await verify('lab8', ['apply', 'blocked']);
  await swap('lab8', [['# ---------- storage ----------', s[2].hint + '\n\n# ---------- storage ----------']], /1 added/);
  let r = await traceFrom('lab8', 'lab8-app', url); stops('lab8: explicit deny', r, /Explicit Deny.*FreezeDuringAudit/, 403); check('lab8: goes through the endpoint', r.hops.some((h) => /^vpce-/.test(h.id)));
  r = (await call('/iam/evaluate', 'POST', { ...s[3].iam, project: 'lab8' })).data; check('lab8: IAM names the statement', r.decision === 'Explicit Deny' && r.matched.sid === 'FreezeDuringAudit' && r.matched.statement.Effect === 'Deny', JSON.stringify(r));
  r = await run('lab8', s[5].cmds[0], role); check('lab8: run as is denied', r.code !== 0 && /AccessDenied|403|Forbidden/.test(r.text), r.text); await verify('lab8', ['apply', 'blocked', 'endpoint', 'denied']);
  await swap('lab8', [[/      \{\n        Sid      = "FreezeDuringAudit"[\s\S]*?\n      \},\n/, '']]); await verify('lab8', ['apply', 'blocked', 'endpoint', 'denied']);
  await swap('lab8', [['Action   = "s3:*"\n        Resource = "*"', 'Action   = "s3:GetObject"\n        Resource = "${aws_s3_bucket.reports.arn}/reports/*"']]);
  r = await traceFrom('lab8', 'lab8-app', url); check('lab8: report loads', r.ok && /revenue/.test(r.page?.html), JSON.stringify(r)); r = await run('lab8', s[5].cmds[0], role); check('lab8: role can read', r.code === 0, r.text); await must('lab8', 'cat report.csv', /revenue/); r = await run('lab8', s[5].cmds[1], role); check('lab8: role cannot delete', r.code !== 0 && /AccessDenied/.test(r.text), r.text);
  r = await run('lab8', 'aws sts get-caller-identity', role); check('run as: identity', /assumed-role\/lab8-app-role/.test(r.text), r.text); r = await run('lab8', 'aws ec2 describe-vpcs', role); check('run as: EC2 is refused', r.code !== 0 && /UnauthorizedOperation/.test(r.text), r.text); r = await run('lab8', 'terraform plan', role); check('run as: Terraform is refused', r.code !== 0 && /Admin/.test(r.text), r.text); r = await run('lab8', 'aws s3 ls', 'role:nope'); check('run as: unknown role', r.code !== 0 && /no longer exists/.test(r.text), r.text);
  await verify('lab8', 'all'); await must('lab8', 'terraform destroy -auto-approve', /Destroy complete/);
};
LABS.lab9 = async (engine) => {
  if (engine !== 'moto') return;
  await apply('lab9'); let s = await labCmds('lab9'); const db = s[1].url;
  let r = await trace('lab9', db); check('lab9: database is open to the internet', r.ok && r.code === '200 Connected', JSON.stringify(r)); stops('lab9: app has no outbound rule', await traceFrom('lab9', 'lab9-app', db), /outbound/i, 'ERR_CONNECTION_TIMED_OUT'); await verify('lab9', ['apply', 'exposed']);
  await swap('lab9', [['  security_group_id = aws_security_group.db.id\n  cidr_ipv4         = "0.0.0.0/0"', '  security_group_id = aws_security_group.db.id\n  referenced_security_group_id = aws_security_group.app.id'], ['# "Just for a day', 'resource "aws_vpc_security_group_egress_rule" "app_to_db" {\n  security_group_id            = aws_security_group.app.id\n  referenced_security_group_id = aws_security_group.db.id\n  ip_protocol                  = "tcp"\n  from_port                    = 5432\n  to_port                      = 5432\n}\n\n# "Just for a day']]);
  r = await traceFrom('lab9', 'lab9-app', db); check('lab9: app connects', r.ok, JSON.stringify(r)); r = await traceFrom('lab9', 'lab9-app', db.replace('5432', '3306')); check('lab9: wrong port fails', !r.ok); await verify('lab9', ['apply', 'exposed', 'chain', 'web']);
  await swap('lab9', [['subnet_id      = aws_subnet.db[count.index].id\n  route_table_id = aws_route_table.public.id', 'subnet_id      = aws_subnet.db[count.index].id\n  route_table_id = aws_route_table.private.id'], ['publicly_accessible    = true', 'publicly_accessible    = false']]);
  stops('lab9: internet is locked out', await trace('lab9', db), /private address/); stops('lab9: web tier is kept out', await traceFrom('lab9', 'lab9-web', db), /outbound/i); s = await labCmds('lab9');
  r = await traceFrom('lab9', 'lab9-app', s[5].url); check('lab9: DynamoDB through the endpoint', r.ok && r.hops.some((h) => /^vpce-/.test(h.id)) && r.hops.some((h) => h.id === 'ddb:lab9-sessions'), JSON.stringify(r)); for (const c of s[5].cmds) { r = await run('lab9', c, s[5].as); check('lab9: ' + c.slice(0, 40), r.code === 0, r.text); } r = await run('lab9', 'aws dynamodb scan --table-name lab9-sessions', s[5].as); check('lab9: scan is refused', r.code !== 0 && /AccessDenied/.test(r.text), r.text);
  await verify('lab9', 'all'); await must('lab9', 'terraform destroy -auto-approve', /Destroy complete/);
};
LABS.lab10 = async (engine) => {
  if (engine !== 'localstack' || !process.env.INVOKE) return;
  await apply('lab10'); const s = await labCmds('lab10'), seen = (re) => async () => re.test((await call('/logs?group=%2Faws%2Flambda%2Flab10-worker&pattern=')).data.map?.((e) => e.message).join('\n'));
  await must('lab10', s[1].cmds[0], /MessageId/); await wait('lab10: Lambda processed the order', seen(/processed order 1001: 2 x keyboard/), 90); await must('lab10', s[2].cmds[0], /1001/); await verify('lab10', ['apply', 'send', 'logs']);
  await must('lab10', s[3].cmds[0]); await wait('lab10: bad order reaches the dead-letter queue', async () => (await call('/topology?fresh=1')).data.queues.find((q) => q.name === 'lab10-orders-dlq')?.waiting > 0, 90);
  await must('lab10', s[4].cmds[0], /1002/); await must('lab10', s[4].cmds[1], /qty/); await verify('lab10', ['apply', 'send', 'logs', 'poison', 'inspect']);
  await swap('lab10', [["order['qty']", "order.get('qty', 1)", 'worker.py']], /1 changed/); await must('lab10', s[5].cmds[0], /TaskHandle/); await wait('lab10: redriven order is processed', seen(/processed order 1002: 1 x mouse/), 90); await wait('lab10: verified all', async () => (await call('/labs/lab10/verify', 'POST')).data.passed, 20); await must('lab10', 'terraform destroy -auto-approve', /Destroy complete/);
};
LABS.lab11 = async () => {
  await apply('lab11'); let s = await labCmds('lab11'); stops('lab11: overlap', await traceFrom('lab11', 'lab11-web', s[1].url), /overlap|same range/i, 'ERR_CONNECTION_TIMED_OUT'); await verify('lab11', ['apply', 'fail']);
  await swap('lab11', [['"10.110.128.0/17"', '"10.111.0.0/16"']]); s = await labCmds('lab11'); stops('lab11: no way back', await traceFrom('lab11', 'lab11-web', s[1].url), /return|back|reply/i, 'ERR_CONNECTION_TIMED_OUT'); await verify('lab11', ['apply', 'fail', 'renumber']);
  await swap('lab11', [['destination_cidr_block    = "10.10.0.0/16"', 'destination_cidr_block    = aws_vpc.shop.cidr_block']]); const r = await traceFrom('lab11', 'lab11-web', s[1].url); check('lab11: API answers', r.ok && /Hello from the other VPC/.test(r.page?.html), JSON.stringify(r)); await verify('lab11', 'all'); await must('lab11', 'terraform destroy -auto-approve', /Destroy complete/);
};
LABS.lab12 = async (engine) => {
  if (engine !== 'moto') return;
  await apply('lab12'); const url = 'https://www.lab12-shop.example/', go = () => trace('lab12', url);
  stops('lab12: DNS points at an old server', await go(), /203\.0\.113\.50/, 'ERR_CONNECTION_TIMED_OUT'); await verify('lab12', ['apply', 'see']);
  await swap('lab12', [['  ttl     = 300\n  records = ["203.0.113.50"]\n', '\n  alias {\n    name                   = aws_lb.web.dns_name\n    zone_id                = aws_lb.web.zone_id\n    evaluate_target_health = true\n  }\n']]); stops('lab12: half a route', await go(), /route/i, 'ERR_CONNECTION_TIMED_OUT');
  await swap('lab12', [['"0.0.0.0/1"', '"0.0.0.0/0"']]); stops('lab12: 443 is closed', await go(), /443/, 'ERR_CONNECTION_TIMED_OUT');
  await swap('lab12', [['  egress {', '  ingress {\n    from_port   = 443\n    to_port     = 443\n    protocol    = "tcp"\n    cidr_blocks = ["0.0.0.0/0"]\n  }\n\n  egress {']]); stops('lab12: nothing listens on 443', await go(), /no listener/i, 'ERR_CONNECTION_TIMED_OUT');
  await swap('lab12', [['port              = 8443', 'port              = 443']]); stops('lab12: wrong name on the certificate', await go(), /lab12-shop\.example/, 'ERR_CERT_COMMON_NAME_INVALID'); await verify('lab12', ['apply', 'see', 'dns', 'path']);
  await swap('lab12', [['  domain_name       = local.domain\n', '  domain_name       = local.domain\n  subject_alternative_names = ["www.${local.domain}"]\n']]); let r = await go(); stops('lab12: WAF blocks', r, /WAF|web ACL|rule/i, 403); check('lab12: padlock is already green', r.tls?.ok);
  await swap('lab12', [['search_string         = "/"', 'search_string         = "/admin"']]); r = await go(); check('lab12: 200 OK with a valid certificate', r.ok && r.status === 200 && r.tls.ok && /The shop is back/.test(r.page.html), JSON.stringify(r)); r = await trace('lab12', url + 'admin'); check('lab12: /admin is still blocked', r.status === 403 && /WAF/.test(r.code), JSON.stringify(r)); r = await trace('lab12', 'http://www.lab12-shop.example/'); check('lab12: HTTP redirects to HTTPS', r.ok && r.tls?.ok, JSON.stringify(r)); r = await trace('lab12', url, { at: '2040-01-01' }); check('lab12: expired certificate', r.code === 'ERR_CERT_DATE_INVALID', JSON.stringify(r));
  await verify('lab12', 'all'); await must('lab12', 'terraform destroy -auto-approve', /Destroy complete/);
};

async function palette(engine) {
  const make = async (type, params) => { const r = await stream('/create', { project: 'sandbox', type, params }); check(`palette: ${type}`, r.code === 0 && (r.id || type === 'sgrule'), r.text.slice(-700)); return r.id; };
  const refuse = async (type, params, re) => { const r = await stream('/create', { project: 'sandbox', type, params }); check(`palette refuses: ${re}`, r.code !== 0 && re.test(r.text), r.text); };
  const vpc = await make('vpc', { name: 'hq', cidr: '10.90.0.0/16', internet: true }), a = await make('subnet', { vpc, name: 'pub-a', az: 'us-east-1a', public: true }), b = await make('subnet', { vpc, name: 'pub-b', az: 'us-east-1b', public: true }), priv = await make('subnet', { vpc, name: 'priv-a', az: 'us-east-1a' });
  await refuse('subnet', { vpc, name: 'dup', cidr: '10.90.0.0/24' }, /conflict/i); await refuse('subnet', { vpc, name: 'bad', cidr: '10.90.0.5/24' }, /host bits/); await refuse('vpc', { name: 'x', cidr: '10.0.0.0/8' }, /\/16 to \/28/);
  const sg = await make('sg', { vpc, name: 'web', port: '80', cidr: '0.0.0.0/0' }), i = await make('ec2', { name: 'web-1', subnet: a, sg, publicIp: true, web: true }), app = await make('ec2', { name: 'app-1', subnet: priv, sg, publicIp: false, web: true });
  let t = (await call('/topology?fresh=1')).data, web = t.instances.find((x) => x.id === i), inner = t.instances.find((x) => x.id === app);
  let r = await trace('sandbox', `http://${web.publicIp}/`); check('palette web server answers', r.ok && /Hello from web-1/.test(r.page.html), JSON.stringify(r));
  r = await trace('sandbox', `https://${web.publicIp}/`); check('443 is closed', r.code === 'ERR_CONNECTION_TIMED_OUT'); await make('sgrule', { sg, proto: 'tcp', port: '443', source: '0.0.0.0/0' }); r = await trace('sandbox', `https://${web.publicIp}/`); check('443 open but nothing listens', r.code === 'ERR_CONNECTION_REFUSED', JSON.stringify(r)); await make('sgrule', { sg, proto: 'tcp', port: '443', source: '0.0.0.0/0', remove: true });
  r = await trace('sandbox', 'https://example.com/', { from: app }); check('private server has no way out', !r.ok); await make('nat', { name: 'nat', subnet: a, private: priv }); r = await trace('sandbox', 'https://example.com/', { from: app }); check('NAT gives it one', r.ok, JSON.stringify(r));
  r = await trace('sandbox', `http://${inner.privateIp}/`, { from: i }); check('server to server', r.ok, JSON.stringify(r)); r = await trace('sandbox', `http://${inner.privateIp}/`); check('private address from outside', !r.ok);
  const v2 = await make('vpc', { name: 'branch', cidr: '10.91.0.0/16' }), s2 = await make('subnet', { vpc: v2, name: 'branch-a', az: 'us-east-1a' }), sg2 = await make('sg', { vpc: v2, name: 'branch-web', port: '80', cidr: '10.0.0.0/8' }), i2 = await make('ec2', { name: 'branch-1', subnet: s2, sg: sg2, web: true });
  t = (await call('/topology?fresh=1')).data; const far = t.instances.find((x) => x.id === i2).privateIp; r = await trace('sandbox', `http://${far}/`, { from: i }); check('VPCs are isolated', !r.ok);
  const v3 = await make('vpc', { name: 'clash', cidr: '10.90.0.0/16' }); await make('subnet', { vpc: v3, name: 'c', az: 'us-east-1a' }); await refuse('tgw', { name: 't', vpcs: [vpc, v3] }, /overlap/); await make('tgw', { name: 'core', vpcs: [vpc, v2], routes: true }); r = await trace('sandbox', `http://${far}/`, { from: i }); check('transit gateway joins them', r.ok, JSON.stringify(r));
  const bucket = await make('s3', { name: 'pal-' + ws, versioning: true }); await make('upload', { bucket, file: 'note.txt', text: 'hi' }); t = (await call('/topology?fresh=1')).data; check('upload shows up', t.buckets.find((b) => b.id === bucket)?.objects[0]?.key === 'note.txt'); 
  if (engine === 'moto' || process.env.INVOKE) await make('lambda', { name: 'hello' });
  await make('dns', { host: 'www.pal.example', target: i }); r = await trace('sandbox', 'http://www.pal.example/'); check('DNS name works', r.ok, JSON.stringify(r)); r = await trace('sandbox', 'http://nope.pal.example/'); check('missing DNS record', r.code === 'ERR_NAME_NOT_RESOLVED');
  if (engine === 'moto') { await refuse('alb', { name: 'one', subnets: [a], sg }, /two Availability Zones/); await make('alb', { name: 'pal-alb', subnets: [a, b], sg, targets: [app] }); await make('dns', { host: 'shop.pal.example', target: 'alb:pal-alb' }); r = await trace('sandbox', 'http://shop.pal.example/'); check('palette load balancer works', r.ok && r.page.servedBy === 'app-1', JSON.stringify(r)); }
  // endpoints, peering, databases, messaging, certificates and web firewalls
  await refuse('peering', { name: 'p', vpcs: [vpc, v3] }, /overlap/); const v4 = await make('vpc', { name: 'lab-net', cidr: '10.92.0.0/16' }); const pcx = await make('peering', { name: 'hq-lab', vpcs: [vpc, v4], routes: true }); t = (await call('/topology?fresh=1')).data; check('peering is active', t.peerings.find((p) => p.id === pcx)?.state === 'active');
  await make('endpoint', { vpc: v2, svc: 's3' }); await refuse('endpoint', { vpc: v2, svc: 's3' }, /already/); await make('sgrule', { sg: sg2, proto: 'tcp', port: '443', source: '10.91.0.0/16' }); const ep = await make('endpoint', { vpc: v2, svc: 'sqs', subnet: s2, sg: sg2 });
  await make('ddb', { name: 'pal-table', key: 'id' }); r = await trace('sandbox', 'https://sqs.us-east-1.amazonaws.com/', { from: i2 }); check('interface endpoint is used', r.hops.some((h) => h.id === ep), JSON.stringify(r));
  await make('sqs', { name: 'pal-orders', dlq: true, fn: engine === 'moto' || process.env.INVOKE ? 'lambda:hello' : '' }); await make('sns', { name: 'pal-events', queues: ['sqs:pal-orders'] }); await must('sandbox', `aws sns publish --topic-arn arn:aws:sns:us-east-1:${t.account}:pal-events --message hi`, /MessageId/);
  t = (await call('/topology?fresh=1')).data; check('queue has a dead-letter queue', /pal-orders-dlq$/.test(t.queues.find((q) => q.name === 'pal-orders')?.dlq)); check('topic feeds the queue', t.topics.find((n) => n.name === 'pal-events')?.subs[0]?.endpoint === t.queues.find((q) => q.name === 'pal-orders')?.arn);
  if (engine === 'moto') {
    await make('sgrule', { sg, proto: 'tcp', port: '443', source: '0.0.0.0/0' }); await refuse('https', { alb: 'alb:pal-alb', host: 'www.other.example' }, /hosted zone/); await make('https', { alb: 'alb:pal-alb', host: 'shop.pal.example' }); r = await trace('sandbox', 'https://shop.pal.example/'); check('palette certificate gives a padlock', r.ok && r.tls?.ok, JSON.stringify(r));
    await make('dns', { host: 'other.pal.example', target: 'alb:pal-alb' }); r = await trace('sandbox', 'https://other.pal.example/'); check('certificate for another name', r.code === 'ERR_CERT_COMMON_NAME_INVALID', JSON.stringify(r));
    await make('waf', { name: 'pal-waf', alb: 'alb:pal-alb', rule: 'sqli' }); r = await trace('sandbox', "https://shop.pal.example/?id=1' OR '1'='1"); check('WAF stops SQL injection', r.status === 403 && /WAF/.test(r.code), JSON.stringify(r)); r = await trace('sandbox', 'https://shop.pal.example/?id=1'); check('WAF lets normal requests through', r.ok, JSON.stringify(r));
    await refuse('rds', { name: 'x', engine: 'postgres', subnets: [a], sg }, /two Availability Zones/); await make('rds', { name: 'pal-db', engine: 'mysql', subnets: [a, b], sg }); await make('sgrule', { sg, proto: 'tcp', port: '3306', source: sg }); t = (await call('/topology?fresh=1')).data; const d = t.dbs.find((x) => x.name === 'pal-db'); r = await trace('sandbox', `${d.host}:3306`, { from: app }); check('MySQL answers on 3306', r.ok && r.hops.some((h) => h.id === 'db:pal-db'), JSON.stringify(r)); r = await trace('sandbox', `${d.host}:3306`); check('database is private', !r.ok);
  }
  const drop = async (id) => { const r = await stream('/act', { project: 'sandbox', id, verb: 'delete' }); check('delete ' + id, r.code === 0, r.text.slice(-500)); }; for (const id of ['sns:pal-events', 'sqs:pal-orders-dlq', 'ddb:pal-table', ep, pcx, ...(engine === 'moto' ? ['waf:pal-waf', 'db:pal-db'] : [])]) await drop(id);
  t = (await call('/topology?fresh=1')).data; check('deleted things are gone', !t.topics.length && !t.tables.length && !t.dbs.length && !t.wafs.length && !t.endpoints.some((e) => e.id === ep)); check('no topology errors', !t.errors.length, t.errors.join('; '));
}

/** Exam practice, progress, the evaluator and export/import. Needs no particular engine. */
async function product() {
  const { QUESTIONS } = await import('../public/questions.js'), qs = QUESTIONS.filter((q) => q.exam === 'clf').slice(0, 20), right = Object.fromEntries(qs.map((q) => [q.id, q.correct]));
  let r = (await call('/exam/answer', 'POST', { id: qs[0].id, picks: qs[0].correct })).data; check('right answer is saved', r.ok && r.answers[qs[0].id].ok); r = (await call('/exam/answer', 'POST', { id: qs[1].id, picks: [] })).data; check('empty answer is wrong', !r.ok); check('unknown question', (await call('/exam/answer', 'POST', { id: 'nope', picks: [0] })).status === 404);
  r = (await call('/exam/mock', 'POST', { exam: 'clf', ids: qs.map((q) => q.id), picks: { ...right, [qs[2].id]: [] }, seconds: 600 })).data; check('mock exam is graded', r.result.right === 19 && r.result.percent === 95 && r.result.domains.concepts.total > 0, JSON.stringify(r.result)); check('mock with foreign questions is refused', (await call('/exam/mock', 'POST', { exam: 'saa', ids: [qs[0].id], picks: {} })).status === 400);
  await must('sandbox', 'aws iam create-user --user-name ann'); const uid = 'user:ann', ask = async (b) => (await call('/iam/evaluate', 'POST', { principal: uid, action: 's3:GetObject', resource: 'arn:aws:s3:::x/y', ...b })).data;
  r = await ask({}); check('no policy means implicit deny', r.decision === 'Implicit Deny', JSON.stringify(r)); const doc = (Effect, Condition) => JSON.stringify({ Version: '2012-10-17', Statement: [{ Effect, Action: 's3:*', Resource: '*', Condition }] });
  r = await ask({ draft: doc('Allow') }); check('draft policy allows', r.decision === 'Allow' && r.matched.policy === 'your draft'); r = await ask({ draft: doc('Allow', { IpAddress: { 'aws:SourceIp': '203.0.113.0/24' } }), context: { 'aws:SourceIp': '198.51.100.1' } }); check('condition not met', r.decision === 'Implicit Deny' && r.near.length, JSON.stringify(r));
  for (const b of [{ action: 'x' }, { resource: 'nope' }, { draft: '{' }, { principal: 'user:none' }]) check('bad evaluator input ' + JSON.stringify(b), (await call('/iam/evaluate', 'POST', { principal: uid, action: 's3:GetObject', resource: '*', ...b })).status === 400);
  await must('sandbox', 'aws iam attach-user-policy --user-name ann --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess'); await call('/topology?fresh=1'); r = await ask({ action: 's3:PutObject' }); check('managed read-only policy: no writes', r.decision === 'Implicit Deny', JSON.stringify(r)); r = await ask({}); check('managed read-only policy: reads', r.decision === 'Allow', JSON.stringify(r));
  await call('/projects/sandbox/files/extra.tf', 'PUT', { content: '# from export\n' }); const x = (await call('/workspace/export')).data; check('export has files, progress and answers', x.version === 2 && Object.values(x.files).some((p) => p.sandbox?.['extra.tf']) && Object.keys(x.exam.answers).length === 20, JSON.stringify(x).slice(0, 300));
  const zip = await fetch(BASE + '/api/workspace/export?type=zip', { headers: { 'x-workspace': ws } }), bytes = new Uint8Array(await zip.arrayBuffer()); const { unzipSync } = await import('fflate'); check('zip has Terraform folders', Object.keys(unzipSync(bytes)).some((n) => /^terraform\/\w+\/sandbox\/extra\.tf$/.test(n)));
  const other = { 'x-workspace': ws.slice(0, 18) + '-b' }, put = (b) => call('/workspace/import', 'POST', b, other); r = await put(x); check('import into another workspace', r.status === 200 && r.data.answers === 20 && r.data.files > 0, JSON.stringify(r)); r = (await call('/projects/sandbox/files', 'GET', null, other)).data; check('imported file is there', r.files.some((f) => f.name === 'extra.tf')); r = (await call('/progress', 'GET', null, other)).data; check('imported readiness', r.exam.readiness.clf.percent > 0 && r.labs.length === 12);
  for (const [n, b] of [['wrong format', { format: 'x' }], ['wrong version', { ...x, version: 1 }], ['path escape', { ...x, files: { moto: { sandbox: { '../../x.tf': '' } } } }], ['unknown project', { ...x, files: { moto: { '../etc': {} } } }], ['provisioner', { ...x, files: { moto: { sandbox: { 'a.tf': 'resource "aws_vpc" "x" {\n  provisioner "local-exec" {}\n}' } } } }]]) check('import refuses ' + n, (await put(b)).status === 400);
  r = (await call('/exam', 'DELETE')).data; check('answers can be cleared', !Object.keys(r.answers).length && r.readiness.clf.percent === 0); await must('sandbox', 'aws iam detach-user-policy --user-name ann --policy-arn arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess');
}

const h = (await call('/health')).data; console.log('tools', h.tools);
check('tools found', h.tools.aws && h.tools.terraform);
check('workspace name is required', (await call('/workspace', 'GET', null, { 'x-workspace': '../x' })).status === 400);
for (const bad of ['whoami', 'aws s3 ls; id', 'aws s3 ls --endpoint-url http://example.com', 'aws s3 cp /etc/passwd s3://x/', 'terraform console', 'terraform apply']) check(`refused: ${bad}`, (await run('sandbox', bad)).code !== 0);
check('provisioners refused', (await call('/projects/sandbox/files/a.tf', 'PUT', { content: 'resource "aws_vpc" "x" {\n  provisioner "local-exec" {}\n}' })).status === 400);
for (const engine of (process.env.ENGINES || 'localstack,moto').split(',')) {
  if (!h.engines[engine].up) { check(`${engine} is up`, false); continue; }
  await call('/workspace/engine', 'POST', { engine });
  for (const id of (process.env.LABS || 'lab1,lab2,lab3,lab4,lab5,lab6,lab7,lab8,lab9,lab10,lab11,lab12,palette,product').split(',')) { const t0 = Date.now(), before = failures.length; await ({ palette, product }[id] || LABS[id])(engine); console.log(`${engine} ${id}: ${failures.length === before ? 'ok' : 'FAILED'} (${((Date.now() - t0) / 1000).toFixed(0)}s)`); }
  const old = (await call('/workspace')).data.account; await call('/workspace/reset', 'POST'); const now = (await call('/workspace')).data; check('reset gives an empty new account', now.account !== old && !Object.keys(now.progress).length && !(await call('/topology')).data.instances.length);
}
console.log(`${passed} passed, ${failures.length} failed`); process.exit(failures.length ? 1 : 0);
