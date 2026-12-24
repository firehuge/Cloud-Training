import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { AWS_BIN, TF_BIN, TF_CLI_CONFIG, ENGINES, REGION, ROOT, DATA_DIR, TF_CONCURRENCY } from './config.js';
import { gatewayUrl, openAs } from './gateway.js';
import { UserError, credentials, engineHealth, projectDir, record } from './workspaces.js';

// ---------- command line parsing (no shell is ever involved) ----------
export function tokenize(line) {
  const out = []; let cur = '', has = false, q = null;
  const push = () => { if (has) out.push({ text: cur }); cur = ''; has = false; };
  const src = line.replace(/\\\r?\n/g, ' ');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && '"\\$`'.includes(src[i + 1])) cur += src[++i];
      else cur += c;
    } else if (c === '"' || c === "'") { q = c; has = true; }
    else if (c === '\\' && i + 1 < src.length) { cur += src[++i]; has = true; }
    else if (/\s/.test(c)) push();
    else if (c === '|') { push(); out.push({ pipe: true }); }
    else if (';&<>`'.includes(c) || (c === '$' && src[i + 1] === '(')) throw new UserError(`"${c}" is not supported here. This console runs one command at a time; pipes to grep, head, tail and wc work.`);
    else { cur += c; has = true; }
  }
  if (q) throw new UserError('That command has an unclosed quote.');
  push();
  const stages = [[]];
  for (const t of out) t.pipe ? stages.push([]) : stages.at(-1).push(t.text);
  if (stages.some((s) => !s.length)) throw new UserError('Nothing to run.');
  return stages;
}
export const shellQuote = (a) => (/^[\w@%+=:,./-]+$/.test(a) ? a : `'${a.replace(/'/g, "'\\''")}'`);

const BLOCKED_GLOBALS = ['--endpoint-url', '--profile', '--ca-bundle'];
const NAME_ARGS = /^--[\w-]*(log-|name|path|prefix|key|role|resource|filter|message|cidr)/;
export function checkAws(args) {
  const [service] = args.filter((a) => !a.startsWith('-'));
  if (['configure', 'login', 'logout', 'sso', 'history'].includes(service)) throw new UserError(`"aws ${service}" is turned off: credentials and endpoint are already set for the simulated account.`);
  args.forEach((a, i) => {
    const flag = a.split('=')[0];
    // argparse also accepts shortened flags such as --endpoint, so compare as prefixes
    if (flag.length > 2 && flag.startsWith('--') && BLOCKED_GLOBALS.some((b) => b.startsWith(flag))) throw new UserError(`${flag} is turned off so that commands always go to the simulated account.`);
    const p = a.replace(/^(?:--[\w-]+=)?(?:[\w]+=)?(fileb?:\/\/)?/, '$1');
    const isFile = /^fileb?:\/\//.test(p), bare = p.replace(/^fileb?:\/\//, '');
    if (/(^|\/)\.\.(\/|$)/.test(bare) || bare.startsWith('~')) throw new UserError('Use files from your own project folder only.');
    if (bare.startsWith('/') && bare !== '/' && (isFile || (!NAME_ARGS.test(args[i - 1] || '') && !NAME_ARGS.test(flag) && fs.existsSync('/' + bare.split('/')[1])))) throw new UserError('Absolute file paths are turned off. Use files from your project folder, for example hello.txt.');
  });
}

