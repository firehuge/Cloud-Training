/* start last, once every page is registered */
(function boot(){let ok=false;try{const d=JSON.parse(localStorage.getItem(KEY));if(d&&d.S&&d.S.app==='oci-simulator'){const s=webClean(Object.assign(blank(),d.S));certClean(s,Array.isArray(d.S.certs));if(!tryState(s)){ok=true;DONE=d.DONE||{};CLOSED=d.CLOSED||{}}}}catch(e){}
  if(!ok)loadPreset('full');UI=newUI();const v=location.hash.slice(1);if(VIEWS[v])UI.view=v;syncHealth();save();render()})();
