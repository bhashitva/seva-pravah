'use strict';
function refreshFlowsLabels(){flowCondition=f=>`${kinds[f.kind]||f.kind} · ${f.priority?priorities[f.priority]:T('सभी प्राथमिकताएँ')}`;}
I18n.onChange(refreshFlowsLabels);

let flowCatalog={flows:[],versions:[],audit:[]},flowRequest=0;
let flowCondition;
refreshFlowsLabels();
function flowSteps(f,version='0'){return branchDiagram(f,storedPaths(f,version));}
async function flowPage(){
  const serial=++flowRequest;
  $('content').innerHTML=IH('<p role="status">कार्यप्रवाह लोड हो रहे हैं…</p>');
  try{
    const catalog=await request('/api/flows');if(view!=='workflows'||serial!==flowRequest)return;flowCatalog=catalog;
    $('content').innerHTML=IH`<section class="panel"><div class="panel-heading"><div><h2>प्रवाह संपादक</h2><p>शर्त चुनें, टीम तक पहुँचाएँ और स्वीकृति जोड़ें।</p></div><button id="new-flow" class="primary">＋ नया प्रवाह</button></div><div class="panel-body"><p class="flow-help">पहले प्रारूप सहेजें, फिर प्रकाशित करें। प्रकाशन के बाद केवल नए टिकट प्रभावित होंगे। किसी खास प्राथमिकता का प्रवाह सभी प्राथमिकताओं वाले प्रवाह से पहले चलेगा। कोई प्रवाह न मिलने पर मौजूदा नियम लागू होंगे। परिवर्तन और खरीद की स्वीकृति अनिवार्य है।</p><p class="flow-help">क्रम: पहली मेल खाने वाली शाखा → क्रमवार स्वीकृतियाँ → कार्य टीम → समाधान। प्राथमिकता या विभाग की बराबरी की शर्तें ऊपर से नीचे जाँची जाएँगी। कोई शाखा न मिले तो अन्यथा पथ चलेगा। व्यवस्थापक द्वारा चुनी गई टीम अंतिम कार्य टीम होगी; समीक्षा टीमें चरणों से तय होंगी।</p></div></section><div id="flow-list">${catalog.flows.length?catalog.flows.map(f=>{
      const published=catalog.versions.find(v=>v.flow_id===f.id&&v.version===f.published_version);
      const changed=published&&(['name','kind','priority','team','approval'].some(k=>published[k]!==f[k])||JSON.stringify(storedPaths(f))!==JSON.stringify(storedPaths(f,f.published_version)));
      return IH`<section class="panel flow-card" data-flow="${esc(f.id)}"><div class="panel-heading"><div><h3>${esc(f.name)}</h3><p>${f.active==='1'?T('सक्रिय · संस्करण ')+number(f.published_version):f.published_version==='0'?T('अप्रकाशित प्रारूप'):T('रोका गया')}${changed?T(' · अप्रकाशित बदलाव'):''}</p></div><div class="flow-actions"><button class="secondary" data-flow-edit="${esc(f.id)}">संपादित करें</button><button class="primary" data-flow-action="publish" data-flow-id="${esc(f.id)}">प्रकाशित करें</button>${f.active==='1'?IH`<button class="secondary" data-flow-action="pause" data-flow-id="${esc(f.id)}">रोकें</button>`:''}</div></div><div class="panel-body"><h4>प्रारूप का पूर्वावलोकन</h4>${flowSteps(f)}${published?IH`<details><summary>प्रकाशित संस्करण और इतिहास</summary>${catalog.versions.filter(v=>v.flow_id===f.id).map(v=>IH`<div class="flow-version"><h4>संस्करण ${number(v.version)} · ${esc(v.name)}</h4>${flowSteps(v,v.version)}</div>`).join('')}</details>`:''}</div></section>`;
    }).join(''):IH('<section class="panel"><div class="empty">अभी कोई कस्टम प्रवाह नहीं है। “नया प्रवाह” से शुरू करें।</div></section>')}</div><section class="panel"><div class="panel-heading"><h3>प्रवाह गतिविधि</h3></div><div class="panel-body">${catalog.audit.map(a=>`<p class="flow-help">${esc(a.actor)} · ${esc(a.action)} · ${date(a.created)}</p>`).join('')||IH('<p>अभी कोई बदलाव नहीं है।</p>')}</div></section>`;
    $('new-flow').onclick=()=>openFlow();
    document.querySelectorAll('[data-flow-edit]').forEach(b=>b.onclick=()=>openFlow(catalog.flows.find(f=>f.id===b.dataset.flowEdit)));
    document.querySelectorAll('[data-flow-action]').forEach(b=>b.onclick=()=>flowAction(b));
  }catch(error){if(view==='workflows'&&serial===flowRequest)$('content').innerHTML=`<p class="error" role="alert">${esc(error.message)}</p>`;}
}
function openFlow(flow){
  const f=flow||{name:'',kind:'incident',priority:'',team:data.teams[0]?.name||'',approval:'no'};
  flowDraft=JSON.parse(JSON.stringify(storedPaths(f)));
  const form=$('flow-form');form.dataset.id=flow?.id||'';form.dataset.revision=flow?.revision||'';
  $('flow-title').textContent=flow?T('प्रवाह संपादित करें'):T('नया प्रवाह बनाएँ');$('flow-error').textContent='';
  $('flow-simulate').disabled=!data.extensions_enabled;
  $('flow-fields').innerHTML=IH`<label>प्रवाह का नाम<input name="name" required maxlength="120" value="${esc(f.name)}"></label><div class="field-row"><label>टिकट का प्रकार<select name="kind">${Object.entries(kinds).map(([k,t])=>`<option value="${k}" ${f.kind===k?'selected':''}>${t}</option>`).join('')}</select></label><label>प्राथमिकता की शर्त<select name="priority"><option value="">सभी प्राथमिकताएँ</option>${Object.entries(priorities).map(([k,t])=>`<option value="${k}" ${f.priority===k?'selected':''}>${t}</option>`).join('')}</select></label></div><label>काम सँभालने वाली टीम<select name="team" required>${data.teams.map(t=>`<option value="${esc(t.name)}" ${f.team===t.name?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><label>स्वीकृति चरण<select name="approval"><option value="no" ${f.approval==='no'?'selected':''}>स्वीकृति नहीं</option><option value="yes" ${f.approval==='yes'?'selected':''}>स्वीकृति आवश्यक</option></select></label><p class="flow-help">स्वीकृति आवश्यक होने पर काम निर्णय तक रुकेगा। यह विकल्प अन्यथा / मुख्य पथ के लिए है। हर शाखा के अपने स्वीकृति चरण हैं। हर चरण में उसकी टीम के स्वीकृति अनुमति वाले सदस्य या व्यवस्थापक निर्णय देंगे।</p><div id="flow-path-editor"></div>`;
  form.oninput=changeFlowEditor;form.onchange=changeFlowEditor;flowPathEditor();changeFlowEditor();showAccessibleDialog('flow-dialog');
}
async function flowAction(button){
  const f=flowCatalog.flows.find(f=>f.id===button.dataset.flowId);button.disabled=true;
  try{await request(`/api/flows/${f.id}/${button.dataset.flowAction}`,'POST',{revision:f.revision});await flowPage();$('main-content').focus();toast(button.dataset.flowAction==='publish'?T('प्रवाह प्रकाशित है। नए टिकट पर लागू होगा।'):T('प्रवाह रोका गया। पुराने टिकट सुरक्षित हैं।'));}
  catch(error){toast(error.message);button.disabled=false;}
}
function workflows(){if(data.admin)return flowPage();else return workflowOverview();}
document.addEventListener('DOMContentLoaded',()=>{
  document.querySelectorAll('[data-close-flow]').forEach(b=>b.onclick=()=>$('flow-dialog').close());
  $('flow-form').onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,button=form.querySelector('[type="submit"]');button.disabled=true;$('flow-error').textContent='';
    try{const values=flowModel();if(form.dataset.id)values.revision=form.dataset.revision;await request('/api/flows'+(form.dataset.id?'/'+form.dataset.id:''),form.dataset.id?'PUT':'POST',values);$('flow-dialog').close();await flowPage();toast(T('प्रारूप सहेजा गया। लागू करने के लिए प्रकाशित करें।'));}
    catch(error){$('flow-error').textContent=error.message;}finally{button.disabled=false;}
  };
});
