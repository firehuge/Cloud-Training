import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { AWS_BIN, AZ_BIN, AZURE, CLOUDS, CLOUD_NAMES, ENABLED_CLOUDS, GCLOUD_BIN, GCP, OCI, OCI_BIN, TF_BIN, TF_CLI_CONFIG, ENGINES, REGION, ROOT, DATA_DIR, TF_CONCURRENCY, howToEnable } from './config.js';
import { gatewayUrl, openAs } from './gateway.js';
import { CA_FILE, proxyUrl } from './azure-gateway.js';
import { GCP_CA_FILE, gcpProxyUrl } from './gcp-gateway.js';
import { OCI_CA_FILE, ociProxyUrl } from './oci-gateway.js';
import { tenancyId, UserError, credentials, engineHealth, projectDir, projectId, record, spaceOf, subscriptionId } from './workspaces.js';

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

const AZ_OFF = ['login', 'logout', 'cloud', 'config', 'configure', 'extension', 'upgrade', 'interactive', 'feedback', 'self-test', 'survey', 'find', 'init', 'ssh', 'bicep', 'local-context', 'cache', 'webapp ssh', 'aks install-cli', 'aks get-credentials', 'aks browse', 'account set', 'account clear', 'acr login', 'network bastion', 'storage copy', 'storage azcopy', 'storage blob sync', 'storage blob directory', 'functionapp devops-pipeline', 'devops', 'pipelines', 'repos', 'artifacts', 'boards'];
export function checkAz(args) {
  const cut = args.findIndex((a) => a.startsWith('-')), words = (cut < 0 ? args : args.slice(0, cut)).join(' ').toLowerCase();
  const off = AZ_OFF.find((x) => words === x || words.startsWith(x + ' '));
  if (off) throw new UserError(['login', 'logout', 'account set', 'account clear', 'config', 'configure', 'cloud'].includes(off) ? `"az ${off}" is turned off: you are already signed in to your own simulated subscription.` : `"az ${off}" is turned off in this training environment.`);
  // A global option before the command would hide the command from the check above.
  if (args[0]?.startsWith('-') && !['--version', '-v', '--help', '-h'].includes(args[0])) throw new UserError('Put the command first and the options after it.');
  args.forEach((a, i) => {
    // The Azure CLI reads a file wherever a value starts with @, and some options take file:// addresses.
    const value = a.replace(/^--?[\w-]+=/, ''), named = value.replace(/^[\w.-]+=/, ''), isFile = /^(@|file:\/\/)/i.test(value) || /^(@|file:\/\/)/i.test(named), bare = (isFile && !/^(@|file:\/\/)/i.test(value) ? named : value).replace(/^(@|file:\/\/)/i, '');
    if (/(^|\/)\.\.(\/|$)/.test(bare) || bare.startsWith('~')) throw new UserError('Use files from your own project folder only.');
    if (/(^|\/)(\.[^/.]|simulator_|terraform\.tfstate)/.test(bare)) throw new UserError('Hidden files and the files this app manages are off limits.');
    const nameLike = /^--?[\w-]*(path|scope|name|prefix|id|ids|resource|url|filter)$/.test(args[i - 1] || '');
    if (bare.startsWith('/') && (isFile || (!nameLike && !/^\/(subscriptions|providers)\//i.test(bare) && fs.existsSync('/' + bare.split('/')[1])))) throw new UserError('Absolute file paths are turned off. Use files from your project folder, for example hello.txt.');
  });
}

const GCLOUD_OFF = ['auth', 'config', 'init', 'components', 'interactive', 'info', 'feedback', 'survey', 'docker', 'emulators', 'cloud-shell', 'meta', 'source', 'builds', 'app', 'firebase', 'workstations', 'compute ssh', 'compute scp', 'compute copy-files', 'compute config-ssh', 'compute start-iap-tunnel', 'compute connect-to-serial-port', 'compute reset-windows-password', 'compute tpus', 'container clusters get-credentials', 'container hub', 'container fleet', 'functions deploy', 'sql connect', 'iam service-accounts keys', 'infra-manager', 'terraform', 'run'];
const GCLOUD_FLAGS = ['--account', '--access-token-file', '--configuration', '--credential-file-override', '--flags-file', '--impersonate-service-account', '--key-file', '--log-http', '--source'];
export function checkGcloud(args) {
  if (args[0]?.startsWith('-') && !['--version', '-v', '--help', '-h'].includes(args[0])) throw new UserError('Put the command first and the options after it.');
  const at = args.findIndex((a) => a.startsWith('-')), all = (at < 0 ? args : args.slice(0, at)).map((w) => w.toLowerCase()), words = (['alpha', 'beta'].includes(all[0]) ? all.slice(1) : all).join(' ');
  // Looking at the settings is fine. Changing them is not.
  const off = words !== 'config list' && GCLOUD_OFF.find((x) => words === x || words.startsWith(x + ' '));
  if (off) throw new UserError(['auth', 'config', 'init'].includes(off) ? `"gcloud ${off}" is turned off: you are already signed in to your own simulated project.` : `"gcloud ${off}" is turned off in this training environment.`);
  // Without this, an option in front of a subcommand would hide the subcommand from the check above.
  if (at >= 0 && GCLOUD_OFF.some((x) => x.includes(' ') && x.startsWith(words + ' ') && args.slice(at).some((a) => x.slice(words.length + 1).split(' ')[0] === a.toLowerCase()))) throw new UserError('Put the whole command first and the options after it.');
  args.forEach((a, i) => {
    const flag = a.split('=')[0];
    // gcloud also accepts shortened flags such as --impersonate, so compare as prefixes.
    if (flag.length > 3 && flag.startsWith('--') && GCLOUD_FLAGS.some((b) => b === flag || (b.startsWith(flag) && !['--source', '--account'].includes(b)))) throw new UserError(`${flag} is turned off so that commands always go to your simulated project.`);
    if (/^gs:\/\//.test(a)) return;
    // Lists such as --metadata-from-file=startup-script=web.sh,other=b.sh hold more than one file name.
    for (const part of a.replace(/^--?[\w-]+=/, '').split(',')) for (const bare of [part, part.replace(/^[\w.-]+=/, '')].map((s) => s.replace(/^file:\/\//i, ''))) {
      if (/^gs:\/\//.test(bare)) continue;
      if (/(^|\/)\.\.(\/|$)/.test(bare) || bare.startsWith('~')) throw new UserError('Use files from your own project folder only.');
      if (/^(\.\/)?(\.[^/.]|simulator_|terraform\.tfstate)/.test(bare)) throw new UserError('Hidden files and the files this app manages are off limits.');
      const nameLike = /^--?[\w-]*(path|paths|name|prefix|filter|format|network|subnet|role|member|request-path)$/;
      if (bare.startsWith('/') && !nameLike.test(args[i - 1] || '') && !nameLike.test(flag) && fs.existsSync('/' + bare.split('/')[1])) throw new UserError('Absolute file paths are turned off. Use files from your project folder, for example hello.txt.');
    }
  });
  const target = args.filter((a) => !a.startsWith('-')).at(-1) || '';
  // Whole folders could bring files that the editor would have refused.
  if (/^storage (cp|mv|rsync)\b/.test(words) && !target.startsWith('gs://') && (/^storage rsync/.test(words) || args.some((a) => /^(-[a-zA-Z]*[rR]|--recursive)$/.test(a)))) throw new UserError('Download files one by one. Copying whole folders to the project folder is turned off.');
}

const OCI_OFF = ['setup', 'session', 'raw-request'];
const OCI_FLAGS = ['--config-file', '--profile', '--endpoint', '--auth', '--cli-rc-file', '--proxy', '--cert-bundle'];
export function checkOci(args) {
  if (args[0]?.startsWith('-') && !['--version', '-v', '--help', '-h'].includes(args[0])) throw new UserError('Put the command first and the options after it.');
  const at = args.findIndex((a) => a.startsWith('-')), words = (at < 0 ? args : args.slice(0, at)).join(' ').toLowerCase();
  const off = OCI_OFF.find((x) => words === x || words.startsWith(x + ' '));
  if (off) throw new UserError(`"oci ${off}" is turned off: you are already signed in to your own simulated tenancy.`);
  args.forEach((a, i) => {
    const flag = a.split('=')[0];
    if (flag.length > 3 && flag.startsWith('--') && OCI_FLAGS.some((b) => b === flag || b.startsWith(flag))) throw new UserError(`${flag} is turned off so that commands always go to your simulated tenancy.`);
    const value = a.replace(/^--?[\w-]+=/, '');
    for (const bare of [value, value.replace(/^file:\/\//i, '')]) {
      if (/(^|\/)\.\.(\/|$)/.test(bare) || bare.startsWith('~')) throw new UserError('Use files from your own project folder only.');
      if (/^(\.\/)?(\.[^/.]|simulator_|terraform\.tfstate)/.test(bare)) throw new UserError('Hidden files and the files this app manages are off limits.');
      const nameLike = /^--?[\w-]*(name|id|query|filter|prefix|compartment)/;
      if (bare.startsWith('/') && !nameLike.test(args[i - 1] || '') && !nameLike.test(flag) && fs.existsSync('/' + bare.split('/')[1])) throw new UserError('Absolute file paths are turned off. Use files from your project folder, for example hello.txt.');
    }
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
  if (/^\s*provisioner\b/m.test(code) || /[{;]\s*provisioner\b/.test(code)) throw new UserError('provisioner blocks are turned off here because they run commands on the training server. Use a startup script (user_data on AWS, custom_data on Azure, metadata_startup_script on Google Cloud, user_data on Oracle Cloud) instead.');
  if (/\bbackend\s*"/.test(code) || /^\s*cloud\s*\{/m.test(code)) throw new UserError('Remote state backends are turned off here. State is kept in your project folder.');
  // Terraform reads files with the server's own rights, so keep it in the project folder.
  if (/\b(templatefile|file(set|exists|md5|sha1|sha256|sha512|base64(sha256|sha512)?)?)\s*\(\s*"(\/|~|[^"]*\.\.)/.test(code)) throw new UserError('Use files from your own project folder only, for example file("hello.txt").');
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
  fs.writeFileSync(path.join(dir, hasProvider ? 'simulator_override.tf' : 'simulator_provider.tf'), body);
  return body;
}

/**
 * Azure needs no endpoint settings at all: azure-gateway.js answers the real host names. The file only says
 * which subscription to use, and that Terraform should sign in as an app instead of asking the Azure CLI.
 */
function writeAzureOverride(dir, ws) {
  const tf = listFiles(dir).filter((f) => f.name.endsWith('.tf')).map((f) => f.content.replace(/^\s*#.*$/gm, '')).join('\n');
  const hasProvider = /^\s*provider\s+"?azurerm"?\s*\{/m.test(tf);
  const body = `# Generated by Cloud Simulator. It signs Terraform in to your own simulated subscription.
# Delete this file, run "az login" and set subscription_id, and the rest of your code works against real Azure.
provider "azurerm" {
${hasProvider ? '' : '  features {}\n\n'}  subscription_id = "${subscriptionId(ws)}"
  tenant_id       = "${AZURE.tenant}"
  client_id       = "${AZURE.client}"
  client_secret   = "${AZURE.secret}" # a made-up value that only the simulator accepts
  use_cli         = false
}
`;
  fs.writeFileSync(path.join(dir, hasProvider ? 'simulator_azure_override.tf' : 'simulator_azure_provider.tf'), body);
  return body;
}
/** Google Cloud works the same way: gcp-gateway.js answers the real host names, so only the project and a token are set here. */
function writeGcpOverride(dir, ws) {
  const tf = listFiles(dir).filter((f) => f.name.endsWith('.tf')).map((f) => f.content.replace(/^\s*#.*$/gm, '')).join('\n');
  const hasProvider = /^\s*provider\s+"?google"?\s*\{/m.test(tf);
  const body = `# Generated by Cloud Simulator. It signs Terraform in to your own simulated project.
# Delete this file, run "gcloud auth application-default login" and set project, and the rest of your code works
# against real Google Cloud.
provider "google" {
  project      = "${projectId(ws)}"${hasProvider ? '' : `\n  region       = "${GCP.region}"\n  zone         = "${GCP.zone}"`}
  access_token = "${GCP.token}" # a made-up value that only the simulator accepts
}
`;
  fs.writeFileSync(path.join(dir, hasProvider ? 'simulator_gcp_override.tf' : 'simulator_gcp_provider.tf'), body);
  return body;
}
/** Oracle Cloud works the same way: oci-gateway.js answers the real host names. The key is written next to the config, in the workspace home. */
function writeOciOverride(dir, ws) {
  const tf = listFiles(dir).filter((f) => f.name.endsWith('.tf')).map((f) => f.content.replace(/^\s*#.*$/gm, '')).join('\n');
  const hasProvider = /^\s*provider\s+"?oci"?\s*\{/m.test(tf);
  const key = ociKeyFile(ws);
  fs.writeFileSync(path.join(dir, 'simulator_oci_locals.tf'), `# Generated by Cloud Simulator. Your own simulated tenancy, which is also the root compartment.
locals {
  simulator_tenancy = "${tenancyId(ws)}"
}
`);
  const body = `# Generated by Cloud Simulator. It signs Terraform in to your own simulated tenancy.
# Delete this file and sign in with your own API key, and the rest of your code works against real Oracle Cloud.
provider "oci" {
  tenancy_ocid     = "${tenancyId(ws)}"
  user_ocid        = "${OCI.user}"
  fingerprint      = "${OCI.fingerprint}"
  private_key_path = "${key}"
${hasProvider ? '' : `  region           = "${OCI.region}"\n`}}
`;
  fs.writeFileSync(path.join(dir, hasProvider ? 'simulator_oci_override.tf' : 'simulator_oci_provider.tf'), body);
  return body;
}
export function writeOverrideFor(ws, dir) {
  // A download command could have left a file with a name like ours. Only what is written below may stay.
  for (const f of fs.readdirSync(dir)) if (/^simulator_.*\.tf(\.json)?$/.test(f)) fs.rmSync(path.join(dir, f), { force: true, recursive: true });
  if (ws.cloud === 'azure') return writeAzureOverride(dir, ws);
  if (ws.cloud === 'oci') return writeOciOverride(dir, ws);
  return ws.cloud === 'gcp' ? writeGcpOverride(dir, ws) : writeOverride(dir, ENGINES[ws.engine].url);
}

function azureEnv(ws) {
  const home = path.join(ws.dir, 'home'); fs.mkdirSync(home, { recursive: true });
  return {
    PATH: process.env.PATH, HOME: home, LANG: 'C.UTF-8', TERM: 'dumb', PAGER: 'cat', HTTPS_PROXY: proxyUrl(subscriptionId(ws)), HTTP_PROXY: proxyUrl(subscriptionId(ws)),
    SSL_CERT_FILE: CA_FILE, REQUESTS_CA_BUNDLE: CA_FILE, CHECKPOINT_DISABLE: '1', TF_IN_AUTOMATION: '1', ...(TF_CLI_CONFIG ? { TF_CLI_CONFIG_FILE: TF_CLI_CONFIG } : {}),
    ARM_SUBSCRIPTION_ID: subscriptionId(ws), ARM_TENANT_ID: AZURE.tenant, ARM_CLIENT_ID: AZURE.client, ARM_CLIENT_SECRET: AZURE.secret, ARM_USE_CLI: 'false',
    AZURE_CONFIG_DIR: path.join(home, `azure-${ws.azureGen}`), AZURE_CORE_COLLECT_TELEMETRY: 'false', AZURE_CORE_ONLY_SHOW_ERRORS: 'true', AZURE_CORE_NO_COLOR: 'true', AZURE_CORE_INSTANCE_DISCOVERY: 'false', AZURE_CORE_SURVEY_MESSAGE: 'false', AZURE_EXTENSION_USE_DYNAMIC_INSTALL: 'no', AZURE_DEFAULTS_LOCATION: AZURE.location,
  };
}
const signIns = new Map();
/** The Azure CLI needs one sign-in per workspace. It is done quietly before the first command. */
function signIn(ws) {
  const env = azureEnv(ws), dir = env.AZURE_CONFIG_DIR, done = path.join(dir, 'signed-in');
  if (fs.existsSync(done)) return Promise.resolve();
  if (!signIns.has(dir)) signIns.set(dir, (async () => {
    let said = ''; fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const code = await exec(AZ_BIN, ['login', '--service-principal', '-u', AZURE.client, '-p', AZURE.secret, '--tenant', AZURE.tenant, '-o', 'none'], { cwd: dir, env, emit: (d) => { said += d; }, timeout: 90_000 });
    if (code) { console.error(said.slice(0, 2000)); throw new UserError('Could not sign the Azure CLI in to the simulated subscription. Try again in a moment.', 503); }
    fs.writeFileSync(done, '');
  })().finally(() => signIns.delete(dir)));
  return signIns.get(dir);
}

function gcpEnv(ws) {
  const project = projectId(ws), home = path.join(ws.dir, 'home'), config = path.join(home, `gcloud-${ws.gcpGen}`), token = path.join(config, 'simulator-token');
  if (!fs.existsSync(token)) { fs.mkdirSync(config, { recursive: true, mode: 0o700 }); fs.writeFileSync(token, GCP.token, { mode: 0o600 }); }
  return {
    PATH: process.env.PATH, HOME: home, LANG: 'C.UTF-8', TERM: 'dumb', PAGER: 'cat', HTTPS_PROXY: gcpProxyUrl(project), HTTP_PROXY: gcpProxyUrl(project), NO_GCE_CHECK: 'true',
    SSL_CERT_FILE: GCP_CA_FILE, REQUESTS_CA_BUNDLE: GCP_CA_FILE, CLOUDSDK_CORE_CUSTOM_CA_CERTS_FILE: GCP_CA_FILE, CHECKPOINT_DISABLE: '1', TF_IN_AUTOMATION: '1', ...(TF_CLI_CONFIG ? { TF_CLI_CONFIG_FILE: TF_CLI_CONFIG } : {}),
    GOOGLE_PROJECT: project, GOOGLE_REGION: GCP.region, GOOGLE_ZONE: GCP.zone, GOOGLE_OAUTH_ACCESS_TOKEN: GCP.token,
    CLOUDSDK_CONFIG: config, CLOUDSDK_AUTH_ACCESS_TOKEN_FILE: token, CLOUDSDK_CORE_ACCOUNT: GCP.user, CLOUDSDK_CORE_PROJECT: project, CLOUDSDK_COMPUTE_REGION: GCP.region, CLOUDSDK_COMPUTE_ZONE: GCP.zone, CLOUDSDK_RUN_REGION: GCP.region,
    CLOUDSDK_CORE_CHECK_GCE_METADATA: 'false', CLOUDSDK_CORE_DISABLE_PROMPTS: '1', CLOUDSDK_CORE_DISABLE_USAGE_REPORTING: 'true', CLOUDSDK_CORE_DISABLE_FILE_LOGGING: 'true', CLOUDSDK_CORE_DISABLE_COLOR: 'true', CLOUDSDK_CORE_SHOW_STRUCTURED_LOGS: 'never',
    CLOUDSDK_COMPONENT_MANAGER_DISABLE_UPDATE_CHECK: 'true', CLOUDSDK_SURVEY_DISABLE_PROMPTS: 'true',
  };
}
/** One throwaway API key per workspace generation. The simulator does not verify it. */
function ociKeyFile(ws) {
  const home = path.join(ws.dir, 'home'), key = path.join(home, `oci-${ws.ociGen || 0}.pem`);
  if (!fs.existsSync(key)) {
    fs.mkdirSync(home, { recursive: true, mode: 0o700 });
    execFileSync('openssl', ['genrsa', '-out', key, '2048'], { stdio: 'ignore' });
    fs.chmodSync(key, 0o600);
  }
  return key;
}
function ociEnv(ws) {
  const tenancy = tenancyId(ws), home = path.join(ws.dir, 'home'), key = ociKeyFile(ws), config = path.join(home, `oci-${ws.ociGen || 0}.config`);
  fs.writeFileSync(config, `[DEFAULT]\nuser=${OCI.user}\nfingerprint=${OCI.fingerprint}\ntenancy=${tenancy}\nregion=${OCI.region}\nkey_file=${key}\n`, { mode: 0o600 });
  return {
    PATH: process.env.PATH, HOME: home, LANG: 'C.UTF-8', TERM: 'dumb', PAGER: 'cat', HTTPS_PROXY: ociProxyUrl(tenancy), HTTP_PROXY: ociProxyUrl(tenancy),
    SSL_CERT_FILE: OCI_CA_FILE, REQUESTS_CA_BUNDLE: OCI_CA_FILE, CURL_CA_BUNDLE: OCI_CA_FILE, CHECKPOINT_DISABLE: '1', TF_IN_AUTOMATION: '1', ...(TF_CLI_CONFIG ? { TF_CLI_CONFIG_FILE: TF_CLI_CONFIG } : {}),
    OCI_CLI_CONFIG_FILE: config, OCI_CLI_PROFILE: 'DEFAULT', OCI_CLI_SUPPRESS_FILE_PERMISSIONS_WARNING: 'True', SUPPRESS_LABEL_WARNING: 'True', OCI_CLI_AUTH: 'api_key',
    TF_VAR_tenancy_ocid: tenancy,
  };
}
export async function childEnv(ws) {
  if (ws.cloud === 'oci') return ociEnv(ws);
  if (ws.cloud === 'azure') return azureEnv(ws);
  if (ws.cloud === 'gcp') return gcpEnv(ws);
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

/** For the admin dashboard: how many Terraform runs hold a slot, how many wait for one, and which runs are going. */
export function getConcurrencyStatus() {
  const active = [...running.entries()].map(([key, child]) => {
    const [workspace, project] = key.split('/');
    // A run that waits for a free slot is listed with a placeholder that cannot be stopped yet.
    return { workspace, project, waiting: typeof child.kill === 'function' && child.pid === undefined };
  });
  return { max: TF_CONCURRENCY, running: tfActive, queued: tfQueue.length, active };
}
/** True while a console command or Terraform run of this workspace is going, or waiting for a free slot. */
export const workspaceRunning = (name) => [...running.keys()].some((k) => k.startsWith(name + '/'));
/** Suspend and restore share the Terraform slots, so together with the trainees they never run more than --concurrency at once. */
export const takeSlot = (emit = () => {}) => tfSlot(emit);
export const freeSlot = () => tfRelease();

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
  // A copy: switching cloud in another tab must not redirect a command that is already running.
  const space = spaceOf(ws); let text = '';
  const sink = filters.length ? (d) => { text += d; } : emit;
  const code = await runTool({ ...ws }, project, tool, args, sink, emit, as);
  if (filters.length) {
    let lines = text.replace(/\n$/, '').split('\n');
    if (code === 0) for (const [f, ...a] of filters) lines = FILTERS[f](lines, a);
    emit(lines.length ? lines.join('\n') + '\n' : '');
  }
  record(ws, project, line.trim(), code, as?.principal.id, space);
  return code;
}

const CLI = { aws: 'aws', azure: 'az', gcp: 'gcloud', oci: 'oci' }, CLI_NAME = { aws: 'AWS CLI', azure: 'Azure CLI', gcp: 'gcloud CLI', oci: 'OCI CLI' }, CLI_CLOUD = { aws: 'aws', awslocal: 'aws', az: 'azure', gcloud: 'gcp', oci: 'oci' };
const TF_PREFIX = { aws: 'aws', azure: 'azurerm', gcp: 'google', oci: 'oci' };
/** as: { t, principal } runs an AWS CLI command with that role's or user's permissions. */
async function runTool(ws, project, tool, args, sink, notify, as) {
  const cwd = projectDir(ws, project);
  if (as && /^(terraform|tflocal)$/.test(tool)) throw new UserError('Terraform needs broad permissions, so it runs as Admin here. Set "Run as" back to Admin.');
  const home = CLI_CLOUD[tool];
  if (home && home !== ws.cloud) throw new UserError(ENABLED_CLOUDS.includes(home) ? `This workspace is set to ${CLOUD_NAMES[ws.cloud]}. Pick ${CLOUD_NAMES[home]} at the top of the page to use the ${CLI_NAME[home]}.` : howToEnable(home));
  if (tool === 'oci') {
    checkOci(args);
    if (!args.some((a) => ['--help', '-h', '--version', '-v'].includes(a))) await requireEngine(ws);
    return exec(OCI_BIN, args, { cwd, env: ociEnv(ws), emit: sink, timeout: 300_000 });
  }
  if (tool === 'gcloud') {
    checkGcloud(args);
    if (!args.some((a) => ['--help', '-h', '--version', '-v'].includes(a))) await requireEngine(ws);
    return exec(GCLOUD_BIN, args, { cwd, env: gcpEnv(ws), emit: sink, timeout: 300_000 });
  }
  if (tool === 'az') {
    checkAz(args);
    if (!args.some((a) => ['--help', '-h', '--version', '-v'].includes(a))) { await requireEngine(ws); await signIn(ws); }
    return exec(AZ_BIN, args, { cwd, env: azureEnv(ws), emit: sink, timeout: 300_000 });
  }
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
    sink(`Commands: ${CLI[ws.cloud]} ..., terraform ..., ls, cat <file>\nPipes: | grep, | head, | tail, | sort, | wc -l\nEverything runs in your project folder against the simulated ${{ azure: 'subscription', gcp: 'project', oci: 'tenancy' }[ws.cloud] || 'account'}.\n`);
    return 0;
  }
  throw new UserError(`"${tool}" is not available. This console runs ${CLI[ws.cloud]}, terraform, ls, cat and help.`);
}
async function requireEngine(ws) {
  const space = spaceOf(ws);
  if (!(await engineHealth(space)).up) throw new UserError(`${ENGINES[space]?.label || `The simulated ${CLOUD_NAMES[space]} engine`} is not answering yet. It can take up to a minute to start. Try again shortly.`, 503);
}

async function runTerraform(ws, project, args, emit, notify) {
  checkTf(args);
  const cwd = projectDir(ws, project), key = `${ws.name}/${project}`, cmd = args[0];
  if (running.has(key)) throw new UserError('Terraform is already running in this project.', 409);
  // A download command could have put a file here that the editor would have refused.
  const strange = fs.readdirSync(cwd).find((f) => /\.tf(\.json)?$/.test(f) && !f.startsWith('simulator_') && (!FILE.test(f) || f.endsWith('.tf.json')));
  if (strange) throw new UserError(`Remove ${strange} first. Only .tf files with plain names are allowed.`);
  const files = listFiles(cwd); for (const f of files) checkFile(f.name, f.content);
  const code = files.filter((f) => f.name.endsWith('.tf')).map((f) => f.content.replace(/^\s*(#|\/\/).*$/gm, '')).join('\n');
  const other = CLOUDS.find((c) => c !== ws.cloud && new RegExp(`^\\s*(resource|data)\\s+"${TF_PREFIX[c]}_`, 'm').test(code));
  if (other) throw new UserError(ENABLED_CLOUDS.includes(other) ? `This project has ${TF_PREFIX[other]}_ resources, but the workspace is set to ${CLOUD_NAMES[ws.cloud]}. Pick ${CLOUD_NAMES[other]} at the top of the page, or use ${TF_PREFIX[ws.cloud]}_ resources.` : howToEnable(other));
  if (TF_NEEDS_ENGINE.includes(cmd)) await requireEngine(ws);
  if (['apply', 'destroy'].includes(cmd) && !args.includes('-auto-approve') && !args.includes('--auto-approve')) {
    emit(`This console cannot answer the yes/no question, so add -auto-approve:\n  terraform ${cmd} -auto-approve\nRun terraform plan first and read it. That is your chance to say no.\n`);
    return 1;
  }
  writeOverrideFor(ws, cwd);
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
