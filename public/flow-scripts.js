'use strict';
function flowScriptCount(){return [flowDraft,...flowDraft.branches].reduce((sum,p)=>sum+(p.scripts||[]).length,0);}
function scriptPlacement(boundary){return Number(boundary)===0?T('टिकट बनते समय'):IT`स्वीकृति ${number(boundary)} के बाद`;}
function flowScriptPreview(path,boundary){return (path.scripts||[]).filter(s=>Number(s.after_step)===boundary).map(s=>IH`<li class="flow-script-preview"><small>वैदिक स्क्रिप्ट · ${s.mode==='async'?T('असमकालिक'):T('समकालिक')}</small><strong>${esc(s.name)}</strong><span>${scriptPlacement(s.after_step)}</span></li>`).join('');}
function flowScriptEditor(path,index){
  path.scripts||=[];path.scripts.sort((a,b)=>Number(a.after_step)-Number(b.after_step));
  if(!data.extensions_enabled&&!path.scripts.length)return '';
  return IH`<section class="flow-script-editor"><h3>वैदिक स्क्रिप्ट चरण</h3><p class="flow-help">सर्वर पर वर्तमान उपयोगकर्ता की अनुमतियों से चलेंगे। वर्तमान अभिलेख केवल पढ़ने के लिए है; बदलाव के लिए डेटा संचालन प्रयोग करें। समकालिक त्रुटि पूरा परिवर्तन वापस करेगी। असमकालिक कार्य स्वीकृति को नहीं रोकता। प्रति चरण अधिकतम ८ KiB स्रोत।</p><ol>${path.scripts.map((s,i)=>IH`<li data-script-index="${i}"><label>वैदिक चरण ${number(i+1)} का नाम<input data-script-field="name" value="${esc(s.name)}" required maxlength="80"></label><div class="field-row"><label>निष्पादन स्थान<select data-script-field="after_step">${Array.from({length:path.steps.length+1},(_,n)=>`<option value="${n}" ${Number(s.after_step)===n?'selected':''}>${esc(scriptPlacement(n))}</option>`).join('')}</select></label><label>निष्पादन<select data-script-field="mode"><option value="sync" ${s.mode==='sync'?'selected':''}>समकालिक</option><option value="async" ${s.mode==='async'?'selected':''}>असमकालिक</option></select></label></div><label>वैदिक स्रोत<textarea data-script-field="source" class="code-input" rows="7" spellcheck="false" required maxlength="8192">${esc(s.source)}</textarea></label><div class="flow-actions"><button type="button" class="secondary" data-script-action="validate">स्रोत जाँचें</button><button type="button" class="secondary" data-script-action="debug">डिबगर</button><button type="button" class="secondary" data-script-action="up" ${i===0||s.after_step!==path.scripts[i-1].after_step?'disabled':''}>चरण ऊपर करें</button><button type="button" class="secondary" data-script-action="down" ${i===path.scripts.length-1||s.after_step!==path.scripts[i+1].after_step?'disabled':''}>चरण नीचे करें</button><button type="button" class="secondary" data-script-action="remove">चरण हटाएँ</button></div><pre data-script-result class="studio-output" role="status"></pre></li>`).join('')}</ol><button type="button" class="secondary" data-script-action="add" ${path.scripts.length>=8||flowScriptCount()>=16||!data.extensions_enabled?'disabled':''}>＋ वैदिक चरण जोड़ें</button></section>`;
}
function wireFlowScripts(){
  $('flow-path-editor').querySelectorAll('[data-script-action]').forEach(button=>button.onclick=async()=>{
    const path=pathAt(Number(button.closest('[data-path]').dataset.path)),index=Number(button.closest('[data-script-index]')?.dataset.scriptIndex||0),action=button.dataset.scriptAction;
    if(action==='debug'){FlowDebugger.open(path,index,Number(button.closest('[data-path]').dataset.path));return;}
    if(action==='validate'){
      const output=button.closest('[data-script-index]').querySelector('[data-script-result]');button.disabled=true;
      try{const result=await request('/api/extensions/validate','POST',{source:path.scripts[index].source});output.textContent=result.valid?T('स्रोत मान्य है।'):JSON.stringify(result.logs,null,2);}catch(error){output.textContent=error.message;}finally{button.disabled=false;}return;
    }
    let added;
    if(action==='add'&&path.scripts.length<8&&flowScriptCount()<16){added={name:T('वैदिक चरण'),after_step:'0',mode:'sync',source:'वद(वर्तमान);'};path.scripts.push(added);}
    if(action==='remove')path.scripts.splice(index,1);
    if(action==='up'&&index>0)[path.scripts[index-1],path.scripts[index]]=[path.scripts[index],path.scripts[index-1]];
    if(action==='down'&&index<path.scripts.length-1)[path.scripts[index+1],path.scripts[index]]=[path.scripts[index],path.scripts[index+1]];
    const pathIndex=Number(button.closest('[data-path]').dataset.path);flowPathEditor();updateFlowPreview();
    $('flow-path-editor').querySelector(added?`[data-path="${pathIndex}"] [data-script-index="${path.scripts.indexOf(added)}"] [data-script-field="name"]`:`[data-path="${pathIndex}"] [data-script-action="add"]`)?.focus();
  });
}
function changeFlowScript(event){
  const target=event?.target;if(!target?.dataset.scriptField)return false;
  const path=pathAt(Number(target.closest('[data-path]').dataset.path)),index=Number(target.closest('[data-script-index]').dataset.scriptIndex),step=path.scripts[index];
  step[target.dataset.scriptField]=target.value;target.closest('[data-script-index]').querySelector('[data-script-result]').textContent='';
  if(target.dataset.scriptField==='after_step'&&event.type==='change'){const p=Number(target.closest('[data-path]').dataset.path);flowPathEditor();$('flow-path-editor').querySelector(`[data-path="${p}"] [data-script-index="${path.scripts.indexOf(step)}"] [data-script-field="after_step"]`)?.focus();}
  updateFlowPreview();return true;
}
function clampFlowScripts(path){for(const script of path.scripts||[])script.after_step=String(Math.min(Number(script.after_step),path.steps.length));}
function flowScriptProgress(id){
  const scripts=(data.script_steps||[]).filter(s=>s.record_id===id);const states={waiting:T('क्रम की प्रतीक्षा'),queued:T('पृष्ठभूमि कार्य'),succeeded:T('पूरा हुआ'),failed:T('असफल'),skipped:T('छोड़ा गया')};
  return scripts.length?IH`<section class="approval-progress"><h3>वैदिक स्क्रिप्ट चरण</h3><ol>${scripts.map(s=>`<li><strong>${esc(s.name)}</strong><p>${scriptPlacement(s.after_step)} · ${states[s.state]||esc(s.state)} · ${s.mode==='async'?T('असमकालिक'):T('समकालिक')}</p></li>`).join('')}</ol></section>`:'';
}
