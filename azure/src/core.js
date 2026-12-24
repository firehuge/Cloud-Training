'use strict';
/* ============ ENGINE: state, IPv4, routing, NSG, RBAC, storage, functions, gateway ============ */
const COLL=['rgs','vnets','subnets','routeTables','nsgs','natgws','pips','peerings','hubs','vms','appgws','storage','functions','users','identities','roles','assignments','dnsZones','wafs','certs'];
const ALB_IP='168.63.129.16', GM_IP='20.21.32.10', STORAGE_CIDR='20.60.0.0/16', DEF_CLIENT='203.0.113.50';
const T_NSG='NSGFlowLogs',T_ACC='ApplicationGatewayAccessLog',T_HLT='ApplicationGatewayHealthLog',T_FN='FunctionAppLogs',T_ST='StorageBlobLogs',T_ACT='AzureActivity',T_WEB='BrowserRequests',T_DNS='DnsQueries',T_WAF='ApplicationGatewayFirewallLog',T_AZF='AZFWNetworkRule';
const TABLES=[T_NSG,T_ACC,T_HLT,T_FN,T_ST,T_ACT,T_WEB,T_DNS,T_WAF,T_AZF];
const TABLE_LABEL={[T_NSG]:'AzureDiagnostics - NSGFlowLogs',[T_WEB]:'BrowserRequests (simulator only)',[T_DNS]:'DnsQueries (simulator only)'};
const BLOB='Microsoft.Storage/storageAccounts/blobServices/containers/blobs/';
let S=null, uidN=0, clock=null;
const uid=p=>p+'_'+Date.now().toString(36).slice(-4)+(++uidN).toString(36)+Math.random().toString(36).slice(2,5);
const now=()=>clock===null?Date.now():clock;
const get=(c,id)=>S[c].find(x=>x.id===id)||null;
const rnd=(a,b)=>a+Math.floor(Math.random()*(b-a+1));
const clone=o=>JSON.parse(JSON.stringify(o));
function find(id){for(const c of COLL){const r=S[c].find(x=>x.id===id);if(r)return{c,r};}return null;}
const nameOf=id=>{const f=find(id);return f?f.r.name:'(deleted)';};

/* ---- IPv4 ---- */
function ip2int(s){const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s).trim());if(!m)return null;let n=0;for(let i=1;i<5;i++){const o=+m[i];if(o>255)return null;n=n*256+o;}return n;}
const int2ip=n=>[24,16,8,0].map(b=>Math.floor(n/2**b)%256).join('.');
function cidr(s){const m=/^([\d.]+)(?:\/(\d{1,2}))?$/.exec(String(s).trim());if(!m)return null;const ip=ip2int(m[1]),len=m[2]===undefined?32:+m[2];if(ip===null||len>32)return null;const size=2**(32-len),base=Math.floor(ip/size)*size;return{base,len,size,exact:base===ip,str:int2ip(base)+'/'+len};}
function inC(ip,c){const n=typeof ip==='number'?ip:ip2int(ip),k=typeof c==='string'?cidr(c):c;return n!==null&&!!k&&n>=k.base&&n<k.base+k.size;}
function overlap(a,b){a=cidr(a);b=cidr(b);return a.base<b.base+b.size&&b.base<a.base+a.size;}
function within(a,b){a=cidr(a);b=cidr(b);return a.base>=b.base&&a.base+a.size<=b.base+b.size;}
const PRIV=['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16','100.64.0.0/10'];
const isPriv=ip=>PRIV.some(p=>inC(ip,p));
function usedIps(snId,except){return[...S.vms,...S.appgws].filter(x=>x.subnetId===snId&&x.id!==except).map(x=>x.ip);}
function nextIp(sn,except){const c=cidr(sn.cidr),u=new Set(usedIps(sn.id,except));for(let i=4;i<c.size-1&&i<5000;i++){const ip=int2ip(c.base+i);if(!u.has(ip))return ip;}return null;}
function newPip(){const u=new Set(S.pips.map(p=>p.ip));let ip;do ip='20.51.'+rnd(1,250)+'.'+rnd(4,250);while(u.has(ip));return ip;}

/* ---- Logs ---- */
function log(table,f){S.logs.push({id:uid('l'),ts:now(),table,level:'INFO',...f});if(S.logs.length>1500)S.logs.splice(0,S.logs.length-1500);}
const activity=(operation,resource,message)=>log(T_ACT,{operation,resource,principal:'trainee@contoso.com',status:'Succeeded',message:message||operation+' on '+resource});

/* ---- Effective routes ---- */
function hubOf(vnetId){for(const h of S.hubs){const c=h.connections.find(c=>c.vnetId===vnetId);if(c)return{h,c};}return null;}
function hubRoutes(h){const out=h.routes.map(r=>({prefix:r.prefix,connId:r.connId,vnetId:(h.connections.find(c=>c.id===r.connId)||{}).vnetId,source:'Static',id:r.id}));
  for(const c of h.connections)if(c.propagate){const v=get('vnets',c.vnetId);if(v)out.push({prefix:v.cidr,connId:c.id,vnetId:v.id,source:'Propagated'});}return out;}
function peersOf(vnetId){return S.peerings.filter(p=>p.state==='Connected'&&(p.aId===vnetId||p.bId===vnetId)).map(p=>({p,v:get('vnets',p.aId===vnetId?p.bId:p.aId)})).filter(x=>x.v);}
function reachCidrs(vnetId){const v=get('vnets',vnetId),out=[v.cidr,...peersOf(vnetId).map(x=>x.v.cidr)],h=hubOf(vnetId);if(h)for(const r of hubRoutes(h.h))if(r.vnetId!==vnetId)out.push(r.prefix);return out;}
function effectiveRoutes(sn){
  const v=get('vnets',sn.vnetId),out=[{prefix:v.cidr,hop:'VnetLocal',source:'Default',rank:1}];
  for(const x of peersOf(v.id))out.push({prefix:x.v.cidr,hop:'VNetPeering',via:x.p.id,source:'Default',rank:1});
  const h=hubOf(v.id);if(h)for(const r of hubRoutes(h.h))if(r.vnetId!==v.id)out.push({prefix:r.prefix,hop:'VirtualNetworkGateway',via:h.h.id,source:'Virtual WAN hub',rank:2});
  if(sn.serviceEndpoint)out.push({prefix:STORAGE_CIDR,hop:'ServiceEndpoint',source:'Default',rank:1});
  out.push({prefix:'0.0.0.0/0',hop:'Internet',source:'Default',rank:3});
  for(const p of PRIV)out.push({prefix:p,hop:'None',source:'Default',rank:4});
  const rt=get('routeTables',sn.routeTableId);
  if(rt)for(const r of rt.routes)out.push({prefix:r.prefix,hop:r.hop,hopIp:r.hopIp,source:'User',rank:0,name:r.name,rt:rt.id});
  return out.sort((a,b)=>cidr(b.prefix).len-cidr(a.prefix).len||a.rank-b.rank);
}
/* Azure prefers VNet, peering and service endpoint routes over gateway-learned ones, even when those are more specific. */
function matchRoutes(sn,ip){const m=effectiveRoutes(sn).filter(r=>inC(ip,r.prefix));if(m[0].rank===2){const i=m.findIndex(r=>r.rank===1);if(i>0)m.unshift(m.splice(i,1)[0]);}return m;}
const lookupRoute=(sn,ip)=>matchRoutes(sn,ip)[0];

/* ---- NSG ---- */
const DEF_RULES=[
 {name:'AllowVnetInBound',dir:'Inbound',prio:65000,access:'Allow',proto:'Any',port:'*',src:'VirtualNetwork',dst:'VirtualNetwork',def:1},
 {name:'AllowAzureLoadBalancerInBound',dir:'Inbound',prio:65001,access:'Allow',proto:'Any',port:'*',src:'AzureLoadBalancer',dst:'*',def:1},
 {name:'DenyAllInBound',dir:'Inbound',prio:65500,access:'Deny',proto:'Any',port:'*',src:'*',dst:'*',def:1},
 {name:'AllowVnetOutBound',dir:'Outbound',prio:65000,access:'Allow',proto:'Any',port:'*',src:'VirtualNetwork',dst:'VirtualNetwork',def:1},
 {name:'AllowInternetOutBound',dir:'Outbound',prio:65001,access:'Allow',proto:'Any',port:'*',src:'*',dst:'Internet',def:1},
 {name:'DenyAllOutBound',dir:'Outbound',prio:65500,access:'Deny',proto:'Any',port:'*',src:'*',dst:'*',def:1}];
