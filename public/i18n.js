'use strict';
(function(){
  const languages=[['hi','हिन्दी'],['en','English'],['bn','বাংলা'],['mr','मराठी'],['gu','ગુજરાતી'],['or','ଓଡ଼ିଆ'],['ta','தமிழ்'],['te','తెలుగు'],['ml','മലയാളം'],['kn','ಕನ್ನಡ']];
  const codes=new Set(languages.map(([code])=>code)),storageKey='seva-pravah.language',listeners=[],staticText=[],staticAttributes=[];
  let language='hi',storageAvailable=true;
  try{const saved=localStorage.getItem(storageKey);if(codes.has(saved))language=saved;}catch{storageAvailable=false;}
  const catalogs=typeof I18N_CATALOGS==='object'?I18N_CATALOGS:{};
  if(language!=='hi'&&!catalogs[language])language='hi';
  function lookup(key){return language==='hi'?key:(catalogs[language]?.[key]||catalogs.en?.[key]||key);}
  window.T=text=>I18nCore.segment(String(text),lookup);
  window.IT=(strings,...values)=>I18nCore.template(strings,values,lookup,false);
  window.IH=(strings,...values)=>I18nCore.template(strings,values,lookup,true);
  function applyStatic(){for(const [node,source] of staticText)if(node.isConnected)node.nodeValue=T(source);for(const [node,name,source] of staticAttributes)if(node.isConnected)node.setAttribute(name,T(source));document.documentElement.lang=language;document.documentElement.dataset.language=language;document.querySelectorAll('[data-language-select]').forEach(select=>select.value=language);document.querySelectorAll('[data-language-label]').forEach(label=>label.textContent=T('भाषा'));}
  async function setLanguage(code){if(!codes.has(code)||!catalogs[code]&&code!=='hi')return false;language=code;try{localStorage.setItem(storageKey,code);storageAvailable=true;}catch{storageAvailable=false;}
    for(const control of document.querySelectorAll('input,select,textarea'))if(control.setCustomValidity)control.setCustomValidity('');
    for(const listener of listeners)await listener();applyStatic();document.dispatchEvent(new CustomEvent('seva:languagechange',{detail:{language}}));return true;
  }
  window.I18n={get language(){return language;},get storageAvailable(){return storageAvailable;},languages,storageKey,onChange:fn=>listeners.push(fn),setLanguage,locale:()=>language==='hi'?'hi-IN-u-nu-deva':language+'-IN',
    error(message){if(language==='hi')return message;if(Object.hasOwn(catalogs[language]||{},message.trim()))return T(message);for(const [key,value] of Object.entries(catalogs[language]||{}))if(key.endsWith(':')&&message.startsWith(key))return value+' '+message.slice(key.length).trim();return '';}};
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);let node;
  while((node=walker.nextNode()))if(!node.parentElement.closest('script,style,[data-i18n-skip]')&&/[\u0900-\u097f]/u.test(node.nodeValue))staticText.push([node,node.nodeValue]);
  for(const element of document.querySelectorAll('[aria-label],[aria-description],[placeholder],[title],[alt]'))for(const name of ['aria-label','aria-description','placeholder','title','alt']){const text=element.getAttribute(name);if(text&&/[\u0900-\u097f]/u.test(text))staticAttributes.push([element,name,text]);}
  for(const select of document.querySelectorAll('[data-language-select]')){for(const [code,name] of languages){const option=document.createElement('option');option.value=code;option.textContent=name;option.lang=code;option.disabled=code!=='hi'&&!catalogs[code];select.append(option);}select.value=language;select.addEventListener('change',async()=>{select.disabled=true;try{await setLanguage(select.value);}finally{select.disabled=false;select.focus();}});}
  applyStatic();document.documentElement.removeAttribute('data-i18n-pending');
  document.addEventListener('input',event=>{if(event.target.setCustomValidity)event.target.setCustomValidity('');});
  document.addEventListener('change',event=>{if(event.target.setCustomValidity)event.target.setCustomValidity('');});
  document.addEventListener('invalid',event=>{const control=event.target;if(control.validity.valueMissing)control.setCustomValidity(T('कृपया यह क्षेत्र भरें।'));else if(control.validity.tooShort)control.setCustomValidity(IT`कम से कम ${control.minLength} अक्षर लिखें।`);else if(control.validity.typeMismatch||control.validity.badInput||control.validity.patternMismatch)control.setCustomValidity(T('कृपया मान्य मान दें।'));},true);
})();
