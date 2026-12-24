// node scenarios.test.js : every scenario starts unsolved, is not solved by doing nothing, and is completed by its worked solution
const fs=require('fs'),vm=require('vm'),p=f=>fs.readFileSync(__dirname+'/../src/'+f+'.js','utf8');
const src=['1-engine','1-web','1c-logfilter','2-presets','2b-scenarios'].map(p).join('\n')+require('./solutions.js')+String.raw`
let pass=0,fail=0;const ok=(c,m)=>{c?pass++:(fail++,console.log('FAIL',m))};
ok(LABS.length===25,'25 scenarios');ok(new Set(LABS.map(l=>l.t)).size===25,'titles are unique');
for(const l of[0,1,2])ok(LABS.filter(x=>x.lvl===l).length>=4,'level '+LV[l]);for(const c of CATS)ok(LABS.filter(x=>x.cat===c).length>=2,'category '+c);
LABS.forEach((L,i)=>{const n=i+1,name=n+' '+L.t;
 ok(LV[L.lvl]&&CATS.includes(L.cat)&&L.ct.length>=2&&L.ct.every(t=>exTag(t).domain)&&L.story.length>60&&L.steps.length>=4&&L.hints.length>=3&&L.obj.length>=4&&/min$/.test(L.time),name+': complete card');
 HEALTH={};RATE={};L.start();S.lab=i;S.labDone={};refreshHealth();const d=checkLab();ok(!d.every(Boolean)&&d.filter(Boolean).length<=2,name+': starts unsolved ('+d.filter(Boolean).length+' of '+d.length+')');
 ok(JSON.parse(JSON.stringify(S)).lab===i,name+': state can be saved');
 for(const o of L.obj){let r;try{r=o[1]()}catch(e){r=e}ok(!(r instanceof Error),name+': objective throws: '+o[0]+' '+(r&&r.message))}
 if(SOL[n]){try{SOL[n]()}catch(e){ok(false,name+': solution threw '+e.stack.slice(0,300))}refreshHealth();checkLab();const e=checkLab();L.obj.forEach((o,k)=>ok(e[k],name+': objective '+(k+1)+' not met: '+o[0]))}
});
/* the faults in the senior scenarios appear one at a time, in the promised order */
LABS[22].start();S.lab=22;S.labDone={};refreshHealth();SOL[23]();ok(JSON.stringify(T.seen)===JSON.stringify(['ERR_CONNECTION_TIMED_OUT','ERR_CERT_DATE_INVALID','503 Service Unavailable','ok']),'23 error order '+T.seen);
LABS[24].start();S.lab=24;S.labDone={};SOL[25]();ok(/^Return/.test(T.second),'25 second fault '+T.second);
/* shortcuts that would dodge the lesson do not count */
LABS[13].start();S.lab=13;S.labDone={};vals(S.wafs)[0].at=[];T.go('https://app.company.local/api/orders');ok(!checkLab().slice(2).some(Boolean),'14: detaching the firewall is not a fix');
LABS[20].start();S.lab=20;S.labDone={};MK.sgRule(T.id('sgs','news-web-sg'),'in',{proto:'TCP',port:'80',peer:'0.0.0.0/0'});ok(!checkLab()[1]&&!checkLab()[2],'21: opening the servers to the world is not a fix');
LABS[16].start();S.lab=16;S.labDone={};S.roles['backup-role'].policies=['backup-write-policy'];ok(!checkLab()[2],'17: removing the guardrail is not a fix');
LABS[8].start();S.lab=8;S.labDone={};const N=T.id('nacls','edge-nacl');MK.naclRule(N,'in',{num:10,proto:'ALL',port:'ALL',cidr:'0.0.0.0/0',action:'ALLOW'});MK.naclRule(N,'out',{num:10,proto:'ALL',port:'ALL',cidr:'0.0.0.0/0',action:'ALLOW'});ok(!checkLab()[3],'9: allowing everything is not a fix');
console.log(pass+' passed, '+fail+' failed');if(fail)process.exitCode=1;
`;
vm.runInNewContext(src,{console,structuredClone,TextEncoder,URL,setTimeout,process});