const TAGS=['Any','Internet','VirtualNetwork','AzureLoadBalancer','GatewayManager','Storage'];
function addrMatch(spec,ip,vnetId){return String(spec).split(',').some(s=>{s=s.trim();const l=s.toLowerCase();
  if(s==='*'||l==='any')return true;
  if(l==='virtualnetwork')return reachCidrs(vnetId).some(c=>inC(ip,c));
  if(l==='internet')return ip!==ALB_IP&&!isPriv(ip)&&!reachCidrs(vnetId).some(c=>inC(ip,c));
  if(l==='azureloadbalancer')return ip===ALB_IP;
  if(l==='gatewaymanager')return ip===GM_IP;
  if(l==='storage')return inC(ip,STORAGE_CIDR);
  return inC(ip,s);});}
function validAddr(spec){const p=String(spec).split(',').map(s=>s.trim());return p.length>0&&p.every(s=>s==='*'||TAGS.some(t=>t.toLowerCase()===s.toLowerCase())||!!cidr(s));}
function portMatch(spec,port){return String(spec).split(',').some(s=>{s=s.trim();if(s==='*')return true;const m=/^(\d+)(?:-(\d+))?$/.exec(s);return!!m&&port>=+m[1]&&port<=+(m[2]||m[1]);});}
function validPort(spec){return String(spec).split(',').every(s=>{s=s.trim();if(s==='*')return true;const m=/^(\d+)(?:-(\d+))?$/.exec(s);return!!m&&+m[1]<=65535&&+(m[2]||m[1])<=65535&&+(m[2]||m[1])>=+m[1];});}
const nsgRules=(n,dir)=>[...n.rules.filter(r=>r.dir===dir).sort((a,b)=>a.prio-b.prio),...DEF_RULES.filter(r=>r.dir===dir)];
function evalNsg(n,dir,f,vnetId){const tried=[];for(const r of nsgRules(n,dir)){
  const miss=r.proto!=='Any'&&f.proto!=='Any'&&r.proto!==f.proto?'protocol':!portMatch(r.port,f.port)?'port':!addrMatch(r.src,f.sip,vnetId)?'source':!addrMatch(r.dst,f.dip,vnetId)?'destination':null;
  tried.push({r,miss});if(!miss)return{allow:r.access==='Allow',rule:r,tried};}
  return{allow:false,rule:DEF_RULES[2],tried};}
/* ctx = {log, hops[]}. Subnet NSG then NIC NSG inbound; NIC then subnet outbound. */
function nsgStage(ep,dir,f,ctx){
  const sn=get('nsgs',ep.subnet.nsgId),nic=get('nsgs',ep.nsgId);
  let list=[[sn,'subnet '+ep.subnet.name],[nic,'NIC of '+ep.name]];if(dir==='Outbound')list.reverse();
  list=list.filter(x=>x[0]);
  const node=ep.id&&list.length===1&&list[0][0]===nic?ep.id:ep.subnet.id;
  if(!list.length){ctx.hops.push({node,t:'NSG '+dir.toLowerCase()+': none attached',d:'No NSG on '+ep.subnet.name+' or the NIC, so nothing filters this traffic.',s:'info'});return true;}
  for(const[n,where]of list){const e=evalNsg(n,dir,f,ep.subnet.vnetId);
    if(ctx.log)log(T_NSG,{level:e.allow?'INFO':'WARN',action:e.allow?'Allow':'Deny',nsg:n.name,rule:e.rule.name,priority:e.rule.prio,direction:dir,src:f.sip,dst:f.dip,dport:f.port,proto:f.proto,message:(e.allow?'Allow':'Deny')+' '+dir+' '+f.proto+' '+f.sip+' -> '+f.dip+':'+f.port+' by '+e.rule.name});
    ctx.hops.push({node:n===nic&&ep.id?ep.id:ep.subnet.id,t:'NSG '+n.name+' ('+dir.toLowerCase()+', '+where+')',d:(e.allow?'Allowed':'Denied')+' by rule '+e.rule.name+' (priority '+e.rule.prio+'): '+f.proto+' '+f.sip+' → '+f.dip+':'+f.port,s:e.allow?'ok':'fail',
      fix:e.allow?'':e.rule.def?'No custom rule matched, so the built-in '+e.rule.name+' rule dropped it. Add an '+dir+' Allow rule on '+n.name+' for '+f.proto+' port '+f.port+' from '+f.sip+' with a priority between 100 and 4096.':'Rule "'+e.rule.name+'" (priority '+e.rule.prio+') matched first. Delete it, change it to Allow, or add an Allow rule with a LOWER priority number on '+n.name+'.'});
    if(!e.allow)return false;}
  return true;}

/* ---- Path resolution (UDR longest prefix match, peering, hub, NVA) ---- */
function resolvePath(sn,dip,f,ctx,depth=0){
  const steps=[],v=get('vnets',sn.vnetId),r=lookupRoute(sn,dip);
  const src=r.source==='User'?'UDR "'+r.name+'" in '+nameOf(r.rt):r.source==='Default'?'Azure system route':'learned from the Virtual WAN hub';
  const base={node:sn.id,t:'Route lookup in '+sn.name,d:'Longest prefix match for '+dip+' is '+r.prefix+' → '+r.hop+(r.hopIp?' '+r.hopIp:'')+' ('+src+')',s:'ok'};
  const bad=(o)=>({ok:false,steps:[...steps,{s:'fail',...o}]});
  if(r.hop==='None')return bad({...base,s:'fail',fix:r.source==='User'?'The UDR "'+r.name+'" sends this traffic to None, which drops it. Remove the route in '+nameOf(r.rt)+' or point it at a real next hop.':'Azure drops private ranges it has no route for. Connect '+v.name+' to the VNet that owns '+dip+' using VNet peering or a Virtual WAN hub.'});
  steps.push(base);
  if(r.hop==='VnetLocal'){
    if(inC(dip,v.cidr))return{ok:true,steps,egress:'vnet',vnetId:v.id};
    return bad({node:sn.id,t:'VnetLocal cannot deliver',d:dip+' is not inside '+v.name+' ('+v.cidr+').',fix:'Change the UDR next hop: VnetLocal only works for addresses inside this VNet.'});}
  if(r.hop==='VNetPeering'){const p=get('peerings',r.via),o=get('vnets',p.aId===v.id?p.bId:p.aId);
    steps.push({node:p.id,t:'VNet peering '+p.name,d:'Crosses the Azure backbone from '+v.name+' to '+o.name+'.',s:'ok'});return{ok:true,steps,egress:'vnet',vnetId:o.id};}
  if(r.hop==='VirtualNetworkGateway'||r.hop==='VirtualWANHub'){
    const h=hubOf(v.id);
    if(!h)return bad({node:sn.id,t:'No hub to send to',d:v.name+' is not connected to a Virtual WAN hub, so the '+r.hop+' next hop goes nowhere.',fix:'Open VNet Peering & Virtual WAN and connect '+v.name+' to a hub, or remove the UDR.'});
    const hr=hubRoutes(h.h).filter(x=>inC(dip,x.prefix)).sort((a,b)=>cidr(b.prefix).len-cidr(a.prefix).len||(a.source==='Static'?-1:1))[0];
    if(!hr)return bad({node:h.h.id,t:'Virtual WAN hub '+h.h.name,d:'The hub route table has no route for '+dip+'.',fix:'Connect the destination VNet to '+h.h.name+' with propagation on, or add a static hub route for it.'});
    const o=get('vnets',hr.vnetId);
    if(!o||!inC(dip,o.cidr))return bad({node:h.h.id,t:'Virtual WAN hub '+h.h.name,d:'Hub route '+hr.prefix+' ('+hr.source+') sends '+dip+' to '+(o?o.name:'a removed connection')+', which does not own that address.',fix:'Correct the static route in '+h.h.name+' so it points at the VNet that owns '+dip+'.'});
    steps.push({node:h.h.id,t:'Virtual WAN hub '+h.h.name,d:'Hub route '+hr.prefix+' ('+hr.source+') → connection to '+o.name+'.',s:'ok'});
    return{ok:true,steps,egress:'vnet',vnetId:o.id};}
  if(r.hop==='VirtualAppliance'){
    const nva=S.vms.find(m=>m.ip===r.hopIp);
    if(!nva)return bad({node:sn.id,t:'Virtual appliance '+r.hopIp+' not found',d:'No VM owns next hop IP '+r.hopIp+', so packets are dropped.',fix:'Deploy a firewall VM at '+r.hopIp+' or correct the UDR next hop IP.'});
    if(nva.status!=='Running')return bad({node:nva.id,t:'Virtual appliance '+nva.name+' is '+nva.status,d:'The UDR forces traffic through a VM that is not running.',fix:'Start '+nva.name+', or change the UDR.'});
    if(nva.ip===dip)return{ok:true,steps,egress:'vnet',vnetId:v.id};
    if(!nva.ipForward)return bad({node:nva.id,t:'IP forwarding is off on '+nva.name,d:'Azure drops packets that are not addressed to the VM unless IP forwarding is enabled on its NIC.',fix:'Edit '+nva.name+' and turn on IP forwarding.'});
    if(depth>3)return bad({node:nva.id,t:'Routing loop',d:'The appliance keeps receiving its own traffic back.',fix:'Remove the UDR from the appliance subnet so it does not route to itself.'});
    const ns=get('subnets',nva.subnetId);
    if(f){const ep=vmEp(nva),c={log:ctx.log,hops:[]};const pass=nsgStage(ep,'Inbound',f,c)&&nsgStage(ep,'Outbound',f,c);steps.push(...c.hops);if(!pass)return{ok:false,steps};}
    steps.push({node:nva.id,t:'Virtual appliance '+nva.name,d:'Forwards the packet and does its own route lookup from '+ns.name+'.',s:'ok'});
    const q=resolvePath(ns,dip,f,ctx,depth+1);return{...q,steps:[...steps,...q.steps],nva:q.nva||nva};}
  if(r.hop==='ServiceEndpoint')return{ok:true,steps,egress:'endpoint'};
  return{ok:true,steps,egress:'internet'};
}
const vmEp=m=>({id:m.id,name:m.name,ip:m.ip,subnet:get('subnets',m.subnetId),nsgId:m.nsgId,pipId:m.pipId});
const gwEp=g=>({id:g.id,name:g.name,ip:g.ip,subnet:get('subnets',g.subnetId),nsgId:null,pipId:g.pipId});
function connect(s,d,port,ctx,proto='TCP'){
  const f={sip:s.ip,dip:d.ip,port,proto};
  if(!nsgStage(s,'Outbound',f,ctx))return false;
  const p=resolvePath(s.subnet,d.ip,f,ctx);ctx.hops.push(...p.steps);if(!p.ok)return false;
  if(p.egress!=='vnet'){ctx.hops.push({node:s.subnet.id,t:'Sent to the Internet by mistake',d:'A route sent private address '+d.ip+' to next hop Internet, where it cannot be delivered.',s:'fail',fix:'Remove or narrow the UDR in '+s.subnet.name+' that covers '+d.ip+'.'});return false;}
  if(!nsgStage(d,'Inbound',f,ctx))return false;
  const q=resolvePath(d.subnet,s.ip,null,ctx);
  if(!q.ok||q.egress!=='vnet'){const l=q.steps[q.steps.length-1];ctx.hops.push({node:l.node||d.subnet.id,t:'Return path is broken',d:'The request arrived, but the reply from '+d.name+' to '+s.ip+' is lost: '+(q.ok?'it is routed to the Internet.':l.d),s:'fail',fix:l.fix||'Fix the route table on '+d.subnet.name+' so replies can get back to '+s.ip+'.'});return false;}
  return true;}
