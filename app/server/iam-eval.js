// Decides an AWS request the way IAM does: explicit deny first, then resource policy, permissions
// boundary and identity policies. Pure functions, so every rule can be unit tested.
export const list = (x) => (x == null ? [] : Array.isArray(x) ? x : [x]);

/** Wildcard match with * and ?. Linear time, so a hostile pattern cannot stall the server. */
export function wild(pattern, text, ignoreCase = false) {
  let p = String(pattern), s = String(text), i = 0, j = 0, star = -1, mark = 0;
  if (ignoreCase) { p = p.toLowerCase(); s = s.toLowerCase(); }
  while (i < s.length) {
    if (j < p.length && p[j] === '*') { star = j++; mark = i; }
    else if (j < p.length && (p[j] === '?' || p[j] === s[i])) { i++; j++; }
    else if (star >= 0) { j = star + 1; i = ++mark; }
    else return false;
  }
  while (p[j] === '*') j++;
  return j === p.length;
}

const lower = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== undefined && v !== null && v !== '').map(([k, v]) => [k.toLowerCase(), list(v).map(String)]));
/** Fills in \${aws:username} and friends. Returns null when the request does not carry the value. */
function fill(value, ctx) {
  let missing = false;
  const out = String(value).replace(/\$\{([^}]*)\}/g, (_, body) => {
    if (['*', '?', '$'].includes(body)) return body;
    const [key, fallback] = body.split(/,(.*)/s), v = ctx[key.trim().toLowerCase()]?.[0];
    if (v !== undefined) return v;
    if (fallback !== undefined) return fallback.trim().replace(/^'|'$/g, '');
    missing = true; return '';
  });
  return missing ? null : out;
}

const ipNum = (s) => { const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(s); return m && m.slice(1).every((x) => x < 256) ? m.slice(1).reduce((a, x) => a * 256 + Number(x), 0) : null; };
const inRange = (ip, cidr) => { const [net, bits = '32'] = cidr.split('/'), a = ipNum(ip), b = ipNum(net); if (a === null || b === null) return false; const size = 2 ** (32 - Number(bits)); return Math.floor(a / size) === Math.floor(b / size); };
const when = (s) => (/^\d+$/.test(s) ? Number(s) * 1000 : Date.parse(s));
const arnLike = (p, s) => { const a = p.split(':'), b = s.split(':'); if (a.length < 6 || b.length < 6) return wild(p, s); return [0, 1, 2, 3, 4].every((i) => wild(a[i], b[i])) && wild(a.slice(5).join(':'), b.slice(5).join(':')); };
const OPS = {
  stringequals: (w, h) => w === h, stringequalsignorecase: (w, h) => w.toLowerCase() === h.toLowerCase(), stringlike: (w, h) => wild(w, h),
  arnequals: arnLike, arnlike: arnLike, bool: (w, h) => w.toLowerCase() === h.toLowerCase(), ipaddress: (w, h) => inRange(h, w),
  numericequals: (w, h) => +h === +w, numericlessthan: (w, h) => +h < +w, numericlessthanequals: (w, h) => +h <= +w, numericgreaterthan: (w, h) => +h > +w, numericgreaterthanequals: (w, h) => +h >= +w,
  dateequals: (w, h) => when(h) === when(w), datelessthan: (w, h) => when(h) < when(w), datelessthanequals: (w, h) => when(h) <= when(w), dategreaterthan: (w, h) => when(h) > when(w), dategreaterthanequals: (w, h) => when(h) >= when(w),
  binaryequals: (w, h) => w === h,
};
const NEGATED = { stringnotequals: 'stringequals', stringnotequalsignorecase: 'stringequalsignorecase', stringnotlike: 'stringlike', arnnotequals: 'arnequals', arnnotlike: 'arnlike', notipaddress: 'ipaddress', numericnotequals: 'numericequals', datenotequals: 'dateequals' };

/** Every operator and key in a Condition block has to hold. Returns the first one that does not. */
export function conditionsHold(condition, ctx) {
  for (const [op, keys] of Object.entries(condition || {})) {
    const m = /^(?:(ForAnyValue|ForAllValues):)?(\w+?)(IfExists)?$/i.exec(op); if (!m) return { ok: false, why: op + ' is not a condition operator' };
    const set = m[1]?.toLowerCase(), name = m[2].toLowerCase(), optional = !!m[3];
    for (const [key, wantRaw] of Object.entries(keys || {})) {
      const have = ctx[key.toLowerCase()], want = list(wantRaw).map((w) => fill(w, ctx)).filter((w) => w !== null);
      const shown = list(wantRaw).join(' or ');
      if (name === 'null') { if (want.some((w) => (w.toLowerCase() === 'true') === !have)) continue; return { ok: false, why: key + (have ? ' is present' : ' is missing') + ' in the request' }; }
      const negated = NEGATED[name], test = OPS[negated || name]; if (!test) return { ok: false, why: op + ' is not a condition operator this evaluator knows' };
      if (!have) { if (optional || negated || set === 'forallvalues') continue; return { ok: false, why: op + ' needs ' + key + ', which this request does not carry' }; }
      const one = (h) => (negated ? !want.some((w) => test(w, h)) : want.some((w) => test(w, h)));
      const ok = set === 'forallvalues' || (negated && set !== 'foranyvalue') ? have.every(one) : have.some(one);
      if (!ok) return { ok: false, why: key + ' is ' + have.join(', ') + ', and the condition is ' + op + ' ' + shown };
    }
  }
  return { ok: true };
}

