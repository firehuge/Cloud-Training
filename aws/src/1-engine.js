
"use strict";
/* ============ 1. ENGINE: state, IPv4 maths, packet path, IAM, Lambda, S3 ============ */
const ACCT='123456789012', REGION='us-east-1', NET_IP='203.0.113.50', WEB_IP='198.51.100.10', S3_IP='52.216.10.20', SVC_IP='54.239.28.85';
const COLLS=['vpcs','subnets','igws','nats','rts','sgs','nacls','tgws','ec2','albs','tgs','buckets','lambdas','users','roles','policies','zones','wafs','certs'];
let S=null, OFF=0, HEALTH={};
const now=()=>Date.now()+OFF;
const vals=o=>Object.values(o||{});
const hex=n=>{let s='';while(s.length<n)s+=Math.floor(Math.random()*16).toString(16);return s};
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const uuid=()=>[8,4,4,4,12].map(hex).join('-');
const pubIp=()=>'3.'+rnd(80,239)+'.'+rnd(1,250)+'.'+rnd(2,250);
const own=(o,k)=>k!=null&&Object.prototype.hasOwnProperty.call(o||{},k)?o[k]:undefined;
const bad=m=>{throw new Error(m)};
function blank(){const s={v:1,preset:'empty',lab:null,labDone:{},logs:[],seq:0,sims:[],tests:[],webs:[],lastQ:null,flags:{}};COLLS.forEach(c=>s[c]={});return s}

/* ---- IPv4 / CIDR ---- */
function ip2n(ip){const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(ip).trim());if(!m)return null;let n=0;for(let i=1;i<5;i++){if(+m[i]>255)return null;n=n*256+ +m[i]}return n}
const n2ip=n=>[24,16,8,0].map(b=>Math.floor(n/2**b)%256).join('.');
function cidr(c){const m=/^([\d.]+)\/(\d{1,2})$/.exec(String(c).trim());if(!m)return null;const b=ip2n(m[1]),p=+m[2];if(b===null||p>32)return null;const size=2**(32-p),base=Math.floor(b/size)*size;return{base,p,size,end:base+size-1,exact:b===base,text:n2ip(base)+'/'+p}}
function needCidr(c,what){const r=cidr(c);if(!r)bad((what||'CIDR')+' "'+c+'" is not valid IPv4 CIDR notation. Example: 10.0.0.0/16');if(!r.exact)bad('"'+c+'" has host bits set. Did you mean '+r.text+'?');return r}
const inCidr=(ip,c)=>{const n=ip2n(ip),r=cidr(c);return n!==null&&!!r&&n>=r.base&&n<=r.end};
const overlap=(a,b)=>{a=cidr(a);b=cidr(b);return a.base<=b.end&&b.base<=a.end};
const within=(inner,outer)=>{inner=cidr(inner);outer=cidr(outer);return inner.base>=outer.base&&inner.end<=outer.end};
/* longest-prefix match: the most specific route that contains the IP wins */
function lpm(routes,ip){let best=null;for(const r of routes)if(inCidr(ip,r.cidr)&&(!best||cidr(r.cidr).p>cidr(best.cidr).p))best=r;return best}

/* ---- ports ---- */
function portOk(p){p=String(p).trim().toUpperCase();if(p==='ALL')return'ALL';const m=/^(\d{1,5})(?:\s*-\s*(\d{1,5}))?$/.exec(p);if(!m)bad('Port must be a number, a range such as 1024-65535, or ALL.');const a=+m[1],b=m[2]?+m[2]:a;if(a>65535||b>65535||a>b)bad('Port range must be between 0 and 65535, low to high.');return a===b?String(a):a+'-'+b}
function portHit(spec,port){if(spec==='ALL')return true;const[a,b]=String(spec).split('-').map(Number);return port>=a&&port<=(b===undefined?a:b)}
const ruleHit=(r,proto,port)=>r.proto==='ALL'||(r.proto===proto&&(proto==='ICMP'||portHit(r.port,port)));

/* ---- lookups ---- */
const nm=o=>o?(o.name&&o.name!==o.id?o.name:o.id):'(deleted)';
const vpcIgw=v=>vals(S.igws).find(g=>g.vpc===v);
const subRt=s=>own(S.rts,(own(S.subnets,s)||{}).rt);
const subNacl=s=>own(S.nacls,(own(S.subnets,s)||{}).nacl);
function routeState(rt,r){const t=r.target;if(t==='local')return'active';if(t.startsWith('igw-')){const g=own(S.igws,t);return g&&g.vpc===rt.vpc?'active':'blackhole'}if(t.startsWith('nat-'))return own(S.nats,t)?'active':'blackhole';if(t.startsWith('tgw-')){const g=own(S.tgws,t);return g&&g.atts.some(a=>a.vpc===rt.vpc)?'active':'blackhole'}return'blackhole'}
const isPublicSubnet=id=>{const rt=subRt(id);if(!rt)return false;const r=lpm(rt.routes,WEB_IP);return!!r&&r.target.startsWith('igw-')&&routeState(rt,r)==='active'};
const tgAlbs=t=>vals(S.albs).filter(a=>a.listeners.some(l=>l.tg===t||l.rules.some(r=>r.tg===t)));
const lamPos=n=>'lambda:'+n;
const eni=id=>'eni-'+[...String(id)].reduce((h,c)=>Math.imul(h^c.charCodeAt(0),16777619)>>>0,2166136261).toString(16).padStart(8,'0');
function usedIps(sub){const u=new Set();vals(S.ec2).forEach(e=>e.subnet===sub&&u.add(e.ip));vals(S.nats).forEach(n=>n.subnet===sub&&u.add(n.ip));vals(S.lambdas).forEach(l=>l.subnet===sub&&u.add(l.ip));vals(S.albs).forEach(a=>a.nodes[sub]&&u.add(a.nodes[sub]));return u}
function nextIp(sub){const c=cidr(S.subnets[sub].cidr),u=usedIps(sub);for(let n=c.base+(c.size>=32?10:4);n<c.end;n++)if(!u.has(n2ip(n)))return n2ip(n);bad('Subnet '+nm(S.subnets[sub])+' has no free IP addresses.')}

