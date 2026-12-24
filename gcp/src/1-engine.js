'use strict';
/* ===== GCP training simulator: engine (no DOM access in this section) ===== */
const PROJECT='acme-training';
const REGIONS={'us-central1':['us-central1-a','us-central1-b'],'us-east1':['us-east1-b','us-east1-c']};
/* Current GCP docs: IPv4 health probes come from 35.191.0.0/16. Google front ends (external LB traffic) use both ranges. */
const HC_RANGES=['35.191.0.0/16'];
const GFE_RANGES=['130.211.0.0/22','35.191.0.0/16'];
const GFE_IPS=['130.211.1.15','35.191.8.20'];
const API_IP='142.250.1.128';
const CLIENT_IP='203.0.113.10';
const MACHINES={'e2-micro':'2 shared vCPU, 1 GB','e2-medium':'2 shared vCPU, 4 GB','n2-standard-2':'2 vCPU, 8 GB'};
const STREAMS=['compute.googleapis.com/vpc_flows','compute.googleapis.com/firewall','loadbalancing.googleapis.com/requests','loadbalancing.googleapis.com/health_checks','cloudfunctions.googleapis.com/cloud-functions','storage.googleapis.com/access','pubsub.googleapis.com/delivery','cloudsql.googleapis.com/connections','cloudaudit.googleapis.com/activity','dns.googleapis.com/dns_queries','simulator/browser'];
const ROLES={
 'roles/owner':['*'],
 'roles/editor':['compute.*','storage.buckets.list','storage.buckets.create','storage.buckets.delete','cloudfunctions.*','pubsub.*','cloudsql.*','logging.logEntries.*'],
 'roles/viewer':['compute.instances.list','compute.instances.get','compute.networks.list','storage.buckets.list','cloudfunctions.functions.get','pubsub.topics.get','cloudsql.instances.get','logging.logEntries.list'],
 'roles/storage.objectViewer':['storage.objects.get','storage.objects.list'],
 'roles/storage.objectCreator':['storage.objects.create'],
 'roles/storage.objectAdmin':['storage.objects.*'],
 'roles/storage.admin':['storage.*'],
 'roles/compute.admin':['compute.*'],
 'roles/compute.networkAdmin':['compute.networks.*','compute.instances.list','compute.instances.get'],
 'roles/cloudfunctions.invoker':['cloudfunctions.functions.invoke'],
 'roles/cloudfunctions.developer':['cloudfunctions.functions.*'],
 'roles/pubsub.publisher':['pubsub.topics.publish'],
 'roles/pubsub.subscriber':['pubsub.subscriptions.consume'],
 'roles/cloudsql.client':['cloudsql.instances.connect','cloudsql.instances.get'],
 'roles/logging.viewer':['logging.logEntries.list']
};
const PERMS=['storage.objects.get','storage.objects.list','storage.objects.create','storage.objects.delete','storage.buckets.list','storage.buckets.create','storage.buckets.delete','compute.instances.list','compute.instances.get','compute.instances.create','compute.instances.start','compute.instances.stop','compute.instances.delete','compute.networks.list','compute.networks.create','cloudfunctions.functions.get','cloudfunctions.functions.invoke','cloudfunctions.functions.delete','pubsub.topics.get','pubsub.topics.publish','pubsub.subscriptions.consume','cloudsql.instances.get','cloudsql.instances.connect','logging.logEntries.list'];
const FN_KINDS={hello:'Hello API',gcs:'Write Object to GCS',pubsub:'Publish to Pub/Sub',slow:'Slow/Error Function'};
const COLLS=['vpcs','subnets','routes','firewall','nats','hubs','spokes','peerings','vms','backends','lbs','functions','buckets','sqls','topics','subs','principals','bindings','denies','zones','recs','wafs','certs','logs','events'];

let S=blank();
let clock=0; // when non-zero, log timestamps use it (seeding history)
let quietAudit=false;
function blank(){const s={v:1,preset:'empty',seq:1,ipn:10,rr:{},hstate:{},lab:null,done:{}};COLLS.forEach(c=>s[c]=[]);
 s.principals=[{id:'user:admin@acme.example',type:'user',name:'admin@acme.example'}];
 s.bindings=[{id:'b-owner',principal:'user:admin@acme.example',role:'roles/owner',resource:'project'}];return s;}
const now=()=>clock||Date.now();
const uid=p=>p+'-'+(S.seq++).toString(36)+Math.random().toString(36).slice(2,5);
const get=(c,id)=>S[c].find(x=>x.id===id);
const byName=(c,n)=>S[c].find(x=>x.name===n);
const nm=(c,id)=>{const o=get(c,id);return o?o.name:'(deleted)';};
function bad(m){const e=new Error(m);e.user=true;throw e;}

/* ---------- IP maths ---------- */
function ip2n(s){const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim());if(!m)return null;
 let n=0;for(let i=1;i<5;i++){if(+m[i]>255)return null;n=n*256+ +m[i];}return n;}
const n2ip=n=>[n/16777216,n/65536,n/256,n].map(x=>Math.floor(x)%256).join('.');
function cidr(s){const m=/^([\d.]+)(?:\/(\d{1,2}))?$/.exec(String(s).trim());if(!m)return null;const b=ip2n(m[1]);const p=m[2]===undefined?32:+m[2];
 if(b===null||p>32)return null;const size=2**(32-p);return{base:Math.floor(b/size)*size,bits:p,size,exact:b%size===0};}
const has=(c,ip)=>{const r=cidr(c),n=ip2n(ip);return !!r&&n!==null&&n>=r.base&&n<r.base+r.size;};
const covers=(a,b)=>{const x=cidr(a),y=cidr(b);return !!x&&!!y&&y.base>=x.base&&y.base+y.size<=x.base+x.size;};
const overlap=(a,b)=>{const x=cidr(a),y=cidr(b);return !!x&&!!y&&x.base<y.base+y.size&&y.base<x.base+x.size;};
const isPrivate=ip=>['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'].some(c=>has(c,ip));
const list=s=>Array.isArray(s)?s.slice():String(s||'').split(/[\s,]+/).filter(Boolean);
function chkCidr(s,label){const c=cidr(s);if(!c||!String(s).includes('/'))bad((label||'CIDR')+' "'+s+'" is not valid. Use a form like 10.10.1.0/24.');
 if(!c.exact)bad(s+' has host bits set. Did you mean '+n2ip(c.base)+'/'+c.bits+'?');return c;}
function chkName(coll,n,id,pattern){if(!(pattern||/^[a-z]([-a-z0-9]{0,61}[a-z0-9])?$/).test(n||''))bad('Name must be lowercase letters, numbers and hyphens, starting with a letter and not ending in a hyphen.');
 if(S[coll].some(x=>x.name===n&&x.id!==id))bad('"'+n+'" already exists.');}
function freeIp(sub){const c=cidr(sub.cidr);const used=new Set(S.vms.filter(v=>v.subnet===sub.id).map(v=>v.ip).concat(S.lbs.filter(l=>l.subnet===sub.id).map(l=>l.ip)));
 for(let i=2;i<c.size-2;i++){const ip=n2ip(c.base+i);if(!used.has(ip))return ip;}bad('Subnet '+sub.name+' has no free addresses (GCP reserves 4 per range).');}
function pubIp(){S.ipn++;return '198.51.100.'+(S.ipn%240+2);}
function chkPorts(p){list(p).forEach(x=>{const m=/^(\d+)(?:-(\d+))?$/.exec(x);if(!m||+m[1]>65535||+(m[2]||m[1])>65535||+(m[2]||m[1])<+m[1])bad('"'+x+'" is not a valid port or range. Use 80, 443 or 8000-8080.');});}
const portIn=(ports,p)=>{const l=list(ports);return !l.length||l.some(x=>{const[a,b]=x.split('-').map(Number);return p>=a&&p<=(b||a);});};
function chkPort(p,l){p=Number(p);if(!Number.isInteger(p)||p<1||p>65535)bad((l||'Port')+' must be between 1 and 65535.');return p;}

/* ---------- logging ---------- */
function log(stream,severity,resource,message,extra){const x=extra||{};
 S.logs.push({id:uid('log'),ts:now()+Math.floor(Math.random()*40),severity,stream,resource,message,status:x.status,disposition:x.disposition,payload:x.payload||{}});
 if(S.logs.length>1500)S.logs.splice(0,S.logs.length-1500);}
function audit(method,res){if(!quietAudit)log('cloudaudit.googleapis.com/activity','NOTICE',res,method+' '+res,{payload:{methodName:method,principalEmail:'admin@acme.example',resourceName:res}});}
function event(k,d){S.en=(S.en||0)+1;S.events.push(Object.assign({k,n:S.en},d));if(S.events.length>400)S.events.shift();}

/* every port a load balancer listens on: the main frontend plus the optional HTTPS one on the same address */
const lbFes=l=>[{proto:l.proto,port:l.port}].concat(l.https?[{proto:'HTTPS',port:443}]:[]);
const feText=l=>lbFes(l).map(f=>f.proto+' :'+f.port).join(', ');

