const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const fs=require('node:fs/promises');
const {login,api,record,ticketRow,prepareFlowCase}=require('./helpers.cjs');
async function scan(page,info,name){const result=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze();const path=info.outputPath(`axe-branches-${name}.json`);await fs.writeFile(path,JSON.stringify(result,null,2));await info.attach(name,{path,contentType:'application/json'});expect(result.violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.failureSummary)}))).toEqual([]);}
async function pause(page,fid){const response=await api(page,'/api/flows');if(response.ok()){const f=(await response.json()).flows.find(f=>f.id===fid);if(f?.active==='1')expect((await api(page,`/api/flows/${fid}/pause`,'POST',{revision:f.revision})).status()).toBe(200);}}

test('Devanagari designer edits conditional paths and ordered approval steps accessibly',async({page},info)=>{
  test.setTimeout(90000);
  await login(page,'branch-admin','workflows');await page.getByRole('button',{name:'＋ नया प्रवाह',exact:true}).click();
  const dialog=page.getByRole('dialog',{name:'नया प्रवाह बनाएँ',exact:true});
  await dialog.getByRole('textbox',{name:'प्रवाह का नाम',exact:true}).fill('शर्त और क्रम');
  await dialog.getByRole('combobox',{name:'टिकट का प्रकार',exact:true}).selectOption('problem');
  await dialog.getByRole('combobox',{name:'काम सँभालने वाली टीम',exact:true}).selectOption('सेवा डेस्क');
  await dialog.getByRole('combobox',{name:'स्वीकृति चरण',exact:true}).selectOption('yes');
  const main=dialog.locator('[data-path="0"]');
  await main.getByRole('textbox',{name:'मुख्य पथ · स्वीकृति १ का नाम',exact:true}).fill('पहली समीक्षा');
  await main.getByRole('button',{name:'＋ स्वीकृति चरण जोड़ें',exact:true}).click();
  await main.getByRole('textbox',{name:'मुख्य पथ · स्वीकृति २ का नाम',exact:true}).fill('दूसरी समीक्षा');
  await main.locator('[data-stage="1"]').getByRole('button',{name:'चरण ऊपर करें',exact:true}).click();
  await expect(main.getByRole('textbox',{name:'मुख्य पथ · स्वीकृति १ का नाम',exact:true})).toHaveValue('दूसरी समीक्षा');
  await dialog.getByRole('button',{name:'＋ शर्त वाली शाखा जोड़ें',exact:true}).click();
  const branch=dialog.locator('[data-path="1"]');
  await branch.getByRole('textbox',{name:'शाखा १ का नाम',exact:true}).fill('वित्त का रास्ता');
  await branch.getByRole('combobox',{name:'शाखा १ की शर्त',exact:true}).selectOption('department');
  await expect(branch.getByRole('combobox',{name:'शाखा १ की शर्त',exact:true})).toBeFocused();
  await branch.getByRole('textbox',{name:'शाखा १ का मान',exact:true}).fill('वित्त');
  await branch.getByRole('combobox',{name:'शाखा १ की कार्य टीम',exact:true}).selectOption('मानव संसाधन');
  await branch.getByRole('button',{name:'＋ स्वीकृति चरण जोड़ें',exact:true}).click();
  await branch.getByRole('textbox',{name:'शाखा १ · स्वीकृति १ का नाम',exact:true}).fill('वित्त समीक्षा');
  await dialog.getByRole('button',{name:'＋ शर्त वाली शाखा जोड़ें',exact:true}).click();
  await dialog.getByRole('textbox',{name:'शाखा २ का नाम',exact:true}).fill('त्वरित रास्ता');
  await dialog.locator('[data-path="2"]').getByRole('button',{name:'शाखा ऊपर करें',exact:true}).click();
  await expect(dialog.getByRole('textbox',{name:'शाखा १ का नाम',exact:true})).toHaveValue('त्वरित रास्ता');
  await dialog.locator('[data-path="1"]').getByRole('button',{name:'शाखा नीचे करें',exact:true}).click();
  await expect(dialog.getByRole('textbox',{name:'शाखा १ का नाम',exact:true})).toHaveValue('वित्त का रास्ता');
  await dialog.locator('[data-path="2"]').getByRole('button',{name:'शाखा हटाएँ',exact:true}).click();
  await expect(dialog.locator('#flow-preview')).toContainText('यदि विभाग = वित्त');
  const bounds=await dialog.boundingBox();expect(bounds.width).toBeLessThanOrEqual(page.viewportSize().width);expect(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1)).toBe(true);
  await scan(page,info,'branch-editor');
  await page.keyboard.press('Escape');await expect(dialog).toBeHidden();await expect(page.getByRole('button',{name:'＋ नया प्रवाह',exact:true})).toBeFocused();
  // Re-open and persist an explicit branch so publication and reload are exercised.
  await page.keyboard.press('Enter');await dialog.getByRole('textbox',{name:'प्रवाह का नाम',exact:true}).fill('शर्त और क्रम');
  await dialog.getByRole('combobox',{name:'टिकट का प्रकार',exact:true}).selectOption('problem');
  await dialog.getByRole('combobox',{name:'स्वीकृति चरण',exact:true}).selectOption('yes');
  await dialog.locator('[data-path="0"]').getByRole('button',{name:'＋ स्वीकृति चरण जोड़ें',exact:true}).click();
  await dialog.getByRole('button',{name:'＋ शर्त वाली शाखा जोड़ें',exact:true}).click();
  await dialog.getByRole('textbox',{name:'शाखा १ का नाम',exact:true}).fill('जरूरी समस्या');
  await dialog.getByRole('button',{name:'प्रारूप सहेजें',exact:true}).click();await expect(dialog).toBeHidden();
  const card=page.locator('.flow-card').filter({has:page.getByRole('heading',{name:'शर्त और क्रम',exact:true})});await expect(card).toContainText('जरूरी समस्या');
  const fid=await card.getAttribute('data-flow');
  try{await prepareFlowCase(page,await card.getAttribute('data-flow'));await card.getByRole('button',{name:'प्रकाशित करें',exact:true}).click();await expect(card).toContainText('सक्रिय · संस्करण १');await scan(page,info,'published-branches');await page.reload();await expect(card).toContainText('जरूरी समस्या');await card.getByRole('button',{name:'संपादित करें',exact:true}).click();const editor=page.getByRole('dialog',{name:'प्रवाह संपादित करें',exact:true});await expect(editor.locator('[data-path="0"] [data-stage]')).toHaveCount(2);await expect(editor.getByRole('textbox',{name:'शाखा १ का नाम',exact:true})).toHaveValue('जरूरी समस्या');await page.keyboard.press('Escape');}
  finally{await pause(page,fid);}
});

