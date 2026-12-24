/* ===== v1.1 network tools: CIDR math, DNS lookup and WAF evaluation. The GCP and OCI simulators use the same copy of this file. ===== */
const xNum=s=>{const m=/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(String(s==null?'':s).trim());if(!m)return null;const p=m.slice(1).map(Number);return p.some(x=>x>255)?null:p[0]*16777216+p[1]*65536+p[2]*256+p[3];};
const xIp=n=>[n/16777216,n/65536,n/256,n].map(x=>Math.floor(x)%256).join('.');
function xCidr(s){const m=/^([\d.]+)(?:\/(\d{1,2}))?$/.exec(String(s==null?'':s).trim());if(!m)return null;const n=xNum(m[1]),len=m[2]===undefined?32:+m[2];if(n===null||len>32)return null;
 const size=2**(32-len),base=Math.floor(n/size)*size;return{base,end:base+size-1,len,size,exact:base===n,cidr:xIp(base)+'/'+len};}
const xOver=(a,b)=>{const x=xCidr(a),y=xCidr(b);return !!x&&!!y&&x.base<=y.end&&y.base<=x.end;};
const xInside=(outer,inner)=>{const x=xCidr(outer),y=xCidr(inner);return !!x&&!!y&&y.base>=x.base&&y.end<=x.end;};
const xHas=(c,ip)=>{const k=xCidr(c),n=xNum(ip);return !!k&&n!==null&&n>=k.base&&n<=k.end;};
const xSplit=s=>(Array.isArray(s)?s:String(s==null?'':s).split(/[\s,]+/)).map(x=>String(x).trim()).filter(Boolean);
/* resv is the number of addresses the cloud keeps in every subnet: 4 in GCP, 3 in OCI */
function cidrCalc(text,resv){const k=xCidr(text);if(!k)return null;const min=resv===4?29:30,max=resv===4?8:16,ok=k.len<=min&&k.len>=max;const mask=k.len?xIp(4294967296-k.size):'0.0.0.0';
 const held=resv===4?[[xIp(k.base),'network address'],[xIp(k.base+1),'default gateway'],[xIp(k.end-1),'second-to-last address, kept for future use'],[xIp(k.end),'broadcast address']]:[[xIp(k.base),'network address'],[xIp(k.base+1),'default gateway'],[xIp(k.end),'broadcast address']];
 return{cidr:k.cidr,exact:k.exact,len:k.len,total:k.size,mask,wildcard:xIp(k.size-1),network:xIp(k.base),broadcast:xIp(k.end),fits:ok,min,max,reserved:ok?resv:0,usable:ok?k.size-resv:0,first:ok?xIp(k.base+2):'',last:ok?xIp(resv===4?k.end-2:k.end-1):'',held:ok?held:[],
  priv:['10.0.0.0/8','172.16.0.0/12','192.168.0.0/16'].some(p=>xInside(p,k.cidr))};}
function cidrSplit(text,len,max){const k=xCidr(text);if(!k||len<k.len||len>32)return{total:0,rows:[]};const total=2**(len-k.len),step=2**(32-len),rows=[];for(let i=0;i<total&&i<(max||64);i++)rows.push(xIp(k.base+i*step)+'/'+len);return{total,rows};}

/* DNS: the longest matching zone answers. A private zone never answers a browser on the internet. */
const dnsNorm=h=>String(h==null?'':h).trim().toLowerCase().replace(/\.+$/,'');
const dnsZone=(h,vis)=>S.zones.filter(z=>(!vis||z.vis===vis)&&(h===z.dns||h.endsWith('.'+z.dns))).sort((a,b)=>b.dns.length-a.dns.length)[0];
function dnsLookup(host){const chain=[];let h=dnsNorm(host);const no=(reason,fix)=>({ok:false,host:dnsNorm(host),chain,reason,fix});
 for(let i=0;i<8;i++){const z=dnsZone(h,'public'),p=dnsZone(h,'private');
  if(!z)return p?no('Zone '+p.dns+' is private, so it only answers clients inside your network. A browser on the internet gets no answer for '+h+'.','Create a public zone for '+p.dns+' and add the record there.'):no('No DNS zone covers '+h+'.'+(chain.length?' The CNAME points to a name outside your zones.':''),chain.length?'Point the CNAME at a name that has an A record.':'Create a zone for '+(h.split('.').slice(-2).join('.')||'the domain')+', then add an A record for '+h+'.');
  const rs=S.recs.filter(r=>r.zone===z.id&&r.name===h),a=rs.find(r=>r.type==='A'),c=rs.find(r=>r.type==='CNAME');
  if(a){chain.push({name:h,type:'A',value:a.value,ttl:a.ttl});return{ok:true,host:dnsNorm(host),ip:a.value,rec:a,zone:z,chain};}
  if(!c)return no('Zone '+z.dns+' exists, but it has no A or CNAME record for '+h+'.','Add an A record for '+h+' in zone '+z.dns+'.');
  chain.push({name:h,type:'CNAME',value:c.value,ttl:c.ttl});h=dnsNorm(c.value);}
 return no('The CNAME records point at each other in a loop.','Point one of them at a name that has an A record.');}

