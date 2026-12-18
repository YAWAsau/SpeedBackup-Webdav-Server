// Serialize writes so rapid appearance clicks cannot leave an older theme on the server.
globalThis.SBPowerThemeSync=(()=>{let queue=Promise.resolve(),last='';return (api,preferences)=>{const next=queue.catch(()=>{}).then(async()=>{const theme=preferences.all(),key=JSON.stringify(theme);if(key===last)return;await api('/api/v1/admin/power',{method:'POST',body:{action:'theme',theme}});last=key;});queue=next;return next;};})();
globalThis.SBPowerSettings={mount({container,api,current,preferences,say}){
 const tr=typeof say==='function'?say:tw=>tw;
 const panel=document.createElement('div');panel.className='section pad dav-gap';
 panel.innerHTML=`<h3>${tr('備份完成後關機','备份完成后关机')}</h3>
 <p class="muted">${tr('整次作業收尾後由腳本請求；失敗或部分完成時，必須先由使用者明確確認。Windows 原生視窗顯示 60 秒倒數，可取消或延後；其他傳輸進行中會等待。','整次作业收尾后由脚本请求；失败或部分完成时，必须先由用户明确确认。Windows 原生窗口显示 60 秒倒计时，可取消或延后；其他传输进行中会等待。')}</p>
 <label class="check-label"><input type="checkbox" id="powerEnabled" disabled>${tr('允許已授權腳本請求關機（預設關閉）','允许已授权脚本请求关机（默认关闭）')}</label>
 <p id="powerStatus" class="muted tiny" role="status">${tr('正在讀取…','正在读取…')}</p>
 <label class="check-label"><input type="checkbox" id="pairingEnabled">${tr('允許裝置配對（首次需在電腦批准）','允许设备配对（首次需在电脑批准）')}</label>
 <p class="muted tiny">${tr('支援匿名 WebDAV。手機與電腦比對完整指紋後授權；之後免重複配對。','支持匿名 WebDAV。手机与电脑比对完整指纹后授权；之后免重复配对。')}</p>
 <h4 class="power-subhead">${tr('已配對手機與待批准裝置','已配对手机与待批准设备')}</h4>
 <p class="muted tiny">${tr('刪除會立即作廢授權；手機下次請求時須重新在電腦批准。','删除会立即作废授权；手机下次请求时须重新在电脑批准。')}</p>
 <div id="powerDevices" class="power-devices"></div>
 <div class="power-controls toolbar dav-gap">
  <button class="btn ghost" data-power="revoke_pairs">${tr('撤銷目前短效憑證','撤销当前短效凭证')}</button>
  <button class="btn ghost" data-power="rotate">${tr('舊版：建立／更新關機授權','旧版：创建／更新关机授权')}</button>
  <button class="btn ghost" data-power="preview">${tr('預覽提示（不會關機）','预览提示（不会关机）')}</button>
 </div>
 <p class="muted tiny">${tr('授權只顯示一次，更新後舊授權立即失效並停用自動關機。新版 DEX 使用裝置配對，不需複製此舊版憑證。','授权只显示一次，更新后旧授权立即失效并停用自动关机。新版 DEX 使用设备配对，不需复制此旧版凭证。')}</p>
 <input class="input mono hidden" id="powerToken" readonly aria-label="${tr('新的關機授權','新的关机授权')}" autocomplete="off">
 <p id="powerJob" role="status"></p>
 <div id="powerJobActions" class="toolbar hidden"><button class="btn" data-power="defer">${tr('延後 10 分鐘','延后 10 分钟')}</button><button class="btn danger" data-power="cancel">${tr('取消關機','取消关机')}</button></div>`;
 container.append(panel);let state=null,working=false;
 const q=id=>panel.querySelector('#'+id);
 function draw(v){
  if(!current())return;state=v;
  q('pairingEnabled').checked=!!v.pairing_enabled;q('pairingEnabled').disabled=!v.supported||!v.ready;
  const list=q('powerDevices');list.replaceChildren();
  const entries=Object.values(v.devices||{});
  if(!entries.length){
   const emptyEl=document.createElement('p');emptyEl.className='muted tiny';emptyEl.textContent=tr('目前沒有已配對手機或待批准裝置','当前没有已配对手机或待批准设备');list.append(emptyEl);
  }
  for(const d of entries){
   const row=document.createElement('div');row.className='power-device-row';
   const info=document.createElement('div');info.className='power-device-info';
   const head=document.createElement('div');head.className='power-device-head';
   const name=document.createElement('strong');name.textContent=d.name||tr('未命名裝置','未命名设备');
   const badge=document.createElement('span');
   badge.className='badge '+(d.approved?'good':d.revoked?'bad':'warn');
   badge.textContent=d.approved?tr('已授權','已授权'):d.revoked?tr('已撤銷','已撤销'):tr('等待批准','等待批准');
   head.append(name,badge);
   const fp=document.createElement('code');fp.className='power-fp mono tiny muted';fp.textContent=d.id;
   info.append(head,fp);
   const actions=document.createElement('div');actions.className='power-device-actions';
   const btns=d.approved||d.revoked?[['delete_device',tr('刪除授權','删除授权'),'btn ghost']]:[['approve_device',tr('核對指紋後允許','核对指纹后允许'),'btn primary'],['revoke_device',tr('拒絕','拒绝'),'btn ghost'],['delete_device',tr('刪除','删除'),'btn ghost']];
   for(const [a,label,cls] of btns){const b=document.createElement('button');b.className=cls;b.textContent=label;b.onclick=()=>action(a,d.id);actions.append(b);}
   row.append(info,actions);list.append(row);
  }
  q('powerEnabled').checked=v.enabled;q('powerEnabled').disabled=!v.supported||!v.configured||!v.ready;
  q('powerStatus').textContent=!v.supported?tr('目前僅支援 Windows 桌面提示','当前仅支持 Windows 桌面提示'):!v.ready?tr('關機設定無法讀取，功能已鎖定','关机设置无法读取，功能已锁定'):v.enabled?tr('已允許備份後關機','已允许备份后关机'):tr('備份後關機已關閉','备份后关机已关闭');
  for(const b of panel.querySelectorAll('[data-power]'))b.disabled=!v.supported;
  const j=v.job,pending=j&&['waiting','countdown','deferred'].includes(j.state);
  q('powerJob').textContent=j?(j.preview?tr('預覽 · ','预览 · '):'')+j.message+(j.deadline_ms?' · '+Math.max(0,Math.ceil((j.deadline_ms-v.server_ms)/1000))+tr(' 秒',' 秒'):''):'';
  q('powerJobActions').classList.toggle('hidden',!pending);
  if(v.token){q('powerToken').classList.remove('hidden');q('powerToken').value=v.token;}
 }
 async function load(){try{draw(await api('/api/v1/admin/power'));}catch(e){if(current())q('powerStatus').textContent=e.message;}}
 async function action(action,device_id){if(working)return;working=true;try{if(action==='preview')await SBPowerThemeSync(api,preferences);draw(await api('/api/v1/admin/power',{method:'POST',body:{action,...(device_id?{device_id}:{}),job_id:state?.job?.job_id||'',...(action==='theme'?{theme:preferences.all()}:{})}}));}catch(e){if(current())q('powerStatus').textContent=e.message;}finally{working=false;}}
 q('pairingEnabled').onchange=()=>action(q('pairingEnabled').checked?'enable_pairing':'disable_pairing');
 q('powerEnabled').onchange=()=>action(q('powerEnabled').checked?'enable':'disable');
 for(const b of panel.querySelectorAll('[data-power]'))b.onclick=()=>action(b.dataset.power);
 const timer=setInterval(()=>{if(!current()){clearInterval(timer);q('powerToken').value='';return;}if(!working)void load();},2000);void load();
}};