/* ---------- routes ---------- */
function spokeOf(vpc){return S.spokes.find(s=>s.vpc===vpc);}
const peerActive=p=>S.peerings.some(q=>q.vpc===p.peer&&q.peer===p.vpc);
function effectiveRoutes(vpc){const R=[];
 S.subnets.filter(s=>s.vpc===vpc).forEach(s=>R.push({id:'sys-'+s.id,name:'subnet-route-'+s.name,dest:s.cidr,priority:0,hop:'local',kind:'subnet',rank:0,dstVpc:vpc}));
 S.routes.filter(r=>r.vpc===vpc).forEach(r=>R.push(Object.assign({kind:'static',rank:2},r)));
 const sp=spokeOf(vpc);
 if(sp)S.spokes.filter(o=>o.hub===sp.hub&&o.vpc!==vpc).forEach(o=>S.subnets.filter(s=>s.vpc===o.vpc).forEach(s=>{if(!list(o.exclude).some(c=>covers(c,s.cidr)))R.push({id:'ncc-'+s.id,name:'ncc-'+o.name+'-'+s.name,dest:s.cidr,priority:0,hop:'ncc-hub',target:sp.hub,kind:'ncc',rank:1,dstVpc:o.vpc});}));
 S.peerings.filter(p=>p.vpc===vpc&&peerActive(p)).forEach(p=>S.subnets.filter(s=>s.vpc===p.peer).forEach(s=>R.push({id:'peer-'+s.id,name:'peering-route-'+s.name,dest:s.cidr,priority:0,hop:'vpc-peering',target:p.id,kind:'peering',rank:1,dstVpc:p.peer})));
 return R.sort((a,b)=>cidr(b.dest).bits-cidr(a.dest).bits||a.rank-b.rank||a.priority-b.priority);}
function lookup(vpc,ip,tags){return effectiveRoutes(vpc).find(r=>has(r.dest,ip)&&(!list(r.tags).length||list(r.tags).some(t=>(tags||[]).includes(t))));}
/* where a private route really lands: static shortcuts resolve through the hub or an active peering */
function landing(vpc,r,ip){if(r.dstVpc)return r.dstVpc;
 const own=v=>S.subnets.some(s=>s.vpc===v&&has(s.cidr,ip));
 if(r.hop==='ncc-hub'){const sp=spokeOf(vpc);const o=sp&&S.spokes.find(x=>x.hub===sp.hub&&x.vpc!==vpc&&own(x.vpc)&&!S.subnets.some(s=>s.vpc===x.vpc&&has(s.cidr,ip)&&list(x.exclude).some(c=>covers(c,s.cidr))));return o?o.vpc:null;}
 if(r.hop==='vpc-peering'){const p=S.peerings.find(x=>x.vpc===vpc&&peerActive(x)&&own(x.peer));return p?p.peer:null;}
 return null;}

/* ---------- firewall ---------- */
/* peer may be an IP or a CIDR. For a CIDR, an ALLOW must cover all of it; a DENY matters if it touches any of it. */
function fwEval(vpc,dir,tags,peer,proto,port){
 const rules=S.firewall.filter(r=>r.vpc===vpc&&r.dir===dir&&r.enabled!==false).sort((a,b)=>a.priority-b.priority||(a.action==='DENY'?-1:1)-(b.action==='DENY'?-1:1));
 for(const r of rules){
  const rt=list(r.tags);if(rt.length&&!rt.some(t=>(tags||[]).includes(t)))continue;
  if(r.proto!=='all'&&r.proto!==proto)continue;
  if(proto!=='icmp'&&r.proto!=='all'&&!portIn(r.ports,port))continue;
  const hit=list(r.ranges).some(c=>r.action==='DENY'?overlap(c,peer):covers(c,peer));
  if(hit)return{allow:r.action==='ALLOW',rule:r,name:r.name,priority:r.priority};}
 return dir==='INGRESS'?{allow:false,name:'implied-deny-ingress',priority:65535,implied:true}:{allow:true,name:'implied-allow-egress',priority:65535,implied:true};}
/* explains the near misses when nothing allowed the packet */
function fwWhy(vpc,vm,peer,proto,port){const tags=vm.tags;const out=[];
 S.firewall.filter(r=>r.vpc===vpc&&r.dir==='INGRESS'&&r.action==='ALLOW').forEach(r=>{
  const tagOk=!list(r.tags).length||list(r.tags).some(t=>tags.includes(t)),src=list(r.ranges).some(c=>covers(c,peer)),pr=r.proto==='all'||(r.proto===proto&&(proto==='icmp'||portIn(r.ports,port)));
  if(r.enabled===false){if(tagOk&&src&&pr)out.push('Rule '+r.name+' would match but it is disabled.');return;}
  if(!tagOk&&src&&pr)out.push('Rule '+r.name+' matches the source and port but targets tag "'+list(r.tags).join(', ')+'", and '+vm.name+' has '+(tags.length?'only "'+tags.join(', ')+'"':'no tags')+'.');
  else if(tagOk&&!src&&pr&&!list(r.ranges).some(c=>c==='10.0.0.0/8'))out.push('Rule '+r.name+' targets this VM and port but its source ranges do not include '+peer+'.');
  else if(tagOk&&src&&!pr)out.push('Rule '+r.name+' allows the source but not '+proto+':'+port+'.');});
 return out.slice(0,2).join(' ');}
function fwLog(dir,vm,res,src,dst,proto,port){const d=res.allow?'ALLOWED':'DENIED';
 log('compute.googleapis.com/firewall',res.allow?'INFO':'WARNING',vm.name,d+' '+dir+' '+proto+(proto==='icmp'?'':':'+port)+' '+src+' -> '+dst+' by '+res.name,{disposition:d,payload:{connection:{src_ip:src,dest_ip:dst,dest_port:proto==='icmp'?0:port,protocol:proto},rule_details:{reference:res.name,priority:res.priority,direction:dir,action:res.allow?'ALLOW':'DENY'},vpc:{vpc_name:nm('vpcs',vm.vpc),subnetwork_name:nm('subnets',vm.subnet)}}});}
function flowLog(vm,src,dst,proto,port,reporter){const sub=get('subnets',vm.subnet);if(!sub||!sub.flowLogs)return;
 log('compute.googleapis.com/vpc_flows','INFO',vm.name,'flow '+src+' -> '+dst+' '+proto+(proto==='icmp'?'':':'+port),{disposition:'ALLOWED',payload:{connection:{src_ip:src,dest_ip:dst,dest_port:proto==='icmp'?0:port,protocol:proto},reporter,bytes_sent:400+Math.floor(Math.random()*9000),rtt_msec:1+Math.floor(Math.random()*18),vpc:{vpc_name:nm('vpcs',vm.vpc),subnetwork_name:sub.name}}});}

/* ---------- health checks ---------- */
function health(bs,vm){const p=bs.port,no=(reason,fix,go,code)=>({ok:false,state:'UNHEALTHY',reason,fix,go,code});
 if(!vm)return no('Instance no longer exists','Remove it from the backend service.','lb');
 if(vm.state!=='RUNNING')return no('VM is '+vm.state+', so nothing answers the probe','Start the VM.','vms');
 for(const r of HC_RANGES){const f=fwEval(vm.vpc,'INGRESS',vm.tags,r,'tcp',p);
  if(!f.allow)return no('Firewall blocks probes from '+r+' on tcp:'+p+' ('+f.name+', priority '+f.priority+')',f.implied?(fwWhy(vm.vpc,vm,r,'tcp',p)||'Add an INGRESS ALLOW rule for '+GFE_RANGES.join(' and ')+' on tcp:'+p+' that targets one of this VM\'s tags.'):'Rule '+f.name+' denies the probes. Delete it, disable it, or give the allow rule a lower priority number.','firewall');}
 if(vm.port!==p)return no('Connection refused: the app listens on '+vm.port+' but the backend uses port '+p,'Make the backend service port and the VM app port match.','lb');
 if(vm.app==='timeout')return no('Probe timed out after 5s (the app accepts connections but never replies)','Restore the app on the VM.','vms',0);
 if(vm.app==='error-500')return no('HTTP 500 from '+bs.hcPath+' (a 200 is required)','Restore the app on the VM.','vms',500);
 if((vm.healthPath||'/health')!==bs.hcPath)return no('HTTP 404: the app serves '+vm.healthPath+' but the health check requests '+bs.hcPath,'Make the health check path match the app.','lb',404);
 const ext=S.lbs.some(l=>l.scheme==='EXTERNAL'&&(l.backend===bs.id||l.rules.some(x=>x.backend===bs.id)));const g=ext&&fwEval(vm.vpc,'INGRESS',vm.tags,GFE_RANGES[0],'tcp',p);
 return{ok:true,state:'HEALTHY',reason:'HTTP 200 from '+bs.hcPath,code:200,warn:g&&!g.allow?'Probes pass, but '+GFE_RANGES[0]+' is blocked. External load balancer traffic also comes from that range, so some requests will fail with 502.':''};}
