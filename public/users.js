'use strict';
function refreshUsersLabels(){userPermissions={
  'records.write': [T('अभिलेख प्रबंधन'), T('अपने टिकट बनाएँ और टिप्पणियाँ जोड़ें; सेवा भूमिकाएँ अपनी टीम के टिकट अद्यतन कर सकती हैं।')],
  'approvals.manage': [T('स्वीकृति निर्णय'), T('परिवर्तन और खरीद अनुरोध स्वीकृत या अस्वीकार करें।')],
  'assets.manage': [T('संपत्ति प्रबंधन'), T('सीएमडीबी संपत्तियाँ और निर्भरता संबंध जोड़ें।')],
  'users.manage': [T('उपयोगकर्ता प्रशासन'), T('खाते, भूमिकाएँ, अनुमतियाँ और कूटशब्द सँभालें। केवल व्यवस्थापक।')]
};
userRoles={
  viewer: {name:T('सामान्य उपयोगकर्ता'), permissions:['records.write']},
  agent: {name:T('सेवा प्रतिनिधि'), permissions:['records.write']},
  approver: {name:T('स्वीकृतिदाता'), permissions:['records.write','approvals.manage']},
  asset_manager: {name:T('संपत्ति प्रबंधक'), permissions:['records.write','assets.manage']},
  admin: {name:T('व्यवस्थापक'), permissions:Object.keys(userPermissions)}
};}
I18n.onChange(refreshUsersLabels);

