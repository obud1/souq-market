'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

async function start(options = {}) {
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-support-')), 'store.json');
  const app = createApp({ dataFile, adminToken: 'support-admin', ...options });
  await new Promise(r => app.server.listen(0, r));
  return { server: app.server, base: 'http://127.0.0.1:' + app.server.address().port };
}
async function req(base, p, { method = 'GET', body, token, admin } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json',
      ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(admin ? { 'x-admin-token': admin } : {}) },
    body: body == null ? undefined : JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
async function makeUser(base, username) {
  assert.equal((await req(base, '/api/register', { method: 'POST',
    body: { username, name: username, password: 'secret123', termsAccepted: true } })).status, 201);
  const login = await req(base, '/api/login', { method: 'POST', body: { username, password: 'secret123' } });
  assert.equal(login.status, 200);
  return login.data.token;
}

test('v76 الدعم: زر واضح وصفحة فيها الأسئلة الشائعة ونموذج ورسائلي', async () => {
  const { server, base } = await start();
  try {
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=76/);
    assert.match(home, /id="supportFab"/);
    assert.match(home, /🎧 الدعم/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
    const js = await (await fetch(base + '/app.js?v=76')).text();
    assert.match(js, /SUPPORT_BUTTON = true/);
    assert.match(js, /دعم غالي/);
    assert.match(js, /الأسئلة الشائعة/);
    assert.match(js, /ارسل رسالة للدعم/);
    assert.match(js, /رسائلي للدعم/);
    assert.match(js, /رسائل الدعم/); // قسم الأدمن
    const css = await (await fetch(base + '/styles.css?v=76')).text();
    assert.match(css, /\.support-fab/);
  } finally { server.close(); }
});

test('v76 الدعم: تذكرة محفوظة، الأدمن يرد، المستخدم يشوف الرد والإشعار ويغلق', async () => {
  const { server, base } = await start();
  try {
    const user = await makeUser(base, 'support.user');
    const other = await makeUser(base, 'support.other');

    // بدون دخول ما فيه إرسال
    assert.equal((await req(base, '/api/support', { method: 'POST',
      body: { subject: 'مشكلة', message: 'عندي مشكلة في النشر' } })).status, 401);
    // تحقق من العنوان والشرح
    assert.equal((await req(base, '/api/support', { method: 'POST', token: user,
      body: { subject: '', message: 'عندي مشكلة' } })).status, 400);

    const created = await req(base, '/api/support', { method: 'POST', token: user,
      body: { category: 'listing', subject: 'ما قدرت أنشر إعلاني', message: 'يطلع لي خطأ عند رفع الصور' } });
    assert.equal(created.status, 201);
    assert.equal(created.data.ticket.status, 'open');
    assert.match(created.data.ticket.statusLabel, /بانتظار رد الدعم/);
    const id = created.data.ticket.id;

    // المستخدم يشوف تذكرته، وغيره ما يشوفها ولا يرد عليها
    const mine = await req(base, '/api/support', { token: user });
    assert.equal(mine.data.tickets.length, 1);
    assert.equal((await req(base, '/api/support', { token: other })).data.tickets.length, 0);
    assert.equal((await req(base, '/api/support/' + id + '/reply', { method: 'POST', token: other,
      body: { message: 'أنا مو صاحبها' } })).status, 404);

    // الأدمن يشوفها في الإحصائيات مع العدد
    const stats = await req(base, '/api/admin/stats', { admin: 'support-admin' });
    assert.equal(stats.status, 200);
    assert.equal(stats.data.supportOpenCount, 1);
    assert.equal(stats.data.supportTickets[0].id, id);
    assert.equal(stats.data.supportTickets[0].userName, 'support.user');

    // رد الأدمن يوصل للمستخدم حالةً وإشعارًا
    const replied = await req(base, '/api/admin/support/' + id + '/reply', { method: 'POST',
      admin: 'support-admin', body: { message: 'يا هلا، جرّب تصغر الصورة وارفعها مرة ثانية' } });
    assert.equal(replied.status, 200);
    assert.equal(replied.data.ticket.status, 'answered');
    const after = await req(base, '/api/support', { token: user });
    assert.equal(after.data.tickets[0].status, 'answered');
    assert.match(after.data.tickets[0].replies[0].text, /تصغر الصورة/);
    const notifs = await req(base, '/api/my/notifications', { token: user });
    assert.ok(JSON.stringify(notifs.data).includes('رد عليك دعم غالي'));

    // المستخدم يرد فترجع بانتظار الدعم، ثم يغلقها
    const userReply = await req(base, '/api/support/' + id + '/reply', { method: 'POST', token: user,
      body: { message: 'جربت وما ضبطت' } });
    assert.equal(userReply.data.ticket.status, 'open');
    const closed = await req(base, '/api/support/' + id + '/close', { method: 'POST', token: user, body: {} });
    assert.equal(closed.data.ticket.status, 'closed');
    assert.equal((await req(base, '/api/support/' + id + '/reply', { method: 'POST', token: user,
      body: { message: 'لسه عندي كلام' } })).status, 409);

    // الأدمن يقدر يعيد فتحها ويغلقها برد
    assert.equal((await req(base, '/api/admin/support/' + id + '/status', { method: 'POST',
      admin: 'support-admin', body: { status: 'open' } })).data.ticket.status, 'open');
    const closedByAdmin = await req(base, '/api/admin/support/' + id + '/reply', { method: 'POST',
      admin: 'support-admin', body: { message: 'انحلت من عندنا، بالتوفيق', close: true } });
    assert.equal(closedByAdmin.data.ticket.status, 'closed');
  } finally { server.close(); }
});