/* WAF. byPriority: Cloud Armor walks rules by priority and stops at the first match, including a rate rule that conforms.
   Otherwise OCI WAF: ordered access rules first, then the default action, then every rate limit. */
const WAF_HITS={};
const wafFor=id=>S.wafs.find(w=>w.on&&w.attach.includes(id));
const wafRuleText=r=>r.kind==='ip'?'source IP in '+xSplit(r.match).join(', '):r.kind==='path'?'path starts with '+r.match:'more than '+r.count+' requests in '+r.secs+' s from one IP';
function wafCheck(p,ip,path,byPriority){
 const hit=r=>r.kind==='ip'?xSplit(r.match).some(c=>xHas(c,ip)):r.kind==='path'?String(path).startsWith(r.match):true;
 const over=r=>{const k=p.id+'|'+r.id+'|'+ip,t=Date.now(),l=(WAF_HITS[k]||[]).filter(x=>t-x<r.secs*1000);l.push(t);WAF_HITS[k]=l.slice(-2000);return l.length>r.count;};
 const nm=r=>byPriority?'rule '+r.pri+' ('+wafRuleText(r)+')':'rule "'+r.name+'" ('+wafRuleText(r)+')';
 const deny=(r,code)=>({allow:false,code,rule:r,label:r?nm(r):'the default action'}),allow=r=>({allow:true,code:200,rule:r,label:r?nm(r):'the default action'});
 if(byPriority){for(const r of p.rules.slice().sort((a,b)=>a.pri-b.pri)){if(!hit(r))continue;if(r.kind==='rate')return over(r)?deny(r,429):allow(r);return r.action==='deny'?deny(r,403):allow(r);}return p.def==='deny'?deny(null,403):allow(null);}
 let v=null;for(const r of p.rules.filter(r=>r.kind!=='rate'))if(hit(r)){v=r.action==='deny'?deny(r,403):allow(r);break;}
 if(!v)v=p.def==='deny'?deny(null,403):allow(null);if(!v.allow)return v;
 for(const r of p.rules.filter(r=>r.kind==='rate'))if(over(r))return deny(r,429);return v;}
/* imported or older files: keep only well-formed DNS and WAF data */
function webClean(n){const str=(v,d)=>typeof v==='string'?v:d||'',int=(v,d)=>Number.isFinite(+v)&&+v>0?Math.floor(+v):d;
 n.zones=(n.zones||[]).filter(z=>str(z.dns)).map(z=>Object.assign(z,{name:str(z.name,'zone'),dns:dnsNorm(z.dns),vis:z.vis==='private'?'private':'public'}));
 n.recs=(n.recs||[]).filter(r=>str(r.name)&&str(r.value)&&n.zones.some(z=>z.id===r.zone)).map(r=>Object.assign(r,{type:r.type==='CNAME'?'CNAME':'A',ttl:int(r.ttl,300),target:str(r.target)}));
 n.wafs=(n.wafs||[]).map(w=>Object.assign(w,{name:str(w.name,'policy'),on:w.on!==false,def:w.def==='deny'?'deny':'allow',attach:(Array.isArray(w.attach)?w.attach:[]).filter(x=>typeof x==='string'),
  rules:(Array.isArray(w.rules)?w.rules:[]).filter(r=>r&&typeof r==='object'&&['ip','path','rate'].includes(r.kind)).map((r,i)=>Object.assign(r,{id:str(r.id,'r'+i),name:str(r.name,'rule-'+(i+1)),match:str(r.match),action:r.action==='allow'?'allow':'deny',count:int(r.count,100),secs:int(r.secs,60),pri:int(r.pri,1000+i)}))}));
 return n;}
