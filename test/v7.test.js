'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { createApp } = require('../src/server');

const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

async function start(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-v7-'));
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
async function makeUser(base, email) {
  assert.equal((await req(base, '/api/register', { method: 'POST', body: { name: 'مستخدم', email, password: 'secret123', termsAccepted: true } })).status, 201);
  const login = await req(base, '/api/login', { method: 'POST', body: { email, password: 'secret123' } });
  assert.equal(login.status, 200);
  return login.data.token;
}

test('v7: صور إعلان مفتوحة العدد أكثر من 5، وإعلانات مشابهة، وعمولة 2% ديناميكية', async () => {
  const { app, base } = await start({ commissionRate: 0.02 });
  try {
    const health = await req(base, '/health');
    assert.equal(health.data.version, 8);
    assert.equal(health.data.persistence.mode, 'file');
    const meta = await req(base, '/api/meta');
    assert.equal(meta.data.commissionRate, 0.02);
    assert.equal(meta.data.maxImages, null); // عدد مفتوح
    assert.equal(meta.data.googleEnabled, false);
    assert.equal((await req(base, '/api/auth/google')).status, 404); // زر مخفي/غير مفعّل بدون إعداد

    const token = await makeUser(base, 'photos@example.com');
    const created = await req(base, '/api/listings', { method: 'POST', token, body: {
      title: 'سيارة بصور كثيرة', category: 'cars', city: 'الرياض', price: 10000,
      description: 'صور من كل الزوايا', images: Array(8).fill(PNG),
      specs: { brand: 'تويوتا', model: 'كامري', year: 2020 } } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.listing.images.length, 8);

    const edited = await req(base, '/api/listings/' + created.data.listing.id, { method: 'PATCH', token, body: {
      images: created.data.listing.images.concat(Array(4).fill(PNG)) } });
    assert.equal(edited.status, 200, JSON.stringify(edited.data));
    assert.equal(edited.data.listing.images.length, 12);

    const other = await req(base, '/api/listings', { method: 'POST', token, body: {
      title: 'كامري أخرى', category: 'cars', city: 'الرياض', price: 11000, description: 'مشابهة',
      specs: { brand: 'تويوتا', model: 'كامري', year: 2021 } } });
    assert.equal(other.status, 201);
    const detail = await req(base, '/api/listings/' + created.data.listing.id);
    assert.ok(detail.data.similar.some(l => l.id === other.data.listing.id));

    const js = await (await fetch(base + '/app.js?v=73')).text();
    assert.match(js, /إعلانات مشابهة/);
    assert.match(js, /عدد مفتوح/);
    assert.match(js, /pctText\(meta\.commissionRate\)/);
    assert.doesNotMatch(js, /عمولة المنصة 5%/);
    assert.doesNotMatch(js, /\?\./); // توافق متصفح أندرويد قديم
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=73/);
    assert.match(home, /المزيد/);
  } finally { app.server.close(); }
});

// ---- جوجل بمحاكاة كاملة: توقيع RS256 حقيقي بمفاتيح اختبار ----
function googleMock(profile) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
  const jwk = publicKey.export({ format: 'jwk' });
  jwk.kid = 'test-kid'; jwk.alg = 'RS256'; jwk.use = 'sig';
  const b64url = (x) => Buffer.from(x).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  let nonce = '';
  const fetchImpl = async (url, opts) => {
    url = String(url);
    if (url.includes('oauth2.googleapis.com/token')) {
      const now = Math.floor(Date.now() / 1000);
      const head = b64url(JSON.stringify({ alg: 'RS256', kid: 'test-kid', typ: 'JWT' }));
      const body = b64url(JSON.stringify({ iss: 'https://accounts.google.com', aud: 'test-client-id',
        sub: profile.sub, email: profile.email, email_verified: profile.verified,
        name: profile.name, nonce, iat: now, exp: now + 3600 }));
      const sig = crypto.sign('RSA-SHA256', Buffer.from(head + '.' + body), privateKey);
      const idToken = head + '.' + body + '.' + b64url(sig);
      return { ok: true, status: 200, json: async () => ({ access_token: 'at', id_token: idToken }) };
    }
    if (url.includes('oauth2/v3/certs')) return { ok: true, status: 200, json: async () => ({ keys: [jwk] }) };
    if (url.includes('openidconnect.googleapis.com/v1/userinfo'))
      return { ok: true, status: 200, json: async () => ({ sub: profile.sub, email: profile.email, email_verified: profile.verified, name: profile.name }) };
    throw new Error('unexpected fetch ' + url);
  };
  return { fetchImpl, setNonce: (n) => { nonce = n; } };
}
async function googleFlow(base, mock) {
  const startRes = await req(base, '/api/auth/google');
  assert.equal(startRes.status, 302);
  const loc = new URL(startRes.headers.get('location'));
  assert.equal(loc.hostname, 'accounts.google.com');
  assert.equal(loc.searchParams.get('code_challenge_method'), 'S256');
  mock.setNonce(loc.searchParams.get('nonce'));
  const cookie = (startRes.headers.get('set-cookie') || '').split(';')[0];
  assert.match(cookie, /^ghali_oauth=/);
  return req(base, '/api/auth/google/callback?code=abc&state=' + encodeURIComponent(loc.searchParams.get('state')),
    { headers: { Cookie: cookie } });
}

