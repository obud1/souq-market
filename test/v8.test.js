'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

async function start(options) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-v8-'));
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
async function makeUser(base, email, name) {
  assert.equal((await req(base, '/api/register', { method: 'POST', body: { name: name || 'مستخدم', email, password: 'secret123' } })).status, 201);
  const login = await req(base, '/api/login', { method: 'POST', body: { email, password: 'secret123' } });
  assert.equal(login.status, 200);
  return { token: login.data.token, user: login.data.user };
}

test('v8: تعليقات الإعلان — دخول مطلوب، نشر، ظهور في التفاصيل، وحظر العبارات', async () => {
  const { app, base } = await start();
  try {
    assert.equal((await req(base, '/health')).data.version, 8);
    const seller = await makeUser(base, 'seller8@example.com', 'بائع ثمانية');
    const buyer = await makeUser(base, 'buyer8@example.com', 'شاري ثمانية');
    const created = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'كامري 2020 نظيفة', category: 'cars', city: 'الرياض', price: 60000,
      description: 'فحص كامل', specs: { brand: 'تويوتا', model: 'كامري', year: 2020 } } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    const id = created.data.listing.id;

    // بدون دخول يُرفض
    assert.equal((await req(base, '/api/listings/' + id + '/comments', { method: 'POST', body: { text: 'مرحبا' } })).status, 401);
    // نص فارغ يُرفض
    assert.equal((await req(base, '/api/listings/' + id + '/comments', { method: 'POST', token: buyer.token, body: { text: '   ' } })).status, 400);
    // عبارة محظورة تُحجب
    assert.equal((await req(base, '/api/listings/' + id + '/comments', { method: 'POST', token: buyer.token, body: { text: 'حوّل خارج التطبيق' } })).status, 400);
    // إعلان غير موجود
    assert.equal((await req(base, '/api/listings/nope-123/comments', { method: 'POST', token: buyer.token, body: { text: 'مرحبا' } })).status, 404);

    const posted = await req(base, '/api/listings/' + id + '/comments', { method: 'POST', token: buyer.token,
      body: { text: 'هل السعر قابل للتفاوض؟ <script>alert(1)</script>' } });
    assert.equal(posted.status, 201, JSON.stringify(posted.data));
    assert.equal(posted.data.comment.userName, 'شاري ثمانية');
    assert.equal(posted.data.comments.length, 1);

    const detail = await req(base, '/api/listings/' + id, { token: buyer.token });
    assert.equal(detail.status, 200);
    assert.equal(detail.data.comments.length, 1);
    assert.match(detail.data.comments[0].text, /قابل للتفاوض/);
    assert.equal(detail.data.listing.commentCount, 1);
    assert.equal(detail.data.sellerFollowers, 0);
    assert.equal(detail.data.isFollowingSeller, false);

    // البائع وصله إشعار بالتعليق
    const notifs = await req(base, '/api/my/notifications', { token: seller.token });
    assert.ok(notifs.data.notifications.some(n => n.type === 'comment'));
  } finally { app.server.close(); }
});

test('v8: متابعة البائع — تبديل، عدّاد، منع متابعة النفس، وظهورها في صفحة البائع والتفاصيل', async () => {
  const { app, base } = await start();
  try {
    const seller = await makeUser(base, 'followed@example.com', 'بائع متابَع');
    const fan = await makeUser(base, 'fan@example.com', 'متابِع');
    const created = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'جوال للبيع', category: 'electronics', city: 'جدة', price: 1500, description: 'حالة ممتازة' } });
    assert.equal(created.status, 201);
    const sid = seller.user.id;

    assert.equal((await req(base, '/api/sellers/' + sid + '/follow', { method: 'POST', body: {} })).status, 401);
    assert.equal((await req(base, '/api/sellers/' + sid + '/follow', { method: 'POST', token: seller.token, body: {} })).status, 400);
    assert.equal((await req(base, '/api/sellers/seed-seller-1/follow', { method: 'POST', token: fan.token, body: {} })).status, 404);

    const on = await req(base, '/api/sellers/' + sid + '/follow', { method: 'POST', token: fan.token, body: {} });
    assert.equal(on.status, 200);
    assert.deepEqual({ following: on.data.following, followersCount: on.data.followersCount }, { following: true, followersCount: 1 });

    const page = await req(base, '/api/sellers/' + sid, { token: fan.token });
    assert.equal(page.data.seller.followersCount, 1);
    assert.equal(page.data.seller.isFollowing, true);
    assert.equal(page.data.listings.length, 1);

    const detail = await req(base, '/api/listings/' + created.data.listing.id, { token: fan.token });
    assert.equal(detail.data.sellerFollowers, 1);
    assert.equal(detail.data.isFollowingSeller, true);
    assert.equal(detail.data.listing.sellerFollowers, 1);

    const off = await req(base, '/api/sellers/' + sid + '/follow', { method: 'POST', token: fan.token, body: {} });
    assert.deepEqual({ following: off.data.following, followersCount: off.data.followersCount }, { following: false, followersCount: 0 });
  } finally { app.server.close(); }
});

