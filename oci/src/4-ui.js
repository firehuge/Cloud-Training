/* ===== UI core ===== */
const $=(s,r)=>(r||document).querySelector(s), $$=(s,r)=>[...(r||document).querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const newUI=()=>({view:'overview',sel:null,trace:null,burst:null,tr:{src:'internet',dst:'',path:'/',port:'',op:'OBJECT_READ',object:'',principal:'anon',par:false},log:{group:'all',q:'',win:'0',open:{}},iac:{tab:'tf',sec:'all',id:null,out:null},iam:{tab:'policies',p:'user-alice',verb:'manage',type:'instances',comp:'comp-prod',res:null},os:{bucket:'',op:'OBJECT_READ',object:'',p:'anon',par:false,res:null},fn:{id:'',payload:'{\n  "object": "order-2001.json",\n  "orderId": 2001\n}',res:null},db:{src:'',res:null},rtt:{sub:'',ip:'10.1.1.10'},qmsg:'{"orderId": 1002}',hint:false,zoom:1});
let UI=newUI(), CLOSED={}, playTok=0;
const KEY='oci-simulator-v1';
const save=()=>{try{localStorage.setItem(KEY,JSON.stringify({S,DONE,CLOSED}))}catch(e){}};
const I={overview:'M4 4h6v6H4zM14 4h6v6h-6zM9 14h6v6H9zM7 10v2h10v-2M12 12v2',labs:'M9 3h6M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3M8 15h8',vcn:'M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z',rt:'M4 6h6l4 12h6M17 15l3 3-3 3M14 6h6M17 3l3 3-3 3',gw:'M4 21V5l8-2v18M12 5h7v16M3 21h18M9 12h.01',sec:'M12 3l8 3v6c0 5-3.5 8-8 9-4.500-1-8-4-8-9V6zM9 12l2 2 4-4',drg:'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v6M12 15v6M3 12h6M15 12h6',compute:'M4 5h16v6H4zM4 13h16v6H4zM8 8h.01M8 16h.01',lb:'M12 3v5M12 8L5 15M12 8l7 7M12 8v7M3 15h4v4H3zM10 15h4v4h-4zM17 15h4v4h-4z',fn:'M7 20c3 0 3-3 4-8s1-8 5-8M7 11h8',os:'M4 6c0-1.500 3.500-3 8-3s8 1.500 8 3l-2 13c0 1-3 2-6 2s-6-1-6-2zM4 6c0 1.500 3.500 3 8 3s8-1.500 8-3',data:'M4 6c0-1.700 3.600-3 8-3s8 1.300 8 3-3.600 3-8 3-8-1.300-8-3zM4 6v12c0 1.700 3.600 3 8 3s8-1.300 8-3V6M4 12c0 1.700 3.600 3 8 3s8-1.300 8-3',iam:'M8 11a4 4 0 1 1 3.500-2L20 17v3h-4v-3h-3v-3l-2-2',traffic:'M3 12h4l3-8 4 16 3-8h4',logs:'M5 3h14v18H5zM8 8h8M8 12h8M8 16h5',iac:'M8 6l-6 6 6 6M16 6l6 6-6 6M14 4l-4 16',browser:'M3 5h18v14H3zM3 9h18M6 7h.01M9 7h.01',dns:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',waf:'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8 11h8M8 14h8',cidr:'M5 3h14v18H5zM8 6h8v3H8zM8 13h.01M12 13h.01M16 13h.01M8 17h.01M12 17h.01M16 17h.01',vnic:'M4 7h16v9H4zM8 16v4M12 16v4M16 16v4M8 11h3',arch:'M4 20V10l8-6 8 6v10M9 20v-6h6v6',internet:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18',queue:'M3 7h18v10H3zM8 7v10M13 7v10',play:'M7 4l13 8-13 8z'};
const ico=(n,s)=>'<svg class="ic" width="'+(s||16)+'" height="'+(s||16)+'" viewBox="0 0 24 24" aria-hidden="true"><path d="'+I[n]+'"/></svg>';
const COLICO={vcns:'vcn',igws:'gw',nats:'gw',sgws:'gw',drgs:'drg',lbs:'lb',insts:'compute',fns:'fn',adbs:'data',buckets:'os',queues:'queue',subnets:'vcn'};
const COLVIEW={vcns:'vcn',subnets:'vcn',igws:'gw',nats:'gw',sgws:'gw',drgs:'drg',lbs:'lb',insts:'compute',fns:'fn',adbs:'data',buckets:'os',queues:'data'};
const COLNAME={vcns:'VCN',subnets:'Subnet',igws:'Internet Gateway',nats:'NAT Gateway',sgws:'Service Gateway',drgs:'Dynamic Routing Gateway',lbs:'Load Balancer',insts:'Compute instance',fns:'Function',adbs:'Autonomous Database',buckets:'Bucket',queues:'Queue'};
const NAV=[['',[['overview','Overview & Topology'],['browser','Web Browser'],['arch','Reference Architectures'],['labs','Scenarios & Labs']]],['Networking',[['vcn','VCNs & Subnets'],['rt','Route Tables'],['gw','Gateways (IGW, NAT, SGW)'],['sec','Security Lists & NSGs'],['drg','Dynamic Routing Gateway'],['dns','DNS Zones & Records'],['waf','Web Application Firewall'],['vnic','VNICs (Network Cards)'],['cidr','CIDR Calculator']]],['Compute & Load Balancing',[['compute','Compute Instances'],['lb','Load Balancer'],['certs','Certificates (TLS)'],['fn','OCI Functions']]],['Storage, Data & Identity',[['os','Object Storage'],['data','Autonomous DB & Queue'],['iam','Compartments & IAM']]],['Observability & Testing',[['traffic','Traffic Simulator'],['logs','OCI Logging']]],['Automation',[['iac','IaC: Terraform & CLI']]]];
const btn=(l,act,a,cls,x)=>'<button type="button" class="b '+(cls||'')+'" data-act="'+act+'" data-a="'+esc(a??'')+'" '+(x||'')+'>'+l+'</button>';
const chip=(t,c)=>'<span class="chip '+(c||'')+'">'+esc(t)+'</span>';
const mono=t=>'<code>'+esc(t)+'</code>';
const table=(h,rows,empty)=>rows.length?'<div class="tw"><table><thead><tr>'+h.map(x=>'<th>'+x+'</th>').join('')+'</tr></thead><tbody>'+rows.map(r=>'<tr>'+r.map(c=>'<td>'+c+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p class="empty">'+empty+'</p>';
const opt=(v,l,cur)=>'<option value="'+esc(v)+'"'+(String(v)===String(cur??'')?' selected':'')+'>'+esc(l)+'</option>';
const sel=(bind,opts,cur,label,x)=>'<label class="f"><span>'+label+'</span><select data-bind="'+bind+'" '+(x||'')+'>'+opts.map(o=>o.group?'<optgroup label="'+esc(o.group)+'">'+o.items.map(i=>opt(i[0],i[1],cur)).join('')+'</optgroup>':opt(o[0],o[1],cur)).join('')+'</select></label>';
const inp=(bind,cur,label,x)=>'<label class="f"><span>'+label+'</span><input data-bind="'+bind+'" value="'+esc(cur)+'" autocomplete="off" spellcheck="false" '+(x||'')+'></label>';
const ago=t=>{const d=new Date(t);return d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})};
let toastT;
function toast(m,bad){const t=$('#toast');t.textContent=m;t.className='show'+(bad?' bad':'');clearTimeout(toastT);toastT=setTimeout(()=>t.className='',3800)}
function commit(msg,bad){syncHealth();const was=S.lab&&S.lab.done;const ch=checkLab();save();render();if(ch){const L=LABS.find(l=>l.id===S.lab.id);UI.hint=false;toast(S.lab.done===L.steps.length?'Lab complete: '+L.title:'Step '+S.lab.done+' done. '+(msg||''));renderLab()}else if(msg)toast(msg,bad)}
function go(v){if(!VIEWS[v])v='overview';UI.view=v;UI.sel=null;document.body.classList.remove('nav');render();$('#main').scrollTop=0;try{history.replaceState(null,'','#'+v)}catch(e){}}

/* ===== Dialog forms ===== */
let F=null;
function openForm(f){F=Object.assign({v:{}},f);drawForm();const d=$('#dlg');if(!d.open)d.showModal();const x=$('#dlg input:not([type=checkbox]):not([disabled]),#dlg select:not([disabled]),#dlg textarea');if(x)x.focus()}
function drawForm(err){
  const fs=typeof F.fields==='function'?F.fields(F.v):F.fields||[];F.cur=fs;
  for(const f of fs)if(f.type==='select'&&!f.opts.some(o=>String(o[0])===String(F.v[f.k]??'')))F.v[f.k]=f.opts.length?f.opts[0][0]:'';
  $('#dlg').innerHTML='<form id="frm" novalidate><h2>'+esc(F.title)+'</h2>'+(F.desc?'<p class="mut">'+F.desc+'</p>':'')+'<div class="fb">'+fs.map(f=>{
    const v=F.v[f.k],dis=f.dis?' disabled':'',h=f.help?'<small>'+f.help+'</small>':'';
    if(f.type==='check')return'<label class="ck"><input type="checkbox" name="'+f.k+'"'+(v?' checked':'')+dis+'><span>'+f.l+h+'</span></label>';
    if(f.type==='multi')return'<fieldset><legend>'+f.l+'</legend>'+(f.opts.length?f.opts.map(o=>'<label class="ck"><input type="checkbox" data-multi="'+f.k+'" value="'+esc(o[0])+'"'+((v||[]).includes(o[0])?' checked':'')+'><span>'+esc(o[1])+'</span></label>').join(''):'<small>'+(f.none||'None available.')+'</small>')+h+'</fieldset>';
    if(f.type==='select')return'<label class="f"><span>'+f.l+'</span><select name="'+f.k+'"'+dis+'>'+f.opts.map(o=>opt(o[0],o[1],v)).join('')+'</select>'+h+'</label>';
    if(f.type==='area')return'<label class="f"><span>'+f.l+'</span><textarea name="'+f.k+'" rows="'+(f.rows||4)+'" spellcheck="false" class="mono">'+esc(v)+'</textarea>'+h+'</label>';
    return'<label class="f"><span>'+f.l+'</span><input name="'+f.k+'" value="'+esc(v)+'" placeholder="'+esc(f.ph||'')+'" autocomplete="off" spellcheck="false"'+dis+'>'+h+'</label>'}).join('')+'</div>'+(err?'<p class="err" role="alert">'+esc(err)+'</p>':'')+'<div class="fa">'+btn('Cancel','closeDlg','')+'<button class="b '+(F.danger?'dan':'pri')+'" type="submit">'+esc(F.ok||'Create')+'</button></div></form>'}
function readForm(){for(const f of F.cur){if(f.type==='multi')F.v[f.k]=$$('#dlg [data-multi="'+f.k+'"]:checked').map(x=>x.value);else{const e=$('#dlg [name="'+f.k+'"]');if(e&&!e.disabled)F.v[f.k]=f.type==='check'?e.checked:f.type==='area'?e.value:e.value.trim()}}}
const closeDlg=()=>{const d=$('#dlg');if(d.open)d.close();F=null};
const ask=(title,desc,ok,fn)=>openForm({title,desc,ok,danger:true,submit:fn});

/* ===== Topology ===== */
const cut=(s,n)=>{s=String(s);return s.length>n?s.slice(0,n-1)+'…':s};
function layout(){
  const N={},boxes=[],NW=124,NH=44,ST=56;let y=12,maxR=0;const X0=132;
  for(const v of S.vcns){
    const subs=S.subnets.filter(s=>s.vcn===v.id).sort((a,b)=>(b.public?1:0)-(a.public?1:0)),kids=subs.map(s=>[...S.lbs.filter(l=>l.subnets[0]===s.id),...S.insts.filter(i=>i.subnet===s.id),...S.fns.filter(f=>f.subnet===s.id),...S.adbs.filter(a=>a.subnet===s.id)]);
    const L=[...S.igws,...S.nats].filter(g=>g.vcn===v.id),G=S.sgws.filter(g=>g.vcn===v.id);
    const rows=Math.max(1,...kids.map(k=>k.length)),h=Math.max(rows*ST+46,Math.max(L.length,G.length)*ST+14)+36,w=Math.max(250,16+(L.length?120:0)+subs.length*(NW+28)+(G.length?120:0));
    boxes.push({id:v.id,x:X0,y,w,h,name:v.name,sub:v.cidr,cls:'vb'});N[v.id]={x:X0,y,w,h,ax:X0+w,ay:y+h/2};
    let x=X0+14;L.forEach((g,i)=>N[g.id]={x,y:y+40+i*ST,w:104,h:NH});if(L.length)x+=120;
    subs.forEach((s,i)=>{boxes.push({id:s.id,x,y:y+32,w:NW+16,h:h-42,name:s.name,sub:s.cidr,cls:'sb '+(s.public?'pub':'prv')});N[s.id]={x,y:y+32,w:NW+16,h:h-42};kids[i].forEach((k,j)=>N[k.id]={x:x+8,y:y+72+j*ST,w:NW,h:NH});x+=NW+28});
    G.forEach((g,i)=>N[g.id]={x:X0+w-118,y:y+h-54-i*ST,w:104,h:NH});
    maxR=Math.max(maxR,X0+w);y+=h+16}
  if(!S.vcns.length)maxR=X0+300;
  let H=Math.max(y,250);
  const pv=S.vcns.find(v=>S.igws.some(g=>g.vcn===v.id)),pb=pv&&N[pv.id];N.internet={x:6,y:pb?pb.y+40:H/2-22,w:112,h:NH};
  let rx=maxR+34;
  const occupied=[];
  S.drgs.forEach((d,i)=>{const a=S.atts.filter(t=>t.drg===d.id&&N[t.vcn]).map(t=>N[t.vcn].ay);let dy=a.length?a.reduce((p,c)=>p+c,0)/a.length-22:40;while(occupied.some(o=>Math.abs(o-dy)<ST))dy+=ST;occupied.push(dy);N[d.id]={x:rx,y:dy,w:112,h:NH};H=Math.max(H,dy+60)});
  if(S.drgs.length)rx+=140;
  [...S.buckets,...S.queues].forEach((b,i)=>{N[b.id]={x:rx,y:30+i*ST,w:124,h:NH};H=Math.max(H,30+(i+1)*ST)});
  const reg=S.buckets.length+S.queues.length;const W=rx+(reg?136:0);
  if(reg)boxes.push({x:rx-8,y:8,w:140,h:reg*ST+22,name:'Regional services',sub:'',cls:'rg'});
  for(const k in N){const n=N[k];n.ax??=n.x+n.w/2;n.ay??=n.y+n.h/2}
  return{N,boxes,W:W+6,H}}
function curve(a,b){const dx=b.ax-a.ax;if(Math.abs(dx)<60){const s=a.ax+90;return'M'+a.ax+' '+a.ay+'C'+s+' '+a.ay+' '+s+' '+b.ay+' '+b.ax+' '+b.ay}const m=a.ax+dx/2;return'M'+a.ax+' '+a.ay+'C'+m+' '+a.ay+' '+m+' '+b.ay+' '+b.ax+' '+b.ay}
function traceSeq(tr){const q=[];for(const h of tr.hops){if(!h.node){if(!h.ok&&q.length)q.at(-1).ok=false;continue}const l=q.at(-1);if(l&&l.id===h.node)l.ok=l.ok&&h.ok;else q.push({id:h.node,ok:h.ok})}return q}
function topo(){
  const L=layout(),{N}=L,seq=UI.trace?traceSeq(UI.trace).filter(s=>N[s.id]):[],stat=!UI.playing;
  const hs={};for(const x of eachBackend()){(hs[x.b.id]??=[]).push(x.h.status)}
  let e='';const edge=(a,b,c)=>{if(N[a]&&N[b])e+='<path class="e '+(c||'')+'" d="'+curve(N[a],N[b])+'"/>'};
  for(const g of S.igws){edge('internet',g.id,g.enabled?'':'off');for(const l of S.lbs)if(l.public&&ep(l.id).vcn?.id===g.vcn)edge(g.id,l.id);for(const i of S.insts)if(i.publicIp&&byId(i.subnet)?.vcn===g.vcn)edge(g.id,i.id)}
  for(const x of eachBackend())edge(x.lb.id,x.b.id,x.h.status==='OK'?'ok':'bad');
  for(const a of S.atts)edge(a.vcn,a.drg,'drg');
  for(const g of S.sgws)for(const b of S.buckets.slice(0,1))edge(g.id,b.id,'soft');
  const node=(id,ic,name,sub,dot,badge)=>{const n=N[id];if(!n)return'';const hit=stat&&seq.filter(s=>s.id===id),cls=hit&&hit.length?(hit.some(s=>!s.ok)?'fail':'pass'):'';const len=Math.floor((n.w-44)/6.5),l2=Math.floor((n.w-34)/5.7);
    return'<g class="nd '+cls+(UI.sel===id?' sel':'')+'" data-node="'+esc(id)+'" data-act="sel" data-a="'+esc(id)+'" tabindex="0" role="button" aria-label="'+esc(name+', '+sub+(badge?', health '+badge:''))+'" transform="translate('+n.x+' '+n.y+')"><title>'+esc(name+' '+sub)+'</title><rect width="'+n.w+'" height="'+n.h+'" rx="6"/><svg x="8" y="14" width="16" height="16" viewBox="0 0 24 24" class="ic"><path d="'+I[ic]+'"/></svg><text x="30" y="19" class="t1">'+esc(cut(name,len))+'</text><text x="30" y="34" class="t2">'+esc(cut(sub,l2))+'</text>'+(dot?'<circle class="d '+dot+'" cx="'+(n.w-9)+'" cy="9" r="4"/>':'')+(badge?'<g transform="translate('+(n.w-34)+' '+(n.h-9)+')"><rect class="bd '+(badge==='OK'?'ok':'bad')+'" width="'+(badge==='OK'?26:32)+'" height="15" rx="7.5"/><text class="bt" x="'+(badge==='OK'?13:16)+'" y="11">'+(badge==='OK'?'OK':'CRIT')+'</text></g>':'')+'</g>'};
  let n=node('internet','internet','Internet',CLIENT_IP);
  for(const g of S.igws)n+=node(g.id,'gw',g.name,'Internet GW',g.enabled?'ok':'off');
  for(const g of S.nats)n+=node(g.id,'gw',g.name,'NAT GW',g.blocked?'bad':'ok');
  for(const g of S.sgws)n+=node(g.id,'gw',g.name,'Service GW','ok');
  for(const d of S.drgs)n+=node(d.id,'drg',d.name,S.atts.filter(a=>a.drg===d.id).length+' attached','ok');
  for(const l of S.lbs){const h=l.backendSets.flatMap(b=>b.backends.map(x=>health(l,b,x).status)),k=h.filter(x=>x==='OK').length;n+=node(l.id,'lb',l.name,k+'/'+h.length+' OK',!h.length?'off':k===h.length?'ok':k?'warn':'bad')}
  for(const i of S.insts)n+=node(i.id,'compute',i.name,i.state==='RUNNING'?i.ip:'Stopped',i.state!=='RUNNING'?'off':i.app==='ok'?'ok':'bad',hs[i.id]?(hs[i.id].every(x=>x==='OK')?'OK':'CRITICAL'):'');
  for(const f of S.fns)n+=node(f.id,'fn',f.name,'Function','ok');
  for(const a of S.adbs)n+=node(a.id,'data',a.name,'ATP '+a.ip,a.state==='AVAILABLE'?'ok':'off');
  for(const b of S.buckets)n+=node(b.id,'os',b.name,b.visibility+', '+b.objects.length+' obj',b.visibility==='Public'?'warn':'ok');
  for(const x of S.queues)n+=node(x.id,'queue',x.name,x.messages.length+' message'+(x.messages.length===1?'':'s'));
  let tl='';if(stat)for(let i=1;i<seq.length;i++)tl+='<path class="tp '+(seq[i].ok?'pass':'fail')+'" d="'+curve(N[seq[i-1].id],N[seq[i].id])+'"/>';
  return'<div class="tscroll"><svg class="topo" viewBox="0 0 '+L.W+' '+L.H+'" style="width:'+(UI.zoom*100)+'%;min-width:'+Math.round(L.W*.62*UI.zoom)+'px;max-width:'+Math.round(L.W*1.3*UI.zoom)+'px" role="group" aria-label="Architecture diagram">'+L.boxes.map(b=>'<g '+(b.id?'data-act="sel" data-a="'+esc(b.id)+'" class="bx '+(UI.sel===b.id?'sel':'')+'"':'class="bx"')+'><rect class="'+b.cls+'" x="'+b.x+'" y="'+b.y+'" width="'+b.w+'" height="'+b.h+'" rx="8"/><text class="bt1" x="'+(b.x+9)+'" y="'+(b.y+16)+'">'+esc(cut(b.name,b.cls==='vb'?40:20))+'</text>'+(b.cls==='vb'?'<text class="bt2" x="'+(b.x+b.w-9)+'" y="'+(b.y+16)+'" text-anchor="end">'+esc(b.sub)+'</text>':'<text class="bt2" x="'+(b.x+9)+'" y="'+(b.y+30)+'">'+esc(b.sub+(b.cls.includes('pub')?' public':b.cls.includes('prv')?' private':''))+'</text>')+'</g>').join('')+(S.vcns.length?'':'<text class="bt1" x="150" y="110">No VCNs yet.</text><text class="bt2" x="150" y="130">Create one under VCNs &amp; Subnets, or start a guided lab.</text>')+e+'<g class="tl">'+tl+'</g>'+n+'<circle class="pk" r="7" cx="-20" cy="-20"/></svg></div>'}
function redrawTopo(){$$('.topohost').forEach(h=>{const sc=$('.tscroll',h),x=sc?sc.scrollLeft:0;h.innerHTML=topo()+(h.dataset.insp?inspector():'');const n=$('.tscroll',h);if(n)n.scrollLeft=x})}
function play(tr){
  UI.trace=tr;const tok=++playTok,reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce||document.hidden){UI.playing=false;redrawTopo();return}
  UI.playing=true;redrawTopo();
  const N=layout().N,seq=traceSeq(tr).filter(s=>N[s.id]),svgs=$$('svg.topo');if(!svgs.length||!seq.length){UI.playing=false;redrawTopo();return}
  const mark=s=>svgs.forEach(v=>{const g=$$('[data-node]',v).find(x=>x.dataset.node===s.id);if(g){g.classList.remove('pass');g.classList.add(s.ok?'pass':'fail')}});
  mark(seq[0]);let i=1;
  const step=()=>{if(tok!==playTok)return;if(i>=seq.length){UI.playing=false;svgs.forEach(v=>$('.pk',v).setAttribute('cx',-20));return}
    const s=seq[i],d=curve(N[seq[i-1].id],N[s.id]),ps=svgs.map(v=>{const p=document.createElementNS('http://www.w3.org/2000/svg','path');p.setAttribute('d',d);p.setAttribute('class','tp '+(s.ok?'pass':'fail'));$('.tl',v).appendChild(p);const len=p.getTotalLength();p.style.strokeDasharray=len;p.style.strokeDashoffset=len;$('.pk',v).setAttribute('class','pk '+(s.ok?'':'fail'));return{p,len,pk:$('.pk',v)}});
    const t0=performance.now(),D=430;const fr=t=>{if(tok!==playTok)return;const k=Math.min(1,Math.max(0,(t-t0)/D)),z=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2;for(const o of ps){o.p.style.strokeDashoffset=o.len*(1-z);const q=o.p.getPointAtLength(o.len*z);o.pk.setAttribute('cx',q.x);o.pk.setAttribute('cy',q.y)}
      if(k<1)requestAnimationFrame(fr);else{mark(s);i++;setTimeout(step,90)}};requestAnimationFrame(fr)};step()}