const healthyVms=bs=>bs.vms.map(id=>get('vms',id)).filter(v=>v&&health(bs,v).ok);
function hcLog(bs,vm,h,note){log('loadbalancing.googleapis.com/health_checks',h.ok?'INFO':'WARNING',vm?vm.name:'(deleted)',(note||'probe')+': '+(vm?vm.name:'')+' in '+bs.name+' is '+h.state+'. '+h.reason,{status:h.code||undefined,payload:{healthCheckProbeResult:{healthState:h.state,detailedHealthState:h.ok?'HEALTHY':(h.code===0?'TIMEOUT':'UNHEALTHY'),probeRequest:bs.hcPath,targetPort:bs.port,targetIp:vm?vm.ip:'',probeResultText:h.reason},backendService:bs.name}});}
function runHealth(){let n=0;S.backends.filter(b=>b.type==='instances').forEach(b=>b.vms.forEach(id=>{const v=get('vms',id);const h=health(b,v);hcLog(b,v,h);S.hstate[b.id+'|'+id]=h.state;n++;}));event('health',{});return n;}
function healthTransitions(){const seen={};S.backends.filter(b=>b.type==='instances').forEach(b=>b.vms.forEach(id=>{const k=b.id+'|'+id,v=get('vms',id),h=health(b,v);seen[k]=h.state;if(S.hstate[k]&&S.hstate[k]!==h.state)hcLog(b,v,h,'state change '+S.hstate[k]+' to '+h.state);}));S.hstate=seen;}

/* ---------- IAM ---------- */
const permMatch=(pat,p)=>pat==='*'||pat===p||(pat.endsWith('.*')&&p.startsWith(pat.slice(0,-1)));
const PUBLIC=['allUsers','allAuthenticatedUsers'];
const principalHit=(b,p)=>b===p||b==='allUsers'||(b==='allAuthenticatedUsers'&&p!=='allUsers');
const sa=id=>id||'allUsers';
const shortP=p=>PUBLIC.includes(p)?p:String(p||'').replace(/^(user|serviceAccount):/,'');
function resName(r){if(r==='project')return 'Project '+PROJECT;const[t,id]=r.split(/:(.*)/);const c={bucket:'buckets',fn:'functions',topic:'topics'}[t];return ({bucket:'Bucket ',fn:'Function ',topic:'Topic '}[t]||'')+nm(c,id);}
function iam(principal,perm,resource,obj){const steps=[];const st=(ok,t)=>steps.push({ok,t});
 const res=(allow,why,fix)=>({allow,why,fix,steps});
 const d=S.denies.find(x=>principalHit(x.principal,principal)&&x.perms.some(p=>permMatch(p,perm)));
 if(d){st(false,'Deny policy '+d.name+' denies '+perm+' to '+shortP(d.principal)+'. Deny is checked first and always wins.');return res(false,'Deny policy '+d.name+' blocks '+perm,'Change or delete deny policy '+d.name+'.');}
 st(true,'No deny policy matches '+perm+'.');
 let bucket=null;if(resource.startsWith('bucket:'))bucket=get('buckets',resource.slice(7));
 const cand=S.bindings.filter(b=>(b.resource==='project'||b.resource===resource)&&principalHit(b.principal,principal)&&(ROLES[b.role]||[]).some(p=>permMatch(p,perm)));
 const ok=cand.find(b=>!(bucket&&bucket.pap&&PUBLIC.includes(b.principal)));
 if(ok){st(true,'Binding found: '+shortP(ok.principal)+' has '+ok.role+' on '+resName(ok.resource)+', which includes '+perm+'.');return res(true,ok.role+' on '+resName(ok.resource));}
 if(cand.length){st(false,'A public binding exists ('+cand[0].principal+' has '+cand[0].role+') but Public Access Prevention on '+bucket.name+' ignores it.');return res(false,'Public Access Prevention blocks public access to '+bucket.name,'Leave it on for private data. If the bucket must be public, turn Public Access Prevention off.');}
 if(bucket&&!bucket.ubla&&obj&&obj.acl==='public'&&perm==='storage.objects.get'){
  if(bucket.pap)st(false,'The object has a public ACL, but Public Access Prevention ignores it.');
  else{st(true,'No IAM binding, but the object ACL grants public read and Uniform Bucket-Level Access is off.');return res(true,'Public object ACL on '+obj.name);}}
 const other=S.bindings.filter(b=>principalHit(b.principal,principal)&&(b.resource==='project'||b.resource===resource)).map(b=>b.role);
 st(false,'No binding on '+resName(resource)+' or the project gives '+shortP(principal)+' the permission '+perm+(other.length?'. It does have '+other.join(', ')+', which does not include it':'')+'. IAM denies by default.');
 const best=Object.keys(ROLES).filter(r=>!['roles/owner','roles/editor'].includes(r)&&ROLES[r].some(p=>permMatch(p,perm))).sort((a,b)=>ROLES[a].length-ROLES[b].length||a.length-b.length)[0]||'a role with '+perm;
 return res(false,shortP(principal)+' lacks '+perm+' on '+resName(resource),'Grant '+best+' to '+shortP(principal)+' on '+resName(resource)+'.');}

/* ---------- storage, functions, pub/sub ---------- */
function gcsLog(b,op,obj,principal,r,status){log('storage.googleapis.com/access',r.allow&&status<400?'INFO':'ERROR',b.name,op+' '+b.name+'/'+obj+' as '+shortP(principal)+': '+status+(r.allow?'':' '+r.why),{status,disposition:r.allow?'ALLOWED':'DENIED',payload:{methodName:op,resourceName:'projects/_/buckets/'+b.name+'/objects/'+obj,authenticationInfo:{principalEmail:shortP(principal)},authorizationInfo:[{permission:op,granted:r.allow}]}});}
function readObj(bid,name,principal){const b=get('buckets',bid);const o=b.objects.find(x=>x.name===name);const r=iam(principal,'storage.objects.get','bucket:'+bid,o);const status=!r.allow?403:o?200:404;gcsLog(b,'storage.objects.get',name,principal,r,status);event('gcs',{op:'get',b:bid,p:principal,status});return{ok:status===200,status,r};}
function delObj(bid,name,principal){const b=get('buckets',bid);const r=iam(principal,'storage.objects.delete','bucket:'+bid);const ex=b.objects.some(o=>o.name===name);const status=!r.allow?403:ex?204:404;gcsLog(b,'storage.objects.delete',name,principal,r,status);if(status===204)b.objects=b.objects.filter(o=>o.name!==name);event('gcs',{op:'delete',b:bid,p:principal,status});return{ok:status===204,status,r};}
function writeObj(bid,name,principal,depth,meta){const b=get('buckets',bid);const r=iam(principal,'storage.objects.create','bucket:'+bid);const status=r.allow?200:403;gcsLog(b,'storage.objects.create',name,principal,r,status);event('gcs',{op:'create',b:bid,p:principal,status});const fired=[];
 if(r.allow){const o={name,size:(meta&&meta.size)||200+Math.floor(Math.random()*9000),type:(meta&&meta.type)||'application/json',ts:now(),acl:'private',by:shortP(principal)};const i=b.objects.findIndex(x=>x.name===name);if(i<0)b.objects.push(o);else b.objects[i]=o;
  S.functions.filter(f=>f.trigger==='storage'&&f.triggerRef===bid).forEach(f=>fired.push(runFn(f,'google.storage.object.finalize '+b.name+'/'+name,(depth||0)+1)));}
 return{ok:r.allow,status,r,fired};}
function publish(tid,msg,principal,depth){const t=get('topics',tid);const r=iam(principal,'pubsub.topics.publish','topic:'+tid);const fired=[];
 log('pubsub.googleapis.com/delivery',r.allow?'INFO':'ERROR',t.name,r.allow?'message published by '+shortP(principal)+', delivered to '+S.subs.filter(s=>s.topic===tid).length+' subscription(s)':'publish denied: '+r.why,{status:r.allow?200:403,disposition:r.allow?'ALLOWED':'DENIED',payload:{topic:t.name,data:String(msg).slice(0,300),publisher:shortP(principal)}});
 if(r.allow){t.published=(t.published||0)+1;S.subs.filter(s=>s.topic===tid).forEach(s=>{s.delivered=(s.delivered||0)+1;s.backlog=s.backlog||[];s.backlog.push({data:String(msg).slice(0,300),ts:now()});if(s.backlog.length>50)s.backlog.shift();});
  S.functions.filter(f=>f.trigger==='pubsub'&&f.triggerRef===tid).forEach(f=>fired.push(runFn(f,'google.pubsub.topic.publish '+t.name,(depth||0)+1)));}
 return{ok:r.allow,status:r.allow?200:403,r,fired};}
