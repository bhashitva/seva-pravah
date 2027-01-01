const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const fs=require('node:fs/promises');
const {login,api,record,prepareFlowCase}=require('./helpers.cjs');
async function scan(page,info,name){const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();const path=info.outputPath(`axe-flow-${name}.json`);await fs.writeFile(path,JSON.stringify(result,null,2));await info.attach(name,{path,contentType:'application/json'});expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);}
test('admin designs, publishes, versions and pauses a flow with accessible Devanagari controls',async({page},info)=>{
  await login(page,'flow-admin','workflows');
  const create=page.getByRole('button',{name:'＋ नया प्रवाह',exact:true});await expect(create).toBeVisible();
  await scan(page,info,'empty-designer');await create.click();
  const dialog=page.getByRole('dialog',{name:'नया प्रवाह बनाएँ',exact:true});
  await expect(dialog.getByRole('heading',{name:'नया प्रवाह बनाएँ',exact:true})).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(dialog.getByRole('button',{name:'प्रारूप सहेजें',exact:true})).toBeFocused();
  await page.keyboard.press('Tab');await expect(dialog.getByRole('button',{name:'बंद करें',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(create).toBeFocused();
  await page.keyboard.press('Enter');
  await dialog.getByLabel('प्रवाह का नाम',{exact:true}).fill('ग्राहक सहायता <विशेष>');
  await dialog.getByRole('combobox',{name:'टिकट का प्रकार',exact:true}).selectOption('change');
  await expect(dialog.getByRole('combobox',{name:'स्वीकृति चरण',exact:true})).toHaveValue('yes');
  await expect(dialog.locator('select[name="approval"] option[value="no"]')).toBeDisabled();
  await dialog.getByRole('combobox',{name:'टिकट का प्रकार',exact:true}).selectOption('customer');
  await dialog.getByRole('combobox',{name:'प्राथमिकता की शर्त',exact:true}).selectOption('4');
  await dialog.getByRole('combobox',{name:'काम सँभालने वाली टीम',exact:true}).selectOption('सुरक्षा दल');
  await dialog.getByRole('combobox',{name:'स्वीकृति चरण',exact:true}).selectOption('yes');
  await expect(dialog.locator('#flow-preview')).toContainText('सुरक्षा दल');
  const bounds=await dialog.boundingBox();expect(bounds.width).toBeLessThanOrEqual(page.viewportSize().width);
  expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await scan(page,info,'editor');
  await dialog.getByRole('button',{name:'प्रारूप सहेजें',exact:true}).click();
  await expect(dialog).toBeHidden();
  const card=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:'ग्राहक सहायता <विशेष>',exact:true})});
  await expect(card).toContainText('अप्रकाशित प्रारूप');
  await prepareFlowCase(page,await card.getAttribute('data-flow'));await card.getByRole('button',{name:'प्रकाशित करें',exact:true}).click();
  await expect(card).toContainText('सक्रिय · संस्करण १');
  await scan(page,info,'published');
  const fid=await card.getAttribute('data-flow');
  try{
    await api(page,'/logout','POST');await login(page,'flow-user','workflows');
    await expect(page.getByRole('heading',{name:'अनुरोध से समाधान तक',exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'＋ नया प्रवाह',exact:true})).toHaveCount(0);
    expect((await api(page,'/api/flows')).status()).toBe(403);
    const saved=await api(page,'/api/records','POST',{kind:'customer',title:'प्रवाह से नया टिकट',description:'स्वीकृति परीक्षण',priority:'4',department:'ग्राहक',ci:''});expect(saved.status()).toBe(201);
    const ticket=await record(page,'प्रवाह से नया टिकट');expect(ticket.team).toBe('सुरक्षा दल');expect(ticket.status).toBe('awaiting_approval');
    await api(page,'/logout','POST');await login(page,'flow-admin','workflows');
    await expect(card).toBeVisible();await card.getByRole('button',{name:'संपादित करें',exact:true}).click();
    const editor=page.getByRole('dialog',{name:'प्रवाह संपादित करें',exact:true});
    await editor.getByRole('combobox',{name:'काम सँभालने वाली टीम',exact:true}).selectOption('मानव संसाधन');
    await editor.getByRole('button',{name:'प्रारूप सहेजें',exact:true}).click();
    await expect(card).toContainText('अप्रकाशित बदलाव');await expect(card).toContainText('सक्रिय · संस्करण १');
    await prepareFlowCase(page,await card.getAttribute('data-flow'));await card.getByRole('button',{name:'प्रकाशित करें',exact:true}).click();await expect(card).toContainText('सक्रिय · संस्करण २');
    await card.getByRole('button',{name:'रोकें',exact:true}).click();await expect(card).toContainText('रोका गया');
    const old=await record(page,'प्रवाह से नया टिकट');expect(old.team).toBe('सुरक्षा दल');expect(old.status).toBe('awaiting_approval');
  }finally{
    // Keep the shared disposable fixture deterministic for later workflow tests.
    const result=await api(page,'/api/flows');if(result.ok()){const f=(await result.json()).flows.find(f=>f.id===fid);if(f?.active==='1')await api(page,`/api/flows/${fid}/pause`,'POST',{revision:f.revision});}
  }
});