/* ---- create helpers (shared by UI, presets and labs) ---- */
function needName(n){n=String(n||'').trim();if(!n)bad('Enter a name.');if(n.length>63)bad('Name must be 63 characters or fewer.');return n}
function uniq(coll,n,label){needName(n);if(!/^[\w+=,.@-]+$/.test(n.trim()))bad(label+' names can use letters, numbers and + = , . @ _ - only.');if(own(S[coll],n.trim())||n.trim()==='__proto__')bad(label+' "'+n.trim()+'" already exists.');return n.trim()}
const put=(c,p,o)=>{const id=p+hex(8);S[c][id]={id,...o};return id};
const MK={
 vpc({name,cidr:c,dns=true,flow=true}){const r=needCidr(c);if(r.p<16||r.p>28)bad('A VPC CIDR must be between /16 and /28.');name=needName(name);
  const id=put('vpcs','vpc-',{name,cidr:r.text,dns,flow});
  put('rts','rtb-',{name:name+'-main-rt',vpc:id,main:true,routes:[{cidr:r.text,target:'local'}]});
  put('nacls','acl-',{name:name+'-default-nacl',vpc:id,main:true,in:[{num:100,proto:'ALL',port:'ALL',cidr:'0.0.0.0/0',action:'ALLOW'}],out:[{num:100,proto:'ALL',port:'ALL',cidr:'0.0.0.0/0',action:'ALLOW'}]});
  const sg=put('sgs','sg-',{name:name+'-default-sg',desc:'Default security group: allows traffic only between its own members',vpc:id,main:true,in:[],out:[{proto:'ALL',port:'ALL',peer:'0.0.0.0/0',desc:'All outbound'}]});
  S.sgs[sg].in.push({proto:'ALL',port:'ALL',peer:sg,desc:'Members of this SG'});return id},
 subnet({name,vpc,cidr:c,az,pub=false,rt,nacl}){const v=own(S.vpcs,vpc)||bad('Choose a VPC.');const r=needCidr(c);name=needName(name);if(r.p<16||r.p>28)bad('A subnet CIDR must be between /16 and /28.');
  if(!within(c,v.cidr))bad(r.text+' is not inside the VPC CIDR '+v.cidr+'.');const o=vals(S.subnets).find(s=>s.vpc===vpc&&overlap(s.cidr,c));if(o)bad(r.text+' overlaps subnet '+o.name+' ('+o.cidr+').');
  return put('subnets','subnet-',{name,vpc,cidr:r.text,az:az||'us-east-1a',pub,rt:rt||vals(S.rts).find(x=>x.vpc===vpc&&x.main).id,nacl:nacl||vals(S.nacls).find(x=>x.vpc===vpc&&x.main).id})},
 igw({name,vpc}){name=needName(name);if(vpc&&vpcIgw(vpc))bad('That VPC already has an internet gateway. A VPC can have only one.');return put('igws','igw-',{name,vpc:vpc||null})},
 nat({name,subnet}){name=needName(name);if(!own(S.subnets,subnet))bad('Choose a subnet.');return put('nats','nat-',{name,subnet,vpc:S.subnets[subnet].vpc,ip:nextIp(subnet),eip:pubIp()})},
 rt({name,vpc}){name=needName(name);const v=own(S.vpcs,vpc)||bad('Choose a VPC.');return put('rts','rtb-',{name,vpc,main:false,routes:[{cidr:v.cidr,target:'local'}]})},
 route(rtId,c,target){const rt=S.rts[rtId],r=needCidr(c,'Destination');if(!target)bad('Choose a target. Create an IGW, NAT gateway or TGW attachment first.');if(within(r.text,S.vpcs[rt.vpc].cidr))bad(r.text+' is inside the VPC CIDR, which the built-in local route already handles.');if(rt.routes.some(x=>x.cidr===r.text))bad('This table already has a route for '+r.text+'. Remove it first.');rt.routes.push({cidr:r.text,target})},
 sg({name,vpc,desc,rules=[],out}){name=needName(name);if(!own(S.vpcs,vpc))bad('Choose a VPC.');if(vals(S.sgs).some(g=>g.vpc===vpc&&g.name===name))bad('A security group named "'+name+'" already exists in this VPC.');return put('sgs','sg-',{name,vpc,desc:desc||'',main:false,in:rules,out:out||[{proto:'ALL',port:'ALL',peer:'0.0.0.0/0',desc:'All outbound'}]})},
 sgRule(id,dir,{proto,port,peer,desc}){const g=S.sgs[id];peer=String(peer||'').trim();if(peer.startsWith('sg-')){if(!own(S.sgs,peer))bad('Security group '+peer+' does not exist.')}else peer=needCidr(peer,'Source / destination').text;const r={proto,port:proto==='ALL'||proto==='ICMP'?'ALL':portOk(port),peer,desc:desc||''};if(g[dir].some(x=>x.proto===r.proto&&x.port===r.port&&x.peer===r.peer))bad('That rule already exists.');g[dir].push(r)},
 nacl({name,vpc}){name=needName(name);if(!own(S.vpcs,vpc))bad('Choose a VPC.');return put('nacls','acl-',{name,vpc,main:false,in:[],out:[]})},
 naclRule(id,dir,{num,proto,port,cidr:c,action}){const a=S.nacls[id];num=Number(num);if(!Number.isInteger(num)||num<1||num>32766)bad('Rule number must be a whole number from 1 to 32766.');if(a[dir].some(r=>r.num===num))bad('Rule '+num+' already exists in this direction.');a[dir].push({num,proto,port:proto==='ALL'||proto==='ICMP'?'ALL':portOk(port),cidr:needCidr(c).text,action});a[dir].sort((x,y)=>x.num-y.num)},
 tgw({name}){return put('tgws','tgw-',{name:needName(name),asn:64512,atts:[],routes:[]})},
 att(t,vpc,prop){const g=S.tgws[t];if(!own(S.vpcs,vpc))bad('Choose a VPC.');if(g.atts.some(a=>a.vpc===vpc))bad('That VPC is already attached.');const cl=vpcClash(vpc,g.atts.map(a=>a.vpc));if(cl)bad(clashText(vpc,cl));const id='tgw-attach-'+hex(8);g.atts.push({id,vpc});if(prop&&!g.routes.some(r=>r.cidr===S.vpcs[vpc].cidr))g.routes.push({cidr:S.vpcs[vpc].cidr,att:id});return id},
 tgwRoute(t,c,att){const g=S.tgws[t],r=needCidr(c);if(!g.atts.some(a=>a.id===att))bad('Attach a VPC first, then choose its attachment.');if(g.routes.some(x=>x.cidr===r.text))bad('A route for '+r.text+' already exists.');g.routes.push({cidr:r.text,att})},
 ec2(o){const name=needName(o.name),s=own(S.subnets,o.subnet)||bad('Choose a subnet.');const sgs=(o.sgs||[]).filter(g=>own(S.sgs,g));if(!sgs.length)bad('Choose at least one security group.');const port=Number(o.port||80);if(!Number.isInteger(port)||port<1||port>65535)bad('App port must be from 1 to 65535.');
  return put('ec2','i-',{name,vpc:s.vpc,subnet:o.subnet,type:o.type||'t3.micro',ip:nextIp(o.subnet),wantPub:!!o.pub,pub:o.pub?pubIp():null,sgs,role:o.role||'',port,hc:path1(o.hc||'/health'),app:o.app||'ok',state:'running'})},
 tg({name,type='instance',port=80,path='/health',vpc,targets=[]}){name=needName(name);if(vals(S.tgs).some(t=>t.name===name))bad('Target group "'+name+'" already exists.');port=Number(port);if(type==='instance'){if(!own(S.vpcs,vpc))bad('Choose a VPC.');if(!Number.isInteger(port)||port<1||port>65535)bad('Port must be from 1 to 65535.')}if(type==='lambda'&&targets.length>1)bad('A Lambda target group holds exactly one function.');return put('tgs','tg-',{name,type,proto:'HTTP',port,path:path1(path),vpc:type==='lambda'?null:vpc,targets:[...targets],rr:0})},
 alb({name,scheme,vpc,subnets,sgs,port,proto,tg,cert}){name=needName(name);if(vals(S.albs).some(a=>a.name===name))bad('Load balancer "'+name+'" already exists.');if(!own(S.vpcs,vpc))bad('Choose a VPC.');subnets=subnets||[];if(new Set(subnets.map(s=>S.subnets[s].az)).size<2||new Set(subnets.map(s=>S.subnets[s].az)).size!==subnets.length)bad('Choose one subnet in each of at least two Availability Zones. AWS requires this so the load balancer survives an AZ failure.');if(!sgs||!sgs.length)bad('Choose a security group.');if(!own(S.tgs,tg))bad('Create a target group first, then choose it here.');
  const nodes={};subnets.forEach(s=>nodes[s]=nextIp(s));const id=put('albs','alb-',{name,scheme,vpc,subnets,nodes,sgs,pub:scheme==='internet-facing'?pubIp():null,listeners:[]});S.albs[id].dns=(scheme==='internal'?'internal-':'')+name.toLowerCase()+'-'+rnd(1e8,9e8)+'.'+REGION+'.elb.amazonaws.com';MK.listener(id,{port,proto,tg,cert});return id},
 listener(id,{port,proto,tg,cert}){port=Number(port);if(!Number.isInteger(port)||port<1||port>65535)bad('Listener port must be from 1 to 65535.');if(!own(S.tgs,tg))bad('Choose a target group.');chkTgVpc(id,tg);if(S.albs[id].listeners.some(l=>l.port===port))bad('There is already a listener on port '+port+'.');if(proto==='HTTPS'&&cert&&!own(S.certs,cert))bad('That certificate no longer exists.');S.albs[id].listeners.push({port,proto,tg,rules:[],...(proto==='HTTPS'?{cert:cert||''}:{})})},
 lrule(id,port,p,tg){if(!own(S.tgs,tg))bad('Choose a target group.');chkTgVpc(id,tg);p=path1(p);const l=S.albs[id].listeners.find(x=>x.port===+port);if(l.rules.some(r=>r.path===p))bad('A rule for '+p+' already exists.');l.rules.push({path:p,tg})},
 bucket({name,bpa=true}){name=String(name||'').trim();if(!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(name))bad('Bucket names are 3 to 63 characters: lowercase letters, numbers, dots and hyphens.');if(own(S.buckets,name))bad('Bucket "'+name+'" already exists. Bucket names are globally unique.');S.buckets[name]={name,bpa,policy:null,objects:{}};return name},
 lambda(o){const name=uniq('lambdas',o.name,'Function');if(!own(S.roles,o.role))bad('Choose an execution role. Create one in IAM with the trusted service "lambda" first.');const inV=!!o.subnet;if(inV&&(!own(S.subnets,o.subnet)||!own(S.sgs,o.sg)))bad('A VPC-attached function needs a subnet and a security group.');if(inV&&!evalIam('role:'+o.role,'ec2:CreateNetworkInterface','*').allow)bad('The provided execution role does not have permissions to call CreateNetworkInterface on EC2. Attach AWSLambdaVPCAccessExecutionRole to '+o.role+' first.');
  S.lambdas[name]={name,runtime:o.runtime||'python3.12',role:o.role,vpc:inV?S.subnets[o.subnet].vpc:'',subnet:inV?o.subnet:'',sg:inV?o.sg:'',ip:inV?nextIp(o.subnet):'',trigger:o.trigger||'Manual',behavior:o.behavior||'hello',bucket:o.bucket||'',custom:o.custom||'{"statusCode":200,"body":"custom"}',mem:128,timeout:3,warm:false};return name},
 role({name,trust,policies=[]}){name=uniq('roles',name,'Role');S.roles[name]={name,trust,policies};return name},
 user({name,policies=[]}){name=uniq('users',name,'User');S.users[name]={name,policies};return name},
 policy({name,doc}){name=uniq('policies',name,'Policy');const e=policyErr(doc);if(e)bad(e);S.policies[name]={name,doc};return name}
};
const path1=p=>{p=String(p||'/').trim();return p.startsWith('/')?p:'/'+p};
function chkTgVpc(alb,tg){const t=S.tgs[tg];if(t.vpc&&t.vpc!==S.albs[alb].vpc)bad('Target group '+t.name+' is in a different VPC from the load balancer.')}