function fnLog(f,sev,msg,status,ex,p){log('cloudfunctions.googleapis.com/cloud-functions',sev,f.name,msg,{status,payload:Object.assign({execution_id:ex,function:f.name,runtime:f.runtime,serviceAccount:shortP(sa(f.sa))},p||{})});}
function runFn(f,why,depth){depth=depth||0;const ex=Math.random().toString(36).slice(2,10);const lines=[];const L=(sev,m,s,p)=>{lines.push({sev,m});fnLog(f,sev,m,s,ex,p);};
 if(depth>3){L('CRITICAL','Trigger loop stopped after 3 rounds: this function keeps triggering itself. In real GCP this would run, and bill, forever.',500);return{ok:false,status:500,lines,why:'Trigger loop',fix:'Write to a different bucket or topic than the one that triggers the function.',f};}
 L('INFO','Function execution started ('+why+')');let ok=true,status=200,body='',ms=20+Math.floor(Math.random()*90),fix='',reason='',sub=null;const me=sa(f.sa);
 if(f.kind==='hello')body='{"message":"Hello from '+f.name+'"}';
 else if(f.kind==='gcs'){const b=get('buckets',f.target);if(!b){ok=false;status=500;reason='Target bucket does not exist';fix='Edit the function and pick a bucket.';}
  else{const o='exports/report-'+String(b.objects.length+1).padStart(3,'0')+'.json';sub=writeObj(b.id,o,me,depth);ok=sub.ok;if(ok)body='wrote gs://'+b.name+'/'+o;else{status=500;reason='403 from Cloud Storage: '+sub.r.why;fix=sub.r.fix;}}}
 else if(f.kind==='pubsub'){const t=get('topics',f.target);if(!t){ok=false;status=500;reason='Target topic does not exist';fix='Edit the function and pick a topic.';}
  else{sub=publish(t.id,'{"event":"from '+f.name+'"}',me,depth);ok=sub.ok;if(ok)body='published to '+t.name;else{status=500;reason='403 from Pub/Sub: '+sub.r.why;fix=sub.r.fix;}}}
 else{ms=60000;ok=false;status=504;reason='Function exceeded its 60s timeout';fix='This template always times out so you can see what it looks like. Switch the behavior template to recover.';}
 if(ok)L('INFO',body,200);else L('ERROR',reason,status);
 L(ok?'INFO':'ERROR','Function execution took '+ms+' ms, finished with status '+status,status,{latency_ms:ms});f.runs=(f.runs||0)+1;
 return{ok,status,body,lines,why:reason,fix,f,target:sub?(f.kind==='gcs'?'bucket:':'topic:')+f.target:null};}
function invoke(fid,principal,why){const f=get('functions',fid);const r=iam(principal,'cloudfunctions.functions.invoke','fn:'+fid);let out;
 if(!r.allow){fnLog(f,'WARNING','The request was not authorized to invoke this function: '+r.why,403,'-');out={ok:false,status:403,lines:[{sev:'WARNING',m:'403 Forbidden: '+r.why}],why:r.why,fix:r.fix,f,denied:true};}
 else out=runFn(f,why||'HTTP request');
 event('invoke',{f:fid,p:principal,ok:out.ok,status:out.status});return out;}

