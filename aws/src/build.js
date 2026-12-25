// node src/build.js : joins the parts into one offline file
const fs=require('fs'),r=f=>fs.readFileSync(__dirname+'/'+f,'utf8');
const js=['1-engine','1-web','1c-logfilter','2-presets','2b-scenarios','3-core','4-iac-out','4-iac-in','5-views','5b-web-views','5c-v12-views','6-main','csx-extras'].map(f=>r(f+'.js')).join('\n').replace(/<\/script/gi,'<\\/script');
const h=r('shell.html').replace('/*CSS*/',()=>r('style.css')).replace('/*JS*/',()=>js);
fs.writeFileSync(__dirname+'/../aws-simulator.html',h);console.log(h.length+' chars');