test('v7: دخول جوجل ينشئ حسابًا ويربط بالإيميل الموجود ولا يكرر', async () => {
  const profile = { sub: 'google-sub-1', email: 'obud.google@example.com', verified: true, name: 'عبود جوجل' };
  const mock = googleMock(profile);
  const { app, base } = await start({ googleClientId: 'test-client-id', googleClientSecret: 'test-secret',
    googleRedirectUri: 'http://127.0.0.1/api/auth/google/callback', fetchImpl: mock.fetchImpl });
  try {
    assert.equal((await req(base, '/api/meta')).data.googleEnabled, true);
    // حالة خاطئة تُرفض
    const bad = await req(base, '/api/auth/google/callback?code=x&state=wrong', { headers: { Cookie: 'ghali_oauth=bad' } });
    assert.equal(bad.status, 302);
    assert.match(bad.headers.get('location'), /authError=google/);

    const cb = await googleFlow(base, mock);
    assert.equal(cb.status, 302, cb.text);
    assert.equal(cb.headers.get('location'), '/');
    const cookies = cb.headers.getSetCookie ? cb.headers.getSetCookie() : [cb.headers.get('set-cookie')];
    const session = cookies.join(';').match(/ghali_session=([^;]+)/)[1];
    const me = await req(base, '/api/me', { headers: { Cookie: 'ghali_session=' + session } });
    assert.equal(me.status, 200);
    assert.equal(me.data.email, profile.email);
    assert.equal(me.data.name, 'عبود جوجل');
    // دخول ثانٍ بنفس الحساب لا ينشئ مستخدمًا جديدًا
    const before = app.store.users.length;
    const cb2 = await googleFlow(base, mock);
    assert.equal(cb2.status, 302);
    assert.equal(app.store.users.length, before);
    // حساب جوجل بلا كلمة مرور لا يدخل بالإيميل/كلمة مرور
    assert.equal((await req(base, '/api/login', { method: 'POST', body: { email: profile.email, password: 'secret123' } })).status, 401);
  } finally { app.server.close(); }

  // ربط بحساب إيميل موجود + رفض إيميل غير موثق
  const mock2 = googleMock({ sub: 'google-sub-2', email: 'linked@example.com', verified: true, name: 'مرتبط' });
  const second = await start({ googleClientId: 'test-client-id', googleClientSecret: 'test-secret',
    googleRedirectUri: 'http://127.0.0.1/api/auth/google/callback', fetchImpl: mock2.fetchImpl });
  try {
    await makeUser(second.base, 'linked@example.com');
    const n = second.app.store.users.length;
    assert.equal((await googleFlow(second.base, mock2)).status, 302);
    assert.equal(second.app.store.users.length, n);
    assert.equal(second.app.store.users.find(u => u.email === 'linked@example.com').googleSub, 'google-sub-2');
  } finally { second.app.server.close(); }

  const mock3 = googleMock({ sub: 'google-sub-3', email: 'unverified@example.com', verified: false, name: 'غير موثق' });
  const third = await start({ googleClientId: 'test-client-id', googleClientSecret: 'test-secret',
    googleRedirectUri: 'http://127.0.0.1/api/auth/google/callback', fetchImpl: mock3.fetchImpl });
  try {
    const cb = await googleFlow(third.base, mock3);
    assert.match(cb.headers.get('location'), /authError=google/);
    assert.ok(!third.app.store.users.some(u => u.email === 'unverified@example.com'));
  } finally { third.app.server.close(); }
});

