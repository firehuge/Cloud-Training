// v1.1 checks, driven through the real page over file://. The same file is used by the GCP and OCI folders.
const fs=require('fs'),path=require('path'),os=require('os'),{pathToFileURL}=require('url');
function loadPw(){const at=[__dirname,process.cwd()];if(process.env.PLAYWRIGHT_CORE)return require(process.env.PLAYWRIGHT_CORE);try{return require(require.resolve('playwright-core',{paths:at}));}catch(e){console.error('playwright-core not found. Run: npm install playwright-core (in this folder), or set PLAYWRIGHT_CORE to an installed copy.');process.exit(2);}}
const {chromium}=loadPw(),G=fs.existsSync(path.join(__dirname,'../gcp-simulator.html')),HTML=path.join(__dirname,G?'../gcp-simulator.html':'../oci-simulator.html');
const OUT=path.join(os.tmpdir(),G?'gcpval':'ocival');fs.mkdirSync(OUT,{recursive:true});
let pass=0,bad=0;const ok=(n,c,x)=>{c?pass++:bad++;console.log((c?'  ok   ':'  FAIL ')+n+(c||x===undefined?'':' -> '+JSON.stringify(x)));};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']}),cx=await b.newContext({viewport:{width:1280,height:900},offline:true,acceptDownloads:true}),p=await cx.newPage();p.setDefaultTimeout(6000);
 const errs=[],net=[];p.on('pageerror',e=>errs.push('page '+e.message));p.on('console',m=>['error','warning'].includes(m.type())&&errs.push(m.text()));cx.on('request',r=>!/^(file|data|blob|about):/.test(r.url())&&net.push(r.url()));
 await p.goto(pathToFileURL(HTML).href);
 const ev=(f,a)=>p.evaluate(f,a),nav=v=>p.locator(G?'#nav [data-x="'+v+'"]':'#nav [data-a="'+v+'"]').click();
 const w=(a,x)=>p.locator('[data-w="'+a+'"]'+(x===undefined?'':'[data-wx="'+x+'"]')).first().click();
 const act=(a,x)=>p.locator((G?'[data-a="'+a+'"]':'[data-act="'+a+'"]')+(x===undefined?'':(G?'[data-x="':'[data-a="')+x+'"]')).first().click();
 const F=k=>p.locator(G?'#f-'+k:'#dlg [name="'+k+'"]'),submit=()=>p.click('#dlg [type=submit]');
 const err=async()=>await p.locator('#dlg .err').count()?p.locator('#dlg .err').textContent():'',shut=async()=>{if(await ev(()=>document.querySelector('#dlg').open))await p.keyboard.press('Escape');};
 const open=async u=>{if(!await p.locator('.xw').count())await nav('browser');await p.fill('[data-win=url]',u);await p.click('.xbar [type=submit]');await p.waitForTimeout(60);return ev(()=>({code:XB.res.code,served:XB.res.served,at:XB.res.at,reason:XB.res.reason,fix:XB.res.fix,text:document.querySelector('#main').innerText}));};
 const frame=async()=>{const f=p.frames().find(x=>x!==p.mainFrame());return f?f.locator('body').innerText():'';};
 const APP='https://app.company.local/',WAF=G?'Cloud Armor':'OCI WAF',W1=G?'vm-web-1':'web-1',W2=G?'vm-web-2':'web-2',LB=G?'prod-lb':'lb-prod';let r;

 console.log('browser, end to end');
 await p.click('header button:has-text("Web Browser")');ok('top bar button opens the browser',await p.locator('.xw').count()===1);
 r=await open(APP);ok('https page loads with 200',r.code===200,r);let t=await frame();ok('page shows name, IP and zone',t.includes(r.served)&&/10\.\d+\.\d+\.\d+/.test(t)&&(G?/us-central1-/:/AD-\d/).test(t),t);
 const seen=[r.served];for(let i=0;i<3;i++){await w('reload');await p.waitForTimeout(40);seen.push(await ev(()=>XB.res.served));}ok('Refresh round robins '+seen.join(', '),new Set(seen).size===2&&seen[0]===seen[2]&&seen[1]===seen[3]);
 ok('all five steps pass',await p.locator('.xs li.ok').count()===5);await p.screenshot({path:OUT+'/v11-browser.png'});
 await p.selectOption('[data-win=proto]','http');await p.click('.xbar [type=submit]');ok('protocol selector: http works on 80',await ev(()=>XB.res.code===200&&XB.res.u.port===80));
 await p.selectOption('[data-win=port]','8443');await p.click('.xbar [type=submit]');ok('port selector: closed port times out at the load balancer',await ev(()=>XB.res.code==='ERR_CONNECTION_TIMED_OUT'&&XB.res.at==='lb'));
 r=await open('http://web.company.local/');ok('CNAME is followed to the same load balancer',r.code===200,r);
 r=await open('ht!tp:/bad url');ok('unreadable address is reported',r.code==='ERR_INVALID_URL',r);

 console.log('blocked ports');
 if(G){await nav('lb');await act('edit','lbs|'+await ev(()=>S.lbs[0].id));await F('https').uncheck();await submit();}
 else{await nav('sec');await act('delRule','nsg-lb|'+await ev(()=>byId('nsg-lb').rules.find(x=>x.min===443).id));}
 r=await open(APP);ok('443 closed: ERR_CONNECTION_TIMED_OUT at the load balancer step',r.code==='ERR_CONNECTION_TIMED_OUT'&&r.at==='lb',r);ok('shows hop, cause and fix',r.text.includes('443')&&r.text.includes('Fix:')&&r.text.includes('stopped here'),r.text);await p.screenshot({path:OUT+'/v11-blocked.png'});
 r=await open('http://app.company.local/');ok('80 still works',r.code===200,r);
 if(G){await nav('lb');await act('edit','lbs|'+await ev(()=>S.lbs[0].id));await F('https').check();await submit();}
 else{await nav('sec');await act('delRule','nsg-lb|'+await ev(()=>byId('nsg-lb').rules.find(x=>x.min===80).id));r=await open('http://app.company.local/');ok('80 closed: times out',r.code==='ERR_CONNECTION_TIMED_OUT'&&r.at==='lb',r);
  for(const port of ['80','443']){await nav('sec');await act('fRule','nsg-lb');await F('ports').fill(port);await submit();}}
 r=await open(APP);ok('opening 443 again fixes it',r.code===200,r);

 console.log('DNS');
 r=await open('https://missing.company.local/');ok('missing record: ERR_NAME_NOT_RESOLVED with the reason',r.code==='ERR_NAME_NOT_RESOLVED'&&r.at==='dns'&&r.reason.includes('no A or CNAME record'),r);
 await nav('dns');await w('zone');await F('dns').fill('not valid');await submit();ok('bad domain refused',/domain/.test(await err()));await F('dns').fill('shop.test');await submit();
 await w('rec',await ev(()=>S.zones.find(z=>z.dns==='shop.test').id));await F('host').fill('www');await submit();await p.waitForTimeout(50);ok('record form saved',!await err(),await err());await shut();r=await open('https://www.shop.test/');ok('new A record reaches the load balancer, and https refuses a certificate for other names',r.code==='ERR_CERT_COMMON_NAME_INVALID'&&r.at==='lb',r);r=await open('http://www.shop.test/');ok('new A record works over http',r.code===200,r);
 await nav('dns');await w('rec',await ev(()=>S.zones.find(z=>z.dns==='shop.test').id));await F('host').fill('old');await F('target').selectOption('custom');await F('ip').fill('192.0.2.77');await submit();r=await open('https://old.shop.test/');ok('record to an unused custom IP times out',r.code==='ERR_CONNECTION_TIMED_OUT'&&r.at==='net',r);
 await nav('dns');await w('zone');await F('dns').fill('corp.internal');await F('vis').selectOption('private');await submit();r=await open('https://db.corp.internal/');ok('private zone does not answer the internet',r.code==='ERR_NAME_NOT_RESOLVED'&&/private/i.test(r.reason),r);

 console.log(WAF);
 r=await open(APP+'admin');ok('/admin gives 403 and names the rule',r.code===403&&r.text.includes('403 Forbidden (Blocked by '+WAF+')')&&r.reason.includes('/admin')&&r.reason.includes('edge-policy'),r);await p.screenshot({path:OUT+'/v11-403.png'});
 await w('ip','198.18.0.25');r=await open(APP);ok('blocked source range gives 403',r.code===403&&r.reason.includes('198.18.0.0/15'),r);await p.locator('[data-w="ip"]').first().click();r=await open(APP);ok('normal visitor passes again',r.code===200,r);
 const pol=await ev(()=>S.wafs[0].id);const vw=G?'armor':'waf';await nav(vw);await w('wafT',pol);r=await open(APP+'admin');ok('policy off: /admin is reachable',r.code===200,r);await nav(vw);await w('wafT',pol);
 await w('wafRule',pol+'|'+await ev(()=>S.wafs[0].rules.find(x=>x.kind==='rate').id));await F('count').fill('3');await submit();const codes=[];for(let i=0;i<5;i++)codes.push((await open(APP)).code);ok('rate limit turns into 429: '+codes.join(' '),codes.includes(429));
 await nav(vw);await w('wafRule',pol+'|'+await ev(()=>S.wafs[0].rules.find(x=>x.kind==='rate').id));await F('count').fill('9000');await submit();
 await w('wafRule',pol);await F('path').fill('/orders');await submit();r=await open(APP+'orders/7');ok('new deny rule works at once',r.code===403,r);

 console.log('backends');
 await nav(G?'vms':'compute');const stop=async n=>G?p.locator('tr:has-text("'+n+'") button:text-is("Stop")').click():act('inst',(await ev(n=>S.insts.find(i=>i.name===n).id,n))+'|stop');const start=async n=>G?p.locator('tr:has-text("'+n+'") button:text-is("Start")').click():act('inst',(await ev(n=>S.insts.find(i=>i.name===n).id,n))+'|start');
 await stop(W1);const s2=[];for(let i=0;i<3;i++)s2.push((await open(APP)).served);ok('one server down: only '+W2+' answers',s2.every(x=>x===W2),s2);await nav(G?'vms':'compute');await stop(W2);r=await open(APP);ok('no healthy server: '+(G?503:502),r.code===(G?503:502)&&r.at==='be',r);
 await nav(G?'vms':'compute');await start(W1);await start(W2);r=await open(APP);ok('servers back: 200',r.code===200,r);
 // a live local server records anything that really leaves the page
 const hits=[],srv=require('http').createServer((q,a)=>{hits.push(q.url);a.end('x');});await new Promise(d=>srv.listen(0,'127.0.0.1',d));const O='http://127.0.0.1:'+srv.address().port,n0=net.length;await cx.setOffline(false);
 await w('pageEdit');await F('title').fill('Demo test shop');await F('body').fill('<h2>On sale</h2><img src="'+O+'/x.png" onerror="parent.pwn=1"><script>parent.pwn=1;fetch("'+O+'/f")</'+'script><style>@import "'+O+'/i";body{background:url('+O+'/b.png)}</style><link rel="stylesheet" href="'+O+'/c"><iframe src="'+O+'/fr"></iframe>');await F('id').selectOption({label:W1});await submit();
 for(let i=0;i<2;i++){r=await open(APP);if(r.served===W1)break;}await p.waitForTimeout(700);t=await frame();ok('custom banner and HTML are shown',t.includes('On sale')&&(await ev(()=>XB.res.page.title))==='Demo test shop',t);ok('custom HTML cannot run scripts or reach the network',!(await ev(()=>window.pwn))&&!hits.length,hits);srv.close();await cx.setOffline(true);net.splice(n0,net.length,...net.slice(n0).filter(u=>!u.startsWith(O)));/* attempts the browser blocked before sending */await p.screenshot({path:OUT+'/v11-custom.png'});errs.splice(0,errs.length,...errs.filter(e=>!/Content Security Policy|sandboxed/.test(e)));

 console.log('logging');
 ok('browser requests and DNS lookups are logged',await ev(G=>{const s=G?S.logs.map(l=>l.stream||l.log||l.logName||JSON.stringify(l)).join(' '):S.logs.map(l=>l.group).join(' ');return s.includes(G?'simulator/browser':'simulator_browser')&&s.includes(G?'dns_queries':'simulator_dns');},G));
 await nav('logs');const cnt=async q=>{if(G){await p.fill('#lq',q);return parseInt(await p.textContent('#lcount'));}await p.fill('#logq',q);await p.waitForTimeout(30);return ev(q=>searchLogs(q,'all',0).rows.length,q);};
 for(const q of ['ERR_CONNECTION_TIMED_OUT','NXDOMAIN','/admin'])ok('log search finds '+q,await cnt(q)>0);await cnt('');

 console.log('CIDR calculator');
 const math=[['10.0.0.0/16','10.0.0.0','10.0.255.255',65536],['192.168.10.0/24','192.168.10.0','192.168.10.255',256],['172.16.5.64/27','172.16.5.64','172.16.5.95',32],['10.1.2.200/28','10.1.2.192','10.1.2.207',16],['10.0.0.0/29','10.0.0.0','10.0.0.7',8]],resv=G?4:3,n2=ip=>ip.split('.').reduce((a,x)=>a*256+ +x,0);
 await nav('cidr');for(const [c,n,bc,tot] of math){await p.fill('[data-win=cidr]',c);const x=await ev(()=>document.querySelector('#x-calc').innerText),k=await ev(([c,r])=>cidrCalc(c,r),[c,resv]);ok(c+': network, broadcast, '+tot+' total, '+(tot-resv)+' usable',x.includes(n)&&x.includes(bc)&&k.total===tot&&k.usable===tot-resv&&n2(k.last)-n2(k.first)+1===k.usable&&x.includes(k.first+' to '+k.last),k);}
 await p.fill('[data-win=cidr]','10.0.0.0/33');ok('bad range is explained',(await p.textContent('#x-calc')).includes('Enter a range'));
 await p.fill('[data-win=a]','10.0.0.0/16');await p.fill('[data-win=b]','10.0.200.0/24');ok('overlap found',/overlap/.test(await p.textContent('#x-over'))&&(await p.textContent('#x-over')).includes('10.0.200.0'));await p.fill('[data-win=b]','10.1.0.0/16');ok('neighbours do not overlap',/do not overlap|no overlap/i.test(await p.textContent('#x-over')),await p.textContent('#x-over'));
 const par=G?'10.10.0.0/16':'10.0.0.0/16',vn=await ev(G=>(G?S.vpcs:S.vcns)[0].id,G);await p.fill('[data-win=cidr]',par);await p.locator('[data-win=cidr]').press('Tab');await p.selectOption('[data-win=len]','20');await p.selectOption('[data-win=net]',vn);t=await p.innerText('#x-split');ok('split plan: 16 subnets of /20, the used one is flagged',/16 subnets/.test(t)&&/overlaps/.test(t),t.slice(0,300));await p.screenshot({path:OUT+'/v11-cidr.png',fullPage:true});
 const c0=await ev(()=>S.subnets.length);await p.locator('#x-split [data-w="mkSub"]').first().click();await F('name').fill('planned-subnet');await submit();await p.waitForTimeout(50);ok('one-click Create subnet from the planner',await ev(()=>S.subnets.length)===c0+1,await err());await shut();

 console.log('overlap rules');
 const sub=async(c,v)=>{await nav(G?'vpc':'vcn');await act(G?'new':'fSubnet',G?'subnets':'');if(v)await F(G?'vpc':'vcn').selectOption(v);await F('name').fill('zz-test');await F('cidr').fill(c);await submit();const e=await err();await shut();return e;};
 ok('sibling overlap refused',/overlap/i.test(await sub(G?'10.10.1.128/25':'10.0.1.128/25',vn)));if(!G)ok('subnet outside its VCN refused',/not inside/.test(await sub('10.77.0.0/24',vn)));
 if(G){await nav('vpc');await act('new','vpcs');await F('name').fill('clash-vpc');await submit();const cid=await ev(()=>byName('vpcs','clash-vpc').id);ok('same range in an unconnected VPC is allowed, as in GCP',!await sub('10.10.1.0/24',cid));await nav('ncc');ok('NCC page lists the clash',(await p.innerText('main')).includes('cannot be connected yet'));await p.screenshot({path:OUT+'/v11-overlap.png'});
  await act('new','spokes');await F('name').fill('clash-spoke');await F('vpc').selectOption(cid);await submit();t=await err();ok('NCC spoke with an overlap is blocked and explained',/overlap/i.test(t)&&t.length>80,t);await p.screenshot({path:OUT+'/v11-ncc.png'});await shut();
  await act('new','peerings');await F('name').fill('clash-peer');await F('vpc').selectOption(vn);await F('peer').selectOption(cid);await submit();t=await err();ok('VPC peering with an overlap is blocked and explained',/overlap/i.test(t),t);await shut();}
 else{await nav('vcn');await act('fVcn','');await F('name').fill('clash-vcn');await F('cidr').fill('10.0.0.0/20');await submit();await nav('drg');ok('DRG page lists the clash',(await p.innerText('#main')).includes('cannot share a DRG'));await act('fAtt','');await F('vcn').selectOption(await ev(()=>S.vcns.find(v=>v.name==='clash-vcn').id));await submit();t=await err();ok('DRG attachment with an overlap is blocked and explained',/Blocked: .*overlaps prod-vcn/.test(t)&&t.length>120,t);await p.screenshot({path:OUT+'/v11-drg.png'});await shut();ok('nothing was attached',await ev(()=>S.atts.length)===2);
  await nav('vcn');await act('fVcn',await ev(()=>S.vcns.find(v=>v.name==='clash-vcn').id));await F('cidr').fill('10.90.0.0/16');await submit();await nav('drg');await act('fAtt','');await submit();ok('a free range attaches',await ev(()=>S.atts.length)===3);
  await nav('vcn');await act('fVcn',await ev(()=>S.vcns.find(v=>v.name==='clash-vcn').id));await F('cidr').fill('10.1.0.0/16');await submit();ok('changing an attached VCN to an overlapping range is blocked',/Blocked/.test(await err()));await shut();}

 console.log('network cards');
 await ev(()=>{loadPreset('full');W.touch();});
 const ids=await ev(G=>(G?S.vms:S.insts).map(v=>v.id),G);await nav(G?'nic':'vnic');t=await p.innerText('main');ok((G?'nic0':'VNIC')+' shown for all '+ids.length+' servers with MAC address and rules',(t.match(G?/nic0\b/g:/primary VNIC/g)||[]).length>=ids.length&&/([0-9A-Fa-f]{2}:){5}/.test(t));
 const ed=id=>w(G?'nicEdit':'vnicEdit',id);
 if(G){await ed(ids[0]);await F('ip').fill('10.10.1.50');await submit();ok('internal IP of a running VM is locked',/stop/i.test(await err()),await err());await shut();
  await ed(ids[0]);await F('tags').fill('other');await submit();ok('removing the tag on nic0 changes health',await ev(()=>S.vms[0].tags.join())==='other');const s3=[];for(let i=0;i<2;i++)s3.push((await open(APP)).served);ok('traffic now avoids '+W1,s3.every(x=>x===W2),s3);
  await nav('nic');await ed(ids[0]);await F('tags').fill('web-server, allow-health-check');await F('ext').check();await submit();ok('external IP added on nic0',await ev(()=>!!S.vms[0].extIp));
  await nav('vms');await stop(W1);await nav('nic');await ed(ids[0]);await F('ip').fill('10.10.1.1');await submit();ok('reserved gateway address refused',/reserve/i.test(await err()),await err());await F('ip').fill(await ev(()=>S.vms[1].ip));await submit();ok('address in use refused',/use/i.test(await err()),await err());await F('ip').fill('10.10.1.50');await submit();ok('internal IP edited on a stopped VM',await ev(()=>S.vms[0].ip)==='10.10.1.50');}
 else{await ed(ids[0]);ok('primary private IP is read-only with a reason',await F('ip').isDisabled()&&(await p.innerText('#dlg')).includes('cannot change'));ok('public IP not offered in a private subnet',await F('pub').isDisabled());for(const c of await p.$$('#dlg [data-multi=nsgs]'))await c.setChecked(false);await submit();ok('NSG removed on the VNIC',await ev(()=>S.insts[0].nsgs.length)===0);const s3=[];for(let i=0;i<2;i++)s3.push((await open(APP)).served);ok('traffic now avoids '+W1,s3.every(x=>x===W2),s3);
  await nav('vnic');await ed(ids[0]);for(const c of await p.$$('#dlg [data-multi=nsgs]'))if((await c.getAttribute('value'))==='nsg-app')await c.setChecked(true);await submit();await open(APP);r=[(await open(APP)).served,(await open(APP)).served];ok('NSG added back: both servers answer',new Set(r).size===2,r);
  await nav('compute');await act('fInst','');await F('name').fill('jump-1');await F('subnet').selectOption('sub-pub');await submit();ok('instance launched',!await ev(()=>document.querySelector('#dlg').open),await err());await shut();const j=await ev(()=>S.insts.find(i=>i.name==='jump-1').id);await nav('vnic');await ed(j);await F('pub').check();await submit();ok('public IP added on the VNIC',await ev(j=>!!byId(j).publicIp,j));}
 await nav(G?'nic':'vnic');await p.screenshot({path:OUT+'/v11-nic.png'});

 console.log('reference architectures');
 for(const id of ['web','hub','fn']){await nav('arch');await w('arch',id);await submit();await p.waitForTimeout(120);const sum=await ev(G=>[G?S.vpcs.length:S.vcns.length,(G?S.vms:S.insts).length,S.lbs.length],G);await p.screenshot({path:OUT+'/v11-arch-'+id+'.png'});
  if(id==='hub'){const h=await ev(G=>{if(G){const q=n=>S.vms.find(v=>v.name===n).id,r=trace({src:'vm:'+q('vm-app-1'),dst:'vm:'+q('vm-shared-1'),proto:'tcp',port:8080,path:'/'});return[r.ok,r.hops.map(h=>h.title).slice(-1)];}const r=runTraffic({src:'inst-app-1',dst:'inst-shared-1'});return[r.ok,r.summary];},G);ok('hub and spoke loads, 3 networks, spoke reaches the shared one',sum[0]===3&&h[0],[sum,h]);}
  else{r=await open(APP);ok(id+' loads and '+APP+' answers from '+r.served,r.code===200,r);if(id==='fn')ok('the function wrote to the bucket',await ev(()=>S.buckets[0].objects.length)>0);}}
 await nav('arch');ok('gallery shows 3 diagrams with notes',await p.locator('.xdia svg').count()===3&&await p.locator('.xnotes').count()===3);await p.screenshot({path:OUT+'/v11-arch.png',fullPage:true});

 console.log('files, older saves, small screens');
 await ev(()=>{loadPreset('full');W.render();});const [d]=await Promise.all([p.waitForEvent('download'),act(G?'exportState':'export')]);await d.saveAs(OUT+'/v11.json');await ev(()=>{loadPreset('empty');W.render();});await p.setInputFiles('#file',OUT+'/v11.json');await p.waitForTimeout(250);r=await open(APP);ok('export and import keep DNS, WAF and pages',r.code===200&&await ev(()=>S.recs.length===2&&S.wafs.length===1),r);
 const j=JSON.parse(fs.readFileSync(OUT+'/v11.json')),st=j.S||j.state||j;for(const k of ['zones','recs','wafs'])delete st[k];fs.writeFileSync(OUT+'/v10.json',JSON.stringify(j));await p.setInputFiles('#file',OUT+'/v10.json');await p.waitForTimeout(250);for(const v of ['dns',vw,'browser'])await nav(v);r=await open(APP);ok('a v1.0 save still opens, with no DNS yet',r.code==='ERR_NAME_NOT_RESOLVED',r);
 st.recs=[{id:'r1',name:'<img src=x onerror=window.pwn=1>',zone:'z1',type:'A',value:'"><script>window.pwn=1</'+'script>'}];st.zones=[{id:'z1',name:'x',dns:'evil.test',vis:'public'}];st.wafs=[{id:'w1',name:'<b onmouseover=window.pwn=1>x',rules:[{kind:'path',match:'<img src=x onerror=window.pwn=1>'}],attach:[7,null]}];fs.writeFileSync(OUT+'/evil11.json',JSON.stringify(j));await p.setInputFiles('#file',OUT+'/evil11.json');await p.waitForTimeout(250);for(const v of ['dns',vw,'browser','iac'])await nav(v);ok('hostile records in an import stay plain text',!(await ev(()=>window.pwn)));
 await ev(()=>{loadPreset('full');W.touch();});await p.reload();r=await open(APP);ok('state survives a reload',r.code===200,r);
 if(G)for(const k of ['toTerraform','toGcloud']){r=await ev(k=>{loadPreset('full');const src=(k==='toTerraform'?toTerraform:toGcloud)();try{applyPlan(planIac(src).plan,true);}catch(e){return{e:e.message};}W.touch();const o=xNav('https://app.company.local/'),a=xNav('https://app.company.local/admin');return{code:o.code,admin:a.code,why:o.reason,recs:S.recs.length,rules:(S.wafs[0]||{rules:[]}).rules.length};},k);ok(k+' export, deployed again, serves the same site',r.code===200&&r.admin===403&&r.recs===2&&r.rules===3,r);}
 await ev(()=>{loadPreset('full');W.touch();});
 for(const v of ['browser','dns',vw,'cidr',G?'nic':'vnic','arch'])for(const wd of [1280,390]){await p.setViewportSize({width:wd,height:844});await ev(v=>W.go(v),v);const o=await ev(()=>document.documentElement.scrollWidth-innerWidth);if(o>0||wd===390)ok(v+' fits a phone screen',o<=0,o);if(wd===390)await p.screenshot({path:OUT+'/v11-m-'+v+'.png'});}
 ok('zero console and page errors',!errs.length,errs.slice(0,5));ok('zero network requests',!net.length,net);
 console.log((G?'GCP':'OCI')+' v1.1: '+pass+' passed, '+bad+' failed');await b.close();process.exit(bad?1:0);})().catch(e=>{console.log('FAIL (stopped) '+e.message.slice(0,700)+'\n'+(e.stack||'').split('\n').filter(l=>l.includes('v11')).join('\n').slice(0,600));console.log(pass+' passed, '+(bad+1)+' failed');process.exit(1);});
