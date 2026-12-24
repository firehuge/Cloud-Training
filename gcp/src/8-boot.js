/* start last, once every page is registered */
(function boot(){let ok=false;try{const s=localStorage.getItem('gcp-sim-v1');if(s){loadState(JSON.parse(s));ok=true;}}catch(e){ok=false;}if(!ok)presetFull();setView(location.hash.slice(1)||'overview');})();
