// v1.2 checks, driven through the real page over file://. The same file is used by the GCP and OCI folders.
const fs=require('fs'),path=require('path'),os=require('os'),{pathToFileURL}=require('url');
function loadPw(){const at=[__dirname,process.cwd()];if(process.env.PLAYWRIGHT_CORE)return require(process.env.PLAYWRIGHT_CORE);try{return require(require.resolve('playwright-core',{paths:at}));}catch(e){console.error('playwright-core not found. Run: npm install playwright-core (in this folder), or set PLAYWRIGHT_CORE to an installed copy.');process.exit(2);}}
const {chromium}=loadPw(),G=fs.existsSync(path.join(__dirname,'../gcp-simulator.html')),HTML=path.join(__dirname,G?'../gcp-simulator.html':'../oci-simulator.html');
const OUT=path.join(os.tmpdir(),G?'gcpval':'ocival');fs.mkdirSync(OUT,{recursive:true});
let pass=0,bad=0;const ok=(n,c,x)=>{c?pass++:bad++;console.log((c?'  ok   ':'  FAIL ')+n+(c||x===undefined?'':' -> '+JSON.stringify(x)));};
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',args:['--no-sandbox']}),cx=await b.newContext({viewport:{width:1280,height:900},offline:true}),p=await cx.newPage();p.setDefaultTimeout(6000);
 const errs=[],net=[];p.on('pageerror',e=>errs.push('page '+e.message));p.on('console',m=>['error','warning'].includes(m.type())&&errs.push(m.text()));cx.on('request',r=>!/^(file|data|blob|about):/.test(r.url())&&net.push(r.url()));
 await p.goto(pathToFileURL(HTML).href);
 const ev=(f,a)=>p.evaluate(f,a),nav=v=>p.locator(G?'#nav [data-x="'+v+'"]':'#nav [data-a="'+v+'"]').click();
 const w=(a,x)=>p.locator('[data-w="'+a+'"]'+(x===undefined?'':'[data-wx="'+x+'"]')).first().click();
 const act=(a,x)=>p.locator((G?'[data-a="'+a+'"]':'[data-act="'+a+'"]')+(x===undefined?'':(G?'[data-x="':'[data-a="')+x+'"]')).first().click();
 const F=k=>p.locator(G?'#f-'+k:'#dlg [name="'+k+'"]'),submit=()=>p.click('#dlg [type=submit]'),isOpen=()=>ev(()=>document.querySelector('#dlg').open);
 const open=async u=>{if(!await p.locator('.xw').count())await nav('browser');await p.fill('[data-win=url]',u);await p.click('.xbar [type=submit]');await p.waitForTimeout(50);return ev(()=>({code:XB.res.code,at:XB.res.at,reason:XB.res.reason,fix:XB.res.fix,tls:XB.res.tls||null,text:document.querySelector('#main').innerText}));};
 const APP='https://app.company.local/',LB=G?'prod-lb':'prod-lb';let r,t;

 console.log('log query language');
 await ev(()=>{loadPreset('broken');render();});await nav('logs');
 const Q=G?'#lq':'#logq',query=async q=>{await p.fill(Q,q);await p.waitForTimeout(700);return ev(G=>({n:G?parseInt(document.querySelector('#lcount').textContent,10):(document.querySelector('#logcount')?+document.querySelector('#logcount').textContent:0),fb:(document.querySelector('.xfb')||{}).textContent||''}),G);};
 const count=f=>ev(f=>S.logs.filter(new Function('e','return '+f)).length,f);
 const cases=G?[['severity>=ERROR',"['ERROR','CRITICAL','ALERT','EMERGENCY'].includes(e.severity)"],['severity=WARNING',"e.severity==='WARNING'"],['httpRequest.status=503','e.status===503'],['httpRequest.status>=500','e.status>=500'],['jsonPayload.disposition="DENIED"',"e.disposition==='DENIED'"],['severity>=ERROR AND httpRequest.status=503',"e.severity==='ERROR'&&e.status===503"],['httpRequest.status=503 OR jsonPayload.disposition="DENIED"',"e.status===503||e.disposition==='DENIED'"],['severity>=WARNING AND NOT httpRequest.status=503',"['WARNING','ERROR','CRITICAL'].includes(e.severity)&&e.status!==503"],['severity>=WARNING -httpRequest.status=503',"['WARNING','ERROR','CRITICAL'].includes(e.severity)&&e.status!==503"],['severity=(ERROR OR WARNING)',"['ERROR','WARNING'].includes(e.severity)"],['"implied-deny"',"JSON.stringify(e).includes('implied-deny')"]]
  :[['search "oci_lb_access" | where data.status = 502',"e.group==='oci_lb_access'&&e.data.status===502"],["where data.action = 'REJECT' and data.dstPort = 8080","e.data.action==='REJECT'&&JSON.stringify(e.data).includes('8080')"],["where data.status >= 500 or data.level = 'ERROR'","e.data.status>=500||e.level==='ERROR'"],['search "oci_lb_access"',"e.group==='oci_lb_access'"],["search \"oci_lb_access\" | where not data.status = 502","e.group==='oci_lb_access'&&e.data.status!==502"],["search \"oci_lb_access\", \"oci_waf\" | where data.path = '/orders*'","['oci_lb_access','oci_waf'].includes(e.group)&&String(e.data.path).startsWith('/orders')"],["search \"oci_lb_access\" | where (data.status = 502 or data.status = 200) and data.path = '/orders'","e.group==='oci_lb_access'&&[200,502].includes(e.data.status)&&e.data.path==='/orders'"],['status=502','e.data.status===502'],['level=ERROR',"e.level==='ERROR'"]];
 for(const[q,f]of cases){const want=await count(f);r=await query(q);ok(q+' finds '+want,want>0&&r.n===want&&r.fb.includes('Valid query'),r);}
 if(!G){r=await query("where data.action = 'REJECT' and data.dstPort = 443");ok("where data.action = 'REJECT' and data.dstPort = 443 is valid and finds none here",r.fb.includes('Valid query')&&r.fb.includes('0 of'),r);
  await query('search "oci_lb_access" | summarize count() by data.status');ok('summarize count() by shows a table',/502/.test(await p.locator('#logres table').innerText()));}
 for(const q of G?['severity>=EROR','(severity=ERROR','httpRequest.status>=','/[/']:['search "nope"','search "oci_lb_access" | where data.status == 502','search "oci_lb_access" where data.status = 502',"where data.action = REJECT","where (data.status = 502"]){r=await query(q);ok('mistake explained: '+q,r.fb.includes('Syntax error')&&r.fb.length>25,r);}
 ok('cheat sheet title',(await p.locator('#sheet summary').innerText()).includes(G?'Cloud Logging Query Cheat Sheet':'OCI Logging Search Cheat Sheet'));ok('cheat sheet starts closed',!await p.locator('#sheet').evaluate(e=>e.open));
 await p.click('#sheet summary');const ex=p.locator('#sheet .xq'),n=await ex.count();let good=0;const no=[];
 for(let i=0;i<n;i++){const q=await ex.nth(i).getAttribute('data-wx');await ex.nth(i).click();await p.waitForTimeout(30);const s=await ev(Q=>({q:document.querySelector(Q).value,fb:(document.querySelector('.xfb')||{}).textContent||'',open:document.querySelector('#sheet').open}),Q);if(s.q===q&&s.fb.includes('Valid query')&&s.open)good++;else no.push([q,s]);}
 ok('all '+n+' cheat sheet examples run with one click',n>=12&&good===n,no);await p.screenshot({path:OUT+'/v12-logs.png',fullPage:true});

 console.log('TLS certificates');
 await ev(()=>{loadPreset('full');render();});r=await open(APP);ok('https works out of the box',r.code===200&&r.tls&&r.tls.hit==='*.company.local',r);
 ok('green padlock shows the matching name',(await p.locator('.xbar .lock').innerText()).includes('*.company.local')&&await p.locator('.xbar .lock').evaluate(e=>{const[r,g,b]=getComputedStyle(e).color.match(/\d+/g).map(Number);return g>r&&g>b;}));
 await w('lock');t=await p.locator('.xcert').innerText();ok('padlock opens CN, SAN, issuer and dates',/Common name/.test(t)&&t.includes('*.company.local')&&/Issued by/.test(t)&&/Valid/.test(t),t);await p.screenshot({path:OUT+'/v12-padlock.png'});await w('lock');
 r=await open('http://app.company.local/');ok('http has no padlock',r.code===200&&!await p.locator('.xbar .lock').count()&&(await p.locator('.xbar').innerText()).includes('Not secure'));
 const cid=await ev(()=>S.certs[0].id),front=await ev(()=>{const f=certFronts(S)[0];return f.lb.id+'|'+(f.h.id||'');});
 const attach=async id=>{await nav('certs');await w('certSet',front);await F('cert').selectOption(id);await submit();};
 await attach('');r=await open(APP);ok('no certificate: ERR_SSL_PROTOCOL_ERROR, and it says none is bound to 443',r.code==='ERR_SSL_PROTOCOL_ERROR'&&r.at==='lb'&&/no TLS certificate/i.test(r.reason+r.text)&&r.text.includes('443'),r);await p.screenshot({path:OUT+'/v12-nocert.png'});
 await attach(cid);await w('certExp',cid);r=await open(APP);ok('expired: ERR_CERT_DATE_INVALID names the certificate and the fix',r.code==='ERR_CERT_DATE_INVALID'&&r.text.includes('company-local-wildcard')&&/renew/i.test(r.fix),r);ok('no padlock on a certificate error',!await p.locator('.xbar .lock').count());await p.screenshot({path:OUT+'/v12-expired.png'});
 await nav('certs');ok('status column shows EXPIRED',(await p.locator('#main').innerText()).includes('EXPIRED'));await w('certOn',cid);r=await open(APP);ok('renewed: works again',r.code===200,r);
 const PEND=G?'PROVISIONING':'PENDING',make=async(name,dom,st)=>{await nav('certs');await w('cert','');await F('name').fill(name);await F('domains').fill(dom);if(st)await F('status').selectOption(st);await submit();return ev(n=>(S.certs.find(c=>c.name===n)||{}).id,name);};
 const c2=await make('pending-cert','app.company.local',PEND);ok('certificate created as '+PEND,!!c2&&(await p.locator('#main').innerText()).includes(PEND));await attach(c2);r=await open(APP);ok(PEND+': ERR_CERT_DATE_INVALID',r.code==='ERR_CERT_DATE_INVALID'&&r.text.includes('pending-cert')&&r.text.includes(PEND),r);
 await nav('certs');await w('certOn',c2);r=await open(APP);ok('activated: exact name matches',r.code===200&&r.tls.hit==='app.company.local',r);
 r=await open('https://web.company.local/');ok('other name on the same site: ERR_CERT_COMMON_NAME_INVALID lists what the certificate covers',r.code==='ERR_CERT_COMMON_NAME_INVALID'&&r.text.includes('web.company.local')&&r.text.includes('app.company.local'),r);await p.screenshot({path:OUT+'/v12-mismatch.png'});
 ok('wildcard covers one label only',await ev(()=>certHit('*.company.local','app.company.local')&&!certHit('*.company.local','company.local')&&!certHit('*.company.local','a.b.company.local')&&!certHit('*.company.local','app.company.local.evil.test')));
 await nav('certs');await w('certDel',cid);await submit();await w('certDel',c2);ok('a certificate in use cannot be deleted',!await isOpen()&&await ev(c=>S.certs.some(x=>x.id===c),c2));
 await w('cert','');await F('name').fill('bad-one');await F('domains').fill('*.*.company.local');await submit();ok('bad wildcard refused',await isOpen()&&await ev(()=>!S.certs.some(c=>c.name==='bad-one')));await p.keyboard.press('Escape');await p.screenshot({path:OUT+'/v12-certs.png',fullPage:true});
 if(G){await nav('lb');await act('edit','lbs|'+await ev(()=>S.lbs[0].id));ok('load balancer form offers certificates',(await F('cert').locator('option').allInnerTexts()).some(x=>x.includes('pending-cert')));await p.keyboard.press('Escape');}
 else{await nav('lb');await act('fLsn',await ev(()=>S.lbs[0].id+'|'+S.lbs[0].listeners.find(l=>l.port===443).id));ok('listener form offers certificates',(await F('cert').locator('option').allInnerTexts()).some(x=>x.includes('pending-cert')));await p.keyboard.press('Escape');}
 ok('traffic simulator to port 443 is unchanged',await ev(G=>{loadPreset('full');const l=S.lbs[0];const r=G?trace({src:'internet',dst:'lb:'+l.id,path:'/',port:443}):runTraffic({src:'internet',dst:l.id,path:'/',port:443});return r.ok&&r.status===200;},G));
 const old=await ev(G=>{loadPreset('full');const s=JSON.parse(JSON.stringify(S));delete s.certs;s.lbs.forEach(l=>{delete l.cert;(l.listeners||[]).forEach(x=>delete x.cert);});if(G)loadState(s);else S=cleanImport(JSON.stringify(s));render();return S.certs.map(c=>c.domains);},G);r=await open(APP);ok('an environment saved before v1.2 still opens over https',r.code===200&&old.length===1,{old,r:r.code});
 await ev(()=>{loadPreset('full');certExpire(S.certs[0]);save();render();});await p.reload();r=await open(APP);ok('certificate state survives a reload',r.code==='ERR_CERT_DATE_INVALID',r.code);
 if(G)for(const f of['toTerraform','toGcloud']){r=await ev(f=>{loadPreset('full');const t=window.eval(f)();const p=planIac(t);applyPlan(p.plan,true);commit('');return{t:/certificate.manager/.test(t),sk:p.skipped.filter(x=>/cert/.test(x)),c:S.certs.map(c=>[c.name,c.kind,c.domains])};},f);const v=await open(APP);ok(f+' exports the certificate and reads it back',r.t&&!r.sk.length&&r.c.length===1&&r.c[0][0]==='company-local-wildcard'&&v.code===200,{r,v:v.code});}
 else ok('Terraform and CLI exports create the certificate and attach it',await ev(()=>{loadPreset('full');return /resource "oci_certificates_management_certificate"/.test(iacText('tf'))&&/certificate_ids\s+= \[oci_certificates_management_certificate/.test(iacText('tf'))&&/certs-mgmt certificate create-by-importing-config/.test(iacText('cli'));}));

 console.log('scenario library');
 await ev(()=>{loadPreset('empty');render();});await nav('labs');const cards=()=>p.locator('article.xsc').count();ok('25 scenarios listed',await cards()===25,await cards());
 const L=await ev(()=>LABS.map(l=>({id:l.id,lvl:l.lvl,cat:l.cat,certs:l.certs,n:l.steps.length,story:(l.story||l.desc||'').length,hint:l.steps.every(s=>s.hint),go:l.steps.every(s=>VIEWS[s.go])})));
 ok('every scenario has a story, level, category, exam tag, hints and at least 3 objectives',L.every(l=>l.story>60&&l.lvl&&l.cat&&l.certs.length&&l.n>=3&&l.hint&&l.go),L.filter(l=>!(l.story>60&&l.hint&&l.go)));ok('all ids are unique',new Set(L.map(l=>l.id)).size===25);
 ok('every card shows its badge and exam tag',await p.locator('article.xsc').evaluateAll(a=>a.every(x=>/Beginner|Intermediate|Senior Admin/.test(x.innerText)&&x.querySelector('.xex'))));
 for(const x of['Beginner','Intermediate','Senior Admin']){await p.selectOption('[data-win=scn-lvl]',x);const k=L.filter(l=>l.lvl===x).length;ok('difficulty '+x+': '+k,k>0&&await cards()===k);}await p.selectOption('[data-win=scn-lvl]','');
 for(const x of['Networking','Load Balancing & TLS','Security & IAM','Serverless & Storage','Outage Troubleshooting']){await p.selectOption('[data-win=scn-cat]',x);const k=L.filter(l=>l.cat===x).length;ok('category '+x+': '+k,k>0&&await cards()===k);}await p.selectOption('[data-win=scn-cat]','');
 for(const x of G?['ACE','CDL']:['ARC','FND']){await p.selectOption('[data-win=scn-track]',x);const k=L.filter(l=>l.certs.some(c=>c[0]===x)).length;ok('certification '+x+': '+k,k>0&&await cards()===k);}await p.selectOption('[data-win=scn-track]','');
 await p.fill('[data-win=scn-q]','certificate');ok('search narrows the list',await cards()>0&&await cards()<25);await w('scnAll');ok('clear filters',await cards()===25);await p.screenshot({path:OUT+'/v12-library.png',fullPage:true});
 const ban=await ev(G=>Object.keys(VIEWS).filter(v=>v!=='labs').filter(v=>{UI.view=v;const h=VIEWS[v]();return /What is this used for/.test(h)&&!/Exam topics:/.test(h);}),G);ok('every service banner lists its exam topics',ban.length===0,ban);await ev(()=>{UI.view='labs';render();});

 console.log('all 25 scenarios');
 const pos=()=>ev(G=>S.lab?(G?S.lab.passed:S.lab.done):-1,G);
 for(const l of L){const e0=errs.length;await nav('labs');await p.locator('article.xsc[data-scn="'+l.id+'"] button').first().click();if(await isOpen())await submit();await p.waitForTimeout(30);
  const at0=await pos();if(at0!==0){ok(l.id+' loads',false,{at0});continue;}
  const self=await ev(id=>LABS.find(x=>x.id===id).steps.every(s=>s.solve),l.id);if(!self){ok(l.id+' loads at objective 1 of '+l.n+' (solved step by step in oci-ui.mjs)',errs.length===e0);continue;}
  const seen=[];for(let i=0;i<l.n;i++){await ev(()=>{commit('');});if(await pos()!==i){seen.push('objective '+(i+1)+' was already met');break;}await nav('labs');if(G)await act('labSolve');else await p.locator('#lab [data-act=labSolve]').click();await p.waitForTimeout(15);if(await pos()!==i+1){seen.push('objective '+(i+1)+' not verified after its fix');break;}}
  const done=await ev(id=>W.labDone(id),l.id);ok(l.id+': '+l.n+' objectives verify only after the fix',!seen.length&&done&&errs.length===e0,{seen,done,e:errs.slice(e0)});}
 ok('library marks them completed',await ev(()=>LABS.filter(l=>W.labDone(l.id)).length)>=(G?25:19));

 console.log('wrong fixes are not accepted');
 const start=async id=>{await ev(id=>{startLab(id);commit('');},id);},doit=async n=>{for(let i=0;i<n;i++)await ev(()=>{A.labSolve('');});};
 if(G){await start('s-sql');await doit(1);await ev(()=>{S.sqls[0].authNets=['0.0.0.0/0'];commit('');});ok('Cloud SQL open to the world does not pass',await pos()===1);
  await start('s-hc');await doit(2);await ev(()=>{const f=byName('firewall','allow-health-check');f.ranges=['0.0.0.0/0'];commit('');});ok('health check rule open to the world does not pass',await pos()===2);
  await start('s-sa');await doit(1);await ev(()=>{saveBinding({principal:S.principals.find(x=>x.name.startsWith('app-sa')).id,role:'roles/storage.objectViewer',resource:'project'});commit('');});ok('project-wide viewer does not pass',await pos()===1);
  await start('s-nat');await doit(1);await ev(()=>{const v=S.vms[0];saveVm(Object.assign({},v,{ext:true}),v.id);commit('');});ok('external IP instead of Cloud NAT does not pass',await pos()===1);}
 else{await start('s-adb');await doit(1);await ev(()=>{byId('sl-db').rules.push(R('ingress','tcp','0.0.0.0/0',1522,1522,''));commit('');});ok('database port open to everyone does not pass',await pos()===1);
  await start('s-verbs');await doit(1);await ev(()=>{const x=byId('pol-docs');x.statements=x.statements.map(s=>s.replace('AppAdmins to inspect','AppAdmins to manage'));commit('');});ok('manage instead of read does not pass',await pos()===1);
  await start('s-dgfn');await doit(2);await ev(()=>{S.policies.push({id:'pol-x',name:'too-wide',comp:'comp-root',statements:['Allow dynamic-group OrderFnDG to manage all-resources in tenancy']});commit('');});ok('tenancy-wide policy does not pass',await pos()===2);
  await start('s-stateless');await doit(1);await ev(()=>{byId('sl-api').rules=[R('ingress','tcp','0.0.0.0/0',8080,8080,''),egressAll()];commit('');});ok('API open to the internet does not pass',await pos()===1);}

 console.log('small screens and offline');
 await ev(()=>{loadPreset('full');render();});await p.setViewportSize({width:390,height:844});
 for(const v of['certs','logs','labs','browser','lb']){await ev(v=>{UI.view=v;render();},v);const o=await ev(()=>document.documentElement.scrollWidth-innerWidth);ok(v+' fits a phone screen',o<=1,o);if(v!=='lb')await p.screenshot({path:OUT+'/v12-phone-'+v+'.png'});}
 const h=fs.readFileSync(HTML,'utf8');ok('no external scripts, styles, fonts or imports in the file',!/<script[^>]+src=|<link[^>]+href=|@import|url\(\s*['"]?https?:|\bfetch\(|XMLHttpRequest|new WebSocket|sendBeacon/i.test(h));
 ok('zero console and page errors',!errs.length,errs.slice(0,5));ok('zero network requests',!net.length,net.slice(0,5));
 await b.close();console.log((G?'GCP':'OCI')+' v1.2: '+pass+' passed, '+bad+' failed');process.exit(bad?1:0);})().catch(e=>{console.error(e);process.exit(1);});