/** 'direct' when the principal itself is named, 'account' when only its account is, false otherwise. */
export function principalMatches(el, principal) {
  if (el === '*') return 'direct';
  if (!el || typeof el !== 'object') return false;
  let best = false;
  for (const [kind, values] of Object.entries(el)) for (const v of list(values)) {
    if (kind === 'AWS') {
      if (v === '*' || v === principal.arn || (principal.sessionArn && v === principal.sessionArn)) return 'direct';
      if (principal.type !== 'service' && (v === principal.account || v === 'arn:aws:iam::' + principal.account + ':root')) best = 'account';
    } else if (kind === 'Service' && principal.type === 'service' && v === principal.name) return 'direct';
  }
  return best;
}

/** Tests one statement. Says how far it got, which is what makes a near miss easy to explain. */
function test(s, req, needsPrincipal) {
  let who = 'direct';
  if (needsPrincipal) {
    if (s.NotPrincipal) who = principalMatches(s.NotPrincipal, req.principal) ? false : 'direct'; else who = principalMatches(s.Principal, req.principal);
    if (!who) return { hit: false, reach: 0, why: 'it is for a different principal' };
  }
  const act = (a) => wild(a, req.action, true);
  const okAct = s.NotAction ? !list(s.NotAction).some(act) : list(s.Action).some(act);
  if (!okAct) return { hit: false, reach: 0, why: 'it does not cover ' + req.action };
  const res = (r) => { const v = fill(r, req.ctx); return v !== null && wild(v, req.resource); };
  const okRes = s.NotResource ? !list(s.NotResource).some(res) : s.Resource == null ? needsPrincipal : list(s.Resource).some(res);
  if (!okRes) return { hit: false, reach: 1, why: 'its Resource is ' + (list(s.Resource || s.NotResource).join(', ') || 'missing') + ', which does not match ' + req.resource };
  const c = conditionsHold(s.Condition, req.ctx);
  return c.ok ? { hit: true, who } : { hit: false, reach: 2, why: 'its condition is not met: ' + c.why };
}
function scan(policies, req, needsPrincipal) {
  const out = { allow: null, account: null, deny: null, near: [] };
  for (const p of policies) list(p.doc?.Statement).forEach((s, index) => {
    const r = test(s, req, needsPrincipal), ref = { policy: p.name, type: p.type, sid: s.Sid || null, index, effect: s.Effect, statement: s };
    if (!r.hit) { if (r.reach) out.near.push({ ...ref, why: r.why }); return; }
    if (s.Effect === 'Deny') out.deny ||= ref;
    else if (s.Effect === 'Allow') { if (r.who === 'direct') out.allow ||= ref; else out.account ||= ref; }
  });
  return out;
}
const label = (m) => (m.sid ? 'statement "' + m.sid + '"' : 'statement ' + (m.index + 1)) + ' in ' + m.policy;

/**
 * principal: { type: 'role' | 'user' | 'service', name, arn, account, policies: [{ name, type, doc }], boundary: { name, doc } | null }
 * resourcePolicy: { name, type, doc } or null. trust: true when that policy must agree on its own (role trust policies).
 */