test('v8: فلترة السيارات بالشركة والموديل والسنة والمدينة + أصول التخطيط الجديد v18', async () => {
  const { app, base } = await start();
  try {
    const seller = await makeUser(base, 'cars8@example.com', 'بائع سيارات');
    const mk = (title, city, brand, model, year) => req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title, category: 'cars', city, price: 50000, description: 'وصف', specs: { brand, model, year } } });
    assert.equal((await mk('كامري الرياض 2020', 'الرياض', 'تويوتا', 'كامري', 2020)).status, 201);
    assert.equal((await mk('كامري جدة 2021', 'جدة', 'تويوتا', 'كامري', 2021)).status, 201);
    assert.equal((await mk('النترا الرياض 2020', 'الرياض', 'هيونداي', 'النترا', 2020)).status, 201);

    const q = '/api/listings?category=cars&city=' + encodeURIComponent('الرياض')
      + '&spec_brand=' + encodeURIComponent('تويوتا') + '&spec_model=' + encodeURIComponent('كامري') + '&spec_year=2020';
    const rows = await req(base, q);
    assert.equal(rows.data.listings.length, 1);
    assert.equal(rows.data.listings[0].title, 'كامري الرياض 2020');

    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=21/);
    assert.match(home, /styles\.css\?v=21/);
    assert.match(home, /id="bottomNav"/);
    assert.match(home, /كل الأقسام/);
    assert.match(home, /انشر إعلان/);
    assert.match(home, /الإشعارات/);
    assert.match(home, /الرسائل/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v21/);

    const js = await (await fetch(base + '/app.js?v=21')).text();
    assert.match(js, /cat-tiles/);
    assert.match(js, /chips-row/);
    assert.match(js, /setBrand/);
    assert.match(js, /setModel/);
    assert.match(js, /yearFilter/);
    assert.match(js, /listing-list/);
    assert.match(js, /التعليقات/);
    assert.match(js, /postComment/);
    assert.match(js, /followSeller/);
    assert.match(js, /متابعة العروض المشابهة/);
    assert.match(js, /مراسلة/);
    assert.doesNotMatch(js, /\?\./); // توافق ES2018
    assert.doesNotMatch(js, /catch \{/);

    const css = await (await fetch(base + '/styles.css?v=21')).text();
    assert.match(css, /#bottomNav/);
    assert.match(css, /\.gallery img\{[^}]*width:100%/);
    assert.match(css, /\.listing-list \.card \.thumb\{[^}]*width:160px[^}]*object-fit:cover/);
  } finally { app.server.close(); }
});

