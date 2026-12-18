(function(root,factory){const core=factory();if(typeof module==='object'&&module.exports)module.exports=core;else root.I18nCore=core;})(globalThis,function(){
  'use strict';
  const indic=/[\u0900-\u097f]/u,slot=/\uE000(\d+)\uE001/g;
  const htmlEscape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function pattern(text){const indices=[];const key=text.trim().replace(slot,(_,i)=>{indices.push(Number(i));return `{${indices.length-1}}`;});return {key,indices};}
  function segment(text,lookup,html=false){if(!indic.test(text))return text;const {key,indices}=pattern(text);let translated=lookup(key);translated=translated.replace(/\{(\d+)\}/g,(_,i)=>`\uE000${indices[Number(i)]}\uE001`);if(html)translated=htmlEscape(translated);return text.slice(0,text.length-text.trimStart().length)+translated+text.slice(text.trimEnd().length);}
  function html(text,lookup){return text.split(/(<(?:[^>"']|"[^"]*"|'[^']*')*>)/g).map(part=>part.startsWith('<')?part.replace(/\b(aria-label|aria-description|placeholder|title|alt)=("([^"]*)"|'([^']*)')/gi,(_,name,quote,double,single)=>`${name}=${quote[0]}${segment(double??single,lookup,true)}${quote[0]}`):segment(part,lookup,true)).join('');}
  function template(strings,values,lookup,isHtml){const source=typeof strings==='string'?strings:strings.reduce((all,s,i)=>all+(i?`\uE000${i-1}\uE001`:'')+s,'');const localized=isHtml?html(source,lookup):segment(source,lookup);return localized.replace(slot,(_,i)=>String(values[Number(i)]));}
  function keys(text,isHtml=false){const found=new Set();const collect=key=>{found.add(key);return key;};if(isHtml)html(text,collect);else segment(text,collect);return [...found];}
  return {htmlEscape,pattern,segment,html,template,keys};
});