/* deregistration delay: the target finishes open requests before it leaves. AWS waits 300 s by default, the simulator 30 s */
const DRAIN_S=30;
const draining=t=>(t.drain||[]).filter(d=>d.until>Date.now()&&own(S.ec2,d.id));
function drainTarget(t,id){const e=own(S.ec2,id);if(t.type!=='instance'||!e||!tgAlbs(t.id).length||e.state!=='running')return false;t.drain=[...draining(t).filter(d=>d.id!==id),{id,until:Date.now()+DRAIN_S*1000}];(S.flags.drained=S.flags.drained||[]).push(e.name);log('/aws/ec2/health-checks','INFO',e.name+' ('+e.ip+') is draining in '+t.name+': no new requests, open connections may finish.',{target:e.name,ip:e.ip,target_group:t.name,state:'draining',reason:'Target.DeregistrationInProgress'},t.name);return true}

/* ---- logs ---- */
function log(group,level,msg,f,stream){S.logs.push({id:++S.seq,ts:now(),group,level,msg,f:f||{},stream:stream||group.split('/').pop()});if(S.logs.length>1500)S.logs.splice(0,S.logs.length-1500)}
function flow(c,E,src,dst,sp,dp,proto,action,why){if(c.quiet||!E.vpc||!S.vpcs[E.vpc].flow)return;const p={TCP:6,UDP:17,ICMP:1}[proto],pk=action==='ACCEPT'?rnd(6,24):1,by=pk*rnd(60,400),t=Math.floor(now()/1000);
 log('/aws/vpc/flow-logs',action==='REJECT'?'WARN':'INFO',['2',ACCT,eni(E.id),src,dst,sp,dp,p,pk,by,t-1,t,action,'OK'].join(' '),{action,srcaddr:src,dstaddr:dst,srcport:sp,dstport:dp,protocol:proto,packets:pk,bytes:by,interface_id:eni(E.id),resource:E.name,vpc_id:E.vpc,...(why?{reason:why}:{})},eni(E.id)+'-all')}

/* ---- packet path ---- */
function endpoint(type,id,idx=0){
 if(type==='internet')return{k:'internet',name:'Internet client',ip:NET_IP,node:'internet'};
 if(type==='ec2'){const e=own(S.ec2,id);return e&&{k:'ec2',id,name:e.name,ip:e.ip,pub:e.pub,vpc:e.vpc,subnet:e.subnet,sgs:e.sgs,node:id}}
 if(type==='alb'){const a=own(S.albs,id);if(!a)return;const s=a.subnets[idx%a.subnets.length];return{k:'alb',id,name:a.name,ip:a.nodes[s],pub:a.pub,vpc:a.vpc,subnet:s,sgs:a.sgs,node:id}}
 const l=own(S.lambdas,id);if(!l)return;return l.subnet?{k:'lambda',id,name:l.name,ip:l.ip,pub:null,vpc:l.vpc,subnet:l.subnet,sgs:[l.sg],node:lamPos(id)}:{k:'svc',id,name:l.name,ip:SVC_IP,node:lamPos(id)}}
function hop(c,ok,name,node,detail,rule,fix,go,code){c.hops.push({ok,name,node,detail,rule:rule||'',fix:ok?'':fix||'',go:ok?'':go||'',code:code||''});return ok}
const rtxt=r=>r.proto+(r.proto==='ALL'||r.proto==='ICMP'?'':' '+r.port);
function sgHop(c,E,dir,proto,port,peerIp,peerSgs,node){
 for(const id of E.sgs){const g=own(S.sgs,id);if(!g)continue;for(const r of g[dir])if(ruleHit(r,proto,port)&&(r.peer.startsWith('sg-')?(peerSgs||[]).includes(r.peer):inCidr(peerIp,r.peer)))
  return hop(c,true,'Security group '+(dir==='in'?'inbound':'outbound'),node,g.name+' on '+E.name+' allows '+proto+(proto==='ICMP'?'':' '+port)+(dir==='in'?' from ':' to ')+peerIp+'.','ALLOW '+rtxt(r)+' '+(dir==='in'?'from':'to')+' '+(r.peer.startsWith('sg-')?nm(own(S.sgs,r.peer))+' ('+r.peer+')':r.peer))}
 const names=E.sgs.map(i=>nm(own(S.sgs,i))).join(', ')||'(none)';
 return hop(c,false,'Security group '+(dir==='in'?'inbound':'outbound'),node,'No rule in '+names+' allows '+proto+(proto==='ICMP'?'':' '+port)+(dir==='in'?' from ':' to ')+peerIp+'. Security groups deny anything not explicitly allowed.','Implicit deny','Add an '+(dir==='in'?'inbound':'outbound')+' rule to '+names+': '+proto+(proto==='ICMP'?'':' '+port)+(dir==='in'?' from ':' to ')+(peerSgs&&peerSgs.length&&dir==='in'?peerSgs[0]+' ('+nm(own(S.sgs,peerSgs[0]))+')':peerIp+'/32')+'.','sgs','sg-'+dir)}
