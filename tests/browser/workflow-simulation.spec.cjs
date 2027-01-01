const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const {login,api}=require('./helpers.cjs');
test.setTimeout(90000);

test('entire draft workflow routes a sample, simulates approvals and background scripts without publishing',async({page})=>{
 await login(page,'script-flow-admin','workflows');const before=await (await api(page,'/api/flows')).json();
 expect([200,409]).toContain((await api(page,'/api/extensions/columns','POST',{table:'records',name:'u_sim_ui',type:'integer',default:0})).status());
 await page.getByRole('button',{name:'＋ नया प्रवाह',exact:true}).click();const editor=page.locator('#flow-dialog');
 await editor.getByLabel('प्रवाह का नाम',{exact:true}).fill('Whole workflow browser draft');
 await editor.getByRole('button',{name:'＋ शर्त वाली शाखा जोड़ें',exact:true}).click();const branch=editor.locator('[data-path="1"]');
 await branch.getByLabel('शाखा १ का नाम',{exact:true}).fill('Urgent simulation');
 await branch.getByRole('button',{name:'＋ स्वीकृति चरण जोड़ें',exact:true}).click();await branch.getByRole('button',{name:'＋ स्वीकृति चरण जोड़ें',exact:true}).click();
 const scripts=[['Creation sample','0','sync','मान संख्या = ७;\nबदलो("records", [["id", "=", वर्तमान.id]], [["u_sim_ui", संख्या]]);\nवद(संख्या);'],['Approval sample','1','sync','यदि (वर्तमान.u_sim_ui != ७) { रद्द("Missing earlier sample value"); }'],['Background sample','2','async','वद("background sample");']];
 for(const _ of scripts)await branch.getByRole('button',{name:'＋ वैदिक चरण जोड़ें',exact:true}).click();
 for(let i=scripts.length-1;i>=0;i--){
  const row=branch.locator(`[data-script-index="${i}"]`),[name,boundary,mode,source]=scripts[i];
  await row.locator('[data-script-field="name"]').fill(name);await row.locator('[data-script-field="mode"]').selectOption(mode);await row.getByRole('textbox',{name:'वैदिक स्रोत',exact:true}).fill(source);await row.locator('[data-script-field="after_step"]').selectOption(boundary);
 }
 const trigger=editor.getByRole('button',{name:'पूरे प्रवाह का परीक्षण',exact:true});await trigger.click();const dialog=page.locator('#flow-debug-dialog'),state=dialog.locator('#flow-debug-state');
 await expect(dialog.locator('h2')).toBeFocused();await dialog.getByRole('textbox',{name:'नमूना टिकट (JSON)',exact:true}).fill(JSON.stringify({priority:'1',title:'Whole workflow sample'}));
 await dialog.getByRole('button',{name:'डिबग शुरू करें',exact:true}).click();await expect(state).toContainText('"state": "paused"');await expect(dialog.locator('#flow-sim-timeline')).toContainText('Urgent simulation');
 await dialog.getByRole('button',{name:'अगली पंक्ति',exact:true}).click();await expect(state).toContainText('"संख्या": 7');
 await dialog.getByRole('button',{name:'जारी रखें',exact:true}).click();await expect(state).toContainText('"state": "approval"');await expect(state).toContainText('"u_sim_ui": 7');
 const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();expect(axe.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))).toEqual([]);expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
 await dialog.getByRole('button',{name:'स्वीकृत करें',exact:true}).click();await expect(state).toContainText('"state": "paused"');await dialog.getByRole('button',{name:'जारी रखें',exact:true}).click();await expect(state).toContainText('"state": "approval"');
 await dialog.getByRole('button',{name:'स्वीकृत करें',exact:true}).click();await expect(state).toContainText('"state": "background"');await dialog.getByRole('button',{name:'पृष्ठभूमि चरण चलाएँ',exact:true}).click();await expect(state).toContainText('"state": "paused"');await dialog.getByRole('button',{name:'जारी रखें',exact:true}).click();await expect(state).toContainText('"outcome": "passed"');await expect(state).toContainText('"state": "completed"');
 await expect(dialog.getByRole('button',{name:'डिबग शुरू करें',exact:true})).toBeEnabled();
 // Restart the same unsaved workflow with fallback data and then a root mismatch.
 await dialog.getByRole('textbox',{name:'नमूना टिकट (JSON)',exact:true}).fill('{"priority":"2"}');await dialog.getByRole('button',{name:'डिबग शुरू करें',exact:true}).click();await expect(state).toContainText('"path_position": 0');await expect(state).toContainText('"state": "completed"');
 await dialog.getByRole('textbox',{name:'नमूना टिकट (JSON)',exact:true}).fill('{"kind":"customer"}');await dialog.getByRole('button',{name:'डिबग शुरू करें',exact:true}).click();await expect(dialog.locator('#flow-sim-timeline')).toContainText('नमूना टिकट इस प्रवाह की शर्त से मेल नहीं खाता।');
 await page.keyboard.press('Escape');await expect(trigger).toBeFocused();await expect(editor).toBeVisible();await page.keyboard.press('Escape');
 expect(await (await api(page,'/api/flows')).json()).toEqual(before);
 const records=await (await api(page,'/api/data')).json();expect(records.records.some(r=>r.title==='Whole workflow sample')).toBe(false);
});
