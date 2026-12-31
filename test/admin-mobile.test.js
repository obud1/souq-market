'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

let server, base;
const ADMIN = 'test-admin-token-v29';
process.env.ADMIN_EMAIL = 'owner-v29@example.com';

before(async () => {
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'souq-v29-')), 'store.json');
  ({ server } = createApp({ dataFile, adminToken: ADMIN }));
  await new Promise(r => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => { delete process.env.ADMIN_EMAIL; server.close(); });

async function req(p, { method = 'GET', body, token, admin } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(admin ? { 'x-admin-token': admin } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
async function makeUser(email, name) {
  assert.equal((await req('/api/register', { method: 'POST', body: { email, name, password: 'secret123', termsAccepted: true } })).status, 201);
  const login = await req('/api/login', { method: 'POST', body: { email, password: 'secret123' } });
  assert.equal(login.status, 200);
  return login.data.token;
}

test('v29: زر الأدمن بالجوال مخفي افتراضيًا ويظهر لحساب الأدمن فقط', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=70/);
  assert.match(home, /styles\.css\?v=70/);
  // الزر موجود بالشريط السفلي لكنه hidden حتى يثبت أن الحساب أدمن
  assert.match(home, /id="adminBottomBtn"[^>]*hidden style="display:none"/);
  assert.match(home, /👑<\/span><span>الأدمن<\/span>/);
  const js = await (await fetch(base + '/app.js?v=70')).text();
  assert.match(js, /adminBottomBtn\.hidden = !isAdminUser/);
  assert.match(js, /adminBottomBtn\.style\.display = isAdminUser \? '' : 'none'/);
  assert.match(js, /me && me\.isAdmin/);
  const css = await (await fetch(base + '/styles\.css?v=70')).text();
  assert.match(css, /#bottomNav button\[hidden\]\{display:none!important\}/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v70/);

  const owner = await makeUser('owner-v29@example.com', 'صاحب التطبيق');
  assert.equal((await req('/api/me', { token: owner })).data.isAdmin, true);
  const other = await makeUser('other-v29@example.com', 'مستخدم عادي');
  assert.equal((await req('/api/me', { token: other })).data.isAdmin, false);
});

test('v29: الأدمن يحذف أي إعلان من لوحته ويختفي من الموقع', async () => {
  const seller = await makeUser('seller-v29@example.com', 'بائع تجريبي');
  const created = await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'إعلان تجريبي للحذف v29', category: 'electronics', city: 'الرياض', price: 100, description: '' } });
  assert.equal(created.status, 201);
  const id = created.data.listing.id;

  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.listings.some(l => l.id === id), 'الإعلان ظاهر في قائمة الأدمن');

  // بدون رمز الأدمن لا حذف
  assert.equal((await req(`/api/admin/listings/${id}/moderate`, { method: 'POST', body: { action: 'delete' } })).status, 401);

  const del = await req(`/api/admin/listings/${id}/moderate`, { method: 'POST', admin: ADMIN, body: { action: 'delete' } });
  assert.equal(del.status, 200);
  assert.equal(del.data.listing.status, 'deleted');
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('للحذف v29'))).data.listings.length, 0);
  const stats2 = await req('/api/admin/stats', { admin: ADMIN });
  assert.equal(stats2.data.listings.some(l => l.id === id), false);

  const js = await (await fetch(base + '/app.js?v=70')).text();
  assert.match(js, /🗑️ حذف الإعلان/);
  assert.match(js, /deleteAdminAd/);
});
