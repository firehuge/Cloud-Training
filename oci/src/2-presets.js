/* ===== Presets ===== */
const R=(dir,proto,peer,min,max,desc,x)=>Object.assign({id:'r-'+Math.random().toString(36).slice(2,8),dir,proto,peerType:'cidr',peer,min:min||null,max:max||min||null,stateless:false,desc:desc||''},x);
const RT=(dest,type,target)=>({id:'r-'+Math.random().toString(36).slice(2,8),dest,type,target});
const ALLSVC='all-iad-services-in-oracle-services-network';
const egressAll=()=>R('egress','all','0.0.0.0/0',null,null,'Allow all outbound');
function baseIam(s){
  s.comps.push({id:'comp-root',name:'root',parent:null},{id:'comp-prod',name:'prod',parent:'comp-root'},{id:'comp-net',name:'shared-network',parent:'comp-root'});
  s.groups.push({id:'grp-admin',name:'Administrators',builtin:true},{id:'grp-app',name:'AppAdmins'},{id:'grp-net',name:'NetAdmins'},{id:'grp-audit',name:'Auditors'});
  s.users.push({id:'user-admin',name:'tenancy-admin',groups:['grp-admin'],builtin:true},{id:'user-alice',name:'alice',groups:['grp-app']},{id:'user-carol',name:'carol',groups:['grp-net']},{id:'user-bob',name:'bob',groups:['grp-audit']});
  s.policies.push({id:'pol-admin',name:'Tenant Admin Policy',comp:'comp-root',builtin:true,statements:['Allow group Administrators to manage all-resources in tenancy']},
    {id:'pol-people',name:'team-access',comp:'comp-root',statements:['Allow group AppAdmins to manage instance-family in compartment prod','Allow group AppAdmins to manage load-balancers in compartment prod','Allow group AppAdmins to read object-family in compartment prod','Allow group NetAdmins to manage virtual-network-family in compartment shared-network','Allow group Auditors to inspect all-resources in tenancy']})}
const inst=(id,name,subnet,ip,port,nsgs,comp,shape)=>({id,name,comp,subnet,nsgs,shape:shape||'VM.Standard.E4.Flex',ocpus:1,mem:8,ip,publicIp:null,port,healthPath:'/health',state:'RUNNING',app:'ok',ad:1});
/* DNS, HTTPS and WAF in front of a public Load Balancer */
function addWeb(s,lb){
  const crt=certMake({name:'company-local-wildcard',kind:'self',domains:['*.company.local','company.local'],comp:lb.comp});crt.id='cert-company';s.certs.push(crt);
  if(!lb.listeners.some(l=>l.port===443))lb.listeners.push({id:'lsn-https',name:'https-443',proto:'HTTPS',port:443,bs:lb.listeners[0].bs,rules:[],cert:crt.id});
  const z={id:'zone-company',name:'company.local',dns:'company.local',vis:'public',comp:lb.comp};s.zones.push(z);
  s.recs.push({id:'rec-app',name:'app.company.local',zone:z.id,type:'A',value:lb.publicIp,target:lb.id,ttl:300},{id:'rec-web',name:'web.company.local',zone:z.id,type:'CNAME',value:'app.company.local',target:'',ttl:300});
  s.wafs.push({id:'waf-edge',name:'edge-policy',on:true,def:'allow',attach:[lb.id],comp:lb.comp,rules:[{id:'wr-1',name:'block-bad-range',kind:'ip',match:'198.18.0.0/15',action:'deny',count:100,secs:60,pri:1000},{id:'wr-2',name:'block-admin',kind:'path',match:'/admin',action:'deny',count:100,secs:60,pri:1100},{id:'wr-3',name:'limit-per-ip',kind:'rate',match:'',action:'deny',count:100,secs:60,pri:9000}]})}
