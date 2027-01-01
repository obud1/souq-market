'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

async function start(options = {}) {
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-fw-')), 'store.json');
  const app = createApp({ dataFile, adminToken: 'fw-admin', ...options });
  await new Promise(r => app.server.listen(0, r));
  return { server: app.server, base: 'http://127.0.0.1:' + app.server.address().port };
}
async function req(base, p, { method = 'GET', body, token, admin, headers = {} } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}),
      ...(admin ? { 'x-admin-token': admin } : {}), ...headers },
    body: body == null ? undefined : (typeof body === 'string' ? body : JSON.stringify(body)),
    redirect: 'manual',
  });
  return { status: r.status, headers: r.headers, data: await r.json().catch(() => ({})) };
}
async function makeUser(base, username) {
  assert.equal((await req(base, '/api/register', { method: 'POST',
    body: { username, name: username, password: 'secret123', termsAccepted: true } })).status, 201);
  const login = await req(base, '/api/login', { method: 'POST', body: { username, password: 'secret123' } });
  assert.equal(login.status, 200);
  return login.data.token;
}

test('v73 جدار الحماية: رؤوس أمان وصد الفحص الآلي والمسارات المشبوهة', async () => {
  const { server, base } = await start({ googleClientId: 'test-client', googleClientSecret: 'test-secret' });
  try {
    const home = await fetch(base + '/');
    assert.equal(home.status, 200);
    assert.match(await home.text(), /app\.js\?v=76/);
    assert.equal(home.headers.get('x-frame-options'), 'DENY');
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
    assert.equal(home.headers.get('origin-agent-cluster'), '?1');
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);

    const probe = await req(base, '/.env');
    assert.equal(probe.status, 403);
    assert.match(probe.data.error, /فحص أو هجوم/);
    const scanner = await req(base, '/api/meta', { headers: { 'User-Agent': 'sqlmap/1.0' } });
    assert.equal(scanner.status, 403);
    const traversal = await req(base, '/api/%2e%2e%2f%2e%2e%2fetc%2fpasswd');
    assert.equal(traversal.status, 403);
    const longUrl = await req(base, '/api/listings?q=' + 'x'.repeat(9000));
    assert.equal(longUrl.status, 414);
    assert.match(longUrl.data.error, /طويل بزيادة/);

    // الأدمن وجوجل ما ينكسرون بالجدار
    assert.equal((await req(base, '/api/admin/stats', { admin: 'fw-admin' })).status, 200);
    const google = await fetch(base + '/api/auth/google', { redirect: 'manual' });
    assert.equal(google.status, 302);
    assert.match(google.headers.get('location'), /accounts\.google\.com/);
    assert.equal((await req(base, '/health')).status, 200);
  } finally { server.close(); }
});

test('v73 جدار الحماية: حدود IP للدخول والنشر والرسائل والبلاغات', async () => {
  const { server, base } = await start({
    firewallLimits: {
      auth: { max: 4, windowMs: 15 * 60e3 },
      publish: { max: 1, windowMs: 3600e3 },
      messages: { max: 2, windowMs: 3600e3 },
      reports: { max: 1, windowMs: 3600e3 },
    },
  });
  try {
    const seller = await makeUser(base, 'fw.seller'); // طلبا دخول/تسجيل
    const buyer = await makeUser(base, 'fw.buyer'); // يصير المجموع 4
    const authBlocked = await req(base, '/api/login', { method: 'POST',
      body: { username: 'fw.buyer', password: 'secret123' } });
    assert.equal(authBlocked.status, 429);
    assert.ok(Number(authBlocked.headers.get('retry-after')) > 0);
    assert.match(authBlocked.data.error, /انتظر شوي/);

    const ad = await req(base, '/api/listings', { method: 'POST', token: seller,
      body: { title: 'جوال جدار الحماية', category: 'electronics', city: 'الرياض', price: 500, description: 'نظيف' } });
    assert.equal(ad.status, 201);
    const publishBlocked = await req(base, '/api/listings', { method: 'POST', token: seller,
      body: { title: 'إعلان ثانٍ مختلف', category: 'electronics', city: 'جدة', price: 700, description: 'ثانٍ' } });
    assert.equal(publishBlocked.status, 429);
    assert.match(publishBlocked.data.error, /نشر الإعلانات/);

    const conv = await req(base, '/api/conversations', { method: 'POST', token: buyer,
      body: { listingId: ad.data.listing.id } });
    assert.equal(conv.status, 200);
    assert.equal((await req(base, '/api/conversations/' + conv.data.conversation.id + '/messages',
      { method: 'POST', token: buyer, body: { text: 'هل هو متاح؟' } })).status, 201);
    const messageBlocked = await req(base, '/api/conversations/' + conv.data.conversation.id + '/messages',
      { method: 'POST', token: buyer, body: { text: 'رسالة إضافية' } });
    assert.equal(messageBlocked.status, 429);
    assert.match(messageBlocked.data.error, /الرسائل/);

    assert.equal((await req(base, '/api/listings/' + ad.data.listing.id + '/report',
      { method: 'POST', token: buyer, body: { reason: 'وصف يحتاج مراجعة' } })).status, 201);
    const reportBlocked = await req(base, '/api/listings/' + ad.data.listing.id + '/report',
      { method: 'POST', token: buyer, body: { reason: 'بلاغ ثانٍ' } });
    assert.equal(reportBlocked.status, 429);
    assert.match(reportBlocked.data.error, /البلاغات/);
  } finally { server.close(); }
});

test('v73 جدار الحماية: حد حجم الطلب وسبام النص المكرر والروابط', async () => {
  const { server, base } = await start({ spamRepeatLimit: 2 });
  try {
    const bigAuth = await req(base, '/api/login', { method: 'POST',
      body: JSON.stringify({ username: 'x', password: 'y'.repeat(20000) }) });
    assert.equal(bigAuth.status, 413);
    assert.match(bigAuth.data.error, /أكبر من المسموح/);

    const seller = await makeUser(base, 'spam.seller');
    const buyer = await makeUser(base, 'spam.buyer');
    const ad = await req(base, '/api/listings', { method: 'POST', token: seller,
      body: { title: 'سلعة اختبار السبام', category: 'electronics', city: 'الرياض', price: 300, description: 'للاختبار' } });
    assert.equal(ad.status, 201);
    const conv = await req(base, '/api/conversations', { method: 'POST', token: buyer,
      body: { listingId: ad.data.listing.id } });
    const send = (text) => req(base, '/api/conversations/' + conv.data.conversation.id + '/messages',
      { method: 'POST', token: buyer, body: { text } });
    assert.equal((await send('نفس الرسالة')).status, 201);
    assert.equal((await send('نفس الرسالة')).status, 201);
    const repeated = await send('نفس الرسالة');
    assert.equal(repeated.status, 429);
    assert.match(repeated.data.error, /كررت نفس النص واجد/);

    const links = await req(base, '/api/listings/' + ad.data.listing.id + '/comments',
      { method: 'POST', token: buyer, body: { text: Array(9).fill('https://example.com').join(' ') } });
    assert.equal(links.status, 429);
    assert.match(links.data.error, /الروابط في النص كثيرة/);
  } finally { server.close(); }
});