function naclEval(sub,dir,proto,port,ip){const a=subNacl(sub);for(const r of a[dir])if(ruleHit(r,proto,port)&&inCidr(ip,r.cidr))return{ok:r.action==='ALLOW',acl:a,rule:'Rule '+r.num+' '+r.action+' '+rtxt(r)+' '+r.cidr};return{ok:false,acl:a,rule:'Rule * DENY all (implicit)'}}
function naclHop(c,sub,dir,proto,port,ip,node,ret){const r=naclEval(sub,dir,proto,port,ip),d=dir==='in'?'inbound':'outbound';if(ret&&r.ok)return true;
 const what=proto+(proto==='ICMP'?'':' '+port)+(dir==='in'?' from ':' to ')+ip;
 return hop(c,r.ok,(ret?'Return traffic: network ACL ':'Network ACL ')+d,node,r.acl.name+' on '+nm(S.subnets[sub])+(r.ok?' allows ':' denies ')+what+(ret?'. NACLs are stateless, so replies to the client ephemeral port (1024-65535) need their own rule.':'.'),r.rule,'In '+r.acl.name+', add an '+d+' ALLOW rule for '+proto+' '+(ret?'1024-65535':proto==='ICMP'?'':port)+' with a lower number than the DENY that matched.','nacls','nacl')}
function rtHop(c,sub,ip,node,label){const rt=subRt(sub),r=lpm(rt.routes,ip);
 if(!r){hop(c,false,label,node,rt.name+' on '+nm(S.subnets[sub])+' has no route that covers '+ip+', so the VPC router drops the packet.','No matching route','Add a route in '+rt.name+' that covers '+ip+' (for the internet: 0.0.0.0/0 to an internet or NAT gateway; for another VPC: its CIDR to a transit gateway).','rts','route');return null}
 if(routeState(rt,r)==='blackhole'){hop(c,false,label,node,'The best route in '+rt.name+' points at '+r.target+', which is deleted, detached, or not attached to this VPC.',r.cidr+' → '+r.target+' (blackhole)','Re-attach the target, or replace this route with one to a working gateway.','rts','route');return null}
 return{rt,r}}
function connect(c,A,B,proto,port,opt={}){
 const sp=proto==='ICMP'?0:rnd(49152,65000);c.sport=sp;
 if(A.k==='internet'||A.k==='svc')return ingress(c,A.ip,B,proto,port,sp);
 if(!B.vpc||(B.k==='alb'&&B.pub)){const ip=B.vpc?B.pub:B.ip,out=egress(c,A,ip,proto,port,sp);if(!out)return false;return B.vpc?ingress(c,out,B,proto,port,sp):true}
 const same=A.subnet===B.subnet,sgA=A.vpc===B.vpc?A.sgs:[],sgB=A.vpc===B.vpc?B.sgs:[];
 const rej=(E,why)=>{flow(c,E,A.ip,B.ip,sp,port,proto,'REJECT',why);return false};
 if(!sgHop(c,A,'out',proto,port,B.ip,sgB,A.node))return rej(A,'Security group outbound');
 if(!same&&!naclHop(c,A.subnet,'out',proto,port,B.ip,A.node))return rej(A,'Network ACL outbound');
 flow(c,A,A.ip,B.ip,sp,port,proto,'ACCEPT');
 const m=rtHop(c,A.subnet,B.ip,A.node,'Source route table');if(!m)return false;
 const cite=m.r.cidr+' → '+m.r.target,t=m.r.target;
 if(t==='local'){if(A.vpc!==B.vpc)return hop(c,false,'Source route table',A.node,B.ip+' falls inside this VPC\'s own CIDR, so it never leaves the VPC. The two VPCs have overlapping address space.',cite,'Rebuild one VPC with a CIDR that does not overlap.','vpc','route')}
 else if(t.startsWith('tgw-'));else return hop(c,false,'Source route table',A.node,'The best match for '+B.ip+' is the '+(t.startsWith('nat-')?'NAT':'internet')+' gateway, but private addresses are not reachable over the internet.',cite,'Add a more specific route: '+S.vpcs[B.vpc].cidr+' → transit gateway in '+m.rt.name+'.','rts','route');
 hop(c,true,'Source route table',A.node,m.rt.name+': longest-prefix match for '+B.ip+' is '+m.r.cidr+'.',cite);
 if(t!=='local'&&!tgwHop(c,S.tgws[t],A.vpc,B.vpc,B.ip,false))return false;
 if(!same&&!naclHop(c,B.subnet,'in',proto,port,A.ip,B.node))return rej(B,'Network ACL inbound');
 if(!sgHop(c,B,'in',proto,port,A.ip,sgA,B.node))return rej(B,'Security group inbound');
 flow(c,B,A.ip,B.ip,sp,port,proto,'ACCEPT');
 const rp=proto==='ICMP'?0:sp,back=E=>{flow(c,E,B.ip,A.ip,port,sp,proto,'REJECT','Return traffic blocked by network ACL');return false};
 if(!same&&!naclHop(c,B.subnet,'out',proto,rp,A.ip,B.node,true))return back(B);
 if(A.vpc!==B.vpc){const q=rtHop(c,B.subnet,A.ip,B.node,'Return route table');if(!q)return false;
  if(!q.r.target.startsWith('tgw-'))return hop(c,false,'Return route table',B.node,'The request arrived, but the reply to '+A.ip+' would leave through '+q.r.target+' instead of the transit gateway.',q.r.cidr+' → '+q.r.target,'Add '+S.vpcs[A.vpc].cidr+' → transit gateway in '+q.rt.name+'. Routing must work in both directions.','rts','route');
  if(!tgwHop(c,S.tgws[q.r.target],B.vpc,A.vpc,A.ip,true))return false}
 if(!same&&!naclHop(c,A.subnet,'in',proto,rp,B.ip,A.node,true))return back(A);
 return hop(c,true,'Return path',B.node,'Replies are allowed: security groups are stateful, and the NACLs'+(A.vpc!==B.vpc?', return routes and transit gateway':'')+' permit the reply.','Stateful return')}
function tgwHop(c,g,from,to,ip,ret){const L=ret?'Return traffic: transit gateway':'Transit gateway',r=lpm(g.routes,ip);
 if(!r)return hop(c,false,L,g.id,g.name+' received the packet but its route table has no entry for '+ip+'.','No matching TGW route','In '+g.name+', add a TGW route: '+S.vpcs[to].cidr+' → the '+S.vpcs[to].name+' attachment.','tgw','tgw');
 const a=g.atts.find(x=>x.id===r.att);if(!a||a.vpc!==to)return hop(c,false,L,g.id,g.name+' sends '+ip+' to '+(a?'the wrong VPC ('+nm(S.vpcs[a.vpc])+')':'an attachment that no longer exists')+'.',r.cidr+' → '+r.att,'Point '+S.vpcs[to].cidr+' at the '+S.vpcs[to].name+' attachment.','tgw','tgw');
 return hop(c,true,L,g.id,g.name+' forwards '+ip+' to the '+nm(S.vpcs[to])+' attachment.',r.cidr+' → '+r.att)}