/* ---------- traffic simulator ---------- */
/* req: {src:'internet'|'vm:ID'|'fn:ID', srcIp, principal, dst:'lb:ID'|'vm:ID'|'vmx:ID'|'fn:ID'|'bucket:ID'|'sql:ID'|'net', path, port, proto, object, op} */
function trace(req){
 const H=[];let status=0,servedBy='',degraded=false,err='',tls=null;const proto=req.proto||'tcp';
 const hop=(node,title,detail)=>{H.push({node,title,detail,ok:true});return true;};
 const fail=(node,title,detail,fix,go,st)=>{H.push({node,title,detail,fix,go,ok:false});if(st!==undefined)status=st;return false;};
 const[st,sid]=req.src.split(/:(.*)/),[dt,did]=req.dst.split(/:(.*)/);
 const src=st==='vm'?get('vms',sid):st==='fn'?get('functions',sid):null;
 if(st!=='internet'&&!src)return{ok:false,status:0,hops:[{node:'internet',title:'Source no longer exists',detail:'Pick another source.',ok:false}],req,ts:Date.now()};
 const node=st==='internet'?'internet':req.src;const clientIp=st==='internet'?(ip2n(req.srcIp)!==null?req.srcIp:CLIENT_IP):st==='vm'?src.ip:'10.8.0.4';
 const label=st==='internet'?'Internet client '+clientIp:src.name;const tags=st==='vm'?src.tags:[];
 const vpc=st==='vm'?src.vpc:st==='fn'?src.connector||null:null;

 /* leave the source VM: running + egress firewall + route */
 function leave(ip,port){
  if(st==='vm'){
   if(src.state!=='RUNNING')return fail(node,src.name+' is '+src.state,'A stopped VM cannot send traffic.','Start the VM.','vms');
   const f=fwEval(vpc,'EGRESS',tags,ip,proto,port);fwLog('EGRESS',src,f,src.ip,ip,proto,port);
   if(!f.allow)return fail(node,'Egress firewall denied','Rule '+f.name+' (priority '+f.priority+') denies '+proto+(proto==='icmp'?'':':'+port)+' to '+ip+'.','Delete or change '+f.name+', or add an EGRESS ALLOW rule with a lower priority number.','firewall');
   hop(node,'Egress firewall allowed',f.name+' (priority '+f.priority+') allows '+proto+(proto==='icmp'?'':':'+port)+' to '+ip+'.');}
  const r=lookup(vpc,ip,tags);
  if(!r)return fail('vpc:'+vpc,'No route to '+ip,'No route in '+nm('vpcs',vpc)+' covers '+ip+', so the packet is dropped.',isPrivate(ip)?'Attach both VPCs to the same NCC hub, or create VPC peering in both directions. GCP then adds the routes for you.':'Add a 0.0.0.0/0 route with next hop default-internet-gateway.',isPrivate(ip)?'ncc':'routes');
  hop('vpc:'+vpc,'Route matched: '+r.dest+' to '+r.hop,'Longest prefix wins, then lowest priority number. '+r.name+' (priority '+r.priority+') was chosen in '+nm('vpcs',vpc)+'.');return r;}
 /* reach a public address. Returns the public source IP or false */
 function toPublic(ip,port,googleApi){
  if(st==='internet')return clientIp;
  if(st==='fn'){hop(node,'Function egress to the internet','Cloud Functions reach public addresses through Google-managed egress.');return '192.0.2.44';}
  const r=leave(ip,port);if(!r)return false;
  if(!['default-internet-gateway','cloud-nat'].includes(r.hop))return fail('vpc:'+vpc,'Route sends public traffic to '+r.hop,ip+' is a public address and cannot be reached through '+r.hop+'.','Point the route at default-internet-gateway.','routes');
  const sub=get('subnets',src.subnet);
  if(r.hop==='default-internet-gateway'&&src.extIp){if(!googleApi)hop('internet','Left through the internet gateway','Source is translated to external IP '+src.extIp+'.');return src.extIp;}
  if(googleApi&&sub.pga&&r.hop==='default-internet-gateway'){hop('sub:'+sub.id,'Private Google Access','Subnet '+sub.name+' lets VMs without external IPs reach Google APIs.');return src.ip;}
  const nat=S.nats.find(n=>n.vpc===vpc&&n.region===sub.region);
  if(nat){hop('nat:'+nat.id,'Cloud NAT '+nat.name,'No external IP, so Cloud NAT translates '+src.ip+' to '+nat.ip+'.');if(!googleApi)hop('internet','Reached the internet','Outbound only: the internet cannot open connections back in through NAT.');return nat.ip;}
  return fail('vpc:'+vpc,'No way out for '+src.name,'The VM has no external IP and '+nm('vpcs',vpc)+' has no Cloud NAT gateway in '+sub.region+(googleApi?', and Private Google Access is off on '+sub.name:'')+'.',googleApi?'Turn on Private Google Access on '+sub.name+' (best for Google APIs), or create Cloud NAT in '+sub.region+'.':'Create a Cloud NAT gateway for '+nm('vpcs',vpc)+' in '+sub.region+'.',googleApi?'vpc':'nat');}
 /* reach a private address inside dstVpc */
 function toPrivate(ip,port,dstVpc){
  if(st==='internet')return fail('internet','Private address is unreachable from the internet',ip+' is an RFC 1918 address. The internet has no route to it.','Give the VM an external IP, or put an external load balancer in front of it.','lb');
  if(st==='fn'&&!vpc)return fail(node,'Function has no VPC connector','Cloud Functions run outside your VPC and cannot see private IPs by default.','Edit the function and attach a Serverless VPC Access connector for '+nm('vpcs',dstVpc)+'.','functions');
  if(st==='fn')hop(node,'Serverless VPC Access connector','Traffic enters '+nm('vpcs',vpc)+' from connector range 10.8.0.0/28.');
  const r=leave(ip,port);if(!r)return false;const land=landing(vpc,r,ip);
  if(r.hop==='local')return true;
  if(land!==dstVpc)return fail('vpc:'+vpc,'Route is a dead end','The route points to '+r.hop+' but that next hop cannot reach '+ip+'.','Attach both VPCs to the same NCC hub or complete the peering on both sides.','ncc');
  if(r.hop==='ncc-hub'){const sp=spokeOf(vpc);hop('hub:'+sp.hub,'NCC hub '+nm('hubs',sp.hub),'The hub forwards from spoke '+sp.name+' to spoke '+spokeOf(dstVpc).name+'.');}
  else hop('peer:'+pairKey(vpc,dstVpc),'VPC peering','Traffic crosses the peering from '+nm('vpcs',vpc)+' to '+nm('vpcs',dstVpc)+'.');
  if(st==='vm'){const back=lookup(dstVpc,src.ip,[]);const bl=back&&landing(dstVpc,back,src.ip);
   if(bl!==vpc)return fail('vpc:'+dstVpc,'No return route','The request arrives, but '+nm('vpcs',dstVpc)+' has no working route back to '+src.ip+'. Replies are lost.','Check that spoke export filters do not exclude the source subnet.','ncc');}
  return hop('vpc:'+dstVpc,'Entered '+nm('vpcs',dstVpc),'A return route to the source exists.');}
 /* arrive at a VM */
 function arrive(vm,fromIp,port,note){const n='vm:'+vm.id;
  if(vm.state!=='RUNNING')return fail(n,vm.name+' is '+vm.state,'Nothing is listening. The connection times out.','Start the VM.','vms',0);
  const f=fwEval(vm.vpc,'INGRESS',vm.tags,fromIp,proto,port);fwLog('INGRESS',vm,f,fromIp,vm.ip,proto,port);
  if(!f.allow)return fail(n,'Ingress firewall denied','Rule '+f.name+' (priority '+f.priority+') denies '+proto+(proto==='icmp'?'':':'+port)+' from '+fromIp+' to '+vm.name+'.',(f.implied?(fwWhy(vm.vpc,vm,fromIp,proto,port)||'')+' Add an INGRESS ALLOW rule for '+(fromIp)+' on '+proto+(proto==='icmp'?'':':'+port)+' that targets this VM.':'Change '+f.name+' or add an ALLOW rule with a lower priority number.').trim(),'firewall',0);
  hop(n,'Ingress firewall allowed',f.name+' (priority '+f.priority+') allows '+proto+(proto==='icmp'?'':':'+port)+' from '+fromIp+(note||'')+'. Firewalls are stateful, so the reply is allowed too.');
  flowLog(vm,fromIp,vm.ip,proto,port,'DEST');if(st==='vm'&&dt!=='lb')flowLog(src,src.ip,vm.ip,proto,port,'SRC');
  if(proto==='icmp'){status=200;return hop(n,vm.name+' replied to ping','ICMP echo reply.');}
  if(vm.port!==port)return fail(n,'Connection refused','The app on '+vm.name+' listens on port '+vm.port+', not '+port+'.','Send to port '+vm.port+' or change the VM app port.','vms',0);
  if(vm.app==='timeout')return fail(n,vm.name+' never replied','The app accepted the connection but hung.','Restore the app on the VM.','vms',504);
  if(vm.app==='error-500')return fail(n,vm.name+' returned HTTP 500','The network is fine. The application is broken.','Restore the app on the VM.','vms',500);
  status=200;servedBy=vm.name;return hop(n,vm.name+' answered 200 OK','The app on port '+port+' handled the request.');}

 function run(){
  hop(node,'Start: '+label,st==='internet'?'Request leaves the public internet.':st==='vm'?'Internal IP '+src.ip+' in '+nm('subnets',src.subnet)+'.':'Runs as '+shortP(sa(src.sa))+'.');
  if(dt==='lb'){const lb=get('lbs',did);if(!lb)return fail(node,'Load balancer no longer exists','','','lb');
   const port=Number(req.port)||lb.port,path=req.path||'/';let details='',bsName='',seen=clientIp,sec=null;const fe=lbFes(lb).find(f=>f.port===port);
   const go=()=>{
    if(lb.scheme==='EXTERNAL'){seen=toPublic(lb.ip,port);if(!seen)return false;}
    else if(st==='internet')return fail('internet','Internal load balancer','' +lb.name+' has a private address ('+lb.ip+') that the internet cannot reach.','Use an external load balancer for public traffic.','lb');
    else if(!toPrivate(lb.ip,port,lb.vpc))return false;
    if(!fe)return fail('lb:'+lb.id,'No forwarding rule on port '+port,lb.name+' listens on '+lbFes(lb).map(f=>f.proto+':'+f.port).join(' and ')+' only.','Use port '+lb.port+' or change the frontend.'+(port===443&&lb.scheme==='EXTERNAL'?' To serve HTTPS, edit the load balancer and turn on the HTTPS frontend.':''),'lb');
    if(req.scheme&&fe.proto!==req.scheme.toUpperCase()){err=req.scheme==='https'?'ERR_SSL_PROTOCOL_ERROR':'ERR_EMPTY_RESPONSE';return fail('lb:'+lb.id,'Protocol mismatch on port '+port,'The browser spoke '+req.scheme.toUpperCase()+', but this frontend expects '+fe.proto+'.','Use '+fe.proto.toLowerCase()+':// on port '+port+'.','lb');}
    if(req.scheme==='https'){const t=tlsCheck(lb.cert,dnsNorm(req.host),lb.name,port);if(t){err=t.code;tls=t.tls||null;return fail('lb:'+lb.id,t.title,t.detail,t.fix,'certs');}tls=certInfo(certOf(lb.cert),dnsNorm(req.host));hop('lb:'+lb.id,'TLS handshake completed','Certificate '+tls.name+' is ACTIVE and '+tls.hit+' matches '+dnsNorm(req.host)+'. Valid until '+certDate(tls.to)+'.');}
    hop('lb:'+lb.id,lb.name+' accepted the request',fe.proto+' '+lb.ip+':'+port+(lb.scheme==='EXTERNAL'?'. TLS and HTTP end at Google front ends, not on your VMs.':'. Envoy proxies in the proxy-only subnet handle it.'));
    const rule=lb.rules.filter(r=>pathHit(r.path,path)).sort((a,b)=>b.path.length-a.path.length)[0];const bs=get('backends',rule?rule.backend:lb.backend);
    if(!bs){status=404;details='url_map_no_backend';return fail('lb:'+lb.id,'URL map has no backend','No backend service is set for '+path+'.','Edit the load balancer and pick a default backend.','lb',404);}
    bsName=bs.name;hop('bs:'+bs.id,'URL map sent '+path+' to '+bs.name,rule?'Path rule '+rule.path+' matched.':'No path rule matched, so the default backend is used.');
    const pol=lb.scheme==='EXTERNAL'&&wafFor(bs.id);if(pol){const w=wafCheck(pol,seen,path,true);sec={name:pol.name,outcome:w.allow?'ACCEPT':'DENY',configuredAction:w.rule?(w.rule.kind==='rate'?'THROTTLE':w.rule.action.toUpperCase()):pol.def.toUpperCase(),priority:w.rule?w.rule.pri:2147483647};
     if(!w.allow){details='denied_by_security_policy';fail('bs:'+bs.id,'Blocked by Cloud Armor','Policy '+pol.name+', '+w.label+', denied '+seen+' with '+w.code+'.',w.code===429?'Wait until the time window passes, or raise the limit in '+pol.name+'.':w.rule?'If this visitor should get through, edit that rule in '+pol.name+' or add an allow rule with a lower priority number.':'Add an allow rule, or change the default action of '+pol.name+'.','waf',w.code);H[H.length-1].stage='waf';return false;}
     hop('bs:'+bs.id,'Cloud Armor allowed the request','Policy '+pol.name+' matched '+w.label+'.');H[H.length-1].stage='waf';}
    if(bs.type==='serverless'){const f=get('functions',bs.fn);if(!f){details='backend_not_found';return fail('bs:'+bs.id,'Function no longer exists','The serverless NEG points to nothing.','Edit the backend service.','lb',502);}
     const o=invoke(f.id,'allUsers','request through '+lb.name);status=o.status;details=o.denied?'response_sent_by_backend':o.ok?'response_sent_by_backend':'backend_error';servedBy=f.name;
     if(!o.ok)return fail('fn:'+f.id,o.denied?f.name+' refused the caller (403)':f.name+' failed ('+o.status+')',o.why,o.fix,o.denied?'iam':'functions');
     return hop('fn:'+f.id,f.name+' answered 200 OK',o.body);}
    const all=bs.vms.map(id=>get('vms',id)).filter(Boolean),ok=healthyVms(bs);
    if(!ok.length){details='failed_to_pick_backend';const first=all[0]&&health(bs,all[0]);return fail('bs:'+bs.id,'No healthy backends in '+bs.name,all.length?all.map(v=>v.name+': '+health(bs,v).reason).join('. ')+'.':'The backend service has no VMs.',first?first.fix:'Add VMs to the backend service.',first?first.go:'lb',503);}
    S.rr[bs.id]=(S.rr[bs.id]||0)+1;const vm=ok[(S.rr[bs.id]-1)%ok.length];
    hop('bs:'+bs.id,ok.length+' of '+all.length+' backends healthy','Round robin picked '+vm.name+'.'+(ok.length<all.length?' Unhealthy VMs are skipped.':''));
    if(ok.length<all.length)degraded=true;const from=lb.scheme==='EXTERNAL'?GFE_IPS[Math.floor((S.rr[bs.id]-1)/ok.length)%2]:n2ip(cidr(lb.proxyCidr).base+5);
    const r=arrive(vm,from,bs.port,lb.scheme==='EXTERNAL'?' (Google front end, not the client IP)':' (proxy-only subnet)');details=r||status?'response_sent_by_backend':'failed_to_connect_to_backend';if(!r&&!status)status=502;return r;};
   const r=go();
   if(H.some(h=>h.node==='lb:'+lb.id)&&bsName||details)log('loadbalancing.googleapis.com/requests',status>=500?'ERROR':status>=400?'WARNING':'INFO',lb.name,'GET '+path+' '+status+(servedBy?' from '+servedBy:'')+' ('+(details||'-')+')',{status,payload:{httpRequest:{requestMethod:'GET',requestUrl:req.host?req.scheme+'://'+req.host+path:path,status,remoteIp:seen||clientIp,latency:(status===504?'30.0':(0.01+Math.random()*0.09).toFixed(3))+'s'},...(sec?{enforcedSecurityPolicy:sec}:{}),statusDetails:details,backend_service_name:bsName,backend_target:servedBy||null,forwarding_rule_name:lb.name}});
   return r;}
  if(dt==='vm'){const vm=get('vms',did);if(!vm)return fail(node,'Target VM no longer exists','','','vms');const port=Number(req.port)||vm.port;
   if(!toPrivate(vm.ip,port,vm.vpc))return false;return arrive(vm,clientIp,port);}
  if(dt==='vmx'){const vm=get('vms',did);if(!vm)return fail(node,'Target VM no longer exists','','','vms');const port=Number(req.port)||vm.port;
   if(!vm.extIp)return fail('internet',vm.name+' has no external IP',vm.ext?'Its external IP was released when it stopped.':'It was created without one, so nothing outside can address it.',vm.ext?'Start the VM.':'Edit the VM and turn on the external IP, or use a load balancer.','vms');
   const from=toPublic(vm.extIp,port);if(!from)return false;
   const back=effectiveRoutes(vm.vpc).find(r=>has(r.dest,from)&&r.hop==='default-internet-gateway'&&(!list(r.tags).length||list(r.tags).some(t=>vm.tags.includes(t))));
   if(!back)return fail('vpc:'+vm.vpc,'No internet route in '+nm('vpcs',vm.vpc),'There is no route to default-internet-gateway, so replies to '+from+' cannot leave.','Add a 0.0.0.0/0 route with next hop default-internet-gateway.','routes');
   hop('vpc:'+vm.vpc,'Entered '+nm('vpcs',vm.vpc)+' through the internet gateway',vm.extIp+' maps to '+vm.ip+'. Return route: '+back.name+'.');return arrive(vm,from,port);}
  if(dt==='net'){if(st==='internet')return fail('internet','Pick a VM or function as the source','This test shows outbound internet access.','Change the source.','traffic');
   const from=toPublic('192.0.2.200',Number(req.port)||443);if(!from)return false;if(st==='vm')flowLog(src,src.ip,'192.0.2.200',proto,Number(req.port)||443,'SRC');status=200;return hop('internet','Internet host answered','It saw the request coming from '+from+'.');}
  if(dt==='fn'){const f=get('functions',did);if(!f)return fail(node,'Function no longer exists','','','functions');if(st!=='internet'&&!toPublic(API_IP,443,true))return false;
   const p=st==='internet'?(req.principal||'allUsers'):sa(src.sa);const o=invoke(f.id,p,'HTTP request');status=o.status;if(!o.ok)return fail('fn:'+f.id,o.denied?'IAM refused the caller (403)':f.name+' failed ('+o.status+')',o.why,o.fix,o.denied?'iam':'functions');servedBy=f.name;return hop('fn:'+f.id,f.name+' answered 200 OK',o.body);}
  if(dt==='bucket'){const b=get('buckets',did);if(!b)return fail(node,'Bucket no longer exists','','','storage');if(st!=='internet'&&!toPublic(API_IP,443,true))return false;
   const p=st==='internet'?(req.principal||'allUsers'):sa(src.sa);const op=req.op||'get',name=req.object||(b.objects[0]?b.objects[0].name:'index.html');
   const o=op==='create'?writeObj(b.id,name,p):readObj(b.id,name,p);status=o.status;
   if(!o.r.allow)return fail('bucket:'+b.id,'IAM denied storage.objects.'+op+' (403)',o.r.why+'. The network path worked: this is a permission problem.',o.r.fix,o.r.why.startsWith('Public Access')?'storage':'iam');
   hop('bucket:'+b.id,'IAM allowed storage.objects.'+op,o.r.why+'.');if(!o.ok)return fail('bucket:'+b.id,'Object not found (404)',name+' does not exist in '+b.name+'.','Upload it or check the name.','storage');
   return hop('bucket:'+b.id,'200 OK',(op==='create'?'Wrote ':'Read ')+name+'.');}
  if(dt==='sql'){const q=get('sqls',did);if(!q)return fail(node,'Database no longer exists','','','data');const port=q.port,n='sql:'+q.id;
   const L=(ok,m)=>log('cloudsql.googleapis.com/connections',ok?'INFO':'ERROR',q.name,m,{disposition:ok?'ALLOWED':'DENIED',payload:{instance:q.name,client:label,port}});
   if(q.state!=='RUNNABLE')return fail(n,q.name+' is stopped','The instance is not accepting connections.','Start the instance.','data');
   const direct=st==='internet'||(st==='fn'&&!vpc);
   if(!direct){if(st==='fn')hop(node,'Serverless VPC Access connector','Traffic enters '+nm('vpcs',vpc)+'.');
    if(q.privateIp&&q.vpc===vpc){if(st==='vm'){if(src.state!=='RUNNING')return fail(node,src.name+' is '+src.state,'A stopped VM cannot send traffic.','Start the VM.','vms');const f=fwEval(vpc,'EGRESS',tags,q.privateIp,'tcp',port);fwLog('EGRESS',src,f,src.ip,q.privateIp,'tcp',port);if(!f.allow)return fail(node,'Egress firewall denied',f.name+' denies tcp:'+port+'.','Change '+f.name+'.','firewall');hop(node,'Egress firewall allowed',f.name+' (priority '+f.priority+').');flowLog(src,src.ip,q.privateIp,'tcp',port,'SRC');}
     hop('vpc:'+vpc,'Private Services Access','Google peers its managed network to '+nm('vpcs',vpc)+', so '+q.privateIp+' is reachable.');L(true,'connection accepted from '+clientIp+' over private IP');status=200;return hop(n,'Database accepted the connection','TCP '+q.privateIp+':'+port+'. A database user and password are still needed.');}
    if(!q.publicIp){L(false,'no private path from '+label);return fail('vpc:'+vpc,q.privateIp?'Database is private to '+nm('vpcs',q.vpc):'Database has no reachable address','Private Services Access is itself a VPC peering, and peering is not transitive. By default, other VPCs do not get the route.','Connect from a VM in '+nm('vpcs',q.vpc)+', or enable the public IP with an authorized network.','data');}}
   if(!q.publicIp){L(false,'no public IP');return fail(n,q.name+' has no public IP','Private-only databases cannot be reached from '+(st==='fn'?'a function without a VPC connector':'the internet')+'. That is usually what you want.',st==='fn'?'Attach a VPC connector for '+nm('vpcs',q.vpc)+' to the function.':'Connect from a VM in '+nm('vpcs',q.vpc)+'.',st==='fn'?'functions':'data');}
   if(st==='fn'){const r=iam(sa(src.sa),'cloudsql.instances.connect','project');if(!r.allow){L(false,r.why);return fail(n,'Cloud SQL connector refused',r.why+'.',r.fix,'iam',403);}L(true,'connector session from '+src.name);status=200;return hop(n,'Connected with the Cloud SQL connector',r.why+' authorizes it.');}
   const from=st==='internet'?clientIp:toPublic(q.publicIp,port);if(!from)return false;
   if(!list(q.authNets).some(c=>has(c,from))){L(false,'rejected '+from+': not an authorized network');return fail(n,'Not an authorized network',from+' is not in the authorized networks list ('+(list(q.authNets).join(', ')||'empty')+').','Add '+from+'/32 to authorized networks.','data');}
   L(true,'connection accepted from '+from);status=200;return hop(n,'Database accepted the connection','Source '+from+' is an authorized network.');}
  return fail(node,'Unknown destination','','','traffic');}
 const ok=!!run();
 const res={ok,status,hops:H,servedBy,tls,err:err||(!ok&&H[H.length-1].title==='Connection refused'?'ERR_CONNECTION_REFUSED':''),req:Object.assign({},req),ts:Date.now()};
 event('trace',{src:req.src,dst:req.dst,ok,status,servedBy,degraded,op:req.op||''});return res;}
