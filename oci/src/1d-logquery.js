/* ===== v1.2 OCI Logging Search =====
   Native form:  search "compartment/loggroup/log" | where data.status >= 500 and data.path = '/orders' | sort by datetime desc
   A search that starts with search, where or | uses the native language. Anything else uses the short filters below: word, -word, /regex/, field=value. */
const LOG_NATIVE=/^\s*(search\b|where\b|\|)/i;
const LOG_ALIAS={dstport:'destinationport',srcport:'sourceport',dstaddr:'destinationaddress',srcaddr:'sourceaddress',dstip:'destinationaddress',srcip:'sourceaddress',destinationip:'destinationaddress',clientip:'clientaddr',backendaddr:'backend',lbstatuscode:'status',type:'group',functionid:'function'};
const wild=(p,s)=>new RegExp('^'+p.split('*').map(x=>x.replace(/[.+?^${}()|[\]\\]/g,'\\$&')).join('.*')+'$','i').test(s);
function flatLog(e){const flat={level:e.level,msg:e.msg,message:e.msg,group:e.group,loggroup:e.group,datetime:e.t,time:e.t};for(const k in e.data)flat[k.toLowerCase()]=e.data[k];return{flat,e,txt:e.level+' '+e.msg+' '+e.group+' '+Object.entries(e.data).map(([k,v])=>k+'='+v).join(' ')}}
const logKey=f=>{const k=f.replace(/["']/g,'').toLowerCase().replace(/^(logcontent\.)?(data\.)?/,'');return LOG_ALIAS[k]||k};
const logVal=(x,f)=>/^logcontent$/i.test(f)?x.txt:/^(logcontent\.)?oracle\.loggroupid$/i.test(f)?x.e.group:x.flat[logKey(f)];
function parseSimple(q){
  const out=[],re=/(-?)\/((?:\\.|[^\/])+)\/([i]?)(?=\s|$)|(-?)([\w.]+)\s*(!=|>=|<=|=|>|<)\s*("[^"]*"|'[^']*'|\S+)|(-?)("[^"]*"|\S+)/g;let m;
  while((m=re.exec(q))){
    if(m[2]!==undefined){try{const r=new RegExp(m[2],'i');out.push({neg:!!m[1],f:e=>r.test(e.txt)})}catch(e){return{err:'Bad regex: '+e.message}}continue}
    if(m[5]!==undefined){const k=logKey(m[5]),op=m[6],v=m[7].replace(/^["']|["']$/g,'').toLowerCase();
      out.push({neg:!!m[4]!==(op==='!='),f:e=>{const x=e.flat[k];if(x===undefined||x===null)return false;if(/[<>]/.test(op)){const a=parseFloat(x),b=parseFloat(v);return op==='>'?a>b:op==='<'?a<b:op==='>='?a>=b:a<=b}
        if(typeof x==='number')return String(x)===v||(v.includes('*')&&wild(v,String(x)));const s=String(x).toLowerCase();return v.includes('*')?wild(v,s):s.includes(v)}});continue}
    const t=m[9].replace(/^"|"$/g,'').toLowerCase();if(!t||(t==='and'&&!m[8]))continue;out.push({neg:!!m[8],f:e=>e.txt.toLowerCase().includes(t)})}
  return{test:x=>out.every(t=>t.f(x)!==t.neg)}}
function parseNative(q){const s=q.trim();let i=0;const hints=[],bad=m=>{throw Error(m)};
  const ws=()=>{while(/\s/.test(s[i]||''))i++};const kw=w=>{ws();const m=new RegExp('^'+w+'(?![\\w.])','i').exec(s.slice(i));if(!m)return false;i+=m[0].length;return true};
  const str=()=>{const c=s[i];let o='';i++;while(i<s.length&&s[i]!==c)o+=s[i++];if(i>=s.length)bad('A quoted value is not closed. Add a '+c+' at the end.');i++;return o};
  const field=()=>{ws();if(s[i]==='"')return str();const m=/^[A-Za-z_][\w.\-]*/.exec(s.slice(i));if(!m)bad('Expected a field name such as data.status'+(s[i]?' near "'+s.slice(i,i+16)+'"':'')+'.');i+=m[0].length;return m[0]};
  const cmp=()=>{const f=field();ws();const m=/^(!=|<>|>=|<=|==|=|>|<)/.exec(s.slice(i));if(!m)bad('Expected =, !=, >, <, >= or <= after '+f+'.');let op=m[0];if(op==='==')bad('Use a single = to compare.');if(op==='<>')op='!=';i+=m[0].length;ws();let v,num=false;
    if(s[i]==="'"||s[i]==='"'){if(s[i]==='"')hints.push('Oracle puts text values in single quotes: '+f+" "+op+" 'value'.");v=str()}else{const n=/^[^\s()|,]+/.exec(s.slice(i));if(!n)bad('Add a value after '+f+' '+op+'.');v=n[0];num=/^-?\d+(\.\d+)?$/.test(v);if(!num&&!/^(true|false|null)$/i.test(v))bad('Put text in single quotes: '+f+' '+op+" '"+v+"'.");i+=v.length}
    return x=>{const y=logVal(x,f);if(y===undefined||y===null)return op==='='&&/^null$/i.test(v);if(/[<>]/.test(op)){const a=Number(y),b=/^datetime|^time/i.test(f)&&!num?Date.parse(v):Number(v);if(Number.isNaN(a)||Number.isNaN(b))return false;return op==='>'?a>b:op==='<'?a<b:op==='>='?a>=b:a<=b}
      const e=wild(v,String(y).replace(/\s+/g,' '));return op==='='?e:!e}};
  const prim=()=>{ws();if(kw('not')){const f=prim();return x=>!f(x)}if(s[i]==='('){i++;const f=or();ws();if(s[i]!==')')bad('A bracket is not closed. Add a ) to match the (.');i++;return f}return cmp()};
  const and=()=>{let l=prim();while(kw('and')){const a=l,b=prim();l=x=>a(x)&&b(x)}return l};
  const or=()=>{let l=and();while(kw('or')){const a=l,b=and();l=x=>a(x)||b(x)}return l};
  const tests=[],logs=[];let sort=null,top=0,sum=null,dedup='';
  try{ws();if(kw('search')){do{ws();if(s[i]!=='"'&&s[i]!=="'")bad('After search, name a log in double quotes, such as search "oci_lb_access".');const n=str(),p=n.split('/').map(x=>x.trim().toLowerCase()).filter(Boolean);const g=GROUPS.filter(g=>p.includes(g));
        if(!g.length&&!(p.length&&p.length<3&&p.every(x=>x==='*'||x==='tenancy'||S.comps.some(c=>c.name.toLowerCase()===x))))bad('No log is called "'+n+'". This environment has '+GROUPS.join(', ')+'.');if(g.length)logs.push(...g);else logs.push(...GROUPS);ws()}while(s[i]===','&&++i);
      tests.push(x=>logs.includes(x.e.group))}
    else if(s[0]!=='|'){if(!kw('where'))bad('Start with search or where.');tests.push(or());hints.push('In the OCI console a full query starts with search "compartment/loggroup/log" and then | where. The simulator also accepts where on its own.')}
    for(ws();i<s.length;ws()){if(s[i]!=='|')bad(s[i]===')'?'There is a ) without a matching (.':'Expected | before "'+s.slice(i,i+20)+'". Each step is separated by a | character.');i++;ws();
      if(kw('where'))tests.push(or());
      else if(kw('sort')){if(!kw('by'))bad('Write sort by, then a field.');const f=field();sort={f,desc:kw('desc')};if(!sort.desc)kw('asc')}
      else if(kw('top')){ws();const m=/^\d+/.exec(s.slice(i));if(!m)bad('Write top, a number, by, then a field. Example: top 10 by data.latencyMs.');i+=m[0].length;top=+m[0];if(!kw('by'))bad('Write top '+top+' by, then a field.');sort={f:field(),desc:true}}
      else if(kw('dedup'))dedup=field();
      else if(kw('summarize')){const m=/^\s*count\s*\(\s*\)(?:\s+as\s+(\w+))?/i.exec(s.slice(i));if(!m)bad('The simulator supports summarize count() by a field.');i+=m[0].length;if(!kw('by'))bad('Add by and a field, such as summarize count() by data.status.');sum={f:field(),as:m[1]||'count'}}
      else if(/^(select|extend|rename|create)\b/i.test(s.slice(i)))bad('"'+/^\w+/.exec(s.slice(i))[0]+'" is a real OCI operator, but this simulator only runs search, where, sort by, top, dedup and summarize count() by.');
      else bad(i>=s.length?'Add where, sort by, top, dedup or summarize after the |.':'"'+s.slice(i).split(/\s/)[0]+'" is not a search operator. Use where, sort by, top, dedup or summarize.')}
  }catch(e){return{err:e.message}}
  return{native:true,test:x=>tests.every(t=>t(x)),sort,top,sum,dedup,hints}}
function parseQuery(q){return LOG_NATIVE.test(q)?parseNative(q):parseSimple(q)}
function searchLogs(q,group,winMs){const p=parseQuery(q||'');if(p.err)return{err:p.err,rows:[]};const min=winMs?Date.now()-winMs:0;
  let l=S.logs.filter(e=>(!group||group==='all'||e.group===group)&&e.t>=min).map(flatLog).filter(p.test).sort((a,b)=>b.e.t-a.e.t),table=null;
  if(p.dedup){const seen=new Set();l=l.filter(x=>{const k=String(logVal(x,p.dedup));return !seen.has(k)&&!!seen.add(k)})}
  if(p.sum){const m=new Map();for(const x of l){const v=logVal(x,p.sum.f),k=v===undefined?'(none)':String(v);m.set(k,(m.get(k)||0)+1)}table={cols:[p.sum.f,p.sum.as],rows:[...m].sort((a,b)=>b[1]-a[1])};if(p.sort&&p.sort.f.toLowerCase()===p.sum.as.toLowerCase()&&!p.sort.desc)table.rows.reverse();if(p.top)table.rows=table.rows.slice(0,p.top)}
  else if(p.sort){const v=x=>logVal(x,p.sort.f),d=p.sort.desc?-1:1;l=l.filter(x=>!p.top||v(x)!==undefined).sort((a,b)=>{const x=v(a),y=v(b);if(x===undefined||y===undefined)return x===y?0:x===undefined?1:-1;return(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y)))*d});if(p.top)l=l.slice(0,p.top)}
  return{rows:l.map(x=>x.e),table,native:!!p.native,hints:p.hints||[]}}
