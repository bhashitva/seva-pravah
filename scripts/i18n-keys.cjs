const fs=require('node:fs');
const path=require('node:path');
const {babelParse,traverse}=require('../node_modules/playwright/lib/transform/babelBundle.js');
const core=require('../public/i18n-core.js');
const sources=['app','users','flows','flow-paths','flow-scripts','flow-debugger','flow-cases','i18n','extensions','developer-studio'];
function extract(){
  const keys=new Set(core.keys(fs.readFileSync('public/index.html','utf8'),true));
  for(const name of sources){const file=`public/${name}.js`,text=fs.readFileSync(file,'utf8'),ast=babelParse(text,file);
    traverse(ast,{CallExpression(p){const {callee,arguments:args}=p.node;if(['T','IH'].includes(callee.name)&&args[0]?.type==='StringLiteral')for(const key of core.keys(args[0].value,callee.name==='IH'))keys.add(key);},TaggedTemplateExpression(p){const {tag,quasi}=p.node;if(!['IH','IT'].includes(tag.name))return;const text=quasi.quasis.map((q,i)=>(i?`\uE000${i-1}\uE001`:'')+q.value.cooked).join('');for(const key of core.keys(text,tag.name==='IH'))keys.add(key);}});
  }
  for(const file of fs.readdirSync('src').filter(f=>f.endsWith('.bhash'))){const text=fs.readFileSync(path.join('src',file),'utf8');for(const match of text.matchAll(/वेबत्रुटि\([^,]+,"((?:\\.|[^"\\])*)"/g)){const value=JSON.parse('"'+match[1]+'"');for(const key of core.keys(value))keys.add(key);}}
  return [...keys].sort();
}
module.exports={extract};
if(require.main===module){fs.writeFileSync('.tooling/i18n-keys.json',JSON.stringify(extract(),null,2));console.log('UI and validation translation keys:',extract().length);}
