import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';

// An optional 4-8 digit PIN per workspace. Only a salted scrypt hash is stored, in the workspace's meta.json.
// A PIN keeps classmates out of each other's work. It is not a strong password: a short number can be guessed
// by anyone who can read the server's disk.
const COST = 32768, LENGTH = 32;
const derive = (pin, salt, cost) => scryptSync(pin, salt, LENGTH, { N: cost, r: 8, p: 1, maxmem: 256 * cost * 8 });

export const validPin = (pin) => typeof pin === 'string' && /^\d{4,8}$/.test(pin);
export function hashPin(pin) {
  if (!validPin(pin)) throw new TypeError('A PIN is 4 to 8 digits.');
  const salt = randomBytes(16);
  return { salt: salt.toString('hex'), hash: derive(pin, salt, COST).toString('hex'), cost: COST };
}
export function checkPin(pin, stored) {
  if (!validPin(pin) || !stored?.salt || !stored.hash) return false;
  return timingSafeEqual(derive(pin, Buffer.from(stored.salt, 'hex'), stored.cost || COST), Buffer.from(stored.hash, 'hex'));
}

/** Wrong guesses slow down: after 5 in a row the workspace waits 30 seconds, then twice as long each time, up to 15 minutes. */
const FREE = 5, fails = new Map();
export function waitSeconds(name, now = Date.now()) {
  const f = fails.get(name);
  return f && f.until > now ? Math.ceil((f.until - now) / 1000) : 0;
}
export function guess(name, pin, stored, now = Date.now()) {
  const wait = waitSeconds(name, now);
  if (wait) return { ok: false, wait };
  if (checkPin(pin, stored)) { fails.delete(name); return { ok: true, wait: 0 }; }
  const count = (fails.get(name)?.count || 0) + 1;
  fails.set(name, { count, until: count < FREE ? 0 : now + Math.min(900, 30 * 2 ** (count - FREE)) * 1000 });
  return { ok: false, wait: waitSeconds(name, now) };
}

// The key lives only in memory, so no file or export can leak it. After a server restart people enter their PIN again.
const KEY = randomBytes(32), COOKIE = 'cloud_simulator_unlocked', HOURS = 12;
const sign = (text) => createHmac('sha256', KEY).update(text).digest('base64url');
const same = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
// Tied to the stored hash, so changing the PIN locks every other browser again.
const proof = (ws) => sign(`${ws.name}:${ws.pin.hash}`).slice(0, 22);

function readCookie(req, now = Date.now()) {
  const raw = (req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(COOKIE + '='))?.slice(COOKIE.length + 1);
  const [body, mac] = (raw || '').split('.');
  if (!body || !mac || !same(mac, sign(body))) return {};
  try { const { until, open } = JSON.parse(Buffer.from(body, 'base64url')); return until > now ? open : {}; } catch { return {}; }
}
function writeCookie(req, res, open) {
  const body = Buffer.from(JSON.stringify({ until: Date.now() + HOURS * 3600_000, open: Object.fromEntries(Object.entries(open).slice(-20)) })).toString('base64url');
  // Caddy ends HTTPS and says so in this header. Plain HTTP installs could not use a Secure cookie.
  const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
  res.append('Set-Cookie', `${COOKIE}=${body}.${sign(body)}; Path=/api; HttpOnly; SameSite=Lax${secure}`);
}
export function isUnlocked(req, ws) {
  if (!ws.pin) return true;
  const given = readCookie(req)[ws.name];
  return typeof given === 'string' && same(given, proof(ws));
}
export function unlock(req, res, ws) { const open = readCookie(req); delete open[ws.name]; if (ws.pin) open[ws.name] = proof(ws); writeCookie(req, res, open); }
export function lock(req, res, ws) { const open = readCookie(req); delete open[ws.name]; writeCookie(req, res, open); }

/** Forgets the wrong-PIN counter of a deleted workspace. */
export function forgetPin(name) { fails.delete(name); }
