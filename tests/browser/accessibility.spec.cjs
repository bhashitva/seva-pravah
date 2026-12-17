const { test, expect } = require('@playwright/test');
const AxeBuilder = require('@axe-core/playwright').default;
const { PASSWORD, openLogin, login, record, ticketRow } = require('./helpers.cjs');
const fs = require('node:fs/promises');
let pageErrors;
test.beforeEach(async ({ page }) => { pageErrors=[];page.on('pageerror', error=>pageErrors.push(error.message)); });
test.afterEach(async () => { expect(pageErrors).toEqual([]); });

async function scan(page, testInfo, name) {
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  const path = testInfo.outputPath(`axe-${name}.json`);
  await fs.writeFile(path, JSON.stringify(result, null, 2));
  await testInfo.attach(`axe-${name}.json`, { path, contentType: 'application/json' });
  expect(result.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) }))).toEqual([]);
}

async function tabTo(page, locator, backwards) {
  // Follow document order in either direction without depending on browser-chrome wraparound.
  if(backwards===undefined)backwards=await locator.evaluate(el=>!!(document.activeElement.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_PRECEDING));
  const visited=new Set();
  for(let count=0;count<90;count++) {
    if(await locator.evaluate(el=>el===document.activeElement))return;
    visited.add(await page.evaluate(()=>{const el=document.activeElement;return `${el.tagName}#${el.id}:${el.textContent?.trim().slice(0,45)}`;}));
    await page.keyboard.press(backwards?'Shift+Tab':'Tab');
  }
  throw new Error(`Control could not be reached using the keyboard; visited ${[...visited].join(' | ')}`);
}

async function checkDialog(page, testInfo, opener, dialog, name, report) {
  await tabTo(page,opener);
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAccessibleName(name);
  expect(await dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true);
  const controls=dialog.locator('button:visible:enabled,input:visible:enabled:not([type="hidden"]),select:visible:enabled,textarea:visible:enabled,a[href]:visible');
  const first=controls.first(),last=controls.last();
  await page.keyboard.press('Shift+Tab');
  await expect(last).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await expect(first).toHaveCSS('outline-style','solid');
  await expect(first).toHaveCSS('outline-width','3px');
  for(const field of await dialog.locator('input:visible,select:visible,textarea:visible').all())await expect(field).toHaveAccessibleName(/\S/);
  await scan(page,testInfo,report);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
}

test('Devanagari login exposes labels, required validation and keyboard tab order', async ({ page }, testInfo) => {
  await openLogin(page);
  await expect(page.locator('html')).toHaveAttribute('lang', 'hi');
  const username=page.getByRole('textbox',{name:'उपयोगकर्ता नाम',exact:true});
  const password=page.getByLabel('कूटशब्द',{exact:true});
  const submit=page.getByRole('button',{name:'कार्यक्षेत्र खोलें →'});
  await expect(username).toHaveAccessibleName('उपयोगकर्ता नाम');
  await expect(password).toHaveAccessibleName('कूटशब्द');
  await page.keyboard.press('Tab');await expect(username).toBeFocused();
  await page.keyboard.press('Tab');await expect(password).toBeFocused();
  await page.keyboard.press('Tab');await expect(submit).toBeFocused();
  await page.keyboard.press('Shift+Tab');await expect(password).toBeFocused();
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  await expect(username).toBeFocused();
  expect(await username.evaluate(el=>el.validity.valueMissing)).toBe(true);
  await scan(page, testInfo, 'login');
});

