'use strict';
window.DeveloperStudio=(()=>{
  let tab='rules',catalog=[],rules=[],editing=null,debugSession=null,vm=null,queue=Promise.resolve(),generation=0,historyPayload;
  const draft={source:'वद(वर्तमान);',target:'server',table:'records',current:'{"priority":"3"}',breakpoints:'',record_id:'',as_user:''};
  const api=(path,method='GET',body)=>requestRaw('/api/extensions/'+path,method,body);
  const json=value=>JSON.stringify(value,null,2);
  const options=(items,value)=>items.map(([id,label])=>`<option value="${esc(id)}" ${id===value?'selected':''}>${esc(label)}</option>`).join('');
  const select=(name,label,items,value)=>`<label>${label}<select name="${name}">${options(items,value)}</select></label>`;
  const input=(name,label,value='',type='text')=>`<label>${label}<input name="${name}" type="${type}" value="${esc(value)}"></label>`;
  const area=(name,label,value,rows=8)=>`<label>${label}<textarea name="${name}" rows="${rows}" spellcheck="false" class="code-input">${esc(value)}</textarea></label>`;
  const targets=()=>[['server',T('सर्वर')],['client',T('क्लाइंट')]];
  const events=()=>[['create',T('बनाएँ')],['update',T('अद्यतन')],['delete',T('मिटाएँ')],['assign',T('सौंपें')],['team',T('टीम')],['comment',T('टिप्पणी')],['approve',T('स्वीकृति')],['load',T('फ़ॉर्म खुलना')],['change',T('क्षेत्र बदलना')]];
  const tableOptions=()=>catalog.filter(t=>t.readable).map(t=>[t.name,t.label===t.name?t.name:`${t.label} (${t.name})`]);
  const button=(action,label,extra='')=>`<button type="button" class="secondary" data-studio="${action}" ${extra}>${label}</button>`;
  function output(value,id='studio-output') {const el=$(id);if(el)el.textContent=typeof value==='string'?value:json(value);}
  function guard(fn){queue=queue.then(fn).catch(error=>{output(error.message);toast(error.message);});return queue;}
  async function page(){
    const ticket=++generation,selectedTab=tab;
    if(!data.admin||!data.extensions_enabled){$('content').textContent=T('इस कार्य की अनुमति नहीं है या सत्र समाप्त हो गया है।');return;}
    if(!catalog.length)catalog=(await api('schema')).tables;
    if(selectedTab==='rules')rules=(await api('rules')).rules;
    if(selectedTab==='runs')historyPayload=await Promise.all([api('runs'),api('jobs')]);
    if(ticket!==generation||view!=='extensions')return;
    $('content').innerHTML=`<section class="panel studio"><div class="panel-body"><div class="studio-tabs" role="group" aria-label="${T('विकास केंद्र')}">${[['rules',T('व्यावसायिक नियम')],['schema',T('तालिकाएँ और स्तंभ')],['data',T('डेटा संचालन')],['debug',T('डिबगर')],['runs',T('निष्पादन इतिहास')]].map(([id,label])=>button('tab',label,`data-tab="${id}" aria-pressed="${tab===id}"`)).join('')}</div><p class="scope-notice">${T('स्क्रिप्ट वर्तमान उपयोगकर्ता की अनुमतियों के अनुसार चलती हैं। डिबग में परिवर्तन सहेजे नहीं जाते।')}</p><div id="studio-body"></div><pre id="studio-output" class="studio-output" role="status" tabindex="0"></pre></div></section>`;
    if(tab==='rules')await ruleList();else if(tab==='schema')schemaPage();else if(tab==='data')dataPage();else if(tab==='debug')debugPage();else await history();
  }
  async function ruleList(){
    $('studio-body').innerHTML=button('new',T('नया नियम'))+`<div class="table-scroll"><table><thead><tr><th>${T('नाम')}</th><th>${T('प्रकार')}</th><th>${T('स्थिति')}</th><th>${T('कार्रवाई')}</th></tr></thead><tbody>${rules.map(r=>`<tr><td>${esc(r.name)}<small>${esc(r.table)} / ${esc(r.operation)}</small></td><td>${esc(r.target)} · ${esc(r.timing)} · ${esc(r.mode)}</td><td>${r.enabled?T('सक्रिय'):T('प्रारूप')} · v${esc(r.active_version||'—')}</td><td>${button('edit',T('संपादित करें'),`data-id="${r.id}"`)} ${button('publish',T('प्रकाशित करें'),`data-id="${r.id}"`)} ${r.enabled?button('pause',T('रोकें'),`data-id="${r.id}"`):''} ${button('debug-rule',T('डिबगर'),`data-id="${r.id}"`)}</td></tr>`).join('')}</tbody></table></div>`;
  }
  function editRule(rule){
    editing=rule||null;const r=rule||{name:'',target:'server',table:'records',operation:'create',timing:'before',mode:'sync',sequence:100,source:'यदि (वर्तमान.priority == "1") {\n  सूचना("Urgent ticket");\n}'};
    $('extension-rule-fields').innerHTML=input('name',T('नाम'),r.name)+`<div class="field-row">${select('target',T('प्रकार'),targets(),r.target)}${select('table',T('तालिका'),tableOptions(),r.table)}</div><div class="field-row">${select('operation',T('कार्रवाई'),events(),r.operation)}${select('timing',T('समय'),[['before',T('पहले')],['after',T('बाद में')]],r.timing)}</div><div class="field-row">${select('mode',T('निष्पादन'),[['sync',T('समकालिक')],['async',T('असमकालिक')]],r.mode)}${input('sequence',T('क्रम'),r.sequence,'number')}</div>`+area('source',T('वैदिक स्रोत'),r.source,14)+(r.versions?.length?select('version',T('प्रकाशित संस्करण'),r.versions.map(v=>[String(v.version),`v${v.version} · ${v.created}`]),String(r.active_version))+button('activate',T('संस्करण सक्रिय करें')):'');
    $('extension-rule-error').textContent='';showAccessibleDialog('extension-rule-dialog');
  }
  function schemaPage(){
    $('studio-body').innerHTML=button('new-table',T('नई तालिका'))+' '+button('new-column',T('स्तंभ जोड़ें'))+select('schema_table',T('तालिका'),catalog.map(t=>[t.name,t.label]),catalog[0]?.name)+'<div id="schema-columns"></div>';
    $('studio-body').querySelector('select').onchange=e=>schemaColumns(e.target.value);schemaColumns(catalog[0]?.name);
  }
  function schemaColumns(name){const t=catalog.find(t=>t.name===name);if(!t)return;$('schema-columns').innerHTML=`<p>${esc(t.access)} · ${t.extendable?T('विस्तार योग्य'):T('संरक्षित')}</p><div class="table-scroll"><table><thead><tr><th>${T('नाम')}</th><th>${T('प्रकार')}</th><th>${T('आवश्यक')}</th><th>${T('मूल मान')}</th></tr></thead><tbody>${t.columns.map(c=>`<tr><td>${esc(c.name)}<small>${esc(c.label)}</small></td><td>${esc(c.type)}</td><td>${c.required?T('हाँ'):T('नहीं')}</td><td><code>${esc(json(c.default))}</code></td></tr>`).join('')}</tbody></table></div>`;}
  function schemaEditor(kind){
    $('extension-schema-form').dataset.kind=kind;
    $('extension-schema-fields').innerHTML=(kind==='column'?select('table',T('तालिका'),catalog.filter(t=>t.extendable).map(t=>[t.name,t.label]),'records'):'')+input('name',T('तकनीकी नाम'),kind==='table'?'u_example':'u_field')+input('label',T('नाम'))+(kind==='table'?select('access',T('पहुँच'),[['owner',T('केवल स्वामी')],['team',T('टीम')],['shared',T('सभी उपयोगकर्ता')]],'owner'):select('type',T('प्रकार'),['text','integer','decimal','boolean','datetime'].map(t=>[t,t]),'text')+select('required',T('आवश्यक'),[['false',T('नहीं')],['true',T('हाँ')]],'false')+area('default',T('मूल मान'), 'null',2));
    $('extension-schema-error').textContent='';showAccessibleDialog('extension-schema-dialog');
  }
  function dataPage(){
    $('studio-body').innerHTML=`<form id="studio-data-form">${select('table',T('तालिका'),tableOptions(),'records')}${select('op',T('कार्रवाई'),[['query',T('खोजें')],['insert',T('बनाएँ')],['update',T('अद्यतन')],['delete',T('मिटाएँ')]],'query')}${area('where',T('शर्तें (JSON)'), '[]',3)}${area('values',T('मान (JSON)'), '[["u_field","value"]]',3)}<p><code>[["priority","=","1"], ["title","contains","VPN"]]</code></p><button class="primary">${T('चलाएँ')}</button></form>`;
    $('studio-data-form').onsubmit=e=>{e.preventDefault();void guard(async()=>{const v=Object.fromEntries(new FormData(e.currentTarget)),where=JSON.parse(v.where),values=JSON.parse(v.values);const args=v.op==='query'?[v.table,where,50]:v.op==='insert'?[v.table,values]:v.op==='delete'?[v.table,where]:[v.table,where,values];output(await api('data','POST',{op:v.op,args,request_id:crypto.randomUUID()}));});};
  }
  function debugPage(){
    $('studio-body').innerHTML=`<form id="studio-debug-form"><div class="field-row">${select('target',T('प्रकार'),targets(),draft.target)}${select('table',T('तालिका'),tableOptions(),draft.table)}</div><div class="field-row">${input('record_id',T('अभिलेख पहचान'),draft.record_id)}${input('as_user',T('उपयोगकर्ता के रूप में'),draft.as_user)}</div>${area('source',T('वैदिक स्रोत'),draft.source,12)}${area('current',T('वर्तमान अभिलेख (JSON)'),draft.current,3)}${input('breakpoints',T('विराम बिंदु (पंक्ति संख्या)'),draft.breakpoints)}<div class="studio-actions"><button class="primary" ${debugSession?'disabled':''}>${T('डिबग शुरू करें')}</button>${[['continue',T('जारी रखें')],['step',T('अगली पंक्ति')],['over',T('अगला कथन')],['out',T('बाहर आएँ')],['stop',T('रोकें')]].map(([mode,label])=>button('debug-'+mode,label,debugSession?'':'disabled')).join('')}</div></form><h3>${T('चर, कॉल स्टैक और लॉग')}</h3><pre id="debug-state" class="studio-output" tabindex="0"></pre>`;
    const form=$('studio-debug-form');form.oninput=()=>Object.assign(draft,Object.fromEntries(new FormData(form)));
    form.onsubmit=e=>{e.preventDefault();Object.assign(draft,Object.fromEntries(new FormData(form)));void guard(startDebug);};
    if(debugSession)output(debugSession.result,'debug-state');
  }
  async function startDebug(){
    const result=await api('debug','POST',{...draft,current:JSON.parse(draft.current),breakpoints:draft.breakpoints.split(',').filter(x=>x.trim()).map(Number)});
    debugSession=result;
    if(result.target==='client'){vm=ClientExtensions.debug();result.result=(await vm.invoke('start',result.result.request,{csrf:session.csrf,debugSession:result.id,runId:crypto.randomUUID()})).result;}
    await displayDebug(result.result);
  }
  async function displayDebug(result){
    const snapshot=result;debugSession.result=result;
    if(result.state!=='paused'){await stop();debugPage();output(snapshot,'debug-state');}else{debugPage();output(result,'debug-state');}
  }
  async function resume(mode){
    if(!debugSession)return;
    if(mode==='stop'){await stop();debugPage();return;}
    const body={mode,breakpoints:draft.breakpoints.split(',').filter(x=>x.trim()).map(Number)};
    const reply=debugSession.target==='client'?(await vm.invoke('resume',body,{csrf:session.csrf,debugSession:debugSession.id})).result:(await api(`debug/${debugSession.id}/resume`,'POST',body)).result;
    await displayDebug(reply);
  }
  async function stop(){const id=debugSession?.id;debugSession=null;vm?.close();vm=null;ClientExtensions.stopDebug();if(id)try{await api(`debug/${id}/stop`,'POST',{});}catch{}}
  async function history(){
    const [runs,jobs]=historyPayload;
    $('studio-body').innerHTML=button('refresh',T('ताज़ा करें'))+`<h3>${T('पृष्ठभूमि कार्य')}</h3><div class="table-scroll"><table><thead><tr><th>${T('अभिलेख')}</th><th>${T('स्थिति')}</th><th>${T('कार्रवाई')}</th></tr></thead><tbody>${jobs.jobs.map(j=>`<tr><td><code>${esc(j.id)}</code><small>${esc(j.actor)} / v${j.version}</small></td><td>${esc(j.state)}<small>${esc(j.error||'')}</small></td><td>${['failed','cancelled'].includes(j.state)?button('retry',T('फिर प्रयास करें'),`data-id="${j.id}"`):''}</td></tr>`).join('')}</tbody></table></div><h3>${T('निष्पादन इतिहास')}</h3><pre id="studio-runs" class="studio-output" tabindex="0"></pre>`;
    output(runs.runs,'studio-runs');
  }
  document.addEventListener('click',e=>{
    const close=e.target.closest('[data-close-extension]');if(close){$(close.dataset.closeExtension).close();return;}
    const b=e.target.closest('[data-studio]');if(!b)return;
    void guard(async()=>{const action=b.dataset.studio,id=b.dataset.id,r=rules.find(r=>r.id===id);
      if(action==='tab'){if(tab==='debug'&&b.dataset.tab!=='debug')await stop();tab=b.dataset.tab;await page();}
      else if(action==='new')editRule();else if(action==='edit')editRule(r);
      else if(action==='publish'){await api(`rules/${id}/publish`,'POST',{revision:r.revision});await page();}
      else if(action==='pause'){await api(`rules/${id}/pause`,'POST',{});await page();}
      else if(action==='activate'){await api(`rules/${editing.id}/activate`,'POST',{version:Number($('extension-rule-form').elements.version.value)});$('extension-rule-dialog').close();await page();}
      else if(action==='debug-rule'){await stop();Object.assign(draft,{source:r.source,target:r.target,table:r.table});tab='debug';await page();}
      else if(action==='new-table'||action==='new-column')schemaEditor(action==='new-table'?'table':'column');
      else if(action==='validate'){const result=await api('validate','POST',{source:$('extension-rule-form').elements.source.value});$('extension-rule-error').textContent=result.valid?T('स्रोत मान्य है।'):json(result.logs);}
      else if(action.startsWith('debug-'))await resume(action.slice(6));
      else if(action==='retry'){await api(`jobs/${id}/retry`,'POST',{});await page();}
      else if(action==='refresh')await page();
    });
  });
  document.addEventListener('submit',e=>{
    if(e.target.id==='extension-rule-form'){e.preventDefault();const values=Object.fromEntries(new FormData(e.target));void guard(async()=>{try{await api('rules'+(editing?'/'+editing.id:''),editing?'PUT':'POST',{...values,sequence:Number(values.sequence),revision:editing?.revision});$('extension-rule-dialog').close();await page();}catch(error){$('extension-rule-error').textContent=error.message;}});}
    if(e.target.id==='extension-schema-form'){e.preventDefault();const kind=e.target.dataset.kind,values=Object.fromEntries(new FormData(e.target));void guard(async()=>{try{await api(kind==='table'?'tables':'columns','POST',{...values,...(kind==='column'?{required:values.required==='true',default:JSON.parse(values.default)}:{})});catalog=(await api('schema')).tables;$('extension-schema-dialog').close();await page();}catch(error){$('extension-schema-error').textContent=error.message;}});}
  });
  window.addEventListener('hashchange',()=>{if(location.hash!=='#extensions')void stop();});
  return {page,stop,reset(){catalog=[];rules=[];void stop();}};
})();

