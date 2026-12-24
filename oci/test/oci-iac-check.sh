#!/usr/bin/env bash
# Checks generated IaC: terraform validate + fmt, bash -n, and every oci CLI flag against the installed CLI.
set -u; T=/tmp/ocitools; O=/tmp/ocitf; HERE=$(cd "$(dirname "$0")" && pwd)
rm -rf $O/gen; mkdir -p $O/gen $O/bin
S="$HERE/../src"; cat "$S/1-engine.js" "$S/1b-web-tools.js" "$S/1c-certs.js" "$S/1d-logquery.js" "$S/2-presets.js" "$S/2b-scenarios.js" "$S/3-iac.js" > $O/gen.js
cat >> $O/gen.js <<'E'
const fs=require('fs');const put=(n)=>{fs.mkdirSync('/tmp/ocitf/gen/'+n,{recursive:true});fs.writeFileSync('/tmp/ocitf/gen/'+n+'/main.tf',iacText('tf'));fs.writeFileSync('/tmp/ocitf/gen/'+n+'/deploy.sh',iacText('cli'))};
loadPreset('full');put('full');
loadPreset('broken');put('broken');loadPreset('empty');put('empty');
loadPreset('empty');for(const k of STACKS){const e=stackDeploy(k);if(e)throw e}put('stacks');
for(const l of LABS){startLab(l.id);put('lab-'+l.id)}
// kitchen sink: every optional branch
loadPreset('full');const l=S.lbs[0];l.backendSets.push({id:'bs-api',name:'api-set',policy:'IP_HASH',hc:{path:'/healthz',port:9000,code:204},backends:[{id:'fn-order-writer',kind:'fn',port:0,drain:false},{id:'inst-web-1',kind:'inst',port:8080,drain:true}]});
l.listeners[0].rules=[{path:'/api',bs:'bs-api'},{path:'/api/v2',bs:'bs-web'}];
S.zones.push({id:'zone-int',name:'corp.internal',dns:'corp.internal',vis:'private',comp:'comp-net'});S.recs.push({id:'rec-1',name:'db.corp.internal',zone:'zone-int',type:'A',value:'10.0.3.10',target:'',ttl:60},{id:'rec-2',name:'vm.company.local',zone:'zone-company',type:'A',value:'1.2.3.4',target:'inst-web-1',ttl:60});
S.wafs[0].rules.push({id:'w9',name:'allow-office',kind:'ip',match:'203.0.113.0/24, 198.51.100.7/32',action:'allow',pri:1});S.wafs.push({id:'waf-2',name:'strict',on:false,def:'deny',attach:['lb-prod'],comp:'comp-prod',rules:[]});
S.buckets[0].par='read and write';S.buckets[1].par='read';S.fns[0].trigger='event';S.fns[0].eventBucket='bkt-public';S.insts[1].state='STOPPED';S.insts[0].publicIp='1.2.3.4';S.nsgs[1].rules.push(R('egress','udp',ALLSVC,53,53,'dns "quoted" ${x}',{peerType:'service'}),R('ingress','icmp','10.0.0.0/8',null,null,'',{stateless:true}));
S.drts[0].rules.push({id:'r-1',dest:'10.9.0.0/16',att:'att-prod'});S.adbs[0].nsgs=['nsg-app'];S.fns[0].nsgs=['nsg-app'];S.sls[0].rules.push(R('ingress','udp','0.0.0.0/0',5000,5100,'range'));S.dgs.push({id:'dg-x',name:'OneFn',rule:"ANY {resource.id = 'fn-order-writer', instance.id = 'inst-web-1'}"});S.policies[2].statements.push("Allow dynamic-group OneFn to manage objects in compartment prod where all {target.bucket.name = 'prod-assets', request.permission = 'OBJECT_CREATE'}");S.certs.push(certMake({name:'internal cert',kind:'managed',domains:['app.corp.internal','*.corp.internal'],comp:'comp-net'}));put('sink');l.listeners.forEach(x=>{if(x.proto==='HTTPS')x.cert=''});put('nocert');
E
node $O/gen.js || exit 1
cat > $O/bin/oci <<'E'
#!/usr/bin/env python3
import sys,json
open('/tmp/ocitf/argv.jsonl','a').write(json.dumps(sys.argv[1:])+'\n');print('ocid1.fake.oc1..abc')
E
chmod +x $O/bin/oci; bad=0
for d in $O/gen/*/; do n=$(basename $d); cp -r $O/full/.terraform $O/full/.terraform.lock.hcl $d
 ( cd $d; for c in $(grep -ho 'file("[^"]*")' main.tf | cut -d'"' -f2); do echo x > "$c"; done; $T/terraform validate -json | python3 -c "
import json,sys; r=json.load(sys.stdin); e=[x for x in r['diagnostics'] if x['severity']=='error']; w={x['summary']+' '+x['detail'][:60] for x in r['diagnostics'] if x['severity']!='error'}
print('$n','valid' if r['valid'] else 'INVALID',[ (x['summary'],x['detail'][:200],x.get('range',{}).get('start')) for x in e],w or '')"
 $T/terraform fmt -check >/dev/null || { echo "$n fmt differs"; $T/terraform fmt -diff | head -20; } )
 bash -n $d/deploy.sh || echo "$n BAD BASH"
 : > $O/argv.jsonl; ( cd $d; sed -i 's/read -rsp.*/ADB_PASSWORD=x/' deploy.sh; touch config.json; PATH=$O/bin:$PATH bash deploy.sh >/dev/null ) || echo "$n script exit nonzero"
 $T/v/bin/python "$HERE/oci-cli-check.py" $n
done
