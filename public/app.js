'use strict';
function refreshAppLabels(){kinds={incident:T('घटनाएँ'),problem:T('समस्याएँ'),change:T('परिवर्तन'),request:T('सेवा अनुरोध'),hr:T('कर्मचारी सेवाएँ'),security:T('सुरक्षा'),customer:T('ग्राहक सेवा'),procurement:T('खरीद')};
statuses={new:T('नया'),in_progress:T('कार्य प्रगति में'),on_hold:T('प्रतीक्षारत'),resolved:T('समाधान किया'),closed:T('बंद'),awaiting_approval:T('स्वीकृति लंबित'),pending:T('लंबित'),approved:T('स्वीकृत'),rejected:T('अस्वीकृत')};
priorities={'1':T('अति आवश्यक'),'2':T('उच्च'),'3':T('मध्यम'),'4':T('निम्न')};
navs=[['dashboard','◈',T('अवलोकन')],['incident','▤',T('घटनाएँ')],['request','▧',T('सेवा अनुरोध')],['change','⇄',T('परिवर्तन')],['approvals','☑',T('स्वीकृतियाँ')],['assets','▦',T('संपत्ति व सीएमडीबी')],['catalog','⊞',T('सेवा सूची')],['hr','♧',T('कर्मचारी सेवाएँ')],['security','◇',T('सुरक्षा व जोखिम')],['customer','◎',T('ग्राहक सेवा')],['procurement','▱',T('खरीद')],['problem','⌘',T('समस्याएँ')],['knowledge','▥',T('ज्ञान केंद्र')],['workflows','⌁',T('कार्यप्रवाह')],['users','♙',T('उपयोगकर्ता प्रबंधन')]];
navs.splice(1,0,['my-tickets','◎',T('मेरे टिकट')],['team-tickets','♧',T('टीम के टिकट')]);
navs.push(['extensions','⌘',T('विकास केंद्र')]);
catalogs=[['request','▧',T('तकनीकी सहायता'),T('खाता, उपकरण या सॉफ़्टवेयर के लिए सहायता प्राप्त करें।'),T('सूचना प्रौद्योगिकी')],['hr','♧',T('कर्मचारी सहायता'),T('ऑनबोर्डिंग, दस्तावेज़ और कर्मचारी सेवाओं के लिए अनुरोध करें।'),T('मानव संसाधन')],['procurement','▱',T('खरीद अनुरोध'),T('उपकरण और सेवाओं की खरीद के लिए स्वीकृति प्राप्त करें।'),T('खरीद विभाग')],['security','◇',T('सुरक्षा घटना'),T('संदिग्ध गतिविधि और सुरक्षा समस्याओं की रिपोर्ट करें।'),T('सुरक्षा संचालन')],['customer','◎',T('ग्राहक सहायता'),T('ग्राहक के प्रश्न, समस्याएँ और सेवा मामले सँभालें।'),T('ग्राहक संचालन')],['change','⇄',T('परिवर्तन अनुरोध'),T('सुरक्षित कार्यान्वयन के लिए परिवर्तन की समीक्षा कराएँ।'),T('परिवर्तन प्रबंधन')]];
articles=[[T('वीपीएन कनेक्शन की जाँच'),T('नेटवर्क सहायता'),T('१. अपना इंटरनेट कनेक्शन जाँचें।\n२. वीपीएन क्लाइंट में संगठन का सही पता चुनें।\n३. बहुस्तरीय प्रमाणीकरण पूरा करें।\n४. समस्या बनी रहे तो त्रुटि संदेश के साथ घटना दर्ज करें।\nकिसी के साथ कूटशब्द या प्रमाणीकरण कोड साझा न करें।')],[T('परिवर्तन का सुरक्षित कार्यान्वयन'),T('परिवर्तन प्रबंधन'),T('१. उद्देश्य, जोखिम और प्रभावित सेवाएँ लिखें।\n२. संबंधित सीएमडीबी आइटम जोड़ें।\n३. परीक्षण और वापसी की योजना विवरण में लिखें।\n४. व्यवस्थापक की स्वीकृति प्राप्त करें।\n५. कार्यान्वयन के बाद जाँचें, समाधान करें और अभिलेख बंद करें।')],[T('नए कर्मचारी का ऑनबोर्डिंग'),T('कर्मचारी सेवाएँ'),T('१. कर्मचारी सेवा अनुरोध बनाएँ।\n२. आवश्यक खाता, उपकरण और प्रारंभ तिथि लिखें।\n३. अनुरोध मानव संसाधन दल को भेजा जाएगा।\n४. संबंधित दल की प्रगति और टिप्पणियाँ अभिलेख में देखें।')],[T('सीएमडीबी में निर्भरता समझें'),T('संपत्ति प्रबंधन'),T('संबंध में स्रोत उस लक्ष्य पर निर्भर करता है। उदाहरण: पोर्टल → डेटाबेस।\nडेटाबेस प्रभावित होने पर पोर्टल तक प्रभाव पहुँच सकता है। अभिलेख में सीएमडीबी आइटम चुनें और प्रभाव अनुभाग देखें।\nसंपत्ति प्रबंधन की अनुमति वाले उपयोगकर्ता संपत्तियाँ और संबंध जोड़ सकते हैं।')]];}
I18n.onChange(refreshAppLabels);

