import fs from 'fs';const d=import.meta.dirname+'/';const js=['1-engine.js','1b-web-tools.js','1c-certs.js','1d-logquery.js','2-presets.js','2b-scenarios.js','3-iac.js','4-ui.js','5-views.js','6-actions.js','6-web-ui.js','6c-v12-ui.js','7-v11.js','7b-v12.js','8-boot.js','csx-extras.js'].map(f=>fs.readFileSync(d+f,'utf8')).join('\n').replace(/^'use strict';/m,'');
if(js.includes('</script'))throw Error('script close tag in js');
const h=fs.readFileSync(d+'shell.html','utf8').replace('/*CSS*/',()=>fs.readFileSync(d+'style.css','utf8')).replace('/*JS*/',()=>"'use strict';\n"+js);
fs.writeFileSync(d+'../oci-simulator.html',h);console.log('built',h.length);