function fullState(){const s=blank();s.preset='full';baseIam(s);
  s.vcns.push({id:'vcn-prod',name:'prod-vcn',cidr:'10.0.0.0/16',comp:'comp-prod',flowLogs:true},{id:'vcn-shared',name:'shared-vcn',cidr:'10.1.0.0/16',comp:'comp-net',flowLogs:true});
  s.igws.push({id:'igw-prod',name:'prod-igw',vcn:'vcn-prod',enabled:true});
  s.nats.push({id:'nat-prod',name:'prod-nat',vcn:'vcn-prod',blocked:false,publicIp:'129.146.40.7'});
  s.sgws.push({id:'sgw-prod',name:'prod-sgw',vcn:'vcn-prod',service:ALLSVC});
  s.drgs.push({id:'drg-core',name:'core-drg',comp:'comp-net'});
  s.drts.push({id:'drt-core',name:'vcn-attachments-rt',drg:'drg-core',importAll:true,rules:[]});
  s.atts.push({id:'att-prod',name:'prod-attach',drg:'drg-core',vcn:'vcn-prod',rt:'drt-core'},{id:'att-shared',name:'shared-attach',drg:'drg-core',vcn:'vcn-shared',rt:'drt-core'});
  s.rts.push({id:'rt-pub',name:'prod-public-rt',vcn:'vcn-prod',rules:[RT('0.0.0.0/0','igw','igw-prod')]},
    {id:'rt-priv',name:'prod-private-rt',vcn:'vcn-prod',rules:[RT('0.0.0.0/0','nat','nat-prod'),RT(ALLSVC,'sgw','sgw-prod'),RT('10.1.0.0/16','drg','drg-core')]},
    {id:'rt-shared',name:'shared-rt',vcn:'vcn-shared',rules:[RT('10.0.0.0/16','drg','drg-core')]});
  s.sls.push({id:'sl-pub',name:'prod-public-sl',vcn:'vcn-prod',rules:[R('ingress','icmp','0.0.0.0/0',null,null,'Path MTU discovery'),egressAll()]},
    {id:'sl-app',name:'prod-app-sl',vcn:'vcn-prod',rules:[R('ingress','tcp','10.1.0.0/16',22,22,'SSH from ops'),R('ingress','tcp','10.1.0.0/16',8080,8080,'Monitoring from ops'),egressAll()]},
    {id:'sl-data',name:'prod-data-sl',vcn:'vcn-prod',rules:[R('ingress','tcp','10.0.2.0/24',1522,1522,'App tier to database'),egressAll()]},
    {id:'sl-shared',name:'shared-sl',vcn:'vcn-shared',rules:[R('ingress','tcp','10.0.0.0/16',9090,9090,'Metrics push from prod'),egressAll()]});
  s.nsgs.push({id:'nsg-lb',name:'lb-nsg',vcn:'vcn-prod',rules:[R('ingress','tcp','0.0.0.0/0',80,80,'Public HTTP'),R('ingress','tcp','0.0.0.0/0',443,443,'Public HTTPS')]},
    {id:'nsg-app',name:'app-nsg',vcn:'vcn-prod',rules:[R('ingress','tcp','nsg-lb',8080,8080,'Load Balancer to app',{peerType:'nsg'})]});
  s.subnets.push({id:'sub-pub',name:'prod-public',vcn:'vcn-prod',cidr:'10.0.1.0/24',public:true,comp:'comp-prod',rt:'rt-pub',sls:['sl-pub']},
    {id:'sub-app',name:'prod-app',vcn:'vcn-prod',cidr:'10.0.2.0/24',public:false,comp:'comp-prod',rt:'rt-priv',sls:['sl-app']},
    {id:'sub-data',name:'prod-data',vcn:'vcn-prod',cidr:'10.0.3.0/24',public:false,comp:'comp-prod',rt:'rt-priv',sls:['sl-data']},
    {id:'sub-shared',name:'shared-ops',vcn:'vcn-shared',cidr:'10.1.1.0/24',public:false,comp:'comp-net',rt:'rt-shared',sls:['sl-shared']});
  s.insts.push(inst('inst-web-1','web-1','sub-app','10.0.2.10',8080,['nsg-app'],'comp-prod'),inst('inst-web-2','web-2','sub-app','10.0.2.11',8080,['nsg-app'],'comp-prod'),inst('inst-ops-1','ops-1','sub-shared','10.1.1.10',9090,[],'comp-net','VM.Standard.A1.Flex'));
  s.lbs.push({id:'lb-prod',name:'prod-lb',comp:'comp-prod',public:true,subnets:['sub-pub'],nsgs:['nsg-lb'],ip:'10.0.1.10',publicIp:'129.146.20.15',listeners:[{id:'lsn-http',name:'http-80',proto:'HTTP',port:80,bs:'bs-web',rules:[]}],
    backendSets:[{id:'bs-web',name:'web-backends',policy:'ROUND_ROBIN',hc:{path:'/health',port:null,code:200},backends:[{id:'inst-web-1',kind:'inst',port:8080,drain:false},{id:'inst-web-2',kind:'inst',port:8080,drain:false}]}]});
  s.insts[1].ad=2;addWeb(s,s.lbs[0]);
  const o=(name,body)=>({name,body,size:body.length,t:Date.now()-36e5});
  s.buckets.push({id:'bkt-assets',name:'prod-assets',comp:'comp-prod',visibility:'Private',par:'none',objects:[o('config.json','{"feature":"on"}'),o('invoice-001.txt','Invoice 001, total 42.00')]},
    {id:'bkt-public',name:'public-downloads',comp:'comp-prod',visibility:'Public',par:'none',objects:[o('readme.txt','Anyone can read this file.')]});
  s.fns.push({id:'fn-order-writer',name:'order-writer',app:'orders-app',runtime:'python3.11',comp:'comp-prod',subnet:'sub-app',nsgs:[],ip:'10.0.2.12',trigger:'manual',eventBucket:null,behavior:'write',bucket:'bkt-assets',mem:256,timeout:30});
  s.adbs.push({id:'adb-orders',name:'ordersdb',comp:'comp-prod',subnet:'sub-data',nsgs:[],ip:'10.0.3.10',state:'AVAILABLE'});
  s.queues.push({id:'queue-orders',name:'orders-queue',comp:'comp-prod',maxDeliveries:3,visibility:30,messages:[{id:'m-1',body:'{"orderId":1001}',n:0,until:0}],dlq:[]});
  s.dgs.push({id:'dg-func',name:'FuncDG',rule:"ALL {resource.type = 'fnfunc', resource.compartment.id = 'prod'}"},{id:'dg-web',name:'WebDG',rule:"ALL {instance.compartment.id = 'prod'}"});
  s.policies.push({id:'pol-func',name:'function-access',comp:'comp-root',statements:['Allow dynamic-group FuncDG to manage objects in compartment prod']},{id:'pol-web',name:'web-read-assets',comp:'comp-root',statements:['Allow dynamic-group WebDG to read objects in compartment prod']});
  return s}
