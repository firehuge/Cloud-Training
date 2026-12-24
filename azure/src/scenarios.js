/* ============ SCENARIO LIBRARY ============
   Scenarios 7 to 25. Objectives (steps) may be met in any order: c is checked after every change, and st keeps it ticked once met.
   Labs 1 to 6 live in labs.js and run step by step. META adds the library details to them. */
const hit=(e,t,f)=>e.some(x=>x.t===t&&(!f||f(x)));
const LV=['Beginner','Intermediate','Senior Admin'];
const CATS=['Networking','Load Balancing & TLS','Security & IAM','Serverless & Storage','Outage Troubleshooting'];
const EXAMS={
 F:{c:'AZ-900',n:'Microsoft Azure Fundamentals',d:['Describe cloud concepts','Describe Azure architecture and services','Describe Azure management and governance']},
 A:{c:'AZ-104',n:'Microsoft Azure Administrator (associate)',d:['Manage Azure identities and governance','Implement and manage storage','Deploy and manage Azure compute resources','Implement and manage virtual networking','Monitor and maintain Azure resources']},
 N:{c:'AZ-700',n:'Azure Network Engineer (associate)',d:['Design and implement core networking infrastructure','Design, implement, and manage connectivity services','Design and implement application delivery services','Design and implement private access to Azure services','Design and implement Azure network security services']}};
/* 'A4' -> AZ-104, skill area 4 */
const exTag=t=>{const e=EXAMS[t[0]],n=+t[1];return{exam:e.c,name:e.n,n,domain:e.d[n-1]};};
const SVC_EXAM={overview:'F2 A4',browser:'F2 A5 N3',archs:'F1 F2 N2',labs:'F2 A5 N1',vnets:'F2 A4 N1',calc:'A4 N1',routes:'A4 N1',nat:'A4 N1',nsgs:'F2 A4 N5',hub:'F2 A4 N1 N2',dns:'F2 A4 N1',waf:'F2 N5',vms:'F2 A3',nics:'A3 A4',appgw:'N3',functions:'F2',storage:'F2 A2',rbac:'F2 A1',certs:'F2 N3',traffic:'A4 A5 N1',logs:'F3 A5',iac:'F3 A3'};
const META={
 l1:[0,'Networking','F2 A3 A4','<b>Request REQ-101.</b> A new team needs one public web server and has nothing in Azure yet. Build the network, open only the port they need, and prove that it works.'],
 l2:[0,'Load Balancing & TLS','F2 A5 N3','<b>Game day.</b> Your manager wants to know what customers see when a web server dies. Crash backends on purpose, watch the gateway react, and find the evidence in the logs.'],
 l3:[1,'Networking','F2 A4 N2','<b>Project HUB-7.</b> Two teams have separate VNets and now need to talk to each other. Connect them through a Virtual WAN hub and follow the routes.'],
 l4:[1,'Serverless & Storage','F2 A1 A2','<b>Request REQ-140.</b> An upload function must save files to storage without a password or key in its code. Give it an identity and the smallest role that works.'],
 l5:[1,'Outage Troubleshooting','A4 A5 N1','<b>Incident INC-2201.</b> Production broke after a late-night change. The site returns 502 and the app cannot reach its database. Find each cause and fix it.'],
 l6:[1,'Security & IAM','F2 A1 A2','<b>Audit finding AUD-9.</b> A review found customer data that anyone on the internet can read, and a contractor with far too much access. Close both gaps without breaking the app.']};

/* ---- helpers for starting states and objectives ---- */
const mk=(n,net,host,f)=>{const s=blank();s.rgs=[];webTier(s,{n,net,host});if(f)f(s);return s;};
const byNm=(c,n)=>S[c].find(x=>x.name===n);
const quiet=f=>{const l=S.logs,r=S.rr,w=S.webs;S.logs=[];S.rr={...r};try{return f();}finally{S.logs=l;S.rr=r;if(w!==undefined)S.webs=w;}};
const opens=(u,ip)=>quiet(()=>{try{return browse(u,{ip}).ok;}catch(e){return false;}});
const sees=(u,ip)=>quiet(()=>{try{return browse(u,{ip}).code;}catch(e){return'';}});
const flows=q=>quiet(()=>runTrace({path:'/',...q},{log:false}).ok);
const urlIs=(x,h)=>{try{const u=parseUrl(x.url);return u.host+(u.path==='/'?'':u.path)===h;}catch(e){return false;}};
const went=(e,h,f)=>hit(e,'browse',x=>urlIs(x,h)&&(!f||f(x)));
const nsgIn=(id,sip,port,vnet,dip='10.0.0.9')=>{const n=get('nsgs',id);return!n||evalNsg(n,'Inbound',{sip,dip,port,proto:'TCP'},vnet).allow;};
const lisOn=p=>S.appgws.flatMap(g=>g.listeners).find(l=>+l.port===p);
const healthy=()=>S.appgws.flatMap(g=>g.pools.flatMap(p=>poolHealth(g,p)));
const okHosts=()=>healthy().filter(h=>h.status==='Healthy').length;
const rolesOf=p=>S.assignments.filter(a=>a.principalId===p).map(a=>get('roles',a.roleId)).filter(Boolean);
const can=(p,op,st)=>checkAccess(p,BLOB+op,{type:'res',id:st}).allow;
const RG_ST='Microsoft.Storage/storageAccounts/delete';
const anon=(ac,c,b,op='read')=>quiet(()=>runTrace({src:'internet',dst:'st:'+ac,container:c,blob:b,op,auth:'anon'},{log:false}).code);

