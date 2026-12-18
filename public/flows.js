'use strict';
let flowCatalog={flows:[],versions:[],audit:[]},flowRequest=0;
const flowCondition=f=>`${kinds[f.kind]||f.kind} · ${f.priority?priorities[f.priority]:'सभी प्राथमिकताएँ'}`;
function flowSteps(f){return `<ol class="flow-steps" aria-label="कार्यप्रवाह के चरण"><li><small>१ · जब</small><strong>${esc(flowCondition(f))}</strong><span>नया टिकट बनाया जाए</span></li><li><small>२ · भेजें</small><strong>${esc(f.team||'टीम चुनें')}</strong><span>टीम की कार्य सूची में जोड़ें</span></li><li><small>३ · स्वीकृति</small><strong>${f.approval==='yes'?'स्वीकृति आवश्यक':'सीधे काम शुरू करें'}</strong><span>${f.approval==='yes'?'अनुमति वाला टीम सदस्य निर्णय देगा':'कोई अतिरिक्त स्वीकृति नहीं'}</span></li><li><small>४ · पूरा करें</small><strong>समाधान और समापन</strong><span>स्थिति और इतिहास टिकट में देखें</span></li></ol>`;}
async function flowPage(){
  const serial=++flowRequest;
  $('content').innerHTML='<p role="status">कार्यप्रवाह लोड हो रहे हैं…</p>';
  try{
    const catalog=await request('/api/flows');if(view!=='workflows'||serial!==flowRequest)return;flowCatalog=catalog;
    $('content').innerHTML=`<section class="panel"><div class="panel-heading"><div><h2>प्रवाह डिज़ाइनर</h2><p>शर्त चुनें, टीम तक पहुँचाएँ और स्वीकृति जोड़ें।</p></div><button id="new-flow" class="primary">＋ नया प्रवाह</button></div><div class="panel-body"><p class="flow-help">पहले प्रारूप सहेजें, फिर प्रकाशित करें। प्रकाशन के बाद केवल नए टिकट प्रभावित होंगे। किसी खास प्राथमिकता का प्रवाह सभी प्राथमिकताओं वाले प्रवाह से पहले चलेगा। कोई प्रवाह न मिलने पर मौजूदा नियम लागू होंगे। परिवर्तन और खरीद की स्वीकृति अनिवार्य है।</p><p class="flow-help">क्रम: नया टिकट → टीम → वैकल्पिक स्वीकृति → समाधान। हर टिकट पर एक प्रवाह चलेगा। व्यवस्थापक द्वारा टिकट पर चुनी गई टीम को प्राथमिकता मिलेगी।</p></div></section><div id="flow-list">${catalog.flows.length?catalog.flows.map(f=>{
      const published=catalog.versions.find(v=>v.flow_id===f.id&&v.version===f.published_version);
      const changed=published&&['name','kind','priority','team','approval'].some(k=>published[k]!==f[k]);
      return `<section class="panel flow-card" data-flow="${esc(f.id)}"><div class="panel-heading"><div><h3>${esc(f.name)}</h3><p>${f.active==='1'?'सक्रिय · संस्करण '+number(f.published_version):f.published_version==='0'?'अप्रकाशित प्रारूप':'रोका गया'}${changed?' · अप्रकाशित बदलाव':''}</p></div><div class="flow-actions"><button class="secondary" data-flow-edit="${esc(f.id)}">संपादित करें</button><button class="primary" data-flow-action="publish" data-flow-id="${esc(f.id)}">प्रकाशित करें</button>${f.active==='1'?`<button class="secondary" data-flow-action="pause" data-flow-id="${esc(f.id)}">रोकें</button>`:''}</div></div><div class="panel-body"><h4>प्रारूप का पूर्वावलोकन</h4>${flowSteps(f)}${published?`<details><summary>प्रकाशित संस्करण और इतिहास</summary>${catalog.versions.filter(v=>v.flow_id===f.id).map(v=>`<div class="flow-version"><h4>संस्करण ${number(v.version)} · ${esc(v.name)}</h4>${flowSteps(v)}</div>`).join('')}</details>`:''}</div></section>`;
    }).join(''):'<section class="panel"><div class="empty">अभी कोई कस्टम प्रवाह नहीं है। “नया प्रवाह” से शुरू करें।</div></section>'}</div><section class="panel"><div class="panel-heading"><h3>प्रवाह गतिविधि</h3></div><div class="panel-body">${catalog.audit.map(a=>`<p class="flow-help">${esc(a.actor)} · ${esc(a.action)} · ${date(a.created)}</p>`).join('')||'<p>अभी कोई बदलाव नहीं है।</p>'}</div></section>`;
    $('new-flow').onclick=()=>openFlow();
    document.querySelectorAll('[data-flow-edit]').forEach(b=>b.onclick=()=>openFlow(catalog.flows.find(f=>f.id===b.dataset.flowEdit)));
    document.querySelectorAll('[data-flow-action]').forEach(b=>b.onclick=()=>flowAction(b));
  }catch(error){if(view==='workflows'&&serial===flowRequest)$('content').innerHTML=`<p class="error" role="alert">${esc(error.message)}</p>`;}
}
function openFlow(flow){
  const f=flow||{name:'',kind:'incident',priority:'',team:data.teams[0]?.name||'',approval:'no'};
  const form=$('flow-form');form.dataset.id=flow?.id||'';form.dataset.revision=flow?.revision||'';
  $('flow-title').textContent=flow?'प्रवाह संपादित करें':'नया प्रवाह बनाएँ';$('flow-error').textContent='';
  $('flow-fields').innerHTML=`<label>प्रवाह का नाम<input name="name" required maxlength="120" value="${esc(f.name)}"></label><div class="field-row"><label>टिकट का प्रकार<select name="kind">${Object.entries(kinds).map(([k,t])=>`<option value="${k}" ${f.kind===k?'selected':''}>${t}</option>`).join('')}</select></label><label>प्राथमिकता की शर्त<select name="priority"><option value="">सभी प्राथमिकताएँ</option>${Object.entries(priorities).map(([k,t])=>`<option value="${k}" ${f.priority===k?'selected':''}>${t}</option>`).join('')}</select></label></div><label>काम सँभालने वाली टीम<select name="team" required>${data.teams.map(t=>`<option value="${esc(t.name)}" ${f.team===t.name?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><label>स्वीकृति चरण<select name="approval"><option value="no" ${f.approval==='no'?'selected':''}>स्वीकृति नहीं</option><option value="yes" ${f.approval==='yes'?'selected':''}>स्वीकृति आवश्यक</option></select></label><p class="flow-help">स्वीकृति आवश्यक होने पर काम निर्णय तक रुकेगा। चुनी गई टीम के स्वीकृति अनुमति वाले सदस्य या व्यवस्थापक निर्णय दे सकते हैं।</p>`;
  const update=()=>{const values=Object.fromEntries(new FormData(form));const required=['change','procurement'].includes(values.kind);form.elements.approval.querySelector('[value="no"]').disabled=required;if(required)form.elements.approval.value='yes';$('flow-preview').innerHTML=flowSteps(Object.fromEntries(new FormData(form)));};
  form.oninput=update;form.onchange=update;update();showAccessibleDialog('flow-dialog');
}
async function flowAction(button){
  const f=flowCatalog.flows.find(f=>f.id===button.dataset.flowId);button.disabled=true;
  try{await request(`/api/flows/${f.id}/${button.dataset.flowAction}`,'POST',{revision:f.revision});await flowPage();$('main-content').focus();toast(button.dataset.flowAction==='publish'?'प्रवाह प्रकाशित है। नए टिकट पर लागू होगा।':'प्रवाह रोका गया। पुराने टिकट सुरक्षित हैं।');}
  catch(error){toast(error.message);button.disabled=false;}
}
function workflows(){if(data.admin)flowPage();else workflowOverview();}
document.addEventListener('DOMContentLoaded',()=>{
  document.querySelectorAll('[data-close-flow]').forEach(b=>b.onclick=()=>$('flow-dialog').close());
  $('flow-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;$('flow-error').textContent='';
    try{const values=Object.fromEntries(new FormData(form));if(form.dataset.id)values.revision=form.dataset.revision;await request('/api/flows'+(form.dataset.id?'/'+form.dataset.id:''),form.dataset.id?'PUT':'POST',values);$('flow-dialog').close();await flowPage();toast('प्रारूप सहेजा गया। लागू करने के लिए प्रकाशित करें।');}
    catch(error){$('flow-error').textContent=error.message;}finally{button.disabled=false;}
  };
});