// ---- Supabase بمحاكاة: حالة + صور تبقى بعد «تحديث» (مجلد محلي جديد فارغ) ----
function supabaseMock() {
  const state = { row: null, objects: new Map(), posts: 0 };
  const fetchImpl = async (url, opts) => {
    url = String(url); opts = opts || {};
    if (url.includes('/rest/v1/ghali_state')) {
      if ((opts.method || 'GET') === 'GET')
        return { ok: true, status: 200, json: async () => (state.row ? [{ state: state.row }] : []) };
      state.posts++;
      state.row = JSON.parse(opts.body)[0].state;
      return { ok: true, status: 201, json: async () => [] };
    }
    const m = url.match(/\/storage\/v1\/object\/[^/]+\/(.+)$/);
    if (m) {
      const name = decodeURIComponent(m[1]);
      if ((opts.method || 'GET') === 'POST') { state.objects.set(name, Buffer.from(opts.body)); return { ok: true, status: 200, json: async () => ({}) }; }
      const buf = state.objects.get(name);
      if (!buf) return { ok: false, status: 404, json: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
      return { ok: true, status: 200, json: async () => ({}),
        arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) };
    }
    throw new Error('unexpected fetch ' + url);
  };
  return { state, fetchImpl };
}

test('v7: الحفظ الخارجي يحفظ البيانات والصور معًا عبر تحديث كامل', async () => {
  const mock = supabaseMock();
  const opts = { supabaseUrl: 'https://example.supabase.co', supabaseKey: 'test-service-key', fetchImpl: mock.fetchImpl };
  const first = await start(opts);
  let photoPath;
  try {
    assert.equal((await req(first.base, '/health')).data.persistence.mode, 'supabase');
    const token = await makeUser(first.base, 'persist@example.com');
    const created = await req(first.base, '/api/listings', { method: 'POST', token, body: {
      title: 'إعلان ثابت', category: 'electronics', city: 'جدة', price: 500, description: 'يبقى بعد التحديث',
      images: [PNG, PNG] } });
    assert.equal(created.status, 201);
    photoPath = created.data.listing.images[0];
    const flushed = await first.app.flushPersistence();
    assert.equal(flushed.pendingPhotos, 0);
    assert.equal(flushed.lastError, null);
    assert.ok(mock.state.row.listings.some(l => l.title === 'إعلان ثابت'));
    assert.equal(mock.state.objects.size, 2);
  } finally { first.app.server.close(); }

  // محاكاة تحديث Railway: مجلد محلي جديد تمامًا، نفس قاعدة البيانات الخارجية
  const second = await start(opts);
  try {
    const listings = await req(second.base, '/api/listings?q=' + encodeURIComponent('إعلان ثابت'));
    assert.equal(listings.data.listings.length, 1);
    assert.equal(listings.data.listings[0].images.length, 2);
    const photo = await fetch(second.base + photoPath);
    assert.equal(photo.status, 200);
    assert.match(photo.headers.get('content-type'), /image\/png/);
    // الحساب نفسه ما زال يعمل
    const login = await req(second.base, '/api/login', { method: 'POST', body: { email: 'persist@example.com', password: 'secret123' } });
    assert.equal(login.status, 200);
  } finally { second.app.server.close(); }
});

test('v7: فشل قراءة الحفظ الخارجي لا يمسح البيانات الخارجية', async () => {
  let posts = 0;
  const fetchImpl = async (url, opts) => {
    if (String(url).includes('/rest/v1/ghali_state') && opts && opts.method === 'POST') posts++;
    return { ok: false, status: 500, json: async () => ({}) };
  };
  const { app, base } = await start({ supabaseUrl: 'https://example.supabase.co', supabaseKey: 'k', fetchImpl });
  try {
    const health = await req(base, '/health');
    assert.equal(health.data.persistence.mode, 'supabase');
    assert.equal(health.data.persistence.ready, false);
    assert.equal(health.data.persistence.degraded, true);
    await app.flushPersistence();
    assert.equal(posts, 0); // لا كتابة فوق بيانات لم تُقرأ
  } finally { app.server.close(); }
});
