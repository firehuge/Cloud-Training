
/* ============ 1c. CLOUDWATCH LOGS FILTER PATTERNS ============
   Three real syntaxes, plus the simulator's own key=value and /regex/ search:
   { $.status = 503 && $.path = "/api*" }     JSON pattern
   [version, account, ..., action="REJECT", s] space-delimited pattern
   "exact phrase" -exclude ?either ?or %regex% term pattern */
const FA={src:['src','srcaddr','client'],dst:['dst','dstaddr','target_ip'],target:['target','target_name'],port:['dstport'],ip:['src','srcaddr','client','dstaddr','target_ip'],function:['group'],group:['group'],level:['level'],msg:['msg'],stream:['stream']};
function parseQ(q){const t=[],re=/\s*(-?)(?:\/((?:[^\/\\]|\\.)+)\/(i?)(?=\s|$)|([\w.]+)(=|!=)("[^"]*"|\S+)|"([^"]*)"|(\S+))/gy;let m;while((m=re.exec(q))&&m[0]){const neg=m[1]==='-'||m[5]==='!=';if(m[2]!==undefined)t.push({neg,re:new RegExp(m[2],'i')});else if(m[4])t.push({neg,k:m[4].toLowerCase(),v:m[6].replace(/^"|"$/g,'').toLowerCase()});else t.push({neg,w:(m[7]??m[8]).toLowerCase()})}return t}
function qHit(l,t){let ok;if(t.re)ok=t.re.test(l.msg)||t.re.test(l.group);else if(t.w!==undefined)ok=(l.group+' '+l.level+' '+l.msg+' '+Object.values(l.f).join(' ')).toLowerCase().includes(t.w);else ok=(own(FA,t.k)||[t.k]).some(k=>{const x=k in l&&k!=='f'?l[k]:own(l.f,k);if(x===undefined)return false;const s=String(x).toLowerCase();return/^[1-5]xx$/.test(t.v)?s[0]===t.v[0]&&/^\d{3}$/.test(s):/^\d+$/.test(s)&&/^\d+$/.test(t.v)?s===t.v:t.k==='state'||t.k==='level'||t.k==='action'||t.k==='decision'?s===t.v:s.includes(t.v)});return ok!==t.neg}

const logEvent=l=>({...l.f,level:l.level,message:l.msg,logGroup:l.group});
const wildTxt=(p,s)=>wild(p,s);
/* one tokenizer for both structured patterns; every token keeps its position for error messages */
function cwLex(q){const t=[];let i=0;const err=(m,at)=>bad(m+' (character '+(at+1)+')');
 while(i<q.length){const c=q[i],at=i;if(/\s/.test(c)){i++;continue}
  if(c==='"'){let v='';i++;while(i<q.length&&q[i]!=='"'){if(q[i]==='\\'&&i+1<q.length)i++;v+=q[i++]}if(i>=q.length)err('Missing closing quote: "'+v.slice(0,30),at);i++;t.push({k:'str',v,at});continue}
  if(c==='%'){const e=q.indexOf('%',i+1);if(e<0)err('A %regex% needs a % at both ends',at);let re;try{re=new RegExp(q.slice(i+1,e))}catch(x){err('That regular expression is not valid',at)}t.push({k:'re',re,at});i=e+1;continue}
  const two=q.slice(i,i+2);if(['&&','||','!=','<=','>='].includes(two)){if(false)0;t.push({k:two,at});i+=2;continue}
  if(two==='==')err('Use a single = to compare, as in $.status = 503',at);if(c==='&'||c==='|')err('Use '+c+c+' to join conditions',at);
  if(q.startsWith('...',i)){t.push({k:'...',at});i+=3;continue}
  if('{}[](),=<>'.includes(c)&&!(c==='['&&t.length&&t[t.length-1].k==='sel'&&t[t.length-1].end===i)){t.push({k:c,at});i++;continue}
  if(c==='$'){const m=/^\$((?:\.[A-Za-z_][\w-]*|\[\d+\]|\["[^"]+"\]|\.\*)+)/.exec(q.slice(i));if(!m)err('A field starts with $. as in $.status',at);const path=[...m[1].matchAll(/\.([A-Za-z_][\w-]*)|\[(\d+)\]|\["([^"]+)"\]/g)].map(x=>x[1]??x[2]??x[3]);i+=m[0].length;t.push({k:'sel',path,txt:m[0],at,end:i});continue}
  const m=/^[^\s{}()\[\],=<>!&|"%]+/.exec(q.slice(i));if(!m)err('Unexpected "'+c+'"',at);i+=m[0].length;t.push({k:'word',v:m[0],at})}
 return t}
const isNum=v=>/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(v);
function cwCmp(op,rhs){
 if(rhs.k==='re'){if(op!=='='&&op!=='!=')bad('A %regex% works with = and != only');return x=>x!==undefined&&x!==null&&rhs.re.test(String(x))===(op==='=')}
 if('<>'.includes(op[0])){if(rhs.k!=='word'||!isNum(rhs.v))bad('"'+op+'" compares numbers, so the right side must be a number without quotes');const n=Number(rhs.v);return x=>{if(x===undefined||x===null||x===''||!isNum(String(x)))return false;const y=Number(x);return op==='<'?y<n:op==='>'?y>n:op==='<='?y<=n:y>=n}}
 const eq=rhs.k==='word'&&isNum(rhs.v)?x=>isNum(String(x))&&Number(x)===Number(rhs.v):x=>wildTxt(rhs.v,String(x));
 return x=>x!==undefined&&x!==null&&eq(x)===(op==='=')}
/* recursive descent: or -> and -> "(" or ")" | comparison. "lead" reads the left side of a comparison */
function cwExpr(T,lead){let p=0;const peek=()=>T[p]||{k:'end',at:-1},at=t=>t.at>=0?' (character '+(t.at+1)+')':' at the end';
 const or=()=>{let a=and();while(peek().k==='||'){p++;const l=a,r=and();a=e=>l(e)||r(e)}return a},and=()=>{let a=one();while(peek().k==='&&'){p++;const l=a,r=one();a=e=>l(e)&&r(e)}return a};
 const one=()=>{const t=peek();if(t.k==='('){p++;const a=or();if(peek().k!==')')bad('Missing closing )'+at(peek()));p++;return a}
  const get=lead(t);if(!get)bad(t.k==='word'?'"'+t.v+'" is not a field'+at(t)+'. Fields start with $. as in $.'+t.v.replace(/\W/g,''):'Expected a field such as $.status'+at(t));p++;const o=peek();
  if(o.k==='word'&&/^(is|not)$/i.test(o.v)){p++;const w=T[p++]||{k:'end'},v=String(w.v||'').toUpperCase();if(/^not$/i.test(o.v)){if(v!=='EXISTS')bad('Write NOT EXISTS after the field');return e=>get(e)===undefined}if(!['NULL','TRUE','FALSE'].includes(v))bad('IS must be followed by NULL, TRUE or FALSE');return e=>v==='NULL'?get(e)===null:get(e)===(v==='TRUE')}
  if(o.k==='word'&&/^(and|or|contains|like|==)$/i.test(o.v))bad('CloudWatch does not have "'+o.v+'"'+at(o)+'. Compare with = and wildcards, and join with && or ||');
  if(!['=','!=','<','>','<=','>='].includes(o.k))bad('Expected = != < > <= or >= after the field'+at(o));p++;const r=T[p];if(!r||!['str','word','re'].includes(r.k))bad('A value is missing after '+o.k+at(r||{at:-1}));p++;const f=cwCmp(o.k,r);return e=>f(get(e))};
 const a=or(),x=peek();if(x.k!=='end')bad(x.k==='word'&&/^(and|or)$/i.test(x.v)?'Use '+(/^and$/i.test(x.v)?'&&':'||')+' instead of '+x.v+at(x):'Join conditions with && or ||'+at(x));return a}
const msgFields=m=>[...String(m).matchAll(/"((?:[^"\\]|\\.)*)"|\[([^\]]*)\]|(\S+)/g)].map(x=>x[1]??x[2]??x[3]);
function cwJson(q){const T=cwLex(q),last=T[T.length-1];if(!last||last.k!=='}')bad('Missing closing } at the end of the pattern');const o=T.slice(1,-1);const br=o.find(t=>t.k==='{'||t.k==='}');if(br)bad('Only one pair of { } is allowed (character '+(br.at+1)+')');if(!o.length)bad('The pattern is empty. Try { $.status = 503 }');
 const f=cwExpr(o,t=>t.k!=='sel'?null:e=>{let v=e;for(const k of t.path){if(v===null||typeof v!=='object')return undefined;v=own(v,k)}return v}),fields=o.filter(t=>t.k==='sel').map(t=>t.path[0]);return{kind:'json',fields,test:l=>f(logEvent(l))}}
function cwSpace(q){const T=cwLex(q);if(T[T.length-1].k!==']')bad('Missing closing ] at the end of the pattern');const parts=[[]];let d=0;for(const t of T.slice(1,-1)){if(t.k==='('||t.k==='[')d++;if(t.k===')'||t.k===']')d--;if(t.k===','&&!d)parts.push([]);else parts[parts.length-1].push(t)}
 let gap=-1;const tests=parts.map((p,i)=>{if(!p.length)bad('Field '+(i+1)+' is empty. Give every field a name, or use ... to skip several');if(p[0].k==='...'){if(gap>=0)bad('Use ... only once');if(p.length>1)bad('... stands on its own between commas');gap=i;return null}if(p[0].k!=='word')bad('Field '+(i+1)+' needs a name');if(p.length===1)return()=>true;const n=p[0].v;return cwExpr(p,t=>t.k==='word'&&t.v===n?e=>e:null)});
 return{kind:'space',fields:[],test:l=>{const w=msgFields(l.msg);if(gap<0)return w.length===tests.length&&tests.every((f,i)=>f(w[i]));const tail=tests.length-gap-1;if(w.length<gap+tail)return false;return tests.slice(0,gap).every((f,i)=>f(w[i]))&&tests.slice(gap+1).every((f,i)=>f(w[w.length-tail+i]))}}}
function cwCompile(q){q=String(q||'').trim();const none={kind:'none',fields:[],test:()=>true,err:''};if(!q)return none;
 try{if(q[0]==='{')return{err:'',...cwJson(q)};if(q[0]==='['&&(q.includes(',')||/^\[\s*\w+\s*[=!<>]/.test(q)))return{err:'',...cwSpace(q)};
  if(/^[^"\/]*\$\.[\w.]+\s*(=|!=|<|>)/.test(q))bad('A JSON pattern needs braces around it: { '+q.replace(/[{}]/g,'').trim()+' }');
  if(/[^{]*\}$/.test(q)&&/\$\./.test(q))bad('Missing opening { at the start of the pattern');
  if(/^%.+%$/.test(q)){let re;try{re=new RegExp(q.slice(1,-1))}catch(e){bad('That regular expression is not valid.')}return{err:'',kind:'regex',fields:[],test:l=>re.test(l.msg)}}
  const bare=q.replace(/(^|\s)-?\/(?:[^\/\\]|\\.)+\/i?(?=\s|$)/g,' ');if((bare.replace(/\\"/g,'').match(/"/g)||[]).length%2)bad('Missing closing quote. A phrase needs a " at both ends');
  let t;try{t=parseQ(q)}catch(e){bad('That regular expression is not valid.')}
  const any=t.filter(x=>x.w!==undefined&&x.w.length>1&&x.w[0]==='?'&&!x.neg).map(x=>({...x,w:x.w.slice(1).replace(/^"|"$/g,'')})),all=t.filter(x=>!(x.w!==undefined&&x.w.length>1&&x.w[0]==='?'&&!x.neg));
  return{err:'',kind:'term',fields:[],test:l=>all.every(x=>qHit(l,x))&&(!any.length||any.some(x=>qHit(l,x)))}
 }catch(e){return{...none,kind:'error',test:()=>false,err:e.message}}}
/* what the learner last searched for, so scenarios can check a query by its results */
function noteQuery(q,group,kind,rows){S.lastQ={q,group,kind,seq:S.seq,ids:rows.map(l=>l.id)}}
/* true when the last native pattern returned only events that satisfy "want", and did not miss any in that log group */
function queryFound(want,kinds=['json','space']){const Q=S.lastQ;if(!Q||!kinds.includes(Q.kind)||!Q.ids.length)return false;const s=new Set(Q.ids),hit=S.logs.filter(l=>s.has(l.id));return hit.length>0&&hit.every(want)&&S.logs.every(l=>l.id>Q.seq||s.has(l.id)||!(Q.group==='*'||l.group===Q.group)||!want(l))}
const CWCHEAT=[
 ['JSON fields',[['{ $.status >= 500 }','Server errors. Numbers can use = != < > <= >='],['{ $.level = "ERROR" }','Exact text goes in quotes and is case sensitive'],['{ $.action = "REJECT" && $.dstport = 443 }','&& means both must be true'],['{ $.action = "REJECT" }','Every packet a security group or network ACL refused'],['{ $.level = "ERROR" || $.status >= 500 }','|| means either one'],['{ $.srcaddr = "203.0.113.*" }','* is a wildcard'],['{ ($.status = 403 || $.status = 503) && $.path = "/api*" }','Parentheses group conditions'],['{ $.reason NOT EXISTS }','Events that do not have the field']]],
 ['Space-delimited text',[['[version, account, eni, source, destination, srcport, destport, protocol, packets, bytes, start, end, action="REJECT", status]','VPC Flow Logs: name every column, then test the ones you need'],['[..., action="REJECT", status]','... skips any number of columns'],['[type, time, elb, client, target, t1, t2, t3, status_code=5*, ...]','ALB access log lines with a 5xx code']]],
 ['Words and phrases',[['"Task timed out"','An exact phrase'],['REPORT Duration','Every word must appear'],['?ERROR ?WARN','? means any of these words'],['REJECT -10.0.','- excludes a word'],['%HTTP 5\\d\\d%','%regex% between percent signs']]],
 ['Simulator shortcuts (not in AWS)',[['status=5xx','Click-to-filter style key=value'],['/timed? out/i','Slash-delimited regular expression']]]];