function inboundPublic(sip,d,port,ctx,isVm){
  if(!azfwHop(sip,d,port,ctx))return false;
  if(isVm&&!d.subnet.nsgId&&!d.nsgId){ctx.hops.push({node:d.id,t:'Standard public IP is closed by default',d:'Standard SKU public IPs drop all inbound traffic until an NSG allows it, and '+d.name+' has no NSG.',s:'fail',fix:'Attach an NSG to '+d.subnet.name+' or the VM with an inbound Allow rule for port '+port+'.'});return false;}
  if(!nsgStage(d,'Inbound',{sip,dip:d.ip,port,proto:'TCP'},ctx))return false;
  const r=lookupRoute(d.subnet,sip);
  if(r.hop!=='Internet'){ctx.hops.push({node:d.subnet.id,t:'Return path is broken',d:'The request arrived on the public IP, but replies to '+sip+' match '+r.prefix+' → '+r.hop+', so the client never hears back.',s:'fail',fix:'On '+nameOf(r.rt)+', change the '+r.prefix+' route to next hop Internet or remove it from '+d.subnet.name+'.'});return false;}
  return true;}
function outbound(s,dip,port,ctx){
  if(!nsgStage(s,'Outbound',{sip:s.ip,dip,port,proto:'TCP'},ctx))return null;
  const p=resolvePath(s.subnet,dip,{sip:s.ip,dip,port,proto:'TCP'},ctx);ctx.hops.push(...p.steps);if(!p.ok)return null;
  if(p.egress==='endpoint'){ctx.hops.push({node:s.subnet.id,t:'Storage service endpoint',d:'Traffic stays on the Azure backbone and the storage account sees it as coming from '+s.subnet.name+'.',s:'ok'});return{ip:s.ip,subnetId:s.subnet.id};}
  if(p.egress!=='internet'){ctx.hops.push({node:s.subnet.id,t:'Wrong next hop',d:dip+' is public but a route delivered it to a VNet.',s:'fail',fix:'Check the UDRs on '+s.subnet.name+'.'});return null;}
  const e=p.nva?vmEp(p.nva):s,nat=get('natgws',e.subnet.natId),pip=get('pips',nat?nat.pipId:e.pipId);
  if(!pip){ctx.hops.push({node:e.subnet.id,t:'No way out to the Internet',d:e.name+' has no public IP and '+e.subnet.name+' has no NAT gateway. New Azure VNets have no default outbound access.',s:'fail',fix:'Attach a NAT gateway with a public IP to '+e.subnet.name+', or give the VM its own public IP.'});return null;}
  ctx.hops.push({node:nat?nat.id:e.id||e.subnet.id,t:nat?'NAT gateway '+nat.name:'Instance public IP '+pip.name,d:'Source address is translated from '+s.ip+' to '+pip.ip+'.',s:'ok'});
  return{ip:pip.ip,subnetId:null};}

/* ---- Workload responses ---- */
const APP_PATHS=['/index','/products','/orders','/images','/login','/app','/api','/admin','/checkout','/account'];
function vmResp(m,path,port){
  if(m.status!=='Running')return{code:0,why:'VM is '+m.status+', so the TCP connection timed out',fix:'Start '+m.name+'.'};
  if(+port!==+m.port)return{code:0,refused:1,why:'Connection refused: nothing listens on port '+port+' (the app listens on '+m.port+')',fix:'Use port '+m.port+', or edit '+m.name+' to listen on '+port+'.'};
  if(m.app==='timeout')return{code:0,why:'App accepted the connection but never answered (timeout)',fix:'Click Restore App on '+m.name+'.'};
  if(m.app==='error-500')return{code:500,why:'App returned HTTP 500 Internal Server Error',fix:'The network is fine; the app has crashed. Click Restore App on '+m.name+'.'};
  if([22,1433,1521,3306,3389,5432,6379].includes(+port))return{code:200,tcp:1,why:'TCP connection accepted on port '+port};
  const p=String(path||'/').split('?')[0];
  if(p==='/'||p===m.healthPath||APP_PATHS.some(a=>p===a||p.startsWith(a+'/')||p.startsWith(a+'.')))return{code:200,why:'HTTP 200 OK'};
  return{code:404,why:'HTTP 404 Not Found: the app has no page at '+p,fix:'Request a path the app serves, such as / or '+m.healthPath+'.'};}