const SCN=[
{id:'l7',t:'The private server that cannot download patches',time:'10 min',lvl:0,cat:'Networking',ct:'F2 A4 N1',svc:'NAT gateway, public IP, subnets',
 story:'<b>Ticket INC-3107.</b> <code>vm-batch-01</code> has no public address, by policy. Its nightly patch download fails with a timeout. Get it out to the internet without letting the internet in.',
 load:()=>{const s=blank();s.rgs=[{id:'rg_ops',name:'rg-ops'}];s.vnets=[{id:'v_b',name:'vnet-batch',cidr:'10.30.0.0/16',rgId:'rg_ops',region:'East US'}];s.subnets=[{id:'s_b',vnetId:'v_b',name:'snet-private',cidr:'10.30.1.0/24',routeTableId:'',nsgId:'',natId:'',serviceEndpoint:false}];s.vms=[mkVm('vm_b','vm-batch-01','rg_ops','s_b','10.30.1.4',8080)];return s;},
 steps:[{t:'Reproduce it: send from vm-batch-01 to an Internet host',h:'In the Traffic Simulator choose vm-batch-01 as the source and Internet host as the destination. Read the hop that fails.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.q.src==='vm:vm_b'&&x.q.dst==='ext')},
  {t:'Create a NAT gateway with a public IP',h:'A NAT gateway lets private servers start connections to the internet. Nobody outside can start a connection to them.',go:'nat',c:()=>S.natgws.some(n=>get('pips',n.pipId))},
  {t:'Attach it to snet-private',h:'A NAT gateway does nothing until a subnet uses it. Edit the NAT gateway, or edit the subnet, and connect the two.',go:'nat',c:()=>{const s=get('subnets','s_b');return!!s&&!!get('natgws',s.natId);}},
  {t:'vm-batch-01 reaches the Internet and still has no public IP',h:'Send the same request again. The trace should show the NAT gateway changing the source address.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&x.q.src==='vm:vm_b'&&x.q.dst==='ext')&&!!get('vms','vm_b')&&!get('vms','vm_b').pipId}],
 w:'New Azure VNets have no default way out, so a private subnet needs a NAT gateway, a firewall or a load balancer for outbound traffic.'},

{id:'l8',t:'The Allow rule that is ignored',time:'10 min',lvl:0,cat:'Networking',ct:'F2 A4 N5',svc:'NSG priority, Application Gateway health',
 story:'<b>Ticket INC-3122.</b> The staff portal returns 502. A colleague already added an Allow rule for the gateway: "It is right there in <code>nsg-portal-web</code>, and it still does not work!" The block on port 8080 for the rest of 10.40.0.0/16 must stay.',
 load:()=>mk('portal','10.40','portal',s=>{const n=s.nsgs.find(x=>x.id==='n_web');n.rules.forEach(r=>{if(r.dir==='Inbound'&&r.access==='Allow')r.prio=300;});n.rules.unshift(rule('Block-Legacy-Range','Inbound',150,'Deny','TCP','8000-8999','10.40.0.0/16'));}),
 steps:[{t:'See the failure at https://portal.company.local/',h:'Open the address in the Web Browser. The gateway answers with 502, so the fault is behind it.',go:'browser',st:1,c:e=>went(e,'portal.company.local')},
  {t:'The gateway subnet can reach the web servers on 8080',h:'Azure reads NSG rules from the lowest number up and stops at the first match. Block-Legacy-Range (150) wins over the Allow rule (300). Give the Allow rule a number below 150, or move the Deny above 300.',go:'nsgs',c:()=>nsgIn(get('subnets','s_web').nsgId,'10.40.0.4',8080,'v_portal','10.40.1.4')},
  {t:'The rest of 10.40.0.0/16 is still blocked on 8080',h:'Do not delete Block-Legacy-Range. The default rule AllowVnetInBound would let every subnet in.',go:'nsgs',c:e=>!nsgIn(get('subnets','s_web').nsgId,'10.40.9.9',8080,'v_portal','10.40.1.4')&&okHosts()>0},
  {t:'The portal opens',h:'Reload https://portal.company.local/ in the Web Browser.',go:'browser',st:1,c:e=>went(e,'portal.company.local',x=>x.ok)}],
 w:'The lowest priority number wins, and evaluation stops there. The order of rules on the page or their age does not matter.'},

{id:'l9',t:'Two names, two broken DNS records',time:'10 min',lvl:0,cat:'Networking',ct:'F2 A4 N1',svc:'Azure DNS, alias records',
 story:'<b>Launch day.</b> The site works at <code>www.company.local</code>. Marketing printed <code>shop.company.local</code> on every poster, and that name does not exist. <code>pay.company.local</code> times out: it still points to a load balancer that was deleted last month.',
 load:()=>mk('shop','10.41','www',s=>{s.dnsZones[0].records.push({id:'dr_pay',name:'pay',type:'A',val:'20.51.99.9',ttl:3600});}),
 steps:[{t:'Open shop.company.local and pay.company.local and compare the errors',h:'One name has no record at all. The other has a record with a dead address. The browser errors are different.',go:'browser',st:1,c:e=>went(e,'shop.company.local')&&went(e,'pay.company.local')},
  {t:'shop.company.local leads to the gateway',h:'In DNS Zones add a record named shop. Choose type Alias and pick the public IP of the gateway.',go:'dns',c:()=>resolveHost('shop.company.local').dst==='gw:g_1'},
  {t:'pay.company.local leads to the gateway',h:'Edit the pay record. An A record keeps a fixed address, so it goes stale when the target is replaced. An alias follows the public IP resource.',go:'dns',c:()=>resolveHost('pay.company.local').dst==='gw:g_1'},
  {t:'Both sites open over HTTPS',h:'Open both addresses in the Web Browser again.',go:'browser',st:1,c:e=>went(e,'shop.company.local',x=>x.ok)&&went(e,'pay.company.local',x=>x.ok)}],
 w:'ERR_NAME_NOT_RESOLVED means no record. A timeout after the name resolves often means a stale one. Alias records avoid the second problem.'},

{id:'l10',t:'The route that swallows traffic',time:'15 min',lvl:1,cat:'Networking',ct:'A4 A5 N1',svc:'Route tables (UDRs), longest prefix match',
 story:'<b>Incident INC-3140.</b> The app servers lost the database at 02:10. NSGs did not change. The route table still has the correct hub route for 10.20.0.0/16, so the network team says that "routing is fine".',
 load:()=>{const s=full();s.preset='custom';s.routeTables[0].routes.push({id:'rt_q',name:'quarantine-db',prefix:'10.20.1.0/24',hop:'None',hopIp:''});return s;},
 steps:[{t:'Reproduce it: vm-web-01 to vm-db-01 on port 1433',h:'Use the Traffic Simulator. The failing hop names the route that won.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.q.src==='vm:vm_1'&&x.q.dst==='vm:vm_db')},
  {t:'Traffic to 10.20.1.4 follows the hub route',h:'Open Route Tables and look up 10.20.1.4 from snet-web. A /24 is more specific than a /16, so it wins, and next hop None drops the packet. Remove quarantine-db.',go:'routes',c:()=>{const r=lookupRoute(get('subnets','s_web'),'10.20.1.4');return r.hop==='VirtualWANHub'||r.hop==='VirtualNetworkGateway';}},
  {t:'The app reaches the database again',h:'Send the same request once more.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&(x.q.src==='vm:vm_1'||x.q.src==='vm:vm_2')&&x.q.dst==='vm:vm_db')}],
 w:'Azure picks the route with the longest matching prefix first. Only when two prefixes are equal does a user route beat a system route.'},

{id:'l11',t:'Asymmetric routing through the Virtual WAN hub',time:'25 min',lvl:2,cat:'Networking',ct:'A4 N1 N2',svc:'Virtual WAN hub propagation, UDRs, return paths',
 story:'<b>Incident INC-3155.</b> After an old firewall was removed, <code>vm-web-01</code> cannot open the database. NSG flow logs on the database side say <b>Allow</b>, so packets arrive. The replies never come back.',
 load:()=>{const s=full();s.preset='custom';s.routeTables.push({id:'rt_db',name:'rt-db',rgId:'rg_net',routes:[{id:'rt_old',name:'to-web-via-old-firewall',prefix:'10.10.0.0/16',hop:'VirtualAppliance',hopIp:'10.20.9.4'}]});s.subnets.find(x=>x.id==='s_db').routeTableId='rt_db';s.hubs[0].connections.find(c=>c.id==='c_web').propagate=false;return s;},
 steps:[{t:'Reproduce it: vm-web-01 to vm-db-01 on port 1433',h:'Use the Traffic Simulator and read the last hop. The request arrives, and the return path is broken.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.q.src==='vm:vm_1'&&x.q.dst==='vm:vm_db')},
  {t:'Replies no longer go to the removed firewall',h:'The table rt-db on snet-db sends 10.10.0.0/16 to 10.20.9.4, which no longer exists. Remove that route.',go:'routes',c:()=>lookupRoute(get('subnets','s_db'),'10.10.1.4').hop!=='VirtualAppliance'},
  {t:'The data VNet learns the way back from the hub',h:'Open Peering & Virtual WAN. The connection of vnet-prod-web does not propagate its range, so other spokes never learn 10.10.0.0/16. Turn propagation on.',go:'hub',c:()=>{const r=lookupRoute(get('subnets','s_db'),'10.10.1.4');return r.hop==='VirtualNetworkGateway'||r.hop==='VirtualWANHub';}},
  {t:'Request and reply both work',h:'Send the request again. Both directions now use the hub.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&(x.q.src==='vm:vm_1'||x.q.src==='vm:vm_2')&&x.q.dst==='vm:vm_db')}],
 w:'Check routes in both directions. When the request works and the reply does not, the flow log on the target looks perfect.'},

{id:'l12',t:'Two companies, one address range',time:'25 min',lvl:1,cat:'Networking',ct:'A4 N1',svc:'VNet address planning, peering, Virtual WAN',
 story:'<b>Merger project.</b> Your company bought another one. Both built their network on 10.50.0.0/16. The payroll server at headquarters must reach the partner application on port 8080, and Azure refuses to connect the VNets.',
 load:()=>{const s=blank();s.rgs=[{id:'rg_m',name:'rg-merger'}];s.vnets=[{id:'v_hq',name:'vnet-hq',cidr:'10.50.0.0/16',rgId:'rg_m',region:'East US'},{id:'v_pa',name:'vnet-partner',cidr:'10.50.0.0/16',rgId:'rg_m',region:'East US'}];const sn=(id,v,n,c)=>({id,vnetId:v,name:n,cidr:c,routeTableId:'',nsgId:'',natId:'',serviceEndpoint:false});s.subnets=[sn('s_hq','v_hq','snet-payroll','10.50.1.0/24'),sn('s_pa','v_pa','snet-apps','10.50.1.0/24')];s.vms=[mkVm('vm_hq','vm-payroll','rg_m','s_hq','10.50.1.4',8080),mkVm('vm_pa','vm-partner-app','rg_m','s_pa','10.50.1.4',8080)];return s;},
 steps:[{t:'Create a VNet for the partner with a range that nobody uses',h:'Open the Subnet Calculator to see the overlap. Then create a VNet such as 10.60.0.0/16 with a subnet such as 10.60.1.0/24. In real Azure you can also change the address space of an empty VNet, but not under running servers.',go:'vnets',c:()=>{const h=get('vnets','v_hq');return S.vnets.some(v=>v.id!=='v_hq'&&!overlap(v.cidr,h.cidr)&&S.subnets.some(s=>s.vnetId===v.id));}},
  {t:'Run the partner application there on port 8080',h:'Deploy a VM in the new subnet with app port 8080. A real VM cannot move to another VNet, so you rebuild it from its disk or image.',go:'vms',c:()=>{const h=get('vnets','v_hq');return S.vms.some(m=>{const s=get('subnets',m.subnetId),v=s&&get('vnets',s.vnetId);return v&&v.id!=='v_hq'&&!overlap(v.cidr,h.cidr)&&+m.port===8080&&m.status==='Running';});}},
  {t:'Connect the new VNet to vnet-hq',h:'Peer the two VNets, or connect both to one Virtual WAN hub.',go:'hub',c:()=>{const h=get('vnets','v_hq'),s=get('subnets','s_hq');return S.vnets.some(v=>v.id!=='v_hq'&&!overlap(v.cidr,h.cidr)&&['VNetPeering','VirtualNetworkGateway'].includes(lookupRoute(s,int2ip(cidr(v.cidr).base+260)).hop));}},
  {t:'vm-payroll reaches the partner application',h:'In the Traffic Simulator send from vm-payroll to the new VM on port 8080.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&x.q.src==='vm:vm_hq'&&x.q.dst.startsWith('vm:')&&x.q.dst!=='vm:vm_hq'&&+x.q.port===8080)}],
 w:'Overlapping ranges cannot be peered or joined to one hub, and nobody can tell which 10.50.1.4 you mean. Plan ranges before you build.'},

{id:'l13',t:'The certificate expired overnight',time:'10 min',lvl:0,cat:'Load Balancing & TLS',ct:'F2 A5 N3',svc:'Key Vault certificates, Application Gateway listener',
 story:'<b>Incident INC-3170, 06:02.</b> Every customer sees "Your connection is not private". All servers are healthy and nobody deployed anything. The person who managed the certificate left the company in March.',
 load:()=>mk('shop','10.42','shop',s=>{const c=s.certs[0];c.name='shop-tls-2025';c.domain='shop.company.local';c.sans=[];certDates(c,'Expired');}),
 steps:[{t:'Open https://shop.company.local/ and read the error code',h:'The page shows ERR_CERT_DATE_INVALID. Click the padlock area for the certificate dates.',go:'browser',st:1,c:e=>went(e,'shop.company.local')},
  {t:'The HTTPS listener uses an active certificate',h:'In Key Vault Certificates renew shop-tls-2025, or create a new certificate, complete it, and choose it on the listener.',go:'certs',c:()=>{const l=lisOn(443),c=l&&get('certs',l.certId);return!!c&&c.status==='Active'&&certCovers(c,'shop.company.local');}},
  {t:'The site opens with a padlock',h:'Reload the page and open the padlock.',go:'browser',st:1,c:e=>went(e,'shop.company.local',x=>x.ok)}],
 w:'Set auto-renewal in the Key Vault certificate policy, reference the certificate without a version so that Application Gateway picks up the new one, and alert before the expiry date.'},

{id:'l14',t:'One certificate, three names',time:'20 min',lvl:1,cat:'Load Balancing & TLS',ct:'N1 N3',svc:'Certificate names, SAN, wildcards',
 story:'<b>Ticket INC-3181.</b> Two new sites went live behind the same gateway: <code>pay.company.local</code> and <code>pay.eu.company.local</code>. Both show a certificate warning. The original site, <code>shop.company.local</code>, is fine and must stay fine.',
 load:()=>mk('shop','10.43','shop',s=>{const c=s.certs[0];c.name='shop-only';c.domain='shop.company.local';c.sans=[];s.certs.push(certObj({id:'kv_dev',name:'wildcard-dev',rgId:'rg_shop',domain:'*.dev.company.local'}));s.dnsZones[0].records.push({id:'dr_p',name:'pay',type:'ALIAS',val:'p_gw',ttl:60},{id:'dr_e',name:'pay.eu',type:'ALIAS',val:'p_gw',ttl:60});}),
 steps:[{t:'Open https://pay.company.local/ and read which names the certificate has',h:'ERR_CERT_COMMON_NAME_INVALID means that the certificate is real but made for another name.',go:'browser',st:1,c:e=>went(e,'pay.company.local')},
  {t:'The certificate on the listener covers all three names',h:'*.company.local covers shop and pay. It does not cover pay.eu.company.local, because a wildcard stands for one label only. Create a certificate for *.company.local and add pay.eu.company.local as another name (SAN). Then complete it and choose it on the listener.',go:'certs',c:()=>{const l=lisOn(443),c=l&&get('certs',l.certId);return!!c&&c.status==='Active'&&['shop','pay','pay.eu'].every(h=>certCovers(c,h+'.company.local'));}},
  {t:'All three sites open',h:'Open shop, pay and pay.eu in the Web Browser.',go:'browser',st:1,c:e=>['pay','pay.eu','shop'].every(h=>went(e,h+'.company.local',x=>x.ok))}],
 w:'A browser compares the name in the address bar with every name on the certificate. A wildcard covers exactly one level.'},

{id:'l15',t:'Add HTTPS to a site that has only HTTP',time:'20 min',lvl:1,cat:'Load Balancing & TLS',ct:'A4 N3 N5',svc:'Key Vault certificate, listener, path rule, NSG',
 story:'<b>Request REQ-212.</b> The browser marks the signup page as "Not secure" and the security team wants HTTPS this week. The gateway has one listener, on port 80. HTTPS needs four things, and forgetting any one of them gives a different error.',
 load:()=>mk('signup','10.44','signup',s=>{const g=s.appgws[0];g.listeners=g.listeners.filter(l=>l.port===80);g.rules=g.rules.filter(r=>r.listenerId==='l_80');s.certs=[];s.nsgs.find(n=>n.id==='n_gw').rules.forEach(r=>{if(/443/.test(r.port)&&/80/.test(r.port))r.port='80';});}),
 steps:[{t:'Create a certificate for signup.company.local and complete it',h:'In Key Vault Certificates choose Create certificate. It starts as Pending until the certificate authority signs it. Choose Complete the request.',go:'certs',c:()=>S.certs.some(c=>c.status==='Active'&&certCovers(c,'signup.company.local'))},
  {t:'Add an HTTPS listener on port 443 that uses it',h:'On Application Gateway choose Add listener, protocol HTTPS, port 443, and pick the certificate.',go:'appgw',c:()=>{const l=lisOn(443),c=l&&l.proto==='HTTPS'&&get('certs',l.certId);return!!c&&certCovers(c,'signup.company.local');}},
  {t:'Send the new listener to the web pool',h:'Choose Add path rule for the new listener: path /* and the web pool. Without a rule the gateway answers 404.',go:'appgw',c:()=>{const l=lisOn(443);return!!l&&S.appgws.some(g=>g.listeners.includes(l)&&(r=>!!r&&g.pools.some(p=>p.id===r.poolId&&p.targets.length))(matchRule(g,l,'/')));}},
  {t:'Allow port 443 from the Internet to the gateway subnet',h:'The Allow rule on nsg-signup-appgw lists only port 80. Without 443 the browser times out.',go:'nsgs',c:()=>nsgIn(get('subnets','s_gw').nsgId,DEF_CLIENT,443,'v_signup')},
  {t:'https://signup.company.local/ opens with a padlock',h:'Open it in the Web Browser. If it fails, the error tells you which of the four parts is missing.',go:'browser',st:1,c:e=>went(e,'signup.company.local',x=>x.ok&&/^https:/.test(x.url))}],
 w:'Certificate, listener, rule and open port. A timeout points to the NSG, a certificate error to Key Vault, and a 404 to the path rule.'},

{id:'l16',t:'Healthy servers, unhealthy probes',time:'15 min',lvl:1,cat:'Load Balancing & TLS',ct:'A4 A5 N3 N5',svc:'Application Gateway probes, NSG source',
 story:'<b>Ticket INC-3194.</b> A colleague hardened <code>nsg-orders-web</code> and "allowed the health probes" from the AzureLoadBalancer tag. Since then the orders site returns 502, although both servers answer when tested locally.',
 load:()=>mk('orders','10.45','orders',s=>{s.nsgs.find(x=>x.id==='n_web').rules=[rule('Allow-Health-Probes','Inbound',100,'Allow','TCP','8080','AzureLoadBalancer'),rule('Deny-Everything-Else','Inbound',4000,'Deny','Any','*','*')];}),
 steps:[{t:'Run the health probes and read why they fail',h:'On Application Gateway choose Run Health Probes Now. The result names the NSG rule that dropped the probe.',go:'appgw',st:1,c:e=>hit(e,'probe')},
  {t:'Both backends are Healthy',h:'Application Gateway probes come from its own subnet, 10.45.0.0/24. The AzureLoadBalancer tag is for Azure Load Balancer. Allow TCP 8080 from the gateway subnet with a number below 4000.',go:'nsgs',c:()=>okHosts()===2},
  {t:'Other subnets are still refused on 8080',h:'Keep Deny-Everything-Else, and allow the gateway subnet only.',go:'nsgs',c:()=>okHosts()>0&&!nsgIn(get('subnets','s_web').nsgId,'10.45.7.7',8080,'v_orders','10.45.1.4')},
  {t:'The orders site opens',h:'Open https://orders.company.local/ in the Web Browser.',go:'browser',st:1,c:e=>went(e,'orders.company.local',x=>x.ok)}],
 w:'Each kind of load balancer probes from a different source. Application Gateway: its own subnet. Azure Load Balancer: the AzureLoadBalancer tag, 168.63.129.16.'},

{id:'l17',t:'The firewall that blocked paying customers',time:'15 min',lvl:1,cat:'Security & IAM',ct:'F2 A5 N5',svc:'WAF policy, false positives, logs',
 story:'<b>Incident INC-3203.</b> After last night\'s WAF change nobody can sign in at <code>/login</code>, and the corporate office cannot open the site at all. The new rules should hide <code>/logs</code> and stop one scanner at 192.0.2.200.',
 load:()=>mk('members','10.46','members',s=>{s.wafs=[{id:'w_1',name:'waf-members',rgId:'rg_members',type:'waf',on:true,at:['g_1'],rules:[{kind:'ip',val:'192.0.2.0/24',act:'block'},{kind:'path',val:'/log',act:'block'},{kind:'path',val:'/admin',act:'block'}]}];}),
 steps:[{t:'Open https://members.company.local/login and read which rule blocked it',h:'The 403 page names the rule. WAF path rules here match every path that starts with the text.',go:'browser',st:1,c:e=>went(e,'members.company.local/login')},
  {t:'/login opens, and /logs and /admin are still blocked',h:'Delete the rule for /log and add one for /logs. Keep the policy enabled.',go:'waf',c:()=>opens('https://members.company.local/login')&&/^403/.test(sees('https://members.company.local/logs'))&&/^403/.test(sees('https://members.company.local/admin'))},
  {t:'The corporate office gets in, and 192.0.2.200 does not',h:'192.0.2.0/24 is 256 addresses, and the office is one of them. Block 192.0.2.200/32 instead.',go:'waf',c:()=>opens('https://members.company.local/','192.0.2.25')&&!opens('https://members.company.local/','192.0.2.200')},
  {t:'Check it as the Corporate office visitor',h:'In the Web Browser change Visitor to Corporate office and open the site.',go:'browser',st:1,c:e=>went(e,'members.company.local',x=>x.ok&&x.ip==='192.0.2.25')}],
 w:'A 403 from the WAF never reaches a server, so the server logs stay empty. Test new rules in Detection mode first, and keep blocks narrow.'},

{id:'l18',t:'A managed identity that cannot read a file',time:'20 min',lvl:1,cat:'Security & IAM',ct:'F2 A1 A2',svc:'Managed identity, RBAC data roles, Blob storage',
 story:'<b>Ticket INC-3216.</b> <code>vm-report-01</code> must read monthly reports from <code>streports</code> without a stored key. The team gave its identity <b>Contributor</b> on the resource group: "That is almost everything, so it must work." It gets 403.',
 load:()=>{const s=full();s.preset='custom';s.rgs.push({id:'rg_rep',name:'rg-reporting'});s.identities.push({id:'mi_rep',name:'id-report',rgId:'rg_rep'});s.vms.push(mkVm('vm_rep','vm-report-01','rg_rep','s_web','10.10.1.20',8080));s.storage.push({id:'st_rep',name:'streports',rgId:'rg_rep',ip:'20.60.14.30',allowAnon:false,netDefault:'Allow',allowedSubnets:[],containers:[{id:'ct_rep',name:'reports',access:'Private',blobs:[mkBlob('2026-11.csv','region,total\neast,1200')]}]});s.assignments.push({id:'ra_rep',principalId:'mi_rep',roleId:'role_contrib',scopeType:'rg',scopeId:'rg_rep'});return s;},
 steps:[{t:'Attach the identity id-report to vm-report-01',h:'Edit the VM and choose the managed identity. A role helps only when the VM carries the identity.',go:'vms',c:()=>{const m=get('vms','vm_rep');return!!m&&m.identityId==='mi_rep';}},
  {t:'id-report may read blobs in streports',h:'Contributor manages the account but does not include the data inside it. Assign Storage Blob Data Reader, with streports as the scope.',go:'rbac',c:()=>can('mi_rep','read','st_rep')},
  {t:'id-report has no more than it needs',h:'Remove the Contributor assignment. Do not use Blob Data Contributor or Owner: the server only reads.',go:'rbac',c:()=>can('mi_rep','read','st_rep')&&!can('mi_rep','write','st_rep')&&!can('mi_rep','read','st_1')&&!checkAccess('mi_rep',RG_ST,{type:'res',id:'st_rep'}).allow},
  {t:'vm-report-01 reads the report',h:'In the Traffic Simulator send from vm-report-01 to streports, container reports, Read, signed in as its managed identity.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&x.q.src==='vm:vm_rep'&&x.q.dst==='st:st_rep'&&x.q.auth==='identity')}],
 w:'Azure separates management actions from data actions. Contributor can delete the whole account but cannot read one blob in it with its identity.'},

{id:'l19',t:'Lock down the leaked invoices',time:'15 min',lvl:0,cat:'Serverless & Storage',ct:'F2 A1 A2',svc:'Blob access levels, anonymous access',
 story:'<b>Security alert SEC-77.</b> A researcher listed and downloaded your invoices without signing in. The website logo in <code>site-assets</code> is meant to be public and must keep working, but nobody should be able to list that container.',
 load:()=>{const s=full();s.preset='custom';const a=s.storage[0];a.name='stcontoso';a.containers=[{id:'ct_i',name:'invoices',access:'Container',blobs:[mkBlob('inv-1001.pdf','%PDF 1001'),mkBlob('inv-1002.pdf','%PDF 1002')]},{id:'ct_s',name:'site-assets',access:'Container',blobs:[mkBlob('logo.svg','<svg/>')]}];s.functions.find(f=>f.id==='f_up').container='invoices';return s;},
 steps:[{t:'Reproduce the leak: read invoices/inv-1001.pdf as Anonymous',h:'On Storage Accounts use Test access: as Anonymous, container invoices, read inv-1001.pdf.',go:'storage',st:1,c:e=>hit(e,'storage',x=>!x.who&&/^(read|list)$/.test(x.op))||anon('st_1','invoices','inv-1001.pdf')>=400},
  {t:'Nobody can read or list invoices without signing in',h:'Set the access level of invoices to Private.',go:'storage',c:()=>anon('st_1','invoices','inv-1001.pdf')>=400&&anon('st_1','invoices','','list')>=400},
  {t:'The logo is still public, and the list of files is not',h:'Set site-assets to Blob: people can read a file when they know its name, but cannot list the container.',go:'storage',c:()=>anon('st_1','site-assets','logo.svg')===200&&anon('st_1','site-assets','','list')>=400},
  {t:'Prove it: the anonymous read of the invoice now fails',h:'Run the same Test access again and expect 404. Azure hides whether a private file exists.',go:'storage',st:1,c:e=>hit(e,'storage',x=>!x.who&&x.op==='read'&&x.code>=400)}],
 w:'Private, Blob and Container are three different levels. In production, keep public files in a separate account and turn anonymous access off for every other account.'},

{id:'l20',t:'The function that fails in silence',time:'20 min',lvl:1,cat:'Serverless & Storage',ct:'A1 A2 A5',svc:'Azure Functions, storage firewall, RBAC, logs',
 story:'<b>Ticket INC-3230.</b> Order files stopped arriving on Tuesday. <code>func-upload</code> is running and nobody got an alert. Two people changed something that day: one tightened the storage firewall, and the other "cleaned up" roles.',
 load:()=>{const s=full();s.preset='custom';const a=s.storage[0];a.netDefault='Deny';a.allowedSubnets=['s_web'];s.assignments.find(x=>x.principalId==='mi_fn').roleId='role_reader';return s;},
 steps:[{t:'Invoke func-upload and read its log',h:'On Azure Functions choose Invoke. The output shows the error that nobody was watching.',go:'functions',st:1,c:e=>hit(e,'invoke',x=>x.fn==='f_up')},
  {t:'The storage firewall accepts snet-functions',h:'Edit stprodassets. It allows selected subnets only. Add snet-functions and keep the firewall on.',go:'storage',c:()=>{const a=get('storage','st_1');return!!a&&a.netDefault==='Deny'&&a.allowedSubnets.includes('s_fn');}},
  {t:'Its identity may write blobs',h:'id-func-upload has Reader, which covers management actions only. Assign Storage Blob Data Contributor on stprodassets.',go:'rbac',c:()=>can('mi_fn','write','st_1')&&!checkAccess('mi_fn',RG_ST,{type:'res',id:'st_1'}).allow},
  {t:'func-upload succeeds',h:'Invoke it again on the Azure Functions page. The log should end with Succeeded.',go:'functions',st:1,c:e=>hit(e,'invoke',x=>x.fn==='f_up'&&x.ok)},
  {t:'Find the refused writes in the logs',h:'In Azure Monitor Logs run StorageBlobLogs | where status == 403',go:'logs',st:1,c:()=>kqlFound(l=>l.table===T_ST&&+l.status===403)}],
 w:'Two different faults can give the same 403. AuthorizationFailure is the network rule. AuthorizationPermissionMismatch is the role.'},

{id:'l21',t:'Survive the loss of a zone',time:'20 min',lvl:0,cat:'Load Balancing & TLS',ct:'F1 F2 A3 N3',svc:'VM start and deallocate, availability zones, failover',
 story:'<b>Change CHG-340.</b> Both web servers of the booking site sit in zone 1. Prove that the site survives one stopped server, see what customers get when both are down, and then add a server in another zone.',
 load:()=>mk('booking','10.47','booking',s=>{s.vms.forEach(m=>{m.zone='1';});}),
 steps:[{t:'Stop (deallocate) one web server and open the site',h:'Stop vm-booking-web-01 on Virtual Machines. Then open https://booking.company.local/. The gateway sends everyone to the server that is left.',go:'vms',st:1,c:e=>e.length&&(x=>x.t==='browse'&&x.ok&&urlIs(x,'booking.company.local'))(e[e.length-1])&&S.vms.some(m=>m.status!=='Running')},
  {t:'Stop the other one too and see what customers get',h:'With no healthy server left, the gateway answers 502.',go:'browser',st:1,c:e=>went(e,'booking.company.local',x=>x.code===502)},
  {t:'Add a running server in another zone to the pool',h:'Deploy a VM in snet-web with app port 8080 and zone 2. Then edit the pool on Application Gateway and tick it. Azure sets the zone when a VM is created.',go:'vms',c:()=>new Set(healthy().filter(h=>h.status==='Healthy').map(h=>(get('vms',h.t.id)||{}).zone).filter(Boolean)).size>1},
  {t:'Start every server: at least three are Healthy',h:'Start the stopped servers. The probes add them again by themselves.',go:'vms',c:()=>okHosts()>=3},
  {t:'The site opens',h:'Reload it a few times and watch the server name change.',go:'browser',st:1,c:e=>okHosts()>=3&&e.length&&e[e.length-1].t==='browse'&&e[e.length-1].ok}],
 w:'A deallocated VM costs nothing for compute, but its disks still cost money. Two servers in one zone protect you from a crash, not from the loss of the zone.'},

{id:'l22',t:'Log detective: hunt the scanner with KQL',time:'25 min',lvl:1,cat:'Outage Troubleshooting',ct:'F3 A5 N5',svc:'Azure Monitor Logs, KQL, WAF',
 story:'<b>Security alert SEC-91.</b> Something is probing your public address. Use KQL to find out who it is, which ports they tried and whether they got anything. Then block them at the edge.',
 load:()=>{const s=full();s.preset='custom';return s;},
 after:()=>{const ip='198.51.100.213',T=Date.now();[22,23,445,1433,3389,5432,5985,6379,9200,27017,21,8443].forEach((p,i)=>{clock=T-(40-i)*6e4;runTrace({src:'internet',srcIp:ip,dst:'gw:g_1',port:p,path:'/'});});['/admin','/admin/config','/login','/admin/backup.zip'].forEach((p,i)=>{clock=T-(26-i)*6e4;runTrace({src:'internet',srcIp:ip,dst:'gw:g_1',port:80,path:p});});clock=null;S.logs.sort((a,b)=>a.ts-b.ts);},
 steps:[{t:'List every denied flow',h:'NSGFlowLogs | where action == "Deny"',go:'logs',st:1,c:()=>kqlFound(l=>l.table===T_NSG&&l.action==='Deny')},
  {t:'Count the denied flows for each source address',h:'NSGFlowLogs | where action == "Deny" | summarize count() by src',go:'logs',st:1,c:()=>!!LASTQ&&LASTQ.kind==='kql'&&!!LASTQ.out&&!!LASTQ.out.grp&&LASTQ.out.cols.some(c=>/^(src|srcip|sourceip|srcaddr)$/i.test(c))&&LASTQ.rows.length>0&&LASTQ.rows.every(l=>l.action==='Deny')},
  {t:'Show only the scanner\'s denied flows',h:'Take the address with the most hits: NSGFlowLogs | where action == "Deny" and src == "198.51.100.213" | sort by TimeGenerated asc',go:'logs',st:1,c:()=>kqlFound(l=>l.table===T_NSG&&l.action==='Deny'&&l.src==='198.51.100.213')},
  {t:'Find what the WAF did with their web requests',h:'ApplicationGatewayFirewallLog | where client == "198.51.100.213"',go:'logs',st:1,c:()=>kqlFound(l=>l.table===T_WAF&&l.client==='198.51.100.213')||kqlFound(l=>l.table===T_WAF&&l.client==='198.51.100.213'&&l.action==='Blocked')},
  {t:'Block that address, and nobody else, in the WAF policy',h:'On WAF & Azure Firewall add a rule to waf-edge: source IP 198.51.100.213/32, action Block.',go:'waf',c:()=>!opens('https://app.company.local/','198.51.100.213')&&['198.51.100.23','198.51.100.77','192.0.2.25'].every(i=>opens('https://app.company.local/',i))}],
 w:'Filter first, then summarize to find the odd one, then look at that one closely. The same three steps work for most log hunts.'},

{id:'l23',t:'Black Friday: four faults at once',time:'35 min',lvl:2,cat:'Outage Troubleshooting',ct:'A3 A4 A5 N1 N3 N5',svc:'DNS, NSG, certificates, VMs',
 story:'<b>Major incident INC-3300, 00:04.</b> The sale started four minutes ago and <code>app.company.local</code> is down. Several teams made last-minute changes. Each repair will show you the next fault, so keep going until customers can buy.',
 load:()=>{const s=full();s.preset='custom';const r=s.dnsZones[0].records.find(x=>x.name==='app');r.type='A';r.val='20.51.88.8';r.ttl=3600;s.nsgs[0].rules[0].port='80';certDates(s.certs[0],'Expired');s.vms[0].status='Deallocated';s.vms[1].app='error-500';return s;},
 steps:[{t:'app.company.local resolves to the gateway',h:'The browser times out. Compare the address of the app record with the public IP of agw-prod. Make it an alias.',go:'dns',c:()=>resolveHost('app.company.local').dst==='gw:g_1'},
  {t:'Port 443 is open to the gateway',h:'Still a timeout. The Allow-HTTP rule on nsg-appgw lost port 443.',go:'nsgs',c:()=>nsgIn('n_gw',DEF_CLIENT,443,'v_web')},
  {t:'The listener has a valid certificate',h:'Now the browser reaches the gateway and rejects its certificate. Renew it in Key Vault Certificates.',go:'certs',c:()=>{const l=lisOn(443),c=l&&get('certs',l.certId);return!!c&&c.status==='Active'&&certCovers(c,'app.company.local');}},
  {t:'Both web servers are Healthy',h:'502 means that no backend is healthy. Start vm-web-01, and restore the app on vm-web-02.',go:'vms',c:()=>healthy().filter(h=>h.t.type==='vm'&&h.status==='Healthy').length>=2},
  {t:'Customers can open https://app.company.local/',h:'Open it in the Web Browser.',go:'browser',st:1,c:e=>went(e,'app.company.local',x=>x.ok)}],
 w:'Work from the outside in: name, network, certificate, gateway, server. The error changes each time you remove a layer, and that is progress.'},

{id:'l24',t:'The hardening change that took down the portal',time:'35 min',lvl:2,cat:'Outage Troubleshooting',ct:'A1 A2 A4 A5 N3 N5',svc:'Gateway NSG, web NSG, storage firewall, RBAC',
 story:'<b>Major incident INC-3312.</b> A security sprint ended at 18:00, and the site and the upload function both failed at 18:05. Security says: "Do not roll everything back." Repair the service and keep the hardening.',
 load:()=>{const s=full();s.preset='custom';s.nsgs[0].rules=[rule('Allow-HTTP','Inbound',100,'Allow','TCP','80,443','Internet'),rule('Deny-All-Inbound','Inbound',4000,'Deny','Any','*','*')];s.nsgs[1].rules=[rule('Allow-AppGw-8080','Inbound',200,'Allow','TCP','8080','10.11.0.0/24'),rule('Deny-All-Inbound','Inbound',4000,'Deny','Any','*','*')];const a=s.storage[0];a.allowAnon=false;a.netDefault='Deny';a.allowedSubnets=['s_web'];s.assignments=s.assignments.filter(x=>x.principalId!=='mi_fn');return s;},
 steps:[{t:'The gateway is operational again',h:'Application Gateway v2 needs inbound TCP 65200-65535 from the GatewayManager tag. The new Deny-All-Inbound on nsg-appgw blocks it.',go:'nsgs',c:()=>S.appgws.length>0&&S.appgws.every(gwInfra)},
  {t:'The gateway subnet reaches the web servers',h:'The Allow rule on nsg-web has a typing error: 10.11.0.0/24 instead of 10.10.0.0/24.',go:'nsgs',c:()=>healthy().filter(h=>h.t.type==='vm'&&h.status==='Healthy').length>=2},
  {t:'The storage firewall accepts snet-functions',h:'Edit stprodassets and add snet-functions to the allowed subnets.',go:'storage',c:()=>{const a=get('storage','st_1');return!!a&&(a.netDefault==='Allow'||a.allowedSubnets.includes('s_fn'));}},
  {t:'func-upload may write blobs again',h:'Its identity lost its role. Assign Storage Blob Data Contributor on stprodassets.',go:'rbac',c:()=>can('mi_fn','write','st_1')},
  {t:'The site opens and func-upload succeeds',h:'Open https://app.company.local/ and invoke func-upload.',go:'browser',st:1,c:e=>went(e,'app.company.local',x=>x.ok)&&hit(e,'invoke',x=>x.fn==='f_up'&&x.ok)},
  {t:'The hardening is still in place',h:'Anonymous access stays off, the storage firewall stays on, both Deny-All-Inbound rules stay, and other subnets cannot reach the web servers.',go:'nsgs',c:()=>{const a=get('storage','st_1');return!!a&&!a.allowAnon&&a.netDefault==='Deny'&&!nsgIn('n_web','10.10.2.9',8080,'v_web','10.10.1.4')&&!nsgIn('n_gw','10.10.2.9',8080,'v_web','10.10.0.4')&&S.appgws.every(gwInfra);}}],
 w:'Deny by default is a good goal, but list what the service needs first: GatewayManager, the gateway subnet, the function subnet and one data role.'},

{id:'l25',t:'Migration weekend: the hub outage',time:'40 min',lvl:2,cat:'Outage Troubleshooting',ct:'A4 A5 N1 N2 N3',svc:'Virtual WAN, UDRs, NSG, certificates',
 story:'<b>Major incident INC-3341, Sunday 23:40.</b> The web network moved to a new Virtual WAN hub. The site shows a certificate warning, and the app has no database. The migration notes say only "all done". You have until the business opens.',
 load:()=>{const s=full();s.preset='custom';const c=s.certs[0];c.name='migration-temp';c.domain='*.migration.local';c.sans=[];s.hubs[0].connections=s.hubs[0].connections.filter(x=>x.id!=='c_data');s.routeTables[0].routes[0]={id:'rt_m',name:'to-data-via-old-firewall',prefix:'10.20.0.0/16',hop:'VirtualAppliance',hopIp:'10.10.9.4'};s.nsgs[2].rules[0].src='10.11.1.0/24';return s;},
 steps:[{t:'The listener has a certificate for app.company.local',h:'The listener still uses a temporary certificate for *.migration.local. Create one for *.company.local, complete it, and choose it on https-443.',go:'certs',c:()=>{const l=lisOn(443),c=l&&get('certs',l.certId);return!!c&&c.status==='Active'&&certCovers(c,'app.company.local');}},
  {t:'vnet-prod-data is connected to the hub and propagates its range',h:'On Peering & Virtual WAN connect vnet-prod-data to vhub-eastus with propagation on.',go:'hub',c:()=>S.hubs.some(h=>['v_web','v_data'].every(v=>h.connections.some(x=>x.vnetId===v&&x.propagate)))},
  {t:'snet-web sends database traffic to the hub',h:'The route to-data-via-old-firewall in rt-web points to an appliance that is gone. Edit it to use the hub, or remove it.',go:'routes',c:()=>{const r=lookupRoute(get('subnets','s_web'),'10.20.1.4');return r.hop==='VirtualWANHub'||r.hop==='VirtualNetworkGateway';}},
  {t:'The database accepts only the real web subnet',h:'nsg-db allows port 1433 from 10.11.1.0/24, the old web range. The web subnet is 10.10.1.0/24. Keep the Deny rule.',go:'nsgs',c:()=>nsgIn('n_db','10.10.1.4',1433,'v_data','10.20.1.4')&&!nsgIn('n_db','10.10.2.9',1433,'v_data','10.20.1.4')},
  {t:'vm-web-01 reaches vm-db-01 on port 1433',h:'Test it in the Traffic Simulator.',go:'traffic',st:1,c:e=>hit(e,'trace',x=>x.ok&&(x.q.src==='vm:vm_1'||x.q.src==='vm:vm_2')&&x.q.dst==='vm:vm_db')},
  {t:'https://app.company.local/ opens with a padlock',h:'Open it in the Web Browser.',go:'browser',st:1,c:e=>went(e,'app.company.local',x=>x.ok&&/^https:/.test(x.url))}],
 w:'Three faults sat on one path: hub, route and NSG. Test after each fix, because the next fault stays hidden until the one before it is gone.'}
];
SCN.forEach(l=>{l.any=true;l.d=l.svc;l.ct=l.ct.split(' ');});
/* tick objectives in any order; returns true when something changed */
function scnTick(L,lab){lab.did=L.steps.map((_,i)=>!!(lab.did||[])[i]);let ch=false;L.steps.forEach((s,i)=>{let ok=!!(s.st&&lab.did[i]);if(!ok)try{ok=!!s.c(lab.ev);}catch(e){}if(!!lab.did[i]!==ok){lab.did[i]=ok;ch=true;}});const n=L.steps.findIndex((_,i)=>!lab.did[i]);lab.step=n<0?L.steps.length:n;return ch;}