function egress(c,A,ip,proto,port,sp){const rej=why=>{flow(c,A,A.ip,ip,sp,port,proto,'REJECT',why);return null};
 if(!sgHop(c,A,'out',proto,port,ip,[],A.node))return rej('Security group outbound');
 if(!naclHop(c,A.subnet,'out',proto,port,ip,A.node))return rej('Network ACL outbound');
 flow(c,A,A.ip,ip,sp,port,proto,'ACCEPT');
 const m=rtHop(c,A.subnet,ip,A.node,'Source route table');if(!m)return null;const cite=m.r.cidr+' → '+m.r.target,t=m.r.target;
 if(t.startsWith('tgw-')){hop(c,false,'Source route table',A.node,'Internet-bound traffic is routed to a transit gateway. Centralized egress through another VPC is not modeled in this simulator.',cite,'Route 0.0.0.0/0 to a NAT or internet gateway in this VPC.','rts','route');return null}
 hop(c,true,'Source route table',A.node,m.rt.name+': longest-prefix match for '+ip+' is '+m.r.cidr+'.',cite);let src;
 if(t.startsWith('nat-')){const n=S.nats[t];const nm1=n.name;
  if(n.subnet!==A.subnet&&!naclHop(c,n.subnet,'in',proto,port,A.ip,n.id,true))return null;
  const q=lpm(subRt(n.subnet).routes,ip);if(!q||!q.target.startsWith('igw-')||routeState(subRt(n.subnet),q)!=='active'){hop(c,false,'NAT gateway',n.id,nm1+' sits in '+nm(S.subnets[n.subnet])+', which has no working route to an internet gateway.','NAT subnet is not public','Place the NAT gateway in a public subnet, or add 0.0.0.0/0 → IGW to that subnet\'s route table.','rts','route');return null}
  if(!naclHop(c,n.subnet,'out',proto,port,ip,n.id,true)||!naclHop(c,n.subnet,'in',proto,sp,ip,n.id,true))return null;
  hop(c,true,'NAT gateway',n.id,nm1+' rewrites the source address '+A.ip+' to its Elastic IP '+n.eip+'.','SNAT '+A.ip+' → '+n.eip);hop(c,true,'Internet gateway',q.target,'The packet leaves the VPC through '+nm(S.igws[q.target])+'.',q.cidr+' → '+q.target);src=n.eip}
 else{if(!A.pub){hop(c,false,'Internet gateway',t,A.name+' has no public IP address. An internet gateway only translates traffic for resources that have one.','No public IPv4',A.k==='lambda'?'VPC-attached Lambda functions never get a public IP. Put the function in a private subnet that routes to a NAT gateway.':'Launch the instance with a public IP, or put it behind a NAT gateway.',A.k==='lambda'?'lambda':'ec2','igw');return null}
  hop(c,true,'Internet gateway',t,nm(S.igws[t])+' maps '+A.ip+' to public IP '+A.pub+'.',cite);src=A.pub}
 if(!naclHop(c,A.subnet,'in',proto,proto==='ICMP'?0:sp,ip,A.node,true)){flow(c,A,ip,A.ip,port,sp,proto,'REJECT','Return traffic blocked by network ACL');return null}
 return src}
function ingress(c,src,B,proto,port,sp){const v=S.vpcs[B.vpc],g=vpcIgw(B.vpc);
 if(!B.pub)return hop(c,false,'Public address',B.node,B.name+' has no public IP address, so nothing on the internet can address it.','Private only',B.k==='alb'?'Create an internet-facing load balancer. This one is internal.':'Use an instance with a public IP in a public subnet, or reach it through a load balancer.',B.k==='alb'?'alb':'ec2','pub');
 if(!g)return hop(c,false,'Internet gateway','internet',v.name+' has no internet gateway attached, so internet traffic has no way in.','No IGW attached','Create an internet gateway and attach it to '+v.name+'.','gw','igw');
 hop(c,true,'Internet gateway',g.id,g.name+' delivers the packet for public IP '+B.pub+' to '+B.ip+' in '+v.name+'.',g.id+' attached to '+B.vpc);
 if(!nfwHop(c,src,B,proto,port))return false;
 const m=rtHop(c,B.subnet,src,g.id,'Subnet route table');if(!m)return false;
 if(!m.r.target.startsWith('igw-'))return hop(c,false,'Subnet route table',g.id,nm(S.subnets[B.subnet])+' sends internet replies to '+m.r.target+', not the internet gateway. It behaves as a private subnet, so inbound connections cannot complete.',m.r.cidr+' → '+m.r.target,'Give this subnet a route table with 0.0.0.0/0 → '+g.id+'.','rts','route');
 hop(c,true,'Subnet route table',g.id,m.rt.name+' makes '+nm(S.subnets[B.subnet])+' a public subnet: replies to '+src+' match '+m.r.cidr+'.',m.r.cidr+' → '+m.r.target);
 const rej=why=>{flow(c,B,src,B.ip,sp,port,proto,'REJECT',why);return false};
 if(!naclHop(c,B.subnet,'in',proto,port,src,B.node))return rej('Network ACL inbound');
 if(!sgHop(c,B,'in',proto,port,src,[],B.node))return rej('Security group inbound');
 flow(c,B,src,B.ip,sp,port,proto,'ACCEPT');
 if(!naclHop(c,B.subnet,'out',proto,proto==='ICMP'?0:sp,src,B.node,true)){flow(c,B,B.ip,src,port,sp,proto,'REJECT','Return traffic blocked by network ACL');return false}
 return true}

/* ---- ALB target health ---- */
function targetHealth(t,id){
 if(t.type==='lambda'){const l=own(S.lambdas,id);if(!l)return{id,name:id,state:'unhealthy',code:0,reason:'Unhealthy: Function was deleted'};return tgAlbs(t.id).length?{id,name:id,state:'healthy',code:200,reason:'Healthy (Lambda target, invoked on demand; health checks are off by default)'}:{id,name:id,state:'unused',code:0,reason:'Unused: target group is not attached to a load balancer listener'}}
 const e=own(S.ec2,id);if(!e)return{id,name:id,state:'unhealthy',code:0,reason:'Unhealthy: Instance was terminated'};
 const R=(state,code,reason)=>({id,name:e.name,state,code,reason}),alb=tgAlbs(t.id)[0];
 if(!alb)return R('unused',0,'Unused: target group is not attached to a load balancer listener');
 if(e.state!=='running')return R('unhealthy',0,'Unhealthy: Instance is stopped');
 const c={hops:[],quiet:true};if(!connect(c,endpoint('alb',alb.id),endpoint('ec2',id),'TCP',t.port)){const h=c.hops[c.hops.length-1];return R('unhealthy',0,'Unhealthy: '+({'sg-in':'Security Group blocks port '+t.port+' from ALB','sg-out':'ALB Security Group blocks outbound port '+t.port,nacl:'Network ACL blocks traffic between ALB and target'}[h.code]||h.name+' blocks the health check'))}
 if(e.port!==t.port)return R('unhealthy',0,'Unhealthy: Connection refused on port '+t.port+' (app listens on '+e.port+')');
 if(e.app==='timeout')return R('unhealthy',0,'Unhealthy: Request timed out on '+t.path);
 if(e.app==='error-500')return R('unhealthy',500,'Unhealthy: HTTP 500 on '+t.path);
 if(e.hc!==t.path)return R('unhealthy',404,'Unhealthy: HTTP 404 on '+t.path+' (app serves '+e.hc+')');
 return R('healthy',200,'Healthy (HTTP 200 on '+t.path+')')}
const tgHealth=t=>t.targets.map(id=>targetHealth(t,id));
function logHealth(t,h){const e=own(S.ec2,h.id);log('/aws/ec2/health-checks',h.state==='healthy'?'INFO':h.state==='unhealthy'?'ERROR':'WARN','target-group/'+t.name+' target='+h.id+' ('+h.name+') '+(e?e.ip+':'+t.port+' GET '+t.path:'lambda:invoke')+' state='+h.state+' "'+h.reason+'"',{target:h.id,target_name:h.name,target_group:t.name,state:h.state,status:h.code||'-',reason:h.reason},t.name)}
function refreshHealth(all){const next={};vals(S.tgs).forEach(t=>tgHealth(t).forEach(h=>{const k=t.id+'|'+h.id;next[k]=h.state+h.reason;if(all||(HEALTH[k]!==undefined&&HEALTH[k]!==next[k]))logHealth(t,h)}));HEALTH=next}

