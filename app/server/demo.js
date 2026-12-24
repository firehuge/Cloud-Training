import { targetHealth, isPublicSubnet } from './trace.js';

// Shown when no simulated AWS engine is reachable, so the canvas and the packet trace still work.
const all = [{ proto: '-1', from: null, to: null, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }];
const web = (name) => `#!/bin/bash\ndnf install -y nginx\ncat > /usr/share/nginx/html/index.html <<'HTML'\n<h1>Hello from ${name}</h1>\n<p>This is the built-in demo network.</p>\nHTML\n`;
export function demoTopology(engine) {
  const v = 'vpc-demo', inst = (n, subnet, ip) => ({ id: 'i-demo' + n, name: 'web-' + n, type: 't3.micro', state: 'running', vpc: v, subnet, privateIp: ip, publicIp: null, sgs: ['sg-demoweb'], eni: 'eni-demo' + n, userData: web('web-' + n), tags: {} });
  const t = {
    engine, account: '000000000000', region: 'us-east-1', demo: true, errors: [],
    vpcs: [{ id: v, name: 'demo-vpc', cidr: '10.0.0.0/16', isDefault: false }],
    subnets: [['a', '10.0.1.0/24', 'public-a'], ['b', '10.0.2.0/24', 'public-b'], ['c', '10.0.11.0/24', 'private-a'], ['d', '10.0.12.0/24', 'private-b']].map(([k, cidr, name], i) => ({ id: 'subnet-demo' + k, name, vpc: v, cidr, az: i % 2 ? 'us-east-1b' : 'us-east-1a' })),
    igws: [{ id: 'igw-demo', name: 'demo-igw', vpc: v }], nats: [], peerings: [], tgws: [], endpoints: [],
    rts: [{ id: 'rtb-demopub', name: 'public-rt', vpc: v, main: false, subnets: ['subnet-demoa', 'subnet-demob'], routes: [{ dest: '10.0.0.0/16', target: 'local', state: 'active' }, { dest: '0.0.0.0/0', target: 'igw-demo', state: 'active' }] }, { id: 'rtb-demomain', name: 'main', vpc: v, main: true, subnets: [], routes: [{ dest: '10.0.0.0/16', target: 'local', state: 'active' }] }],
    sgs: [{ id: 'sg-demoalb', name: 'alb-sg', vpc: v, ingress: [{ proto: 'tcp', from: 80, to: 80, cidrs: ['0.0.0.0/0'], sgs: [], prefixLists: [] }], egress: all }, { id: 'sg-demoweb', name: 'web-sg', vpc: v, ingress: [{ proto: 'tcp', from: 80, to: 80, cidrs: [], sgs: ['sg-demoalb'], prefixLists: [] }], egress: all }],
    nacls: [], instances: [inst(1, 'subnet-democ', '10.0.11.10'), inst(2, 'subnet-demod', '10.0.12.10')],
    albs: [{ id: 'alb:demo-alb', arn: 'demo-alb', name: 'demo-alb', dns: 'demo-alb.us-east-1.elb.amazonaws.com', scheme: 'internet-facing', vpc: v, sgs: ['sg-demoalb'], subnets: ['subnet-demoa', 'subnet-demob'], type: 'application', listeners: [{ arn: 'l', port: 80, protocol: 'HTTP', certs: [], rules: [], actions: [{ type: 'forward', tg: 'demo-tg' }] }] }],
    tgs: [{ id: 'tg:demo-tg', arn: 'demo-tg', name: 'demo-tg', vpc: v, port: 80, protocol: 'HTTP', type: 'instance', lbs: ['demo-alb'], alb: 'alb:demo-alb', hc: { path: '/', port: 'traffic-port', protocol: 'HTTP', matcher: '200' }, targets: [{ id: 'i-demo1', port: 80 }, { id: 'i-demo2', port: 80 }] }],
    zones: [{ id: 'zone:demo', name: 'shop.example', private: false, vpcs: [], records: [{ name: 'www.shop.example', type: 'A', alias: 'demo-alb.us-east-1.elb.amazonaws.com', values: [] }] }],
    buckets: [], roles: [], users: [], policies: [], lambdas: [], logGroups: [], principals: [], prefixLists: [], tables: [], queues: [], topics: [], mappings: [], dbs: [], certs: [], wafs: [],
  };
  for (const s of t.subnets) s.public = isPublicSubnet(t, s.id);
  for (const x of t.tgs[0].targets) Object.assign(x, targetHealth(t, t.albs[0], t.tgs[0], x));
  t.raw = Object.fromEntries([...t.vpcs, ...t.subnets, ...t.igws, ...t.rts, ...t.sgs, ...t.instances, ...t.albs, ...t.tgs, ...t.zones].map((x) => [x.id, x]));
  return t;
}