let userPermissions;
let userRoles;
refreshUsersLabels();
let userData={users:[],audit:[],teams:[]};
function can(permission) { return (data.permissions || []).includes(permission); }
async function usersPage() {
  if(!can('users.manage')) { $('content').innerHTML=IH('<section class="panel"><p class="empty">उपयोगकर्ता प्रबंधन की अनुमति नहीं है।</p></section>'); return; }
  $('content').innerHTML=IH('<section class="panel"><p class="empty" role="status">उपयोगकर्ता लोड हो रहे हैं…</p></section>');
  try {
    const result=await request('/api/users');
    if(view!=='users') return;
    userData=result;
    data.teams=result.teams;
    $('content').innerHTML=IH`<div class="metrics">${metric(T('कुल खाते'),result.users.length,'♙',T('संगठन के उपयोगकर्ता'))}${metric(T('सक्रिय खाते'),result.users.filter(u=>u.active).length,'✓',T('प्रवेश की अनुमति'))}${metric(T('व्यवस्थापक'),result.users.filter(u=>u.active&&u.role==='admin').length,'◇',T('सक्रिय व्यवस्थापक'))}${metric(T('निष्क्रिय खाते'),result.users.filter(u=>!u.active).length,'◌',T('प्रवेश बंद है'))}</div><section class="panel"><div class="panel-heading"><div><h3>उपयोगकर्ता और पहुँच</h3><p>सामान्य उपयोगकर्ता अपने टिकट देखेंगे। सेवा भूमिकाएँ अपनी टीम के टिकट भी सँभालेंगी। व्यवस्थापक सभी टिकट देख सकते हैं।</p></div><button id="create-team" class="secondary">＋ नई टीम</button></div><div class="toolbar"><input id="user-search" class="search" type="search" aria-label="उपयोगकर्ता खोजें" placeholder="नाम या उपयोगकर्ता नाम खोजें…"><select id="user-role-filter" aria-label="भूमिका से छाँटें"><option value="">सभी भूमिकाएँ</option>${Object.entries(userRoles).map(([k,v])=>`<option value="${k}">${v.name}</option>`).join('')}</select><select id="user-state-filter" aria-label="खाते की स्थिति"><option value="">सभी खाते</option><option value="active">सक्रिय</option><option value="inactive">निष्क्रिय</option></select></div><div id="users-table"></div></section><section class="panel"><div class="panel-heading"><h3>खाता गतिविधि इतिहास</h3><small>नवीनतम २०० बदलाव</small></div><div class="panel-body">${result.audit.map(a=>`<div class="activity"><span class="activity-dot"></span><div><p><strong>${esc(a.target)}</strong> · ${esc(a.action)}</p><small>${esc(a.actor)} · ${date(a.created)}</small></div></div>`).join('')||IH('<p class="empty">खातों के बदलाव यहाँ दिखाई देंगे।</p>')}</div></section>`;
    filterUsers();
    $('create-team').onclick=()=>{$('team-form').reset();$('team-form-error').textContent='';showAccessibleDialog('team-dialog');};
    $('user-search').oninput=filterUsers;
    $('user-role-filter').onchange=filterUsers;
    $('user-state-filter').onchange=filterUsers;
  } catch(error) { if(view==='users') { $('content').replaceChildren(); const p=document.createElement('p'); p.className='error'; p.textContent=error.message; $('content').append(p); } }
}
function filterUsers() {
  const q=$('user-search').value.toLocaleLowerCase(), role=$('user-role-filter').value, state=$('user-state-filter').value;
  const users=userData.users.filter(u=>(!role||u.role===role)&&(!state||(state==='active')===u.active)&&[u.username,u.display_name,u.team||''].some(v=>v.toLocaleLowerCase().includes(q)));
  $('users-table').innerHTML=users.length?IH`<div class="table-scroll"><table><thead><tr><th>उपयोगकर्ता</th><th>भूमिका</th><th>टीम</th><th>अनुमतियाँ</th><th>स्थिति</th><th>प्रबंधन</th></tr></thead><tbody>${users.map(u=>IH`<tr><td><strong class="record-title">${esc(u.display_name)}</strong><small>${esc(u.username)}${u.username===session.user?T(' · आप'):''}</small></td><td>${userRoles[u.role]?.name||esc(u.role)}</td><td>${esc(u.team||T('कोई टीम नहीं'))}</td><td class="user-permission-list">${u.permissions.map(p=>`<span class="badge">${esc(userPermissions[p]?.[0]||p)}</span>`).join(' ')||IH('<small>केवल पढ़ना</small>')}</td><td><span class="badge ${u.active?'approved':'rejected'}">${u.active?T('सक्रिय'):T('निष्क्रिय')}</span></td><td><div class="user-actions"><button class="secondary" data-user-edit="${esc(u.username)}">संपादित करें</button><button class="text-button" data-user-password="${esc(u.username)}">कूटशब्द बदलें</button></div></td></tr>`).join('')}</tbody></table></div>`:IH('<p class="empty">इस खोज के लिए कोई उपयोगकर्ता नहीं मिला।</p>');
}
function permissionFields(role, permissions) {
  return Object.entries(userPermissions).map(([key,[name,description]])=>`<label class="permission-choice"><input type="checkbox" name="permission" value="${key}" ${permissions.includes(key)?'checked':''} ${role==='admin'||key==='users.manage'?'disabled':''}><span><strong>${name}</strong><small>${description}</small></span></label>`).join('');
}
function openUserEditor(username) {
  const existing=username?userData.users.find(u=>u.username===username):null;
  if(username&&!existing) return;
  const user=existing||{username:'',display_name:'',role:'viewer',active:true,team:'',permissions:userRoles.viewer.permissions};
  $('user-form').dataset.username=existing?user.username:'';
  $('user-dialog-title').textContent=existing?T('उपयोगकर्ता संपादित करें'):T('नया उपयोगकर्ता बनाएँ');
  $('user-form-error').textContent='';
  $('user-fields').innerHTML=IH`<div class="field-row"><label>उपयोगकर्ता नाम<input name="username" autocomplete="off" maxlength="64" value="${esc(user.username)}" required ${existing?'readonly':''}></label><label>पूरा नाम<input name="display_name" maxlength="120" value="${esc(user.display_name)}" required></label></div>${!existing?IH('<label>प्रारंभिक कूटशब्द<input name="password" type="password" autocomplete="new-password" minlength="12" maxlength="1024" required><small>कम से कम १२ अक्षर। कूटशब्द सुरक्षित माध्यम से उपयोगकर्ता को दें।</small></label>'):''}<div class="field-row"><label>भूमिका<select name="role">${Object.entries(userRoles).map(([key,value])=>`<option value="${key}" ${user.role===key?'selected':''}>${value.name}</option>`).join('')}</select></label><label>खाते की स्थिति<select name="active"><option value="true" ${user.active?'selected':''}>सक्रिय</option><option value="false" ${!user.active?'selected':''}>निष्क्रिय</option></select></label></div><label>सेवा टीम<select name="team"><option value="">कोई टीम नहीं</option>${(userData.teams||[]).map(t=>`<option value="${esc(t.name)}" ${user.team===t.name?'selected':''}>${esc(t.name)}</option>`).join('')}</select><small>टीम की पहुँच केवल सेवा भूमिकाओं को मिलती है। टीम न होने पर केवल अपने टिकट दिखेंगे।</small></label><fieldset class="permissions-fieldset"><legend>अनुमतियाँ</legend><p>भूमिका चुनने पर मानक अनुमतियाँ लागू होंगी। आवश्यकता के अनुसार विकल्प बदलें। हर अनुमति पर टिकट के स्वामित्व और टीम की जाँच भी लागू होती है।</p><div id="user-permissions">${permissionFields(user.role,user.permissions)}</div></fieldset><small class="account-change-note">खाता बदलने पर इस उपयोगकर्ता के सभी सत्र समाप्त होंगे। निष्क्रिय खाते प्रवेश नहीं कर सकते। अपना व्यवस्थापक अधिकार नहीं हटा सकते।</small>`;
  $('user-form').elements.role.onchange=e=>{const role=e.target.value;$('user-permissions').innerHTML=permissionFields(role,userRoles[role].permissions);};
  showAccessibleDialog('user-dialog');
}
function openUserPassword(username) {
  $('password-form').dataset.username=username;
  $('password-form').reset(); $('password-form-error').textContent='';
  $('password-target').textContent=username;
  showAccessibleDialog('password-dialog');
}
async function userSessionChanged(username) {
  if(username===session.user) {
    session=await request('/session');
    displaySession();
    toast(T('खाता बदला गया। नए कूटशब्द या अनुमतियों के साथ फिर प्रवेश करें।'));
  } else { await usersPage(); toast(T('उपयोगकर्ता सहेजा गया।')); }
}
document.addEventListener('click',e=>{
  const edit=e.target.closest('[data-user-edit]'), password=e.target.closest('[data-user-password]');
  if(edit) openUserEditor(edit.dataset.userEdit);
  if(password) openUserPassword(password.dataset.userPassword);
  if(e.target.closest('[data-close-user-dialog]')) $(e.target.closest('[data-close-user-dialog]').dataset.closeUserDialog).close();
});
document.addEventListener('DOMContentLoaded',()=>{
  $('user-form').onsubmit=async e=>{
    e.preventDefault(); const form=e.currentTarget, button=form.querySelector('[type=submit]');
    if(button.disabled) return; button.disabled=true; $('user-form-error').textContent='';
    const fields=new FormData(form), username=form.dataset.username;
    const values={username:fields.get('username'),display_name:fields.get('display_name'),role:fields.get('role'),team:fields.get('team'),active:fields.get('active')==='true',permissions:fields.get('role')==='admin'?Object.keys(userPermissions):fields.getAll('permission')};
    if(!username) values.password=fields.get('password');
    try { await request(username?`/api/users/${encodeURIComponent(username)}`:'/api/users',username?'PUT':'POST',values); form.reset(); $('user-fields').replaceChildren(); $('user-dialog').close(); await userSessionChanged(username||values.username); }
    catch(error) { $('user-form-error').textContent=error.message; }
    finally { button.disabled=false; }
  };
  $('password-form').onsubmit=async e=>{
    e.preventDefault(); const form=e.currentTarget, button=form.querySelector('[type=submit]');
    if(button.disabled) return; button.disabled=true; $('password-form-error').textContent='';
    if(form.elements.password.value!==form.elements.confirm_password.value) { $('password-form-error').textContent=T('दोनों कूटशब्द समान होने चाहिए।'); button.disabled=false; return; }
    try { await request(`/api/users/${encodeURIComponent(form.dataset.username)}/password`,'POST',{password:form.elements.password.value}); form.reset(); $('password-dialog').close(); await userSessionChanged(form.dataset.username); }
    catch(error) { form.reset(); $('password-form-error').textContent=error.message; }
    finally { button.disabled=false; }
  };
  $('team-form').onsubmit=async e=>{
    e.preventDefault(); const form=e.currentTarget,button=form.querySelector('[type=submit]');
    if(button.disabled)return;button.disabled=true;$('team-form-error').textContent='';
    try {await request('/api/teams','POST',{name:form.elements.name.value});$('team-dialog').close();await usersPage();toast(T('नई टीम बनाई गई।'));}
    catch(error){$('team-form-error').textContent=error.message;}finally{button.disabled=false;}
  };
  $('user-dialog').addEventListener('close',()=>{const p=$('user-form').elements.password;if(p)p.value='';});
  $('password-dialog').addEventListener('close',()=>$('password-form').reset());
});
