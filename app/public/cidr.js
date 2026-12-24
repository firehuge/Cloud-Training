// IPv4 maths shared by the browser (subnet calculator) and the server (trace engine).
export const ipToInt = (ip) => {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip).trim());
  if (!m || m.slice(1).some((o) => +o > 255)) return null;
  return m.slice(1).reduce((n, o) => n * 256 + +o, 0);
};
export const intToIp = (n) => [24, 16, 8, 0].map((s) => Math.floor(n / 2 ** s) % 256).join('.');

export function parseCidr(text) {
  const [ip, bits] = String(text).trim().split('/');
  const addr = ipToInt(ip);
  if (addr === null || !/^\d{1,2}$/.test(bits ?? '') || +bits > 32) return null;
  const size = 2 ** (32 - +bits);
  const base = Math.floor(addr / size) * size;
  return { base, prefix: +bits, size, last: base + size - 1, aligned: base === addr, cidr: `${intToIp(base)}/${bits}` };
}
export const inCidr = (ip, cidr) => {
  const n = ipToInt(ip), c = parseCidr(cidr);
  return n !== null && c !== null && n >= c.base && n <= c.last;
};
export const overlaps = (a, b) => {
  const x = parseCidr(a), y = parseCidr(b);
  return !!x && !!y && x.base <= y.last && y.base <= x.last;
};
export const contains = (outer, inner) => {
  const x = parseCidr(outer), y = parseCidr(inner);
  return !!x && !!y && y.base >= x.base && y.last <= x.last;
};
/** The five addresses AWS keeps back in every subnet. */
export function awsReserved(cidr) {
  const c = parseCidr(cidr);
  if (!c || c.size < 8) return [];
  return [
    [c.base, 'Network address'],
    [c.base + 1, 'VPC router'],
    [c.base + 2, 'Amazon DNS (base of the VPC range + 2)'],
    [c.base + 3, 'Reserved for future use'],
    [c.last, 'Broadcast (not supported in a VPC, still reserved)'],
  ].map(([n, why]) => ({ ip: intToIp(n), why }));
}
/** Azure keeps five as well, for other reasons. */
export function azureReserved(cidr) {
  const why = ['Network address', 'Default gateway', 'Azure DNS', 'Azure DNS', 'Broadcast (not supported in a VNet, still reserved)'];
  return awsReserved(cidr).map((r, i) => ({ ...r, why: why[i] }));
}
/** Google Cloud keeps four: two at the start, and the last two. */
export function gcpReserved(cidr) {
  const c = parseCidr(cidr);
  if (!c || c.size < 8) return [];
  return [[c.base, 'Network address'], [c.base + 1, 'Default gateway'], [c.last - 1, 'Reserved for future use'], [c.last, 'Broadcast (not supported in a VPC, still reserved)']].map(([n, why]) => ({ ip: intToIp(n), why }));
}
/** Oracle Cloud keeps three: the network address, the default gateway, and the broadcast address. */
export function ociReserved(cidr) {
  const c = parseCidr(cidr);
  if (!c || c.size < 4) return [];
  return [[c.base, 'Network address'], [c.base + 1, 'Default gateway'], [c.last, 'Broadcast (not supported in a VCN, still reserved)']].map(([n, why]) => ({ ip: intToIp(n), why }));
}
export function splitCidr(cidr, newPrefix, limit = 256) {
  const c = parseCidr(cidr);
  if (!c || newPrefix < c.prefix || newPrefix > 32) return [];
  const size = 2 ** (32 - newPrefix);
  return Array.from({ length: Math.min(limit, c.size / size) }, (_, i) => `${intToIp(c.base + i * size)}/${newPrefix}`);
}
/** First free block of the wanted size inside a VPC, given the subnets already there. */
export function nextFree(vpcCidr, taken, prefix) {
  const c = parseCidr(vpcCidr);
  if (!c || prefix < c.prefix) return null;
  const size = 2 ** (32 - prefix);
  for (let b = c.base, i = 0; b + size - 1 <= c.last && i < 70000; b += size, i++) {
    const cand = `${intToIp(b)}/${prefix}`;
    if (!taken.some((t) => overlaps(t, cand))) return cand;
  }
  return null;
}