function emptyState(){const s=blank();baseIam(s);return s}
function at(minAgo,fn){clock=Date.now()-minAgo*6e4;try{fn()}finally{clock=null}}
const T=(src,dst,o)=>runTraffic(Object.assign({src,dst},o));
function breakProd(){
  const n=byId('nsg-app').rules[0];n.min=n.max=80;n.desc='Load Balancer to app (edited in change CHG-4471)';
  byId('rt-shared').rules=[];
  byId('pol-func').statements=['Allow dynamic-group FuncDG to read objects in compartment prod']}
function seed(broken){
  S.hstat={};syncHealth();
  at(52,()=>runHealth());for(let m=50;m>(broken?22:3);m-=6)at(m,()=>{T('internet','lb-prod',{path:['/','/orders','/login'][m%3]})});
  at(44,()=>T('inst-web-1','bkt-assets',{object:'config.json'}));at(41,()=>T('inst-web-1','inst-ops-1',{}));at(38,()=>T('internet','bkt-assets',{object:'config.json'}));
  at(34,()=>invokeFn(byId('fn-order-writer'),{object:'order-1001.json',orderId:1001},{}));at(31,()=>T('internet','bkt-public',{object:'readme.txt'}));at(28,()=>T('inst-ops-1','inst-web-1',{port:22}));
  if(!broken){byId('inst-web-2').app='error-500';at(16,syncHealth);at(15,()=>T('internet','lb-prod',{path:'/orders'}));byId('inst-web-2').app='ok';at(13,syncHealth);at(9,()=>T('inst-web-2','adb-orders',{}));at(2,()=>runHealth())}
  else{breakProd();at(20,syncHealth);for(const m of [18,14,9,5,2])at(m,()=>T('internet','lb-prod',{path:'/orders'}));at(12,()=>T('inst-web-1','inst-ops-1',{}));at(7,()=>invokeFn(byId('fn-order-writer'),{object:'order-1002.json'},{}));at(1,()=>runHealth())}
  S.ev=[];S.rr={}}
function loadPreset(p){
  S=p==='empty'?emptyState():fullState();S.preset=p;if(p!=='empty')seed(p==='broken')}

