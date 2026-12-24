'use strict';
/* ===== State ===== */
const COLS=['comps','users','groups','dgs','policies','vcns','subnets','igws','nats','sgws','rts','sls','nsgs','drgs','atts','drts','insts','lbs','buckets','fns','adbs','queues','zones','recs','wafs','certs'];
const GROUPS=['oci_vcn_flow_logs','oci_lb_access','oci_lb_health','oci_functions','oci_object_storage','oci_waf','simulator_dns','simulator_browser'];
const blank=()=>{const s={v:1,app:'oci-simulator',preset:'empty',logs:[],ev:[],rr:{},hstat:{},lab:null,labsDone:{}};COLS.forEach(c=>s[c]=[]);return s};
let S=blank(), clock=null;
const now=()=>clock===null?Date.now():clock;
const byId=id=>{if(!id)return null;for(const c of COLS){const r=S[c].find(x=>x.id===id);if(r)return r}return null};
const colOf=id=>COLS.find(c=>S[c].some(x=>x.id===id))||null;
const uid=p=>{let s;do{s=p+'-'+Math.random().toString(36).slice(2,7).padEnd(5,'x')}while(byId(s));return s};
const nm=id=>{const r=byId(id);return r?r.name:(id==='internet'?'Internet':'(deleted)')};
const add=(col,o)=>{S[col].push(o);return o};
const root=()=>S.comps.find(c=>!c.parent);

/* ===== IPv4 ===== */
const num=ip=>{const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip||'').trim());if(!m)return null;const a=m.slice(1).map(Number);return a.some(x=>x>255)?null:a[0]*16777216+a[1]*65536+a[2]*256+a[3]};
const ipStr=n=>[n/16777216,n/65536,n/256,n].map(x=>Math.floor(x)%256).join('.');
const cidr=c=>{const m=/^([\d.]+)\/(\d{1,2})$/.exec(String(c||'').trim());if(!m)return null;const n=num(m[1]),len=+m[2];if(n===null||len>32)return null;const size=2**(32-len),base=Math.floor(n/size)*size;return{base,len,size,end:base+size-1,exact:base===n}};
const inCidr=(ip,c)=>{const k=cidr(c),n=num(ip);return !!k&&n!==null&&n>=k.base&&n<=k.end};
const overlap=(a,b)=>{const x=cidr(a),y=cidr(b);return !!x&&!!y&&x.base<=y.end&&y.base<=x.end};
const cidrErr=c=>{const k=cidr(c);if(!k)return '"'+c+'" is not a valid IPv4 CIDR. Example: 10.0.0.0/16';if(!k.exact)return c+' has host bits set. The network address is '+ipStr(k.base)+'/'+k.len+'.';return ''};
const SVC={'all-iad-services-in-oracle-services-network':'134.70.0.0/16','oci-iad-objectstorage':'134.70.24.0/21'};
const SVCNAME={'all-iad-services-in-oracle-services-network':'All IAD Services','oci-iad-objectstorage':'OCI IAD Object Storage'};
const toCidr=d=>SVC[d]||d;
const destName=d=>SVCNAME[d]||d;
const OS_IP='134.70.24.10', CLIENT_IP='203.0.113.50', WEB_IP='198.51.100.20';
const usedIps=()=>[...S.insts,...S.lbs,...S.fns,...S.adbs].map(x=>x.ip);
const freeIp=sn=>{const k=cidr(sn.cidr),u=new Set(usedIps());const start=k.size>32?10:2;for(let i=start;i<k.size-1;i++){const ip=ipStr(k.base+i);if(!u.has(ip))return ip}for(let i=2;i<start;i++){const ip=ipStr(k.base+i);if(!u.has(ip))return ip}return null};
const freePub=()=>{const u=new Set([...S.insts,...S.lbs].map(x=>x.publicIp));let ip;do{ip='129.146.'+(10+Math.floor(Math.random()*200))+'.'+(2+Math.floor(Math.random()*250))}while(u.has(ip));return ip};

/* ===== Logging ===== */
let logSeq=0;
function log(group,level,msg,data){S.logs.push({id:'log-'+(++logSeq)+'-'+Math.random().toString(36).slice(2,6),t:now(),group,level,msg,data});if(S.logs.length>2500)S.logs.splice(0,S.logs.length-2500)}
function ev(type,o){S.en=(S.en||0)+1;S.ev.push(Object.assign({t:now(),type,i:S.en},o));if(S.ev.length>300)S.ev.shift()}

/* ===== Conditions (dynamic-group rules and policy where-clauses share one grammar) ===== */
function parseCond(src){
  let i=0;const s=String(src||'');
  const ws=()=>{while(/\s/.test(s[i]||''))i++};
  function node(){ws();const g=/^(any|all)\s*\{/i.exec(s.slice(i));
    if(g){i+=g[0].length;const kids=[];ws();while(s[i]!=='}'){if(i>=s.length)throw Error('Missing closing }');kids.push(node());ws();if(s[i]===','){i++;ws()}else if(s[i]!=='}')throw Error('Expected , or } near "'+s.slice(i,i+16)+'"')}i++;if(!kids.length)throw Error('Empty condition list { }');return{op:g[1].toLowerCase(),kids}}
    const c=/^([a-zA-Z][\w.\-]*)\s*(!=|=)\s*(?:'([^']*)'|"([^"]*)"|\/([^\/]*)\/)/.exec(s.slice(i));
    if(!c)throw Error("Expected a condition like resource.type = 'fnfunc' near \""+s.slice(i,i+20)+'"');
    i+=c[0].length;return{k:c[1].toLowerCase(),neg:c[2]==='!=',val:c[3]??c[4]??c[5],pat:c[5]!==undefined}}
  const r=node();ws();if(i<s.length)throw Error('Unexpected text: "'+s.slice(i,i+20)+'"');return r}
