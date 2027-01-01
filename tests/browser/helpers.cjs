const { expect } = require('@playwright/test');
const PASSWORD = process.env.SEVA_BROWSER_PASSWORD;
if(!PASSWORD)throw new Error('Browser fixture password is not configured');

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
async function prepareFlowCase(page,id){
 const catalog=await (await api(page,'/api/flows')).json(),f=catalog.flows.find(f=>f.id===id);
 const paths=catalog.paths.filter(p=>p.flow_id===id&&p.version==='0');
 const path=p=>({name:p.name,field:p.field,value:p.value,team:p.team,steps:catalog.steps.filter(s=>s.flow_id===id&&s.version==='0'&&s.path_position===p.position).map(s=>({name:s.name,team:s.team})),scripts:catalog.scripts.filter(s=>s.flow_id===id&&s.version==='0'&&s.path_position===p.position).map(s=>({name:s.name,source:s.source,mode:s.mode,after_step:s.after_step}))});
 const main=path(paths.find(p=>p.position==='0')),workflow={name:f.name,kind:f.kind,priority:f.priority,team:f.team,approval:f.approval,steps:main.steps,scripts:main.scripts,branches:paths.filter(p=>p.position!=='0').map(path)},sample={kind:f.kind,priority:f.priority||'3'};
 const start=await api(page,'/api/extensions/debug','POST',{workflow,current:sample});expect(start.status(),await start.text()).toBe(200);const run=await start.json();let result=run.result;
 try{for(let i=0;i<40;i++){
  if(['completed','rejected','error','no_match'].includes(result.state))break;
  const body=result.state==='paused'?{mode:'continue'}:result.state==='approval'?{mode:'approve',approval_position:result.approval.position}:{mode:'background'};
  const response=await api(page,`/api/extensions/debug/${run.id}/resume`,'POST',body);expect(response.status(),await response.text()).toBe(200);result=(await response.json()).result;
 }}finally{expect((await api(page,`/api/extensions/debug/${run.id}/stop`,'POST',{})).status()).toBe(200);}
 expect(['completed','rejected','error','no_match']).toContain(result.state);
 const body={name:'Publication regression baseline',sample,creator:result.creator,actions:result.actions,expected:{outcome:result.outcome,state:result.state}},base='/api/extensions/flow-tests/'+id;
 const saved=await (await api(page,base)).json(),old=saved.cases.find(c=>c.name===body.name);if(old)body.revision=old.revision;
 const response=await api(page,base+(old?'/'+old.id:''),old?'PUT':'POST',body);expect(response.status(),await response.text()).toBe(200);
}
module.exports = { PASSWORD, openLogin, login, api, record, ticketRow, prepareFlowCase };