/* ---- IAM ---- */
const arr=x=>x===undefined||x===null?[]:Array.isArray(x)?x:[x];
function wild(p,s,ci){p=String(p);s=String(s);if(ci){p=p.toLowerCase();s=s.toLowerCase()}let i=0,j=0,star=-1,mark=0;while(i<s.length){if(j<p.length&&p[j]==='*'){star=j++;mark=i}else if(j<p.length&&(p[j]==='?'||p[j]===s[i])){i++;j++}else if(star>=0){j=star+1;i=++mark}else return false}while(p[j]==='*')j++;return j===p.length}
function policyErr(d,bucket){if(!d||typeof d!=='object'||Array.isArray(d))return'The policy must be a JSON object.';const st=arr(d.Statement);if(!st.length)return'The policy needs at least one Statement.';for(const[i,s]of st.entries()){const n='Statement '+(i+1)+': ';if(!s||typeof s!=='object')return n+'must be an object.';if(s.Effect!=='Allow'&&s.Effect!=='Deny')return n+'Effect must be "Allow" or "Deny".';for(const k of['Condition','NotAction','NotResource','NotPrincipal'])if(k in s)return n+k+' is valid in AWS but this simulator does not evaluate it.';
  if(!arr(s.Action).length||arr(s.Action).some(a=>typeof a!=='string'||!/^(\*|[\w-]+:[\w*?]+)$/.test(a)))return n+'Action must look like s3:GetObject, s3:* or *.';if(!arr(s.Resource).length||arr(s.Resource).some(a=>typeof a!=='string'||!(a==='*'||a.startsWith('arn:'))))return n+'Resource must be * or start with arn:';
  if(bucket){const p=s.Principal;if(!(p==='*'||(p&&typeof p==='object'&&arr(p.AWS).length&&arr(p.AWS).every(x=>typeof x==='string'))))return n+'A bucket policy needs a Principal: "*" or {"AWS":"arn:..."}.'}else if('Principal'in s)return n+'Principal belongs in bucket policies, not identity policies.'}return''}
const whoArn=w=>w==='anon'?'anonymous':w.startsWith('user:')?'arn:aws:iam::'+ACCT+':user/'+w.slice(5):'arn:aws:iam::'+ACCT+':role/'+w.slice(5);
const whoObj=w=>w.startsWith('user:')?own(S.users,w.slice(5)):w.startsWith('role:')?own(S.roles,w.slice(5)):null;
function evalIam(who,action,resource){
 const steps=[],hits=[],o=whoObj(who),anon=who==='anon';if(!anon&&!o)return{allow:false,why:'The principal no longer exists.',steps:[{r:'deny',t:'Principal not found',d:who}]};
 const scan=(doc,src,res)=>arr(doc.Statement).forEach((s,i)=>{const a=arr(s.Action).find(x=>wild(x,action,true)),r=arr(s.Resource).find(x=>wild(x,resource));if(!a||!r)return;let pub=false;if(res){const ps=s.Principal==='*'?['*']:arr(s.Principal&&s.Principal.AWS);const hit=ps.find(p=>p==='*'||(!anon&&(p===whoArn(who)||p==='arn:aws:iam::'+ACCT+':root'||p===ACCT)));if(!hit)return;pub=hit==='*'}hits.push({eff:s.Effect,src,sid:s.Sid||'statement '+(i+1),a,r,pub,res})});
 if(!anon)o.policies.forEach(p=>own(S.policies,p)&&scan(S.policies[p].doc,'policy '+p,false));
 const bn=(/^arn:aws:s3:::([^/]+)/.exec(resource)||[])[1],b=own(S.buckets,bn);if(b&&b.policy)scan(b.policy,'bucket policy on '+bn,true);
 const cite=h=>h.src+', '+h.sid+': '+h.eff+' '+h.a+' on '+h.r;
 steps.push({r:'info',t:'Gather policies',d:anon?'Anonymous caller: no identity policies.'+(b?b.policy?' The bucket policy is evaluated.':' The bucket has no policy.':''):(o.policies.length?'Attached: '+o.policies.join(', ')+'.':'No identity policies attached.')+(b&&b.policy?' The bucket policy is evaluated too.':'')});
 const deny=hits.find(h=>h.eff==='Deny');if(deny){steps.push({r:'deny',t:'Explicit Deny check',d:cite(deny)});return{allow:false,why:'Explicit Deny in '+cite(deny)+'. An explicit Deny always wins.',steps,kind:'explicit'}}
 steps.push({r:'pass',t:'Explicit Deny check',d:'No Deny statement matches '+action+' on this resource.'});
 let al=hits.filter(h=>h.eff==='Allow');
 if(anon&&b&&b.bpa&&al.some(h=>h.pub)){steps.push({r:'deny',t:'Block Public Access',d:'The bucket policy would allow this, but Block Public Access overrides public grants.'});return{allow:false,why:'Block Public Access is ON for '+bn+', so its public bucket policy is ignored for anonymous callers.',steps,kind:'bpa'}}
 if(al.length){steps.push({r:'allow',t:'Explicit Allow check',d:cite(al[0])});return{allow:true,why:'Allowed by '+cite(al[0])+'.',steps}}
 steps.push({r:'deny',t:'Explicit Allow check',d:'No Allow statement matches, so the default applies: implicit deny.'});
 return{allow:false,why:'Implicit deny: no attached policy allows '+action+' on '+resource+'.',steps,kind:'implicit'}}
const s3Arn=(b,k)=>'arn:aws:s3:::'+b+(k?'/'+k:'');
const bucketPublic=b=>!b.bpa&&!!b.policy&&arr(b.policy.Statement).some(s=>s.Effect==='Allow'&&(s.Principal==='*'||arr(s.Principal&&s.Principal.AWS).includes('*')));

/* ---- S3 ---- */
function s3Call(who,action,bucket,key,o={}){const b=own(S.buckets,bucket),ev=evalIam(who,action,s3Arn(bucket,action==='s3:ListBucket'?'':key));let status=ev.allow?200:403;const get=action==='s3:GetObject',obj=b&&own(b.objects,key);if(!b)status=404;else if(ev.allow&&get&&!obj)status=404;
 if(status===200&&action==='s3:PutObject'&&!o.dry)putObj(bucket,key,o.body||'{}',o.type||'application/json',o.depth);
 if(status===200&&action==='s3:DeleteObject'&&!o.dry)delete b.objects[key];
 const verb={'s3:GetObject':'GET','s3:PutObject':'PUT','s3:DeleteObject':'DELETE','s3:ListBucket':'GET'}[action]||'GET';
 log('/aws/s3/access-logs',status>=400?'ERROR':'INFO',[ACCT,bucket,'['+new Date(now()).toISOString()+']',o.ip||NET_IP,whoArn(who),hex(16).toUpperCase(),'REST.'+verb+'.OBJECT',key||'-','"'+verb+' /'+bucket+'/'+(key||'')+' HTTP/1.1"',status,status===403?'AccessDenied':status===404?(b?'NoSuchKey':'NoSuchBucket'):'-'].join(' '),{bucket,key:key||'-',operation:action,requester:whoArn(who),src:o.ip||NET_IP,status,decision:ev.allow?'ALLOW':'DENY',reason:ev.why},bucket);return{status,ev,obj}}
function putObj(bucket,key,body,type,depth=0){key=String(key||'').trim().replace(/^\/+/,'');if(!key)bad('Enter an object key, such as reports/today.csv.');if(key==='__proto__')bad('Choose a different key.');S.buckets[bucket].objects[key]={key,type,body,size:new TextEncoder().encode(body).length,ts:now()};
 vals(S.lambdas).filter(l=>l.trigger==='S3'&&l.bucket===bucket).forEach(l=>{if(depth>2)return log('/aws/lambda/'+l.name,'WARN','Recursive loop detected: this function writes to the bucket that triggers it. Lambda stopped the invocation.',{reason:'RecursiveInvocation'});invoke(l.name,{Records:[{eventSource:'aws:s3',eventName:'ObjectCreated:Put',s3:{bucket:{name:bucket},object:{key,size:body.length}}}]},depth+1)})}

