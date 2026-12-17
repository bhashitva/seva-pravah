'use strict';
const $ = id => document.getElementById(id);
const kinds = {incident:'घटनाएँ',problem:'समस्याएँ',change:'परिवर्तन',request:'सेवा अनुरोध',hr:'कर्मचारी सेवाएँ',security:'सुरक्षा',customer:'ग्राहक सेवा',procurement:'खरीद'};
const statuses = {new:'नया',in_progress:'कार्य प्रगति में',on_hold:'प्रतीक्षारत',resolved:'समाधान किया',closed:'बंद',awaiting_approval:'स्वीकृति लंबित',pending:'लंबित',approved:'स्वीकृत',rejected:'अस्वीकृत'};
const priorities = {'1':'अति आवश्यक','2':'उच्च','3':'मध्यम','4':'निम्न'};
const prefixes = {incident:'INC',problem:'PRB',change:'CHG',request:'REQ',hr:'HR',security:'SEC',customer:'CS',procurement:'PUR'};
const navs = [['dashboard','◈','अवलोकन'],['incident','▤','घटनाएँ'],['request','▧','सेवा अनुरोध'],['change','⇄','परिवर्तन'],['approvals','☑','स्वीकृतियाँ'],['assets','▦','संपत्ति व सीएमडीबी'],['catalog','⊞','सेवा सूची'],['hr','♧','कर्मचारी सेवाएँ'],['security','◇','सुरक्षा व जोखिम'],['customer','◎','ग्राहक सेवा'],['procurement','▱','खरीद'],['problem','⌘','समस्याएँ'],['knowledge','▥','ज्ञान केंद्र'],['workflows','⌁','कार्यप्रवाह'],['users','♙','उपयोगकर्ता प्रबंधन']];
let session, data = {records:[],assets:[],relations:[],approvals:[],comments:[],audit:[]}, view='dashboard', currentId, submitting=false;
navs.splice(1,0,['my-tickets','◎','मेरे टिकट'],['team-tickets','♧','टीम के टिकट']);
let selectedTeam='';
const dialogReturnFocus = new WeakMap();
let dialogTrigger;
document.addEventListener('click', e=>{const trigger=e.target.closest('button,a');if(trigger)dialogTrigger=trigger;},true);
function dialogControls(dialog){return [...dialog.querySelectorAll('button:not(:disabled),input:not(:disabled):not([type="hidden"]),select:not(:disabled),textarea:not(:disabled),a[href],[tabindex="0"]')].filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');}
function showAccessibleDialog(id){
  const dialog=$(id);if(dialog.open)return;
  dialogReturnFocus.set(dialog,dialogTrigger?.isConnected?dialogTrigger:document.activeElement);
  dialog.showModal();
  (dialog.querySelector('[data-dialog-initial]')||dialogControls(dialog)[0])?.focus();
}
document.querySelectorAll('dialog').forEach(dialog=>{
  dialog.addEventListener('keydown',e=>{
    if(e.key!=='Tab')return;
    const controls=dialogControls(dialog),first=controls[0],last=controls.at(-1);
    if(!first){e.preventDefault();return;}
    if(e.shiftKey&&(document.activeElement===first||!controls.includes(document.activeElement))){e.preventDefault();last.focus();}
    else if(!e.shiftKey&&(document.activeElement===last||!controls.includes(document.activeElement))){e.preventDefault();first.focus();}
  });
  dialog.addEventListener('close',()=>requestAnimationFrame(()=>{
    const target=[dialogReturnFocus.get(dialog),$('main-content'),$('login-form').elements.username].find(el=>el?.isConnected&&!el.disabled&&el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
    target?.focus();
  }));
});
$('skip-content').onclick=e=>{e.preventDefault();$('main-content').focus();};
const isWorkView = () => ['my-tickets','team-tickets'].includes(view);
const hasTeamView = () => data.admin || ['agent','approver','asset_manager'].includes(data.role);
function workTeam(){
  if(!hasTeamView()) return '';
  if(!data.admin) return data.team || '';
  const teams=data.teams || [];
  if(!teams.some(t=>t.name===selectedTeam)) selectedTeam=teams.find(t=>t.name===data.team)?.name || teams[0]?.name || '';
  return selectedTeam;
}
function viewRecords(){
  if(view==='my-tickets') return data.records.filter(r=>r.creator===session?.user);
  if(view==='team-tickets'){const team=workTeam();return team?data.records.filter(r=>r.team===team):[];}
  return data.records.filter(r=>r.kind===view);
}
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number = value => new Intl.NumberFormat('hi-IN-u-nu-deva').format(value);
const date = value => new Date(value).toLocaleString('hi-IN',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const recordNumber = r => `${prefixes[r.kind]}${r.id.padStart(6,'0')}`;
const badge = status => `<span class="badge ${esc(status)}">${esc(statuses[status] || status)}</span>`;
const openRecords = () => data.records.filter(r=>!['closed','resolved','rejected'].includes(r.status));
function toast(message) { $('toast').textContent=message; $('toast').hidden=false; clearTimeout(toast.timer); toast.timer=setTimeout(()=>$('toast').hidden=true,5500); }
async function request(path, method='GET', body) {
  const headers={}; if(method!=='GET') headers['X-CSRF-Token']=session?.csrf || '';
  if(body!==undefined) headers['Content-Type']='application/json';
  const reply=await fetch(path,{method,headers,credentials:'same-origin',cache:'no-store',body:body===undefined?undefined:JSON.stringify(body)});
  if(!reply.ok) {
    if(reply.status===401 && session?.authenticated) { session.authenticated=false; displaySession(); }
    let message = ({401:'प्रवेश आवश्यक है। नाम और कूटशब्द जाँचें।',403:'इस कार्य की अनुमति नहीं है या सत्र समाप्त हो गया है।',409:'अभिलेख की वर्तमान स्थिति इस कार्य की अनुमति नहीं देती।',422:'दिए गए क्षेत्रों की जाँच करें।',429:'बहुत अधिक प्रयास। कुछ समय बाद फिर करें।'})[reply.status] || `अनुरोध असफल (${reply.status})`;
    try { const e=await reply.json(); if(e.message) message+=' '+e.message; } catch {}
    throw new Error(message);
  }
  if(reply.status===204) return;
  return reply.headers.get('Content-Type')?.includes('application/json')?reply.json():reply.text();
}
function displaySession() { if(!session?.authenticated) document.querySelectorAll('dialog[open]').forEach(d=>d.close()); $('login-screen').hidden=!!session?.authenticated; $('workspace').hidden=!session?.authenticated; $('avatar').textContent=session?.user?.slice(0,1)||'स'; }
async function load() { data=await request('/api/data'); $('sync-status').textContent='अद्यतन · '+new Date().toLocaleTimeString('hi-IN',{hour:'2-digit',minute:'2-digit'}); render(); }
function navigate() { view=location.hash.slice(1)||'dashboard'; if(!navs.some(n=>n[0]===view)) view='dashboard'; if(session?.authenticated){render();$('main-content').focus();} }
function render() {
  $('navigation').innerHTML=navs.filter(n=>(n[0]!=='users'||can('users.manage'))&&(n[0]!=='team-tickets'||hasTeamView())).map(([id,icon,title])=>`${id==='catalog'?'<div class="nav-divider"></div>':''}<a href="#${id}" ${view===id?'aria-current="page"':''} class="${view===id?'active':''}"><span class="nav-icon">${icon}</span>${title}${['incident','my-tickets'].includes(id)?`<span class="nav-count">${number(openRecords().filter(r=>id==='my-tickets'?r.creator===session?.user:r.kind==='incident').length)}</span>`:''}</a>`).join('');
  const title=navs.find(n=>n[0]===view)?.[2]; $('breadcrumb').textContent=title; $('page-title').textContent=view==='dashboard'?'हर सेवा पर एक नज़र':title;
  $('page-description').textContent=({dashboard:'प्राथमिकताएँ पहचानें। अपनी टीम का काम आगे बढ़ाएँ।',assets:'संपत्तियों, सेवाओं और उनकी निर्भरताओं को एक साथ देखें।',approvals:'सही निर्णय के साथ काम को अगला कदम दें।',catalog:'ज़रूरत से समाधान तक—अपनी सेवा चुनें।',knowledge:'टीम का साझा ज्ञान, आपके काम का अगला कदम।',workflows:'हर अनुरोध के लिए स्पष्ट प्रक्रिया और ज़िम्मेदारी।',users:'अपनी टीम के खाते, भूमिकाएँ और अनुमतियाँ एक स्थान पर सँभालें।'})[view] || 'साझा कार्यक्षेत्र में अपनी टीम के सभी अभिलेख सँभालें।';
  if(isWorkView()) $('page-description').textContent=view==='my-tickets'?'आपके बनाए हुए सभी प्रकार के टिकट और उनकी प्रगति।':'सेवा टीम को सौंपे गए सभी प्रकार के टिकट एक स्थान पर सँभालें।';
  $('new-record').hidden=['knowledge','workflows','approvals'].includes(view) || (view==='users'?!can('users.manage'):view==='assets'?!can('assets.manage'):!can('records.write'));
  $('new-record').textContent=view==='users'?'＋ नया उपयोगकर्ता':view==='assets'?'＋ संपत्ति जोड़ें':'＋ नया अभिलेख';
  if(view==='dashboard') dashboard(); else if(view==='assets') assets(); else if(view==='catalog') catalog(); else if(view==='approvals') approvals(); else if(view==='knowledge') knowledge(); else if(view==='workflows') workflows(); else if(view==='users') usersPage(); else recordsPage();
  if(['dashboard','incident','problem','change','request','hr','security','customer','procurement','approvals'].includes(view)){const notice=document.createElement('p');notice.className='scope-notice';notice.textContent=data.admin?'पहुँच: सभी टिकट':data.role!=='viewer'&&data.team?'पहुँच: अपने टिकट और टीम '+data.team+' को सौंपे गए टिकट':'पहुँच: केवल अपने बनाए हुए टिकट';$('content').prepend(notice);}
  document.querySelectorAll('[data-create]').forEach(b=>b.disabled=!can('records.write'));
  document.querySelectorAll('[data-height]').forEach(el=>el.style.height=el.dataset.height+'%');
}
function metric(label,value,icon,note){return `<div class="metric"><div class="metric-top">${label}<span class="metric-icon">${icon}</span></div><div class="metric-value">${number(value)}</div><div class="metric-bottom">${note}</div></div>`;}
function canManageRecord(r){return data.admin||(['agent','approver','asset_manager'].includes(data.role)&&!!data.team&&data.team===r.team);}
function assignmentMembers(r){return (data.team_members||[]).filter(m=>m.team===r.team);}
function assignmentOptions(r){return `${assignmentMembers(r).some(m=>m.username===r.assignee)?'':`<option value="${esc(r.assignee)}" selected>${esc(r.assignee||'अनिर्धारित')} · वर्तमान</option>`}${assignmentMembers(r).map(m=>`<option value="${esc(m.username)}" ${m.username===r.assignee?'selected':''}>${esc(m.display_name)} (${esc(m.username)})${m.username===session.user?' · आप':''}</option>`).join('')}`;}
function assignmentCell(r){
  if(!can('records.write')||!canManageRecord(r)||r.status==='closed') return esc(r.assignee||'अनिर्धारित');
  const members=assignmentMembers(r), self=members.some(m=>m.username===session.user);
  if(!members.length) return `${esc(r.assignee||'अनिर्धारित')}<small class="assignment-note">इस टीम में कोई सक्रिय सेवा प्रतिनिधि नहीं है।</small>`;
  return `<form class="row-assignment" data-assign-record="${r.id}"><select name="assignee" aria-label="${recordNumber(r)} का प्रतिनिधि">${assignmentOptions(r)}</select><div><button class="secondary" type="submit">सौंपें</button>${self?`<button class="text-button" type="submit" name="self" value="yes" ${r.assignee===session.user?'disabled':''}>मुझे सौंपें</button>`:''}</div><span class="assignment-error" role="alert"></span></form>`;
}
function table(records){return records.length?`<div class="table-scroll"><table><thead><tr><th>अभिलेख</th><th>विवरण</th><th>प्राथमिकता</th><th>स्थिति</th><th>ज़िम्मेदारी</th><th>टीम</th></tr></thead><tbody>${records.map(r=>`<tr><td><button class="record-link" data-record="${r.id}">${recordNumber(r)}</button></td><td class="record-title">${esc(r.title)}</td><td><span class="priority p${r.priority}">${priorities[r.priority]}</span></td><td>${badge(r.status)}</td><td>${view==='team-tickets'?assignmentCell(r):esc(r.assignee||'अनिर्धारित')}</td><td>${esc(r.team||'कोई टीम नहीं')}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><span>▤</span>यहाँ अभी कोई अभिलेख नहीं है।<small>नया अभिलेख बनाकर काम शुरू करें।</small></div>';}
function dashboard(){
  const active=openRecords(), pending=data.approvals.filter(a=>a.status==='pending'), resolved=data.records.filter(r=>['resolved','closed'].includes(r.status));
  const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d;});
  const counts=days.map(d=>data.records.filter(r=>r.created.slice(0,10)===d.toISOString().slice(0,10)).length), max=Math.max(1,...counts);
  $('content').innerHTML=`<div class="metrics">${metric('सक्रिय घटनाएँ',active.filter(r=>r.kind==='incident').length,'▤','<span>●</span> समाधान की प्रतीक्षा में')}${metric('लंबित स्वीकृतियाँ',pending.length,'☑','निर्णय की आवश्यकता है')}${metric('समाधान किए गए',resolved.length,'✓','सभी कार्यप्रवाहों में')}${metric('प्रबंधित संपत्तियाँ',data.assets.length,'▦','एक साझा सीएमडीबी')}</div><div class="dashboard-grid"><div><div class="welcome-banner"><div><h3>नमस्ते, ${esc(session.user)}। आइए काम आगे बढ़ाएँ।</h3><p>${active.length?`${number(active.length)} सक्रिय अभिलेखों और ${number(pending.length)} स्वीकृतियों पर आपकी नज़र ज़रूरी है।`:'आपका कार्यक्षेत्र तैयार है। पहला सेवा अनुरोध बनाएँ।'}</p></div><div class="banner-art">✳</div></div><section class="panel"><div class="panel-heading"><div><h3>ध्यान देने योग्य कार्य</h3><p>प्राथमिकता के अनुसार सक्रिय अभिलेख</p></div><a href="#incident">सभी घटनाएँ ↗</a></div>${table([...active].sort((a,b)=>a.priority.localeCompare(b.priority)).slice(0,7))}</section><section class="panel"><div class="panel-heading"><div><h3>सेवा गतिविधि</h3><p>पिछले सात दिनों में बनाए गए अभिलेख</p></div><div class="legend"><span><i></i>नए अभिलेख</span></div></div><div class="panel-body"><div class="chart">${days.map((d,i)=>`<div class="chart-group" title="${number(counts[i])} अभिलेख"><div class="bar" data-height="${Math.max(2,counts[i]/max*100)}"></div><label>${d.toLocaleDateString('hi-IN',{weekday:'short'})}</label></div>`).join('')}</div></div></section></div><div class="right-column"><section class="panel"><div class="panel-heading"><h3>त्वरित कार्य</h3><span>↗</span></div><div class="quick-grid"><button class="quick" data-create="incident"><span>⊕</span>घटना दर्ज करें</button><button class="quick" data-create="request"><span>▧</span>सेवा माँगें</button><button class="quick" data-create="change"><span>⇄</span>परिवर्तन</button></div></section><section class="panel"><div class="panel-heading"><h3>हाल की गतिविधियाँ</h3><span class="live-dot"></span></div><div class="panel-body">${data.audit.slice(0,5).map(a=>`<div class="activity"><span class="activity-dot"></span><div><p>${esc(a.actor)} · ${esc(a.action)}</p><small>${date(a.created)} · <button class="record-link" data-record="${a.record_id}">#${a.record_id}</button></small></div></div>`).join('')||'<p class="empty">गतिविधियाँ यहाँ दिखाई देंगी।</p>'}</div></section><section class="panel"><div class="panel-body"><div class="eyebrow">ज्ञान से समाधान</div><h3>समाधान, एक कदम पास</h3><p class="detail-description">सामान्य समस्याओं के लिए टीम की साझा मार्गदर्शिकाएँ देखें।</p><a class="section-link" href="#knowledge">ज्ञान केंद्र खोलें →</a></div></section></div></div>`;
}
function workSummary(){
  const rows=viewRecords(), done=rows.filter(r=>['resolved','closed'].includes(r.status)).length;
  return `<div class="metrics work-metrics">${metric('कुल टिकट',rows.length,'▤','इस दृश्य में')}${metric('सक्रिय टिकट',rows.filter(r=>!['resolved','closed','rejected'].includes(r.status)).length,'◷','कार्रवाई की प्रतीक्षा में')}${metric('स्वीकृति लंबित',rows.filter(r=>r.status==='awaiting_approval').length,'☑','निर्णय की प्रतीक्षा में')}${metric('समाधान किए गए',done,'✓','समाधान या समापन हो चुका है')}</div>`;
}
function recordsPage(){
  const work=isWorkView(), team=view==='team-tickets', available=hasTeamView();
  if(team&&!available){$('content').innerHTML='<section class="panel"><p class="empty">टीम के टिकट देखने के लिए सेवा भूमिका आवश्यक है। अपने टिकट “मेरे टिकट” में देखें।</p><div class="panel-body"><a href="#my-tickets" class="section-link">मेरे टिकट खोलें →</a></div></section>';return;}
  const teamPicker=team&&data.admin?`<label class="work-team-picker">सेवा टीम<select id="work-team">${(data.teams||[]).map(t=>`<option value="${esc(t.name)}" ${t.name===workTeam()?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>`:'';
  const notice=work?`<p class="scope-notice">${team?(workTeam()?'सेवा टीम: '+esc(workTeam())+' · इस टीम को सौंपे गए टिकट':'आपको अभी कोई सेवा टीम नहीं सौंपी गई है। टीम जुड़वाने के लिए व्यवस्थापक से संपर्क करें।'):'केवल आपके बनाए हुए टिकट · सभी कार्यप्रवाह'}</p>`:'';
  $('content').innerHTML=`${teamPicker}${notice}${work?'<div id="work-summary">'+workSummary()+'</div>':''}<section class="panel"><div class="toolbar"><input id="search" class="search" type="search" placeholder="अभिलेख संख्या, विवरण या प्रतिनिधि खोजें…" aria-label="अभिलेख खोजें">${work?`<select id="kind-filter" aria-label="टिकट का प्रकार"><option value="">सभी प्रकार</option>${Object.entries(kinds).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select>`:''}<select id="status-filter" aria-label="स्थिति"><option value="">सभी स्थितियाँ</option>${Object.entries(statuses).filter(([s])=>!['pending','approved'].includes(s)).map(([s,t])=>`<option value="${s}">${t}</option>`).join('')}</select><select id="priority-filter" aria-label="प्राथमिकता"><option value="">सभी प्राथमिकताएँ</option>${Object.entries(priorities).map(([s,t])=>`<option value="${s}">${t}</option>`).join('')}</select><button class="secondary" id="export">निर्यात ↓</button></div>${work?'<p id="result-count" class="ticket-result-count" role="status"></p>':''}<div id="records-table"></div></section>`;
  filterRecords(); $('search').oninput=filterRecords; $('status-filter').onchange=filterRecords; $('priority-filter').onchange=filterRecords; $('export').onclick=exportRecords;
  if($('kind-filter')) $('kind-filter').onchange=filterRecords;
  if($('work-team')) $('work-team').onchange=e=>{selectedTeam=e.target.value;recordsPage();};
}
function filtered(){const q=$('search').value.trim().toLocaleLowerCase();return viewRecords().filter(r=>(!$('status-filter').value||r.status===$('status-filter').value)&&(!$('priority-filter').value||r.priority===$('priority-filter').value)&&(!$('kind-filter')||!$('kind-filter').value||r.kind===$('kind-filter').value)&&[r.title,r.description,r.assignee,r.team,kinds[r.kind],recordNumber(r)].some(x=>String(x||'').toLocaleLowerCase().includes(q)));}
function filterRecords(){
  const rows=filtered();
  $('records-table').innerHTML=rows.length||!isWorkView()?table(rows):`<div class="empty"><span>▤</span>${viewRecords().length?'इन फ़िल्टर से कोई टिकट नहीं मिला। खोज या फ़िल्टर बदलें।':view==='my-tickets'?'आपने अभी कोई टिकट नहीं बनाया है। नया अभिलेख बनाकर सेवा अनुरोध दर्ज करें।':workTeam()?'इस टीम को अभी कोई टिकट नहीं सौंपा गया है।':'टीम जुड़ने के बाद उसके टिकट यहाँ दिखाई देंगे।'}</div>`;
  if($('result-count')) $('result-count').textContent=`${number(viewRecords().length)} में से ${number(rows.length)} टिकट दिख रहे हैं`;
  document.querySelectorAll('[data-assign-record]').forEach(form=>form.onsubmit=assignFromQueue);
}
async function assignFromQueue(e){
  e.preventDefault(); if(submitting)return;
  const form=e.currentTarget, id=form.dataset.assignRecord, r=data.records.find(r=>r.id===id);
  if(!r)return;
  const assignee=e.submitter?.name==='self'?session.user:form.elements.assignee.value;
  if(assignee===r.assignee){toast('टिकट पहले से इसी प्रतिनिधि को सौंपा गया है।');return;}
  const filters=Object.fromEntries(['search','kind-filter','status-filter','priority-filter'].map(id=>[id,$(id)?.value||''])), team=workTeam();
  submitting=true; form.querySelectorAll('button,select').forEach(el=>el.disabled=true);
  let failure;
  try{await request(`/api/records/${id}/assignee`,'POST',{assignee,previous_assignee:r.assignee});}
  catch(error){failure=error;}
  try{
    await load();
    if(view==='team-tickets'&&workTeam()===team){for(const [id,value] of Object.entries(filters))if($(id))$(id).value=value;filterRecords();const updated=[...document.querySelectorAll('[data-assign-record]')].find(el=>el.dataset.assignRecord===id);(updated?.elements.assignee||$('search'))?.focus();}
    toast(failure?failure.message:'टिकट का प्रतिनिधि बदल दिया गया।');
  }catch(error){form.querySelectorAll('button,select').forEach(el=>el.disabled=false);form.querySelector('.assignment-error').textContent=failure?failure.message:'प्रतिनिधि सहेजा गया। सूची ताज़ा करने में समस्या हुई; ताज़ा करें।';toast(error.message);}
  finally{submitting=false;}
}
function exportRecords(){const rows=[['अभिलेख','प्रकार','विवरण','प्राथमिकता','स्थिति','प्रतिनिधि','टीम'],...filtered().map(r=>[recordNumber(r),kinds[r.kind],r.title,priorities[r.priority],statuses[r.status],r.assignee,r.team])];const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=isWorkView()?`seva-${view}.csv`:'seva-records.csv';a.click();URL.revokeObjectURL(url);}
const catalogs=[['request','▧','तकनीकी सहायता','खाता, उपकरण या सॉफ़्टवेयर के लिए सहायता प्राप्त करें।','सूचना प्रौद्योगिकी'],['hr','♧','कर्मचारी सहायता','ऑनबोर्डिंग, दस्तावेज़ और कर्मचारी सेवाओं के लिए अनुरोध करें।','मानव संसाधन'],['procurement','▱','खरीद अनुरोध','उपकरण और सेवाओं की खरीद के लिए स्वीकृति प्राप्त करें।','खरीद विभाग'],['security','◇','सुरक्षा घटना','संदिग्ध गतिविधि और सुरक्षा समस्याओं की रिपोर्ट करें।','सुरक्षा संचालन'],['customer','◎','ग्राहक सहायता','ग्राहक के प्रश्न, समस्याएँ और सेवा मामले सँभालें।','ग्राहक संचालन'],['change','⇄','परिवर्तन अनुरोध','सुरक्षित कार्यान्वयन के लिए परिवर्तन की समीक्षा कराएँ।','परिवर्तन प्रबंधन']];
function catalog(){ $('content').innerHTML=`<div class="catalog-grid">${catalogs.map(([k,i,t,d,g])=>`<article class="catalog-card"><small>${g}</small><span class="catalog-icon">${i}</span><h2 id="detail-title" tabindex="-1" data-dialog-initial>${t}</h2><p>${d}</p><button class="secondary" data-create="${k}">अनुरोध बनाएँ →</button></article>`).join('')}</div>`; }
function approvals(){const pending=data.approvals.filter(a=>a.status==='pending');$('content').innerHTML=`<div class="welcome-banner"><div><h3>${number(pending.length)} निर्णय लंबित हैं</h3><p>${can('approvals.manage')?'अभिलेख खोलें, समीक्षा करें और कारण के साथ निर्णय दें।':'निर्णय लेने के लिए स्वीकृति अनुमति आवश्यक है।'}</p></div><span class="banner-art">☑</span></div><section class="panel"><div class="panel-heading"><h3>स्वीकृति हेतु अभिलेख</h3></div>${table(data.records.filter(r=>pending.some(a=>a.record_id===r.id)))}</section><section class="panel"><div class="panel-heading"><h3>पिछले निर्णय</h3></div>${table(data.records.filter(r=>data.approvals.some(a=>a.record_id===r.id&&a.status!=='pending')))}</section>`;}
function assets(){ $('content').innerHTML=`<div class="metrics">${metric('कुल संपत्तियाँ',data.assets.length,'▦','आपकी सीएमडीबी')}${metric('निर्भरता संबंध',data.relations.length,'⌁','सेवाओं का साझा मानचित्र')}${metric('प्रभावित संपत्तियाँ',new Set(openRecords().map(r=>r.ci).filter(Boolean)).size,'◇','सक्रिय अभिलेखों से जुड़ी')}${metric('संबद्ध अभिलेख',data.records.filter(r=>r.ci).length,'▤','प्रभाव विश्लेषण के लिए')}</div><section class="panel"><div class="panel-heading"><h3>कॉन्फ़िगरेशन आइटम</h3>${can('assets.manage')?'<button class="secondary" id="new-relation">＋ संबंध जोड़ें</button>':''}</div>${data.assets.length?`<div class="table-scroll"><table><thead><tr><th>पहचान</th><th>संपत्ति / सेवा</th><th>प्रकार</th><th>स्वामी</th><th>स्थिति</th><th>निर्भरता</th></tr></thead><tbody>${data.assets.map(a=>`<tr><td>${esc(a.id)}</td><td class="record-title">${esc(a.name)}</td><td>${esc(a.kind)}</td><td>${esc(a.owner)}</td><td>${badge(a.status)}</td><td>${data.relations.filter(r=>r.source===a.id).map(r=>esc(data.assets.find(x=>x.id===r.target)?.name||r.target)).join(' · ')||'—'}</td></tr>`).join('')}</tbody></table></div>`:'<div class="empty"><span>▦</span>संपत्ति जोड़कर अपनी सीएमडीबी बनाएँ।</div>'}</section>`; if($('new-relation')) $('new-relation').onclick=()=>editor('relation'); }
const articles=[['वीपीएन कनेक्शन की जाँच','नेटवर्क सहायता','१. अपना इंटरनेट कनेक्शन जाँचें।\n२. वीपीएन क्लाइंट में संगठन का सही पता चुनें।\n३. बहुस्तरीय प्रमाणीकरण पूरा करें।\n४. समस्या बनी रहे तो त्रुटि संदेश के साथ घटना दर्ज करें।\nकिसी के साथ कूटशब्द या प्रमाणीकरण कोड साझा न करें।'],['परिवर्तन का सुरक्षित कार्यान्वयन','परिवर्तन प्रबंधन','१. उद्देश्य, जोखिम और प्रभावित सेवाएँ लिखें।\n२. संबंधित सीएमडीबी आइटम जोड़ें।\n३. परीक्षण और वापसी की योजना विवरण में लिखें।\n४. व्यवस्थापक की स्वीकृति प्राप्त करें।\n५. कार्यान्वयन के बाद जाँचें, समाधान करें और अभिलेख बंद करें।'],['नए कर्मचारी का ऑनबोर्डिंग','कर्मचारी सेवाएँ','१. कर्मचारी सेवा अनुरोध बनाएँ।\n२. आवश्यक खाता, उपकरण और प्रारंभ तिथि लिखें।\n३. अनुरोध मानव संसाधन दल को भेजा जाएगा।\n४. संबंधित दल की प्रगति और टिप्पणियाँ अभिलेख में देखें।'],['सीएमडीबी में निर्भरता समझें','संपत्ति प्रबंधन','संबंध में स्रोत उस लक्ष्य पर निर्भर करता है। उदाहरण: पोर्टल → डेटाबेस।\nडेटाबेस प्रभावित होने पर पोर्टल तक प्रभाव पहुँच सकता है। अभिलेख में सीएमडीबी आइटम चुनें और प्रभाव अनुभाग देखें।\nसंपत्ति प्रबंधन की अनुमति वाले उपयोगकर्ता संपत्तियाँ और संबंध जोड़ सकते हैं।']];
function knowledge(){ $('content').innerHTML=`<div class="catalog-grid">${articles.map(([t,g,b],i)=>`<article class="catalog-card"><small>${g}</small><span class="catalog-icon">▥</span><h3>${t}</h3><p>${esc(b.split('\n')[0])}</p><button class="secondary" data-article="${i}">मार्गदर्शिका पढ़ें →</button></article>`).join('')}</div>`; }
function workflows(){ $('content').innerHTML=`<div class="dashboard-grid"><section class="panel"><div class="panel-heading"><h3>अनुरोध से समाधान तक</h3><span class="badge approved">सक्रिय नियम</span></div><div class="panel-body">${[['१','अभिलेख बनाएँ','प्रकार, प्राथमिकता और संबंधित संपत्ति के साथ काम दर्ज करें।'],['२','स्वचालित ज़िम्मेदारी','सुरक्षा → सुरक्षा दल; कर्मचारी सेवा → मानव संसाधन; अन्य → सेवा डेस्क।'],['३','स्वीकृति प्राप्त करें','परिवर्तन और खरीद अभिलेख समीक्षा के लिए रुकते हैं। अनुमति प्राप्त उपयोगकर्ता कारण के साथ निर्णय देता है।'],['४','समाधान और समापन','स्वीकृत काम पर कार्रवाई करें। समाधान किए बिना अभिलेख बंद नहीं हो सकता।'],['५','इतिहास सुरक्षित रखें','हर स्थिति परिवर्तन और निर्णय का कर्ता व समय ऑडिट इतिहास में दर्ज होता है।']].map(([n,t,d])=>`<div class="workflow-step"><strong>${n} · ${t}</strong><p>${d}</p></div>`).join('')}</div></section><section class="panel"><div class="panel-body"><h3>विस्तार की नींव</h3><p class="detail-description">इस संस्करण के नियम भाष स्रोत में परिभाषित हैं। दृश्य फ़्लो संपादक, बाहरी इंटीग्रेशन और जनरेटिव एआई इस संस्करण में उपलब्ध नहीं हैं।</p><a href="#catalog" class="section-link">सेवा सूची खोलें →</a></div></section></div>`; }
function impact(ci){const seen=new Set(ci?[ci]:[]);let changed=true;while(changed){changed=false;for(const r of data.relations)if(seen.has(r.target)&&!seen.has(r.source)){seen.add(r.source);changed=true;}}return data.assets.filter(a=>seen.has(a.id));}
function assetOptions(){return '<option value="">कोई नहीं</option>'+data.assets.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');}
function field(name,title,options='',value='',required=false){return `<label>${title}${options?`<select name="${name}" ${required?'required':''}>${options}</select>`:`<input name="${name}" value="${esc(value)}" maxlength="200" ${required?'required':''}>`}</label>`;}
function editor(kind='incident'){
  $('editor-form').dataset.kind=kind; $('editor-title').textContent=kind==='asset'?'संपत्ति जोड़ें':kind==='relation'?'निर्भरता जोड़ें':'अभिलेख बनाएँ';
  if(kind==='asset') $('editor-fields').innerHTML=field('id','विशिष्ट पहचान','','',true)+field('name','संपत्ति / सेवा नाम','','',true)+field('kind','प्रकार','<option>सर्वर</option><option>डेटाबेस</option><option>व्यावसायिक सेवा</option><option>लैपटॉप</option><option>नेटवर्क</option>')+field('owner','स्वामी','','',true)+field('status','स्थिति','<option>सक्रिय</option><option>रखरखाव</option><option>सेवानिवृत्त</option>');
  else if(kind==='relation') $('editor-fields').innerHTML=field('source','यह सेवा / संपत्ति',assetOptions(),' ',true)+field('target','इस पर निर्भर है',assetOptions(),'',true);
  else { $('editor-fields').innerHTML=`<div class="field-row">${field('kind','कार्य का प्रकार',Object.entries(kinds).map(([k,v])=>`<option value="${k}" ${k===kind?'selected':''}>${v}</option>`).join(''))}${field('priority','प्राथमिकता',Object.entries(priorities).map(([k,v])=>`<option value="${k}" ${k==='3'?'selected':''}>${k} · ${v}</option>`).join(''))}</div>${field('title','संक्षिप्त विवरण','','',true)}<label>विस्तृत विवरण<textarea name="description" maxlength="8000" placeholder="समस्या, प्रभाव और आवश्यक कार्रवाई लिखें…"></textarea></label><div class="field-row">${field('department','विभाग','<option>सूचना प्रौद्योगिकी</option><option>मानव संसाधन</option><option>सुरक्षा</option><option>वित्त</option><option>ग्राहक संचालन</option>')}${field('ci','संबंधित संपत्ति',assetOptions())}</div><small>परिवर्तन और खरीद अनुरोधों के लिए व्यवस्थापक की स्वीकृति आवश्यक है।</small>`; }
  if(data.admin&&!['asset','relation'].includes(kind))$('editor-fields').insertAdjacentHTML('beforeend',field('team','सेवा टीम','<option value="">प्रकार के अनुसार स्वचालित</option>'+(data.teams||[]).map(t=>`<option value="${esc(t.name)}">${esc(t.name)}</option>`).join('')));
  showAccessibleDialog('editor');
}
function showDetail(id){
  const r=data.records.find(r=>r.id===id);if(!r)return;currentId=id;const approval=data.approvals.find(a=>a.record_id===id), affected=impact(r.ci);
  $('detail-content').innerHTML=`<div class="dialog-heading"><div><div class="eyebrow">${kinds[r.kind]} / ${recordNumber(r)}</div><h2 id="detail-title" tabindex="-1" data-dialog-initial>${esc(r.title)}</h2></div><button class="icon-button close-detail" aria-label="बंद करें">×</button></div><div class="detail-meta"><div><small>स्थिति</small>${badge(r.status)}</div><div><small>प्राथमिकता</small>${priorities[r.priority]}</div><div><small>बनाया</small>${esc(r.creator)} · ${date(r.created)}</div><div><small>विभाग</small>${esc(r.department)}</div><div><small>सेवा टीम</small>${esc(r.team||'कोई टीम नहीं')}</div></div><p class="detail-description">${esc(r.description||'विवरण नहीं दिया गया।')}</p>${affected.length?`<div class="impact">संभावित प्रभाव · ${affected.map(a=>esc(a.name)).join(' ← ')}<small>सीएमडीबी की निर्भरताओं पर आधारित</small></div>`:''}${data.admin?`<form id="ticket-team-form"><label>टिकट की सेवा टीम<select name="team">${(data.teams||[]).map(t=>`<option value="${esc(t.name)}" ${t.name===r.team?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><button class="secondary">टीम बदलें</button><small>टीम बदलने पर पिछली टीम का टिकट प्रबंधन अधिकार समाप्त होगा।</small></form>`:''}${approval?`<section class="panel"><div class="panel-body"><h3>स्वीकृति ${badge(approval.status)}</h3><p class="detail-description">${esc(approval.reason||'व्यवस्थापक की समीक्षा की प्रतीक्षा है।')}</p>${approval.status==='pending'&&can('approvals.manage')&&canManageRecord(r)?'<form id="approval-form"><label>निर्णय का कारण<input name="reason" required maxlength="1000"></label><div class="field-row"><button class="primary" name="decision" value="approved">स्वीकृत करें</button><button class="secondary" name="decision" value="rejected">अस्वीकार करें</button></div></form>':`<small>${esc(approval.reviewer)}</small>`}</div></section>`:''}${can('records.write')&&canManageRecord(r)&&r.status!=='closed'&&(!approval||approval.status==='approved')?`<form id="update-form"><div class="field-row">${field('status','स्थिति',Object.entries(statuses).filter(([s])=>['new','in_progress','on_hold','resolved','closed'].includes(s)).map(([s,t])=>`<option value="${s}" ${s===r.status?'selected':''}>${t}</option>`).join(''))}${field('assignee','प्रतिनिधि',assignmentOptions(r))}</div><button class="primary">परिवर्तन सहेजें</button></form>`:''}<h3 class="detail-description">चर्चा और कार्य टिप्पणियाँ</h3>${can('records.write')?'<form id="comment-form"><label>टिप्पणी<textarea name="text" required maxlength="4000"></textarea></label><button class="secondary">टिप्पणी जोड़ें</button></form>':''}${data.comments.filter(a=>a.record_id===id).map(a=>`<div class="activity"><span class="activity-dot"></span><div><strong>${esc(a.author)}</strong><p>${esc(a.text)}</p><small>${date(a.created)}</small></div></div>`).join('')}<h3 class="detail-description">ऑडिट इतिहास</h3>${data.audit.filter(a=>a.record_id===id).map(a=>`<div class="activity"><span class="activity-dot"></span><div><p>${esc(a.action)}</p><small>${esc(a.actor)} · ${date(a.created)}</small></div></div>`).join('')}`;
  if(!$('detail').open)showAccessibleDialog('detail');else $('detail-title').focus();
  if($('update-form'))$('update-form').onsubmit=e=>saveDetail(e,`/api/records/${id}`,'PUT');
  if($('comment-form'))$('comment-form').onsubmit=e=>saveDetail(e,`/api/comments/${id}`,'POST');
  if($('ticket-team-form'))$('ticket-team-form').onsubmit=e=>saveDetail(e,`/api/records/${id}/team`,'POST');
  if($('approval-form'))$('approval-form').onsubmit=e=>saveDetail(e,`/api/approvals/${id}`,'POST',{status:e.submitter.value});
}
async function saveDetail(e,path,method,extra={}){e.preventDefault();if(submitting)return;submitting=true;try{await request(path,method,{...Object.fromEntries(new FormData(e.currentTarget)),...extra});await load();showDetail(currentId);toast('परिवर्तन सहेजा गया।');}catch(error){toast(error.message);}finally{submitting=false;}}
document.addEventListener('click',e=>{const record=e.target.closest('[data-record]'),create=e.target.closest('[data-create]'),article=e.target.closest('[data-article]');if(record)showDetail(record.dataset.record);if(create)editor(create.dataset.create);if(e.target.closest('.close-dialog'))$('editor').close();if(e.target.closest('.close-detail'))$('detail').close();if(article){const [t,g,b]=articles[+article.dataset.article];$('detail-content').innerHTML=`<div class="dialog-heading"><div><div class="eyebrow">${g}</div><h2 id="detail-title" tabindex="-1" data-dialog-initial>${t}</h2></div><button class="close-detail icon-button" aria-label="बंद करें">×</button></div><p class="kb-body">${esc(b)}</p>`;showAccessibleDialog('detail');}});
$('new-record').onclick=()=>view==='users'?openUserEditor():editor(view==='assets'?'asset':kinds[view]?view:'incident');
$('editor-form').onsubmit=async e=>{e.preventDefault();if(submitting)return;submitting=true;const button=e.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const values=Object.fromEntries(new FormData(e.currentTarget)),kind=e.currentTarget.dataset.kind;if(values.team==='')delete values.team;await request(kind==='asset'?'/api/assets':kind==='relation'?'/api/relations':'/api/records','POST',values);$('editor').close();await load();toast('सफलतापूर्वक सहेजा गया।');}catch(error){toast(error.message);}finally{submitting=false;button.disabled=false;}};
$('login-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('login-error').textContent='';try{session=await request('/login','POST',Object.fromEntries(new FormData(f)));f.elements.password.value='';displaySession();await load();$('main-content').focus();}catch(error){$('login-error').textContent=error.message;}finally{b.disabled=false;}};
$('logout').onclick=async()=>{try{await request('/logout','POST');session=await request('/session');data={records:[],assets:[],relations:[],approvals:[],comments:[],audit:[]};displaySession();}catch(error){toast(error.message);}};
$('refresh').onclick=()=>load().then(()=>toast('कार्यक्षेत्र अद्यतन है।')).catch(e=>toast(e.message));
window.addEventListener('hashchange',navigate);
(async()=>{try{session=await request('/session');displaySession();navigate();if(session.authenticated)await load();}catch(error){$('login-error').textContent=error.message;}})();
