/* ===== v1.2 TLS certificates: Google Cloud Certificate Manager and OCI Certificates. The same copy of this file is in both src folders. =====
   A load balancer frontend (GCP) or listener (OCI) holds the certificate id in .cert. The browser checks it the way Chrome does. */
const CERT_OCI=typeof PROJECT==='undefined',CERT_PEND=CERT_OCI?'PENDING':'PROVISIONING',CERT_DAY=864e5;
const certOf=id=>S.certs.find(c=>c.id===id)||null;
const certDate=t=>new Date(t).toISOString().slice(0,10);
const certState=c=>c.status==='ACTIVE'&&c.notAfter<Date.now()?'EXPIRED':c.status;
const certIssuer=k=>CERT_OCI?(k==='managed'?'acme-internal-ca (OCI private CA)':'Imported, public CA'):(k==='managed'?'Google Trust Services WR3':'Self-managed upload, public CA');
const certDomOk=d=>/^(\*\.)?([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/.test(d)&&d.length<=253;
/* a wildcard stands for exactly one label: *.company.local covers app.company.local, not company.local and not a.b.company.local */
const certHit=(d,h)=>{if(d===h)return true;if(d.slice(0,2)!=='*.')return false;const s=d.slice(1);if(!h.endsWith(s))return false;const l=h.slice(0,-s.length);return !!l&&!l.includes('.');};
function certMake(v){const t=Date.now(),st=v.status||'ACTIVE',kind=v.kind==='self'?'self':'managed',c={id:uid('cert'),name:v.name,kind,domains:v.domains.slice(),status:st,notBefore:st==='EXPIRED'?t-100*CERT_DAY:t-10*CERT_DAY,notAfter:st==='EXPIRED'?t-10*CERT_DAY:t+80*CERT_DAY,issuer:certIssuer(kind)};if(v.comp)c.comp=v.comp;return c;}
/* every HTTPS frontend in a state, whichever cloud it is */
const certFronts=s=>CERT_OCI?s.lbs.flatMap(l=>(l.listeners||[]).filter(x=>x.proto==='HTTPS').map(x=>({lb:l,h:x,port:x.port}))):s.lbs.filter(l=>l.https||l.proto==='HTTPS').map(l=>({lb:l,h:l,port:l.proto==='HTTPS'?l.port:443}));
const certUses=id=>certFronts(S).filter(f=>f.h.cert===id);
const certWhat=CERT_OCI?'listener':'frontend',certHome=CERT_OCI?'Certificates':'Certificate Manager';
const certInfo=(c,h)=>({name:c.name,cn:c.domains[0],sans:c.domains.slice(),issuer:c.issuer,from:c.notBefore,to:c.notAfter,state:certState(c),hit:c.domains.find(d=>certHit(d,h))||''});
/* null when the browser trusts the connection. Chrome reports a name problem before a date problem, so a certificate with both shows the name error first. */
function tlsCheck(id,host,lbName,port){const c=certOf(id),at=lbName+' port '+port,sug='*.'+host.split('.').slice(-2).join('.');
 if(!c)return{code:'ERR_SSL_PROTOCOL_ERROR',title:'No TLS certificate on port '+port,detail:'The '+certWhat+' on '+at+' is set to HTTPS, but no TLS certificate is bound to it. The TLS handshake cannot start.',fix:'Create a certificate that covers '+host+' in '+certHome+' and attach it to '+at+'.'};
 const st=certState(c),tls=certInfo(c,host);
 if(!tls.hit)return{code:'ERR_CERT_COMMON_NAME_INVALID',tls,title:'Certificate name does not match '+host,detail:'Certificate '+c.name+' covers '+c.domains.join(', ')+'. None of these names match '+host+(c.domains.some(d=>d.slice(0,2)==='*.'&&(d.slice(2)===host||host.endsWith(d.slice(1))))?'. A wildcard covers exactly one label':'')+'.',fix:'Attach a certificate that lists '+host+' or '+sug+', or correct the domains on '+c.name+'.'};
 if(st==='EXPIRED')return{code:'ERR_CERT_DATE_INVALID',tls,title:'Certificate '+c.name+' has expired',detail:'Certificate '+c.name+' on '+at+' expired on '+certDate(c.notAfter)+'. Browsers refuse it even though the load balancer is healthy.',fix:'Renew '+c.name+' in '+certHome+', or attach a certificate that is still valid.'};
 if(st===CERT_PEND)return{code:'ERR_CERT_DATE_INVALID',tls,title:'Certificate '+c.name+' is '+st,detail:'Certificate '+c.name+' is '+st+', so it is not valid yet. '+(CERT_OCI?'Its newest version has not been promoted to current.':'Google issues it only after the DNS authorization record exists.'),fix:(CERT_OCI?'Make the pending version of '+c.name+' current':'Complete DNS authorization for '+c.name)+' in '+certHome+', or attach a certificate that is ACTIVE.'};
 return null;}
/* files saved before v1.2 have no certificates: give each HTTPS frontend one that covers its zones, so they keep opening */
function certMigrate(n,had){if(!had){const fr=certFronts(n);if(fr.length){const d=new Set();n.zones.forEach(z=>{d.add('*.'+z.dns);d.add(z.dns);});n.recs.forEach(r=>{if(![...d].some(x=>certHit(x,r.name)))d.add(r.name);});if(!d.size){d.add('*.company.local');d.add('company.local');}const l=[...d].filter(certDomOk).slice(0,100);if(l.length){const c=certMake({name:'migrated-cert',domains:l,comp:CERT_OCI?fr[0].lb.comp:''});n.certs.push(c);fr.forEach(f=>f.h.cert=c.id);}}}return n;}
function certClean(n,had){const t=Date.now(),num=(v,d)=>Number.isFinite(v)&&Math.abs(v)<8e15?v:d;n.certs=(Array.isArray(n.certs)?n.certs:[]).filter(c=>c&&typeof c.id==='string'&&typeof c.name==='string').map(c=>Object.assign(c,{kind:c.kind==='self'?'self':'managed',domains:(Array.isArray(c.domains)?c.domains:[]).filter(d=>typeof d==='string').map(d=>d.toLowerCase()).filter(certDomOk),status:['ACTIVE','EXPIRED',CERT_PEND].includes(c.status)?c.status:'ACTIVE',notBefore:num(c.notBefore,t-10*CERT_DAY),notAfter:num(c.notAfter,t+80*CERT_DAY)})).filter(c=>c.domains.length);n.certs.forEach(c=>c.issuer=certIssuer(c.kind));
 certMigrate(n,had);certFronts(n).forEach(f=>{if(f.h.cert&&!n.certs.some(c=>c.id===f.h.cert))f.h.cert='';});return n;}
function certSave(v,id){const nameOk=CERT_OCI?/^[A-Za-z0-9][\w.\-]{0,99}$/:/^[a-z]([-a-z0-9]{0,61}[a-z0-9])?$/,n=String(v.name||'').trim();
 if(!nameOk.test(n))return{err:CERT_OCI?'Certificate names use letters, numbers, dashes, dots and underscores.':'Names start with a letter and use lowercase letters, numbers and dashes.'};
 if(S.certs.some(c=>c.name===n&&c.id!==id))return{err:'A certificate named '+n+' already exists.'};
 const d=[...new Set(xSplit(v.domains).map(x=>x.toLowerCase().replace(/\.$/,'')))];if(!d.length)return{err:'Add at least one domain, such as app.company.local or *.company.local.'};
 const b=d.find(x=>!certDomOk(x));if(b)return{err:'"'+b+'" is not a valid certificate name. A wildcard goes first and covers one label, such as *.company.local.'};
 if(d.length>100)return{err:'Use at most 100 domains on one certificate.'};
 const old=id&&certOf(id),kind=v.kind==='self'?'self':'managed';if(old){Object.assign(old,{name:n,kind,domains:d,issuer:certIssuer(kind)});return{ok:old};}
 const c=certMake({name:n,kind,domains:d,status:v.status===CERT_PEND?CERT_PEND:'ACTIVE',comp:v.comp});S.certs.push(c);return{ok:c};}
const certExpire=c=>{c.status='EXPIRED';c.notBefore=Date.now()-100*CERT_DAY;c.notAfter=Date.now()-10*CERT_DAY;};
const certRenew=c=>{c.status='ACTIVE';c.notBefore=Date.now()-6e4;c.notAfter=Date.now()+90*CERT_DAY;};
