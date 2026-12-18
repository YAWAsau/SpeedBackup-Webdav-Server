(function(root){
  'use strict';
  const choices={theme:['system','dark','black','white'],accent:['blue','teal','violet'],density:['comfortable','compact'],motion:['system','full','reduce']};
  const defaults={theme:'system',accent:'blue',density:'comfortable',motion:'system'};
  const read=(key)=>{try{return localStorage.getItem(key);}catch(_){return null;}};
  const listeners=new Set();
  let current={...defaults,theme:read('sb_theme')||'system'};
  try{
    const saved=JSON.parse(read('sb_appearance')||'{}');
    if(saved&&typeof saved==='object')for(const key of Object.keys(defaults))if(key in saved)current[key]=saved[key];
  }catch(_){}
  function update(values){
    for(const key of Object.keys(defaults)){
      const value=values[key]??current[key];current[key]=choices[key].includes(value)?value:defaults[key];
      document.documentElement.dataset[key]=current[key];
    }
    let persisted=true;
    try{localStorage.setItem('sb_appearance',JSON.stringify(current));localStorage.setItem('sb_theme',current.theme);}catch(_){persisted=false;}
    for(const listener of listeners)listener({...current});
    return persisted;
  }
  root.SBPreferences={get:()=>current.theme,set:value=>{update({theme:value});return current.theme;},all:()=>({...current}),subscribe:fn=>{listeners.add(fn);return ()=>listeners.delete(fn);},update,reset:()=>update(defaults),read};
  update(current);
})(globalThis);