function inspector(){
  const id=UI.sel;if(!id)return'';const r=byId(id),col=colOf(id);if(!r&&id!=='internet')return'';
  const row=(k,v)=>'<dt>'+k+'</dt><dd>'+v+'</dd>';let d='',a='';
  if(id==='internet'){d=row('Client IP',mono(CLIENT_IP));a=btn('Trace from here','traceFrom','internet','sm')}
  else{const sn=r.subnet&&byId(r.subnet)||(col==='lbs'&&byId(r.subnets[0]));
    if(r.comp)d+=row('Compartment',esc(nm(r.comp)));if(r.cidr)d+=row('CIDR',mono(r.cidr));if(r.ip)d+=row('Private IP',mono(r.ip));if(r.publicIp)d+=row('Public IP',mono(r.publicIp));if(sn)d+=row('Subnet',esc(sn.name));
    if((r.nsgs||[]).length)d+=row('NSGs',esc(r.nsgs.map(nm).join(', ')));
    if(col==='insts'){d+=row('State',chip(r.state,r.state==='RUNNING'?'ok':'off')+' '+chip('app '+r.app,r.app==='ok'?'ok':'bad'))+row('App port',r.port);const h=[...eachBackend()].filter(x=>x.b.id===id);if(h.length)d+=row('LB health',h.map(x=>chip(x.h.status,x.h.status==='OK'?'ok':'bad')+' '+esc(x.h.reason)).join('<br>'))}
    if(col==='lbs')d+=row('Backends',r.backendSets.flatMap(b=>b.backends.map(x=>{const h=health(r,b,x);return esc(nm(x.id))+' '+chip(h.status,h.status==='OK'?'ok':'bad')})).join('<br>')||'none');
    if(col==='subnets')d+=row('Access',r.public?'Public':'Private')+row('Route table',esc(nm(r.rt)))+row('Security Lists',esc(r.sls.map(nm).join(', ')));
    if(col==='vcns')d+=row('Subnets',S.subnets.filter(s=>s.vcn===id).length)+row('Flow logs',r.flowLogs?'On':'Off');
    if(col==='buckets')d+=row('Visibility',r.visibility)+row('Objects',r.objects.length);if(col==='fns')d+=row('Trigger',r.trigger)+row('Dynamic groups',esc(dgsFor(r).map(x=>x.name).join(', ')||'none'));
    if(col==='drgs')d+=row('Attached',esc(S.atts.filter(x=>x.drg===id).map(x=>nm(x.vcn)).join(', ')||'none'));if(col==='adbs')d+=row('State',chip(r.state,r.state==='AVAILABLE'?'ok':'off'));if(col==='igws')d+=row('Enabled',r.enabled?'Yes':'No');
    if(col==='insts')a+=instBtns(r);
    if(['insts','fns'].includes(col))a+=btn('Trace from here','traceFrom',id,'sm');if(['insts','lbs','buckets','adbs'].includes(col))a+=btn('Trace to here','traceTo',id,'sm');
    a+=btn('Open page','go',COLVIEW[col],'sm')+btn('Show Terraform','iacFor',id,'sm')}
  return'<aside class="insp" aria-label="Inspector"><header><div><b>'+esc(r?r.name:'Internet')+'</b><small>'+(r?COLNAME[col]:'Outside OCI')+'</small></div>'+btn('Close','sel','','sm')+'</header><dl>'+d+'</dl><div class="acts">'+a+'</div></aside>'}
