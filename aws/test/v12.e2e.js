// node v12.e2e.js [screenshot folder] : v1.2 features in a real browser, offline
const {chromium}=require('playwright-core'),fs=require('fs'),shots=process.argv[2];
(async()=>{const b=await chromium.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome'}),c=await b.newContext({viewport:{width:1440,height:900},offline:true}),p=await c.newPage();p.setDefaultTimeout(6000);
let n=0;const errs=[],net=[],ok=(x,m)=>{n++;if(!x)throw Error('FAIL '+m)};p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())});p.on('request',r=>{if(!/^(file|data|blob|about):/.test(r.url()))net.push(r.url())});
const nav=async v=>{await p.click('#side [data-x='+v+']')},main=()=>p.innerText('#main'),btn=(t,i=0)=>p.getByRole('button',{name:t,exact:true}).nth(i).click(),shot=async f=>{if(shots)await p.screenshot({path:shots+'/'+f+'.png'})},
 go=async u=>{await nav('browser');await p.fill('#weburl',u);await p.click('#webgo')},lock=()=>p.innerText('#lock'),code=()=>p.innerText('#weberr .ec'),q=async s=>{await p.fill('#lq',s);return p.innerText('#lcount')},rows=()=>p.locator('#lrows .log').count(),
 lay=async w=>{for(const s of[1024,1280,1440,1920]){await p.setViewportSize({width:s,height:900});const o=await p.evaluate(()=>{const m=document.querySelector('#main');return m.scrollWidth-m.clientWidth});ok(o<=1,w+' overflows by '+o+' at '+s)}await p.setViewportSize({width:1440,height:900})};
await p.goto('file://'+__dirname+'/../aws-simulator.html');await p.selectOption('#preset','full');

/* padlock and certificate errors, by clicking */
await go('https://app.company.local/');ok(/^Secure/.test(await lock())&&await p.locator('#lock.s').count()===1,'green padlock');await p.click('#lock');let t=await p.innerText('#certbox');ok(/Connection is secure/.test(t)&&/\*\.company\.local/.test(t)&&/Amazon RSA 2048/.test(t)&&/Name matches app\.company\.local/.test(t),'certificate details');await lay('browser');await shot('browser-padlock');
await nav('acm');ok(await p.locator('[data-cert]').count()===1,'seeded certificate');await btn('Simulate Expired Cert');ok(/Expired/.test(await main()),'expired pill');await go('https://app.company.local/');ok(/ERR_CERT_DATE_INVALID/.test(await code())&&/Not secure/.test(await lock()),'expired');t=await p.innerText('#weberr');ok(/Your connection is not private/.test(t)&&/\*\.company\.local/.test(t),'expired text');await shot('browser-expired');await btn('Open Certificate Manager (ACM)');
await btn('Renew certificate');await btn('Request certificate');await p.fill('#ov [name=domain]','www.company.local');await p.click('#ov button[type=submit]');ok(/Pending validation/.test(await main()),'pending');await btn('Create records in Route 53');ok(!/Pending validation/.test(await main()),'issued');
const pick=l=>p.locator('select[data-c=lcert]').first().selectOption({label:l});await pick('www.company.local (issued)');ok(/name mismatch/.test(await main()),'mismatch is visible in ACM');await go('https://app.company.local/');ok(/ERR_CERT_COMMON_NAME_INVALID/.test(await code()),'mismatch');ok(!/_[0-9a-f]{8}/.test(await p.innerText('.brw')),'validation records are not bookmarks');
await nav('alb');await pick('No certificate');ok(/no certificate/.test(await main()),'ALB page shows it');await go('https://app.company.local/');ok(/ERR_SSL_PROTOCOL_ERROR/.test(await code())&&/No TLS certificate is bound/.test(await p.innerText('#weberr')),'missing');await nav('acm');await pick('*.company.local, company.local (issued)');await go('https://app.company.local/');ok(/^Secure/.test(await lock()),'fixed');
await nav('acm');await p.locator('[data-cert="*.company.local"]').getByRole('button',{name:'Delete'}).click();ok(/in use/.test(await p.innerText('#toast')),'a certificate in use cannot be deleted');await lay('acm');await shot('acm');

/* CloudWatch filter patterns */
await nav('logs');await p.click('#cwsheet summary');ok(await p.locator('.qx').count()>=16,'cheat sheet');await shot('logs-cheatsheet');const qs=await p.locator('.qx').allInnerTexts();for(let i=0;i<qs.length;i++){await p.locator('.qx').nth(i).click();ok(await p.inputValue('#lq')===qs[i]&&/ events/.test(await p.innerText('#lcount')),'cheat '+qs[i])}
ok(/JSON pattern/.test(await q('{ $.status >= 500 }'))&&await rows()>=1,'numeric');ok(/^0 of/.test(await q('{ $.status = 999 }')),'none');ok(/Syntax error.*closing }/.test(await q('{ $.status = 503'))&&await rows()===0,'syntax error');ok(/closing quote/.test(await q('"abc')),'quote error');ok(/No event here has \$\.Status.*try \$\.status/s.test(await q('{ $.Status = 503 }')),'field name hint');
await q('{ $.level = "ERROR" }');ok(await p.locator('#lrows .log:not(.ERROR)').count()===0&&await rows()>0,'only errors');await p.locator('#lrows .log > button').first().click();await p.locator('.jev summary').click();ok(/"level": "ERROR"/.test(await p.innerText('.jev')),'JSON fields');await p.locator('#lrows .x dd .lnk').first().click();ok(/^\{ \$\.level = "ERROR" && \$\.\w+ = .+ \}$/.test(await p.inputValue('#lq'))&&!/Syntax/.test(await p.innerText('#lcount')),'click a value extends the pattern: '+await p.inputValue('#lq'));
ok(/space-delimited/.test(await q('[..., action="REJECT", status]')),'space pattern');await q('status=503');ok(!/Syntax/.test(await p.innerText('#lcount')),'simple search still works');await lay('logs');

