const fs=require('fs');const r=f=>fs.readFileSync(__dirname+'/'+f,'utf8');
const js=['core.js','web.js','kql.js','scenarios.js','ui.js','webui.js','iac.js','labs.js','v12.js','boot.js','csx-extras.js'].map(r).join('\n').replace(/<\/script/gi,'<\\/script');
fs.writeFileSync(__dirname+'/../azure-simulator.html',`<!DOCTYPE html>
<html lang="en" data-cloud="azure">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Azure Training Simulator</title>
<link rel="icon" href="data:,">
<style>
${r('style.css')}
</style>
</head>
<body>
<header id="top"><strong><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#0078D4" d="M13 3 5 18h4L16 5z"/><path fill="#50E6FF" d="m14 8 6 13H8l7-2-3-5z"/></svg>Azure Training Simulator</strong>
<label for="preset">Environment</label><select id="preset"><option value="full">Full Working Architecture</option><option value="broken">Broken Prod Troubleshooting</option><option value="empty">Empty Sandbox</option><option value="custom" hidden disabled>Custom</option></select>
<button type="button" class="b" data-a="exp">Export</button><button type="button" class="b" data-a="imp">Import</button><button type="button" class="b" data-a="reset">Reset</button><button type="button" class="b" data-a="go" data-v="browser">Web Browser</button><button type="button" class="b pri" data-a="quick">Simulate Traffic</button><input id="file" type="file" accept=".json,application/json" hidden aria-label="Import environment file"></header>
<nav id="nav" aria-label="Services"></nav>
<section id="lab" aria-label="Current lab" hidden></section>
<main id="main"></main>
<dialog id="dlg" aria-label="Form"></dialog><div id="toast" role="status"></div>
<datalist id="tags"><option>*</option><option>Internet</option><option>VirtualNetwork</option><option>AzureLoadBalancer</option><option>GatewayManager</option><option>Storage</option></datalist>
<datalist id="paths"><option>/</option><option>/products</option><option>/orders/1042</option><option>/api/status</option><option>/health</option></datalist>
<script>
${js}
</script>
</body>
</html>
`);