test('v8: لوجو البائع/المعرض — رفع، ظهور في الإعلان والتفاصيل وصفحة البائع، وحذف', async () => {
  const { app, base } = await start();
  try {
    const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';
    const seller = await makeUser(base, 'logo@example.com', 'معرض اللوجو');
    const created = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'سيارة المعرض', category: 'cars', city: 'الرياض', price: 70000, description: 'وصف',
      specs: { brand: 'تويوتا', model: 'كامري', year: 2022 } } });
    assert.equal(created.status, 201);
    const listingId = created.data.listing.id;
    assert.equal(created.data.listing.sellerLogo, null);

    // بدون دخول يُرفض الرفع والحذف
    assert.equal((await req(base, '/api/me/logo', { method: 'POST', body: { image: PNG } })).status, 401);
    assert.equal((await req(base, '/api/me/logo', { method: 'DELETE' })).status, 401);
    // صورة غير صالحة / توقيع لا يطابق / بدون صورة
    assert.equal((await req(base, '/api/me/logo', { method: 'POST', token: seller.token, body: { image: 'not-an-image' } })).status, 400);
    assert.equal((await req(base, '/api/me/logo', { method: 'POST', token: seller.token,
      body: { image: 'data:image/png;base64,aGVsbG8gd29ybGQ=' } })).status, 400);
    assert.equal((await req(base, '/api/me/logo', { method: 'POST', token: seller.token, body: {} })).status, 400);

    const up = await req(base, '/api/me/logo', { method: 'POST', token: seller.token, body: { image: PNG } });
    assert.equal(up.status, 200, JSON.stringify(up.data));
    assert.match(up.data.logo, /^\/uploads\/[a-f0-9]{32}\.png$/);
    assert.equal(up.data.sellerLogo, up.data.logo);

    // يظهر في حسابي وقائمة الإعلانات والتفاصيل وصفحة البائع
    assert.equal((await req(base, '/api/me', { token: seller.token })).data.logo, up.data.logo);
    const rows = await req(base, '/api/listings?category=cars');
    assert.equal(rows.data.listings.find(l => l.id === listingId).sellerLogo, up.data.logo);
    const detail = await req(base, '/api/listings/' + listingId);
    assert.equal(detail.data.listing.sellerLogo, up.data.logo);
    assert.equal(detail.data.sellerLogo, up.data.logo);
    const page = await req(base, '/api/sellers/' + seller.user.id);
    assert.equal(page.data.seller.logo, up.data.logo);
    assert.equal(page.data.seller.sellerLogo, up.data.logo);
    assert.equal(page.data.listings[0].sellerLogo, up.data.logo);
    // الصورة نفسها تُقدَّم
    assert.equal((await fetch(base + up.data.logo)).status, 200);

    // واجهة الرفع موجودة والأصول ما زالت v18
    const js = await (await fetch(base + '/app.js?v=21')).text();
    assert.match(js, /pickLogo/);
    assert.match(js, /removeLogo/);
    assert.match(js, /sellerLogo/);
    assert.match(js, /لوجو المعرض/);
    assert.doesNotMatch(js, /\?\./);
    const css = await (await fetch(base + '/styles.css?v=21')).text();
    assert.match(css, /\.seller-mini/);
    assert.match(css, /\.seller-logo-img\{[^}]*object-fit:cover/);

    // الحذف يرجّع الحرف الأول (null في كل الحمولات)
    const del = await req(base, '/api/me/logo', { method: 'DELETE', token: seller.token });
    assert.equal(del.status, 200);
    assert.equal(del.data.logo, null);
    assert.equal((await req(base, '/api/me', { token: seller.token })).data.logo, null);
    assert.equal((await req(base, '/api/listings/' + listingId)).data.listing.sellerLogo, null);
    assert.equal((await req(base, '/api/sellers/' + seller.user.id)).data.seller.sellerLogo, null);
  } finally { app.server.close(); }
});

test('كل مدن ومحافظات السعودية في القائمة وتقبل النشر بها، والأصول v21', async () => {
  const { app, base } = await start();
  try {
    const meta = (await req(base, '/api/meta')).data;
    assert.ok(meta.cities.length >= 100, 'cities=' + meta.cities.length);
    assert.equal(new Set(meta.cities).size, meta.cities.length);
    // الأسماء القديمة كما هي حتى لا تتأثر الإعلانات الحالية
    for (const c of ['الرياض', 'جدة', 'مكة المكرمة', 'المدينة المنورة', 'الدمام', 'الخبر', 'الطائف', 'تبوك', 'أبها', 'حائل', 'القصيم', 'جازان']) {
      assert.ok(meta.cities.includes(c), c);
    }
    // عواصم المناطق ومحافظات من كل منطقة
    for (const c of ['بريدة', 'عرعر', 'نجران', 'الباحة', 'سكاكا', 'الخرج', 'رابغ', 'ينبع', 'الأحساء', 'خميس مشيط', 'أملج', 'رفحاء', 'صبيا', 'شرورة', 'بلجرشي', 'القريات']) {
      assert.ok(meta.cities.includes(c), c);
    }
    const seller = await makeUser(base, 'cities@example.com', 'بائع المدن');
    const created = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'جوال في سكاكا', category: 'electronics', city: 'سكاكا', price: 500, description: 'وصف' } });
    assert.equal(created.status, 201, JSON.stringify(created.data));
    assert.equal(created.data.listing.city, 'سكاكا');
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=21/);
    assert.match(home, /styles\.css\?v=21/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v21/);
  } finally { app.server.close(); }
});