/* ---- Lambda ---- */
function invoke(name,event,depth=0){const l=S.lambdas[name],g='/aws/lambda/'+name,id=uuid(),d=new Date(now()),stream=d.toISOString().slice(0,10).replaceAll('-','/')+'/[$LATEST]'+hex(12),lines=[];
 const canLog=!!own(S.roles,l.role)&&evalIam('role:'+l.role,'logs:PutLogEvents','arn:aws:logs:'+REGION+':'+ACCT+':log-group:'+g+':*').allow;const L=(lv,m,f)=>{lines.push(m);if(canLog)log(g,lv,m,{requestId:id,...f},stream)};const role=own(S.roles,l.role);
 if(!role||role.trust!=='lambda.amazonaws.com'){const m='The role defined for the function cannot be assumed by Lambda.';L('ERROR',m,{errorType:'AccessDeniedException'});return{ok:false,status:502,error:m,payload:{errorMessage:m,errorType:'AccessDeniedException'},ms:0,lines,canLog:true}}
 const init=l.warm?0:rnd(110,260);l.warm=true;let ms=rnd(4,40)+Math.random(),payload,err='',info='';
 L('INFO','START RequestId: '+id+' Version: $LATEST');L('INFO','[INFO] Event received: '+JSON.stringify(event).slice(0,400));
 const fail=(type,m)=>{err=m;payload={errorMessage:m,errorType:type};L('ERROR','[ERROR] '+type+': '+m,{errorType:type})};
 const net=()=>{if(!l.subnet)return true;const c={hops:[],quiet:false};if(connect(c,endpoint('lambda',name),{ip:S3_IP,name:'Amazon S3',node:'internet'},'TCP',443))return true;ms=l.timeout*1000;err='timeout';info=c.hops[c.hops.length-1].detail;return false};
 const who='role:'+l.role;
 if(l.behavior==='s3write'||l.behavior==='s3read'){const w=l.behavior==='s3write',act=w?'s3:PutObject':'s3:GetObject';
  if(!own(S.buckets,l.bucket))fail('NoSuchBucket','The specified bucket does not exist: '+(l.bucket||'(not set)'));
  else if(net()){ms+=rnd(30,120);const b=S.buckets[l.bucket],rec=event&&event.Records&&event.Records[0],ek=(event&&typeof event.key==='string'&&event.key)||(rec&&rec.s3&&rec.s3.object&&rec.s3.object.key),key=w?'events/'+id.slice(0,8)+'.json':ek||Object.keys(b.objects)[0]||'missing.txt';
   const r=s3Call(who,act,l.bucket,key,{body:JSON.stringify(event,null,2),depth:depth+1,ip:l.ip||SVC_IP});
   if(r.status===200){if(w)S.flags.lamWrote=true;L('INFO','[INFO] '+act+' s3://'+l.bucket+'/'+key+' succeeded',{bucket:l.bucket,key});payload={statusCode:200,body:JSON.stringify(w?{written:'s3://'+l.bucket+'/'+key}:{key,size:r.obj.size,preview:r.obj.body.slice(0,120)})}}
   else if(r.status===404)fail('NoSuchKey','The specified key does not exist: '+key);
   else{fail('AccessDenied','User: arn:aws:sts::'+ACCT+':assumed-role/'+l.role+'/'+name+' is not authorized to perform: '+act+' on resource: "'+s3Arn(l.bucket,key)+'"');info=r.ev.why}}}
 else if(l.behavior==='slow'){ms=l.timeout*1000;err='timeout'}
 else if(l.behavior==='error')fail('RuntimeError','Unhandled exception raised by the handler (simulated bug)');
 else if(l.behavior==='custom'){try{payload=JSON.parse(l.custom)}catch(e){fail('Runtime.MarshalError','Custom response is not valid JSON')}}
 else{L('INFO','[INFO] Returning greeting');payload={statusCode:200,headers:{'content-type':'application/json'},body:JSON.stringify({message:'Hello from '+name,runtime:l.runtime})}}
 if(err==='timeout'){err='Task timed out after '+l.timeout.toFixed(2)+' seconds';payload={errorMessage:new Date(now()).toISOString()+' '+id+' '+err};L('ERROR',payload.errorMessage,{errorType:'Timeout',...(info?{cause:info}:{})})}
 const dur=ms.toFixed(2),used=rnd(38,92);L('INFO','END RequestId: '+id);
 L('INFO','REPORT RequestId: '+id+' Duration: '+dur+' ms Billed Duration: '+Math.ceil(ms+init)+' ms Memory Size: '+l.mem+' MB Max Memory Used: '+used+' MB'+(init?' Init Duration: '+init.toFixed(2)+' ms':''),{duration:+dur,billed:Math.ceil(ms+init),memory:l.mem,used});
 return{ok:!err,status:err?502:Number(payload&&payload.statusCode)||200,error:err,payload,ms:+dur,init,lines,id,info,canLog}}

