import http from 'node:http';
import { OCI } from './config.js';
import { caFile, openDoor } from './proxy-door.js';

/**
 * Terraform and the OCI CLI keep using the real Oracle host names, such as iaas.us-ashburn-1.oraclecloud.com and
 * identity.us-ashburn-1.oci.oraclecloud.com. HTTPS_PROXY sends them here, on localhost only (see proxy-door.js).
 * The gateway passes requests on to the simulator and keeps every workspace inside its own tenancy: floci-oci
 * decides which tenancy a request belongs to from the tenancy OCID in the signature's keyId, so the gateway
 * writes the workspace's tenancy there. The signature itself is not checked by the simulator.
 */
const SERVICES = ['iaas', 'network-load-balancer', 'objectstorage', 'kms', 'queue', 'streaming', 'logging', 'telemetry', 'telemetry-ingestion', 'cell-1', 'functions', 'containerengine', 'artifacts', 'iaas-api'];
const OCI_SERVICES = ['identity', 'vaults', 'secrets', 'dns'];
const REGION = '[a-z]{2}-[a-z]+-\\d+';
const HOST = new RegExp(`^(?:${SERVICES.join('|')})\\.${REGION}\\.oraclecloud\\.com$|^[a-z0-9-]+\\.compat\\.objectstorage\\.${REGION}\\.oraclecloud\\.com$|^(?:${OCI_SERVICES.join('|')}|secrets\.vaults)\\.${REGION}\\.oci\\.oraclecloud\\.com$`);
export const allowedHost = (host) => HOST.test(host);

let port = 0;
export const OCI_CA_FILE = caFile('oci-gateway');
/** The user name in the proxy address tells the gateway which tenancy a command may touch. */
export const ociProxyUrl = (tenancy) => `http://${tenancy}:x@127.0.0.1:${port}`;

const fail = (res, status, code, message) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify({ code, message })); };
export const signatureFor = (tenancy) => `Signature version="1",keyId="${tenancy}/ocid1.user.oc1..cloudsimulator/aa:bb:cc:dd:ee:ff:00:11:22:33:44:55:66:77:88:99",algorithm="rsa-sha256",headers="date (request-target) host",signature="Y2xvdWQtc2ltdWxhdG9y"`;
/** Puts the workspace's tenancy into the signature, whatever tenancy the learner's own settings name. */
export function bindTenancy(authorization, tenancy) {
  const key = /keyId="([^"/]*)\//i.exec(authorization || '');
  if (!key) return signatureFor(tenancy);
  if (/^st\$/i.test(key[1])) return null;
  return authorization.replace(/keyId="[^"/]*\//i, `keyId="${tenancy}/`);
}
/** Session tokens carry their own tenancy, so they are not accepted: the workspace's own key is always used instead. */
const TENANCY = /^ocid1\.tenancy\.oc1\.\.[a-z0-9]+$/;

async function forward(req, res, owner) {
  const host = req.headers.host?.replace(/:443$/, '').toLowerCase() || '';
  if (!allowedHost(host)) return fail(res, 403, 'NotAuthorized', 'This address is not part of the simulator.');
  if (!TENANCY.test(owner)) return fail(res, 403, 'NotAuthorized', 'This workspace has no simulated tenancy.');
  const path = req.url.split('?')[0];
  // These are the simulator's own doors, not OCI APIs. Pre-authenticated requests carry no signature.
  if (/^\/(_floci|_floci-oci|opc\/v[12])(\/|$)/.test(path)) return fail(res, 403, 'NotAuthorized', 'This address is not part of the simulator.');
  const headers = { ...req.headers, host };
  delete headers['proxy-authorization']; delete headers['proxy-connection'];
  if (/^\/p\//.test(path)) delete headers.authorization;
  else {
    const bound = bindTenancy(headers.authorization, owner);
    if (!bound) return fail(res, 403, 'NotAuthorized', 'Session tokens are not used here. The simulator signs in with your workspace key.');
    headers.authorization = bound;
  }
  const up = http.request(OCI.url + req.url, { method: req.method, headers }, (r) => { res.writeHead(r.statusCode, r.headers); r.pipe(res); r.on('error', () => res.destroy()); });
  up.on('error', () => (res.headersSent ? res.destroy() : fail(res, 503, 'ServiceUnavailable', 'The simulated Oracle Cloud engine did not answer.')));
  res.on('close', () => up.destroy());
  req.pipe(up);
}

export async function startOciGateway() {
  port = await openDoor({
    folder: 'oci-gateway', title: 'Cloud Simulator Oracle Cloud gateway', cloud: 'Oracle Cloud', allowed: allowedHost, handle: forward,
    names: ['*.oraclecloud.com', '*.oci.oraclecloud.com', ...['us-ashburn-1', 'us-phoenix-1', 'eu-frankfurt-1', 'uk-london-1'].flatMap((r) => [`*.${r}.oraclecloud.com`, `*.${r}.oci.oraclecloud.com`, `*.vaults.${r}.oci.oraclecloud.com`])],
    first: 'iaas.us-ashburn-1.oraclecloud.com',
    crashed: (res) => fail(res, 503, 'ServiceUnavailable', 'The simulated Oracle Cloud engine did not answer.'), plain: true,
  });
  return port;
}
