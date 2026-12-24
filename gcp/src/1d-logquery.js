/* ===== v1.2 Cloud Logging query language =====
   Follows the Logging query language: AND, OR, NOT and - for NOT, brackets, quoted text, the operators = != > < >= <= : =~ !~, and field=(A OR B).
   NOT binds first, then OR, then AND. Two terms side by side mean AND. Lower-case and / or are search words, as in Google Cloud.
   Simulator extras kept from earlier versions: /regex/, status=5xx, and the short names status, disposition, resource and message. */
const SEV={DEFAULT:0,DEBUG:1,INFO:2,NOTICE:3,WARNING:4,ERROR:5,CRITICAL:6,ALERT:7,EMERGENCY:8};
const RES_TYPE={'compute.googleapis.com/vpc_flows':'gce_subnetwork','compute.googleapis.com/firewall':'gce_subnetwork','loadbalancing.googleapis.com/requests':'http_load_balancer','loadbalancing.googleapis.com/health_checks':'gce_instance_group','cloudfunctions.googleapis.com/cloud-functions':'cloud_function','storage.googleapis.com/access':'gcs_bucket','pubsub.googleapis.com/delivery':'pubsub_topic','cloudsql.googleapis.com/connections':'cloudsql_database','cloudaudit.googleapis.com/activity':'audited_resource','dns.googleapis.com/dns_queries':'dns_query','simulator/browser':'simulator'};
function deep(o,k){if(!o||typeof o!=='object')return;if(k in o)return o[k];for(const x in o){const r=deep(o[x],k);if(r!==undefined)return r;}}
const logName=e=>'projects/'+PROJECT+'/logs/'+encodeURIComponent(e.stream);
const LT=new WeakMap();
const logText=e=>{let t=LT.get(e);if(!t){t=[e.severity,e.stream,e.resource,e.message,e.status||'',e.disposition||'',JSON.stringify(e.payload)].join(' ').toLowerCase();LT.set(e,t);}return t;};
/* the value of a field path in one entry, or undefined when the entry does not have it */
function logField(e,path){const f=path.toLowerCase(),k=path.split('.').pop().replace(/"/g,'');
 if(f==='severity')return e.severity;if(f==='logname'||f==='stream')return logName(e)+' '+e.stream;if(f==='timestamp'||f==='receivetimestamp')return e.ts;if(f==='insertid')return e.id;
 if(f==='resource.type')return RES_TYPE[e.stream]||'global';if(f==='resource'||f.startsWith('resource.labels.'))return e.resource;if(f==='textpayload'||f==='message'||f==='jsonpayload.message')return e.message;
 if(f==='status'||f==='disposition')return e[f];
 const v=deep(e.payload,k);return v===undefined?({status:e.status,disposition:e.disposition})[k]:v;}
const LQL_LOOSE=/^(resource|logname|stream|message|textpayload|resource\.labels\..*)$/;
function fieldTest(path,op,raw,quoted){const f=path.toLowerCase();let b=String(raw).toLowerCase();
 if(f==='severity'&&op!=='=~'&&op!=='!~'){const y=SEV[raw.toUpperCase()];if(y===undefined)throw Error('"'+raw+'" is not a severity. Use DEFAULT, DEBUG, INFO, NOTICE, WARNING, ERROR, CRITICAL, ALERT or EMERGENCY.');return e=>{const x=SEV[e.severity];return{'=':x===y,'!=':x!==y,'>=':x>=y,'<=':x<=y,'>':x>y,'<':x<y,':':x===y}[op];};}
 if(op==='=~'||op==='!~'){let r;try{r=/^\(\?i\)/.test(raw)?new RegExp(raw.slice(4),'i'):new RegExp(raw);}catch(e){throw Error('Invalid regular expression: '+raw);}return e=>{const v=logField(e,path);return v===undefined||v===null?false:r.test(String(v))===(op==='=~');};}
 if(f==='timestamp'||f==='receivetimestamp'){const y=Date.parse(raw);if(Number.isNaN(y))throw Error('"'+raw+'" is not a timestamp. Use a form such as "2026-12-01T09:00:00Z".');return e=>({'=':e.ts===y,'!=':e.ts!==y,'>=':e.ts>=y,'<=':e.ts<=y,'>':e.ts>y,'<':e.ts<y,':':e.ts===y})[op];}
 if(f==='logname'){try{b=decodeURIComponent(raw).toLowerCase();}catch(e){/* keep the text as typed */}return e=>{const v=(decodeURIComponent(logName(e))+' '+e.stream).toLowerCase();return op==='!='?!v.includes(b):v.includes(b);};}
 const cls=!quoted&&/^([1-5])xx$/.exec(b);
 return e=>{const v=logField(e,path);if(v===undefined||v===null||v==='')return false;if(op===':'&&raw==='*'&&!quoted)return true;
  if(op==='>'||op==='<'||op==='>='||op==='<='){const x=Number(v),y=Number(raw);if(Number.isNaN(x)||Number.isNaN(y))return false;return op==='>'?x>y:op==='<'?x<y:op==='>='?x>=y:x<=y;}
  const a=(typeof v==='object'?JSON.stringify(v):String(v)).toLowerCase();const eq=cls?a[0]===cls[1]&&a.length===3:op===':'||LQL_LOOSE.test(f)?a.includes(b):a===b;return op==='!='?!eq:eq;};}
function parseQuery(q){const s=String(q||''),hints=[],fields=[];let i=0;
 const ws=()=>{for(;;){while(/\s/.test(s[i]||''))i++;if(s.startsWith('--',i)&&(s[i+2]===undefined||/[\s\w]/.test(s[i+2]))){while(i<s.length&&s[i]!=='\n')i++;continue;}return;}};
 const word=w=>{const m=new RegExp('^'+w+'(?=[\\s()]|$)').exec(s.slice(i));if(!m)return false;i+=m[0].length;return true;};
 const quote=()=>{let o='';i++;for(;;){if(i>=s.length)throw Error('A quoted string is not closed. Add a " at the end.');if(s[i]==='\\'&&i+1<s.length){const n=s[i+1];o+=n==='"'||n==='\\'?n:'\\'+n;i+=2;continue;}if(s[i]==='"'){i++;return o;}o+=s[i++];}};
 const has=t=>{const w=t.toLowerCase();return e=>logText(e).includes(w);};
 const slash=()=>{const m=/^\/((?:\\.|[^\/\\])+)\/i?(?=[\s)]|$)/.exec(s.slice(i));if(!m)return null;i+=m[0].length;let r;try{r=new RegExp(m[1],'i');}catch(e){throw Error('Invalid regular expression: /'+m[1]+'/');}return r;};
 const list=(prim,inside)=>{const and=[];for(;;){ws();if(i>=s.length||s[i]===')')break;if(word('AND')){if(!and.length)throw Error('AND needs a term before it.');ws();if(i>=s.length||s[i]===')')throw Error('AND needs a term after it.');continue;}
   if(word('OR')){if(!and.length)throw Error('OR needs a term before it.');ws();if(i>=s.length||s[i]===')')throw Error('OR needs a term after it.');const a=and.pop(),b=unary(prim);and.push(e=>a(e)||b(e));continue;}and.push(unary(prim));}
  if(!and.length)throw Error(inside?'The brackets are empty.':'The query is empty.');return and.length===1?and[0]:e=>and.every(f=>f(e));};
 const unary=prim=>{ws();if(word('NOT')){const f=unary(prim);return e=>!f(e);}if(s[i]==='-'&&s[i+1]!==undefined&&!/\s/.test(s[i+1])){i++;const f=unary(prim);return e=>!f(e);}
  if(s[i]==='('){i++;const f=list(prim,true);ws();if(s[i]!==')')throw Error('A bracket is not closed. Add a ) to match the (.');i++;return f;}if(i>=s.length||s[i]===')')throw Error('A term is missing after NOT, AND or OR.');return prim();};
 const value=(f,op)=>()=>{ws();if(s[i]==='"')return fieldTest(f,op,quote(),true);const m=/^[^\s()]+/.exec(s.slice(i));if(!m)throw Error('Add a value after '+f+op+'.');const v=m[0];if(v[0]==="'")throw Error('Use double quotes around text values: '+f+op+'"'+v.replace(/'/g,'')+'".');if(v[0]==='='&&op==='=')throw Error('Use a single = to compare: '+f+'='+(v.replace(/^=+/,'')||'value')+'.');i+=v.length;return fieldTest(f,op,v,false);};
 const term=()=>{ws();if(s[i]==='"')return has(quote());if(s[i]==='/'){const r=slash();if(r)return e=>r.test(logText(e));}
  const url=/^https?:\/\/[^\s()]+/i.exec(s.slice(i));if(url){i+=url[0].length;return has(url[0]);}
  const m=/^([A-Za-z_][\w.\-]*(?:\."[^"]+")?)\s*(=~|!~|!=|>=|<=|=|>|<|:)/.exec(s.slice(i));
  if(m){i+=m[0].length;fields.push(m[1]);ws();if(s[i]==='('){i++;const f=list(value(m[1],m[2]),true);ws();if(s[i]!==')')throw Error('A bracket is not closed. Add a ) to match the (.');i++;return f;}if(i>=s.length)throw Error('Add a value after '+m[1]+m[2]+'.');return value(m[1],m[2])();}
  const w=/^[^\s()]+/.exec(s.slice(i))[0];if(w==='&&'||w==='||')throw Error('Use '+(w==='&&'?'AND':'OR')+' instead of '+w+'.');if(/^(=|!=|>|<|>=|<=)/.test(w))throw Error('"'+w+'" needs a field name before it, such as severity>=ERROR.');if(/^(and|or|not)$/.test(w))hints.push('"'+w+'" in lower case is a search word. Write '+w.toUpperCase()+' to use it as an operator.');i+=w.length;return has(w);};
 ws();if(i>=s.length)return{any:true,test:()=>true,hints,fields};
 try{const t=list(term);ws();if(i<s.length)throw Error('There is a ) without a matching (.');return{test:t,hints,fields};}catch(e){return{error:e.message};}}
const logMatch=(e,p)=>p.test(e);
