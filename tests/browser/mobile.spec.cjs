const { test, expect } = require('@playwright/test');
const { login, record, ticketRow } = require('./helpers.cjs');
let pageErrors;

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
});
test.afterEach(async () => { expect(pageErrors).toEqual([]); });

async function noPageOverflow(page) {
  const sizes = await page.evaluate(() => ({ width: document.documentElement.scrollWidth, viewport: innerWidth }));
  expect(sizes.width, 'Tables and navigation should scroll inside their containers').toBeLessThanOrEqual(sizes.viewport + 1);
}

async function fitsScreen(page, control) {
  await expect(control).toBeVisible();
  await control.scrollIntoViewIfNeeded();
  const box = await control.boundingBox();
  expect(box).not.toBeNull();
  expect(box.x).toBeGreaterThanOrEqual(-1);
  expect(box.x + box.width).toBeLessThanOrEqual(page.viewportSize().width + 1);
}

test('mobile login controls fit the portrait screen', async ({ page }) => {
  await page.goto('/');
  await noPageOverflow(page);
  await fitsScreen(page, page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true }));
  await fitsScreen(page, page.getByLabel('कूटशब्द', { exact: true }));
  await fitsScreen(page, page.getByRole('button', { name: 'कार्यक्षेत्र खोलें →' }));
});

test('mobile navigation, filters, inline assignment and ticket dialog remain usable', async ({ page }) => {
  await login(page, 'hr-agent', 'team-tickets');
  const nav = page.getByRole('navigation');
  expect(await nav.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  await nav.getByRole('link', { name: /ज्ञान केंद्र/ }).tap();
  await expect(page.getByRole('heading', { name: 'ज्ञान केंद्र', exact: true })).toBeVisible();
  await nav.getByRole('link', { name: /टीम के टिकट/ }).tap();
  await expect(page.getByRole('heading', { name: 'टीम के टिकट', exact: true })).toBeVisible();
  await noPageOverflow(page);
  await fitsScreen(page, page.getByRole('searchbox', { name: 'अभिलेख खोजें', exact: true }));
  await page.getByRole('searchbox', { name: 'अभिलेख खोजें', exact: true }).fill('मोबाइल आवंटन परीक्षण');
  for (const name of ['टिकट का प्रकार', 'स्थिति', 'प्राथमिकता']) {
    await fitsScreen(page, page.getByRole('combobox', { name, exact: true }));
  }
  const row = ticketRow(page, 'मोबाइल आवंटन परीक्षण');
  await fitsScreen(page, row.getByRole('combobox'));
  await row.getByRole('button', { name: 'मुझे सौंपें', exact: true }).tap();
  await expect(row.getByRole('combobox')).toHaveValue('hr-agent');
  expect((await record(page, 'मोबाइल आवंटन परीक्षण')).assignee).toBe('hr-agent');
  await row.getByRole('button', { name: /^HR/ }).tap();
  const dialog = page.getByRole('dialog');
  await fitsScreen(page, dialog);
  await fitsScreen(page, dialog.getByRole('combobox', { name: 'प्रतिनिधि', exact: true }));
  await dialog.getByRole('button', { name: 'बंद करें', exact: true }).tap();
  await expect(dialog).toBeHidden();
  await noPageOverflow(page);
});

test('mobile landscape keeps personal tickets and filters usable', async ({ page }) => {
  await login(page, 'bob');
  const portrait = page.viewportSize();
  await page.setViewportSize({ width: portrait.height, height: portrait.width });
  await expect(page.getByRole('heading', { name: 'मेरे टिकट', exact: true })).toBeVisible();
  await noPageOverflow(page);
  await fitsScreen(page, page.getByRole('combobox', { name: 'टिकट का प्रकार', exact: true }));
  await page.getByRole('combobox', { name: 'टिकट का प्रकार', exact: true }).selectOption('hr');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('table')).toContainText('मोबाइल कर्मचारी सेवा');
  await ticketRow(page, 'मोबाइल कर्मचारी सेवा').getByRole('button').tap();
  await fitsScreen(page, page.getByRole('dialog'));
  await page.getByRole('dialog').getByRole('button', { name: 'बंद करें', exact: true }).tap();
  await expect(page.getByRole('dialog')).toBeHidden();
});
