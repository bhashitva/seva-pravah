const {test,expect}=require('@playwright/test');
const AxeBuilder=require('@axe-core/playwright').default;
const {PASSWORD,openLogin,api}=require('./helpers.cjs');
const label=(code,key)=>code==='hi'?key:require(`../../public/locales/${code}.json`)[key];
let pageErrors;
test.beforeEach(async({page})=>{pageErrors=[];page.on('pageerror',e=>pageErrors.push(e.message));});
test.afterEach(()=>expect(pageErrors).toEqual([]));
async function change(page,code,login=false){
  const select=page.locator(login?'#login-language':'#workspace-language');
  await select.selectOption(code);
  await expect(page.locator('html')).toHaveAttribute('lang',code);
  await expect(select).toBeEnabled();
}
async function signIn(page,name){
  await page.locator('#login-form [name=username]').fill(name);
  await page.locator('#login-form [name=password]').fill(PASSWORD);
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/login'&&r.request().method()==='POST');
  await page.locator('#login-form button[type=submit]').click();
  expect((await response).status()).toBe(200);
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#sync-status')).not.toBeEmpty();
}
test('all ten languages have native choices, translated login, and a persistent preference',async({page,browser})=>{
  await openLogin(page);
  await expect(page.locator('html')).toHaveAttribute('lang','hi');
  await expect(page.locator('#login-language option')).toHaveCount(10);
  for(const code of ['en','bn','mr','gu','or','ta','te','ml','kn','hi']){
    await change(page,code,true);
    await expect(page.locator('#login-title')).toHaveText(label(code,'आपका स्वागत है'));
    await expect(page.getByLabel(label(code,'उपयोगकर्ता नाम'),{exact:true})).toBeVisible();
    await expect(page.getByLabel(label(code,'कूटशब्द'),{exact:true})).toBeVisible();
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await change(page,'ta',true);
  await page.reload();
  await expect(page.locator('#login-language')).toHaveValue('ta');
  const stored=await page.context().storageState();
  const returning=await browser.newContext({storageState:stored,viewport:{width:320,height:800}});
  const next=await returning.newPage();
  await next.goto(page.url());
  await expect(next.locator('html')).toHaveAttribute('lang','ta');
  await expect(next.locator('#login-title')).toHaveText(label('ta','आपका स्वागत है'));
  for(const code of ['hi','en','bn','mr','gu','or','ta','te','ml','kn']){
    await change(next,code,true);
    expect(await next.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  }
  await change(next,'ta',true);
  const accessibility=await new AxeBuilder({page:next}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(accessibility.violations).toEqual([]);
  expect(await next.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await returning.close();
});
test('invalid and blocked storage fall back safely; language dropdown works with the keyboard',async({page})=>{
  await page.addInitScript(()=>{try{localStorage.setItem('seva-pravah.language','invalid');}catch{}});
  await openLogin(page);
  await expect(page.locator('html')).toHaveAttribute('lang','hi');
  await page.locator('#login-language').focus();
  // The native select starts at Hindi; the next option is English.
  await page.locator('#login-language').press('ArrowDown');
  await page.locator('#login-language').press('Enter');
  await expect(page.locator('html')).toHaveAttribute('lang','en');
  await page.addInitScript(()=>{Object.defineProperty(window,'localStorage',{get(){throw new DOMException('Unavailable','SecurityError');}});});
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('lang','hi');
  await change(page,'gu',true);
  await expect(page.locator('#login-title')).toHaveText(label('gu','आपका स्वागत है'));
  expect(await page.evaluate(()=>I18n.storageAvailable)).toBe(false);
});
test('translated ticket views preserve user content, filters, sign-in, and record permissions',async({page})=>{
  await openLogin(page,'/#my-tickets');
  await change(page,'en',true);await signIn(page,'locale-user');
  await expect(page.locator('#page-title')).toHaveText('My tickets');
  await expect(page.getByRole('cell',{name:'नया',exact:true})).toBeVisible();
  await expect(page.locator('#navigation a[href="#team-tickets"]')).toHaveCount(0);
  const records=await (await api(page,'/api/data')).json();
  expect(records.records.every(r=>r.creator==='locale-user')).toBe(true);
  await page.locator('#search').fill('नया');
  await change(page,'bn');
  await expect(page.locator('#search')).toHaveValue('नया');
  await expect(page.getByRole('cell',{name:'नया',exact:true})).toBeVisible();
  await page.getByRole('button',{name:label('bn','＋ नया अभिलेख'),exact:true}).click();
  const dialog=page.locator('#editor');await expect(dialog).toBeVisible();
  await expect(page.getByLabel(label('bn','संक्षिप्त विवरण'),{exact:true})).toBeVisible();
  await expect(dialog.locator('[name=department]')).toHaveValue('सूचना प्रौद्योगिकी');
  await expect(dialog.locator('[name=department] option:checked')).toHaveText(label('bn','सूचना प्रौद्योगिकी'));
  await expect(dialog.locator('[name=kind]')).toHaveValue('incident');
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(page.locator('#new-record')).toBeFocused();
  await page.locator('#logout').click();
  await expect(page.locator('#login-screen')).toBeVisible();
  await expect(page.locator('#login-language')).toHaveValue('bn');
  await openLogin(page,'/#my-tickets');await signIn(page,'locale-user');
  await expect(page.locator('#page-title')).toHaveText(label('bn','मेरे टिकट'));
});
test('translated administrator screens retain user roles and flow editor form labels',async({page})=>{
  await openLogin(page,'/#users');await signIn(page,'locale-admin');
  await change(page,'en');
  await expect(page.locator('#page-title')).toHaveText('User management');
  await page.locator('#new-record').click();
  await expect(page.locator('#user-dialog')).toBeVisible();
  await expect(page.getByLabel('Full name',{exact:true})).toBeVisible();
  await expect(page.getByRole('combobox',{name:'Role',exact:true})).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#user-dialog')).not.toBeVisible();
  const flows=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/flows'&&r.request().method()==='GET');
  await page.locator('#navigation a[href="#workflows"]').click();
  const flowResponse=await flows;
  expect(flowResponse.status()).toBe(200);
  await flowResponse.finished();
  await expect(page.getByRole('heading',{name:'Flow editor',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'＋ New flow',exact:true}).click();
  await expect(page.getByLabel('Flow name',{exact:true})).toBeVisible();
  expect((await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations).toEqual([]);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.keyboard.press('Escape');
  await page.locator('#navigation a[href="#assets"]').click();
  await page.locator('#new-record').click();
  await expect(page.locator('#editor [name=kind]')).toHaveValue('सर्वर');
  await expect(page.locator('#editor [name=kind] option:checked')).toHaveText('Server');
  await expect(page.locator('#editor [name=status]')).toHaveValue('सक्रिय');
  await expect(page.locator('#editor [name=status] option:checked')).toHaveText('Active');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
test('translated team assignment retains team membership and stable API values',async({page})=>{
  await openLogin(page,'/#team-tickets');await change(page,'ta',true);await signIn(page,'locale-agent');
  await expect(page.locator('#page-title')).toHaveText(label('ta','टीम के टिकट'));
  await page.locator('#search').fill('भाषा आवंटन');
  const form=page.locator('[data-assign-record]');
  const select=form.locator('[name=assignee]');
  await expect(select.locator('option')).toHaveCount(3);
  await select.selectOption('locale-colleague');
  await change(page,'kn');
  await expect(page.locator('#search')).toHaveValue('भाषा आवंटन');
  await expect(select).toHaveValue('locale-colleague');
  const saved=page.waitForResponse(r=>/\/assignee$/.test(new URL(r.url()).pathname)&&r.request().method()==='POST');
  await form.getByRole('button',{name:label('kn','सौंपें'),exact:true}).click();
  expect((await saved).status()).toBe(204);
  await expect(select).toHaveValue('locale-colleague');
  const result=await (await api(page,'/api/data')).json();
  expect(result.records.every(r=>r.creator==='locale-agent'||r.team==='हिन्दी परीक्षण')).toBe(true);
  expect(result.records.find(r=>r.title==='भाषा आवंटन').assignee).toBe('locale-colleague');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
});