/* ===== Sample stacks for the IaC page ===== */
const STACKS=[
 {id:'web',name:'Public web tier',vcn:'stack-web-vcn',desc:'One VCN, a public and a private subnet, Internet and NAT Gateways, a flexible Load Balancer and one private web instance.',build(s,P){
   const v=P('vcns',{id:'vcn-stackweb',name:'stack-web-vcn',cidr:'10.50.0.0/16',comp:P.comp,flowLogs:true});
   const g=P('igws',{id:'igw-stackweb',name:'stack-web-igw',vcn:v.id,enabled:true}),n=P('nats',{id:'nat-stackweb',name:'stack-web-nat',vcn:v.id,blocked:false,publicIp:'129.146.50.9'});
   P('rts',{id:'rt-stackpub',name:'stack-public-rt',vcn:v.id,rules:[RT('0.0.0.0/0','igw',g.id)]});P('rts',{id:'rt-stackpriv',name:'stack-private-rt',vcn:v.id,rules:[RT('0.0.0.0/0','nat',n.id)]});
   P('sls',{id:'sl-stackpub',name:'stack-public-sl',vcn:v.id,rules:[R('ingress','tcp','0.0.0.0/0',80,80,'Public HTTP'),egressAll()]});P('sls',{id:'sl-stackpriv',name:'stack-private-sl',vcn:v.id,rules:[R('ingress','tcp','10.50.1.0/24',8080,8080,'From load balancer subnet'),egressAll()]});
   P('subnets',{id:'sub-stackpub',name:'stack-public',vcn:v.id,cidr:'10.50.1.0/24',public:true,comp:P.comp,rt:'rt-stackpub',sls:['sl-stackpub']});P('subnets',{id:'sub-stackpriv',name:'stack-private',vcn:v.id,cidr:'10.50.2.0/24',public:false,comp:P.comp,rt:'rt-stackpriv',sls:['sl-stackpriv']});
   P('insts',inst('inst-stackweb','stack-web-1','sub-stackpriv','10.50.2.10',8080,[],P.comp));
   P('lbs',{id:'lb-stackweb',name:'stack-lb',comp:P.comp,public:true,subnets:['sub-stackpub'],nsgs:[],ip:'10.50.1.10',publicIp:'129.146.50.20',listeners:[{id:'lsn-stack',name:'http-80',proto:'HTTP',port:80,bs:'bs-stackweb',rules:[]}],backendSets:[{id:'bs-stackweb',name:'stack-web-set',policy:'ROUND_ROBIN',hc:{path:'/health',port:null,code:200},backends:[{id:'inst-stackweb',kind:'inst',port:8080,drain:false}]}]})}},
 {id:'hub',name:'Two VCNs joined by a DRG',vcn:'stack-hub-vcn',desc:'Hub and spoke VCNs attached to a DRG with imported routes, plus an instance on each side to test between.',build(s,P){
   const d=P('drgs',{id:'drg-stack',name:'stack-drg',comp:P.comp});P('drts',{id:'drt-stack',name:'stack-drg-rt',drg:d.id,importAll:true,rules:[]});
   [['hub','10.60.0.0/16','10.61.0.0/16','10.60.1'],['spoke','10.61.0.0/16','10.60.0.0/16','10.61.1']].forEach(([n,c,o,pre])=>{
     P('vcns',{id:'vcn-stack'+n,name:'stack-'+n+'-vcn',cidr:c,comp:P.comp,flowLogs:true});P('atts',{id:'att-stack'+n,name:'stack-'+n+'-attach',drg:d.id,vcn:'vcn-stack'+n,rt:'drt-stack'});
     P('rts',{id:'rt-stack'+n,name:'stack-'+n+'-rt',vcn:'vcn-stack'+n,rules:[RT(o,'drg',d.id)]});P('sls',{id:'sl-stack'+n,name:'stack-'+n+'-sl',vcn:'vcn-stack'+n,rules:[R('ingress','tcp',o,8080,8080,'From the other VCN'),egressAll()]});
     P('subnets',{id:'sub-stack'+n,name:'stack-'+n+'-subnet',vcn:'vcn-stack'+n,cidr:pre+'.0/24',public:false,comp:P.comp,rt:'rt-stack'+n,sls:['sl-stack'+n]});P('insts',inst('inst-stack'+n,'stack-'+n+'-1','sub-stack'+n,pre+'.10',8080,[],P.comp))})}},
 {id:'fn',name:'Serverless writer',vcn:'stack-fn-vcn',desc:'A private subnet with a Service Gateway, a function, a private bucket, and the dynamic group and policy that let the function write.',build(s,P){
   const v=P('vcns',{id:'vcn-stackfn',name:'stack-fn-vcn',cidr:'10.70.0.0/16',comp:P.comp,flowLogs:true});P('sgws',{id:'sgw-stackfn',name:'stack-sgw',vcn:v.id,service:ALLSVC});
   P('rts',{id:'rt-stackfn',name:'stack-fn-rt',vcn:v.id,rules:[RT(ALLSVC,'sgw','sgw-stackfn')]});P('sls',{id:'sl-stackfn',name:'stack-fn-sl',vcn:v.id,rules:[R('egress','tcp',ALLSVC,443,443,'HTTPS to Oracle services',{peerType:'service'})]});
   P('subnets',{id:'sub-stackfn',name:'stack-fn-subnet',vcn:v.id,cidr:'10.70.1.0/24',public:false,comp:P.comp,rt:'rt-stackfn',sls:['sl-stackfn']});P('buckets',{id:'bkt-stackfn',name:'stack-uploads',comp:P.comp,visibility:'Private',par:'none',objects:[]});
   P('fns',{id:'fn-stackwriter',name:'stack-writer',app:'stack-app',runtime:'python3.11',comp:P.comp,subnet:'sub-stackfn',nsgs:[],ip:'10.70.1.10',trigger:'manual',eventBucket:null,behavior:'write',bucket:'bkt-stackfn',mem:256,timeout:30});
   P('dgs',{id:'dg-stack',name:'StackFuncDG',rule:"ALL {resource.type = 'fnfunc', resource.id = 'fn-stackwriter'}"});P('policies',{id:'pol-stack',name:'stack-function-access',comp:'comp-root',statements:["Allow dynamic-group StackFuncDG to manage objects in "+inComp(byId(P.comp))+" where target.bucket.name = 'stack-uploads'"]})}}];