const gwInfra=g=>{const sn=get('subnets',g.subnetId),n=get('nsgs',sn.nsgId);return!n||evalNsg(n,'Inbound',{sip:GM_IP,dip:g.ip,port:65300,proto:'TCP'},sn.vnetId).allow;};
function evalBackend(g,pool,t){
  if(g.status!=='Running')return{status:'Unknown',reason:'Application Gateway is stopped, so no probes run.'};
  if(!gwInfra(g))return{status:'Unknown',reason:'NSG on the gateway subnet blocks GatewayManager on ports 65200-65535, which Application Gateway v2 needs to operate.'};
  const pr=pool.probe;
  if(t.type==='fn'){const fn=get('functions',t.id);if(!fn)return{status:'Unhealthy',reason:'Function no longer exists.'};
    const r=lookupRoute(get('subnets',g.subnetId),'20.50.0.10');
    if(r.hop!=='Internet')return{status:'Unhealthy',reason:'Gateway subnet route '+r.prefix+' → '+r.hop+' stops the probe from reaching the function endpoint.'};
    if(fn.status!=='Running')return{status:'Unhealthy',code:403,reason:'Function app is stopped (HTTP 403).'};
    if(fn.trigger==='Blob')return{status:'Unhealthy',code:404,reason:'Function has a Blob trigger, so it has no HTTP endpoint (HTTP 404).'};
    const code=fn.behavior==='slow'?500:200;return code===+pr.status?{status:'Healthy',code,reason:'Probe '+pr.path+' returned HTTP '+code+'.'}:{status:'Unhealthy',code,reason:'Probe returned HTTP '+code+', expected '+pr.status+'.'};}
  const m=get('vms',t.id);if(!m)return{status:'Unhealthy',reason:'VM no longer exists.'};
  if(m.status!=='Running')return{status:'Unhealthy',reason:'VM is '+m.status+'. The probe to '+m.ip+':'+pr.port+' timed out.'};
  const c={log:false,hops:[]};
  if(!connect(gwEp(g),vmEp(m),+pr.port,c)){const h=c.hops[c.hops.length-1];return{status:'Unhealthy',reason:h.t+'. '+h.d,fix:h.fix};}
  const r=vmResp(m,pr.path,pr.port);
  if(r.code===+pr.status)return{status:'Healthy',code:r.code,reason:'Probe GET :'+pr.port+pr.path+' returned HTTP '+r.code+'.'};
  return{status:'Unhealthy',code:r.code||undefined,reason:'Probe GET :'+pr.port+pr.path+': '+r.why+(r.code?' (expected '+pr.status+')':'')+'.',fix:r.code===404?'Change the probe path to '+m.healthPath+'.':r.fix};}
function poolHealth(g,p){return p.targets.map(t=>({t,name:nameOf(t.id),...evalBackend(g,p,t)}));}
function runProbes(g){const all=[];for(const p of g.pools)for(const h of poolHealth(g,p)){all.push(h);
  log(T_HLT,{level:h.status==='Healthy'?'INFO':'ERROR',gateway:g.name,pool:p.name,backend:h.name,health:h.status,probe:':'+p.probe.port+p.probe.path,...(h.code?{status:h.code}:{}),reason:h.reason,message:h.name+' is '+h.status+': '+h.reason});}return all;}
function matchRule(g,l,path){const p=String(path||'/').split('?')[0];
  return g.rules.filter(r=>r.listenerId===l.id).filter(r=>r.path==='/*'||r.path===p||(r.path.endsWith('/*')&&(p.startsWith(r.path.slice(0,-1))||p===r.path.slice(0,-2)))).sort((a,b)=>b.path.length-a.path.length)[0]||null;}
function gwRequest(g,q,ctx){
  const l=g.listeners.find(l=>+l.port===+q.port),t0=rnd(8,60);let rule=null,pool=null,be=null,res,tls={};
  const fin=(code,why)=>{if(ctx.log&&l)log(T_ACC,{level:code>=500?'ERROR':code>=400?'WARN':'INFO',gateway:g.name,client:q.ip,method:q.method,path:q.path,status:code,listener:l.name,pool:pool?pool.name:'-',backend:be||'-',latencyMs:code===504?30000:t0,message:q.method+' '+q.path+' '+code+' '+(why||'')});return{ok:code<400,code,backend:be,cert:tls.cert||null};};
  if(g.status!=='Running'){ctx.hops.push({node:g.id,t:g.name+' is stopped',d:'The gateway is not accepting connections.',s:'fail',fix:'Start '+g.name+' on the Application Gateway page.'});return{ok:false,code:0};}
  if(!gwInfra(g)){ctx.hops.push({node:g.id,t:g.name+' is not operational',d:'The NSG on its subnet blocks GatewayManager on ports 65200-65535. Azure requires these for v2 gateways.',s:'fail',fix:'Add an inbound Allow rule: source GatewayManager, TCP, ports 65200-65535.'});return{ok:false,code:0};}
  if(!l){ctx.hops.push({node:g.id,t:'No listener on port '+q.port,d:g.name+' listens on '+(g.listeners.map(x=>x.port).join(', ')||'no ports')+'. The connection is refused.',s:'fail',fix:'Use a port that has a listener, or add a listener for port '+q.port+'.'});return{ok:false,code:0};}
  ctx.hops.push({node:g.id,t:'Listener '+l.name+' ('+l.proto+':'+l.port+')',d:g.name+' accepted '+q.method+' '+q.path+'.',s:'ok'});
  if(q.scheme==='HTTPS'&&l.proto==='HTTP'){ctx.hops.push({node:g.id,t:'TLS handshake failed',d:'The browser asked for an encrypted connection, but listener '+l.name+' speaks plain HTTP on port '+l.port+'.',s:'fail',fix:'Use http://, or edit the listener and set its protocol to HTTPS.'});return{ok:false,code:0,ssl:1};}
  if(q.scheme==='HTTP'&&l.proto==='HTTPS'){ctx.hops.push({node:g.id,t:'Plain HTTP sent to an HTTPS port',d:'Listener '+l.name+' expects TLS on port '+l.port+'.',s:'fail',fix:'Use https:// for this port.'});return fin(400,'plain HTTP request sent to HTTPS port');}
  if(l.proto==='HTTPS'){tls=tlsHop(g,l,q,ctx);if(!tls.ok)return{ok:false,code:0,tls:tls.kind,cert:tls.cert};}
  if(!wafHop(g,q,ctx))return{...fin(403,'blocked by WAF'),waf:1};
  rule=matchRule(g,l,q.path);
  if(!rule){ctx.hops.push({node:g.id,t:'No routing rule matches '+q.path,d:'Listener '+l.name+' has no rule covering this path.',s:'fail',fix:'Add a path rule such as /* that points to a backend pool.'});return fin(404,'no rule');}
  pool=g.pools.find(p=>p.id===rule.poolId);
  if(!pool){ctx.hops.push({node:g.id,t:'Rule points to a missing pool',d:'Rule '+rule.path+' has no backend pool.',s:'fail',fix:'Edit the rule and choose a pool.'});return fin(502,'no pool');}
  const hs=poolHealth(g,pool),good=hs.filter(h=>h.status==='Healthy');
  if(!good.length){ctx.hops.push({node:g.id,t:'502 Bad Gateway: no healthy backends in '+pool.name,d:hs.length?hs.map(h=>h.name+': '+h.reason).join(' | '):'The pool has no targets.',s:'fail',fix:hs.length?((hs.find(h=>h.fix)||{}).fix||'Fix the probe failure shown for each backend; the gateway only forwards to Healthy targets.'):'Add a VM or function to '+pool.name+'.'});return fin(502,'no healthy backends');}
  const i=(S.rr[pool.id]||0)%good.length;S.rr[pool.id]=(i+1)%1e6;const h=good[i];be=h.name;
  ctx.hops.push({node:g.id,t:'Rule '+rule.path+' → '+pool.name,d:good.length+' of '+hs.length+' backends healthy. Round robin picked '+be+'.',s:'ok'});
  if(h.t.type==='fn'){const fn=get('functions',h.t.id);const r=fnInvoke(fn,{path:q.path,via:g.name},{log:ctx.log,depth:0});
    ctx.hops.push(...r.hops);return{...fin(r.code,'from '+be),body:r.body};}
  const m=get('vms',h.t.id);
  if(!connect(gwEp(g),vmEp(m),+pool.port,ctx))return fin(504,'backend unreachable');
  res=vmResp(m,q.path,pool.port);
  ctx.hops.push({node:m.id,t:'App on '+m.name,d:res.why+'.',s:res.code&&res.code<400?'ok':'fail',fix:res.refused?'The probe checks port '+pool.probe.port+' but traffic goes to backend port '+pool.port+'. Edit the pool so both use '+m.port+'.':res.fix});
  return fin(res.code||(res.refused?502:504),res.why);}

