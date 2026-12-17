const { expect } = require('@playwright/test');
const PASSWORD = 'Browser-Fixture-Only-2026!';

async function openLogin(page, path = '/') {
  const session = page.waitForResponse(response => new URL(response.url()).pathname === '/session' && response.request().method() === 'GET');
  const navigation = await page.goto(path);
  // Hash-only navigation does not bootstrap a new session; explicitly reload it.
  if (!navigation) await page.reload();
  expect((await session).status()).toBe(200);
  await (await session).finished();
}

async function login(page, username, view = 'my-tickets') {
  await openLogin(page, '/#' + view);
  await page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true }).fill(username);
  await page.getByLabel('कूटशब्द', { exact: true }).fill(PASSWORD);
  const result = page.waitForResponse(response => new URL(response.url()).pathname === '/login' && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'कार्यक्षेत्र खोलें →' }).click();
  expect((await result).status(), `Fixture login for ${username}`).toBe(200);
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#sync-status')).toContainText('अद्यतन');
}

async function api(page, path, method = 'GET', data) {
  const options = { method, headers: { Origin: new URL(page.url()).origin } };
  if (method !== 'GET') {
    const session = await (await page.request.get('/session')).json();
    options.headers['X-CSRF-Token'] = session.csrf;
    options.data = data;
  }
  return page.request.fetch(path, options);
}

async function record(page, title) {
  const response = await api(page, '/api/data');
  expect(response.status()).toBe(200);
  const data = await response.json();
  const row = data.records.find(r => r.title === title);
  expect(row, title).toBeTruthy();
  return row;
}

const ticketRow = (page, title) => page.getByRole('row').filter({ has: page.getByRole('cell', { name: title, exact: true }) });
module.exports = { PASSWORD, openLogin, login, api, record, ticketRow };