function stackRun(k,s){const P=(col,o)=>{o.stack=k.id;s[col].push(o);return o};P.comp=(compByName('prod')||root()).id;k.build(s,P)}
/* the HCL preview comes from the same objects that get deployed */
function stackState(k){const s=blank();s.comps=S.comps;stackRun(k,s);return s}
const stackOn=k=>COLS.some(c=>S[c].some(r=>r.stack===k.id));
function stackDeploy(k){const p=stackState(k);for(const c of COLS)if(c!=='comps')for(const r of p[c]){if(byId(r.id)||S[c].some(x=>x.name===r.name))return'"'+r.name+'" already exists. Delete it first.'}
  for(const c of COLS)if(c!=='comps')S[c].push(...p[c]);return''}
function stackDestroy(k){for(const c of COLS)for(const r of S[c].filter(r=>r.stack===k.id))purge(r.id)}

/* ===== Deletes ===== */
function deps(id){const col=colOf(id),n=[],p=(r,w)=>n.push(r.name+(w?' ('+w+')':''));
  if(col==='rts')S.subnets.filter(s=>s.rt===id).forEach(s=>p(s,'subnet'));
  if(col==='sls')S.subnets.filter(s=>s.sls.includes(id)).forEach(s=>p(s,'subnet'));
  if(col==='nsgs'){[...S.insts,...S.lbs,...S.fns,...S.adbs].filter(x=>(x.nsgs||[]).includes(id)).forEach(x=>p(x,'attached'));S.nsgs.filter(g=>g.id!==id&&g.rules.some(r=>r.peer===id)).forEach(g=>p(g,'rule reference'))}
  if(col==='subnets')[...S.insts,...S.fns,...S.adbs].filter(x=>x.subnet===id).concat(S.lbs.filter(l=>l.subnets.includes(id))).forEach(x=>p(x,'in subnet'));
  if(col==='drgs')S.atts.filter(a=>a.drg===id).forEach(a=>p(a,'attachment'));
  if(col==='drts')S.atts.filter(a=>a.rt===id).forEach(a=>p(a,'attachment'));
  if(col==='comps'){S.comps.filter(c=>c.parent===id).forEach(c=>p(c,'child'));for(const c of COLS)if(c!=='comps')S[c].filter(r=>r.comp===id).forEach(r=>p(r))}
  if(col==='groups')S.users.filter(u=>u.groups.includes(id)).forEach(u=>p(u,'member'));
  if(col==='buckets'&&byId(id).objects.length)n.push(byId(id).objects.length+' object(s)');
  return n}
const vcnKids=id=>{const out=[];const sn=S.subnets.filter(s=>s.vcn===id).map(s=>s.id);
  for(const l of S.lbs)if(l.subnets.some(x=>sn.includes(x)))out.push(l.id);for(const c of ['insts','fns','adbs'])for(const r of S[c])if(sn.includes(r.subnet))out.push(r.id);
  for(const c of ['atts','subnets','rts','sls','nsgs','igws','nats','sgws'])for(const r of S[c])if(r.vcn===id)out.push(r.id);return out};
function purge(id){const col=colOf(id);if(!col)return;if(col==='vcns')vcnKids(id).forEach(purge);S[col]=S[col].filter(r=>r.id!==id);
  if(col==='insts'||col==='fns')for(const l of S.lbs)for(const b of l.backendSets)b.backends=b.backends.filter(x=>x.id!==id);
  if(col==='lbs')for(const w of S.wafs)w.attach=w.attach.filter(x=>x!==id);
  if(col==='zones')S.recs=S.recs.filter(r=>r.zone!==id);
  if(col==='drgs'){S.drts=S.drts.filter(t=>t.drg!==id);S.atts=S.atts.filter(a=>a.drg!==id)}
  if(col==='nsgs')for(const g of S.nsgs)g.rules=g.rules.filter(r=>r.peer!==id);
  if(col==='atts')for(const t of S.drts)t.rules=t.rules.filter(r=>r.att!==id);
  if(col==='buckets')for(const f of S.fns){if(f.bucket===id)f.bucket=null;if(f.eventBucket===id){f.eventBucket=null;f.trigger='manual'}}}

