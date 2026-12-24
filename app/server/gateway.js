import http from 'node:http';
import { ENGINES } from './config.js';
import { compilePattern, PatternError } from './logpattern.js';
import { decide, denialMessage } from './iam-eval.js';
import { requestAction, denial, callerIdentity } from './iam-request.js';

/**
 * A pass-through in front of each engine, on localhost only, used for "aws logs" commands.
 * It answers one thing itself: the filter pattern of FilterLogEvents.
 */
export const gatewayUrl = {};
export async function startGateways() {
  for (const [name, engine] of Object.entries(ENGINES)) {
    const server = http.createServer((req, res) => handle(engine.url, req, res));
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    server.unref();
    gatewayUrl[name] = `http://127.0.0.1:${server.address().port}`;
  }
}
async function handle(base, req, res, guard) {
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    let body = Buffer.concat(chunks), match = null;
    const refused = guard?.(req, body);
    if (refused) { res.writeHead(refused.status, { 'content-type': refused.type, ...refused.headers }); return res.end(req.method === 'HEAD' ? undefined : refused.body); }
    if (/\.FilterLogEvents$/.test(req.headers['x-amz-target'] || '')) {
      const input = JSON.parse(body.toString() || '{}');
      if (input.filterPattern) {
        try { match = compilePattern(input.filterPattern); } catch (e) {
          if (!(e instanceof PatternError)) throw e;
          res.writeHead(400, { 'content-type': 'application/x-amz-json-1.1' });
          return res.end(JSON.stringify({ __type: 'InvalidParameterException', message: e.message }));
        }
        delete input.filterPattern; body = Buffer.from(JSON.stringify(input));
      }
    }
    const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => !['host', 'content-length', 'connection', 'accept-encoding', 'transfer-encoding', 'expect'].includes(k)));
    const r = await fetch(base + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
    let out = Buffer.from(await r.arrayBuffer());
    if (match && r.ok) { const data = JSON.parse(out.toString()); data.events = (data.events || []).filter((e) => match(e.message)); out = Buffer.from(JSON.stringify(data)); }
    // A reply to HEAD has no body, so its length has to come from the engine.
    const drop = [...(req.method === 'HEAD' ? [] : ['content-length']), 'transfer-encoding', 'connection', 'content-encoding', 'x-amz-crc32'];
    res.writeHead(r.status, Object.fromEntries([...r.headers].filter(([k]) => !drop.includes(k))));
    res.end(out);
  } catch (e) {
    res.writeHead(502, { 'content-type': 'application/json' }); res.end(JSON.stringify({ message: `The simulated AWS engine did not answer: ${e.message}` }));
  }
}

const VISITOR_IP = '198.51.100.24';
/**
 * "Run as": a private pass-through for one command that asks the IAM evaluator before every API call.
 * The engines store policies but do not enforce them, so this is where AccessDenied comes from.
 */
export async function openAs({ engine, t, principal }) {
  const who = principal.type === 'role' ? `arn:aws:sts::${t.account}:assumed-role/${principal.name}/packet-tracer` : principal.arn, log = [];
  const guard = (req, body) => {
    const r = requestAction({ method: req.method, url: req.url, headers: req.headers, body, account: t.account });
    if (!r) return denial('json', 'Cloud Simulator does not know which permission this call needs, so it is refused while you run as another identity. Switch back to Admin for it.');
    if (r.calls.some((c) => c.action === 'sts:GetCallerIdentity')) return callerIdentity(who, t.account);
    for (const c of r.calls) {
      const d = decide(t, { principal, action: c.action, resource: c.resource, context: { 'aws:SourceIp': VISITOR_IP, ...c.context } });
      log.push({ action: c.action, resource: c.resource, decision: d.decision });
      if (!d.allowed) return denial(r.proto, denialMessage(d, c.action, c.resource));
    }
    return null;
  };
  const server = http.createServer((req, res) => handle(ENGINES[engine].url, req, res, guard));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${server.address().port}`, who, log, close: () => { server.close(); server.closeAllConnections(); } };
}
