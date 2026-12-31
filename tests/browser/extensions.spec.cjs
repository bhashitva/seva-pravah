const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const {login,api}=require('./helpers.cjs');
test.beforeEach(async({page})=>{page.on('pageerror',e=>{throw e;});});
test.setTimeout(90000);
async function post(page,path,body){const response=await api(page,'/api/extensions/'+path,'POST',body);expect(response.status(),await response.text()).toBe(200);return response.json();}
async function publish(page,source,values={}){const r=await post(page,'rules',{name:'Browser rule',target:'client',table:'records',operation:'create',timing:'before',mode:'sync',source,...values});await post(page,`rules/${r.id}/publish`,{revision:r.revision});return r;}
async function scan(page){const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa']).analyze();expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);}
test('developer studio exposes typed schemas, accessible authoring and resumable server debug',async({page})=>{
 await login(page,'studio-admin','extensions');await expect(page.getByRole('button',{name:'नया नियम',exact:true})).toBeVisible();await scan(page);
 await page.getByRole('button',{name:'नया नियम',exact:true}).click();const dialog=page.locator('#extension-rule-dialog');await expect(dialog).toBeVisible();await expect(page.locator('#extension-rule-title')).toBeFocused();
 for(const field of await dialog.locator('input,select,textarea').all())await expect(field).toHaveAccessibleName(/\S/);
 await dialog.getByLabel('नाम',{exact:true}).fill('UI authored Vedic rule');await dialog.getByLabel('वैदिक स्रोत').fill('वद("UI validation");');await dialog.getByRole('button',{name:'स्रोत जाँचें'}).click();await expect(page.locator('#extension-rule-error')).toHaveText('स्रोत मान्य है।');await scan(page);
 await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(page.getByRole('button',{name:'नया नियम',exact:true})).toBeFocused();
 await page.getByRole('button',{name:'तालिकाएँ और स्तंभ',exact:true}).click();await page.getByRole('button',{name:'नई तालिका',exact:true}).click();const schema=page.locator('#extension-schema-dialog');await schema.getByLabel('तकनीकी नाम').fill('u_browser');await schema.getByLabel('नाम',{exact:true}).fill('Browser table');await schema.getByRole('button',{name:'सहेजें',exact:true}).click();await expect(schema).toBeHidden();
 await page.getByRole('button',{name:'स्तंभ जोड़ें'}).click();await schema.getByRole('combobox',{name:'तालिका',exact:true}).selectOption('u_browser');await schema.getByLabel('तकनीकी नाम').fill('u_count');await schema.getByLabel('नाम',{exact:true}).fill('Count');await schema.getByRole('combobox',{name:'प्रकार',exact:true}).selectOption('integer');await schema.getByRole('button',{name:'सहेजें',exact:true}).click();await expect(schema).toBeHidden();
 await page.getByRole('button',{name:'डेटा संचालन',exact:true}).click();const data=page.locator('#studio-data-form');await data.getByRole('combobox',{name:'तालिका',exact:true}).selectOption('u_browser');await data.getByRole('combobox',{name:'कार्रवाई',exact:true}).selectOption('insert');await data.getByLabel('मान (JSON)').fill('[["u_count",4]]');await data.getByRole('button',{name:'चलाएँ',exact:true}).click();await expect(page.locator('#studio-output')).toContainText('"u_count": 4');
 await page.getByRole('group',{name:'विकास केंद्र',exact:true}).getByRole('button',{name:'डिबगर',exact:true}).click();const debug=page.locator('#studio-debug-form');await debug.getByRole('combobox',{name:'तालिका',exact:true}).selectOption('u_browser');await debug.getByLabel('वैदिक स्रोत').fill('मान अंक = १;\nजोड़ो("u_browser", [["u_count", ९९]]);\nवद(अंक);');await debug.getByRole('button',{name:'डिबग शुरू करें'}).click();await expect(page.locator('#debug-state')).toContainText('"state": "paused"');
 await debug.getByRole('button',{name:'अगली पंक्ति',exact:true}).click();await expect(page.locator('#debug-state')).toContainText('"steps":');await debug.getByRole('button',{name:'जारी रखें'}).click();await expect(page.locator('#debug-state')).toContainText('"state": "completed"');
 expect((await post(page,'data',{op:'query',args:['u_browser',[['u_count','=',99]]]})).value).toEqual([]);await scan(page);
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1);expect(overflow).toBe(false);
});
test('client Vedic runs in a worker, stages CRUD, patches input, and supports real client debugging',async({page})=>{
 await login(page,'studio-admin','extensions');
 const r=await publish(page,'यदि (वर्तमान.title == "Client Vedic ticket") {\n वर्तमान.priority = "1";\n जोड़ो("u_browser", [["u_count", ११]]);\n}');
 try{
  await page.locator('#navigation a[href="#incident"]').click();await page.getByRole('button',{name:'＋ नया अभिलेख'}).click();const form=page.locator('#editor-form');await form.getByLabel('संक्षिप्त विवरण').fill('Client Vedic ticket');await form.getByRole('button',{name:'सहेजें →'}).click();await expect(page.locator('#editor')).toBeHidden();
  const data=await (await api(page,'/api/data')).json();expect(data.records.find(r=>r.title==='Client Vedic ticket').priority).toBe('1');expect((await post(page,'data',{op:'query',args:['u_browser',[['u_count','=',11]]]})).value).toHaveLength(1);
 }finally{await post(page,`rules/${r.id}/pause`,{});}
 await page.locator('#navigation a[href="#extensions"]').click();await page.getByRole('group',{name:'विकास केंद्र',exact:true}).getByRole('button',{name:'डिबगर',exact:true}).click();const form=page.locator('#studio-debug-form');await form.getByRole('combobox',{name:'प्रकार',exact:true}).selectOption('client');await form.getByRole('combobox',{name:'तालिका',exact:true}).selectOption('u_browser');await form.getByLabel('वैदिक स्रोत').fill('मान क = २;\nजोड़ो("u_browser", [["u_count", ६६]]);\nवद(क);');await form.getByRole('button',{name:'डिबग शुरू करें'}).click();await expect(page.locator('#debug-state')).toContainText('"state": "paused"');await form.getByRole('button',{name:'अगली पंक्ति',exact:true}).click();await expect(page.locator('#debug-state')).toContainText('"steps":');await form.getByRole('button',{name:'जारी रखें'}).click();await expect(page.locator('#debug-state')).toContainText('"state": "completed"');expect((await post(page,'data',{op:'query',args:['u_browser',[['u_count','=',66]]]})).value).toEqual([]);
});
test('regular users cannot author scripts, inspect protected data, or escape ticket scope',async({page})=>{
 await login(page,'studio-user');await expect(page.locator('#navigation a[href="#extensions"]')).toHaveCount(0);
 expect((await api(page,'/api/extensions/schema')).status()).toBe(403);
 expect((await api(page,'/api/extensions/rules','POST',{name:'Unauthorized'})).status()).toBe(403);
 expect((await api(page,'/api/extensions/data','POST',{op:'query',args:['users',[]]})).status()).toBe(403);
 expect((await post(page,'data',{op:'query',args:['records',[]]})).value).toEqual([]);
});