/* ===== Labs ===== */
const evs=t=>S.ev.filter(e=>e.type===t);
const routeTo=(sn,ip,type)=>{const r=sn&&lookup(sn,ip);return !!r&&r.type===type&&!!byId(r.target)};
const allHealth=()=>[...eachBackend()].map(x=>x.h.status);
const loadLab={
 web:()=>{S=emptyState()},
 lb:()=>{S=fullState();byId('lb-prod').backendSets[0].hc.path='/healthz';byId('inst-web-2').state='STOPPED';S.hstat={};at(8,()=>T('internet','lb-prod',{path:'/'}));at(3,()=>T('internet','lb-prod',{path:'/orders'}))},
 drg:()=>{S=fullState();S.drgs=[];S.atts=[];S.drts=[];byId('rt-priv').rules.pop();byId('rt-shared').rules=[];byId('sl-shared').rules=[egressAll()]},
 fn:()=>{S=fullState();S.fns=[];S.dgs=S.dgs.filter(d=>d.id!=='dg-func');S.policies=S.policies.filter(p=>p.id!=='pol-func')},
 outage:()=>{S=fullState();seed(true)},
 private:()=>{S=fullState();S.sgws=[];S.nats=[];byId('rt-priv').rules=byId('rt-priv').rules.filter(r=>r.type==='drg');S.lbs=[];
   S.buckets=[{id:'bkt-payroll',name:'payroll-docs',comp:'comp-prod',visibility:'Public',par:'none',objects:[{name:'payroll-dec.csv',body:'name,amount',size:11,t:Date.now()}]}];byId('fn-order-writer').bucket='bkt-payroll';
   byId('pol-web').statements=['Allow dynamic-group WebDG to manage all-resources in tenancy']}};
