
const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=['1-engine.js','1-web.js','2-presets.js'].map(f=>fs.readFileSync(__dirname+'/../src/'+f,'utf8')).join('\n');
const T=`
let n=0;const ok=(c,m)=>{n++;if(!c)throw new Error('FAIL '+m)};
const E=nm=>vals(S.ec2).find(e=>e.name===nm), SG=nm=>vals(S.sgs).find(e=>e.name===nm), RT=nm=>vals(S.rts).find(e=>e.name===nm), AC=nm=>vals(S.nacls).find(e=>e.name===nm);
const sim=(src,dst,x={})=>simulate({src,dst,proto:'HTTP',port:80,path:'/',...x});const last=r=>r.hops[r.hops.length-1];
ok(cidr('10.0.0.0/8').end===ip2n('10.255.255.255'),'end');ok(cidr('0.0.0.0/0').size===2**32,'all');ok(!cidr('10.0.0/8')&&!cidr('256.0.0.0/8')&&!cidr('1.1.1.1/33'),'bad');ok(inCidr('255.255.255.255','255.255.255.255/32'),'32');
ok(lpm([{cidr:'0.0.0.0/0',target:'a'},{cidr:'10.0.0.0/8',target:'b'},{cidr:'10.1.0.0/16',target:'c'}],'10.1.2.3').target==='c','lpm');
ok(wild('s3:Get*','s3:getobject',1)&&!wild('s3:Get*','s3:PutObject',1)&&wild('a*b?d','aXXbcd'),'wild');
let x=buildFull(false);ok(S.logs.length>30,'seed');ok(S.logs.some(l=>l.f.status===503),'seed503');
let h=tgHealth(S.tgs[x.tg]);ok(h[0].state==='healthy'&&h[1].state==='unhealthy','health '+JSON.stringify(h));
let A='alb:'+x.lb;let r=sim('internet',A);ok(r.status===200&&r.target==='web-1','alb');r=sim('internet',A,{path:'/api/x'});ok(r.status===200&&r.target==='orders-api','lambda tg');
S.lambdas['orders-api'].behavior='error';ok(sim('internet',A,{path:'/api/x'}).status===502,'502');
E('web-2').app='ok';let c={};for(let i=0;i<10;i++){r=sim('internet',A);c[r.target]=(c[r.target]||0)+1}ok(c['web-1']===5&&c['web-2']===5,'rr');
E('web-1').app='timeout';E('web-2').state='stopped';r=sim('internet',A);ok(r.status===503,'503');E('web-1').app='ok';E('web-2').state='running';
r=sim('ec2:'+E('web-1').id,'ec2:'+E('internal-api').id,{port:8080});ok(r.ok,'tgw '+JSON.stringify(last(r)));
const back=RT('shared-private-rt');const sv=back.routes;back.routes=sv.slice(0,1);r=sim('ec2:'+E('web-1').id,'ec2:'+E('internal-api').id,{port:8080});ok(!r.ok&&last(r).name==='Return route table','return rt');back.routes=sv;
const g=vals(S.tgws)[0],gr=g.routes;g.routes=[gr[0]];r=sim('ec2:'+E('web-1').id,'ec2:'+E('internal-api').id,{port:8080});ok(!r.ok&&last(r).name==='Transit gateway','tgw route');g.routes=gr;
r=sim('ec2:'+E('web-1').id,'internet',{proto:'HTTPS',port:443});ok(r.ok&&r.hops.some(h=>h.name==='NAT gateway'),'nat');
r=sim('ec2:'+E('web-1').id,A);ok(r.ok,'hairpin '+JSON.stringify(last(r)));
r=sim('internet','ec2:'+E('bastion').id,{proto:'TCP',port:22});ok(!r.ok&&last(r).code==='sg-in','ssh');
r=sim('internet','ec2:'+E('web-1').id);ok(!r.ok&&last(r).name==='Public address','priv');
/* stateless NACL: allow in 80 only, no ephemeral out */
const v=E('bastion').vpc,ac=MK.nacl({name:'tight',vpc:v});S.subnets[E('bastion').subnet].nacl=ac;MK.naclRule(ac,'in',{num:100,proto:'TCP',port:'80',cidr:'0.0.0.0/0',action:'ALLOW'});
r=sim('internet',A);ok(!r.ok&&/Return traffic/.test(last(r).name),'nacl stateless');MK.naclRule(ac,'out',{num:100,proto:'TCP',port:'1024-65535',cidr:'0.0.0.0/0',action:'ALLOW'});r=sim('internet',A);ok(r.status===503,'nacl blocks health '+r.status+JSON.stringify(last(r)));
MK.naclRule(ac,'out',{num:110,proto:'TCP',port:'80',cidr:'10.0.0.0/16',action:'ALLOW'});MK.naclRule(ac,'in',{num:110,proto:'TCP',port:'1024-65535',cidr:'0.0.0.0/0',action:'ALLOW'});ok(sim('internet',A).status===200,'nacl fixed');
MK.naclRule(ac,'in',{num:50,proto:'TCP',port:'80',cidr:'203.0.113.0/24',action:'DENY'});r=sim('internet',A);ok(!r.ok&&/Rule 50 DENY/.test(last(r).rule),'nacl order');ok(S.logs.at(-1).f.action==='REJECT','reject log');
/* s3 + iam */
r=sim('internet','s3:acme-app-assets',{key:'index.html'});ok(r.status===403,'anon');r=sim('internet','s3:acme-app-assets',{key:'index.html',who:'user:alice'});ok(r.status===200,'alice');r=sim('internet','s3:acme-app-assets',{key:'nope',who:'user:alice'});ok(r.status===404,'404');
S.buckets['acme-app-assets'].policy=pdoc(stmt('p','Allow',['s3:GetObject'],['arn:aws:s3:::acme-app-assets/*'],'*'));ok(evalIam('anon','s3:GetObject','arn:aws:s3:::acme-app-assets/a').kind==='bpa','bpa');S.buckets['acme-app-assets'].bpa=false;ok(evalIam('anon','s3:GetObject','arn:aws:s3:::acme-app-assets/a').allow,'pub');
S.buckets['acme-app-assets'].policy.Statement.push(stmt('d','Deny','s3:*','*','*'));ok(evalIam('user:alice','s3:GetObject','arn:aws:s3:::acme-app-assets/a').kind==='explicit','deny');
let o=invoke('event-writer',{a:1});ok(o.ok&&Object.keys(S.buckets['acme-order-events'].objects).length===2,'writer');S.roles['lambda-events-role'].policies=[];o=invoke('event-writer',{});ok(!o.ok&&/not authorized/.test(o.error),'writer denied');
S.lambdas['event-writer'].trigger='S3';S.roles['lambda-events-role'].policies=['orders-write-policy'];const b4=Object.keys(S.buckets['acme-order-events'].objects).length;putObj('acme-order-events','x','1','t');ok(S.logs.some(l=>/Recursive/.test(l.msg)),'loop');ok(Object.keys(S.buckets['acme-order-events'].objects).length<b4+6,'bounded');
const bads=[()=>MK.vpc({name:'x',cidr:'10.0.0.1/16'}),()=>MK.vpc({name:'x',cidr:'10.0.0.0/8'}),()=>MK.subnet({name:'x',vpc:v,cidr:'10.9.0.0/24'}),()=>MK.subnet({name:'x',vpc:v,cidr:'10.0.1.0/25'}),()=>portOk('99-1'),()=>MK.bucket({name:'BAD'})];bads.forEach((f,i)=>{let t=0;try{f()}catch(e){t=1}ok(t,'validation'+i)});
/* broken + labs */
x=buildFull(true);A='alb:'+x.lb;S.lab=4;checkLab();ok(!Object.values(S.labDone).some(Boolean),'lab5 starts clean '+JSON.stringify(S.labDone));r=sim('internet',A);ok(!r.ok&&last(r).code==='route','fault1');MK.route(x.p.rtPub,'0.0.0.0/0',x.p.igw);r=sim('internet',A);ok(r.status===503&&/Security Group blocks/.test(last(r).detail),'fault2');MK.sgRule(x.web,'in',{proto:'TCP',port:'80',peer:x.alb});h=tgHealth(S.tgs[x.tg]);ok(h[0].state==='healthy'&&h[1].code===500,'fault3');S.ec2[x.w2].app='ok';sim('internet',A);ok(checkLab().every(Boolean),'lab5 done');
LABS.forEach((l,i)=>{l.start();S.lab=i;S.labDone={};const d=checkLab();ok(!d.every(Boolean),'lab start '+i);if(i!==2)ok(!d.some(Boolean),'lab clean '+i+d)});
console.log(n+' engine assertions passed');
`;vm.runInNewContext(src+T,{console,structuredClone,TextEncoder});