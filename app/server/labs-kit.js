// Small helpers for the lab checks. c is the check context built in index.js.
export const ran = (c, re, more = () => true) => c.history.some((h) => h.project === c.lab.id && h.engine === c.t.engine && h.code === 0 && re.test(h.command) && more(h));
export const vpcNamed = (c, name) => c.t.vpcs.find((v) => v.name === name);
export const applied = (c, type) => c.state.some((r) => r.type === type && r.mode !== 'data');
export const say = (ok, yes, no) => ({ ok: !!ok, detail: ok ? yes : no });
export const bucket = (c, n) => c.t.buckets.find((b) => b.name === `cpt-lab${n}-${c.t.account}`);
export const tf = (...x) => x;