const pathHit=(pat,p)=>pat.endsWith('/*')?p.startsWith(pat.slice(0,-1)):pat===p;
const pairKey=(a,b)=>[a,b].sort().join('~');

/* ---------- create / edit operations (throw user-readable errors) ---------- */
function put(coll,o,id,verb){if(id){const e=get(coll,id);if(!e)bad('It no longer exists.');Object.assign(e,o);audit('update',o.name||e.name||id);return e;}o.id=o.id||uid(coll.slice(0,2));S[coll].push(o);audit(verb||'create',o.name||o.id);return o;}
const need=(coll,id,what)=>get(coll,id)||bad('Pick '+what+'.');
const tagList=t=>{const l=list(t);l.forEach(x=>{if(!/^[a-z]([-a-z0-9]{0,61}[a-z0-9])?$/.test(x))bad('Network tag "'+x+'" must be lowercase letters, numbers and hyphens.');});return[...new Set(l)];};
function saveVpc(v,id){chkName('vpcs',v.name,id);const o=put('vpcs',{name:v.name,desc:v.desc||''},id);if(!id&&v.defRoute!==false)put('routes',{name:'default-route-'+v.name,vpc:o.id,dest:'0.0.0.0/0',priority:1000,hop:'default-internet-gateway',tags:[]});return o;}
function linkedVpcs(v){const sp=spokeOf(v);const r=sp?S.spokes.filter(s=>s.hub===sp.hub&&s.vpc!==v).map(s=>s.vpc):[];S.peerings.forEach(p=>{if(p.vpc===v)r.push(p.peer);if(p.peer===v)r.push(p.vpc);});return[...new Set(r)];}
function saveSubnet(v,id){chkName('subnets',v.name,id);need('vpcs',v.vpc,'a VPC network');const c=chkCidr(v.cidr,'Subnet range');if(!isPrivate(n2ip(c.base)))bad('Use a private range: 10.0.0.0/8, 172.16.0.0/12 or 192.168.0.0/16.');if(c.bits<8||c.bits>29)bad('Subnet size must be between /8 and /29.');
 [v.vpc,...linkedVpcs(v.vpc)].forEach(x=>S.subnets.filter(s=>s.vpc===x&&s.id!==id).forEach(s=>{if(overlap(s.cidr,v.cidr))bad(v.cidr+' overlaps '+s.name+' ('+s.cidr+') in '+nm('vpcs',x)+'.');}));
 if(id){const old=get('subnets',id);if(!covers(v.cidr,old.cidr))bad('GCP lets you expand a subnet range but not shrink or move it. The new range must contain '+old.cidr+'.');v.vpc=old.vpc;v.region=old.region;}
 return put('subnets',{name:v.name,vpc:v.vpc,region:v.region,cidr:v.cidr,pga:!!v.pga,flowLogs:!!v.flowLogs},id);}
