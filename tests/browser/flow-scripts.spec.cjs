const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const {login,api,record,prepareFlowCase}=require('./helpers.cjs');
test.setTimeout(90000);
async function post(page,path,body,status=200){if(/^\/api\/flows\/[^/]+\/publish$/.test(path))await prepareFlowCase(page,path.split('/')[3]);const r=await api(page,path,'POST',body);expect(r.status(),await r.text()).toBe(status);return r.status()===204?null:r.json();}
async function schema(page){
 for(const [path,body] of [['tables',{name:'u_workflow_browser',label:'Workflow browser log',access:'owner'}],['columns',{table:'u_workflow_browser',name:'u_name',type:'text'}]]){
  const r=await api(page,'/api/extensions/'+path,'POST',body);expect([200,409]).toContain(r.status());
 }
}
async function pause(page,id){const c=await (await api(page,'/api/flows')).json();const f=c.flows.find(f=>f.id===id);if(f?.active==='1')await post(page,`/api/flows/${id}/pause`,{revision:f.revision});}
const source=name=>`जोड़ो("u_workflow_browser", [["u_name", "${name}"]]);`;

test('flow editor authors, orders, validates and versions accessible Vedic steps',async({page})=>{
 await login(page,'script-flow-admin','workflows');await schema(page);await page.getByRole('button',{name:'＋ नया प्रवाह',exact:true}).click();
 const dialog=page.locator('#flow-dialog');await dialog.getByLabel('प्रवाह का नाम',{exact:true}).fill('वैदिक संपादक परीक्षण');await dialog.getByRole('combobox',{name:'टिकट का प्रकार',exact:true}).selectOption('customer');await dialog.getByRole('combobox',{name:'स्वीकृति चरण',exact:true}).selectOption('yes');
 const main=dialog.locator('[data-path="0"]');await main.getByRole('button',{name:'＋ वैदिक चरण जोड़ें',exact:true}).click();let first=main.locator('[data-script-index="0"]');await first.getByLabel('वैदिक चरण १ का नाम',{exact:true}).fill('दूसरा प्रारंभ');await first.getByRole('textbox',{name:'वैदिक स्रोत',exact:true}).fill('मान = ;');await first.getByRole('button',{name:'स्रोत जाँचें',exact:true}).click();await expect(first.locator('[data-script-result]')).toContainText('error');
 await first.getByRole('textbox',{name:'वैदिक स्रोत',exact:true}).fill(source('start'));await first.getByRole('button',{name:'स्रोत जाँचें',exact:true}).click();await expect(first.locator('[data-script-result]')).toHaveText('स्रोत मान्य है।');
 await main.getByRole('button',{name:'＋ वैदिक चरण जोड़ें',exact:true}).click();let second=main.locator('[data-script-index="1"]');await second.getByLabel('वैदिक चरण २ का नाम',{exact:true}).fill('प्रारंभ लेखा');await second.getByRole('textbox',{name:'वैदिक स्रोत',exact:true}).fill(source('first'));await second.getByRole('button',{name:'चरण ऊपर करें',exact:true}).click();await expect(main.locator('[data-script-index="0"] input')).toHaveValue('प्रारंभ लेखा');await main.locator('[data-script-index="1"]').getByRole('button',{name:'चरण हटाएँ',exact:true}).click();
 await main.getByRole('button',{name:'＋ वैदिक चरण जोड़ें',exact:true}).click();second=main.locator('[data-script-index="1"]');await second.getByLabel('वैदिक चरण २ का नाम',{exact:true}).fill('स्वीकृति लेखा');await second.getByRole('combobox',{name:'निष्पादन स्थान',exact:true}).selectOption('1');await second.getByRole('combobox',{name:'निष्पादन',exact:true}).selectOption('async');await second.getByRole('textbox',{name:'वैदिक स्रोत',exact:true}).fill(source('after'));
 await dialog.getByRole('button',{name:'＋ शर्त वाली शाखा जोड़ें',exact:true}).click();const branch=dialog.locator('[data-path="1"]');await branch.getByRole('button',{name:'＋ वैदिक चरण जोड़ें',exact:true}).click();await branch.locator('[data-script-field="name"]').fill('शाखा लेखा');await branch.locator('[data-script-field="source"]').fill(source('branch'));
 await expect(dialog.locator('#flow-preview')).toContainText('प्रारंभ लेखा');await expect(dialog.locator('#flow-preview')).toContainText('स्वीकृति १ के बाद');await expect(dialog.locator('#flow-preview')).toContainText('शाखा लेखा');
 for(const field of await dialog.locator('input,select,textarea').all())await expect(field).toHaveAccessibleName(/\S/);
 const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();expect(axe.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await dialog.getByRole('button',{name:'प्रारूप सहेजें',exact:true}).click();await expect(dialog).toBeHidden();const card=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:'वैदिक संपादक परीक्षण',exact:true})});const id=await card.getAttribute('data-flow');
 try{
  await prepareFlowCase(page,await card.getAttribute('data-flow'));await card.getByRole('button',{name:'प्रकाशित करें',exact:true}).click();await expect(card).toContainText('सक्रिय · संस्करण १');await page.reload();await card.getByRole('button',{name:'संपादित करें',exact:true}).click();await expect(main.locator('[data-script-index]')).toHaveCount(2);await expect(main.locator('[data-script-index="1"] [data-script-field="mode"]')).toHaveValue('async');await expect(branch.locator('[data-script-field="source"]')).toHaveValue(source('branch'));await page.keyboard.press('Escape');
 }finally{await pause(page,id);}
});