/* ---- request simulation ---- */
function pathHit(p,path){return wild(p,path.split('?')[0])}
/* req: {src:'internet'|'ec2:id'|'lambda:name', dst:'alb:id'|'ec2:id'|'s3:bucket'|'internet', proto, port, path, key, action, who} */
function simulate(req,idx=0){
 const c={hops:[],quiet:false},[st,...sr]=req.src.split(':'),sid=sr.join(':'),[dt,...dr]=req.dst.split(':'),did=dr.join(':');
 const A=endpoint(st,sid);if(A&&st==='internet'&&req.ip)A.ip=req.ip;const proto=req.proto,L4=proto==='ICMP'?'ICMP':'TCP',port=proto==='ICMP'?0:Number(req.port);
 const out={req:{...req},hops:c.hops,ok:false,status:0,ts:now(),target:'',body:''};
 const done=(ok,status,body)=>{out.ok=ok;out.status=status;out.body=body||'';out.latency=status===504?60000:rnd(8,60);
  S.sims.push({ts:out.ts,src:st,srcId:sid,dst:dt,dstId:did,ok,status,proto,port,path:req.path||'',who:req.who||'auto',stop:(c.hops.find(h=>!h.ok)||{}).name||'',cross:!!(A&&A.vpc&&dt==='ec2'&&own(S.ec2,did)&&S.ec2[did].vpc!==A.vpc),degraded:out.degraded||false,target:out.target});if(S.sims.length>200)S.sims.shift();return out};
 if(!A){hop(c,false,'Source','internet','The source no longer exists.','','Choose another source.','sim');return done(false,0)}
 if(st==='ec2'&&S.ec2[sid].state!=='running'){hop(c,false,'Source',A.node,A.name+' is stopped, so it cannot send traffic.','Instance state: stopped','Start the instance.','ec2');return done(false,0)}
 hop(c,true,'Source',A.node,A.name+' ('+A.ip+') sends '+(dt==='s3'?(req.action||'s3:GetObject'):proto+(proto==='ICMP'?' echo request':' to port '+port))+'.');
 if(dt==='internet'){const B={ip:WEB_IP,name:'Internet host',node:'internet'};if(A.k==='internet'){hop(c,false,'Destination','internet','Source and destination are both outside AWS.','','Choose a resource in AWS as the source or destination.','sim');return done(false,0)}
  if(A.k!=='svc'&&!connect(c,A,B,L4,port))return done(false,0);hop(c,true,'Internet host','internet',WEB_IP+' answered.',proto==='HTTP'||proto==='HTTPS'?'HTTP 200':'Reply received');return done(true,200)}
 if(dt==='s3'){const b=own(S.buckets,did),node='s3:'+did,key=String(req.key||'').replace(/^\/+/,'');let who=req.who||'auto';if(who==='auto')who=st==='ec2'?(S.ec2[sid].role?'role:'+S.ec2[sid].role:'anon'):st==='lambda'?'role:'+S.lambdas[sid].role:'anon';
  if(!b){hop(c,false,'S3 bucket','internet','That bucket no longer exists.','NoSuchBucket','Choose another bucket.','s3');return done(false,404)}
  if(A.vpc&&!connect(c,A,{ip:S3_IP,name:'Amazon S3',node:'internet'},'TCP',443))return done(false,0);
  hop(c,true,'S3 endpoint',node,'The HTTPS request reached the S3 regional endpoint. S3 is not inside your VPC, so access is decided by IAM and bucket policy, not security groups.','s3.'+REGION+'.amazonaws.com:443');
  const act=req.action||'s3:GetObject';if(!key){hop(c,false,'Object',node,'No object key was given.','','Enter an object key.','sim');return done(false,400)}
  const r=s3Call(who,act,did,key,{ip:A.pub||A.ip,body:JSON.stringify({uploadedBy:A.name,at:new Date(now()).toISOString()},null,2)});
  if(!hop(c,r.ev.allow,'IAM and bucket policy',node,(who==='anon'?'Anonymous':whoArn(who))+': '+r.ev.why,r.ev.steps[r.ev.steps.length-1].t,who==='anon'?'If this should be private, this is the right outcome. Otherwise call S3 with an IAM role that allows '+act+'.':'Attach a policy allowing '+act+' on '+s3Arn(did,'*')+', and remove any matching Deny.',who==='anon'?'s3':'iam','iam'))return done(false,403);
  hop(c,r.status===200,'Object',node,r.status===200?act+' on '+key+' succeeded.':'Access was allowed, but the key "'+key+'" does not exist.','HTTP '+r.status,'Upload the object or check the key spelling (keys are case-sensitive).','s3');return done(r.status===200,r.status,r.obj?r.obj.body.slice(0,300):'')}
 const B=endpoint(dt,did,idx);if(!B){hop(c,false,'Destination','internet','The destination no longer exists.','','Choose another destination.','sim');return done(false,0)}
 if(!connect(c,A,B,L4,port))return done(false,0);
 if(dt==='ec2'){const e=S.ec2[did];if(e.state!=='running'){hop(c,false,'Instance',did,e.name+' is stopped. The network path is open but nothing answers.','Instance state: stopped','Start the instance.','ec2');return done(false,0)}
  if(proto==='ICMP'){hop(c,true,'Ping reply',did,e.name+' answered the echo request.','ICMP echo reply');return done(true,200)}
  if(e.port!==port){hop(c,false,'Application',did,'The packet reached '+e.name+', but nothing is listening on port '+port+'. The app listens on '+e.port+'.','Connection refused','Send traffic to port '+e.port+', or change the app port.','ec2');return done(false,0)}
  if(proto==='TCP'){hop(c,true,'TCP handshake',did,e.name+' accepted the connection on port '+port+'.','SYN / SYN-ACK / ACK');return done(true,200)}
  return done(...app(c,e))}
 /* ALB */
 const a=S.albs[did],p=path1(req.path),l=a.listeners.find(x=>x.port===port);
 if(proto==='ICMP'||!l){hop(c,false,'ALB listener',did,proto==='ICMP'?'Application Load Balancers handle HTTP and HTTPS requests, not ping.':a.name+' has no listener on port '+port+'.','No listener','Use port '+(a.listeners.map(x=>x.port).join(' or ')||'(none configured)')+', or add a listener on port '+port+'.','alb');return done(false,0)}
 if(proto==='TCP'){hop(c,true,'ALB listener',did,'The TCP handshake completed on the '+l.proto+':'+port+' listener. Send HTTP to reach a target.',l.proto+':'+port);return done(true,200)}
 let status=0,tst='-',tid='-',tip='-',th=null,tname='';const t0=c.sport;
 const fin=(ok,s,body)=>{out.target=tname;const code=s||502;log('/aws/alb/access-logs',code>=500?'ERROR':code>=400?'WARN':'INFO',[proto==='HTTPS'?'https':'http',new Date(now()).toISOString(),'app/'+a.name+'/'+eni(did).slice(4),A.ip+':'+t0,tip,code===503?'-1':'0.001',code>=503?'-1':(rnd(3,60)/1000).toFixed(3),code>=503?'-1':'0.000',code,tst,rnd(90,300),rnd(200,1800),'"GET '+proto.toLowerCase()+'://'+a.dns+':'+port+p+' HTTP/1.1"','"TrainingClient/1.0"'].join(' '),{elb:a.name,client:A.ip,src:A.ip,target:tid,target_name:tname||'-',target_ip:tip,status:code,target_status:tst,method:'GET',path:p,target_group:th?th.name:'-'},'app/'+a.name);return done(ok,code,body)};
 if(l.proto!==proto){hop(c,false,'ALB listener',did,'You sent '+proto+' to a listener that expects '+l.proto+'.',l.proto+':'+port,'Use '+l.proto+', or change the listener protocol.','alb');return fin(false,400)}
 if(proto==='HTTPS'&&!tlsHop(c,a,l,req.host,A.ip,out))return done(false,0);
 if(!wafHop(c,a,A.ip,p))return fin(false,403,'<html><body><h1>403 Forbidden</h1></body></html>');
 const r=l.rules.find(x=>pathHit(x.path,p));th=own(S.tgs,r?r.tg:l.tg);
 hop(c,true,'ALB listener',did,l.proto+':'+port+' matched '+(r?'path rule '+r.path:'the default rule')+' for '+p+' and forwards to '+nm(th)+'.',(r?'path '+r.path:'default')+' → '+nm(th));
 const hs=th?tgHealth(th):[],good=hs.filter(h=>h.state==='healthy');out.degraded=hs.length>good.length;
 if(!good.length){hop(c,false,'Target group',th?th.id:did,hs.length?'All '+hs.length+' targets in '+th.name+' are unhealthy, so the ALB returns 503. '+hs.map(h=>h.name+': '+h.reason).join('. '):'The target group has no registered targets.','HTTP 503 Service Unavailable','Open the target group, read each health reason, and fix it (restore the app, start the instance, or open the security group).','alb','503');return fin(false,503,'503 Service Temporarily Unavailable')}
 const T=good[th.rr++%good.length];tid=T.id;tname=T.name;
 hop(c,true,'Target group',th.id,th.name+' has '+good.length+' of '+hs.length+' targets healthy. Round robin picked '+T.name+'.','Round robin over healthy targets');
 if(th.type==='lambda'){tip='-';const v=invoke(T.id,{requestContext:{elb:{targetGroupArn:th.name}},httpMethod:'GET',path:p,headers:{host:a.dns}});tst=v.ok?v.status:'-';if(!hop(c,v.ok,'Lambda function',lamPos(T.id),v.ok?T.id+' ran for '+v.ms+' ms and returned '+v.status+'.':T.id+' failed: '+v.error+'. The ALB turns a function error into HTTP 502.','Invoke '+T.id,'Open the function\'s log group in CloudWatch Logs to see the error.','logs'))return fin(false,502);return fin(v.status<400,v.status,v.payload&&typeof v.payload.body==='string'?v.payload.body:JSON.stringify(v.payload))}
 const e=S.ec2[T.id];tip=e.ip+':'+th.port;if(!connect(c,endpoint('alb',did,idx),endpoint('ec2',T.id),'TCP',th.port))return fin(false,504);
 const x=app(c,e);tst=x[1];return fin(x[0],x[1]===504?504:x[1],x[2])}
function app(c,e){if(e.app==='timeout'){hop(c,false,'Application',e.id,e.name+' accepted the connection but never answered.','Timeout','Use "Restore app" on the instance.','ec2');return[false,504,'']}
 if(e.app==='error-500'){hop(c,false,'Application',e.id,e.name+' returned HTTP 500 Internal Server Error.','HTTP 500','Use "Restore app" on the instance.','ec2');return[false,500,'Internal Server Error']}
 hop(c,true,'Application',e.id,e.name+' returned HTTP 200.','HTTP 200 OK');return[true,200,'<h1>'+(e.page&&e.page.title||'Hello from '+e.name)+' ('+e.ip+')</h1>']}
