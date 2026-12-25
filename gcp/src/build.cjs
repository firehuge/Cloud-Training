// Builds ../gcp-simulator.html from the source parts in this folder: node build.cjs
const fs=require('fs'),p=require('path');const r=f=>fs.readFileSync(p.join(__dirname,f),'utf8');
const js=['1-engine.js','1b-web-tools.js','1c-certs.js','1d-logquery.js','2-presets-labs.js','2b-scenarios.js','3-iac.js','4-ui-core.js','5-ui-pages.js','6-web-ui.js','6c-v12-ui.js','7-v11.js','7b-v12.js','8-boot.js','csx-extras.js'].map(r).join('\n').replace(/<\/script/gi,'<\\/script');
const out=r('shell.html').replace('/*CSS*/',()=>r('ui.css')).replace('/*JS*/',()=>js);
fs.writeFileSync(p.join(__dirname,'..','gcp-simulator.html'),out);console.log('built',out.length);