test('published workflow scripts execute with scoped actors and visible durable progress',async({page,browser},info)=>{
 await login(page,'script-flow-admin','workflows');await schema(page);
 const model={name:'वैदिक निष्पादन परीक्षण',kind:'customer',priority:'4',team:'सेवा डेस्क',approval:'yes',steps:[{name:'समीक्षा',team:''}],branches:[],scripts:[{name:'प्रारंभ लेखा',after_step:'0',mode:'sync',source:source('user start')},{name:'स्वीकृति लेखा',after_step:'1',mode:'async',source:source('admin finish')}]};
 const flow=await post(page,'/api/flows',model);let c=await (await api(page,'/api/flows')).json();let f=c.flows.find(f=>f.id===flow.id);await post(page,`/api/flows/${flow.id}/publish`,{revision:f.revision});
 const context=await browser.newContext({baseURL:new URL(page.url()).origin,viewport:page.viewportSize(),locale:'hi-IN',isMobile:!!info.project.use.isMobile,hasTouch:!!info.project.use.hasTouch,userAgent:info.project.use.userAgent});const user=await context.newPage();
 try{
  await login(user,'script-flow-user','customer');await user.getByRole('button',{name:'＋ नया अभिलेख'}).click();const editor=user.locator('#editor-form');await editor.getByLabel('संक्षिप्त विवरण').fill('वैदिक टिकट प्रगति');await editor.getByRole('combobox',{name:'प्राथमिकता',exact:true}).selectOption('4');await editor.getByRole('button',{name:'सहेजें →'}).click();await expect(user.locator('#editor')).toBeHidden();const ticket=await record(user,'वैदिक टिकट प्रगति');
  await user.locator(`[data-record="${ticket.id}"]`).click();await expect(user.locator('#detail')).toContainText('प्रारंभ लेखा');await expect(user.locator('#detail')).toContainText('पूरा हुआ');await expect(user.locator('#detail')).toContainText('क्रम की प्रतीक्षा');
  expect((await api(user,'/api/flows')).status()).toBe(403);expect((await api(user,`/api/approvals/${ticket.id}`,'POST',{status:'approved',reason:'unauthorized',step:'1'})).status()).toBe(403);
  await post(page,`/api/approvals/${ticket.id}`,{status:'approved',reason:'जाँच पूरी',step:'1'},204);
  await expect.poll(async()=>{const r=await (await api(user,'/api/records/'+ticket.id)).json();return r.script_steps.map(s=>s.state);},{timeout:20000}).toEqual(['succeeded','succeeded']);
  const visible=await post(user,'/api/extensions/data',{op:'query',args:['u_workflow_browser',[['u_name','=','admin finish']]]});expect(visible.value).toEqual([]);
  await user.reload();await user.locator(`[data-record="${ticket.id}"]`).click();await expect(user.locator('#detail')).toContainText('स्वीकृति लेखा');await expect(user.locator('#detail')).not.toContainText('क्रम की प्रतीक्षा');
 }finally{await context.close();await pause(page,flow.id);}
});