function saveRoute(v,id){chkName('routes',v.name,id);need('vpcs',v.vpc,'a VPC network');chkCidr(v.dest,'Destination');const p=Number(v.priority);if(!Number.isInteger(p)||p<0||p>65535)bad('Priority must be 0 to 65535.');
 const s=S.subnets.find(x=>x.vpc===v.vpc&&covers(x.cidr,v.dest));if(s)bad('GCP rejects static routes that match or sit inside a subnet range ('+s.name+', '+s.cidr+'). Subnet routes always win.');
 return put('routes',{name:v.name,vpc:v.vpc,dest:v.dest,priority:p,hop:v.hop,tags:tagList(v.tags)},id);}
function saveFw(v,id){chkName('firewall',v.name,id);need('vpcs',v.vpc,'a VPC network');const p=Number(v.priority);if(v.priority===''||!Number.isInteger(p)||p<0||p>65535)bad('Priority must be 0 to 65535.');const r=list(v.ranges);if(!r.length)bad('Add at least one IP range, such as 0.0.0.0/0.');r.forEach(x=>chkCidr(x,'Range'));if(v.proto==='tcp'||v.proto==='udp')chkPorts(v.ports);
 return put('firewall',{name:v.name,vpc:v.vpc,dir:v.dir,action:v.action,priority:p,ranges:r,tags:tagList(v.tags),proto:v.proto,ports:v.proto==='tcp'||v.proto==='udp'?list(v.ports).join(','):'',enabled:v.enabled!==false},id);}
function saveNat(v,id){chkName('nats',v.name,id);need('vpcs',v.vpc,'a VPC network');if(S.nats.some(n=>n.vpc===v.vpc&&n.region===v.region&&n.id!==id))bad('That VPC already has a NAT gateway in '+v.region+'.');return put('nats',Object.assign({name:v.name,vpc:v.vpc,region:v.region},id?{}:{ip:pubIp()}),id);}
function saveHub(v,id){chkName('hubs',v.name,id);return put('hubs',{name:v.name},id);}
function saveSpoke(v,id){chkName('spokes',v.name,id);need('hubs',v.hub,'a hub');need('vpcs',v.vpc,'a VPC network');if(S.spokes.some(s=>s.vpc===v.vpc&&s.id!==id))bad(nm('vpcs',v.vpc)+' is already a spoke. A VPC can join one hub.');list(v.exclude).forEach(c=>chkCidr(c,'Exclude range'));
 S.spokes.filter(s=>s.hub===v.hub&&s.vpc!==v.vpc).forEach(s=>{if(S.peerings.some(p=>pairKey(p.vpc,p.peer)===pairKey(s.vpc,v.vpc)))bad('These VPCs are already peered. GCP does not allow both peering and a shared NCC hub.');clash(s.vpc,v.vpc);});
 return put('spokes',{name:v.name,hub:v.hub,vpc:v.vpc,exclude:list(v.exclude)},id);}
