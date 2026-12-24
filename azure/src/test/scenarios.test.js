/* Loads scenarios 7 to 25 in the engine, checks that each starts broken and that its worked solution completes it. Run: node scenarios.test.js */
const fs=require('fs'),path=require('path'),vm=require('vm');const src=f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8');
vm.runInThisContext(src('core.js')+'\n'+src('web.js')+'\n'+src('kql.js')+'\n'+src('scenarios.js')+'\n'+src('test/solutions.js')+'\n'+String.raw`
let n=0,bad=0;const ok=(v,m)=>{n++;if(!v){bad++;console.log('FAIL',m);process.exitCode=1;}};
ok(SCN.length===19&&Object.keys(META).length===6,'25 scenarios in total');ok(new Set(SCN.map(l=>l.id)).size===19,'unique ids');
const tick=(L,lab)=>scnTick(L,lab),begin=L=>{S=L.load();clock=null;if(S.appgws.length)seed();if(L.after)L.after();clock=null;LASTQ=null;const lab={id:L.id,step:0,ev:[],did:[]};tick(L,lab);return lab;};
const open=(L,lab)=>L.steps.filter((_,i)=>!lab.did[i]).map(s=>s.t).join(' | ');
for(const L of SCN){const T=L.id+' '+L.t+': ';
  ok(L.story.length>120&&L.w.length>60,T+'story and lesson');ok(L.steps.length>=3&&L.steps.every(s=>s.t&&s.h.length>20&&s.go&&typeof s.c==='function'),T+'objectives with hints');
  ok(LV[L.lvl]&&CATS.includes(L.cat)&&/^\d+ min$/.test(L.time),T+'level, category, time');ok(L.ct.length&&L.ct.every(t=>exTag(t).domain),T+'exam tags');
  let lab=begin(L);ok(lab.step<L.steps.length&&!lab.did.every(Boolean),T+'is not solved at the start');ok(lab.did.filter(Boolean).length===0,T+'no objective is ticked at the start: '+lab.did);
  const before=JSON.stringify(S);ok(!tick(L,lab)&&JSON.stringify(S)===before,T+'checking changes nothing');
  ok(JSON.stringify(normalize(JSON.parse(before)).certs)===JSON.stringify(S.certs),T+'survives export and import');
  const rec=lab=>DRIVER((t,d)=>{lab.ev.push({t,...d});tick(L,lab);});
  /* 1: look first, then repair, then test again */
  if(L.id!=='l21'){SOLVE[L.id][1](rec(lab));ok(lab.did.some(Boolean)||!L.steps[0].st||L.id==='l22',T+'reproducing the fault is noticed');ok(!lab.did.every(Boolean),T+'looking alone does not solve it');}
  SOLVE[L.id][0]();tick(L,lab);SOLVE[L.id][1](rec(lab));tick(L,lab);ok(lab.did.every(Boolean)&&lab.step===L.steps.length,T+'solved. Still open: '+open(L,lab));
  /* 2: repair at once, without looking. This must not lead to a dead end */
  lab=begin(L);SOLVE[L.id][0]();tick(L,lab);SOLVE[L.id][1](rec(lab));tick(L,lab);const left=open(L,lab);ok(!left,T+'solved without reproducing it first. Still open: '+left);
}
/* the traps: a careless repair must not count */
const trap=(id,f,i,m)=>{const L=SCN.find(l=>l.id===id),lab=begin(L);f(DRIVER((t,d)=>lab.ev.push({t,...d})));tick(L,lab);ok(!lab.did[i],id+' trap: '+m);};
trap('l8',()=>{const x=get('nsgs','n_web');x.rules=x.rules.filter(r=>r.access!=='Deny');},2,'deleting the Deny rule opens the subnet');
trap('l11',()=>{get('routeTables','rt_db').routes=[];},2,'removing the route alone is not enough');
trap('l14',()=>{const c=putCert({name:'w',rgId:'',domain:'*.company.local'});certDates(c,'Active');lisOn(443).certId=c.id;},1,'the wildcard does not cover pay.eu');
trap('l14',()=>{lisOn(443).certId='kv_dev';},1,'the dev wildcard is the wrong one');
trap('l15',()=>{const g=S.appgws[0];g.listeners.push({id:'lx',name:'h',proto:'HTTPS',port:443,certId:''});g.rules.push({id:'rx',listenerId:'lx',path:'/api/*',poolId:'bp_web'});},2,'a rule for one folder leaves the home page at 404');
trap('l16',()=>{get('nsgs','n_web').rules=[];},2,'removing all rules opens the subnet');
trap('l17',()=>{S.wafs[0].on=false;},1,'switching the WAF off');
trap('l17',()=>{S.wafs[0].rules=S.wafs[0].rules.filter(r=>r.kind!=='ip');},2,'removing the IP block lets the scanner in');
trap('l18',()=>{S.assignments.push({id:'q',principalId:'mi_rep',roleId:'role_owner',scopeType:'sub',scopeId:''});},1,'Owner does not read blobs');
trap('l18',()=>{S.assignments.push({id:'q',principalId:'mi_rep',roleId:'role_sbdr',scopeType:'sub',scopeId:''});},2,'a reader on the whole subscription is too much');
trap('l19',()=>{S.storage[0].allowAnon=false;},2,'turning everything off breaks the logo');
trap('l20',()=>{get('storage','st_1').netDefault='Allow';},1,'opening the firewall');
trap('l22',()=>{putFwRule(S.wafs[0],{kind:'ip',val:'198.51.100.0/24',act:'block'});},4,'blocking the whole range hits customers');
trap('l22',d=>d.query('NSGFlowLogs'),0,'listing everything is not a filter');
trap('l24',()=>{const x=get('nsgs','n_gw');x.rules=[rule('Allow-All','Inbound',100,'Allow','Any','*','*')];},5,'allow everything');
trap('l25',()=>{get('nsgs','n_db').rules=[];},3,'removing the database rules');
/* every step order is possible for the multi-fault scenarios: a repaired part stays ticked while others are open */
{const L=SCN.find(l=>l.id==='l23'),lab=begin(L);certDates(S.certs[0],'Active');tick(L,lab);ok(lab.did[2]&&!lab.did[0]&&lab.step===0,'l23: repairs count in any order');certDates(S.certs[0],'Expired');tick(L,lab);ok(!lab.did[2],'l23: an objective is lost when the fault comes back');}
console.log(n+' scenario checks, '+bad+' failed');
`,{filename:'scenarios.js'});