export function evaluate({ principal, action, resource, context = {}, resourcePolicy = null, endpointPolicy = null, trust = false }) {
  const session = principal.type === 'role' ? 'arn:aws:sts::' + principal.account + ':assumed-role/' + principal.name + '/packet-tracer' : null;
  const ctx = lower({
    'aws:SecureTransport': 'true', 'aws:CurrentTime': new Date().toISOString(), 'aws:EpochTime': Math.floor(Date.now() / 1000), 'aws:RequestedRegion': 'us-east-1',
    'aws:PrincipalArn': principal.arn, 'aws:PrincipalAccount': principal.account, 'aws:PrincipalType': { role: 'AssumedRole', user: 'User' }[principal.type], 'aws:username': principal.type === 'user' ? principal.name : undefined, ...context,
  });
  const req = { principal: { ...principal, sessionArn: session }, action, resource, ctx }, steps = [], near = [];
  const done = (decision, reason, matched = null, source = null) => ({ decision, allowed: decision === 'Allow', reason, matched, source, steps, near: near.slice(0, 6), who: session || principal.arn });
  const id = scan(principal.policies || [], req, false), rp = resourcePolicy?.doc ? scan([resourcePolicy], req, true) : null;
  const pb = principal.boundary?.doc ? scan([{ ...principal.boundary, type: 'Permissions boundary' }], req, false) : null, ep = endpointPolicy?.doc ? scan([endpointPolicy], req, true) : null;
  near.push(...id.near, ...(rp?.near || []), ...(pb?.near || []));

  const denied = [['an identity-based policy', id.deny], ['a resource-based policy', rp?.deny], ['a permissions boundary', pb?.deny], ['a VPC endpoint policy', ep?.deny]].find(([, m]) => m);
  steps.push({ name: 'Explicit deny', ok: !denied, detail: denied ? 'Found in ' + label(denied[1]) + '. A Deny always wins, no matter how many Allows there are.' : 'No statement denies this request.' });
  if (denied) return done('Explicit Deny', label(denied[1]) + ' has Effect: Deny and matches this request.', denied[1], denied[0]);

  if (ep) {
    const ok = !!(ep.allow || ep.account); steps.push({ name: 'VPC endpoint policy', ok, detail: ok ? 'The endpoint lets this request through.' : 'The endpoint policy does not allow this request.' });
    if (!ok) return done('Implicit Deny', 'The policy on the VPC endpoint does not allow ' + action + ' on this resource.', null, 'a VPC endpoint policy');
  }
  if (rp) {
    const what = resourcePolicy.type || 'Resource policy';
    steps.push({ name: what, ok: rp.allow || rp.account ? true : trust ? false : null, detail: rp.allow ? 'Allowed by ' + label(rp.allow) + '.' : rp.account ? label(rp.account) + ' trusts the whole account, so the identity policy decides.' : 'Does not allow this request.' + (trust ? ' A role can only be assumed by someone its trust policy names.' : ' That is fine if an identity policy does.') });
    if (trust && !rp.allow && !rp.account) return done('Implicit Deny', 'The trust policy of the role does not name this principal, so nobody can grant it from the other side.', null, 'a resource-based policy');
  }
  // A resource policy that names the role itself is still limited by the boundary. One that names a user is not.
  const direct = rp?.allow || null;
  if (pb && !(direct && principal.type === 'user')) {
    const ok = !!pb.allow; steps.push({ name: 'Permissions boundary', ok, detail: ok ? 'Inside the boundary ' + principal.boundary.name + '.' : principal.boundary.name + ' does not include ' + action + '. A boundary caps what the policies can give.' });
    if (!ok) return done('Implicit Deny', 'The permissions boundary ' + principal.boundary.name + ' does not allow ' + action + '.', null, 'a permissions boundary');
  }
  if (direct) return done('Allow', 'Allowed by ' + label(direct) + ' (' + (resourcePolicy.type || 'resource policy') + ').', direct, 'a resource-based policy');
  if (principal.type === 'service') return done('Implicit Deny', 'The resource policy does not allow ' + principal.name + '.', null, 'a resource-based policy');
  steps.push({ name: 'Identity policies', ok: !!id.allow, detail: id.allow ? 'Allowed by ' + label(id.allow) + '.' : (principal.policies || []).length ? 'None of the ' + principal.policies.length + ' attached policies allows ' + action + ' on this resource.' : 'No policy is attached to this ' + principal.type + '.' });
  if (id.allow) return done('Allow', 'Allowed by ' + label(id.allow) + '.', id.allow, 'an identity-based policy');
  return done('Implicit Deny', 'No policy allows ' + action + ' on ' + resource + '. Everything that is not allowed is denied.', null, 'an identity-based policy');
}

/** The sentence AWS prints for a denied call. */
export function denialMessage(r, action, resource) {
  return 'User: ' + r.who + ' is not authorized to perform: ' + action + (resource === '*' ? '' : ' on resource: "' + resource + '"') + (r.decision === 'Explicit Deny' ? ' with an explicit deny in ' + r.source : r.source ? ' because no ' + r.source.replace(/^an? /, '') + ' allows the ' + action + ' action' : '');
}

/** Finds the policy that belongs to a resource, such as a bucket policy or a role trust policy. */
export function resourcePolicyFor(t, resource) {
  const s3 = /^arn:aws:s3:::([^/]+)/.exec(resource); if (s3) { const b = t.buckets.find((x) => x.name === s3[1]); return b?.policy ? { name: b.name + ' bucket policy', type: 'Bucket policy', doc: b.policy } : null; }
  const q = (t.queues || []).find((x) => x.arn === resource); if (q) return q.policy ? { name: q.name + ' queue policy', type: 'Queue policy', doc: q.policy } : null;
  const n = (t.topics || []).find((x) => x.arn === resource); if (n) return n.policy ? { name: n.name + ' topic policy', type: 'Topic policy', doc: n.policy } : null;
  const r = (t.principals || []).find((x) => x.type === 'role' && x.arn === resource); if (r) return { name: r.name + ' trust policy', type: 'Trust policy', doc: r.trust || { Statement: [] } };
  return null;
}
/** Evaluates a request against everything in the account. */
export function decide(t, { principal, action, resource, context, endpointPolicy }) {
  const p = typeof principal === 'string' ? (t.principals || []).find((x) => x.id === principal || x.arn === principal || x.name === principal) : principal;
  if (!p) return null;
  const trust = /^sts:AssumeRole$/i.test(action), rp = resourcePolicyFor(t, resource);
  return evaluate({ principal: p, action, resource, context, endpointPolicy, resourcePolicy: rp?.type === 'Trust policy' && !trust ? null : rp, trust });
}