const $ = id => document.getElementById(id);
let kinds;
let statuses;
let priorities;
const prefixes = {incident:'INC',problem:'PRB',change:'CHG',request:'REQ',hr:'HR',security:'SEC',customer:'CS',procurement:'PUR'};
let navs;
let session, data = {records:[],assets:[],relations:[],approvals:[],comments:[],audit:[]}, view='dashboard', currentId, submitting=false;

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
const number = value => new Intl.NumberFormat(I18n.locale()).format(value);
const date = value => new Date(value).toLocaleString(I18n.locale(),{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const recordNumber = r => `${prefixes[r.kind]}${r.id.padStart(6,'0')}`;
const assetKind = value => ['सर्वर','डेटाबेस','व्यावसायिक सेवा','लैपटॉप','नेटवर्क'].includes(value)?T(value):value;
const badge = status => `<span class="badge ${esc(status)}">${esc(statuses[status] || (['सक्रिय','रखरखाव','सेवानिवृत्त'].includes(status)?T(status):status))}</span>`;
const openRecords = () => data.records.filter(r=>!['closed','resolved','rejected'].includes(r.status));
function toast(message) { $('toast').textContent=message; $('toast').hidden=false; clearTimeout(toast.timer); toast.timer=setTimeout(()=>$('toast').hidden=true,5500); }
async function requestRaw(path, method='GET', body) {
  const headers={}; if(method!=='GET') headers['X-CSRF-Token']=session?.csrf || '';
  if(body!==undefined) headers['Content-Type']='application/json';
  const reply=await fetch(path,{method,headers,credentials:'same-origin',cache:'no-store',body:body===undefined?undefined:JSON.stringify(body)});
  if(!reply.ok) {
    if(reply.status===401 && session?.authenticated) { session.authenticated=false; displaySession(); }
    let message = ({401:T('प्रवेश आवश्यक है। नाम और कूटशब्द जाँचें।'),403:T('इस कार्य की अनुमति नहीं है या सत्र समाप्त हो गया है।'),409:T('अभिलेख की वर्तमान स्थिति इस कार्य की अनुमति नहीं देती।'),422:T('दिए गए क्षेत्रों की जाँच करें।'),429:T('बहुत अधिक प्रयास। कुछ समय बाद फिर करें।')})[reply.status] || IT`अनुरोध असफल (${reply.status})`;
    try { const e=await reply.json(); if(e.message){const detail=I18n.error(e.message);if(detail)message+=' '+detail;} } catch {}
    throw new Error(message);
  }
  if(reply.status===204) return;
  return reply.headers.get('Content-Type')?.includes('application/json')?reply.json():reply.text();
}
ClientExtensions.configure(requestRaw);
async function request(path,method='GET',body){
  const hook=await ClientExtensions.before(path,method,body);
  let result;
  try{result=await requestRaw(path,method,hook.body);}catch(error){await ClientExtensions.cancel(hook.clientOperation);throw error;}
  try{await ClientExtensions.after(hook.event,{...hook.body,...result},hook.previous);}catch(error){toast(error.message);}
  return result;
}
function displaySession() { if(!session?.authenticated){DeveloperStudio.reset();document.querySelectorAll('dialog[open]').forEach(d=>d.close());} $('login-screen').hidden=!!session?.authenticated; $('workspace').hidden=!session?.authenticated; $('avatar').textContent=session?.user?.slice(0,1)||T('स'); }
async function load() { data=await request('/api/data'); $('sync-status').textContent=T('अद्यतन · ')+new Date().toLocaleTimeString(I18n.locale(),{hour:'2-digit',minute:'2-digit'}); render(); }
function navigate() { view=location.hash.slice(1)||'dashboard'; if(!navs.some(n=>n[0]===view)) view='dashboard'; if(session?.authenticated){render();$('main-content').focus();} }
function render() {
  $('navigation').innerHTML=navs.filter(n=>(n[0]!=='users'||can('users.manage'))&&(n[0]!=='team-tickets'||hasTeamView())&&(n[0]!=='extensions'||data.admin&&data.extensions_enabled)).map(([id,icon,title])=>`${id==='catalog'?'<div class="nav-divider"></div>':''}<a tabindex="0" href="#${id}" ${view===id?'aria-current="page"':''} class="${view===id?'active':''}"><span class="nav-icon">${icon}</span>${title}${['incident','my-tickets'].includes(id)?`<span class="nav-count">${number(openRecords().filter(r=>id==='my-tickets'?r.creator===session?.user:r.kind==='incident').length)}</span>`:''}</a>`).join('');
  const title=navs.find(n=>n[0]===view)?.[2]; $('breadcrumb').textContent=title; $('page-title').textContent=view==='dashboard'?T('हर सेवा पर एक नज़र'):title;
  $('page-description').textContent=({dashboard:T('प्राथमिकताएँ पहचानें। अपनी टीम का काम आगे बढ़ाएँ।'),assets:T('संपत्तियों, सेवाओं और उनकी निर्भरताओं को एक साथ देखें।'),approvals:T('सही निर्णय के साथ काम को अगला कदम दें।'),catalog:T('ज़रूरत से समाधान तक—अपनी सेवा चुनें।'),knowledge:T('टीम का साझा ज्ञान, आपके काम का अगला कदम।'),workflows:T('हर अनुरोध के लिए स्पष्ट प्रक्रिया और ज़िम्मेदारी।'),users:T('अपनी टीम के खाते, भूमिकाएँ और अनुमतियाँ एक स्थान पर सँभालें।')})[view] || T('साझा कार्यक्षेत्र में अपनी टीम के सभी अभिलेख सँभालें।');
  if(isWorkView()) $('page-description').textContent=view==='my-tickets'?T('आपके बनाए हुए सभी प्रकार के टिकट और उनकी प्रगति।'):T('सेवा टीम को सौंपे गए सभी प्रकार के टिकट एक स्थान पर सँभालें।');
  $('new-record').hidden=['knowledge','workflows','approvals','extensions'].includes(view) || (view==='users'?!can('users.manage'):view==='assets'?!can('assets.manage'):!can('records.write'));
  $('new-record').textContent=view==='users'?T('＋ नया उपयोगकर्ता'):view==='assets'?T('＋ संपत्ति जोड़ें'):T('＋ नया अभिलेख');
  let localeRender;
  if(view==='dashboard') dashboard(); else if(view==='assets') assets(); else if(view==='catalog') catalog(); else if(view==='approvals') approvals(); else if(view==='knowledge') knowledge(); else if(view==='workflows') localeRender=workflows(); else if(view==='users') localeRender=usersPage(); else if(view==='extensions') localeRender=DeveloperStudio.page(); else recordsPage();
  if(['dashboard','incident','problem','change','request','hr','security','customer','procurement','approvals'].includes(view)){const notice=document.createElement('p');notice.className='scope-notice';notice.textContent=data.admin?T('पहुँच: सभी टिकट'):data.role!=='viewer'&&data.team?T('पहुँच: अपने टिकट और टीम ')+data.team+T(' को सौंपे गए टिकट'):T('पहुँच: केवल अपने बनाए हुए टिकट');$('content').prepend(notice);}
  document.querySelectorAll('[data-create]').forEach(b=>b.disabled=!can('records.write'));
  document.querySelectorAll('[data-height]').forEach(el=>el.style.height=el.dataset.height+'%');
  return localeRender;
}
function metric(label,value,icon,note){return `<div class="metric"><div class="metric-top">${label}<span class="metric-icon">${icon}</span></div><div class="metric-value">${number(value)}</div><div class="metric-bottom">${note}</div></div>`;}
function canManageRecord(r){return data.admin||(['agent','approver','asset_manager'].includes(data.role)&&!!data.team&&data.team===r.team);}
function assignmentMembers(r){return (data.team_members||[]).filter(m=>m.team===r.team);}
function assignmentOptions(r){return `${assignmentMembers(r).some(m=>m.username===r.assignee)?'':IH`<option value="${esc(r.assignee)}" selected>${esc(r.assignee||T('अनिर्धारित'))} · वर्तमान</option>`}${assignmentMembers(r).map(m=>`<option value="${esc(m.username)}" ${m.username===r.assignee?'selected':''}>${esc(m.display_name)} (${esc(m.username)})${m.username===session.user?T(' · आप'):''}</option>`).join('')}`;}
function assignmentCell(r){
  if(!can('records.write')||!canManageRecord(r)||r.status==='closed') return esc(r.assignee||T('अनिर्धारित'));
  const members=assignmentMembers(r), self=members.some(m=>m.username===session.user);
  if(!members.length) return IH`${esc(r.assignee||T('अनिर्धारित'))}<small class="assignment-note">इस टीम में कोई सक्रिय सेवा प्रतिनिधि नहीं है।</small>`;
  return IH`<form class="row-assignment" data-assign-record="${r.id}"><select name="assignee" aria-label="${recordNumber(r)} का प्रतिनिधि">${assignmentOptions(r)}</select><div><button class="secondary" type="submit">सौंपें</button>${self?IH`<button class="text-button" type="submit" name="self" value="yes" ${r.assignee===session.user?'disabled':''}>मुझे सौंपें</button>`:''}</div><span class="assignment-error" role="alert"></span></form>`;
}
function table(records){return records.length?IH`<div class="table-scroll"><table><thead><tr><th>अभिलेख</th><th>विवरण</th><th>प्राथमिकता</th><th>स्थिति</th><th>ज़िम्मेदारी</th><th>टीम</th></tr></thead><tbody>${records.map(r=>`<tr><td><button class="record-link" data-record="${r.id}">${recordNumber(r)}</button></td><td class="record-title">${esc(r.title)}</td><td><span class="priority p${r.priority}">${priorities[r.priority]}</span></td><td>${badge(r.status)}</td><td>${view==='team-tickets'?assignmentCell(r):esc(r.assignee||T('अनिर्धारित'))}</td><td>${esc(r.team||T('कोई टीम नहीं'))}</td></tr>`).join('')}</tbody></table></div>`:IH('<div class="empty"><span>▤</span>यहाँ अभी कोई अभिलेख नहीं है।<small>नया अभिलेख बनाकर काम शुरू करें।</small></div>');}
function dashboard(){
  const active=openRecords(), pending=data.approvals.filter(a=>a.status==='pending'), resolved=data.records.filter(r=>['resolved','closed'].includes(r.status));
  const days=Array.from({length:7},(_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return d;});
  const counts=days.map(d=>data.records.filter(r=>r.created.slice(0,10)===d.toISOString().slice(0,10)).length), max=Math.max(1,...counts);
  $('content').innerHTML=IH`<div class="metrics">${metric(T('सक्रिय घटनाएँ'),active.filter(r=>r.kind==='incident').length,'▤',IH('<span>●</span> समाधान की प्रतीक्षा में'))}${metric(T('लंबित स्वीकृतियाँ'),pending.length,'☑',T('निर्णय की आवश्यकता है'))}${metric(T('समाधान किए गए'),resolved.length,'✓',T('सभी कार्यप्रवाहों में'))}${metric(T('प्रबंधित संपत्तियाँ'),data.assets.length,'▦',T('एक साझा सीएमडीबी'))}</div><div class="dashboard-grid"><div><div class="welcome-banner"><div><h3>नमस्ते, ${esc(session.user)}। आइए काम आगे बढ़ाएँ।</h3><p>${active.length?IT`${number(active.length)} सक्रिय अभिलेखों और ${number(pending.length)} स्वीकृतियों पर आपकी नज़र ज़रूरी है।`:T('आपका कार्यक्षेत्र तैयार है। पहला सेवा अनुरोध बनाएँ।')}</p></div><div class="banner-art">✳</div></div><section class="panel"><div class="panel-heading"><div><h3>ध्यान देने योग्य कार्य</h3><p>प्राथमिकता के अनुसार सक्रिय अभिलेख</p></div><a tabindex="0" href="#incident">सभी घटनाएँ ↗</a></div>${table([...active].sort((a,b)=>a.priority.localeCompare(b.priority)).slice(0,7))}</section><section class="panel"><div class="panel-heading"><div><h3>सेवा गतिविधि</h3><p>पिछले सात दिनों में बनाए गए अभिलेख</p></div><div class="legend"><span><i></i>नए अभिलेख</span></div></div><div class="panel-body"><div class="chart">${days.map((d,i)=>IH`<div class="chart-group" title="${number(counts[i])} अभिलेख"><div class="bar" data-height="${Math.max(2,counts[i]/max*100)}"></div><label>${d.toLocaleDateString(I18n.locale(),{weekday:'short'})}</label></div>`).join('')}</div></div></section></div><div class="right-column"><section class="panel"><div class="panel-heading"><h3>त्वरित कार्य</h3><span>↗</span></div><div class="quick-grid"><button class="quick" data-create="incident"><span>⊕</span>घटना दर्ज करें</button><button class="quick" data-create="request"><span>▧</span>सेवा माँगें</button><button class="quick" data-create="change"><span>⇄</span>परिवर्तन</button></div></section><section class="panel"><div class="panel-heading"><h3>हाल की गतिविधियाँ</h3><span class="live-dot"></span></div><div class="panel-body">${data.audit.slice(0,5).map(a=>`<div class="activity"><span class="activity-dot"></span><div><p>${esc(a.actor)} · ${esc(a.action)}</p><small>${date(a.created)} · <button class="record-link" data-record="${a.record_id}">#${a.record_id}</button></small></div></div>`).join('')||IH('<p class="empty">गतिविधियाँ यहाँ दिखाई देंगी।</p>')}</div></section><section class="panel"><div class="panel-body"><div class="eyebrow">ज्ञान से समाधान</div><h3>समाधान, एक कदम पास</h3><p class="detail-description">सामान्य समस्याओं के लिए टीम की साझा मार्गदर्शिकाएँ देखें।</p><a tabindex="0" class="section-link" href="#knowledge">ज्ञान केंद्र खोलें →</a></div></section></div></div>`;
}
function workSummary(){
  const rows=viewRecords(), done=rows.filter(r=>['resolved','closed'].includes(r.status)).length;
  return `<div class="metrics work-metrics">${metric(T('कुल टिकट'),rows.length,'▤',T('इस दृश्य में'))}${metric(T('सक्रिय टिकट'),rows.filter(r=>!['resolved','closed','rejected'].includes(r.status)).length,'◷',T('कार्रवाई की प्रतीक्षा में'))}${metric(T('स्वीकृति लंबित'),rows.filter(r=>r.status==='awaiting_approval').length,'☑',T('निर्णय की प्रतीक्षा में'))}${metric(T('समाधान किए गए'),done,'✓',T('समाधान या समापन हो चुका है'))}</div>`;
}
function recordsPage(){
  const work=isWorkView(), team=view==='team-tickets', available=hasTeamView();
  if(team&&!available){$('content').innerHTML=IH('<section class="panel"><p class="empty">टीम के टिकट देखने के लिए सेवा भूमिका आवश्यक है। अपने टिकट “मेरे टिकट” में देखें।</p><div class="panel-body"><a tabindex="0" href="#my-tickets" class="section-link">मेरे टिकट खोलें →</a></div></section>');return;}
  const teamPicker=team&&data.admin?IH`<label class="work-team-picker">सेवा टीम<select id="work-team">${(data.teams||[]).map(t=>`<option value="${esc(t.name)}" ${t.name===workTeam()?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label>`:'';
  const notice=work?`<p class="scope-notice">${team?(workTeam()?T('सेवा टीम: ')+esc(workTeam())+T(' · इस टीम को सौंपे गए टिकट'):T('आपको अभी कोई सेवा टीम नहीं सौंपी गई है। टीम जुड़वाने के लिए व्यवस्थापक से संपर्क करें।')):T('केवल आपके बनाए हुए टिकट · सभी कार्यप्रवाह')}</p>`:'';
  $('content').innerHTML=IH`${teamPicker}${notice}${work?'<div id="work-summary">'+workSummary()+'</div>':''}<section class="panel"><div class="toolbar"><input id="search" class="search" type="search" placeholder="अभिलेख संख्या, विवरण या प्रतिनिधि खोजें…" aria-label="अभिलेख खोजें">${work?IH`<select id="kind-filter" aria-label="टिकट का प्रकार"><option value="">सभी प्रकार</option>${Object.entries(kinds).map(([k,t])=>`<option value="${k}">${t}</option>`).join('')}</select>`:''}<select id="status-filter" aria-label="स्थिति"><option value="">सभी स्थितियाँ</option>${Object.entries(statuses).filter(([s])=>!['pending','approved'].includes(s)).map(([s,t])=>`<option value="${s}">${t}</option>`).join('')}</select><select id="priority-filter" aria-label="प्राथमिकता"><option value="">सभी प्राथमिकताएँ</option>${Object.entries(priorities).map(([s,t])=>`<option value="${s}">${t}</option>`).join('')}</select><button class="secondary" id="export">निर्यात ↓</button></div>${work?'<p id="result-count" class="ticket-result-count" role="status"></p>':''}<div id="records-table"></div></section>`;
  filterRecords(); $('search').oninput=filterRecords; $('status-filter').onchange=filterRecords; $('priority-filter').onchange=filterRecords; $('export').onclick=exportRecords;
  if($('kind-filter')) $('kind-filter').onchange=filterRecords;
  if($('work-team')) $('work-team').onchange=e=>{selectedTeam=e.target.value;recordsPage();};
}
function filtered(){const q=$('search').value.trim().toLocaleLowerCase();return viewRecords().filter(r=>(!$('status-filter').value||r.status===$('status-filter').value)&&(!$('priority-filter').value||r.priority===$('priority-filter').value)&&(!$('kind-filter')||!$('kind-filter').value||r.kind===$('kind-filter').value)&&[r.title,r.description,r.assignee,r.team,kinds[r.kind],recordNumber(r)].some(x=>String(x||'').toLocaleLowerCase().includes(q)));}
function filterRecords(){
  const rows=filtered();
  $('records-table').innerHTML=rows.length||!isWorkView()?table(rows):`<div class="empty"><span>▤</span>${viewRecords().length?T('इन फ़िल्टर से कोई टिकट नहीं मिला। खोज या फ़िल्टर बदलें।'):view==='my-tickets'?T('आपने अभी कोई टिकट नहीं बनाया है। नया अभिलेख बनाकर सेवा अनुरोध दर्ज करें।'):workTeam()?T('इस टीम को अभी कोई टिकट नहीं सौंपा गया है।'):T('टीम जुड़ने के बाद उसके टिकट यहाँ दिखाई देंगे।')}</div>`;
  if($('result-count')) $('result-count').textContent=IT`${number(viewRecords().length)} में से ${number(rows.length)} टिकट दिख रहे हैं`;
  document.querySelectorAll('[data-assign-record]').forEach(form=>form.onsubmit=assignFromQueue);
}
async function assignFromQueue(e){
  e.preventDefault(); if(submitting)return;
  const form=e.currentTarget, id=form.dataset.assignRecord, r=data.records.find(r=>r.id===id);
  if(!r)return;
  const assignee=e.submitter?.name==='self'?session.user:form.elements.assignee.value;
  if(assignee===r.assignee){toast(T('टिकट पहले से इसी प्रतिनिधि को सौंपा गया है।'));return;}
  const filters=Object.fromEntries(['search','kind-filter','status-filter','priority-filter'].map(id=>[id,$(id)?.value||''])), team=workTeam();
  submitting=true; form.querySelectorAll('button,select').forEach(el=>el.disabled=true);
  let failure;
  try{await request(`/api/records/${id}/assignee`,'POST',{assignee,previous_assignee:r.assignee});}
  catch(error){failure=error;}
  try{
    await load();
    if(view==='team-tickets'&&workTeam()===team){for(const [id,value] of Object.entries(filters))if($(id))$(id).value=value;filterRecords();const updated=[...document.querySelectorAll('[data-assign-record]')].find(el=>el.dataset.assignRecord===id);(updated?.elements.assignee||$('search'))?.focus();}
    toast(failure?failure.message:T('टिकट का प्रतिनिधि बदल दिया गया।'));
  }catch(error){form.querySelectorAll('button,select').forEach(el=>el.disabled=false);form.querySelector('.assignment-error').textContent=failure?failure.message:T('प्रतिनिधि सहेजा गया। सूची ताज़ा करने में समस्या हुई; ताज़ा करें।');toast(error.message);}
  finally{submitting=false;}
}
function exportRecords(){const rows=[[T('अभिलेख'),T('प्रकार'),T('विवरण'),T('प्राथमिकता'),T('स्थिति'),T('प्रतिनिधि'),T('टीम')],...filtered().map(r=>[recordNumber(r),kinds[r.kind],r.title,priorities[r.priority],statuses[r.status],r.assignee,r.team])];const csv='\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n');const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download=isWorkView()?`seva-${view}.csv`:'seva-records.csv';a.click();URL.revokeObjectURL(url);}
let catalogs;
function catalog(){ $('content').innerHTML=`<div class="catalog-grid">${catalogs.map(([k,i,t,d,g])=>IH`<article class="catalog-card"><small>${g}</small><span class="catalog-icon">${i}</span><h2 id="detail-title" tabindex="-1" data-dialog-initial>${t}</h2><p>${d}</p><button class="secondary" data-create="${k}">अनुरोध बनाएँ →</button></article>`).join('')}</div>`; }
function approvals(){const pending=data.approvals.filter(a=>a.status==='pending');$('content').innerHTML=IH`<div class="welcome-banner"><div><h3>${number(pending.length)} निर्णय लंबित हैं</h3><p>${can('approvals.manage')?T('अभिलेख खोलें, समीक्षा करें और कारण के साथ निर्णय दें।'):T('निर्णय लेने के लिए स्वीकृति अनुमति आवश्यक है।')}</p></div><span class="banner-art">☑</span></div><section class="panel"><div class="panel-heading"><h3>स्वीकृति हेतु अभिलेख</h3></div>${table(data.records.filter(r=>pending.some(a=>a.record_id===r.id)))}</section><section class="panel"><div class="panel-heading"><h3>पिछले निर्णय</h3></div>${table(data.records.filter(r=>data.approvals.some(a=>a.record_id===r.id&&a.status!=='pending')))}</section>`;}
function assets(){ $('content').innerHTML=IH`<div class="metrics">${metric(T('कुल संपत्तियाँ'),data.assets.length,'▦',T('आपकी सीएमडीबी'))}${metric(T('निर्भरता संबंध'),data.relations.length,'⌁',T('सेवाओं का साझा मानचित्र'))}${metric(T('प्रभावित संपत्तियाँ'),new Set(openRecords().map(r=>r.ci).filter(Boolean)).size,'◇',T('सक्रिय अभिलेखों से जुड़ी'))}${metric(T('संबद्ध अभिलेख'),data.records.filter(r=>r.ci).length,'▤',T('प्रभाव विश्लेषण के लिए'))}</div><section class="panel"><div class="panel-heading"><h3>कॉन्फ़िगरेशन आइटम</h3>${can('assets.manage')?IH('<button class="secondary" id="new-relation">＋ संबंध जोड़ें</button>'):''}</div>${data.assets.length?IH`<div class="table-scroll"><table><thead><tr><th>पहचान</th><th>संपत्ति / सेवा</th><th>प्रकार</th><th>स्वामी</th><th>स्थिति</th><th>निर्भरता</th></tr></thead><tbody>${data.assets.map(a=>`<tr><td>${esc(a.id)}</td><td class="record-title">${esc(a.name)}</td><td>${esc(assetKind(a.kind))}</td><td>${esc(a.owner)}</td><td>${badge(a.status)}</td><td>${data.relations.filter(r=>r.source===a.id).map(r=>esc(data.assets.find(x=>x.id===r.target)?.name||r.target)).join(' · ')||'—'}</td></tr>`).join('')}</tbody></table></div>`:IH('<div class="empty"><span>▦</span>संपत्ति जोड़कर अपनी सीएमडीबी बनाएँ।</div>')}</section>`; if($('new-relation')) $('new-relation').onclick=()=>editor('relation'); }
let articles;
refreshAppLabels();
function knowledge(){ $('content').innerHTML=`<div class="catalog-grid">${articles.map(([t,g,b],i)=>IH`<article class="catalog-card"><small>${g}</small><span class="catalog-icon">▥</span><h3>${t}</h3><p>${esc(b.split('\n')[0])}</p><button class="secondary" data-article="${i}">मार्गदर्शिका पढ़ें →</button></article>`).join('')}</div>`; }
function workflowOverview(){ $('content').innerHTML=IH`<div class="dashboard-grid"><section class="panel"><div class="panel-heading"><h3>अनुरोध से समाधान तक</h3><span class="badge approved">सक्रिय नियम</span></div><div class="panel-body">${[[T('१'),T('अभिलेख बनाएँ'),T('प्रकार, प्राथमिकता और संबंधित संपत्ति के साथ काम दर्ज करें।')],[T('२'),T('स्वचालित ज़िम्मेदारी'),T('प्रकाशित प्रवाह की पहली मेल खाने वाली शाखा चुनी जाती है। पहले समीक्षा टीमें और फिर कार्य टीम टिकट सँभालती हैं।')],[T('३'),T('स्वीकृति प्राप्त करें'),T('स्वीकृतियाँ क्रम से पूरी होती हैं। वर्तमान समीक्षा टीम या व्यवस्थापक कारण के साथ निर्णय देता है। परिवर्तन और खरीद में हर पथ पर स्वीकृति आवश्यक है।')],[T('४'),T('समाधान और समापन'),T('स्वीकृत काम पर कार्रवाई करें। समाधान किए बिना अभिलेख बंद नहीं हो सकता।')],[T('५'),T('इतिहास सुरक्षित रखें'),T('हर स्थिति परिवर्तन और निर्णय का कर्ता व समय ऑडिट इतिहास में दर्ज होता है।')]].map(([n,t,d])=>`<div class="workflow-step"><strong>${n} · ${t}</strong><p>${d}</p></div>`).join('')}</div></section><section class="panel"><div class="panel-body"><h3>विस्तार की नींव</h3><p class="detail-description">इस संस्करण के नियम भाष स्रोत में परिभाषित हैं। व्यवस्थापक प्रवाह संपादक से नए टिकट की टीम और स्वीकृति तय कर सकते हैं। बाहरी इंटीग्रेशन और जनरेटिव एआई अभी उपलब्ध नहीं हैं।</p><a tabindex="0" href="#catalog" class="section-link">सेवा सूची खोलें →</a></div></section></div>`; }
function impact(ci){const seen=new Set(ci?[ci]:[]);let changed=true;while(changed){changed=false;for(const r of data.relations)if(seen.has(r.target)&&!seen.has(r.source)){seen.add(r.source);changed=true;}}return data.assets.filter(a=>seen.has(a.id));}
function assetOptions(){return IH('<option value="">कोई नहीं</option>')+data.assets.map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');}
function field(name,title,options='',value='',required=false){return `<label>${title}${options?`<select name="${name}" ${required?'required':''}>${options}</select>`:`<input name="${name}" value="${esc(value)}" maxlength="200" ${required?'required':''}>`}</label>`;}
function editor(kind='incident'){
  $('editor-form').dataset.kind=kind; $('editor-title').textContent=kind==='asset'?T('संपत्ति जोड़ें'):kind==='relation'?T('निर्भरता जोड़ें'):T('अभिलेख बनाएँ');
  if(kind==='asset') $('editor-fields').innerHTML=field('id',T('विशिष्ट पहचान'),'','',true)+field('name',T('संपत्ति / सेवा नाम'),'','',true)+field('kind',T('प्रकार'),IH('<option value="सर्वर">सर्वर</option><option value="डेटाबेस">डेटाबेस</option><option value="व्यावसायिक सेवा">व्यावसायिक सेवा</option><option value="लैपटॉप">लैपटॉप</option><option value="नेटवर्क">नेटवर्क</option>'))+field('owner',T('स्वामी'),'','',true)+field('status',T('स्थिति'),IH('<option value="सक्रिय">सक्रिय</option><option value="रखरखाव">रखरखाव</option><option value="सेवानिवृत्त">सेवानिवृत्त</option>'));
  else if(kind==='relation') $('editor-fields').innerHTML=field('source',T('यह सेवा / संपत्ति'),assetOptions(),' ',true)+field('target',T('इस पर निर्भर है'),assetOptions(),'',true);
  else { $('editor-fields').innerHTML=IH`<div class="field-row">${field('kind',T('कार्य का प्रकार'),Object.entries(kinds).map(([k,v])=>`<option value="${k}" ${k===kind?'selected':''}>${v}</option>`).join(''))}${field('priority',T('प्राथमिकता'),Object.entries(priorities).map(([k,v])=>`<option value="${k}" ${k==='3'?'selected':''}>${k} · ${v}</option>`).join(''))}</div>${field('title',T('संक्षिप्त विवरण'),'','',true)}<label>विस्तृत विवरण<textarea name="description" maxlength="8000" placeholder="समस्या, प्रभाव और आवश्यक कार्रवाई लिखें…"></textarea></label><div class="field-row">${field('department',T('विभाग'),IH('<option value="सूचना प्रौद्योगिकी">सूचना प्रौद्योगिकी</option><option value="मानव संसाधन">मानव संसाधन</option><option value="सुरक्षा">सुरक्षा</option><option value="वित्त">वित्त</option><option value="ग्राहक संचालन">ग्राहक संचालन</option>'))}${field('ci',T('संबंधित संपत्ति'),assetOptions())}</div><small>परिवर्तन और खरीद अनुरोधों के लिए व्यवस्थापक की स्वीकृति आवश्यक है।</small>`; }
  if(data.admin&&!['asset','relation'].includes(kind))$('editor-fields').insertAdjacentHTML('beforeend',field('team',T('सेवा टीम'),IH('<option value="">प्रकार के अनुसार स्वचालित</option>')+(data.teams||[]).map(t=>`<option value="${esc(t.name)}">${esc(t.name)}</option>`).join('')));
  showAccessibleDialog('editor');
  void ClientExtensions.formEvent($('editor-form'),'load');
}
function showDetail(id){
  const r=data.records.find(r=>r.id===id);if(!r)return;currentId=id;const approval=data.approvals.find(a=>a.record_id===id), affected=impact(r.ci);
  $('detail-content').innerHTML=IH`<div class="dialog-heading"><div><div class="eyebrow">${kinds[r.kind]} / ${recordNumber(r)}</div><h2 id="detail-title" tabindex="-1" data-dialog-initial>${esc(r.title)}</h2></div><button class="icon-button close-detail" aria-label="बंद करें">×</button></div><div class="detail-meta"><div><small>स्थिति</small>${badge(r.status)}</div><div><small>प्राथमिकता</small>${priorities[r.priority]}</div><div><small>बनाया</small>${esc(r.creator)} · ${date(r.created)}</div><div><small>विभाग</small>${esc(r.department)}</div><div><small>सेवा टीम</small>${esc(r.team||T('कोई टीम नहीं'))}</div></div><p class="detail-description">${esc(r.description||T('विवरण नहीं दिया गया।'))}</p>${affected.length?IH`<div class="impact">संभावित प्रभाव · ${affected.map(a=>esc(a.name)).join(' ← ')}<small>सीएमडीबी की निर्भरताओं पर आधारित</small></div>`:''}${data.admin?IH`<form id="ticket-team-form"><label>टिकट की सेवा टीम<select name="team">${(data.teams||[]).map(t=>`<option value="${esc(t.name)}" ${t.name===r.team?'selected':''}>${esc(t.name)}</option>`).join('')}</select></label><button class="secondary">टीम बदलें</button><small>टीम बदलने पर पिछली टीम का टिकट प्रबंधन अधिकार समाप्त होगा।</small></form>`:''}${approvalProgress(id)}${approval?IH`<section class="panel"><div class="panel-body"><h3>स्वीकृति ${badge(approval.status)}</h3><p class="detail-description">${esc(approval.reason||T('व्यवस्थापक की समीक्षा की प्रतीक्षा है।'))}</p>${approval.status==='pending'&&can('approvals.manage')&&canManageRecord(r)?approvalDecisionForm(id):`<small>${esc(approval.reviewer)}</small>`}</div></section>`:''}${can('records.write')&&canManageRecord(r)&&r.status!=='closed'&&(!approval||approval.status==='approved')?IH`<form id="update-form"><div class="field-row">${field('status',T('स्थिति'),Object.entries(statuses).filter(([s])=>['new','in_progress','on_hold','resolved','closed'].includes(s)).map(([s,t])=>`<option value="${s}" ${s===r.status?'selected':''}>${t}</option>`).join(''))}${field('assignee',T('प्रतिनिधि'),assignmentOptions(r))}</div><button class="primary">परिवर्तन सहेजें</button></form>`:''}<h3 class="detail-description">चर्चा और कार्य टिप्पणियाँ</h3>${can('records.write')?IH('<form id="comment-form"><label>टिप्पणी<textarea name="text" required maxlength="4000"></textarea></label><button class="secondary">टिप्पणी जोड़ें</button></form>'):''}${data.comments.filter(a=>a.record_id===id).map(a=>`<div class="activity"><span class="activity-dot"></span><div><strong>${esc(a.author)}</strong><p>${esc(a.text)}</p><small>${date(a.created)}</small></div></div>`).join('')}<h3 class="detail-description">ऑडिट इतिहास</h3>${data.audit.filter(a=>a.record_id===id).map(a=>`<div class="activity"><span class="activity-dot"></span><div><p>${esc(a.action)}</p><small>${esc(a.actor)} · ${date(a.created)}</small></div></div>`).join('')}`;
  if(!$('detail').open)showAccessibleDialog('detail');else $('detail-title').focus();
  if($('update-form'))$('update-form').onsubmit=e=>saveDetail(e,`/api/records/${id}`,'PUT');
  if($('comment-form'))$('comment-form').onsubmit=e=>saveDetail(e,`/api/comments/${id}`,'POST');
  if($('ticket-team-form'))$('ticket-team-form').onsubmit=e=>saveDetail(e,`/api/records/${id}/team`,'POST');
  if($('approval-form'))$('approval-form').onsubmit=e=>saveDetail(e,`/api/approvals/${id}`,'POST',{status:e.submitter.value});
}
async function saveDetail(e,path,method,extra={}){e.preventDefault();if(submitting)return;submitting=true;try{await request(path,method,{...Object.fromEntries(new FormData(e.currentTarget)),...extra});await load();if(data.records.some(r=>r.id===currentId)){showDetail(currentId);toast(T('परिवर्तन सहेजा गया।'));}else{$('detail').close();$('main-content').focus();toast(T('टिकट अगली टीम को सौंपा गया।'));}}catch(error){toast(error.message);}finally{submitting=false;}}
document.addEventListener('click',e=>{const record=e.target.closest('[data-record]'),create=e.target.closest('[data-create]'),article=e.target.closest('[data-article]');if(record)showDetail(record.dataset.record);if(create)editor(create.dataset.create);if(e.target.closest('.close-dialog'))$('editor').close();if(e.target.closest('.close-detail'))$('detail').close();if(article){const [t,g,b]=articles[+article.dataset.article];$('detail-content').innerHTML=IH`<div class="dialog-heading"><div><div class="eyebrow">${g}</div><h2 id="detail-title" tabindex="-1" data-dialog-initial>${t}</h2></div><button class="close-detail icon-button" aria-label="बंद करें">×</button></div><p class="kb-body">${esc(b)}</p>`;showAccessibleDialog('detail');}});
$('new-record').onclick=()=>view==='users'?openUserEditor():editor(view==='assets'?'asset':kinds[view]?view:'incident');
$('editor-form').onsubmit=async e=>{e.preventDefault();if(submitting)return;submitting=true;const button=e.currentTarget.querySelector('[type=submit]');button.disabled=true;try{const values=Object.fromEntries(new FormData(e.currentTarget)),kind=e.currentTarget.dataset.kind;if(values.team==='')delete values.team;await request(kind==='asset'?'/api/assets':kind==='relation'?'/api/relations':'/api/records','POST',values);$('editor').close();await load();toast(T('सफलतापूर्वक सहेजा गया।'));}catch(error){toast(error.message);}finally{submitting=false;button.disabled=false;}};
$('editor-form').addEventListener('change',e=>{void ClientExtensions.formEvent(e.currentTarget,'change',e.target.name);});
$('login-form').onsubmit=async e=>{e.preventDefault();const f=e.currentTarget,b=f.querySelector('button');b.disabled=true;$('login-error').textContent='';try{session=await request('/login','POST',Object.fromEntries(new FormData(f)));f.elements.password.value='';displaySession();await load();$('main-content').focus();}catch(error){$('login-error').textContent=error.message;}finally{b.disabled=false;}};
$('logout').onclick=async()=>{try{await request('/logout','POST');session=await request('/session');data={records:[],assets:[],relations:[],approvals:[],comments:[],audit:[]};displaySession();}catch(error){toast(error.message);}};
$('refresh').onclick=()=>load().then(()=>toast(T('कार्यक्षेत्र अद्यतन है।'))).catch(e=>toast(e.message));
window.addEventListener('hashchange',navigate);
(async()=>{try{session=await request('/session');displaySession();navigate();if(session.authenticated)await load();}catch(error){$('login-error').textContent=error.message;}})();

I18n.onChange(async()=>{
  $('login-error').textContent='';$('toast').hidden=true;
  if(!session?.authenticated)return;
  $('sync-status').textContent=T('अद्यतन · ')+new Date().toLocaleTimeString(I18n.locale(),{hour:'2-digit',minute:'2-digit'});
  const ids=['search','kind-filter','status-filter','priority-filter','user-search','user-role-filter','user-state-filter'];
  const filters=Object.fromEntries(ids.filter(id=>$(id)).map(id=>[id,$(id).value]));
  const assignments=[...document.querySelectorAll('[data-assign-record]')].map(form=>[form.dataset.assignRecord,form.elements.assignee.value]);
  await render();for(const [id,value] of Object.entries(filters))if($(id))$(id).value=value;
  if(view==='users')filterUsers();else if($('records-table'))filterRecords();
  for(const [id,value] of assignments){const form=[...document.querySelectorAll('[data-assign-record]')].find(f=>f.dataset.assignRecord===id);if(form&&[...form.elements.assignee.options].some(o=>o.value===value))form.elements.assignee.value=value;}
});