/* ---- RBAC ---- */
const actMatch=(p,a)=>new RegExp('^'+p.split('*').map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$','i').test(a);
const ACTIONS=[
 ['Microsoft.Storage/storageAccounts/read','View storage account settings'],['Microsoft.Storage/storageAccounts/write','Change storage account settings'],['Microsoft.Storage/storageAccounts/listKeys/action','List storage access keys'],
 [BLOB+'read','Read / list blobs (data)',1],[BLOB+'write','Write blobs (data)',1],[BLOB+'delete','Delete blobs (data)',1],
 ['Microsoft.Compute/virtualMachines/read','View VMs'],['Microsoft.Compute/virtualMachines/start/action','Start VM'],['Microsoft.Compute/virtualMachines/deallocate/action','Stop (deallocate) VM'],['Microsoft.Compute/virtualMachines/write','Create or change VM'],['Microsoft.Compute/virtualMachines/delete','Delete VM'],
 ['Microsoft.Network/networkSecurityGroups/write','Change NSG rules'],['Microsoft.Network/virtualNetworks/read','View VNets'],['Microsoft.Web/sites/write','Change function apps'],['Microsoft.Authorization/roleAssignments/write','Grant access to others'],['Microsoft.Resources/subscriptions/resourceGroups/delete','Delete resource group']];
const isData=a=>a.includes('/blobs/');
function builtinRoles(){const r=(id,name,desc,actions,notActions=[],dataActions=[])=>({id,name,desc,builtin:true,actions,notActions,dataActions,notDataActions:[]});return[
 r('role_owner','Owner','Full control, including granting access. Does not include blob data actions.',['*']),
 r('role_contrib','Contributor','Manage everything except access. Does not include blob data actions.',['*'],['Microsoft.Authorization/*/write','Microsoft.Authorization/*/delete']),
 r('role_reader','Reader','View resources, change nothing. Cannot read blob contents.',['*/read']),
 r('role_uaa','User Access Administrator','Manage who has access.',['*/read','Microsoft.Authorization/*']),
 r('role_sbdr','Storage Blob Data Reader','Read and list blobs.',['Microsoft.Storage/storageAccounts/blobServices/containers/read'],[],[BLOB+'read']),
 r('role_sbdc','Storage Blob Data Contributor','Read, write and delete blobs.',['Microsoft.Storage/storageAccounts/blobServices/containers/*'],[],[BLOB+'read',BLOB+'write',BLOB+'delete']),
 r('role_vmc','Virtual Machine Contributor','Manage VMs, but not the network or storage they use.',['Microsoft.Compute/virtualMachines/*','Microsoft.Compute/disks/*','Microsoft.Network/virtualNetworks/read']),
 r('role_nc','Network Contributor','Manage networks, NSGs and routes.',['Microsoft.Network/*'])];}
const principals=()=>[...S.users.map(u=>({id:u.id,name:u.name,kind:'User'})),...S.identities.map(u=>({id:u.id,name:u.name,kind:'Managed identity'}))];
const scopeName=a=>a.scopeType==='sub'?'Subscription':a.scopeType==='rg'?'Resource group '+nameOf(a.scopeId):nameOf(a.scopeId);
/* scope: {type:'sub'|'rg'|'res', id} */
function covers(a,sc){if(a.scopeType==='sub')return true;if(a.scopeType==='rg'){if(sc.type==='rg')return a.scopeId===sc.id;if(sc.type==='res'){const f=find(sc.id);return!!f&&f.r.rgId===a.scopeId;}return false;}return sc.type==='res'&&a.scopeId===sc.id;}
function checkAccess(pid,action,sc){const steps=[];let win=null;const data=isData(action);
  for(const a of S.assignments.filter(a=>a.principalId===pid)){const role=get('roles',a.roleId);if(!role)continue;
    const label=role.name+' at '+scopeName(a);
    if(!covers(a,sc)){steps.push({ok:false,t:label,d:'Skipped: this scope does not include the resource.'});continue;}
    const yes=data?role.dataActions:role.actions,no=data?role.notDataActions:role.notActions;
    const hit=yes.find(p=>actMatch(p,action)),ex=no.find(p=>actMatch(p,action));
    if(hit&&!ex){steps.push({ok:true,t:label,d:(data?'DataActions':'Actions')+' pattern "'+hit+'" matches.'});win=win||{a,role};}
    else steps.push({ok:false,t:label,d:ex?'Matched, but removed by '+(data?'NotDataActions':'NotActions')+' "'+ex+'".':data&&role.actions.includes('*')?'Covers management actions only. Reading or writing blob contents needs a data role such as Storage Blob Data Reader.':'This role does not include the action.'});}
  if(!steps.length)steps.push({ok:false,t:'No role assignments',d:'This principal has no roles anywhere. Azure denies by default.'});
  return{allow:!!win,win,steps};}

/* ---- Storage ---- */
function storageOp(q,ctx){const a=q.acct,p=q.principalId?find(q.principalId):null,who=q.principalId?(p?p.r.name:'(deleted identity)'):'anonymous';
  const opn={read:'GetBlob',list:'ListBlobs',write:'PutBlob',delete:'DeleteBlob'}[q.op];
  const fin=(code,text,d,fix)=>{const ok=code<400;ctx.hops.push({node:a.id,t:'Storage '+a.name+': HTTP '+code+' '+text,d,s:ok?'ok':'fail',fix});
    if(ctx.log)log(T_ST,{level:code>=500?'ERROR':code>=400?'WARN':'INFO',account:a.name,container:q.container||'-',blob:q.blob||'-',operation:opn,status:code,statusText:text,principal:who,auth:q.principalId?'OAuth':'Anonymous',client:q.net.ip,message:opn+' '+(q.container||'')+'/'+(q.blob||'')+' by '+who+': '+code+' '+text});return{ok,code,text,d};};
  if(a.netDefault==='Deny'){const sn=q.net.subnetId&&a.allowedSubnets.includes(q.net.subnetId)?get('subnets',q.net.subnetId):null;
    if(!sn)return fin(403,'AuthorizationFailure','The storage firewall only accepts selected networks, and this request came from '+(q.net.subnetId?nameOf(q.net.subnetId):q.net.ip)+'.','Allow the source subnet (with its Microsoft.Storage service endpoint on) in the '+a.name+' firewall settings.');
    ctx.hops.push({node:a.id,t:'Storage firewall on '+a.name,d:sn.name+' is on the allowed list.',s:'ok'});}
  const c=a.containers.find(c=>c.name===q.container);
  if(!q.principalId){
    if(!a.allowAnon)return fin(409,'PublicAccessNotPermitted','Anonymous access is turned off for the whole account, so container settings do not matter.','This is the secure setting. Sign in with an identity that has a Storage Blob Data role.');
    if(!c||c.access==='Private')return fin(404,'ResourceNotFound','Anonymous request to a private or missing container. Azure hides whether it exists.','Use an identity with a data role, or set the container access level to Blob if the content is truly public.');
    if(q.op==='write'||q.op==='delete')return fin(401,'NoAuthenticationInformation','Anonymous callers can never write or delete blobs.','Use an identity with Storage Blob Data Contributor.');
    if(q.op==='list'&&c.access!=='Container')return fin(404,'ResourceNotFound','Access level Blob lets anyone read a blob by exact name but not list the container.','Set the level to Container only if listing should be public.');
    ctx.hops.push({node:a.id,t:'Anonymous access allowed',d:'Container '+c.name+' has access level '+c.access+'.',s:'info'});
  }else{const act=BLOB+(q.op==='list'?'read':q.op),e=p?checkAccess(q.principalId,act,{type:'res',id:a.id}):{allow:false};
    if(!e.allow)return fin(403,'AuthorizationPermissionMismatch',who+' has no role granting '+act.split('/').pop()+' on blobs in '+a.name+'.','Assign '+(q.op==='read'||q.op==='list'?'Storage Blob Data Reader':'Storage Blob Data Contributor')+' to '+who+', scoped to '+a.name+'.');
    ctx.hops.push({node:a.id,t:'RBAC check: Allow',d:who+' has '+e.win.role.name+' at '+scopeName(e.win.a)+'.',s:'ok'});}
  if(!c)return fin(404,'ContainerNotFound','There is no container named "'+q.container+'".','Create the container on the Storage page.');
  if(q.op==='list')return{...fin(200,'OK',c.blobs.length+' blob(s) in '+c.name+'.'),body:c.blobs.map(b=>b.name)};
  const b=c.blobs.find(b=>b.name===q.blob);
  if(q.op==='write'){const n={name:q.blob||'sim-'+rnd(1000,9999)+'.txt',content:q.content||'Written by the simulator',modified:now()};n.size=n.content.length;if(b)Object.assign(b,n);else c.blobs.push(n);q.blob=n.name;
    const r=fin(201,'Created','Blob '+n.name+' written to '+c.name+'.');blobTrigger(a,c,n,ctx);return{...r,body:n.name};}
  if(!b)return fin(404,'BlobNotFound','No blob named "'+(q.blob||'')+'" in '+c.name+'.','Check the blob name; names are case-sensitive.');
  if(q.op==='delete'){c.blobs.splice(c.blobs.indexOf(b),1);return fin(202,'Accepted','Blob '+b.name+' deleted.');}
  return{...fin(200,'OK','Returned '+b.name+' ('+b.size+' bytes).'),body:b.content};}
function blobTrigger(a,c,b,ctx){for(const fn of S.functions.filter(f=>f.trigger==='Blob'&&f.status==='Running'&&f.storageId===a.id&&f.container===c.name)){
  if((ctx.depth||0)>=2){log(T_FN,{level:'ERROR',function:fn.name,message:'Stopped a recursive trigger: this function writes to the container that triggers it. In real Azure this loop would run up a bill.'});continue;}
  fnInvoke(fn,{blob:b.name,container:c.name},{log:true,depth:(ctx.depth||0)+1});}}

/* ---- Functions ---- */
const BEHAV={hello:'Hello API',write:'Write Blob to Storage',read:'Read Blob',slow:'Slow/Error Function'};
function fnNet(fn){const sn=get('subnets',fn.subnetId);return sn&&sn.serviceEndpoint?{ip:fnIp(fn),subnetId:sn.id}:{ip:fn.outIp,subnetId:null};}
const fnIp=fn=>{const sn=get('subnets',fn.subnetId);if(!sn)return fn.outIp;const c=cidr(sn.cidr);return int2ip(c.base+Math.max(4,c.size-6));};
function fnInvoke(fn,payload,o){const id=crypto.randomUUID?crypto.randomUUID():uid('inv'),lines=[],hops=[];
  const L=(level,message,x)=>{lines.push({level,message});if(o.log)log(T_FN,{level,function:fn.name,invocationId:id,...x,message});};
  const fin=(code,body,ms)=>{L(code>=400?'ERROR':'INFO','Executed '+fn.name+' ('+(code>=400?'Failed':'Succeeded')+', Duration='+ms+'ms)',{status:code,durationMs:ms});
    const hop={node:fn.id,t:'Function '+fn.name+': HTTP '+code,d:typeof body==='string'?body:JSON.stringify(body),s:code<400?'ok':'fail',fix:code<400?'':fix||'Check FunctionAppLogs for '+fn.name+'.'};
    return{ok:code<400,code,body,ms,lines,hops:[...hops,hop],id};};
  let fix='';
  if(fn.status!=='Running'){fix='Start '+fn.name+'.';if(o.log)log(T_FN,{level:'ERROR',function:fn.name,status:403,message:'Function app is stopped'});return{ok:false,code:403,body:'Function app is stopped',ms:0,lines:[{level:'ERROR',message:'Function app is stopped'}],hops:[{node:fn.id,t:'Function '+fn.name+' is stopped',d:'Azure returns 403 Site Disabled for stopped apps.',s:'fail',fix}],id};}
  L('INFO','Executing '+fn.name+' (Trigger='+fn.trigger+', Runtime='+fn.runtime+')');
  if(fn.behavior==='hello')return fin(200,{message:'Hello, '+((payload&&payload.name)||'world')+'!',function:fn.name},rnd(6,45));
  if(fn.behavior==='slow'){if(payload&&payload.mode==='ok')return fin(200,{message:'Finished slowly'},rnd(4000,9000));L('WARN','Dependency call is taking longer than 5000 ms');fix='This template fails on purpose. Send {"mode":"ok"} to see a slow success instead.';L('ERROR','System.TimeoutException: upstream dependency did not respond');return fin(500,'Unhandled exception: TimeoutException',rnd(5000,9500));}
  const a=get('storage',fn.storageId);
  if(!a){fix='Edit the function and choose a storage account.';L('ERROR','No storage account configured');return fin(500,'Storage account not configured',rnd(5,20));}
  if(!get('identities',fn.identityId)){fix='Edit '+fn.name+' and attach a managed identity.';L('ERROR','ManagedIdentityCredential authentication failed: no identity assigned');return fin(500,'No managed identity assigned to '+fn.name,rnd(20,60));}
  let blob=(payload&&payload.blob)||'';
  const ct=a.containers.find(c=>c.name===fn.container);
  if(fn.behavior==='write')blob='output-'+now().toString(36)+rnd(10,99)+'.json';else if(!blob&&ct&&ct.blobs[0])blob=ct.blobs[0].name;
  L('INFO',(fn.behavior==='write'?'Writing ':'Reading ')+a.name+'/'+fn.container+'/'+(blob||'(none)')+' as '+nameOf(fn.identityId));
  hops.push({node:fn.id,t:'Function '+fn.name+' runs',d:BEHAV[fn.behavior]+' as '+nameOf(fn.identityId)+'.',s:'ok'});
  const c2={log:o.log,hops,depth:o.depth||0};
  const r=storageOp({acct:a,container:fn.container,blob,op:fn.behavior,principalId:fn.identityId,net:fnNet(fn),content:JSON.stringify(payload||{})},c2);
  if(!r.ok){fix=hops[hops.length-1].fix;L('ERROR','Azure.RequestFailedException: '+r.text+'. '+r.d,{storageStatus:r.code});return fin(500,'Storage returned '+r.code+' '+r.text,rnd(40,160));}
  return fin(200,fn.behavior==='write'?{written:a.name+'/'+fn.container+'/'+blob}:{blob,content:r.body},rnd(25,140));}

/* ---- Traffic trace ---- */
function runTrace(q,o={}){
  const ctx={log:o.log!==false,hops:[]},H=ctx.hops;let code=0,backend=null;
  let extra={};const done=ok=>({ok:!!ok,code,hops:H,backend,q:{...q},ts:now(),...extra});
  const [st,sid]=q.src.split(':'),[dt,did]=q.dst.split(':');let s=null,pubIp=q.srcIp||DEF_CLIENT;
  const src=st==='vm'?get('vms',sid):st==='fn'?get('functions',sid):null;
  if(st!=='internet'&&!src){H.push({node:'internet',t:'Source no longer exists',d:'Pick another source.',s:'fail',fix:'The source was deleted.'});return done(false);}
  if(st==='internet')H.push({node:'internet',t:'Internet client '+pubIp,d:'Sends the request.',s:'ok'});
  else{if(src.status!=='Running'){H.push({node:src.id,t:src.name+' is '+src.status,d:'A stopped resource cannot send traffic.',s:'fail',fix:'Start '+src.name+'.'});return done(false);}
    H.push({node:src.id,t:'Source '+src.name,d:st==='vm'?'Sends from private IP '+src.ip+'.':src.subnetId?'Private traffic leaves through VNet integration in '+nameOf(src.subnetId)+' as '+fnIp(src)+'.':'No VNet integration; leaves from public address '+src.outIp+'.',s:'ok'});
    if(st==='vm')s=vmEp(src);else if(src.subnetId)s={id:null,name:src.name,ip:fnIp(src),subnet:get('subnets',src.subnetId)};}
  /* reach a public destination; returns {ip,subnetId} or null */
  const toPublic=(ip,port)=>{if(st==='internet')return{ip:pubIp,subnetId:null};if(st==='fn')return inC(ip,STORAGE_CIDR)?fnNet(src):{ip:src.outIp,subnetId:null};return outbound(s,ip,port,ctx);};
  const toPrivate=(d,port)=>{
    if(!s){H.push({node:st==='internet'?'internet':src.id,t:d.ip+' is a private address',d:st==='internet'?'Private IPs cannot be reached from the Internet.':src.name+' has no VNet integration, so it cannot reach private IPs.',s:'fail',fix:st==='internet'?'Give '+d.name+' a public IP, or publish it behind an Application Gateway.':'Edit '+src.name+' and choose a VNet integration subnet.'});return false;}
    return connect(s,d,port,ctx);};
  const dst=dt==='gw'?get('appgws',did):dt==='vm'||dt==='vmpub'?get('vms',did):dt==='st'?get('storage',did):dt==='fn'?get('functions',did):null;
  if(dt!=='ext'&&!dst){H.push({node:'internet',t:'Destination no longer exists',d:'Pick another destination.',s:'fail',fix:'The destination was deleted.'});return done(false);}
  const port=+q.port||80,path=q.path||'/';
  if(dt==='ext'){const r=toPublic(q.extIp||'1.1.1.1',port);if(r){code=200;H.push({node:'internet',t:'Reached '+(q.extIp||'1.1.1.1')+':'+port,d:'The remote server sees source IP '+r.ip+'.',s:'ok'});}return done(r);}
  if(dt==='vm'||dt==='vmpub'){const d=vmEp(dst);
    if(dt==='vmpub'){const pip=get('pips',dst.pipId);if(!pip){H.push({node:dst.id,t:dst.name+' has no public IP',d:'Nothing to connect to from the Internet.',s:'fail',fix:'Edit '+dst.name+' and add a public IP, or publish it through an Application Gateway.'});return done(false);}
      const r=toPublic(pip.ip,port);if(!r)return done(false);
      H.push({node:dst.id,t:'Public IP '+pip.ip,d:'Azure translates it to private IP '+dst.ip+'.',s:'ok'});
      if(!inboundPublic(r.ip,d,port,ctx,true))return done(false);
    }else if(!toPrivate(d,port))return done(false);
    const a=vmResp(dst,path,port);code=a.tcp?0:a.code;H.push({node:dst.id,t:'App on '+dst.name+(a.code&&!a.tcp?': HTTP '+a.code:''),d:a.why+'.',s:a.code&&a.code<400?'ok':'fail',fix:a.fix});return done(a.code&&a.code<400);}
  if(dt==='gw'){const d=gwEp(dst);let cip;
    if(dst.frontend==='public'){const pip=get('pips',dst.pipId);
      if(!pip){H.push({node:dst.id,t:dst.name+' has no public IP',d:'The public frontend is missing its address.',s:'fail',fix:'Edit the gateway and choose a public IP.'});return done(false);}
      const r=toPublic(pip.ip,port);if(!r)return done(false);cip=r.ip;if(!inboundPublic(cip,d,port,ctx,false))return done(false);}
    else{if(!toPrivate(d,port))return done(false);cip=s.ip;}
    const r=gwRequest(dst,{port,path,method:q.method||'GET',ip:cip,scheme:q.scheme,host:q.host},ctx);code=r.code;extra={body:r.body,ssl:r.ssl,waf:r.waf,tls:r.tls,cert:r.cert};backend=r.backend;return done(r.ok);}
  if(dt==='st'){const r=toPublic(dst.ip,443);if(!r)return done(false);
    const pid=q.auth==='anon'?null:st==='internet'?(q.auth==='identity'?null:q.auth):src.identityId;
    if(q.auth==='identity'&&st!=='internet'&&!pid){H.push({node:src.id,t:'No managed identity on '+src.name,d:'There is no credential to sign the request with.',s:'fail',fix:'Edit '+src.name+' and attach a managed identity that has a Storage Blob Data role.'});code=401;return done(false);}
    const x=storageOp({acct:dst,container:q.container,blob:q.blob,op:q.op||'read',principalId:pid,net:r},ctx);code=x.code;return done(x.ok);}
  if(dt==='fn'){const r=toPublic('20.50.0.10',443);if(!r)return done(false);
    if(dst.trigger==='Blob'){code=404;H.push({node:dst.id,t:dst.name+' has no HTTP endpoint',d:'It only runs when a blob arrives.',s:'fail',fix:'Upload a blob to its container, or change the trigger to HTTP.'});return done(false);}
    if(dst.trigger==='AppGW'){code=403;H.push({node:dst.id,t:'403: access restriction on '+dst.name,d:'This function only accepts calls that arrive through an Application Gateway.',s:'fail',fix:'Send the request to the gateway instead, or change the trigger to HTTP.'});return done(false);}
    const x=fnInvoke(dst,{path},{log:ctx.log,depth:0});H.push(...x.hops);code=x.code;return done(x.ok);}
  return done(false);}

/* ---- Presets ---- */
function blank(){const s={v:1,preset:'empty',logs:[],rr:{}};COLL.forEach(c=>s[c]=[]);s.roles=builtinRoles();s.rgs=[{id:'rg_lab',name:'rg-lab'}];s.users=[{id:'u_you',name:'trainee@contoso.com'}];s.assignments=[{id:'ra_you',principalId:'u_you',roleId:'role_owner',scopeType:'sub',scopeId:''}];return s;}
const rule=(name,dir,prio,access,proto,port,src,dst='*')=>({id:uid('r'),name,dir,prio,access,proto,port,src,dst});
const mkVm=(id,name,rgId,subnetId,ip,port,x)=>({id,name,rgId,subnetId,nsgId:'',size:'Standard_B2s',ip,pipId:'',port,healthPath:'/health',app:'ok',status:'Running',identityId:'',ipForward:false,zone:'',...x});
const mkBlob=(name,content)=>({name,content,size:content.length,modified:Date.now()-rnd(1,72)*36e5});
function full(){const s=blank();s.preset='full';
  s.rgs=[{id:'rg_net',name:'rg-shared-network'},{id:'rg_web',name:'rg-prod-web'},{id:'rg_data',name:'rg-prod-data'}];
  s.vnets=[{id:'v_web',name:'vnet-prod-web',cidr:'10.10.0.0/16',rgId:'rg_net',region:'East US'},{id:'v_data',name:'vnet-prod-data',cidr:'10.20.0.0/16',rgId:'rg_net',region:'East US'}];
  s.subnets=[{id:'s_gw',vnetId:'v_web',name:'snet-appgw',cidr:'10.10.0.0/24',routeTableId:'',nsgId:'n_gw',natId:'',serviceEndpoint:false},
   {id:'s_web',vnetId:'v_web',name:'snet-web',cidr:'10.10.1.0/24',routeTableId:'rt_web',nsgId:'n_web',natId:'nat_web',serviceEndpoint:true},
   {id:'s_fn',vnetId:'v_web',name:'snet-functions',cidr:'10.10.2.0/24',routeTableId:'',nsgId:'',natId:'',serviceEndpoint:true},
   {id:'s_db',vnetId:'v_data',name:'snet-db',cidr:'10.20.1.0/24',routeTableId:'',nsgId:'n_db',natId:'',serviceEndpoint:false}];
  s.routeTables=[{id:'rt_web',name:'rt-web',rgId:'rg_net',routes:[{id:uid('rt'),name:'to-data-via-hub',prefix:'10.20.0.0/16',hop:'VirtualWANHub',hopIp:''},{id:uid('rt'),name:'default-internet',prefix:'0.0.0.0/0',hop:'Internet',hopIp:''}]}];
  s.nsgs=[{id:'n_gw',name:'nsg-appgw',rgId:'rg_net',rules:[rule('Allow-HTTP','Inbound',100,'Allow','TCP','80,443','Internet'),rule('Allow-GatewayManager','Inbound',110,'Allow','TCP','65200-65535','GatewayManager')]},
   {id:'n_web',name:'nsg-web',rgId:'rg_net',rules:[rule('Allow-AppGw-8080','Inbound',200,'Allow','TCP','8080','10.10.0.0/24')]},
   {id:'n_db',name:'nsg-db',rgId:'rg_net',rules:[rule('Allow-Web-SQL','Inbound',100,'Allow','TCP','1433','10.10.1.0/24'),rule('Deny-Other-VNet','Inbound',200,'Deny','Any','*','VirtualNetwork')]}];
  s.pips=[{id:'p_gw',name:'pip-agw-prod',rgId:'rg_net',ip:'20.51.10.4'},{id:'p_nat',name:'pip-nat-web',rgId:'rg_net',ip:'20.51.10.9'}];
  s.natgws=[{id:'nat_web',name:'nat-web',rgId:'rg_net',pipId:'p_nat'}];
  s.hubs=[{id:'h_1',name:'vhub-eastus',cidr:'10.100.0.0/23',rgId:'rg_net',connections:[{id:'c_web',vnetId:'v_web',propagate:true},{id:'c_data',vnetId:'v_data',propagate:true}],routes:[]}];
  s.identities=[{id:'mi_web',name:'id-web-vms',rgId:'rg_web'},{id:'mi_fn',name:'id-func-upload',rgId:'rg_web'}];
  s.vms=[mkVm('vm_1','vm-web-01','rg_web','s_web','10.10.1.4',8080,{identityId:'mi_web',zone:'1'}),mkVm('vm_2','vm-web-02','rg_web','s_web','10.10.1.5',8080,{identityId:'mi_web',size:'Standard_D2s_v5',zone:'2'}),mkVm('vm_db','vm-db-01','rg_data','s_db','10.20.1.4',1433,{size:'Standard_D2s_v5'})];
  s.storage=[{id:'st_1',name:'stprodassets',rgId:'rg_data',ip:'20.60.14.20',allowAnon:true,netDefault:'Allow',allowedSubnets:[],containers:[{id:'ct_a',name:'public-assets',access:'Blob',blobs:[mkBlob('logo.svg','<svg/>'),mkBlob('site.css','body{margin:0}')]},{id:'ct_u',name:'uploads',access:'Private',blobs:[mkBlob('invoice-1001.json','{"invoice":1001,"total":249.5}')]}]}];
  s.functions=[{id:'f_api',name:'func-api',rgId:'rg_web',runtime:'Node.js 22',identityId:'',trigger:'AppGW',behavior:'hello',status:'Running',storageId:'',container:'',subnetId:'',outIp:'20.50.0.21'},
   {id:'f_up',name:'func-upload',rgId:'rg_web',runtime:'Python 3.12',identityId:'mi_fn',trigger:'HTTP',behavior:'write',status:'Running',storageId:'st_1',container:'uploads',subnetId:'s_fn',outIp:'20.50.0.22'}];
  s.appgws=[{id:'g_1',name:'agw-prod',rgId:'rg_net',subnetId:'s_gw',ip:'10.10.0.4',frontend:'public',pipId:'p_gw',status:'Running',listeners:[{id:'l_80',name:'http-80',proto:'HTTP',port:80},{id:'l_443',name:'https-443',proto:'HTTPS',port:443,certId:'kv_1'}],
    pools:[{id:'bp_web',name:'pool-web',port:8080,targets:[{type:'vm',id:'vm_1'},{type:'vm',id:'vm_2'}],probe:{path:'/health',port:8080,status:200}},{id:'bp_api',name:'pool-api',port:443,targets:[{type:'fn',id:'f_api'}],probe:{path:'/health',port:443,status:200}}],
    rules:[{id:'ru_api',listenerId:'l_80',path:'/api/*',poolId:'bp_api'},{id:'ru_all',listenerId:'l_80',path:'/*',poolId:'bp_web'},{id:'ru_api2',listenerId:'l_443',path:'/api/*',poolId:'bp_api'},{id:'ru_all2',listenerId:'l_443',path:'/*',poolId:'bp_web'}]}];
  s.dnsZones=[{id:'z_1',name:'company.local',rgId:'rg_net',records:[{id:'dr_app',name:'app',type:'ALIAS',val:'p_gw',ttl:60},{id:'dr_web',name:'web',type:'CNAME',val:'pip-agw-prod.'+PIP_DOMAIN,ttl:300},{id:'dr_top',name:'@',type:'ALIAS',val:'p_gw',ttl:60}]}];
  s.wafs=[{id:'w_1',name:'waf-edge',rgId:'rg_net',type:'waf',on:true,at:['g_1'],rules:[{kind:'path',val:'/admin',act:'block'},{kind:'rate',val:2000,act:'block'}]}];
  s.certs=[certObj({id:'kv_1',name:'wildcard-company-local',rgId:'rg_net'})];
  s.users.push({id:'u_alice',name:'alice@contoso.com'},{id:'u_bob',name:'bob@contoso.com'});
  const ra=(p,r,t,i)=>({id:uid('ra'),principalId:p,roleId:r,scopeType:t,scopeId:i});
  s.assignments.push(ra('u_alice','role_contrib','sub',''),ra('u_bob','role_reader','rg','rg_web'),ra('mi_web','role_sbdr','res','st_1'),ra('mi_fn','role_sbdc','res','st_1'));
  return s;}
function broken(){const s=full();s.preset='broken';
  s.nsgs[1].rules.unshift(rule('Temp-Block-8080','Inbound',100,'Deny','TCP','8080','VirtualNetwork'));
  s.routeTables[0].routes[0]={id:uid('rt'),name:'old-datacenter-route',prefix:'10.20.0.0/16',hop:'None',hopIp:''};
  s.assignments.find(a=>a.principalId==='mi_fn').roleId='role_sbdr';return s;}
function seed(){if(!S.appgws.length){return;}
  const T=Date.now(),g=S.appgws[0],paths=['/','/products','/orders/1042','/login','/api/status','/images/hero.png'];
  const cl=['198.51.100.23','203.0.113.50','192.0.2.77','198.51.100.140'];
  const bad=S.preset==='broken',vm=S.vms[0];
  for(let i=0;i<34;i++){clock=T-(56-i*1.6)*6e4;
    if(!bad&&i===12){vm.app='error-500';runProbes(g);}if(!bad&&i===16){clock+=2e3;vm.app='ok';runProbes(g);}
    if(i%8===0)runProbes(g);
    runTrace({src:'internet',srcIp:cl[i%4],dst:'gw:'+g.id,port:80,path:paths[i%6],method:i%5===3?'POST':'GET'});
    if(i%6===2)runTrace({src:'vm:vm_1',dst:'vm:vm_db',port:1433,path:'/'});
    if(i%9===4)runTrace({src:'internet',srcIp:'198.51.100.99',dst:'gw:'+g.id,port:[22,3389,23,445][i%4],path:'/'});
    if(i%10===5)runTrace({src:'fn:f_up',dst:'st:st_1',container:'uploads',blob:'invoice-1001.json',op:'read',auth:'identity'});
    if(i%11===7)runTrace({src:'internet',srcIp:cl[2],dst:'st:st_1',container:'uploads',blob:'invoice-1001.json',op:'read',auth:'anon'});
    if((i===9||i===26)&&S.functions[1])fnInvoke(S.functions[1],{order:1000+i},{log:true});
  }
  clock=null;S.logs.sort((a,b)=>a.ts-b.ts);S.rr={};}
function load(preset){S=preset==='full'?full():preset==='broken'?broken():blank();seed();clock=null;}
/* Accept only well-formed state; drop dangling references. */
function normalize(o){if(!o||typeof o!=='object'||!Array.isArray(o.vnets)||!Array.isArray(o.subnets)||!Array.isArray(o.vms))throw Error('This file is not an Azure simulator export.');
  const b=blank(),s={v:1,preset:String(o.preset||'custom'),arch:typeof o.arch==='string'?o.arch:'',rr:{},logs:Array.isArray(o.logs)?o.logs.filter(l=>l&&typeof l==='object'&&TABLES.includes(l.table)&&isFinite(l.ts)).slice(-1500):[]};
  for(const c of COLL){s[c]=(Array.isArray(o[c])?o[c]:b[c]).filter(x=>x&&typeof x==='object'&&typeof x.id==='string'&&typeof x.name==='string'||c==='assignments'&&x&&typeof x.id==='string');}
  s.logs.forEach((l,i)=>{l.id='i'+i;});
  const has=(c,id)=>s[c].some(x=>x.id===id),chk=(x,k,c)=>{if(!has(c,x[k]))x[k]='';};
  const A=(x,k)=>{x[k]=Array.isArray(x[k])?x[k].filter(y=>y&&typeof y==='object'):[];};
  s.vnets=s.vnets.filter(v=>cidr(v.cidr));s.subnets=s.subnets.filter(x=>has('vnets',x.vnetId)&&cidr(x.cidr));
  s.subnets.forEach(x=>{chk(x,'routeTableId','routeTables');chk(x,'nsgId','nsgs');chk(x,'natId','natgws');});
  s.routeTables.forEach(t=>{A(t,'routes');t.routes=t.routes.filter(r=>cidr(r.prefix));});
  s.nsgs.forEach(n=>{A(n,'rules');n.rules=n.rules.filter(r=>validPort(r.port)&&validAddr(r.src)&&validAddr(r.dst));});
  s.natgws.forEach(x=>chk(x,'pipId','pips'));
  s.vms=s.vms.filter(m=>has('subnets',m.subnetId)&&ip2int(m.ip)!==null);s.vms.forEach(m=>{chk(m,'nsgId','nsgs');chk(m,'pipId','pips');chk(m,'identityId','identities');});
  s.storage.forEach(a=>{A(a,'containers');a.containers.forEach(c=>A(c,'blobs'));a.allowedSubnets=(Array.isArray(a.allowedSubnets)?a.allowedSubnets:[]).filter(i=>has('subnets',i));});
  s.functions.forEach(f=>{chk(f,'identityId','identities');chk(f,'storageId','storage');chk(f,'subnetId','subnets');});
  s.appgws=s.appgws.filter(g=>has('subnets',g.subnetId)&&ip2int(g.ip)!==null);s.appgws.forEach(g=>{chk(g,'pipId','pips');['listeners','pools','rules'].forEach(k=>A(g,k));g.pools=g.pools.filter(p=>p.probe&&typeof p.probe==='object');g.pools.forEach(p=>{A(p,'targets');p.targets=p.targets.filter(t=>has(t.type==='fn'?'functions':'vms',t.id));});});
  s.peerings=s.peerings.filter(p=>has('vnets',p.aId)&&has('vnets',p.bId));
  s.hubs.forEach(h=>{A(h,'connections');A(h,'routes');h.connections=h.connections.filter(c=>has('vnets',c.vnetId));h.routes=h.routes.filter(r=>cidr(r.prefix)&&h.connections.some(c=>c.id===r.connId));});
  s.vms.forEach(m=>{m.zone=['1','2','3'].includes(m.zone)?m.zone:'';if(m.page&&typeof m.page!=='object')delete m.page;});
  cleanCerts(s,has,!Array.isArray(o.certs));cleanWeb(s,A,has);
  s.roles.forEach(r=>['actions','notActions','dataActions','notDataActions'].forEach(k=>{r[k]=Array.isArray(r[k])?r[k].map(String):[];}));
  s.assignments=s.assignments.filter(a=>(has('users',a.principalId)||has('identities',a.principalId))&&has('roles',a.roleId));
  return s;}