function evalCond(n,ctx){
  if(n.op)return n.op==='any'?n.kids.some(k=>evalCond(k,ctx)):n.kids.every(k=>evalCond(k,ctx));
  let v=ctx[n.k];if(v===undefined||v===null||v==='')return false;v=[].concat(v);
  const hit=v.some(x=>{const a=String(x).toLowerCase(),b=n.val.toLowerCase();if(!n.pat)return a===b;return new RegExp('^'+b.split('*').map(p=>p.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$').test(a)});
  return n.neg?!hit:hit}

/* ===== IAM ===== */
const VERBS={inspect:1,read:2,use:3,manage:4};
const FAM={'object-family':['buckets','objects','objectstorage-namespaces'],'virtual-network-family':['vcns','subnets','route-tables','security-lists','network-security-groups','internet-gateways','nat-gateways','service-gateways','drgs','drg-attachments'],'instance-family':['instances','instance-images','volume-attachments'],'volume-family':['volumes','volume-backups','volume-attachments'],'functions-family':['fn-app','fn-function','fn-invocation'],'autonomous-database-family':['autonomous-databases','autonomous-backups'],'logging-family':['log-groups','log-content']};
const RTYPES=[...new Set(Object.values(FAM).flat().concat(['load-balancers','queues','compartments','users','groups','dynamic-groups','policies']))];
const ALLTYPES=['all-resources',...Object.keys(FAM),...RTYPES];
function parseStmt(raw){
  const s=String(raw).trim();
  if(!/^allow\b/i.test(s))return{err:'A statement must start with "Allow".'};
  if(!/\sto\s/i.test(s))return{err:'Missing "to". Pattern: Allow <subject> to <verb> <resource-type> in <location>'};
  const m=/^allow\s+(any-user|(?:group|dynamic-group|service)\s+.+?)\s+to\s+(\S+)\s+(\S+)\s+in\s+(tenancy|compartment\s+(?:id\s+)?(\S+))(?:\s+where\s+(.+))?$/i.exec(s);
  if(!m)return{err:/\sin\s/i.test(s)?'Could not read this statement. Pattern: Allow group <name> to <verb> <resource-type> in compartment <name>':'Missing "in compartment <name>" or "in tenancy".'};
  const verb=m[2].toLowerCase(),rtype=m[3].toLowerCase();
  if(!VERBS[verb])return{err:'"'+m[2]+'" is not an OCI verb. Use inspect, read, use or manage.'};
  if(!ALLTYPES.includes(rtype))return{err:'"'+m[3]+'" is not a resource-type this simulator knows. Try instances, objects, object-family or virtual-network-family.'};
  if(m[5]&&/^root$/i.test(m[5]))return{err:'The root compartment is the tenancy. Write "in tenancy" instead of "in compartment root".'};
  let stype='any-user',names=[];
  const q=/^(group|dynamic-group|service)\s+(.+)$/i.exec(m[1]);
  if(q){stype=q[1].toLowerCase();names=q[2].split(',').map(x=>x.trim().replace(/['"]/g,'').replace(/^[^\/]+\//,''))}
  let where=null;if(m[6]){try{where=parseCond(m[6])}catch(e){return{err:'where clause: '+e.message}}}
  return{stype,names,verb,rtype,tenancy:/^tenancy$/i.test(m[4]),comp:m[5]?m[5].split(':').pop():null,where,raw:s}}
const covers=(have,want)=>have==='all-resources'||have===want||(FAM[have]||[]).includes(want)||(!!FAM[want]&&FAM[want].every(x=>covers(have,x)));
const compByName=n=>S.comps.find(c=>c.id===n||c.name.toLowerCase()===String(n).toLowerCase());
const inComp=c=>!c?'compartment ?':c.parent?'compartment '+c.name:'tenancy';
const within=(id,anc)=>{let c=byId(id),g=0;while(c&&g++<20){if(c.id===anc)return true;c=byId(c.parent)}return false};
function resCtx(r){const col=colOf(r.id),c=byId(r.comp),cv=c?[c.id,c.name]:[];
  if(col==='fns')return{'resource.type':'fnfunc','resource.id':[r.id,r.name],'resource.compartment.id':cv};
  if(col==='insts')return{'instance.id':[r.id,r.name],'instance.compartment.id':cv,'resource.type':'instance','resource.id':[r.id,r.name],'resource.compartment.id':cv};
  return{}}
const dgMatch=(dg,r)=>{try{return evalCond(parseCond(dg.rule),resCtx(r))}catch(e){return false}};
const dgsFor=r=>S.dgs.filter(d=>dgMatch(d,r));
function joinDg(dg,r){if(dgMatch(dg,r))return;const c="resource.id = '"+r.id+"'";const t=dg.rule.trim();dg.rule=/^any\s*\{/i.test(t)?t.replace(/\}\s*$/,', '+c+'}'):'ANY {'+(t?t+', ':'')+c+'}'}
function who(p){
  if(!p||p==='anon')return{anon:true,label:'Anonymous',groups:[],dgs:[]};
  const r=byId(p),col=colOf(p);if(!r)return{anon:true,label:'Unknown principal',groups:[],dgs:[]};
  if(col==='users')return{label:'user '+r.name,groups:r.groups.map(nm),dgs:[]};
  if(col==='groups')return{label:'group '+r.name,groups:[r.name],dgs:[]};
  if(col==='dgs')return{label:'dynamic-group '+r.name,groups:[],dgs:[r.name]};
  return{label:(col==='fns'?'function ':'instance ')+r.name,resource:true,groups:[],dgs:dgsFor(r).map(d=>d.name)}}
function subjectHit(p,w){const lc=a=>a.map(x=>x.toLowerCase());if(p.stype==='any-user')return !w.anon;const n=lc(p.names);return p.stype==='group'?lc(w.groups).some(g=>n.includes(g)):p.stype==='dynamic-group'?lc(w.dgs).some(g=>n.includes(g)):false}
function authorize(pid,verb,rtype,compId,x={}){
  const w=who(pid),comp=byId(compId),cn=comp?comp.name:'?';
  const base={allow:false,who:w.label,verb,rtype,comp:cn,near:[]};
  if(w.anon)return Object.assign(base,{why:'Anonymous callers have no IAM identity, so no policy can ever match them.',fix:'Sign in as a user, or make the bucket public or use a Pre-Authenticated Request.'});
  const ctx={'request.permission':x.permission,'request.operation':x.operation,'target.bucket.name':x.bucket,'target.compartment.name':cn,'request.region':'iad'};
  for(const pol of S.policies)for(const st of pol.statements){const p=parseStmt(st);if(p.err||!subjectHit(p,w))continue;
    const tgt=p.tenancy?root():compByName(p.comp);let bad='';
    if(!tgt)bad='compartment "'+p.comp+'" does not exist';
    else if(!within(tgt.id,pol.comp))bad='the policy is attached to "'+nm(pol.comp)+'", which cannot grant access to "'+tgt.name+'"';
    else if(!covers(p.rtype,rtype))bad='it covers '+p.rtype+', not '+rtype;
    else if(!within(compId,tgt.id))bad='it applies to compartment '+tgt.name+', not '+cn;
    else if(VERBS[p.verb]<VERBS[verb])bad='the verb "'+p.verb+'" is weaker than the "'+verb+'" this needs';
    else if(p.where&&!evalCond(p.where,ctx))bad='its where-clause is false for this request';
    if(!bad)return Object.assign(base,{allow:true,stmt:p.raw,policy:pol.name,why:'Matched a statement in policy "'+pol.name+'".'});
    base.near.push({stmt:p.raw,policy:pol.name,bad})}
  const subj=w.resource||w.dgs.length?(w.dgs.length?'dynamic-group '+w.dgs[0]:'dynamic-group <name>'):(w.groups.length?'group '+w.groups[0]:'group <name>');
  base.fix='Add: Allow '+subj+' to '+verb+' '+rtype+' in '+inComp(comp);
  if(w.resource&&!w.dgs.length)base.why=w.label+' is not a member of any dynamic group, so no policy applies to it.';
  else if(!w.resource&&!w.groups.length&&!w.dgs.length)base.why=w.label+' is not in any group, and OCI policies are granted to groups.';
  else base.why='No policy statement allows this. OCI denies by default.'+(base.near.length?' Closest statement: '+base.near[0].bad+'.':'');
  if(w.resource&&!w.dgs.length)base.fix='Create a dynamic group whose matching rule includes '+w.label+', then '+base.fix.toLowerCase().replace('add: allow','add: Allow')+'.';
  return base}

/* ===== Object Storage authorization ===== */
const OPS={OBJECT_READ:{verb:'read',api:'GetObject'},OBJECT_CREATE:{verb:'manage',api:'PutObject'},OBJECT_DELETE:{verb:'manage',api:'DeleteObject'}};
function objAuth(pid,op,b,usePar){
  if(usePar){if(!b.par||b.par==='none')return{allow:false,why:'Bucket "'+b.name+'" has no active Pre-Authenticated Request.',fix:'Create a Pre-Authenticated Request on the bucket.'};
    const ok=op==='OBJECT_READ'?b.par!=='write':op==='OBJECT_CREATE'?b.par!=='read':false;
    return ok?{allow:true,why:'The Pre-Authenticated Request URL grants '+b.par+' access. No identity is needed.',stmt:'PAR: '+b.par}:{allow:false,why:'The Pre-Authenticated Request only allows '+b.par+'.',fix:'Create one that allows this operation.'}}
  if(b.visibility==='Public'&&op==='OBJECT_READ')return{allow:true,why:'Bucket visibility is Public, so anyone can read its objects without signing in.',stmt:'Bucket visibility: ObjectRead (Public)'};
  return authorize(pid,OPS[op].verb,'objects',b.comp,{permission:op,operation:OPS[op].api,bucket:b.name})}
function objOp(pid,op,b,name,body,o={}){
  const a=objAuth(pid,op,b,o.par),w=who(pid);let status,msg;
  const ix=b.objects.findIndex(x=>x.name===name);
  if(!a.allow){status=404;msg='BucketNotFound or not authorized'}
  else if(op!=='OBJECT_CREATE'&&ix<0){status=404;msg='ObjectNotFound: '+name}
  else{status=op==='OBJECT_DELETE'?204:200;msg=OPS[op].api+' '+name}
  const good=status<300;
  log('oci_object_storage',good?'INFO':'ERROR',OPS[op].api+' '+b.name+'/'+name+' -> '+status+(good?'':' '+(a.allow?'ObjectNotFound':'NotAuthorizedOrNotFound')),{operation:OPS[op].api,permission:op,bucket:b.name,object:name,principal:o.par?'PAR':w.label,decision:a.allow?'ALLOW':'DENY',status,statement:a.stmt||null,reason:good?a.why:(a.allow?msg:a.why),sourceIp:o.ip||'console',network:o.net||'public endpoint'});
  ev('os',{p:o.par?'par':pid,op,b:b.id,ok:good,status});
  const r={ok:good,status,auth:a,msg,events:[]};
  if(good&&op==='OBJECT_CREATE'){const rec={name,size:new Blob([String(body??'')]).size,body:String(body??'').slice(0,4000),t:now()};if(ix>=0)b.objects[ix]=rec;else b.objects.push(rec);
    for(const f of S.fns.filter(f=>f.trigger==='event'&&f.eventBucket===b.id)){
      if((o.depth||0)>=1){log('oci_functions','WARN','Recursion guard stopped '+f.name+': it writes to the bucket that triggers it',{function:f.id,functionName:f.name,bucket:b.name});continue}
      r.events.push({fn:f.name,res:invokeFn(f,{eventType:'com.oraclecloud.objectstorage.createobject',data:{resourceName:name,additionalDetails:{bucketName:b.name}}},{source:'Object Event',depth:(o.depth||0)+1})})}}
  if(good&&op==='OBJECT_DELETE')b.objects.splice(ix,1);
  if(good&&op==='OBJECT_READ')r.body=b.objects[ix].body;
  return r}

/* ===== Security rules ===== */
const ruleText=r=>(r.stateless?'stateless ':'')+r.dir+' '+r.proto.toUpperCase()+' '+(r.dir==='ingress'?'from ':'to ')+(r.peerType==='nsg'?'NSG '+nm(r.peer):destName(r.peer))+(r.proto==='all'||r.proto==='icmp'?'':' port '+(r.min?(r.min===r.max?r.min:r.min+'-'+r.max):'all'));
function secMatch(dir,e,peer,proto,port){const out=[];
  const test=(r,src)=>{if(r.dir!==dir)return;if(r.proto!=='all'&&r.proto!==proto)return;
    if(r.proto!=='all'&&r.min&&(port<r.min||port>r.max))return;
    if(r.peerType==='nsg'?!(peer.nsgs||[]).includes(r.peer):!inCidr(peer.ip,toCidr(r.peer)))return;out.push({rule:r,src})};
  for(const id of (e.subnet?e.subnet.sls:[])){const l=byId(id);if(l)l.rules.forEach(r=>test(r,'Security List "'+l.name+'"'))}
  for(const id of e.nsgs||[]){const g=byId(id);if(g)g.rules.forEach(r=>test(r,'NSG "'+g.name+'"'))}
  return out}
function secFlow(dir,e,peer,port,eph){
  const m=secMatch(dir,e,peer,'tcp',port);if(!m.length)return{ok:false};
  const sl=m.find(x=>x.rule.stateless);
  if(sl&&!secMatch(dir==='ingress'?'egress':'ingress',e,peer,'tcp',eph).length)return{ok:false,stateless:true,m:sl};
  return{ok:true,m:sl||m[0]}}

/* ===== Endpoints and routing ===== */
function ep(id){const r=byId(id),col=colOf(id);if(!r)return null;
  const sn=byId(col==='lbs'?r.subnets[0]:r.subnet);
  return{id,col,r,name:r.name,ip:r.ip,pub:sn&&sn.public?r.publicIp||null:null,subnet:sn,vcn:sn?byId(sn.vcn):null,nsgs:r.nsgs||[]}}
const GWTYPE={igw:'Internet Gateway',nat:'NAT Gateway',sgw:'Service Gateway',drg:'DRG'};
function lookup(sn,ip){const v=byId(sn.vcn);if(inCidr(ip,v.cidr))return{type:'local',dest:v.cidr};
  const rt=byId(sn.rt);if(!rt)return null;let best=null;
  for(const r of rt.rules){const c=toCidr(r.dest);if(inCidr(ip,c)&&(!best||cidr(c).len>cidr(toCidr(best.dest)).len))best=r}return best}
const drgRoutes=att=>{const t=byId(att.rt);if(!t)return[];const out=t.rules.map(r=>({dest:r.dest,att:r.att,kind:'static'}));
  if(t.importAll)for(const a of S.atts)if(a.drg===att.drg&&a.id!==att.id){const v=byId(a.vcn);if(v)out.push({dest:v.cidr,att:a.id,kind:'dynamic'})}return out};
function drgLookup(att,ip){let b=null;for(const r of drgRoutes(att))if(inCidr(ip,r.dest)){const l=cidr(r.dest).len;if(!b||l>cidr(b.dest).len||(l===cidr(b.dest).len&&r.kind==='static'&&b.kind!=='static'))b=r}return b}
const hop=(c,node,ok,title,detail,hint,view)=>{c.hops.push({node,ok,title,detail,hint:ok?'':hint||'',view:ok?'':view||'',stage:c.stage||''});if(!ok)c.ok=false;return ok};
function flow(c,e,action,src,dst,port,why){if(c.dry||!e.vcn||!e.vcn.flowLogs)return;
  log('oci_vcn_flow_logs',action==='ACCEPT'?'INFO':'WARN',action+' TCP '+src+':'+c.eph+' -> '+dst+':'+port+' on '+e.name,{action,protocol:'TCP',sourceAddress:src,sourcePort:c.eph,destinationAddress:dst,destinationPort:port,vnic:e.id,vcn:e.vcn.name,subnet:e.subnet.name,packets:action==='ACCEPT'?6+Math.floor(Math.random()*20):1,reason:why})}
function sec(c,dir,e,peer,port,peerLabel){
  const s=secFlow(dir,e,peer,port,c.eph),I=dir==='ingress';
  const src=I?peer.ip:e.ip,dst=I?e.ip:peer.ip;
  if(s.ok){flow(c,e,'ACCEPT',src,dst,port,s.m.src);return hop(c,e.id,true,(I?'Ingress':'Egress')+' allowed at '+e.name,s.m.src+': '+ruleText(s.m.rule)+(s.m.rule.stateless?' (return traffic is allowed too)':''))}
  flow(c,e,'REJECT',src,dst,port,s.stateless?'stateless rule has no return rule':'no matching rule');
  if(s.stateless)return hop(c,e.id,false,'Return traffic blocked at '+e.name,s.m.src+' matched a stateless rule. Stateless rules are not connection-tracked, so the reply on port '+c.eph+' needs its own rule and there is none.','Make the rule stateful, or add a matching '+(I?'egress':'ingress')+' rule for ephemeral ports 1024-65535.','sec');
  const lists=e.subnet.sls.map(nm).join(', ')||'none',ng=e.nsgs.map(nm).join(', ')||'none';
  return hop(c,e.id,false,(I?'Ingress':'Egress')+' blocked at '+e.name,'No rule allows TCP '+port+(I?' from ':' to ')+(peerLabel||peer.ip)+'. Checked Security Lists: '+lists+'. NSGs: '+ng+'.','Add a stateful '+dir+' rule: '+(I?'source ':'destination ')+(peer.sub||peer.ip+'/32')+(I&&(peer.nsgs||[]).length?' (or an NSG rule with source NSG "'+nm(peer.nsgs[0])+'")':'')+', TCP port '+port+'. OCI allows traffic if any Security List or NSG rule matches.','sec')}
function drgPass(c,vcn,drgId,ip,back){
  const drg=byId(drgId),L=back?'Return path: ':'';if(!drg)return hop(c,null,false,L+'Route target is gone','The route points at a DRG that no longer exists.','Edit the route rule and pick a live DRG.','rt')&&null;
  const att=S.atts.find(a=>a.drg===drgId&&a.vcn===vcn.id);
  if(!att){hop(c,drgId,false,L+'VCN is not attached to the DRG','"'+vcn.name+'" has a route to '+drg.name+' but no DRG attachment.','Attach '+vcn.name+' to '+drg.name+'.','drg');return null}
  const r=drgLookup(att,ip);
  if(!r){hop(c,drgId,false,L+'DRG has no route','DRG route table "'+nm(att.rt)+'" has no entry for '+ip+'.','Attach the other VCN, turn on route import, or add a static DRG route.','drg');return null}
  const da=byId(r.att),dv=da&&byId(da.vcn);
  if(!dv||!inCidr(ip,dv.cidr)){hop(c,drgId,false,L+'DRG next hop is wrong','The best route ('+r.dest+') goes to '+(dv?dv.name:'a deleted attachment')+', which does not contain '+ip+'.','Fix the static route in the DRG route table.','drg');return null}
  hop(c,drgId,true,L+drg.name+' forwards to '+dv.name,'DRG route table "'+nm(att.rt)+'": '+r.dest+' ('+r.kind+') to attachment '+dv.name);return dv}
/* private path: same VCN, or across a DRG */
function connect(c,s,d,port){
  if(!s.subnet||!d.subnet)return hop(c,(d.subnet?s:d).id,false,'No subnet','This resource is no longer in a subnet.','Recreate it in a valid subnet.');
  const same=s.vcn.id===d.vcn.id,rt=lookup(s.subnet,d.ip);
  if(!same&&rt&&rt.type==='local')return hop(c,s.id,false,'Overlapping VCN CIDRs',d.ip+' is also inside '+s.vcn.name+' ('+s.vcn.cidr+'), so the packet never leaves the VCN.','VCNs you connect must not have overlapping CIDRs. Rebuild one with a different range.','vcn');
  if(!rt)return hop(c,s.id,false,'No route to '+d.ip,'Route table "'+nm(s.subnet.rt)+'" on subnet '+s.subnet.name+' has no rule matching '+d.ip+'.','Add a route rule: destination '+d.vcn.cidr+', target a DRG that both VCNs are attached to.','rt');
  hop(c,s.id,true,'Route: '+(same?'local':destName(rt.dest)+' to '+nm(rt.target)),same?d.ip+' is inside '+s.vcn.name+', so VCN local routing delivers it.':'Longest prefix match in "'+nm(s.subnet.rt)+'" is '+rt.dest+'.');
  if(!sec(c,'egress',s,{ip:d.ip,nsgs:d.nsgs,sub:d.subnet.cidr},port,d.name+' ('+d.ip+')'))return false;
  if(!same){
    if(rt.type!=='drg')return hop(c,rt.target&&byId(rt.target)?rt.target:s.id,false,'Wrong gateway for a private address','The best match for '+d.ip+' is '+rt.dest+' via '+(GWTYPE[rt.type]||rt.type)+', which cannot reach another VCN.','Add a more specific route: '+d.vcn.cidr+' to a DRG.','rt');
    if(!drgPass(c,s.vcn,rt.target,d.ip))return false}
  if(!sec(c,'ingress',d,{ip:s.ip,nsgs:s.nsgs,sub:s.subnet.cidr},port,s.name+' ('+s.ip+')'))return false;
  if(!same){
    const b=lookup(d.subnet,s.ip);
    if(!b||b.type!=='drg')return hop(c,d.id,false,'No return route','The request arrived, but route table "'+nm(d.subnet.rt)+'" on '+d.subnet.name+' cannot send the reply to '+s.ip+(b?' (it matches '+destName(b.dest)+' via '+(GWTYPE[b.type]||b.type)+')':'')+'. The client sees a timeout.','Add a route rule to "'+nm(d.subnet.rt)+'": '+s.vcn.cidr+' to the DRG.','rt');
    if(!drgPass(c,d.vcn,b.target,s.ip,true))return false}
  return true}
/* outbound to a public address; returns the source address seen by the far side */
function toPublic(c,s,ip,port,svc){
  const label=svc?'Object Storage':'the internet',rt=lookup(s.subnet,ip);
  if(!rt){hop(c,s.id,false,'No route to '+label,'Route table "'+nm(s.subnet.rt)+'" has no rule matching '+ip+'.',svc?'Create a Service Gateway, then add a route: All IAD Services to the Service Gateway.':'Add 0.0.0.0/0 to a NAT Gateway (private subnet) or Internet Gateway (public subnet).','rt');return null}
  hop(c,s.id,true,'Route: '+destName(rt.dest)+' to '+nm(rt.target),'Longest prefix match for '+ip+' in "'+nm(s.subnet.rt)+'".');
  if(!sec(c,'egress',s,{ip,nsgs:[],sub:svc?'All IAD Services':'0.0.0.0/0'},port,label+' ('+ip+')'))return null;
  const g=byId(rt.target);
  if(!g){hop(c,s.id,false,'Route target is gone','The route points at a gateway that was deleted (a blackhole route).','Edit the route rule and choose a live gateway.','rt');return null}
  if(rt.type==='sgw'){if(!svc){hop(c,g.id,false,'Service Gateway only reaches Oracle services','A Service Gateway cannot reach the public internet.','Route 0.0.0.0/0 to a NAT Gateway.','rt');return null}hop(c,g.id,true,g.name+' (Service Gateway)','Traffic to Object Storage stays on the Oracle network and never touches the internet.');return s.ip}
  if(rt.type==='nat'){if(g.blocked){hop(c,g.id,false,'NAT Gateway is blocking traffic',g.name+' has Block Traffic turned on.','Turn Block Traffic off.','gw');return null}hop(c,g.id,true,g.name+' (NAT Gateway)','Source address rewritten from '+s.ip+' to '+g.publicIp+'. Replies can return, but nothing outside can start a connection.');return g.publicIp}
  if(rt.type==='igw'){if(!g.enabled){hop(c,g.id,false,'Internet Gateway is disabled',g.name+' is turned off.','Enable the gateway.','gw');return null}
    if(!s.pub){hop(c,g.id,false,'No public IP',s.name+' has only a private IP. An Internet Gateway does not translate private addresses.','Give it a public IP in a public subnet, or route through a NAT Gateway.','rt');return null}
    hop(c,g.id,true,g.name+' (Internet Gateway)','Leaves with public IP '+s.pub+'.');return s.pub}
  hop(c,g.id,false,'DRG does not lead to '+label,'The route sends public traffic to a DRG.','Route it to a NAT, Service or Internet Gateway.','rt');return null}
function fromInternet(c,ip,d,port){
  if(!d.pub)return hop(c,d.id,false,d.name+' has no public IP','Only a private address ('+d.ip+') exists, and private addresses are not routable on the internet.',d.subnet&&!d.subnet.public?'This is a private subnet by design. Put a public Load Balancer in front of it.':'Assign a public IP.',d.col==='lbs'?'lb':d.col==='insts'?'compute':'');
  const g=S.igws.find(x=>x.vcn===d.vcn.id);
  if(!g)return hop(c,d.id,false,'VCN has no Internet Gateway',d.vcn.name+' has no door to the internet.','Create an Internet Gateway in '+d.vcn.name+'.','gw');
  if(!g.enabled)return hop(c,g.id,false,'Internet Gateway is disabled',g.name+' is turned off.','Enable the gateway.','gw');
  hop(c,g.id,true,g.name+' (Internet Gateway)','Accepts traffic for public IP '+d.pub+'.');
  if(!sec(c,'ingress',d,{ip,nsgs:[],sub:'0.0.0.0/0'},port,'the internet ('+ip+')'))return false;
  const b=lookup(d.subnet,ip);
  if(!b||b.type!=='igw'||b.target!==g.id)return hop(c,d.id,false,'No return route to the internet','Route table "'+nm(d.subnet.rt)+'" on '+d.subnet.name+(b?' sends replies to '+nm(b.target)+' instead of the Internet Gateway.':' has no rule for internet addresses.')+' The client sees a timeout.','Add a route rule to "'+nm(d.subnet.rt)+'": 0.0.0.0/0 to '+g.name+'.','rt');
  return true}
function reach(c,s,d,port){
  if(s==='internet')return fromInternet(c,c.ip||CLIENT_IP,d,port);
  const same=s.vcn&&d.vcn&&s.vcn.id===d.vcn.id,rt=s.subnet&&lookup(s.subnet,d.ip);
  if(!same&&d.pub&&(!rt||(rt.type!=='drg'&&rt.type!=='local'))){const src=toPublic(c,s,d.pub,port);return src?(hop(c,'internet',true,'Across the internet','No private route exists, so traffic goes to public IP '+d.pub+'.'),fromInternet(c,src,d,port)):false}
  return connect(c,s,d,port)}
const srcIp=s=>s==='internet'?CLIENT_IP:s.ip;
function appReply(c,i,port,path){
  if(i.state!=='RUNNING'){hop(c,i.id,false,i.name+' is '+i.state.toLowerCase(),'Nothing is listening because the instance is not running.','Start the instance.','compute');return'TIMEOUT'}
  if(port!==i.port){hop(c,i.id,false,'Connection refused','The app on '+i.name+' listens on port '+i.port+', not '+port+'.','Use port '+i.port+'.','compute');return'REFUSED'}
  if(i.app==='timeout'){hop(c,i.id,false,'App did not respond','The port is open but the app hangs, so the request times out.','Restore the app on '+i.name+'.','compute');return'TIMEOUT'}
  if(i.app==='error-500'){hop(c,i.id,false,'HTTP 500 from '+i.name,'The network path is fine. The application itself is failing.','Restore the app on '+i.name+'.','compute');return 500}
  hop(c,i.id,true,'HTTP 200 from '+i.name,'GET '+path+' answered by '+i.ip+':'+port+'.');return 200}

/* ===== Load Balancer health ===== */
function health(lb,bs,b){
  if(b.kind==='fn'){const f=byId(b.id);return f?{status:'OK',code:200,reason:'Function backend is active.'}:{status:'CRITICAL',code:0,reason:'Function no longer exists.'}}
  const i=byId(b.id),l=ep(lb.id);if(!i)return{status:'CRITICAL',code:0,reason:'Instance was terminated.'};
  if(!l.subnet)return{status:'CRITICAL',code:0,reason:'Load Balancer has no valid subnet.'};
  if(i.state!=='RUNNING')return{status:'CRITICAL',code:0,reason:'Instance is '+i.state+'. Connection timed out.'};
  const port=bs.hc.port||b.port,c={hops:[],ok:true,dry:true,eph:50000};
  if(!connect(c,l,ep(i.id),port)){const h=c.hops.at(-1);return{status:'CRITICAL',code:0,reason:'Connection timed out on port '+port+'. '+h.title+'. '+h.hint,view:h.view}}
  if(port!==i.port)return{status:'CRITICAL',code:0,reason:'Connection refused. Health check uses port '+port+' but the app listens on '+i.port+'.'};
  if(b.port!==i.port)return{status:'CRITICAL',code:0,reason:'Backend port is '+b.port+' but the app listens on '+i.port+'.'};
  if(i.app==='timeout')return{status:'CRITICAL',code:0,reason:'No response from '+bs.hc.path+' within 3000 ms.'};
  const code=i.app==='error-500'?500:(bs.hc.path===i.healthPath||bs.hc.path==='/'?200:404);
  if(code!==bs.hc.code)return{status:'CRITICAL',code,reason:'GET '+bs.hc.path+' returned '+code+', expected '+bs.hc.code+'.'+(code===404?' The app serves its health page at '+i.healthPath+'.':'')};
  return{status:'OK',code,reason:'GET '+bs.hc.path+' returned '+code+'.'}}
const eachBackend=function*(){for(const lb of S.lbs)for(const bs of lb.backendSets)for(const b of bs.backends)yield{lb,bs,b,h:health(lb,bs,b),key:lb.id+'|'+bs.id+'|'+b.id}};
function healthLog(x,change){log('oci_lb_health',x.h.status==='OK'?'INFO':'ERROR',(change?'Status changed: ':'Health check: ')+x.b.id+' is '+x.h.status+'. '+x.h.reason,{loadBalancer:x.lb.name,backendSet:x.bs.name,backend:x.b.id,backendName:nm(x.b.id),port:x.b.port,status:x.h.status,returnCode:x.h.code,healthCheckPath:x.bs.hc.path,reason:x.h.reason})}
function syncHealth(){const cur={};for(const x of eachBackend()){cur[x.key]=x.h.status;if(S.hstat[x.key]&&S.hstat[x.key]!==x.h.status)healthLog(x,true)}S.hstat=cur}
function runHealth(lbId){let n=0,bad=0;for(const x of eachBackend())if(!lbId||x.lb.id===lbId){healthLog(x);n++;if(x.h.status!=='OK'){bad++;const i=byId(x.b.id);if(x.b.kind==='inst'&&i&&ep(x.lb.id).subnet)connect({hops:[],ok:true,eph:50000+n},ep(x.lb.id),ep(i.id),x.bs.hc.port||x.b.port)}}ev('health',{lb:lbId,n,bad});return{n,bad}}

/* ===== Functions ===== */
function osPath(c,s){return toPublic(c,s,OS_IP,443,true)}
const viaName=c=>{const g=c.hops.map(h=>h.node).find(n=>n&&['sgws','nats','igws'].includes(colOf(n)));return g?({sgws:'service gateway',nats:'NAT gateway',igws:'internet gateway'})[colOf(g)]:'public endpoint'};
function invokeFn(f,payload,o={}){
  const rid=Math.random().toString(16).slice(2,10),dg=dgsFor(f).map(d=>d.name),c=o.ctx||{hops:[],ok:true,eph:50000+Math.floor(Math.random()*9999)};
  const base={function:f.id,functionName:f.name,application:f.app,requestId:rid,source:o.source||'Manual',dynamicGroups:dg.join(', ')||'none'};
  log('oci_functions','INFO','START '+f.name+' request '+rid,Object.assign({phase:'start',payload:JSON.stringify(payload).slice(0,300)},base));
  let status=200,body,dur=20+Math.floor(Math.random()*90),err='',events=[];
  if(f.behavior==='hello'){body={message:'Hello '+((payload&&payload.name)||'OCI')+' from '+f.name,runtime:f.runtime};hop(c,f.id,true,f.name+' ran','Hello API returned 200.')}
  else if(f.behavior==='slow'){
    if(payload&&payload.mode==='ok'){body={ok:true};hop(c,f.id,true,f.name+' ran','Returned 200 because the payload set mode to ok.')}
    else if(payload&&payload.mode==='slow'){status=504;dur=f.timeout*1000;err='FunctionInvokeExecutionTimeout: exceeded '+f.timeout+' s';hop(c,f.id,false,f.name+' timed out',err,'Raise the timeout or make the code faster.','fn')}
    else{status=502;err='FunctionInvokeExecutionFailed: unhandled exception in handler';hop(c,f.id,false,f.name+' crashed',err,'Send {"mode":"ok"} in the payload, or change the behavior template.','fn')}}
  else{const b=byId(f.bucket),op=f.behavior==='write'?'OBJECT_CREATE':'OBJECT_READ';
    if(!b){status=502;err='Bucket not configured or deleted';hop(c,f.id,false,'No bucket configured',err,'Edit the function and pick a bucket.','fn')}
    else{const s=ep(f.id);
      if(!s.subnet){status=502;err='Function application has no subnet';hop(c,f.id,false,err,'','Edit the function and choose a subnet.','fn')}
      else if(!osPath(c,s)){status=504;dur=f.timeout*1000;err='Timed out connecting to Object Storage: '+c.hops.at(-1).title}
      else{const name=op==='OBJECT_CREATE'?((payload&&payload.object)||'fn-output-'+rid+'.json'):((payload&&payload.object)||(b.objects[0]||{name:'missing.txt'}).name);
        const r=objOp(f.id,op,b,String(name),JSON.stringify(payload,null,2),{ip:f.ip,net:viaName(c),depth:o.depth||0});events=r.events;
        if(r.ok){body=op==='OBJECT_CREATE'?{written:b.name+'/'+name}:{read:name,bytes:(r.body||'').length};hop(c,b.id,true,(op==='OBJECT_CREATE'?'Wrote ':'Read ')+name,r.auth.stmt||r.auth.why)}
        else{status=502;err=(r.auth.allow?'ObjectNotFound ('+name+')':'NotAuthorizedOrNotFound: '+r.auth.why);hop(c,b.id,false,r.auth.allow?'Object not found':'IAM denied '+OPS[op].api,r.auth.allow?name+' is not in '+b.name+'.':r.auth.why,r.auth.allow?'Upload the object first.':r.auth.fix,r.auth.allow?'os':'iam')}}}}
  if(err)body={code:status===504?'FunctionInvokeExecutionTimeout':'FunctionInvokeExecutionFailed',message:err};
  log('oci_functions',err?'ERROR':'INFO',err?'ERROR '+f.name+': '+err:'END '+f.name+' status 200 in '+dur+' ms',Object.assign({phase:'end',status,durationMs:dur,response:JSON.stringify(body)},base));
  ev('invoke',{fn:f.id,status,behavior:f.behavior});
  return{status,body,err,dur,rid,dgs:dg,hops:c.hops,ctx:c,events}}

/* ===== Traffic simulator ===== */
function pick(lb,bs,ip){const ok=bs.backends.filter(b=>!b.drain&&health(lb,bs,b).status==='OK');if(!ok.length)return null;
  if(bs.policy==='IP_HASH')return ok[num(ip)%ok.length];const n=S.rr[bs.id]=((S.rr[bs.id]??-1)+1);return ok[n%ok.length]}
function runTraffic(o){
  const c={hops:[],ok:true,eph:49152+Math.floor(Math.random()*16000),ip:num(o.srcIp)===null?CLIENT_IP:o.srcIp},srcOf=s=>s==='internet'?c.ip:s.ip;
  const s=o.src==='internet'?'internet':ep(o.src),dcol=o.dst==='internet'?'internet':colOf(o.dst),path='/'+String(o.path||'/').replace(/^\/+/,'');
  const res={src:o.src,dst:o.dst,t:now(),status:'TIMEOUT',backend:null};
  const done=()=>{res.ok=c.ok;res.hops=c.hops;const last=c.hops.at(-1);res.summary=c.ok?'Request succeeded with '+res.status:last.title;
    ev('trace',{src:o.src,dst:o.dst,ok:c.ok,status:res.status,backend:res.backend,op:o.op||null,via:c.hops.map(h=>h.node).filter(Boolean),burst:!!o.burst});return res};
  if(!s||!dcol){hop(c,null,false,'Source or destination no longer exists','','Pick another endpoint.');return done()}
  if(o.src===o.dst){hop(c,o.src==='internet'?'internet':o.src,false,'Source and destination are the same','','Pick a different destination.');return done()}
  hop(c,o.src,true,'Request leaves '+(s==='internet'?'an internet client':s.name),'Source address '+srcOf(s)+'.');
  if(s!=='internet'&&s.col==='insts'&&s.r.state!=='RUNNING'){hop(c,s.id,false,s.name+' is '+s.r.state.toLowerCase(),'A stopped instance cannot send traffic.','Start the instance.','compute');return done()}
  if(dcol==='internet'){const ip=toPublic(c,s,WEB_IP,443);if(ip){hop(c,'internet',true,'Reached example.com','The site sees source address '+ip+'.');res.status=200}return done()}
  if(dcol==='buckets'){
    const b=byId(o.dst),op=o.op||'OBJECT_READ',name=o.object||(b.objects[0]||{name:'missing.txt'}).name;let net='public endpoint',ip=c.ip;
    if(s!=='internet'){ip=osPath(c,s);if(!ip){log('oci_object_storage','ERROR','Client '+s.name+' could not reach Object Storage',{bucket:b.name,object:name,principal:who(o.src).label,decision:'NONE',status:0,reason:c.hops.at(-1).title,sourceIp:s.ip,network:'unreachable'});return done()}net=viaName(c)}
    const pr=s==='internet'?(o.principal||'anon'):o.src;
    const r=objOp(pr,op,b,name,'Written by the traffic simulator',{ip,net,par:s==='internet'&&o.par});res.status=r.status;
    if(r.ok)hop(c,b.id,true,OPS[op].api+' allowed on '+b.name,(r.auth.stmt?r.auth.stmt+'. ':'')+r.auth.why);
    else hop(c,b.id,false,r.auth.allow?'Object not found':'IAM denied '+OPS[op].api,(r.auth.allow?name+' is not in '+b.name+'.':who(o.par&&s==='internet'?'anon':pr).label+': '+r.auth.why+' OCI returns 404 instead of 403 so outsiders cannot tell whether the bucket exists.'),r.auth.allow?'Upload it or change the object name.':r.auth.fix,r.auth.allow?'os':'iam');
    return done()}
  const d=ep(o.dst);
  if(dcol==='insts'){const port=+o.port||d.r.port;if(reach(c,s,d,port))res.status=appReply(c,d.r,port,path);return done()}
  if(dcol==='adbs'){if(s==='internet'){hop(c,d.id,false,'Private endpoint','This database has only a private endpoint, so the internet cannot reach it.','Connect from inside the VCN.','data');return done()}
    if(reach(c,s,d,1522)){if(d.r.state!=='AVAILABLE')hop(c,d.id,false,d.name+' is '+d.r.state,'The network path works but the database is not running.','Start the database.','data');else{hop(c,d.id,true,'Connected to '+d.name,'TLS session opened on port 1522.');res.status='CONNECTED'}}return done()}
  if(dcol==='lbs'){
    const lb=d.r,port=+o.port||(lb.listeners[0]||{port:80}).port;
    if(!reach(c,s,d,port))return done();
    const t0=5+Math.floor(Math.random()*40);
    const acc=(status,b,bs,lat,why)=>{res.status=status;log('oci_lb_access',status>=500?'ERROR':status>=400?'WARN':'INFO','GET '+path+' '+status+' '+(b?b.id:'-')+' '+lat+'ms',{loadBalancer:lb.name,listener:(l||{name:'-'}).name,clientAddr:srcOf(s),method:'GET',path,status,backend:b?b.id:'-',backendSet:bs?bs.name:'-',latencyMs:lat,reason:why||'OK'})};
    const l=lb.listeners.find(x=>x.port===port);
    if(!l){hop(c,d.id,false,'No listener on port '+port,lb.name+' listens on '+(lb.listeners.map(x=>x.port).join(', ')||'nothing')+'.','Add a listener for port '+port+'.','lb');res.status='REFUSED';return done()}
    if(o.scheme&&(l.proto==='HTTPS')!==(o.scheme==='https')){hop(c,d.id,false,'Protocol mismatch on port '+port,'The browser spoke '+o.scheme.toUpperCase()+', but listener "'+l.name+'" expects '+l.proto+'.',l.proto==='HTTPS'?'Use https:// on port '+port+'.':'Use http://, or add an HTTPS listener with a certificate.','lb');res.err=l.proto==='HTTPS'?'ERR_EMPTY_RESPONSE':'ERR_SSL_PROTOCOL_ERROR';res.status='REFUSED';return done()}
    if(o.scheme==='https'){const h=dnsNorm(o.host),t=tlsCheck(l.cert,h,lb.name,port);if(t){hop(c,d.id,false,t.title,t.detail,t.fix,'certs');res.err=t.code;res.tls=t.tls||null;res.status='REFUSED';return done()}res.tls=certInfo(certOf(l.cert),h);hop(c,d.id,true,'TLS handshake completed','Certificate '+res.tls.name+' is ACTIVE and '+res.tls.hit+' matches '+h+'. Valid until '+certDate(res.tls.to)+'.')}
    const rule=l.rules.filter(r=>path.startsWith(r.path)).sort((a,b)=>b.path.length-a.path.length)[0];
    const bs=lb.backendSets.find(x=>x.id===(rule?rule.bs:l.bs));
    if(!bs){hop(c,d.id,false,'Listener has no backend set','Listener "'+l.name+'" does not point at an existing backend set.','Edit the listener.','lb');acc(503,null,null,t0,'No backend set');return done()}
    hop(c,d.id,true,'Listener '+l.name+' on '+l.proto+' '+port,(rule?'Path rule '+rule.path+' selects ':'Default backend set: ')+bs.name+'.');
    const pol=wafFor(lb.id);if(pol){const w=wafCheck(pol,srcOf(s),path,false);c.stage='waf';
      log('oci_waf',w.allow?'INFO':'WARN',(w.allow?'ALLOW ':'BLOCK ')+'GET '+path+' from '+srcOf(s)+' by '+w.label,{policy:pol.name,loadBalancer:lb.name,clientAddr:srcOf(s),path,action:w.allow?'ALLOW':'RETURN_HTTP_RESPONSE',status:w.allow?'-':w.code,rule:w.rule?w.rule.name:'default action'});
      if(!w.allow){hop(c,d.id,false,'Blocked by OCI WAF','Policy '+pol.name+', '+w.label+', denied '+srcOf(s)+' with '+w.code+'.',w.code===429?'Wait until the time window passes, or raise the limit in '+pol.name+'.':w.rule?'If this visitor should get through, edit that rule in '+pol.name+' or put an allow rule above it.':'Add an allow rule, or change the default action of '+pol.name+'.','waf');acc(w.code,null,null,t0,'Blocked by WAF policy '+pol.name);return done()}
      hop(c,d.id,true,'OCI WAF allowed the request','Policy '+pol.name+' matched '+w.label+'.')}
    c.stage='be';
    if(!bs.backends.some(b=>!b.drain)){hop(c,d.id,false,'503: no backends available',bs.name+' has no active backends.','Add a backend to the set.','lb');acc(503,null,bs,t0,'No active backends in set');return done()}
    const b=pick(lb,bs,srcOf(s));
    if(!b){const h0=bs.backends.map(x=>health(lb,bs,x));hop(c,d.id,false,'502: every backend is CRITICAL',bs.backends.map((x,i)=>nm(x.id)+': '+h0[i].reason).join(' '),'Fix the health check reason shown above, then rerun.','lb');acc(502,null,bs,t0,'All backends CRITICAL');return done()}
    res.backend=b.id;
    hop(c,d.id,true,bs.policy.replace('_',' ').toLowerCase()+' picks '+nm(b.id),bs.backends.filter(x=>health(lb,bs,x).status==='OK').length+' of '+bs.backends.length+' backends are OK.');
    if(b.kind==='fn'){const r=invokeFn(byId(b.id),{path,method:'GET'},{source:'Load Balancer',ctx:c});acc(r.status,b,bs,t0+r.dur,r.err);return done()}
    if(!connect(c,d,ep(b.id),b.port)){acc(504,b,bs,3000,'Backend unreachable');return done()}
    let st=appReply(c,byId(b.id),b.port,path);if(st==='TIMEOUT')st=504;if(st==='REFUSED')st=502;acc(st,b,bs,t0+10,st===200?'':'Backend error');return done()}
  if(dcol==='fns'){hop(c,o.dst,false,'Functions are invoked, not connected to','Use the Functions page or a trigger.','Invoke it from OCI Functions.','fn');return done()}
  return done()}