function clash(a,b){S.subnets.filter(s=>s.vpc===a).forEach(x=>S.subnets.filter(s=>s.vpc===b).forEach(y=>{if(overlap(x.cidr,y.cidr)){event('clash',{a,b});if(typeof labTick==='function')setTimeout(labTick,0);bad('Overlapping ranges: '+x.name+' ('+x.cidr+') and '+y.name+' ('+y.cidr+'). Connected VPCs need unique ranges. Why: each VPC delivers its own range locally, so a packet for the other side would never leave, and the hub or peering would hold two routes for one address. Give one subnet a different range. The CIDR & Subnet Calculator shows which ranges are free.');}}));}
function savePeering(v,id){chkName('peerings',v.name,id);need('vpcs',v.vpc,'a VPC network');need('vpcs',v.peer,'a peer VPC');if(v.vpc===v.peer)bad('Pick two different VPCs.');if(S.peerings.some(p=>p.vpc===v.vpc&&p.peer===v.peer&&p.id!==id))bad('That peering already exists.');const a=spokeOf(v.vpc),b=spokeOf(v.peer);if(a&&b&&a.hub===b.hub)bad('These VPCs already share an NCC hub.');clash(v.vpc,v.peer);return put('peerings',{name:v.name,vpc:v.vpc,peer:v.peer},id);}
function saveVm(v,id){chkName('vms',v.name,id);const s=need('subnets',v.subnet,'a subnet');const port=chkPort(v.port,'App port');if(!/^\//.test(v.healthPath||''))bad('Health check path must start with /.');if(v.sa&&!S.principals.some(p=>p.id===v.sa))bad('Pick a service account that exists.');
 const old=id&&get('vms',id);const o={name:v.name,vpc:s.vpc,subnet:s.id,region:s.region,zone:(REGIONS[s.region]||[]).includes(v.zone)?v.zone:REGIONS[s.region][0],machine:v.machine||'e2-micro',tags:tagList(v.tags),sa:v.sa||'',ext:!!v.ext,port,healthPath:v.healthPath};
 if(!old||old.subnet!==s.id)o.ip=freeIp(s);if(!old){o.state='RUNNING';o.app='ok';}
 const running=(old?old.state:o.state)==='RUNNING';o.extIp=!o.ext?'':running?(old&&old.extIp)||pubIp():'';return put('vms',o,id);}
/* the network side of a VM: everything here belongs to nic0, except tags, which GCP keeps on the VM */
function saveNic(v,id){const vm=get('vms',id),s=get('subnets',vm.subnet),c=cidr(s.cidr),ip=String(v.ip||'').trim(),n=ip2n(ip);
 if(ip!==vm.ip){if(vm.state==='RUNNING')bad('Stop '+vm.name+' first. GCP only changes the primary internal IP of a stopped VM.');if(n===null)bad('Enter an IPv4 address inside '+s.cidr+'.');if(!has(s.cidr,ip))bad(ip+' is outside '+s.name+' ('+s.cidr+').');
  if(n<c.base+2||n>c.base+c.size-3)bad(ip+' is one of the 4 addresses GCP reserves in every subnet range. Use '+n2ip(c.base+2)+' to '+n2ip(c.base+c.size-3)+'.');const o=S.vms.find(x=>x.id!==id&&x.subnet===s.id&&x.ip===ip)||S.lbs.find(x=>x.subnet===s.id&&x.ip===ip);if(o)bad(ip+' is already used by '+o.name+'.');}
 const tg=tagList(v.tags);vm.ip=ip;vm.tags=tg;vm.ext=!!v.ext;vm.extIp=!vm.ext?'':vm.state==='RUNNING'?vm.extIp||pubIp():'';audit('compute.instances.updateNetworkInterface',vm.name);return vm;}
function setVm(id,act){const v=get('vms',id);if(!v)return;if(act==='start'){v.state='RUNNING';if(v.ext&&!v.extIp)v.extIp=pubIp();}
 if(act==='stop'){v.state='TERMINATED';v.extIp='';}
 if(act==='crash')v.app='error-500';if(act==='timeout')v.app='timeout';if(act==='restore')v.app='ok';audit({start:'compute.instances.start',stop:'compute.instances.stop'}[act]||'simulator.app.'+act,v.name);}
function saveBs(v,id){chkName('backends',v.name,id);if(v.type==='serverless'){need('functions',v.fn,'a function');return put('backends',{name:v.name,type:'serverless',fn:v.fn,vms:[],port:443,hcPath:'/'},id);}
 const port=chkPort(v.port,'Backend port');if(!/^\//.test(v.hcPath||''))bad('Health check path must start with /.');const vms=(v.vms||[]).filter(x=>get('vms',x));
 S.lbs.filter(l=>l.scheme==='INTERNAL'&&id&&(l.backend===id||l.rules.some(r=>r.backend===id))).forEach(l=>vms.forEach(x=>{if(get('vms',x).vpc!==l.vpc)bad(nm('vms',x)+' is not in '+nm('vpcs',l.vpc)+', which internal load balancer '+l.name+' uses.');}));
 return put('backends',{name:v.name,type:'instances',vms,port,hcPath:v.hcPath,fn:''},id);}
function saveLb(v,id){chkName('lbs',v.name,id);need('backends',v.backend,'a default backend service');const port=chkPort(v.port,'Frontend port');const rules=(v.rules||[]).filter(r=>r.path||r.backend).map(r=>{if(!/^\/[^*]*(\/\*)?$/.test(r.path)&&r.path!=='/*')bad('Path "'+r.path+'" must start with / and may only end in /*, for example /api/*.');need('backends',r.backend,'a backend for '+r.path);return{path:r.path,backend:r.backend};});
 const old=id&&get('lbs',id);const o={name:v.name,scheme:v.scheme,proto:v.proto,port,https:!!v.https&&v.scheme==='EXTERNAL'&&v.proto==='HTTP'&&port!==443,cert:(v.cert===undefined?old&&old.cert:S.certs.some(c=>c.id===v.cert)&&v.cert)||'',backend:v.backend,rules,vpc:'',subnet:'',proxyCidr:''};
 if(v.scheme==='INTERNAL'){const s=need('subnets',v.subnet,'a subnet for the internal address');o.vpc=s.vpc;o.subnet=s.id;chkCidr(v.proxyCidr,'Proxy-only subnet');const clash=S.subnets.find(x=>x.vpc===s.vpc&&overlap(x.cidr,v.proxyCidr));if(clash)bad('The proxy-only range overlaps '+clash.name+'.');o.proxyCidr=v.proxyCidr;
  [o.backend,...rules.map(r=>r.backend)].forEach(b=>{const bs=get('backends',b);if(bs.type==='serverless')bad('In this simulator, internal load balancers use VM backends only.');bs.vms.forEach(x=>{if(get('vms',x)&&get('vms',x).vpc!==s.vpc)bad(nm('vms',x)+' is not in '+nm('vpcs',s.vpc)+'. Internal load balancer backends must share its VPC.');});});}
 if(!old||old.scheme!==o.scheme||old.subnet!==o.subnet)o.ip=v.scheme==='INTERNAL'?freeIp(get('subnets',o.subnet)):pubIp();return put('lbs',o,id);}
function saveFn(v,id){chkName('functions',v.name,id);if(v.trigger==='storage')need('buckets',v.triggerRef,'a trigger bucket');if(v.trigger==='pubsub')need('topics',v.triggerRef,'a trigger topic');if(v.kind==='gcs')need('buckets',v.target,'a bucket to write to');if(v.kind==='pubsub')need('topics',v.target,'a topic to publish to');
 return put('functions',{name:v.name,runtime:v.runtime,region:v.region||'us-central1',sa:v.sa||'',trigger:v.trigger,triggerRef:v.trigger==='http'?'':v.triggerRef,kind:v.kind,target:['gcs','pubsub'].includes(v.kind)?v.target:'',connector:v.connector||''},id);}
function saveBucket(v,id){chkName('buckets',v.name,id,/^[a-z0-9][a-z0-9._-]{1,61}[a-z0-9]$/);const o={name:v.name,location:v.location,pap:!!v.pap,ubla:!!v.ubla};if(!id)o.objects=[];return put('buckets',o,id);}
function saveSql(v,id){chkName('sqls',v.name,id);if(!v.priv&&!v.pub)bad('Turn on a private IP, a public IP, or both.');if(v.priv)need('vpcs',v.vpc,'a VPC network');list(v.authNets).forEach(c=>chkCidr(c,'Authorized network'));const old=id&&get('sqls',id);
 const o={name:v.name,engine:v.engine,port:v.engine.startsWith('MySQL')?3306:5432,vpc:v.priv?v.vpc:'',publicIp:v.pub?(old&&old.publicIp)||pubIp():'',authNets:list(v.authNets)};o.privateIp=v.priv?(old&&old.privateIp)||'10.200.0.'+(S.sqls.length+3):'';if(!old)o.state='RUNNABLE';return put('sqls',o,id);}
function saveTopic(v,id){chkName('topics',v.name,id);return put('topics',{name:v.name,published:0},id);}
function saveSub(v,id){chkName('subs',v.name,id);need('topics',v.topic,'a topic');return put('subs',{name:v.name,topic:v.topic,type:v.type||'pull',delivered:0,backlog:[]},id);}
function savePrincipal(v){let id;if(v.type==='serviceAccount'){if(!/^[a-z]([-a-z0-9]{4,28}[a-z0-9])$/.test(v.name||''))bad('Service account IDs are 6 to 30 characters: lowercase letters, numbers and hyphens, starting with a letter.');id='serviceAccount:'+v.name+'@'+PROJECT+'.iam.gserviceaccount.com';}
 else{if(!/^[^\s@,:]+@[^\s@,:]+\.[a-z]+$/i.test(v.name||''))bad('Enter an email address, like dana@acme.example.');id='user:'+v.name.toLowerCase();}
 if(S.principals.some(p=>p.id===id))bad('That principal already exists.');const o={id,type:v.type,name:shortP(id)};S.principals.push(o);audit('iam.create',o.name);return o;}
const resExists=r=>r==='project'||(()=>{const[t,id]=String(r).split(/:(.*)/);const c={bucket:'buckets',fn:'functions',topic:'topics'}[t];return !!(c&&get(c,id));})();
function saveBinding(v,id){if(!PUBLIC.includes(v.principal)&&!S.principals.some(p=>p.id===v.principal))bad('Pick a principal.');if(!ROLES[v.role])bad('Pick a role.');if(!resExists(v.resource))bad('Pick a resource.');
 if(PUBLIC.includes(v.principal)){if(v.resource==='project')bad('GCP does not allow '+v.principal+' on a whole project. Pick a bucket, function or topic.');if(v.resource.startsWith('bucket:')&&get('buckets',v.resource.slice(7)).pap)bad('Public Access Prevention is on for that bucket, so GCP refuses public bindings (412 Precondition Failed).');}
 if(S.bindings.some(b=>b.id!==id&&b.principal===v.principal&&b.role===v.role&&b.resource===v.resource))bad('That binding already exists.');
 const o=put('bindings',{principal:v.principal,role:v.role,resource:v.resource},id,'setIamPolicy');return o;}
function saveDeny(v,id){chkName('denies',v.name,id);if(!v.principal)bad('Pick a principal.');if(!(v.perms||[]).length)bad('Pick at least one permission.');return put('denies',{name:v.name,principal:v.principal,perms:v.perms},id);}

/* ---------- delete with dependency checks ---------- */
function del(coll,id){const o=coll==='principals'?S.principals.find(p=>p.id===id):get(coll,id);if(!o)return;const names=l=>l.map(x=>x.name).join(', ');const block=(l,w)=>{if(l.length)bad('Cannot delete '+o.name+': '+w+' '+names(l)+' still uses it.');};
 const rmBind=r=>{S.bindings=S.bindings.filter(b=>b.resource!==r);};
 if(coll==='vpcs'){block(S.vms.filter(v=>v.vpc===id),'VM');block(S.subnets.filter(v=>v.vpc===id),'subnet');block(S.spokes.filter(v=>v.vpc===id),'NCC spoke');block(S.peerings.filter(p=>p.vpc===id||p.peer===id),'peering');block(S.nats.filter(v=>v.vpc===id),'Cloud NAT');block(S.sqls.filter(v=>v.vpc===id),'Cloud SQL instance');block(S.functions.filter(f=>f.connector===id),'function connector');S.routes=S.routes.filter(r=>r.vpc!==id);S.firewall=S.firewall.filter(r=>r.vpc!==id);}
 if(coll==='subnets'){block(S.vms.filter(v=>v.subnet===id),'VM');block(S.lbs.filter(v=>v.subnet===id),'load balancer');}
 if(coll==='hubs')block(S.spokes.filter(s=>s.hub===id),'spoke');
 if(coll==='vms')S.backends.forEach(b=>b.vms=b.vms.filter(x=>x!==id));
 if(coll==='backends')block(S.lbs.filter(l=>l.backend===id||l.rules.some(r=>r.backend===id)),'load balancer');
 if(coll==='functions'){block(S.backends.filter(b=>b.fn===id),'backend service');rmBind('fn:'+id);}
 if(coll==='buckets'){if(o.objects.length)bad('Cannot delete '+o.name+': it still holds '+o.objects.length+' object(s). GCP only deletes empty buckets.');block(S.functions.filter(f=>f.triggerRef===id||f.target===id),'function');rmBind('bucket:'+id);}
 if(coll==='topics'){block(S.functions.filter(f=>f.triggerRef===id||f.target===id),'function');S.subs=S.subs.filter(s=>s.topic!==id);rmBind('topic:'+id);}
 if(coll==='principals'){block(S.vms.filter(v=>v.sa===id),'VM');block(S.functions.filter(f=>f.sa===id),'function');S.bindings=S.bindings.filter(b=>b.principal!==id);S.denies=S.denies.filter(b=>b.principal!==id);}
 if(coll==='backends')S.wafs.forEach(w=>w.attach=w.attach.filter(x=>x!==id));
 S[coll]=S[coll].filter(x=>x.id!==id);audit('delete',o.name||(o.role?o.role+' for '+shortP(o.principal):id));}

/* ---------- log query ---------- */

