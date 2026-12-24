
const fs=require('fs'),vm=require('vm'),rd=f=>fs.readFileSync(__dirname+'/'+f,'utf8');
const src=['1-engine.js','1-web.js','2-presets.js','4-iac-out.js','4-iac-in.js'].map(f=>rd('../src/'+f)).join('\n');
const hand={cfn:rd('hand.yaml'),tf:rd('hand.tf')},out=process.env.OUT||require('path').join(require('os').tmpdir(),'aws-sim-iac');fs.mkdirSync(out,{recursive:true});
const write=(f,o)=>{fs.writeFileSync(out+'/'+f+'.yaml',o.cfn);fs.mkdirSync(out+'/'+f,{recursive:true});fs.writeFileSync(out+'/'+f+'/main.tf',o.tf)};
vm.runInNewContext(src+rd('iac.body.js'),{console,structuredClone,TextEncoder,hand,write});