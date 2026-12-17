const { test, expect } = require('@playwright/test');
const PASSWORD = 'Browser-Fixture-Only-2026!';
const ORIGIN = 'http://127.0.0.1:8765';
let pageErrors;

test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
});
test.afterEach(async () => { expect(pageErrors, 'No uncaught browser errors').toEqual([]); });

async function login(page, username, view = 'my-tickets') {
  await page.goto('/#' + view);
  await page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true }).fill(username);
  await page.getByLabel('कूटशब्द', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'कार्यक्षेत्र खोलें →' }).click();
  await expect(page.locator('#workspace')).toBeVisible();
  await expect(page.locator('#sync-status')).toContainText('अद्यतन');
}

async function api(page, path, method = 'GET', data) {
  const options = { method, headers: { Origin: ORIGIN } };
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

test('login rejects wrong credentials and inactive accounts, then logout revokes access', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true }).fill('alice');
  await page.getByLabel('कूटशब्द', { exact: true }).fill('Incorrect-Fixture-Password');
  await page.getByRole('button', { name: 'कार्यक्षेत्र खोलें →' }).click();
  await expect(page.locator('#login-error')).not.toBeEmpty();
  await expect(page.locator('#workspace')).toBeHidden();
  await page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true }).fill('inactive');
  await page.getByLabel('कूटशब्द', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'कार्यक्षेत्र खोलें →' }).click();
  await expect(page.locator('#login-error')).not.toBeEmpty();
  await expect(page.locator('#workspace')).toBeHidden();
  await login(page, 'alice');
  await page.getByRole('button', { name: 'बाहर निकलें', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'उपयोगकर्ता नाम', exact: true })).toBeVisible();
  expect((await api(page, '/api/data')).status()).toBe(401);
  await page.reload();
  await expect(page.locator('#workspace')).toBeHidden();
});

test('regular user sees only own tickets across workflows and cannot access team or admin views', async ({ page }) => {
  await login(page, 'alice');
  await expect(page.getByRole('heading', { name: 'मेरे टिकट', exact: true })).toBeVisible();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByRole('table')).toContainText('मेरा नेटवर्क टिकट');
  await expect(page.getByRole('table')).toContainText('मेरी कर्मचारी सेवा');
  await expect(page.getByRole('table')).not.toContainText('बॉब का निजी टिकट');
  await expect(page.getByRole('navigation').getByRole('link', { name: /टीम के टिकट|उपयोगकर्ता प्रबंधन/ })).toHaveCount(0);
  const data = await (await api(page, '/api/data')).json();
  expect(data.records.every(r => r.creator === 'alice')).toBe(true);
  expect(data.team_members).toEqual([]);
  expect((await api(page, '/api/records/3')).status()).toBe(404);
  expect((await api(page, '/api/users')).status()).toBe(403);
  await ticketRow(page, 'मेरा नेटवर्क टिकट').getByRole('button').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'परिवर्तन सहेजें', exact: true })).toHaveCount(0);
  await page.getByRole('dialog').getByRole('button', { name: 'बंद करें', exact: true }).click();
  await page.goto('/#team-tickets');
  await expect(page.getByText('टीम के टिकट देखने के लिए सेवा भूमिका आवश्यक है। अपने टिकट “मेरे टिकट” में देखें।', { exact: true })).toBeVisible();
  await page.goto('/#users');
  await expect(page.getByText('उपयोगकर्ता प्रबंधन की अनुमति नहीं है।', { exact: true })).toBeVisible();
});

test('my tickets supports type, status, priority and search filters with empty results', async ({ page }) => {
  await login(page, 'alice');
  await page.getByRole('combobox', { name: 'टिकट का प्रकार', exact: true }).selectOption('hr');
  await page.getByRole('combobox', { name: 'स्थिति', exact: true }).selectOption('new');
  await page.getByRole('combobox', { name: 'प्राथमिकता', exact: true }).selectOption('3');
  await expect(page.locator('tbody tr')).toHaveCount(1);
  await expect(page.getByRole('table')).toContainText('मेरी कर्मचारी सेवा');
  await expect(page.locator('#result-count')).toHaveText('२ में से १ टिकट दिख रहे हैं');
  await page.getByRole('searchbox', { name: 'अभिलेख खोजें', exact: true }).fill('कोई मिलान नहीं');
  await expect(page.locator('#result-count')).toHaveText('२ में से ० टिकट दिख रहे हैं');
  await expect(page.locator('#records-table .empty')).toContainText('इन फ़िल्टर से कोई टिकट नहीं मिला। खोज या फ़िल्टर बदलें।');
});

