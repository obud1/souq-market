'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

async function start(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-reset-'));
  const app = createApp(Object.assign({ dataFile: path.join(dir, 'store.json'), adminToken: 'test-admin' }, options || {}));
  await app.ready;
  await new Promise(r => app.server.listen(0, r));
  return { app, dir, base: 'http://127.0.0.1:' + app.server.address().port };
}
async function req(base, p, opts) {
  opts = opts || {};
  const r = await fetch(base + p, {
    method: opts.method || 'GET', redirect: 'manual',
    headers: Object.assign({ 'Content-Type': 'application/json' }, opts.headers || {},
      opts.token ? { Authorization: 'Bearer ' + opts.token } : {}),
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const text = await r.text();
  let data = {}; try { data = JSON.parse(text); } catch (e) {}
  return { status: r.status, data, text, headers: r.headers };
}
async function makeUser(base, email, password) {
  assert.equal((await req(base, '/api/register', { method: 'POST',
    body: { name: 'مستخدم الاستعادة', email, password: password || 'secret123', termsAccepted: true } })).status, 201);
  const login = await req(base, '/api/login', { method: 'POST', body: { email, password: password || 'secret123' } });
  assert.equal(login.status, 200);
  return { token: login.data.token, user: login.data.user };
}

test('استعادة كلمة السر بدون إعداد Brevo: رد عام واحد للمعروف والمجهول، والرمز هاش فقط', async () => {
  let now = Date.now();
  const { app, base } = await start({ now: () => now });
  try {
    assert.equal((await req(base, '/api/meta')).data.passwordResetEnabled, false);
    const u = await makeUser(base, 'known@example.com');

    const unknown = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'nobody@example.com' } });
    const invalid = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'not-an-email' } });
    const empty = await req(base, '/api/auth/forgot', { method: 'POST', body: {} });
    const known = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: ' Known@Example.com ' } });
    for (const r of [unknown, invalid, empty, known]) assert.equal(r.status, 200);
    // نفس الرد حرفيًا: لا كشف لوجود الحساب
    assert.deepEqual(unknown.data, known.data);
    assert.deepEqual(invalid.data, known.data);
    assert.deepEqual(empty.data, known.data);
    assert.match(known.data.message, /إذا كان هذا الإيميل مسجلًا/);

    // رمز واحد لهذا الحساب، محفوظ كهاش SHA-256 فقط وينتهي بعد ساعة
    assert.equal(app.store.resetTokens.length, 1);
    const entry = app.store.resetTokens[0];
    assert.equal(entry.userId, u.user.id);
    assert.match(entry.tokenHash, /^[a-f0-9]{64}$/);
    assert.equal(entry.expiresAt, now + 3600e3);
    assert.equal(entry.usedAt, null);

    // طلب ثانٍ يلغي الرابط الأول (يبقى رمز واحد فقط)
    assert.equal((await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'known@example.com' } })).status, 200);
    assert.equal(app.store.resetTokens.length, 1);
    assert.notEqual(app.store.resetTokens[0].tokenHash, entry.tokenHash);
  } finally { app.server.close(); }
});