test('keyboard-only login, skip link and Devanagari navigation preserve meaningful focus', async ({page},testInfo)=>{
  await openLogin(page);
  await tabTo(page,page.getByRole('textbox',{name:'उपयोगकर्ता नाम',exact:true}));
  await page.keyboard.type('a11y-user');
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('कूटशब्द',{exact:true})).toBeFocused();
  await page.keyboard.type(PASSWORD);
  const signedIn=page.waitForResponse(r=>new URL(r.url()).pathname==='/login'&&r.request().method()==='POST');
  await page.keyboard.press('Enter');expect((await signedIn).status()).toBe(200);
  await expect(page.locator('#main-content')).toBeFocused();
  const skip=page.getByRole('link',{name:'मुख्य सामग्री पर जाएँ',exact:true});
  await tabTo(page,skip,true);await expect(skip).toBeInViewport();
  await expect(skip).toHaveCSS('outline-style','solid');
  await page.keyboard.press('Enter');await expect(page.locator('#main-content')).toBeFocused();
  await tabTo(page,page.getByRole('navigation').getByRole('link',{name:/ज्ञान केंद्र/}));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'ज्ञान केंद्र',exact:true})).toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  await tabTo(page,page.getByRole('navigation').getByRole('link',{name:/मेरे टिकट/}));
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading',{name:'मेरे टिकट',exact:true})).toBeVisible();
  await expect(page.locator('#main-content')).toBeFocused();
  await scan(page,testInfo,'keyboard-navigation');
});

test('ticket and record-editor dialogs have names, labels, trapped focus and keyboard dismissal', async ({ page }, testInfo) => {
  await login(page, 'a11y-user');
  await scan(page, testInfo, 'my-tickets');
  const opener=ticketRow(page,'सुगम्यता का अपना टिकट').getByRole('button');
  await checkDialog(page,testInfo,opener,page.locator('#detail'),'सुगम्यता का अपना टिकट','ticket-dialog');
  const create=page.getByRole('button',{name:'＋ नया अभिलेख',exact:true});
  await checkDialog(page,testInfo,create,page.locator('#editor'),'अभिलेख बनाएँ','record-editor');
  await page.keyboard.press('Enter');
  const cancel=page.locator('#editor').getByRole('button',{name:'रद्द करें',exact:true});
  await tabTo(page,cancel);await page.keyboard.press('Enter');
  await expect(page.locator('#editor')).toBeHidden();await expect(create).toBeFocused();
});

test('user, password and team forms have labels, accessible names and dialog focus restoration', async ({ page }, testInfo) => {
  await login(page, 'a11y-admin', 'users');
  await expect(page.locator('#users-table table')).toBeVisible();
  await scan(page, testInfo, 'users');
  await checkDialog(page,testInfo,page.getByRole('button',{name:'＋ नया उपयोगकर्ता',exact:true}),page.locator('#user-dialog'),'नया उपयोगकर्ता बनाएँ','user-dialog');
  const password=page.locator('[data-user-password="a11y-user"]');
  await checkDialog(page,testInfo,password,page.locator('#password-dialog'),'कूटशब्द बदलें','password-dialog');
  await checkDialog(page,testInfo,page.getByRole('button',{name:'＋ नई टीम',exact:true}),page.locator('#team-dialog'),'नई टीम बनाएँ','team-dialog');
  await password.click();await expect(page.locator('#password-dialog')).toBeVisible();
  await page.locator('#password-dialog').getByRole('button',{name:'रद्द करें',exact:true}).click();
  await expect(password).toBeFocused();
});

test('team assignment works with the keyboard and retains focus after the queue refreshes',async({page},testInfo)=>{
  await login(page,'a11y-admin','team-tickets');
  await page.getByRole('combobox',{name:'सेवा टीम',exact:true}).selectOption('सेवा डेस्क');
  await page.getByRole('searchbox',{name:'अभिलेख खोजें',exact:true}).fill('सुगम्यता आवंटन परीक्षण');
  const row=ticketRow(page,'सुगम्यता आवंटन परीक्षण'),select=row.getByRole('combobox');
  await scan(page,testInfo,'team-assignment');
  await tabTo(page,select);
  await page.keyboard.press('Home');await page.keyboard.press('ArrowDown');
  await expect(select).toHaveValue('agent');
  await page.keyboard.press('Tab');await expect(row.getByRole('button',{name:'सौंपें',exact:true})).toBeFocused();
  const saved=page.waitForResponse(r=>r.url().endsWith('/assignee')&&r.request().method()==='POST');
  await page.keyboard.press('Enter');expect((await saved).status()).toBe(204);
  await expect(select).toBeFocused();await expect(select).toHaveValue('agent');
  expect((await record(page,'सुगम्यता आवंटन परीक्षण')).assignee).toBe('agent');
  await scan(page,testInfo,'assigned-ticket');
});
