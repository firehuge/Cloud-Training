/* ============ KUSTO QUERY LANGUAGE (the part you use every day) ============
   [Table] | where <condition> | sort by col desc | take n | top n by col | count | distinct col
   | project a, b | summarize count() by col
   Text that does not look like KQL goes to the simpler filter in ui.js. */
const KQL_OPS=['where','filter','sort','order','take','limit','top','count','distinct','project','summarize'];
const KCOL={timegenerated:'ts',timestamp:'ts',type:'table',dstport:'dport',destport:'dport',destinationport:'dport',dstport_d:'dport',srcip:'src',sourceip:'src',srcaddr:'src',dstip:'dst',destip:'dst',destinationip:'dst',dstaddr:'dst',statuscode:'status',httpstatus:'status',httpstatus_d:'status',responsestatus:'status',clientip:'client',clientip_s:'client',requesturi:'path',uri:'path',uripath:'path',severitylevel:'level',severity:'level',msg:'message',nsgname:'nsg',nsgrule:'rule',rulename:'rule',operationname:'operation'};
const isKql=q=>{q=String(q||'').trim();return/^\|/.test(q)||/^(search|union)\b[^|]*\|/i.test(q)||TABLES.some(t=>new RegExp('^'+t+'\\s*(\\||$)','i').test(q));};
function kqlCol(l,name){const n=name.toLowerCase(),k=Object.keys(l).find(k=>k.toLowerCase()===n);if(k!==undefined)return l[k];const a=KCOL[n];return a===undefined?undefined:l[a];}
const kqlKnown=(rows,name)=>KCOL[name.toLowerCase()]!==undefined||rows.some(l=>Object.keys(l).some(k=>k.toLowerCase()===name.toLowerCase()));
function kqlLex(q){const t=[];let i=0;const at=n=>' (character '+(n+1)+')';while(i<q.length){const c=q[i],s=i;if(/\s/.test(c)){i++;continue;}if(q.startsWith('//',i)){const e=q.indexOf('\n',i);i=e<0?q.length:e;continue;}
  if(c==='"'||c==="'"||c==='@'&&/["']/.test(q[i+1]||'')){const raw=c==='@';if(raw)i++;const e=q[i++];let v='';while(i<q.length&&q[i]!==e){if(q[i]==='\\'&&!raw&&i+1<q.length){i++;v+=e==='"'&&/[dwsbDWSB.]/.test(q[i])?'\\'+q[i++]:q[i++];}else v+=q[i++];}if(i>=q.length)oops('Missing closing quote'+at(s));i++;t.push({k:'str',v,at:s});continue;}
  const two=q.slice(i,i+2);if(['==','!=','=~','!~','>=','<=','..'].includes(two)){t.push({k:two,at:s});i+=2;continue;}
  if(two==='&&'||two==='||')oops('KQL uses the word '+(two==='&&'?'and':'or')+' instead of '+two+at(s));
  if('|(),<>=*'.includes(c)){t.push({k:c,at:s});i++;continue;}
  let m=/^-?\d+(?:\.\d+)?(ms|s|m|h|d)?(?![\w.])/.exec(q.slice(i))||/^-?\d+(ms|s|m|h|d)?(?=\.\.)/.exec(q.slice(i));if(m){const u={ms:1,s:1e3,m:6e4,h:36e5,d:864e5}[m[1]];t.push({k:'num',v:parseFloat(m[0])*(u||1),span:!!u,at:s});i+=m[0].length;continue;}
  m=/^!?[A-Za-z_][\w~]*/.exec(q.slice(i));if(!m)oops('Unexpected "'+c+'"'+at(s));t.push({k:'id',v:m[0],at:s});i+=m[0].length;}return t;}
function kqlParse(q){const T=kqlLex(q);let p=0;const peek=()=>T[p]||{k:'end',at:q.length},at=t=>t.k==='end'?' at the end':' (character '+(t.at+1)+')',is=(w,t=peek())=>t.k==='id'&&t.v.toLowerCase()===w,show=t=>t.k==='id'||t.k==='num'?t.v:t.k==='str'?'"'+t.v+'"':t.k==='end'?'the end':t.k;
  const need=(k,why)=>{const t=peek();if(t.k!==k)oops((why||'Expected '+k)+at(t));p++;return t;},cols=[];
  const col=()=>{const t=peek();if(t.k!=='id')oops('Expected a column name'+at(t));p++;cols.push(t.v);return t.v;};
  const val=()=>{const t=peek();p++;if(t.k==='str'||t.k==='num')return()=>t.v;if(is('ago',t)){need('(');const n=need('num','ago() needs a time such as 15m or 1h');if(!n.span)oops('ago() needs a unit, such as ago(15m)'+at(n));need(')','Missing closing )');return()=>Date.now()-n.v;}if(is('now',t)){need('(');need(')');return()=>Date.now();}if(is('datetime',t)){oops('Use ago() for times in this simulator, as in TimeGenerated > ago(15m)');}if(is('true',t)||is('false',t))return()=>is('true',t);
    if(t.k==='id')oops('Put text in quotes: "'+t.v+'"'+at(t));oops('A value is missing'+at(t));};
  const num=x=>typeof x==='number'?x:/^-?\d+(\.\d+)?$/.test(String(x))?+x:NaN,str=x=>String(x),low=x=>String(x).toLowerCase();
  const rx=s=>s.replace(/[.*+?^${()|[\]\\]/g,'\\$&'),term=(x,y)=>new RegExp('(^|[^A-Za-z0-9])'+rx(low(y))+'([^A-Za-z0-9]|$)').test(low(x));
  const SOP={contains:(x,y)=>low(x).includes(low(y)),contains_cs:(x,y)=>str(x).includes(str(y)),has:term,startswith:(x,y)=>low(x).startsWith(low(y)),endswith:(x,y)=>low(x).endsWith(low(y))};
  const or=()=>{let a=and();while(is('or')){p++;const l=a,r=and();a=x=>l(x)||r(x);}return a;},and=()=>{let a=one();while(is('and')){p++;const l=a,r=one();a=x=>l(x)&&r(x);}return a;};
  const one=()=>{const t=peek();if(t.k==='('){p++;const a=or();need(')','Missing closing )');return a;}
    if(is('not')&&(T[p+1]||{}).k==='('){p+=2;const a=or();need(')','Missing closing )');return x=>!a(x);}
    if(t.k==='id'&&/^is(not)?empty$/i.test(t.v)&&(T[p+1]||{}).k==='('){p+=2;const c=col();need(')','Missing closing )');const n=/not/i.test(t.v);return x=>{const v=kqlCol(x,c),e=v===undefined||v===null||v==='';return n?!e:e;};}
    if(t.k==='*'){p++;const o=peek(),w=(o.v||'').toLowerCase();if(!SOP[w])oops('Use * with contains or has'+at(o));p++;const v=val();return x=>Object.entries(x).some(([k,y])=>k!=='id'&&SOP[w](y,v()));}
    const c=col(),o=peek(),w=o.k==='id'?o.v.toLowerCase():o.k;p++;
    if(w==='=')oops('Use == to compare, as in '+c+' == '+(show(peek())||'502')+at(o));
    if(w==='in'||w==='!in'||w==='in~'||w==='!in~'){need('(','Write the list in parentheses: '+c+' in ("a", "b")');const l=[val()];while(peek().k===','){p++;l.push(val());}need(')','Missing closing )');const ci=w.endsWith('~'),neg=w[0]==='!';return x=>{const v=kqlCol(x,c),h=v!==undefined&&l.some(f=>{const y=f();return typeof y==='number'?num(v)===y:ci?low(v)===low(y):str(v)===str(y);});return neg?!h:h;};}
    if(w==='between'){need('(','Write between (200 .. 299)');const a=val();need('..','Put .. between the two values');const b=val();need(')','Missing closing )');return x=>{const v=num(kqlCol(x,c));return v>=a()&&v<=b();};}
    if(w==='matches'){if(!is('regex'))oops('Write matches regex "pattern"'+at(peek()));p++;const s=need('str','The pattern must be in quotes');let re;try{re=new RegExp(s.v);}catch(e){oops('That regular expression is not valid: '+s.v);}return x=>{const v=kqlCol(x,c);return v!==undefined&&re.test(str(v));};}
    const neg=w[0]==='!'&&!!SOP[w.slice(1)],f=SOP[neg?w.slice(1):w];if(f){const v=val();return x=>{const y=kqlCol(x,c),h=y!==undefined&&f(y,v());return neg?!h:h;};}
    if(!['==','!=','=~','!~','<','>','<=','>='].includes(w))oops(o.k==='end'?'Expected an operator after '+c+', such as == or contains':'"'+show(o)+'" is not an operator'+at(o)+'. Use == != > < contains, has, startswith or in');
    const v=val();return x=>{const y=kqlCol(x,c),z=v();if(y===undefined||y===null)return w==='!='||w==='!~';if(w==='=~')return low(y)===low(z);if(w==='!~')return low(y)!==low(z);
      if(w==='=='||w==='!='){const e=typeof z==='number'?num(y)===z:str(y)===str(z);return e===(w==='==');}
      const n=num(y),m=num(z);return w==='<'?n<m:w==='>'?n>m:w==='<='?n<=m:n>=m;};};
  const list=()=>{const l=[col()];while(peek().k===','){p++;l.push(col());}return l;},cmp=c=>(a,b)=>{const x=kqlCol(a,c),y=kqlCol(b,c);if(x===undefined||y===undefined)return x===y?0:x===undefined?-1:1;return typeof x==='number'&&typeof y==='number'?x-y:str(x)<str(y)?-1:str(x)>str(y)?1:0;};
  const by=()=>{if(!is('by'))oops('Write "by" and a column'+at(peek()));p++;const l=[];do{if(peek().k===',')p++;const c=col();let d=-1;if(is('asc')){d=1;p++;}else if(is('desc'))p++;l.push([cmp(c),d]);}while(peek().k===',');return(a,b)=>{for(const[f,d]of l){const r=f(a,b);if(r)return r*d;}return 0;};};
  const steps=[];let table='';
  if(peek().k==='id'&&!KQL_OPS.includes(peek().v.toLowerCase())){const t=peek();p++;if(is('search',t)){if(peek().k==='*')p++;else{const v=need('str','search needs text in quotes, as in search "timeout"');steps.push(r=>r.filter(x=>Object.values(x).some(y=>low(y).includes(low(v.v)))));}}else if(is('union',t)){if(peek().k==='*')p++;else{const l=list().map(low);cols.length=0;steps.push(r=>r.filter(x=>l.includes(x.table.toLowerCase())));}}
    else{table=TABLES.find(n=>n.toLowerCase()===t.v.toLowerCase())||oops('There is no table named '+t.v+'. Tables: '+TABLES.join(', '));}}
  while(peek().k!=='end'){if(peek().k!=='|')oops('Expected | before "'+show(peek())+'"'+at(peek()));p++;const t=peek(),w=t.k==='id'?t.v.toLowerCase():'';if(t.k==='end')oops('Something is missing after |');
    if(!KQL_OPS.includes(w))oops('"'+show(t)+'" is not supported here'+at(t)+'. Use where, sort by, take, top, count, distinct, project or summarize');p++;
    if(w==='where'||w==='filter'){const f=or();if(peek().k!=='|'&&peek().k!=='end')oops('Join conditions with and / or'+at(peek()));steps.push(r=>r.filter(f));}
    else if(w==='sort'||w==='order'){const f=by();steps.push(r=>[...r].sort(f));}
    else if(w==='take'||w==='limit'){const n=need('num',w+' needs a number, as in '+w+' 20').v;steps.push(r=>r.slice(0,n));}
    else if(w==='top'){const n=need('num','top needs a number, as in top 10 by TimeGenerated').v,f=by();steps.push(r=>[...r].sort(f).slice(0,n));}
    else if(w==='count')steps.push(r=>({cols:['Count'],data:[[r.length]]}));
    else if(w==='distinct'){const l=list();steps.push(r=>({cols:l,data:[...new Map(r.map(x=>{const v=l.map(c=>kqlCol(x,c)??'');return[JSON.stringify(v),v];})).values()]}));}
    else if(w==='project'){const l=list();steps.push(r=>({cols:l,data:r.map(x=>l.map(c=>kqlCol(x,c)??'')),rows:r}));}
    else{const t=peek();if(!is('count'))oops('This simulator supports summarize count() by column'+at(t));p++;need('(');need(')');let l=[];if(is('by')){p++;l=list();}steps.push(r=>{const m=new Map();r.forEach(x=>{const v=l.map(c=>kqlCol(x,c)??''),k=JSON.stringify(v);if(!m.has(k))m.set(k,[...v,0]);m.get(k)[l.length]++;});return{cols:[...l,'count_'],data:[...m.values()].sort((a,b)=>b[l.length]-a[l.length]),grp:1};});}
    if(['count','distinct','project','summarize'].includes(w)&&peek().k==='|'&&!((T[p+1]||{}).k==='id'&&/^(take|limit|sort|order)$/i.test(T[p+1].v)))oops('Put '+w+' last. After it, this simulator accepts only sort and take');}
  return{table,steps,cols};}
/* returns {err} or {rows, out}. rows are the log rows behind the answer, out is a small table when the query asks for one */
function kqlRun(q,logs){let P0;try{P0=kqlParse(q);}catch(e){return{err:e.message,rows:[]};}let r=logs.filter(l=>!P0.table||l.table===P0.table).slice().reverse();const all=r;let out=null;
  for(const s of P0.steps){if(out){const f=out,o=f.data.map(d=>Object.assign({},...f.cols.map((c,i)=>({[c]:d[i]})))),n=s(o);out={...f,data:n.map(x=>f.cols.map(c=>x[c]))};continue;}const n=s(r);if(Array.isArray(n))r=n;else out=n;}
  const miss=[...new Set(P0.cols)].filter(c=>c!=='count_'&&!kqlKnown(all,c));return{rows:r,out,err:'',tip:miss.length&&all.length?'No row in '+(P0.table||'these tables')+' has a column named '+miss.join(', ')+'. Columns: '+[...new Set(all.flatMap(l=>Object.keys(l)))].filter(k=>k!=='id'&&k!=='ts').slice(0,18).join(', ')+', TimeGenerated.':''};}
/* what the learner last asked, so scenarios can check a query by its results */
let LASTQ=null;
/* true when the last KQL query returned only rows that satisfy "want", and all of them within the tables it looked at */
function kqlFound(want){const Q=LASTQ;if(!Q||Q.kind!=='kql'||!Q.rows.length||!Q.rows.every(want))return false;const t=new Set(Q.rows.map(l=>l.table)),top=Q.rows.reduce((m,l)=>Math.max(m,l.ts),0);return S.logs.filter(l=>t.has(l.table)&&l.ts<=top&&want(l)).length===Q.rows.length;}
const KQLCHEAT=[
 ['Filter rows',[['| where status == 502','Failed gateway requests. Compare with == and !='],['| where action == "Deny" and dstPort == 443','and: both must be true. Text goes in quotes'],['| where status >= 500 or level == "ERROR"','or: either one'],['| where message contains "timeout"','Contains the text, upper or lower case'],['NSGFlowLogs | where action == "Deny"','Start with a table name to search one table'],['| where status in (403, 502)','Any value from a list'],['| where status between (500 .. 599)','A range'],['| where rule startswith "Deny" or rule has "Block"','Starts with, and whole word'],['| where TimeGenerated > ago(15m)','Only the last 15 minutes']]],
 ['Sort, limit and count',[['| where level == "ERROR" | sort by TimeGenerated desc','Newest first'],['| take 20','Any 20 rows'],['ApplicationGatewayAccessLog | top 10 by latencyMs','The 10 slowest requests'],['NSGFlowLogs | where action == "Deny" | summarize count() by src, dport','Who was refused, on which port, and how often'],['ApplicationGatewayAccessLog | summarize count() by status','Requests per status code'],['ApplicationGatewayAccessLog | where status >= 500 | project TimeGenerated, path, status, backend','Pick the columns to show'],['| count','How many rows']]],
 ['Simple search (simulator only)',[['status=502','field=value'],['/time(d )?out/i','Regular expression'],['level=ERROR -probe','A word with - in front is excluded']]]];