test('branch approvals hand off to each team and release work only after the final decision',async({page},info)=>{
  test.setTimeout(90000);
  await login(page,'branch-admin','workflows');
  const values={name:'क्रमबद्ध शाखा',kind:'problem',priority:'',team:'सेवा डेस्क',approval:'no',steps:[],branches:[{name:'दोहरा निर्णय',field:'department',value:'संचालन',team:'सेवा डेस्क',steps:[{name:'प्रबंधक समीक्षा',team:'शाखा समीक्षा दल'},{name:'अंतिम मंजूरी',team:'शाखा मंजूरी दल'}]}]};
  const created=await api(page,'/api/flows','POST',values);expect(created.status()).toBe(200);const fid=(await created.json()).id;
  const f=(await (await api(page,'/api/flows')).json()).flows.find(f=>f.id===fid);await prepareFlowCase(page,fid);expect((await api(page,`/api/flows/${fid}/publish`,'POST',{revision:f.revision})).status()).toBe(200);
  try{
    await api(page,'/logout','POST');await login(page,'branch-user');
    const saved=await api(page,'/api/records','POST',{kind:'problem',title:'क्रम में मंजूरी वाला टिकट',description:'दो टीमों की समीक्षा',priority:'2',department:'संचालन',ci:''});expect(saved.status()).toBe(201);const rid=(await saved.json()).id;
    await api(page,'/logout','POST');await login(page,'branch-review1','approvals');await ticketRow(page,'क्रम में मंजूरी वाला टिकट').getByRole('button').click();
    let detail=page.getByRole('dialog',{name:'क्रम में मंजूरी वाला टिकट',exact:true});await expect(detail).toContainText('दोहरा निर्णय');await expect(detail).toContainText('वर्तमान चरण १');await expect(detail.locator('#update-form')).toHaveCount(0);
    expect((await api(page,`/api/approvals/${rid}`,'POST',{step:'2',status:'approved',reason:'गलत क्रम'})).status()).toBe(409);
    await scan(page,info,'first-approval');await detail.getByRole('textbox',{name:'निर्णय का कारण',exact:true}).fill('पहली समीक्षा पूरी');await detail.getByRole('button',{name:'स्वीकृत करें',exact:true}).click();await expect(detail).toBeHidden();await expect(page.locator('#main-content')).toBeFocused();expect((await api(page,`/api/records/${rid}`)).status()).toBe(404);
    await api(page,'/logout','POST');await login(page,'branch-review2','approvals');await ticketRow(page,'क्रम में मंजूरी वाला टिकट').getByRole('button').click();detail=page.getByRole('dialog',{name:'क्रम में मंजूरी वाला टिकट',exact:true});await expect(detail).toContainText('वर्तमान चरण २');await expect(detail).toContainText('पहली समीक्षा पूरी');await expect(detail.locator('#update-form')).toHaveCount(0);await scan(page,info,'second-approval');
    await detail.getByRole('textbox',{name:'निर्णय का कारण',exact:true}).fill('अंतिम मंजूरी पूरी');await detail.getByRole('button',{name:'स्वीकृत करें',exact:true}).click();await expect(detail).toBeHidden();
    await api(page,'/logout','POST');await login(page,'branch-user');const done=await record(page,'क्रम में मंजूरी वाला टिकट');expect(done.status).toBe('in_progress');expect(done.team).toBe('सेवा डेस्क');
    await ticketRow(page,'क्रम में मंजूरी वाला टिकट').getByRole('button').click();detail=page.getByRole('dialog',{name:'क्रम में मंजूरी वाला टिकट',exact:true});await expect(detail).toContainText('अंतिम मंजूरी पूरी');await expect(detail.locator('#approval-form')).toHaveCount(0);await scan(page,info,'completed-approvals');await page.keyboard.press('Escape');
  }finally{await api(page,'/logout','POST');await login(page,'branch-admin','workflows');await pause(page,fid);}
});