test('agent team queue excludes other teams while my tickets retains own cross-team requests', async ({ page }) => {
  await login(page, 'agent', 'team-tickets');
  await expect(page.getByRole('heading', { name: 'टीम के टिकट', exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('बॉब का निजी टिकट');
  await expect(page.getByRole('table')).toContainText('मेरा नेटवर्क टिकट');
  await expect(page.getByRole('table')).not.toContainText('मानव संसाधन गोपनीय');
  await expect(page.getByRole('table')).not.toContainText('एजेंट का कर्मचारी अनुरोध');
  await expect(page.getByRole('combobox', { name: 'सेवा टीम', exact: true })).toHaveCount(0);
  expect((await api(page, '/api/records/6')).status()).toBe(404);
  expect((await api(page, '/api/users')).status()).toBe(403);
  await page.getByRole('navigation').getByRole('link', { name: /मेरे टिकट/ }).click();
  await expect(page.locator('tbody tr')).toHaveCount(2);
  await expect(page.getByRole('table')).toContainText('एजेंट का अपना टिकट');
  await expect(page.getByRole('table')).toContainText('एजेंट का कर्मचारी अनुरोध');
  await ticketRow(page, 'एजेंट का कर्मचारी अनुरोध').getByRole('button').click();
  await expect(page.getByRole('dialog').getByRole('button', { name: 'परिवर्तन सहेजें', exact: true })).toHaveCount(0);
});

test('administrator can switch teams and manage users', async ({ page }) => {
  await login(page, 'manager', 'team-tickets');
  await page.getByRole('combobox', { name: 'सेवा टीम', exact: true }).selectOption('मानव संसाधन');
  await expect(page.getByRole('table')).toContainText('मानव संसाधन गोपनीय');
  await expect(page.getByRole('table')).not.toContainText('बॉब का निजी टिकट');
  await page.getByRole('combobox', { name: 'सेवा टीम', exact: true }).selectOption('सेवा डेस्क');
  await expect(page.getByRole('table')).toContainText('बॉब का निजी टिकट');
  await page.getByRole('navigation').getByRole('link', { name: /उपयोगकर्ता प्रबंधन/ }).click();
  await expect(page.getByRole('button', { name: '＋ नया उपयोगकर्ता', exact: true })).toBeVisible();
  await expect(page.getByRole('table')).toContainText('alice');
  expect((await api(page, '/api/records/6')).status()).toBe(200);
});

test('unassigned and read-only agents cannot assign tickets', async ({ page }) => {
  await login(page, 'unassigned', 'team-tickets');
  await expect(page.getByText('आपको अभी कोई सेवा टीम नहीं सौंपी गई है। टीम जुड़वाने के लिए व्यवस्थापक से संपर्क करें।', { exact: true })).toBeVisible();
  await expect(page.locator('[data-assign-record]')).toHaveCount(0);
  await page.getByRole('button', { name: 'बाहर निकलें', exact: true }).click();
  await login(page, 'readonly', 'team-tickets');
  await expect(page.getByRole('table')).toContainText('मेरा नेटवर्क टिकट');
  await expect(page.locator('[data-assign-record]')).toHaveCount(0);
  expect((await api(page, '/api/records/7/assignee', 'POST', { assignee: 'agent', previous_assignee: 'सेवा डेस्क' })).status()).toBe(403);
});

test('agent assigns to self and teammate from queue, preserving search and recording audit history', async ({ page }) => {
  await login(page, 'agent', 'team-tickets');
  await page.getByRole('searchbox', { name: 'अभिलेख खोजें', exact: true }).fill('प्रतिनिधि आवंटन परीक्षण');
  const row = ticketRow(page, 'प्रतिनिधि आवंटन परीक्षण');
  const select = row.getByRole('combobox');
  await expect(select.locator('option')).toHaveText(['सेवा डेस्क · वर्तमान', 'agent (agent) · आप', 'ध्रुव (ध्रुव)']);
  await row.getByRole('button', { name: 'मुझे सौंपें', exact: true }).click();
  await expect(select).toHaveValue('agent');
  await expect(row.getByRole('button', { name: 'मुझे सौंपें', exact: true })).toBeDisabled();
  await expect(page.getByRole('searchbox', { name: 'अभिलेख खोजें', exact: true })).toHaveValue('प्रतिनिधि आवंटन परीक्षण');
  await select.selectOption('ध्रुव');
  const saved = page.waitForResponse(r => r.url().endsWith('/assignee') && r.request().method() === 'POST');
  await row.getByRole('button', { name: 'सौंपें', exact: true }).click();
  expect((await saved).status()).toBe(204);
  await expect(row.getByRole('button', { name: 'मुझे सौंपें', exact: true })).toBeEnabled();
  await page.reload();
  const stored = await record(page, 'प्रतिनिधि आवंटन परीक्षण');
  expect([stored.assignee, stored.team, stored.status]).toEqual(['ध्रुव', 'सेवा डेस्क', 'new']);
  await ticketRow(page, 'प्रतिनिधि आवंटन परीक्षण').getByRole('button', { name: /INC/ }).click();
  await expect(page.getByRole('dialog')).toContainText('प्रतिनिधि बदला: agent → ध्रुव');
});

test('pending work can be assigned without approval and closed tickets stay immutable', async ({ page }) => {
  await login(page, 'agent', 'team-tickets');
  const pending = ticketRow(page, 'लंबित परिवर्तन आवंटन');
  await pending.getByRole('button', { name: 'मुझे सौंपें', exact: true }).click();
  await expect(pending.getByRole('combobox')).toHaveValue('agent');
  await expect(pending).toContainText('स्वीकृति लंबित');
  const stored = await record(page, 'लंबित परिवर्तन आवंटन');
  expect(stored.status).toBe('awaiting_approval');
  const response = await api(page, '/api/records/' + stored.id);
  expect((await response.json()).approvals[0].status).toBe('pending');
  await expect(ticketRow(page, 'बंद टिकट परीक्षण').getByRole('combobox')).toHaveCount(0);
  expect((await api(page, '/api/records/10/assignee', 'POST', { assignee: 'ध्रुव', previous_assignee: 'agent' })).status()).toBe(409);
  expect((await api(page, '/api/records/7/assignee', 'POST', { assignee: 'hr-agent', previous_assignee: 'ध्रुव' })).status()).toBe(422);
});

test('stale teammate assignment is rejected and queue refreshes to the saved representative', async ({ page, browser }) => {
  await login(page, 'agent', 'team-tickets');
  const other = await browser.newContext({ baseURL: ORIGIN });
  try {
    const peer = await other.newPage();
    peer.on('pageerror', error => pageErrors.push(error.message));
    await login(peer, 'ध्रुव', 'team-tickets');
    const peerRow = ticketRow(peer, 'एकसाथ आवंटन परीक्षण');
    await peerRow.getByRole('combobox').selectOption('ध्रुव');
    const row = ticketRow(page, 'एकसाथ आवंटन परीक्षण');
    await row.getByRole('button', { name: 'मुझे सौंपें', exact: true }).click();
    await expect(row.getByRole('combobox')).toHaveValue('agent');
    const conflict = peer.waitForResponse(r => r.url().endsWith('/assignee') && r.request().method() === 'POST');
    await peerRow.getByRole('button', { name: 'सौंपें', exact: true }).click();
    expect((await conflict).status()).toBe(409);
    await expect(peer.getByText(/प्रतिनिधि बदल चुका है। ताज़ा करें और फिर चुनें।/)).toBeVisible();
    await expect(peerRow.getByRole('combobox')).toHaveValue('agent');
    expect((await record(page, 'एकसाथ आवंटन परीक्षण')).assignee).toBe('agent');
  } finally { await other.close(); }
});
