'use strict';
window.FlowCases=(()=>{
 let flowId,cases=[],selected=null,busy=false;
 const api=(suffix='',method='GET',body)=>requestRaw('/api/extensions/flow-tests/'+flowId+suffix,method,body);
 function output(value){$('flow-cases-output').textContent=JSON.stringify(value,null,2);}
 function fields(value){
  selected=value?.id?value:null;const form=$('flow-case-form');
  form.elements.name.value=value?.name||'';form.elements.creator.value=value?.creator||'';
  for(const key of ['sample','actions','expected'])form.elements[key].value=JSON.stringify(value?.[key]??(key==='actions'?[]:key==='expected'?{outcome:'passed',state:'completed'}:{}),null,2);
  $('flow-case-select').value=value?.id||'';$('flow-case-delete').disabled=!selected;
 }
 async function load(pick){
  const result=await api();cases=result.cases;
  $('flow-case-select').innerHTML=`<option value="">${T('नया परीक्षण')}</option>`+cases.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}${c.last_run?' · '+(c.last_run.stale?T('पुराना परिणाम'):c.last_run.passed?T('पूरा हुआ'):T('असफल')):''}</option>`).join('');
  if(pick)fields(cases.find(c=>c.id===pick));return result;
 }
 async function guard(fn){
  if(busy)return;busy=true;$('flow-case-error').textContent='';$('flow-case-form').querySelector('[type="submit"]').disabled=true;$('flow-case-run').disabled=true;
  try{await fn();}catch(error){$('flow-case-error').textContent=error.message;}
  finally{busy=false;$('flow-case-form').querySelector('[type="submit"]').disabled=false;$('flow-case-run').disabled=false;}
 }
 async function open(id,capture){
  if(!id){toast(T('पहले प्रवाह का प्रारूप सहेजें।'));return;}
  const saved=flowCatalog.flows.find(f=>f.id===id),canonical=v=>JSON.stringify(v,(_,entry)=>entry&&typeof entry==='object'&&!Array.isArray(entry)?Object.fromEntries(Object.entries(entry).sort(([a],[b])=>a.localeCompare(b))):entry);
  if(saved&&$('flow-dialog').open&&canonical(flowModel())!==canonical({...Object.fromEntries(['name','kind','priority','team','approval'].map(k=>[k,saved[k]])),...storedPaths(saved)})){toast(T('पहले प्रवाह का प्रारूप सहेजें।'));return;}
  flowId=id;$('flow-case-error').textContent='';$('flow-cases-output').textContent='';
  try{await load();fields(capture);showAccessibleDialog('flow-cases-dialog');}catch(error){toast(error.message);}
 }
 document.addEventListener('DOMContentLoaded',()=>{
  $('flow-cases-open').onclick=()=>void open($('flow-form').dataset.id);
  $('flow-case-select').onchange=e=>{fields(cases.find(c=>c.id===e.target.value));if(selected?.last_run)output(selected.last_run);};
  $('flow-case-form').onsubmit=e=>{e.preventDefault();void guard(async()=>{const form=$('flow-case-form'),values={name:form.elements.name.value,creator:form.elements.creator.value,sample:JSON.parse(form.elements.sample.value),actions:JSON.parse(form.elements.actions.value),expected:JSON.parse(form.elements.expected.value)};
   if(selected)values.revision=selected.revision;const saved=await api(selected?'/'+selected.id:'',selected?'PUT':'POST',values);await load(saved.id);output(saved);
  });};
  $('flow-case-delete').onclick=()=>void guard(async()=>{if(!selected)return;await api('/'+selected.id,'DELETE',{revision:selected.revision});await load();fields(null);output({deleted:true});});
  $('flow-case-run').onclick=()=>void guard(async()=>{const id=selected?.id,result=await api('/run','POST',{});await load(id);output(result);});
  $('flow-cases-close').onclick=()=>$('flow-cases-dialog').close();
 });
 return {open};
})();