const TF_COMMANDS = ['init', 'plan', 'apply', 'destroy', 'validate', 'fmt', 'state', 'output', 'show', 'version', 'providers', 'graph', 'import', 'taint', 'untaint', 'refresh', 'get'];
const TF_NEEDS_ENGINE = ['plan', 'apply', 'destroy', 'import', 'refresh'];
export function checkTf(args) {
  if (!TF_COMMANDS.includes(args[0])) throw new UserError(`terraform ${args[0] ?? ''} is not available here. Try: ${TF_COMMANDS.join(', ')}.`);
  for (const a of args.slice(1)) {
    if (/^--?(chdir|state|state-out|backup|plugin-dir|backend-config|from-module|var-file=.*[\\/])/.test(a) || /^\/|\.\.|:\/\//.test(a.replace(/^-[\w-]+=/, ''))) throw new UserError(`${a} is turned off in this lab environment.`);
  }
}

// ---------- learner files ----------
const FILE = /^(?!\.)(?!simulator_)(?!terraform\.tfstate)[\w.-]{1,60}\.(tf|tfvars|json|txt|html|py|js|mjs|yaml|yml|md|csv)$/;
export function checkFile(name, content) {
  if (!FILE.test(name) || name.endsWith('.tf.json')) throw new UserError('File names use letters, numbers, dots and dashes, and end in .tf, .tfvars, .json, .txt, .html, .py, .js, .yaml, .md or .csv.');
  if (typeof content !== 'string' || content.length > 200_000) throw new UserError('Files can be up to 200 KB.');
  if (!name.endsWith('.tf')) return;
  const code = content.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*(#|\/\/).*$/gm, '');
  if (/^\s*provisioner\b/m.test(code) || /[{;]\s*provisioner\b/.test(code)) throw new UserError('provisioner blocks are turned off here because they run commands on the training server. Use user_data instead, which is also what AWS recommends.');
  if (/\bbackend\s*"/.test(code) || /^\s*cloud\s*\{/m.test(code)) throw new UserError('Remote state backends are turned off here. State is kept in your project folder.');
  if (/\bmodule\s*"/.test(code)) throw new UserError('Modules are not available in the labs yet. Write the resources directly in this folder.');
}
export function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).filter((f) => f.isFile() && FILE.test(f.name) && !f.name.endsWith('.tf.json'))
    .map((f) => f.name).sort((a, b) => (b === 'main.tf') - (a === 'main.tf') || a.localeCompare(b))
    .map((name) => ({ name, content: fs.readFileSync(path.join(dir, name), 'utf8').slice(0, 200_000) }));
}

const TF_ENDPOINTS = ['ec2', 's3', 'iam', 'lambda', 'cloudwatchlogs', 'sts', 'elbv2', 'route53', 'sqs', 'sns', 'dynamodb', 'acm', 'wafv2', 'rds', 'kms', 'secretsmanager', 'ssm', 'events', 'cloudwatch'];
/**
 * The learner's files stay exactly as they would be for real AWS. This generated file is the only
 * thing that points Terraform at the simulator: Terraform merges *_override.tf into the matching block.
 */
export function writeOverride(dir, url) {
  const tf = listFiles(dir).filter((f) => f.name.endsWith('.tf')).map((f) => f.content.replace(/^\s*#.*$/gm, '')).join('\n');
  const hasProvider = /^\s*provider\s+"?aws"?\s*\{/m.test(tf);
  const body = `# Generated by Cloud Simulator. It sends the AWS provider to the simulated account.
# Delete this file and the rest of your code works against a real AWS account.
provider "aws" {
  region                      = "${REGION}"
  skip_credentials_validation = true
  skip_metadata_api_check     = true
  skip_requesting_account_id  = false
  s3_use_path_style           = true

  endpoints {
${TF_ENDPOINTS.map((s) => `    ${s.padEnd(14)} = "${url}"`).join('\n')}
  }
}
`;
  for (const f of ['simulator_override.tf', 'simulator_provider.tf']) fs.rmSync(path.join(dir, f), { force: true });
  fs.writeFileSync(path.join(dir, hasProvider ? 'simulator_override.tf' : 'simulator_provider.tf'), body);
  return body;
}

export async function childEnv(ws) {
  const c = await credentials(ws), home = path.join(ws.dir, 'home');
  fs.mkdirSync(home, { recursive: true });
  return {
    PATH: process.env.PATH, HOME: home, LANG: 'C.UTF-8', TERM: 'dumb',
    AWS_ENDPOINT_URL: ENGINES[ws.engine].url, AWS_ACCESS_KEY_ID: c.accessKeyId, AWS_SECRET_ACCESS_KEY: c.secretAccessKey,
    ...(c.sessionToken ? { AWS_SESSION_TOKEN: c.sessionToken } : {}),
    AWS_DEFAULT_REGION: REGION, AWS_REGION: REGION, AWS_PAGER: '', MANPAGER: 'cat', PAGER: 'cat', AWS_EC2_METADATA_DISABLED: 'true',
    AWS_CONFIG_FILE: path.join(ROOT, 'server', 'aws-config'), AWS_SHARED_CREDENTIALS_FILE: '/dev/null',
    CHECKPOINT_DISABLE: '1', TF_IN_AUTOMATION: '1',
    ...(TF_CLI_CONFIG ? { TF_CLI_CONFIG_FILE: TF_CLI_CONFIG } : {}),
  };
}

// ---------- execution ----------
const running = new Map();   // "workspace/project" -> child
let tfActive = 0; const tfQueue = [];
const tfSlot = async (emit) => {
  if (tfActive >= TF_CONCURRENCY) { emit('Waiting for another trainee\'s Terraform run to finish...\n'); await new Promise((r) => tfQueue.push(r)); } else tfActive++;
};
const tfRelease = () => { const next = tfQueue.shift(); if (next) next(); else tfActive--; };

export function stop(ws, project) {
  const child = running.get(`${ws.name}/${project}`);
  child?.kill('SIGINT');
  return !!child;
}
function exec(bin, args, { cwd, env, emit, key, timeout }) {
  return new Promise((resolve) => {
    const child = spawn(bin, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    if (key) running.set(key, child);
    let bytes = 0;
    const timer = setTimeout(() => { emit(`\nStopped: the command ran longer than ${timeout / 1000} seconds.\n`); child.kill('SIGINT'); setTimeout(() => child.kill('SIGKILL'), 10_000).unref(); }, timeout);
    for (const s of [child.stdout, child.stderr]) {
      s.setEncoding('utf8');
      s.on('data', (d) => { bytes += d.length; if (bytes < 2_000_000) emit(d); });
    }
    const done = (code) => { clearTimeout(timer); if (key) running.delete(key); resolve(code); };
    child.on('error', (e) => { emit(`Could not start ${path.basename(bin)}: ${e.message}\n`); done(127); });
    child.on('close', (code) => done(code ?? 130));
  });
}

const FILTERS = {
  grep(lines, args) {
    const flags = args.filter((a) => /^-[ivn]+$/.test(a)).join(''), [pat] = args.filter((a) => !/^-[ivn]+$/.test(a));
    if (!pat) throw new UserError('grep needs something to look for.');
    const ci = flags.includes('i'), needle = ci ? pat.toLowerCase() : pat;
    return lines.filter((l) => (ci ? l.toLowerCase() : l).includes(needle) !== flags.includes('v'));
  },
  head: (l, a) => l.slice(0, Number(a.join('').replace(/\D/g, '')) || 10),
  tail: (l, a) => l.slice(-(Number(a.join('').replace(/\D/g, '')) || 10)),
  wc: (l) => [String(l.length)],
  sort: (l) => [...l].sort(),
};

/** Runs one console line for a workspace and streams its output through emit(). Resolves to the exit code. */
export async function runLine(ws, project, line, emit, as = null) {
  const [[tool, ...args], ...filters] = tokenize(line);
  for (const [f] of filters) if (!FILTERS[f]) throw new UserError(`Pipes work with ${Object.keys(FILTERS).join(', ')} only. The AWS CLI's own --query option is the better tool for picking fields.`);
  let text = '';
  const sink = filters.length ? (d) => { text += d; } : emit;
  const code = await runTool(ws, project, tool, args, sink, emit, as);
  if (filters.length) {
    let lines = text.replace(/\n$/, '').split('\n');
    if (code === 0) for (const [f, ...a] of filters) lines = FILTERS[f](lines, a);
    emit(lines.length ? lines.join('\n') + '\n' : '');
  }
  record(ws, project, line.trim(), code, as?.principal.id);
  return code;
}

/** as: { t, principal } runs an AWS CLI command with that role's or user's permissions. */
async function runTool(ws, project, tool, args, sink, notify, as) {
  const cwd = projectDir(ws, project);
  if (as && /^(terraform|tflocal)$/.test(tool)) throw new UserError('Terraform needs broad permissions, so it runs as Admin here. Set "Run as" back to Admin.');
  if (tool === 'aws' || tool === 'awslocal') {
    checkAws(args);
    await requireEngine(ws);
    const env = await childEnv(ws);
    if (args.includes('logs') && gatewayUrl[ws.engine]) env.AWS_ENDPOINT_URL = gatewayUrl[ws.engine];
    if (args.at(-1) !== 'help') {
      const door = as && await openAs({ engine: ws.engine, ...as });
      if (door) env.AWS_ENDPOINT_URL = door.url;
      try { return await exec(AWS_BIN, args, { cwd, env, emit: sink, timeout: 90_000 }); } finally { door?.close(); }
    }
    // Manual pages mark bold text by typing each letter twice with a backspace between
    let page = ''; const code = await exec(AWS_BIN, args, { cwd, env, emit: (d) => { page += d; }, timeout: 90_000 });
    sink(page.replace(/./g, ''));
    return code;
  }
  if (tool === 'terraform' || tool === 'tflocal') return runTerraform(ws, project, args, sink, notify);
  if (tool === 'ls') { sink(listFiles(cwd).map((f) => f.name).join('\n') + '\n'); return 0; }
  if (tool === 'cat') {
    const f = listFiles(cwd).find((x) => x.name === args[0]);
    sink(f ? f.content.replace(/\n?$/, '\n') : `cat: ${args[0] ?? ''}: no such file in this project\n`);
    return f ? 0 : 1;
  }
  if (tool === 'help') {
    sink('Commands: aws ..., terraform ..., ls, cat <file>\nPipes: | grep, | head, | tail, | sort, | wc -l\nEverything runs in your project folder against the simulated account.\n');
    return 0;
  }
  throw new UserError(`"${tool}" is not available. This console runs aws, terraform, ls, cat and help.`);
}
async function requireEngine(ws) {
  if (!(await engineHealth(ws.engine)).up) throw new UserError(`${ENGINES[ws.engine].label} is not answering yet. It can take up to a minute to start. Try again shortly.`, 503);
}

async function runTerraform(ws, project, args, emit, notify) {
  checkTf(args);
  const cwd = projectDir(ws, project), key = `${ws.name}/${project}`, cmd = args[0];
  if (running.has(key)) throw new UserError('Terraform is already running in this project.', 409);
  for (const f of listFiles(cwd)) checkFile(f.name, f.content);
  if (TF_NEEDS_ENGINE.includes(cmd)) await requireEngine(ws);
  if (['apply', 'destroy'].includes(cmd) && !args.includes('-auto-approve') && !args.includes('--auto-approve')) {
    emit(`This console cannot answer the yes/no question, so add -auto-approve:\n  terraform ${cmd} -auto-approve\nRun terraform plan first and read it. That is your chance to say no.\n`);
    return 1;
  }
  writeOverride(cwd, ENGINES[ws.engine].url);
  const extra = ['init', 'plan', 'apply', 'destroy', 'import', 'refresh'].includes(cmd) ? ['-input=false'] : [];
  if (running.has(key)) throw new UserError('Terraform is already running in this project.', 409);
  const placeholder = { kill() {} };
  running.set(key, placeholder);
  await tfSlot(notify);
  try {
    return await exec(TF_BIN, [cmd, ...extra, ...args.slice(1)], { cwd, env: await childEnv(ws), emit, key, timeout: 600_000 });
  } finally { if (running.get(key) === placeholder) running.delete(key); tfRelease(); }
}

export function tfState(dir) {
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dir, 'terraform.tfstate'), 'utf8'));
    return s.resources.flatMap((r) => r.instances.map((i) => ({
      address: `${r.mode === 'data' ? 'data.' : ''}${r.type}.${r.name}${i.index_key === undefined ? '' : `[${JSON.stringify(i.index_key)}]`}`,
      type: r.type, mode: r.mode, id: i.attributes?.id, attributes: i.attributes,
    })));
  } catch { return []; }
}
export const ensureData = () => fs.mkdirSync(DATA_DIR, { recursive: true });