/* EC2 draining */
await nav('alb');await p.locator('[data-tg=web-tg]').getByRole('button',{name:'Deregister'}).first().click();ok(/draining/.test(await p.innerText('[data-tg=web-tg]')),'draining is shown');

/* library */
await nav('labs');ok(await p.locator('#lib .card').count()===25&&/All 25/.test(await p.innerText('#libn')),'25 cards');await lay('library');await shot('library');
let sum=0;for(const v of['0','1','2']){await p.selectOption('#lib-lvl',v);const k=await p.locator('#lib .card').count();ok(k>=4,'level '+v);sum+=k}ok(sum===25,'levels add up');await btn('Clear');
sum=0;for(const v of['Networking','Load Balancing & TLS','Security & IAM','Serverless & Storage','Outage Troubleshooting']){await p.selectOption('#lib-cat',v);sum+=await p.locator('#lib .card').count()}ok(sum===25,'categories add up');await btn('Clear');
for(const v of['CLF','SAA','SOA','SAA1']){await p.selectOption('#lib-ex',v);const k=await p.locator('#lib .card').count();ok(k>=3&&k<=25,'exam '+v+' '+k)}await btn('Clear');await p.fill('#libq','expired');ok(await p.locator('#lib .card').count()>=1&&await p.inputValue('#libq')==='expired','search');await p.fill('#libq','zzz');ok(/No scenario matches/.test(await main()),'no match');await btn('Clear filters');
await p.click('#exmap summary');ok(/SOA-C03/.test(await p.innerText('#exmap'))&&/Not simulated/.test(await p.innerText('#exmap')),'exam map');
await btn('Start with an empty account');ok(await p.evaluate(()=>vals(S.vpcs).length===0&&S.lab===null&&UI.view==='overview'),'blank playground');

/* all 25 scenarios: load by button, visit every page, solve, and see the page say so */
await p.evaluate(s=>{const e=document.createElement('script');e.textContent=s;document.head.append(e)},require('./solutions.js'));
for(let i=0;i<25;i++){await nav('labs');const back=p.getByRole('button',{name:'All labs'});if(await back.count())await back.click();await p.locator('#lib .card').nth(i).locator('.bt2 .b.p').click();
 ok(await p.evaluate(()=>S.lab)===i&&await p.locator('.obj li').count()>=4,'scenario '+(i+1)+' loads');ok(await p.locator('.obj li.y').count()<=2,'scenario '+(i+1)+' starts unsolved');ok(await p.locator('.ex .xt').count()>=2,'exam tags');
 if([7,10,22].includes(i))await shot('scenario-'+(i+1));if(i===22)await lay('scenario 23');
 await p.evaluate(()=>{for(const v in VIEWS)nav(v)});if(i>=6){await p.evaluate(k=>{SOL[k]();commit()},i+1);await p.evaluate(()=>{for(const v in VIEWS)nav(v)});await nav('labs');ok(await p.locator('.obj li:not(.y)').count()===0&&/Scenario complete/.test(await main()),'scenario '+(i+1)+' completes in the page')}
 ok(!errs.length,'scenario '+(i+1)+' errors '+errs)}
await nav('labs');await btn('All labs');ok(/19 of 25 completed/.test(await main()),'progress is remembered');

/* scenario 9 by hand, the way a learner would do it */
await p.locator('#lib .card').nth(8).locator('.bt2 .b.p').click();await go('https://pay.company.local/');ok(/TIMED_OUT/.test(await code()),'9 timeout');await nav('logs');await q('{ $.action = "REJECT" }');ok(await p.inputValue('#lq')==='{ $.action = "REJECT" }'&&/2 of|dots/.test(await p.innerHTML('#labbar'))&&await p.locator('#labbar .dots .y').count()>=2,'9 the query ticks the objective');
await nav('nacls');const f=p.locator('.card',{hasText:'edge-nacl'}).locator('form[data-f=naclr]');await f.locator('[name=dir]').selectOption('out');await f.locator('[name=num]').fill('110');await f.locator('[name=port]').fill('1024-65535');await f.locator('[name=cidr]').fill('0.0.0.0/0');await f.locator('button').last().click();await go('https://pay.company.local/');ok(/^Secure/.test(await lock()),'9 loads');await nav('labs');ok(/Scenario complete/.test(await main()),'9 complete by hand');

/* a state saved by v1.1 */
await p.selectOption('#preset','full');await p.evaluate(()=>{const s=JSON.parse(JSON.stringify(S));delete s.certs;delete s.webs;delete s.lastQ;vals(s.albs).forEach(a=>a.listeners.forEach(l=>delete l.cert));importText(JSON.stringify(s))});await go('https://app.company.local/');ok(/^Secure/.test(await lock()),'v1.1 state');
await p.waitForTimeout(400);await p.reload();ok(await p.evaluate(()=>Object.keys(S.certs).length)===1,'state survives a reload');
console.log('assertions',n,'errors',errs.length,errs,'network requests',net.length);await b.close();if(errs.length||net.length)process.exitCode=1})().catch(e=>{console.log(e.stack.slice(0,900));process.exit(1)});
