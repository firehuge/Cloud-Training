import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { DATA_DIR } from './config.js';

/**
 * What the Azure and Google Cloud gateways share. Terraform and the cloud CLIs keep using the real host names.
 * HTTPS_PROXY sends them to a door on localhost, which answers the names of one cloud with its own certificate
 * and refuses every other address. So learner code needs no changes and no command can reach the internet.
 */
export const caFile = (folder) => path.join(DATA_DIR, folder, 'ca-bundle.pem');

function certificate({ folder, title, names, first }) {
  const dir = path.join(DATA_DIR, folder), f = (n) => path.join(dir, n);
  if (!fs.existsSync(f('done'))) {
    fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    const ssl = (...a) => execFileSync('openssl', a, { cwd: dir, stdio: 'pipe' }), key = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:prime256v1', '-nodes'];
    fs.writeFileSync(f('ext'), `subjectAltName=${names.map((n) => 'DNS:' + n).join(',')}\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature\nextendedKeyUsage=serverAuth\nauthorityKeyIdentifier=keyid\n`);
    ssl('req', '-x509', ...key, '-keyout', 'ca.key', '-out', 'ca.pem', '-days', '3650', '-subj', `/CN=${title}`, '-addext', 'basicConstraints=critical,CA:TRUE', '-addext', 'keyUsage=critical,keyCertSign,cRLSign');
    ssl('req', ...key, '-keyout', 'leaf.key', '-out', 'leaf.csr', '-subj', `/CN=${first}`);
    ssl('x509', '-req', '-in', 'leaf.csr', '-CA', 'ca.pem', '-CAkey', 'ca.key', '-set_serial', String(Date.now()), '-days', '3649', '-extfile', 'ext', '-out', 'leaf.pem');
    // Only this certificate is trusted by the commands of this cloud: there is no real host they should ever reach.
    fs.copyFileSync(f('ca.pem'), caFile(folder)); fs.rmSync(f('ca.key')); fs.writeFileSync(f('done'), '');
  }
  return { key: fs.readFileSync(f('leaf.key')), cert: fs.readFileSync(f('leaf.pem')) };
}

/**
 * Opens the door and resolves to its port. The user name in the proxy address says whose subscription or project
 * a command may touch; handle(req, res, owner) gets it with every request. crashed(res) answers when handle fails.
 */
export async function openDoor({ folder, title, names, first, cloud, allowed, handle, crashed, plain = false }) {
  const inner = https.createServer(certificate({ folder, title, names, first }), (req, res) => handle(req, res, req.socket.owner).catch(() => { if (!res.headersSent) crashed(res); else res.destroy(); }));
  inner.on('secureConnection', (s) => { s.owner = s._parent?.owner; }); inner.on('tlsClientError', () => {});
  const refuse = `Cloud Simulator only connects to the simulated ${cloud} cloud.\n`;
  const door = http.createServer((req, res) => {
    // floci-oci hands out http:// management endpoints for vault keys. Those requests arrive here as plain proxy requests.
    let u = null; try { u = new URL(req.url); } catch { /* not a proxy request */ }
    const owner = Buffer.from((req.headers['proxy-authorization'] || '').replace(/^Basic /i, ''), 'base64').toString().split(':')[0].toLowerCase();
    if (!plain || !u || u.protocol !== 'http:' || !owner || !allowed(u.hostname.toLowerCase())) return res.writeHead(403, { 'content-type': 'text/plain' }).end(refuse);
    req.url = u.pathname + u.search; req.headers.host = u.host;
    Promise.resolve(handle(req, res, owner)).catch(() => { if (!res.headersSent) crashed(res); else res.destroy(); });
  });
  door.on('connect', (req, socket, head) => {
    socket.on('error', () => socket.destroy());
    const owner = Buffer.from((req.headers['proxy-authorization'] || '').replace(/^Basic /i, ''), 'base64').toString().split(':')[0].toLowerCase(), [host, p] = req.url.toLowerCase().split(':');
    if (!owner || p !== '443' || !allowed(host)) return socket.end(`HTTP/1.1 403 Forbidden\r\ncontent-length: ${refuse.length}\r\nconnection: close\r\n\r\n${refuse}`);
    socket.owner = owner; socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
    if (head.length) socket.unshift(head);
    inner.emit('connection', socket);
  });
  await new Promise((r) => door.listen(0, '127.0.0.1', r));
  door.unref();
  return door.address().port;
}
