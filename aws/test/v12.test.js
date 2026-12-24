// node v12.test.js : CloudWatch filter patterns and TLS certificates at engine level
const fs=require('fs'),vm=require('vm'),p=f=>fs.readFileSync(__dirname+'/../src/'+f+'.js','utf8');
const src=['1-engine','1-web','1c-logfilter','2-presets','2b-scenarios'].map(p).join('\n')+String.raw`
let n=0;const ok=(c,m)=>{n++;if(!c)throw new Error('FAIL '+m)},eq=(a,b,m)=>ok(JSON.stringify(a)===JSON.stringify(b),m+': got '+JSON.stringify(a)+' want '+JSON.stringify(b));
const L=(msg,f,level='INFO')=>({msg,f:f||{},level,group:'g'}),hit=(q,l)=>{const c=cwCompile(q);if(c.err)throw Error(q+' -> '+c.err);return c.test(l)},err=q=>cwCompile(q).err;
const a=L('GET /x 503',{status:503,path:'/api/orders',ip:'10.0.1.7',flag:true,nothing:null,nested:{k:'v'}},'ERROR');
/* JSON patterns */
for(const[q,w]of[['{ $.status = 503 }',1],['{ $.status != 503 }',0],['{ $.status > 502 }',1],['{ $.status >= 503 }',1],['{ $.status < 503 }',0],['{ $.status <= 503 }',1],['{$.status=503}',1],['{ $.level = "ERROR" }',1],['{ $.level = "error" }',0],['{ $.level = ERROR }',1],['{ $.path = "/api*" }',1],['{ $.path = "*orders" }',1],['{ $.path = "/api" }',0],['{ $.ip = "10.0.*" }',1],['{ $.status = 5e2 }',0],['{ $.status = 503 && $.level = "ERROR" }',1],['{ $.status = 200 && $.level = "ERROR" }',0],['{ $.status = 200 || $.level = "ERROR" }',1],['{ ($.status = 200 || $.status = 503) && $.path = "/api*" }',1],['{ $.status = 200 && $.status = 503 || $.level = "ERROR" }',1],['{ $.status = 200 && ($.status = 503 || $.level = "ERROR") }',0],['{ $.missing NOT EXISTS }',1],['{ $.status NOT EXISTS }',0],['{ $.missing = "x" }',0],['{ $.missing != "x" }',0],['{ $.flag IS TRUE }',1],['{ $.flag IS FALSE }',0],['{ $.nothing IS NULL }',1],['{ $.nested.k = "v" }',1],['{ $.path = %^/api/% }',1],['{ $.path = %^/web% }',0],['{ $.message = "GET*" }',1],['{ $.ip > 5 }',0]])eq(hit(q,a),!!w,q);
/* space-delimited patterns, on a real flow log line */
const fl=L('2 123456789012 eni-1 203.0.113.9 10.0.1.5 50000 22 6 1 60 1 2 REJECT OK',{action:'REJECT'},'WARN'),ac=L('https 2026-01-01T00:00:00Z app/x 1.2.3.4:5 10.0.0.1:80 0.001 0.002 0.001 502 502 "GET https://a:443/ HTTP/1.1"',{});
for(const[q,l,w]of[['[version, account, eni, source, destination, srcport, destport="22", protocol, packets, bytes, start, end, action="REJECT", status]',fl,1],['[..., action="REJECT", status]',fl,1],['[..., action="ACCEPT", status]',fl,0],['[a, b, c]',fl,0],['[v, acct, eni, src = 203.0.*, ...]',fl,1],['[v, acct, eni, src, dst, sp, dp = 22 || dp = 3389, ...]',fl,1],['[v, acct, eni, src, dst, sp, dp != 22, ...]',fl,0],['[v, acct, eni, src, dst, sp > 49151, ...]',fl,1],['[type, time, elb, client, target, t1, t2, t3, code=5*, tcode, request="GET*"]',ac,1],['[type, time, elb, client, target, t1, t2, t3, code=2*, ...]',ac,0]])eq(hit(q,l),!!w,q);
/* term patterns, and the older simulator syntax */
for(const[q,w]of[['"GET /x"',1],['"GET /y"',0],['GET 503',1],['GET -503',0],['?404 ?503',1],['?404 ?405',0],['-"GET /x"',0],['%5\\d\\d%',1],['status=503',1],['status=5xx',1],['path=/api',1],['/get/i',1],['-/orders/',1],['503 /GET/ -reject',1],['',1]])eq(hit(q,a),!!w,'term '+q);
/* errors say what to do */
for(const[q,re]of[['{ $.status = 503',/closing }/],['$.status = 503',/braces/],['$.status = 503 }',/braces|opening/],['{ $.status = }',/value is missing/],['{ $.status }',/Expected =/],['{ status = 503 }',/not a field.*\$\.status/],['{ $.a == 1 }',/single =/],['{ $.a = "x }',/closing quote/],['{ $.a = 1 and $.b = 2 }',/&& instead of and/],['{ $.a = 1 or $.b = 2 }',/\|\| instead of or/],['{ $.a = 1 & $.b = 2 }',/Use &&/],['{ $.a > "x" }',/number/],['{ ($.a = 1 }',/closing \)/],['{ }',/empty/],['{ { $.a = 1 } }',/one pair/],['{ $.a contains "x" }',/does not have "contains"/],['"unclosed',/closing quote/],['[a, b',/closing \]/],['[a, , b]',/Field 2 is empty/],['[..., a, ...]',/only once/],['/(/',/not valid/],['{ $ = 1 }',/starts with \$\./],['{ $.a = %x }',/both ends/],['{ $.a = 1 $.b = 2 }',/Join conditions/]])ok(re.test(err(q)),q+' -> '+err(q));
ok(cwCompile('{ $.status = 503').test(a)===false,'a broken pattern matches nothing');for(const[,l]of CWCHEAT)for(const[q]of l)ok(!err(q),'cheat sheet: '+q);
/* certificate names */
for(const[c,h,w]of[['*.company.local','app.company.local',1],['*.company.local','APP.company.local',1],['*.company.local','company.local',0],['*.company.local','a.b.company.local',0],['*.company.local','evilcompany.local',0],['company.local','company.local',1],['www.company.local','shop.company.local',0]])eq(nameHit(c,h),!!w,c+' vs '+h);
/* the browser outcome for each certificate state */
buildFull(false);const alb=vals(S.albs)[0],l=alb.listeners.find(x=>x.proto==='HTTPS'),U='https://app.company.local/';let r=browse(U);
ok(r.ok&&r.cert.domain==='*.company.local'&&r.cert.issuer.startsWith('Amazon'),'the default site has a valid certificate');const good=l.cert;
certSet(good,'EXPIRED');r=browse(U);eq([r.ok,r.code,r.go],[false,'ERR_CERT_DATE_INVALID','acm'],'expired');ok(/\*\.company\.local/.test(r.why)&&/new certificate/.test(r.fix),'expired names the certificate and the fix');
const pend=MK.cert({domain:'app.company.local'});l.cert=pend;r=browse(U);eq(r.code,'ERR_CERT_DATE_INVALID','pending');ok(/PENDING_VALIDATION/.test(r.why)&&/validation/.test(r.fix),'pending text');
certValidate(pend);ok(S.certs[pend].status==='ISSUED'&&vals(S.zones)[0].records.some(x=>x.name.startsWith('_')&&/acm-validations\.aws$/.test(x.val)),'DNS validation adds the CNAME');ok(browse(U).ok,'issued after validation');
l.cert=MK.cert({domain:'www.company.local',status:'ISSUED'});r=browse(U);eq(r.code,'ERR_CERT_COMMON_NAME_INVALID','mismatch');ok(/www\.company\.local/.test(r.why)&&/app\.company\.local/.test(r.why),'mismatch names both');
l.cert=MK.cert({domain:'www.company.local',sans:['app.company.local'],status:'ISSUED'});ok(browse(U).ok,'a SAN is enough');
l.cert=MK.cert({domain:'www.company.local',status:'EXPIRED'});eq(browse(U).code,'ERR_CERT_COMMON_NAME_INVALID','the name is checked before the dates, as Chrome does');
l.cert='';r=browse(U);eq([r.code,r.status],['ERR_SSL_PROTOCOL_ERROR',0],'missing');ok(/No TLS certificate is bound/.test(r.why),'missing text');ok(browse('http://app.company.local/').ok,'plain HTTP does not need a certificate');
eq(S.logs.filter(x=>x.group==='/aws/alb/connection-logs'&&x.level==='WARN').length>=5,true,'failed handshakes are in the connection log');
/* the traffic simulator is like curl -k: it needs a certificate but does not judge it */
const req={src:'internet',dst:'alb:'+alb.id,proto:'HTTPS',port:443,path:'/'};ok(!simulate(req).ok,'no certificate fails for every client');l.cert=MK.cert({domain:'x.example.com',status:'EXPIRED'});ok(simulate(req).ok,'curl -k ignores name and date');
/* requests */
for(const[d,re]of[['',/Enter a domain/],['*.*.local',/not a valid/],['a.*.local',/not a valid/],['bad name!',/not a valid|valid/]]){let e='';try{MK.cert({domain:d})}catch(x){e=x.message}ok(re.test(e),'cert "'+d+'" '+e)}
S.zones={};let e='';try{certValidate(MK.cert({domain:'a.company.local'}))}catch(x){e=x.message}ok(/No Route 53 hosted zone/.test(e),'validation needs a zone');
/* states saved by v1.1 have no certificates */
buildFull(false);const old=JSON.parse(JSON.stringify(S));delete old.webs;old.certs={};vals(old.albs)[0].listeners.forEach(x=>delete x.cert);adoptCerts(old);S=old;S.webs=[];ok(browse(U).ok,'an old state still loads over HTTPS');
/* every built-in architecture works over HTTPS */
for(const k in ARCHS){ARCHS[k].fn();ok(browse(ARCHS[k].url).ok,'architecture '+k)}
/* draining */
buildFull(false);const t=vals(S.tgs).find(x=>x.type==='instance'),i=t.targets[0];ok(drainTarget(t,i)&&draining(t).length===1&&S.flags.drained[0]==='web-1','draining');
/* exam tags */
ok(Object.keys(SVC_EXAM).every(k=>SVC_EXAM[k].split(' ').every(x=>exTag(x).domain)),'every service has valid exam domains');
console.log(n+' v1.2 filter and certificate assertions passed');
`;
vm.runInNewContext(src,{console,structuredClone,TextEncoder,URL});