const instBtns=i=>(i.state==='RUNNING'?btn('Stop','inst',i.id+'|stop','sm'):btn('Start','inst',i.id+'|start','sm pri'))+(i.app!=='error-500'?btn('Simulate App Crash (500)','inst',i.id+'|crash','sm'):'')+(i.app!=='timeout'?btn('Simulate Timeout','inst',i.id+'|hang','sm'):'')+(i.app!=='ok'?btn('Restore App (200)','inst',i.id+'|ok','sm pri'):'');

/* ===== Info banners ===== */
const INFO={
 certs:['A TLS certificate proves that a site owns its name, and it lets browsers encrypt the connection. OCI Certificates stores certificates and gives them to Load Balancer listeners. A listener on port 443 needs one that is ACTIVE and lists the exact name visitors type.','OCI Certificates = AWS Certificate Manager (ACM). An OCI private CA = AWS Private CA.'],
 browser:['Open a site the way a visitor would. The simulator looks up the name in OCI DNS, crosses the Internet Gateway, checks security rules, the Load Balancer listener and the WAF, and then asks a healthy backend for the page. When a step fails, you see the browser error and the exact cause.','Opening your Route 53 name in a browser, through AWS WAF and an ALB, to EC2.'],
 dns:['OCI DNS turns names into IP addresses. A zone holds the records for one domain. Public zones answer the whole internet. Private zones answer only inside your VCNs.','DNS zone = Route 53 hosted zone.'],
 waf:['The web application firewall inspects HTTP requests that reach a Load Balancer. It can block visitors by address, by path or by how fast they send requests, before the traffic reaches your servers.','OCI WAF on a Load Balancer = AWS WAF on an ALB. Path and address rules = web ACL rules.'],
 cidr:['Work out how big a range is, which addresses you can use, and how to divide it without collisions. OCI keeps 3 addresses in every subnet: the first two and the last one.','The same planning you do for VPC subnets. AWS keeps 5 addresses, OCI keeps 3.'],
 vnic:['A virtual network interface card (VNIC) connects an instance to a subnet. It holds the private IP, the optional public IP and the Network Security Groups. Security Lists come from the subnet, so they apply to every VNIC in it.','VNIC = elastic network interface (ENI). NSGs on the VNIC = security groups on the ENI.'],
 arch:['Three designs that most teams start from. Load one, look at how the parts connect, then break something and use the browser and logs to find out what happened.','The same patterns as in the AWS Architecture Center.'],
 vcn:['A Virtual Cloud Network is your private network inside one OCI region. You choose its IP range and split it into subnets. A public subnet permits public IPs on its resources, a private one never does.','VCN = VPC. Subnets are regional in OCI, so one subnet spans every availability domain.'],
 rt:['A route table tells packets leaving a subnet where to go next. The most specific matching rule wins. Traffic inside the VCN is always routed locally.','Route table = VPC route table.'],
 gw:['An Internet Gateway lets public IPs talk to the internet both ways. A NAT Gateway lets private resources start outbound connections only. A Service Gateway reaches Object Storage and other Oracle services without using the internet.','IGW and NAT Gateway are the same idea in AWS. Service Gateway = VPC gateway endpoint.'],
 sec:['Security Lists apply to every resource in a subnet. Network Security Groups apply only to the resources you add to them. Traffic is allowed if any rule in either one matches, and everything else is dropped. There are no deny rules.','NSG = Security Group. A Security List resembles a NACL, but it is stateful by default and only has allow rules.'],
 drg:['A Dynamic Routing Gateway is a regional router that joins VCNs, on-premises networks and other regions. Attach each VCN, then point subnet route tables at the DRG on both sides.','DRG = Transit Gateway. DRG route tables = TGW route tables.'],
 compute:['Compute instances are virtual machines. Flex shapes let you choose the exact number of OCPUs and memory. Break the app here and watch Load Balancer health and logs react.','Compute instance = EC2. NSG membership is set per network card, as with Security Groups.'],
 lb:['A Load Balancer takes requests on a listener and spreads them over a backend set. It checks each backend on a schedule and only sends traffic to those that report OK.','Load Balancer = ALB, backend set = target group, OK / CRITICAL = healthy / unhealthy.'],
 fn:['OCI Functions runs your container code when something calls it, and you pay only while it runs. The function has no password. Its rights come from a dynamic group and a policy.','Functions = Lambda. Dynamic group plus policy = execution role.'],
 os:['Object Storage keeps files of any size in buckets. Buckets are private unless you change them. A Pre-Authenticated Request is a secret link that works without signing in.','Object Storage = S3. Pre-Authenticated Request = presigned URL.'],
 data:['Autonomous Database is a managed Oracle database that patches and tunes itself. Queue holds messages so one service can hand work to another without waiting for it.','Autonomous Database is closest to RDS or Aurora Serverless. Queue = SQS.'],
 iam:['Compartments are folders for resources that also act as access boundaries. Policies are plain English sentences that grant a group or dynamic group a verb on a resource type. Verbs build up: inspect, read, use, manage.','Compartment = a logical folder, close to an AWS account in an OU. Dynamic group = the "who" of an EC2 or Lambda role.'],
 traffic:['Pick a source and destination, then follow the packet through each check OCI makes. The first failed check turns red and tells you what to change.','Similar to VPC Reachability Analyzer, plus the application and IAM checks.'],
 logs:['OCI Logging collects service logs into log groups. Flow logs show accepted and rejected packets, Load Balancer logs show requests, and Function logs show what your code did.','Logging = CloudWatch Logs. VCN Flow Logs = VPC Flow Logs.'],
 iac:['Infrastructure as code describes your cloud in files you can review and repeat. This page writes Terraform and OCI CLI commands from whatever is in the simulator right now. OCI Resource Manager runs the Terraform for you and keeps its state.','Resource Manager is closest to CloudFormation, but it runs standard Terraform. The oci CLI = aws CLI.']};
const banner=v=>INFO[v]?'<details class="info" data-info="'+v+'"'+(CLOSED[v]?'':' open')+'><summary>What is this used for?</summary><p>'+INFO[v][0]+'</p><p class="aws"><b>AWS equivalent:</b> '+INFO[v][1]+'</p>'+examLine(v)+'</details>':'';
const head=(t,b)=>'<div class="hd"><h1>'+t+'</h1><div class="acts">'+(b||'')+'</div></div>';