test('استعادة كلمة السر عبر Brevo: الرابط في الإيميل يغيّر كلمة المرور ويبطل الجلسات والرمز', async () => {
  let now = Date.now();
  const sent = [];
  const fetchImpl = async (url, opts) => {
    sent.push({ url, opts, body: JSON.parse(opts.body) });
    return { ok: true, status: 201, json: async () => ({ messageId: 'test' }) };
  };
  const { app, base } = await start({ now: () => now, fetchImpl,
    brevoApiKey: 'test-brevo-key', mailFrom: 'sender@example.com', mailFromName: 'غالي',
    appUrl: 'https://ghali.example' });
  try {
    assert.equal((await req(base, '/api/meta')).data.passwordResetEnabled, true);
    const u = await makeUser(base, 'resetme@example.com', 'oldpass123');

    // إيميل مجهول: نفس الرد العام ولا إيميل يُرسل
    const unknown = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'ghost@example.com' } });
    assert.equal(unknown.status, 200);
    assert.equal(sent.length, 0);

    const known = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'resetme@example.com' } });
    assert.equal(known.status, 200);
    assert.deepEqual(unknown.data, known.data);
    assert.equal(sent.length, 1);
    assert.equal(sent[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(sent[0].opts.method, 'POST');
    assert.equal(sent[0].opts.headers['api-key'], 'test-brevo-key');
    assert.deepEqual(sent[0].body.sender, { name: 'غالي', email: 'sender@example.com' });
    assert.equal(sent[0].body.to[0].email, 'resetme@example.com');
    assert.match(sent[0].body.subject, /استعادة كلمة المرور/);
    const m = sent[0].body.textContent.match(/https:\/\/ghali\.example\/\?reset=([a-f0-9]{64})/);
    assert.ok(m, sent[0].body.textContent);
    assert.match(sent[0].body.htmlContent, /\?reset=[a-f0-9]{64}/);
    const token = m[1];
    // الرمز الخام غير محفوظ في البيانات
    assert.ok(!JSON.stringify(app.store.resetTokens).includes(token));

    // رمز خاطئ وكلمة قصيرة يُرفضان، والرمز الصحيح يبقى صالحًا بعد الكلمة القصيرة
    assert.equal((await req(base, '/api/auth/reset', { method: 'POST',
      body: { token: 'f'.repeat(64), newPassword: 'newpass456' } })).status, 400);
    assert.equal((await req(base, '/api/auth/reset', { method: 'POST',
      body: { token, newPassword: 'short' } })).status, 400);

    const done = await req(base, '/api/auth/reset', { method: 'POST', body: { token, newPassword: 'newpass456' } });
    assert.equal(done.status, 200, JSON.stringify(done.data));
    assert.match(done.data.message, /تم تعيين كلمة المرور الجديدة/);
    assert.equal(app.store.resetTokens.length, 0);

    // الجلسة القديمة أُبطلت، والقديمة لا تدخل، والجديدة تدخل، والرمز لا يُعاد استخدامه
    assert.equal((await req(base, '/api/me', { token: u.token })).status, 401);
    assert.equal((await req(base, '/api/login', { method: 'POST',
      body: { email: 'resetme@example.com', password: 'oldpass123' } })).status, 401);
    assert.equal((await req(base, '/api/login', { method: 'POST',
      body: { email: 'resetme@example.com', password: 'newpass456' } })).status, 200);
    assert.equal((await req(base, '/api/auth/reset', { method: 'POST',
      body: { token, newPassword: 'another789' } })).status, 400);

    // رمز منتهٍ بعد أكثر من ساعة يُرفض
    assert.equal((await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'resetme@example.com' } })).status, 200);
    assert.equal(sent.length, 2);
    const token2 = sent[1].body.textContent.match(/\?reset=([a-f0-9]{64})/)[1];
    now += 3600e3 + 1000;
    const expired = await req(base, '/api/auth/reset', { method: 'POST', body: { token: token2, newPassword: 'latepass000' } });
    assert.equal(expired.status, 400);
    assert.match(expired.data.error, /غير صالح أو منتهي/);
    // وكلمة المرور لم تتغير بالرمز المنتهي
    assert.equal((await req(base, '/api/login', { method: 'POST',
      body: { email: 'resetme@example.com', password: 'newpass456' } })).status, 200);
  } finally { app.server.close(); }
});

test('حساب جوجل بلا كلمة مرور لا يصله إيميل استعادة، وحد المحاولات يعمل، والأصول v25', async () => {
  const sent = [];
  const fetchImpl = async (url, opts) => {
    sent.push({ url, opts });
    return { ok: true, status: 201, json: async () => ({}) };
  };
  const { app, base } = await start({ fetchImpl, brevoApiKey: 'k', mailFrom: 'sender@example.com' });
  try {
    const u = await makeUser(base, 'googleonly@example.com');
    const stored = app.store.users.find(x => x.id === u.user.id);
    stored.pwHash = null; stored.salt = null; stored.pwVersion = 0; stored.googleSub = 'sub-1';
    const r = await req(base, '/api/auth/forgot', { method: 'POST', body: { email: 'googleonly@example.com' } });
    assert.equal(r.status, 200);
    assert.match(r.data.message, /إذا كان هذا الإيميل مسجلًا/);
    assert.equal(sent.length, 0);
    assert.equal(app.store.resetTokens.length, 0);

    // حد محاولات إعادة التعيين: 20 محاولة خاطئة ثم 429
    for (let i = 0; i < 20; i++)
      assert.equal((await req(base, '/api/auth/reset', { method: 'POST',
        body: { token: 'a'.repeat(64), newPassword: 'whatever123' } })).status, 400);
    assert.equal((await req(base, '/api/auth/reset', { method: 'POST',
      body: { token: 'a'.repeat(64), newPassword: 'whatever123' } })).status, 429);

    // الأصول v25 وواجهة الاستعادة
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=74/);
    assert.match(home, /styles\.css\?v=74/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v74/);
    const js = await (await fetch(base + '/app.js?v=74')).text();
    assert.match(js, /نسيت كلمة السر؟/);
    assert.match(js, /showForgot/);
    assert.match(js, /\/api\/auth\/forgot/);
    assert.match(js, /showReset/);
    assert.match(js, /\/api\/auth\/reset/);
    assert.match(js, /get\('reset'\)/);
    assert.doesNotMatch(js, /\?\./); // توافق ES2018
    assert.doesNotMatch(js, /catch \{/);
    const css = await (await fetch(base + '/styles.css?v=74')).text();
    assert.match(css, /\.link-btn/);
  } finally { app.server.close(); }
});