const LABS=[
 {id:'web',title:'Deploy a public web instance',time:'15 min',svc:'VCN, Internet Gateway, Security List, Compute',desc:'Start from nothing and build every piece a request needs to travel from the internet to a web server.',steps:[
  {t:'Create a VCN',d:'Give it the CIDR 10.0.0.0/16. OCI also creates a default route table and a default Security List for you.',go:'vcn',hint:'VCNs & Subnets, then Create VCN.',ok:()=>S.vcns.length>0},
  {t:'Create a public subnet',d:'Use 10.0.1.0/24 and choose Public. Keep the default route table and Security List.',go:'vcn',hint:'A public subnet only permits public IPs. It does not have internet access until you add a gateway and a route.',ok:()=>S.subnets.some(s=>s.public)},
  {t:'Create an Internet Gateway',d:'This is the door between the VCN and the internet.',go:'gw',hint:'Gateways, then Create Internet Gateway.',ok:()=>S.igws.some(g=>g.enabled&&S.subnets.some(s=>s.public&&s.vcn===g.vcn))},
  {t:'Route 0.0.0.0/0 to the Internet Gateway',d:'The gateway does nothing until the subnet route table points at it.',go:'rt',hint:'Route Tables, then Add route rule. Destination 0.0.0.0/0.',ok:()=>S.subnets.some(s=>s.public&&routeTo(s,CLIENT_IP,'igw'))},
  {t:'Launch an instance with a public IP',d:'Put it in the public subnet, listen on port 80, and turn on Assign public IPv4.',go:'compute',hint:'Compute Instances, then Launch instance.',ok:()=>S.insts.some(i=>i.publicIp&&i.port===80)},
  {t:'Open port 80 to the internet',d:'The default Security List only allows SSH. Add a stateful ingress rule for TCP 80 from 0.0.0.0/0.',go:'sec',hint:'Security Lists & NSGs. An NSG attached to the instance works too.',ok:()=>S.insts.some(i=>i.publicIp&&secFlow('ingress',ep(i.id),{ip:CLIENT_IP},i.port,50000).ok)},
  {t:'Send a request from the internet',d:'Run the Traffic Simulator from Internet to your instance and get a 200.',go:'traffic',hint:'If a hop is red, read its fix hint.',ok:()=>evs('trace').some(e=>e.src==='internet'&&colOf(e.dst)==='insts'&&e.status===200)}]},
 {id:'lb',title:'Load Balancer and CRITICAL backends',time:'10 min',svc:'Load Balancer, Compute, Logging',desc:'Users get 502 errors. Use health check reasons and logs to find out why, then prove traffic is balanced.',steps:[
  {t:'Reproduce the failure',d:'Send a request from Internet to prod-lb and watch it fail.',go:'traffic',hint:'Source Internet, destination prod-lb.',ok:()=>evs('trace').some(e=>e.dst==='lb-prod'&&e.status===502)},
  {t:'Find the health check reason in the logs',d:'In OCI Logging, search for status=CRITICAL.',go:'logs',hint:'Run Health Checks Now on the Load Balancer page writes fresh entries.',ok:()=>evs('logq').some(e=>/status\s*=\s*["']?critical/i.test(e.q)&&e.n>0)},
  {t:'Fix the health check path',d:'web-1 returns 404 because the backend set asks for the wrong page. Its app serves /health.',go:'lb',hint:'Edit the backend set and change the HTTP path.',ok:()=>allHealth().includes('OK')},
  {t:'Bring back the second backend',d:'web-2 is still CRITICAL for a different reason. Read it and fix it.',go:'compute',hint:'Its instance is stopped.',ok:()=>allHealth().length>=2&&allHealth().every(x=>x==='OK')},
  {t:'Prove both backends serve traffic',d:'Send a burst of 10 requests to prod-lb.',go:'traffic',hint:'Simulate Burst (10 Requests).',ok:()=>{const b=evs('trace').filter(e=>e.dst==='lb-prod'&&e.status===200).slice(-10);return b.length>=10&&new Set(b.map(e=>e.backend)).size>=2}}]},
 {id:'drg',title:'Connect two VCNs with a DRG',time:'15 min',svc:'DRG, Route Tables, Security Lists',desc:'prod-vcn and shared-vcn cannot talk. Join them with a Dynamic Routing Gateway and route both ways.',steps:[
  {t:'Create a DRG',d:'A DRG is a regional router. It comes with a route table that imports VCN routes automatically.',go:'drg',hint:'Dynamic Routing Gateway, then Create DRG.',ok:()=>S.drgs.length>0},
  {t:'Attach both VCNs',d:'Create one attachment for prod-vcn and one for shared-vcn.',go:'drg',hint:'Attach VCN, twice.',ok:()=>S.drgs.some(d=>['vcn-prod','vcn-shared'].every(v=>S.atts.some(a=>a.drg===d.id&&a.vcn===v)))},
  {t:'Route prod to shared',d:'In prod-private-rt, send 10.1.0.0/16 to the DRG.',go:'rt',hint:'Attaching a VCN does not change its subnet route tables.',ok:()=>routeTo(byId('sub-app'),'10.1.1.10','drg')},
  {t:'Route shared back to prod',d:'In shared-rt, send 10.0.0.0/16 to the DRG. Without it, replies are lost.',go:'rt',hint:'A one-way route looks like a timeout to the caller.',ok:()=>routeTo(byId('sub-shared'),'10.0.2.10','drg')},
  {t:'Allow the traffic in',d:'In shared-sl, allow ingress TCP 9090 from 10.0.0.0/16.',go:'sec',hint:'Routing gets the packet there. Security rules let it in.',ok:()=>{const o=ep('inst-ops-1'),x=ep('inst-web-1');return !!o&&!!x&&secFlow('ingress',o,x,9090,50000).ok}},
  {t:'Trace web-1 to ops-1',d:'Run the simulator from web-1 to ops-1 and get a 200 across the DRG.',go:'traffic',hint:'Port 9090.',ok:()=>evs('trace').some(e=>e.src==='inst-web-1'&&e.dst==='inst-ops-1'&&e.status===200&&e.via.some(n=>colOf(n)==='drgs'))}]},
 {id:'fn',title:'Function that writes to Object Storage',time:'15 min',svc:'Functions, Dynamic Groups, Policies, Object Storage',desc:'Functions have no passwords. Give one an identity with a dynamic group, and permission with a policy.',steps:[
  {t:'Create a function that writes objects',d:'Use the Write Object to Bucket template, bucket prod-assets, subnet prod-app, compartment prod.',go:'fn',hint:'OCI Functions, then Create function.',ok:()=>S.fns.some(f=>f.behavior==='write'&&f.bucket)},
  {t:'Invoke it and see it fail',d:'It reaches Object Storage, then is refused because it has no identity OCI can match.',go:'fn',hint:'Invoke with any JSON payload.',ok:()=>evs('invoke').some(e=>e.behavior==='write'&&e.status===502)},
  {t:'Create a dynamic group that matches it',d:"Matching rule: ALL {resource.type = 'fnfunc', resource.compartment.id = 'prod'}",go:'iam',hint:'Compartments & IAM Policies, then Create dynamic group.',ok:()=>S.fns.some(f=>f.behavior==='write'&&dgsFor(f).length>0)},
  {t:'Write the policy',d:'Allow dynamic-group <your group> to manage objects in compartment prod.',go:'iam',hint:'Creating an object needs manage. The use verb can only overwrite existing ones.',ok:()=>S.fns.some(f=>f.behavior==='write'&&byId(f.bucket)&&authorize(f.id,'manage','objects',byId(f.bucket).comp,{permission:'OBJECT_CREATE',bucket:nm(f.bucket)}).allow)},
  {t:'Invoke it again',d:'This time it returns 200 and a new object appears in the bucket.',go:'fn',hint:'Check Object Storage afterwards.',ok:()=>evs('invoke').some(e=>e.behavior==='write'&&e.status===200)}]},
 {id:'outage',title:'Production outage: three real bugs',time:'20 min',svc:'Everything',desc:'The site is down, monitoring lost prod, and orders are not saved. Three separate mistakes. No step tells you what is wrong.',steps:[
  {t:'Bring the website back',d:'Internet to prod-lb must return 200. Start with the health reasons on the Load Balancer page.',go:'lb',hint:'The app listens on 8080. Compare that with what app-nsg allows from lb-nsg.',ok:()=>evs('trace').some(e=>e.src==='internet'&&e.dst==='lb-prod'&&e.status===200)&&allHealth().every(x=>x==='OK')},
  {t:'Restore web-1 to ops-1',d:'web-1 must reach ops-1 on port 9090 across the DRG.',go:'traffic',hint:'The packet arrives. Look at the route table on the far side.',ok:()=>evs('trace').some(e=>e.src==='inst-web-1'&&e.dst==='inst-ops-1'&&e.status===200)},
  {t:'Make order-writer save orders',d:'Invoke order-writer and get a 200.',go:'fn',hint:'Check which verb the FuncDG policy grants. Creating objects needs manage.',ok:()=>evs('invoke').some(e=>e.fn==='fn-order-writer'&&e.status===200)}]},
 {id:'private',title:'Private storage and least privilege',time:'15 min',svc:'Object Storage, Service Gateway, IAM',desc:'Payroll files are public and every web server is a tenancy admin. Lock both down without breaking web-1.',steps:[
  {t:'Make payroll-docs private',d:'Anyone on the internet can read it right now.',go:'os',hint:'Edit the bucket and set visibility to Private.',ok:()=>!!byId('bkt-payroll')&&byId('bkt-payroll').visibility==='Private'},
  {t:'Prove anonymous reads fail',d:'Trace Internet (Anonymous) to payroll-docs with OBJECT_READ.',go:'traffic',hint:'OCI returns 404 on purpose.',ok:()=>evs('trace').some(e=>e.src==='internet'&&e.dst==='bkt-payroll'&&e.op!=='OBJECT_CREATE'&&!e.ok)},
  {t:'Create a Service Gateway',d:'Add one to prod-vcn so private instances can reach Object Storage without the internet.',go:'gw',hint:'Gateways, then Create Service Gateway.',ok:()=>S.sgws.some(g=>g.vcn==='vcn-prod')},
  {t:'Route Oracle services to it',d:'In prod-private-rt, send All IAD Services to the Service Gateway.',go:'rt',hint:'The destination is a service label, not a CIDR.',ok:()=>routeTo(byId('sub-app'),OS_IP,'sgw')},
  {t:'Replace the broad policy',d:'WebDG can manage all-resources in tenancy. Change it to read objects in compartment prod only.',go:'iam',hint:'Edit policy web-read-assets.',ok:()=>{const x={permission:'OBJECT_READ',bucket:'payroll-docs'};return authorize('inst-web-1','read','objects','comp-prod',x).allow&&!authorize('inst-web-1','manage','objects','comp-prod',{permission:'OBJECT_CREATE',bucket:'payroll-docs'}).allow&&!authorize('inst-web-1','inspect','instances','comp-prod').allow&&!authorize('inst-web-1','read','objects','comp-net',x).allow}},
  {t:'Prove read works and write does not',d:'Trace web-1 to payroll-docs twice: OBJECT_READ passes, OBJECT_CREATE is denied.',go:'traffic',hint:'Run both operations.',ok:()=>{const e=evs('trace').filter(e=>e.src==='inst-web-1'&&e.dst==='bkt-payroll');return e.some(x=>x.ok&&x.op==='OBJECT_READ'&&x.via.some(n=>colOf(n)==='sgws'))&&e.some(x=>!x.ok&&x.op==='OBJECT_CREATE'&&x.status===404)}}]}];
function startLab(id){loadLab[id]();S.preset='lab';S.ev=[];S.lab={id,done:0,at:S.en||0};S.hstat={};syncHealth()}
function checkLab(){if(!S.lab)return false;const L=LABS.find(l=>l.id===S.lab.id);if(!L){S.lab=null;return false}let ch=false;while(S.lab.done<L.steps.length){let ok=false;try{ok=!!L.steps[S.lab.done].ok()}catch(e){}if(!ok)break;S.lab.done++;S.lab.at=S.en||0;ch=true}
  if(S.lab.done===L.steps.length)DONE[L.id]=true;return ch}
let DONE={};
