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
  assert.equal((await req(base, '/api/register', { method: 'POST', body: { name: name || 'مستخدم', email, password: 'secret123', termsAccepted: true } })).status, 201);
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
    assert.match(home, /app\.js\?v=75/);
    assert.match(home, /styles\.css\?v=75/);
    assert.match(home, /id="bottomNav"/);
    assert.match(home, /كل الأقسام/);
    assert.match(home, /انشر إعلان/);
    assert.match(home, /الإشعارات/);
    assert.match(home, /الرسائل/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v75/);

    const js = await (await fetch(base + '/app.js?v=75')).text();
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

    const css = await (await fetch(base + '/styles.css?v=75')).text();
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
    const js = await (await fetch(base + '/app.js?v=75')).text();
    assert.match(js, /pickLogo/);
    assert.match(js, /removeLogo/);
    assert.match(js, /sellerLogo/);
    assert.match(js, /لوجو المعرض/);
    assert.doesNotMatch(js, /\?\./);
    const css = await (await fetch(base + '/styles.css?v=75')).text();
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

test('كل مدن ومحافظات السعودية في القائمة وتقبل النشر بها، والأصول v25', async () => {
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
    assert.match(home, /app\.js\?v=75/);
    assert.match(home, /styles\.css\?v=75/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v75/);
  } finally { app.server.close(); }
});

test('رقم تواصل البائع — حفظ وإظهار/إخفاء، والمخفي لا يظهر في أي حمولة عامة', async () => {
  const { app, base } = await start();
  try {
    const seller = await makeUser(base, 'phone@example.com', 'بائع الرقم');
    const created = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'جوال للبيع', category: 'electronics', city: 'الرياض', price: 900, description: 'وصف' } });
    assert.equal(created.status, 201);
    const listingId = created.data.listing.id;
    assert.equal(created.data.listing.sellerPhone, null);
    // متجر حتى نفحص حمولة المتجر أيضًا
    assert.equal((await req(base, '/api/my/store', { method: 'POST', token: seller.token,
      body: { name: 'معرض الرقم', logo: '🏪', description: '' } })).status, 200);

    const payloads = async () => ({
      list: await req(base, '/api/listings?category=electronics'),
      detail: await req(base, '/api/listings/' + listingId),
      page: await req(base, '/api/sellers/' + seller.user.id),
      store: await req(base, '/api/stores/' + seller.user.id),
    });
    const assertHidden = async (digits) => {
      const p = await payloads();
      assert.equal(p.list.data.listings.find(l => l.id === listingId).sellerPhone, null);
      assert.equal(p.detail.data.listing.sellerPhone, null);
      assert.equal(p.detail.data.sellerPhone, null);
      assert.equal(p.page.data.seller.sellerPhone, null);
      assert.equal(p.page.data.listings[0].sellerPhone, null);
      assert.equal(p.store.data.store.sellerPhone, null);
      for (const r of [p.list, p.detail, p.page, p.store]) assert.ok(!r.text.includes(digits), 'تسرب الرقم المخفي');
    };

    // الافتراضي: لا رقم ولا إظهار، وبدون دخول يُرفض
    const me0 = (await req(base, '/api/me', { token: seller.token })).data;
    assert.equal(me0.phone, null);
    assert.equal(me0.showPhone, false);
    assert.equal((await req(base, '/api/me/phone', { method: 'POST', body: { phone: '0551234567', showPhone: true } })).status, 401);

    // تحقق: قصير/حروف/طويل جدًا/إظهار بدون رقم
    for (const bad of ['12345', '05abc34567', '+966551234567890123', '++966551234567']) {
      assert.equal((await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
        body: { phone: bad, showPhone: false } })).status, 400, bad);
    }
    assert.equal((await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { phone: '', showPhone: true } })).status, 200); // مسح صريح لا خطأ
    assert.equal((await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { showPhone: true } })).status, 400); // إظهار بدون رقم محفوظ

    // حفظ مخفي (مع مسافات وشرطات تُنظَّف) — صاحبه يراه في /api/me فقط
    const hidden = await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { phone: '055 123-4567', showPhone: false } });
    assert.equal(hidden.status, 200, JSON.stringify(hidden.data));
    assert.deepEqual({ phone: hidden.data.phone, showPhone: hidden.data.showPhone },
      { phone: '0551234567', showPhone: false });
    const me1 = (await req(base, '/api/me', { token: seller.token })).data;
    assert.equal(me1.phone, '0551234567');
    assert.equal(me1.showPhone, false);
    await assertHidden('0551234567');

    // إظهار بتبديل فقط (بدون إعادة إرسال الرقم) — يظهر في كل الحمولات
    const shown = await req(base, '/api/me/phone', { method: 'POST', token: seller.token, body: { showPhone: true } });
    assert.equal(shown.status, 200);
    assert.deepEqual({ phone: shown.data.phone, showPhone: shown.data.showPhone },
      { phone: '0551234567', showPhone: true });
    const p2 = await payloads();
    assert.equal(p2.list.data.listings.find(l => l.id === listingId).sellerPhone, '0551234567');
    assert.equal(p2.detail.data.listing.sellerPhone, '0551234567');
    assert.equal(p2.detail.data.sellerPhone, '0551234567');
    assert.equal(p2.page.data.seller.sellerPhone, '0551234567');
    assert.equal(p2.store.data.store.sellerPhone, '0551234567');

    // صيغة دولية تُحفظ كما هي مع +
    const intl = await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { phone: '+966 55 123 4567', showPhone: true } });
    assert.equal(intl.data.phone, '+966551234567');
    assert.equal((await req(base, '/api/listings/' + listingId)).data.sellerPhone, '+966551234567');

    // إخفاء من جديد: الرقم يبقى عند صاحبه ويختفي عن الجميع
    assert.equal((await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { phone: '+966551234567', showPhone: false } })).status, 200);
    assert.equal((await req(base, '/api/me', { token: seller.token })).data.phone, '+966551234567');
    await assertHidden('966551234567');

    // حذف الرقم بقيمة فارغة (حتى لو الإظهار مفعّل في الطلب)
    const cleared = await req(base, '/api/me/phone', { method: 'POST', token: seller.token,
      body: { phone: '', showPhone: true } });
    assert.equal(cleared.status, 200);
    assert.deepEqual({ phone: cleared.data.phone, showPhone: cleared.data.showPhone }, { phone: null, showPhone: false });
    assert.equal((await req(base, '/api/me', { token: seller.token })).data.phone, null);

    // واجهة الرقم وأزرار الاتصال/واتساب موجودة والأصول أصبحت v25
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=75/);
    const js = await (await fetch(base + '/app.js?v=75')).text();
    assert.match(js, /savePhone/);
    assert.match(js, /\/api\/me\/phone/);
    assert.match(js, /إظهار رقمي في إعلاناتي/);
    assert.match(js, /phoneButtonsHtml/);
    assert.match(js, /sellerPhone/);
    assert.match(js, /href="tel:/);
    assert.match(js, /https:\/\/wa\.me\//);
    assert.match(js, /اتصال/);
    assert.doesNotMatch(js, /\?\./); // توافق ES2018
    assert.doesNotMatch(js, /catch \{/);
    const css = await (await fetch(base + '/styles.css?v=75')).text();
    assert.match(css, /\.phone-toggle/);
    assert.match(css, /\.call-btn/);
    assert.match(css, /\.whatsapp-call-btn/);
  } finally { app.server.close(); }
});

test('اختيار الشحن: عن طريق التطبيق برسوم أو اتفاق مع البائع بدون رسوم، والعمولة على سعر السلعة فقط', async () => {
  const { app, base, dir } = await start({ commissionRate: 0.02 });
  let app2 = null;
  try {
    const meta = (await req(base, '/api/meta')).data;
    assert.equal(meta.shippingFee, 30);
    assert.equal(meta.shippingMethodLabels.platform, 'شحن عن طريق التطبيق');
    assert.equal(meta.shippingMethodLabels.agree, 'اتفاق مع البائع على الشحن/الاستلام');

    const seller = await makeUser(base, 'ship-seller@example.com', 'بائع الشحن');
    const buyer = await makeUser(base, 'ship-buyer@example.com', 'شاري الشحن');
    const mk = async (title, price) => {
      const r = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
        title, category: 'electronics', city: 'الرياض', price, description: 'اختبار شحن' } });
      assert.equal(r.status, 201, JSON.stringify(r.data));
      return r.data.listing;
    };

    // 1) شحن عن طريق التطبيق: +30 على الإجمالي، العمولة 2% من 1000 فقط
    const adPlatform = await mk('سلعة شحن التطبيق', 1000);
    const platform = await req(base, '/api/orders', { method: 'POST', token: buyer.token,
      body: { listingId: adPlatform.id, shippingMethod: 'platform' } });
    assert.equal(platform.status, 201, JSON.stringify(platform.data));
    assert.equal(platform.data.order.shippingMethod, 'platform');
    assert.equal(platform.data.order.shippingMethodLabel, 'شحن عن طريق التطبيق');
    assert.equal(platform.data.order.deliveryMethod, 'shipping');
    assert.equal(platform.data.order.shippingFee, 30);
    assert.equal(platform.data.order.totalHeld, 1040); // + حماية/دفع 10
    assert.equal(platform.data.order.commission, 20);
    assert.equal(platform.data.order.sellerPayout, 1010);

    // 2) اتفاق مع البائع: بدون رسوم شحن في التطبيق، نفس العمولة
    const adAgree = await mk('سلعة اتفاق الشحن', 1000);
    const agree = await req(base, '/api/orders', { method: 'POST', token: buyer.token,
      body: { listingId: adAgree.id, shippingMethod: 'agree' } });
    assert.equal(agree.status, 201, JSON.stringify(agree.data));
    assert.equal(agree.data.order.shippingMethod, 'agree');
    assert.equal(agree.data.order.shippingMethodLabel, 'اتفاق مع البائع على الشحن/الاستلام');
    assert.equal(agree.data.order.deliveryMethod, 'pickup');
    assert.equal(agree.data.order.shippingFee, 0);
    assert.equal(agree.data.order.totalHeld, 1010); // + حماية/دفع 10
    assert.equal(agree.data.order.commission, 20);
    assert.equal(agree.data.order.sellerPayout, 980);

    // الاختيار ظاهر للطرفين في صفقاتي
    for (const who of [buyer, seller]) {
      const orders = (await req(base, '/api/my/orders', { token: who.token })).data.orders;
      const p = orders.find(o => o.id === platform.data.order.id);
      const a = orders.find(o => o.id === agree.data.order.id);
      assert.equal(p.shippingMethod, 'platform');
      assert.match(p.shippingMethodLabel, /عن طريق التطبيق/);
      assert.equal(a.shippingMethod, 'agree');
      assert.match(a.shippingMethodLabel, /اتفاق مع البائع/);
    }

    // توافق خلفي للإدخال القديم وغياب الاختيار وقيمة غير صالحة
    const adLegacy = await mk('سلعة إدخال قديم', 500);
    const legacy = await req(base, '/api/orders', { method: 'POST', token: buyer.token,
      body: { listingId: adLegacy.id, deliveryMethod: 'shipping' } });
    assert.equal(legacy.data.order.shippingMethod, 'platform');
    assert.equal(legacy.data.order.totalHeld, 535); // 500+30+حماية/دفع 5
    const adDefault = await mk('سلعة بدون اختيار', 500);
    const dflt = await req(base, '/api/orders', { method: 'POST', token: buyer.token,
      body: { listingId: adDefault.id, shippingMethod: 'fast' } });
    assert.equal(dflt.data.order.shippingMethod, 'agree');
    assert.equal(dflt.data.order.shippingFee, 0);
    assert.equal(dflt.data.order.totalHeld, 505); // 500+حماية/دفع 5

    // العروض تحمل الاختيار ويُبنى عليه الضمان عند القبول
    const adOffer = await mk('سلعة عرض شحن', 1000);
    const offer = await req(base, '/api/offers', { method: 'POST', token: buyer.token,
      body: { listingId: adOffer.id, amount: 800, shippingMethod: 'platform' } });
    assert.equal(offer.status, 201, JSON.stringify(offer.data));
    assert.equal(offer.data.offer.shippingMethod, 'platform');
    const sellerOffers = (await req(base, '/api/my/offers', { token: seller.token })).data.offers;
    assert.match(sellerOffers.find(o => o.id === offer.data.offer.id).shippingMethodLabel, /عن طريق التطبيق/);
    const accepted = await req(base, '/api/offers/' + offer.data.offer.id + '/accept',
      { method: 'POST', token: seller.token, body: {} });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
    assert.equal(accepted.data.order.shippingMethod, 'platform');
    assert.equal(accepted.data.order.totalHeld, 838); // 800+30+حماية/دفع 8
    assert.equal(accepted.data.order.commission, 16);
    assert.equal(accepted.data.order.sellerPayout, 814);

    // لا مزاد رسمي: الإنشاء والمزايدة مرفوضان، والسوم في التعليقات
    const auction = await req(base, '/api/listings', { method: 'POST', token: seller.token, body: {
      title: 'محاولة مزاد اتفاق شحن', category: 'electronics', city: 'الرياض', price: 400,
      description: '', type: 'auction', endsInMinutes: 60 } });
    assert.equal(auction.status, 400, JSON.stringify(auction.data));
    const bid = await req(base, '/api/listings/' + adOffer.id + '/bid',
      { method: 'POST', token: buyer.token, body: { amount: 450, shippingMethod: 'agree' } });
    assert.equal(bid.status, 400, JSON.stringify(bid.data));
    assert.match(bid.data.error, /التعليقات/);

    // واجهة الاختيار والبطاقات والأصول v25 (ES2018)
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=75/);
    assert.match(home, /styles\.css\?v=75/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v75/);
    const js = await (await fetch(base + '/app.js?v=75')).text();
    assert.match(js, /id="shippingMethod"/);
    assert.match(js, /value="platform">🚚 شحن عن طريق التطبيق/);
    assert.match(js, /value="agree">🤝 اتفاق مع البائع على الشحن\/الاستلام/);
    assert.match(js, /shippingMethod: \$\('#shippingMethod'\)\.value/);
    assert.match(js, /shippingMethodLabel\(o\)/);
    assert.doesNotMatch(js, /\?\./);
    assert.doesNotMatch(js, /catch \{/);

    // صفقات قديمة بلا shippingMethod تُرقّى عند إعادة التشغيل دون تغيير مجاميعها
    app.server.close();
    const file = path.join(dir, 'store.json');
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const o of saved.orders) delete o.shippingMethod;
    const oldDefault = saved.orders.find(o => o.id === dflt.data.order.id);
    delete oldDefault.deliveryMethod;
    fs.writeFileSync(file, JSON.stringify(saved));
    app2 = createApp({ dataFile: file, adminToken: 'test-admin', commissionRate: 0.02 });
    await app2.ready;
    await new Promise(r => app2.server.listen(0, r));
    const base2 = 'http://127.0.0.1:' + app2.server.address().port;
    const login = await req(base2, '/api/login', { method: 'POST',
      body: { email: 'ship-buyer@example.com', password: 'secret123' } });
    assert.equal(login.status, 200);
    const orders2 = (await req(base2, '/api/my/orders', { token: login.data.token })).data.orders;
    const p2 = orders2.find(o => o.id === platform.data.order.id);
    const a2 = orders2.find(o => o.id === agree.data.order.id);
    const d2 = orders2.find(o => o.id === dflt.data.order.id);
    assert.equal(p2.shippingMethod, 'platform');
    assert.equal(p2.totalHeld, 1040);
    assert.equal(a2.shippingMethod, 'agree');
    assert.equal(a2.totalHeld, 1010);
    assert.equal(d2.shippingMethod, 'agree');
    assert.equal(d2.totalHeld, 505);
  } finally {
    if (app2) app2.server.close();
    try { app.server.close(); } catch (e) {}
  }
});

test('خدمات النقل: تسجيل مقدمين وفلترة وإخفاء الرقم وطلب وقبول مجانًا في البداية (عمولة 0%) ورفض وإشعارات، والأصول v38', async () => {
  const { app, base } = await start();
  try {
    const carrier = await makeUser(base, 'carrier@example.com', 'أبو سطحه');
    const mover = await makeUser(base, 'mover@example.com', 'نقل العفش السريع');
    const customer = await makeUser(base, 'transport-customer@example.com', 'عميل النقل');
    const other = await makeUser(base, 'transport-other@example.com', 'شخص آخر');

    // meta يعرض الأنواع الأربعة وعمولة النقل 0% (مجانًا في البداية)
    const meta = (await req(base, '/api/meta')).data;
    assert.deepEqual(meta.transportTypes.map(t => t.id), ['car_carrier', 'furniture', 'animals', 'general']);
    assert.equal(meta.transportCommissionRate, 0);

    // بدون دخول لا تسجيل ولا طلبات
    assert.equal((await req(base, '/api/my/transport-provider', { method: 'POST', body: {
      type: 'car_carrier', city: 'الرياض', phone: '0551234567' } })).status, 401);
    assert.equal((await req(base, '/api/my/transport-provider')).status, 401);
    assert.equal((await req(base, '/api/my/transport-requests')).status, 401);

    // تحقق: نوع/مدينة/رقم غير صالح، ورقم مفقود
    for (const body of [
      { type: 'plane', city: 'الرياض', phone: '0551234567' },
      { type: 'car_carrier', city: 'مدينة وهمية', phone: '0551234567' },
      { type: 'car_carrier', city: 'الرياض', phone: '123' },
      { type: 'car_carrier', city: 'الرياض', phone: '' },
      { type: 'car_carrier', city: 'الرياض' },
    ]) {
      assert.equal((await req(base, '/api/my/transport-provider',
        { method: 'POST', token: carrier.token, body })).status, 400, JSON.stringify(body));
    }

    // تسجيل سطحة: الرقم ظاهر افتراضيًا للمقدم الجديد (اختيار صريح يقدر يقفله)
    const reg = await req(base, '/api/my/transport-provider', { method: 'POST', token: carrier.token, body: {
      type: 'car_carrier', city: 'الرياض', phone: '055 123-4567',
      description: 'سطحة هيدروليك داخل الرياض وخارجها، خدمة 24 ساعة' } });
    assert.equal(reg.status, 201, JSON.stringify(reg.data));
    assert.equal(reg.data.provider.typeLabel, 'سطحة نقل سيارات');
    assert.equal(reg.data.provider.phone, '0551234567');
    assert.equal(reg.data.provider.showPhone, true);
    assert.equal(reg.data.provider.active, true);
    const carrierId = reg.data.provider.id;

    // تسجيل نقل عفش في جدة برقم مخفي صراحة
    const reg2 = await req(base, '/api/my/transport-provider', { method: 'POST', token: mover.token, body: {
      type: 'furniture', city: 'جدة', phone: '+966559876543', showPhone: false,
      description: 'فك ونقل وتركيب عفش' } });
    assert.equal(reg2.status, 201, JSON.stringify(reg2.data));
    assert.equal(reg2.data.provider.phone, '+966559876543'); // صاحب الحساب يرى رقمه
    assert.equal(reg2.data.provider.showPhone, false);

    // القائمة العامة + الفلترة بالنوع والمدينة
    const all = await req(base, '/api/transport/providers');
    assert.equal(all.status, 200);
    assert.equal(all.data.providers.length, 2);
    assert.equal(all.data.commissionRate, 0);
    const shown = all.data.providers.find(p => p.id === carrierId);
    assert.equal(shown.phone, '0551234567');
    const hidden = all.data.providers.find(p => p.id === reg2.data.provider.id);
    assert.equal(hidden.phone, null);
    assert.ok(!all.text.includes('559876543'), 'الرقم المخفي لا يتسرب في نص الحمولة');
    const byType = await req(base, '/api/transport/providers?type=car_carrier');
    assert.deepEqual(byType.data.providers.map(p => p.id), [carrierId]);
    const byCity = await req(base, '/api/transport/providers?city=' + encodeURIComponent('جدة'));
    assert.deepEqual(byCity.data.providers.map(p => p.type), ['furniture']);
    assert.equal((await req(base, '/api/transport/providers?type=plane')).status, 400);
    assert.equal((await req(base, '/api/transport/providers?city=' + encodeURIComponent('وهمية'))).status, 400);

    // تحديث نفس الحساب لا يكرر المقدم، وإخفاء الرقم يخفيه من العامة فورًا
    const upd = await req(base, '/api/my/transport-provider', { method: 'POST', token: carrier.token, body: {
      type: 'car_carrier', city: 'الخرج', phone: '0551234567', showPhone: false,
      description: 'سطحة في الخرج والرياض', active: true } });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.provider.id, carrierId);
    assert.equal((await req(base, '/api/transport/providers')).data.providers.length, 2);
    let pub = await req(base, '/api/transport/providers?type=car_carrier');
    assert.equal(pub.data.providers[0].city, 'الخرج');
    assert.equal(pub.data.providers[0].phone, null);
    assert.ok(!pub.text.includes('0551234567'));
    // إعادة الإظهار + الرجوع للرياض
    assert.equal((await req(base, '/api/my/transport-provider', { method: 'POST', token: carrier.token, body: {
      type: 'car_carrier', city: 'الرياض', phone: '0551234567', showPhone: true,
      description: 'سطحة هيدروليك داخل الرياض وخارجها', active: true } })).status, 200);
    pub = await req(base, '/api/transport/providers?type=car_carrier&city=' + encodeURIComponent('الرياض'));
    assert.equal(pub.data.providers[0].phone, '0551234567');

    // إيقاف الخدمة يخفيها من العامة ويمنع الطلبات، وإعادة التفعيل ترجعها
    assert.equal((await req(base, '/api/my/transport-provider', { method: 'POST', token: mover.token, body: {
      type: 'furniture', city: 'جدة', phone: '+966559876543', showPhone: false, active: false } })).status, 200);
    assert.equal((await req(base, '/api/transport/providers?type=furniture')).data.providers.length, 0);
    assert.equal((await req(base, '/api/transport/providers/' + reg2.data.provider.id + '/requests',
      { method: 'POST', token: customer.token, body: { fromCity: 'جدة', toCity: 'مكة المكرمة', what: 'عفش شقة' } })).status, 404);
    assert.equal((await req(base, '/api/my/transport-provider', { method: 'POST', token: mover.token, body: {
      type: 'furniture', city: 'جدة', phone: '+966559876543', showPhone: false, active: true } })).status, 200);
    assert.equal((await req(base, '/api/transport/providers?type=furniture')).data.providers.length, 1);

    // طلب نقل: تحقق المدن والمحتوى، ومنع طلب النفس، ومنع التكرار المعلق
    assert.equal((await req(base, '/api/transport/providers/' + carrierId + '/requests',
      { method: 'POST', body: { fromCity: 'الرياض', toCity: 'جدة', what: 'سيارة' } })).status, 401);
    assert.equal((await req(base, '/api/transport/providers/' + carrierId + '/requests',
      { method: 'POST', token: carrier.token, body: { fromCity: 'الرياض', toCity: 'جدة', what: 'سيارتي' } })).status, 400);
    for (const body of [
      { fromCity: 'وهمية', toCity: 'جدة', what: 'سيارة' },
      { fromCity: 'الرياض', toCity: 'وهمية', what: 'سيارة' },
      { fromCity: 'الرياض', toCity: 'جدة', what: '   ' },
    ]) {
      assert.equal((await req(base, '/api/transport/providers/' + carrierId + '/requests',
        { method: 'POST', token: customer.token, body })).status, 400, JSON.stringify(body));
    }
    const sent = await req(base, '/api/transport/providers/' + carrierId + '/requests',
      { method: 'POST', token: customer.token, body: {
        fromCity: 'الرياض', toCity: 'جدة', what: 'سيارة كامري 2020', notes: 'السيارة لا تعمل، تحتاج سطحة هيدروليك' } });
    assert.equal(sent.status, 201, JSON.stringify(sent.data));
    assert.equal(sent.data.request.status, 'pending');
    assert.equal(sent.data.request.agreedPrice, null);
    assert.equal(sent.data.request.commissionRate, 0);
    assert.equal(sent.data.request.simulated, true);
    const requestId = sent.data.request.id;
    assert.equal((await req(base, '/api/transport/providers/' + carrierId + '/requests',
      { method: 'POST', token: customer.token, body: { fromCity: 'الرياض', toCity: 'جدة', what: 'سيارة كامري 2020' } })).status, 409);

    // إشعار للمقدم، والطلب ظاهر في الواردة عنده والصادرة عند العميل
    const carrierNotifs = await req(base, '/api/my/notifications', { token: carrier.token });
    assert.ok(carrierNotifs.data.notifications.some(n => n.type === 'transport' && n.refId === requestId));
    const carrierReqs = await req(base, '/api/my/transport-requests', { token: carrier.token });
    assert.equal(carrierReqs.data.received.length, 1);
    assert.equal(carrierReqs.data.received[0].customerName, 'عميل النقل');
    const customerReqs = await req(base, '/api/my/transport-requests', { token: customer.token });
    assert.equal(customerReqs.data.sent.length, 1);
    assert.equal(customerReqs.data.sent[0].providerPhone, '0551234567');

    // القبول من غير صاحب الطلب مرفوض، وبسعر غير صالح مرفوض
    assert.equal((await req(base, '/api/transport/requests/' + requestId + '/accept',
      { method: 'POST', token: other.token, body: { agreedPrice: 400 } })).status, 403);
    assert.equal((await req(base, '/api/transport/requests/' + requestId + '/accept',
      { method: 'POST', token: customer.token, body: { agreedPrice: 400 } })).status, 403);
    for (const agreedPrice of [0, -5, 'abc', null]) {
      assert.equal((await req(base, '/api/transport/requests/' + requestId + '/accept',
        { method: 'POST', token: carrier.token, body: { agreedPrice } })).status, 400);
    }

    // القبول بسعر 400: مجانًا في البداية، عمولة 0% = 0 وصافي المقدم 400 كاملًا (محاكاة)
    const accepted = await req(base, '/api/transport/requests/' + requestId + '/accept',
      { method: 'POST', token: carrier.token, body: { agreedPrice: 400 } });
    assert.equal(accepted.status, 200, JSON.stringify(accepted.data));
    assert.equal(accepted.data.request.status, 'accepted');
    assert.equal(accepted.data.request.agreedPrice, 400);
    assert.equal(accepted.data.request.commissionAmount, 0);
    assert.equal(accepted.data.request.providerNet, 400);
    assert.equal(accepted.data.request.simulated, true);
    // لا رد ثانٍ على نفس الطلب
    assert.equal((await req(base, '/api/transport/requests/' + requestId + '/decline',
      { method: 'POST', token: carrier.token, body: {} })).status, 409);
    // إشعار القبول للعميل فيه السعر والعمولة
    const customerNotifs = await req(base, '/api/my/notifications', { token: customer.token });
    assert.ok(customerNotifs.data.notifications.some(n => n.type === 'transport' && n.refId === requestId
      && n.text.includes('400') && n.text.includes('مجانًا في البداية') && n.text.includes('0%')));

    // السعر بكسور مع العمولة الصفرية: 333.33 × 0% = 0 وصافي المقدم 333.33 كاملًا
    const sent2 = await req(base, '/api/transport/providers/' + reg2.data.provider.id + '/requests',
      { method: 'POST', token: customer.token, body: { fromCity: 'جدة', toCity: 'مكة المكرمة', what: 'عفش شقة غرفتين' } });
    assert.equal(sent2.status, 201);
    assert.equal(sent2.data.request.providerPhone, null); // رقم المقدم مخفي فلا يظهر حتى في الطلب
    assert.ok(!sent2.text.includes('559876543'));
    const accepted2 = await req(base, '/api/transport/requests/' + sent2.data.request.id + '/accept',
      { method: 'POST', token: mover.token, body: { agreedPrice: 333.33 } });
    assert.equal(accepted2.data.request.commissionAmount, 0);
    assert.equal(accepted2.data.request.providerNet, 333.33);

    // الرفض: طلب ثالث يُرفض ويصل إشعار للعميل
    const sent3 = await req(base, '/api/transport/providers/' + carrierId + '/requests',
      { method: 'POST', token: other.token, body: { fromCity: 'الرياض', toCity: 'الدمام', what: 'دباب' } });
    assert.equal(sent3.status, 201);
    const declined = await req(base, '/api/transport/requests/' + sent3.data.request.id + '/decline',
      { method: 'POST', token: carrier.token, body: {} });
    assert.equal(declined.status, 200);
    assert.equal(declined.data.request.status, 'declined');
    assert.equal(declined.data.request.agreedPrice, null);
    assert.equal(declined.data.request.commissionAmount, null);
    const otherNotifs = await req(base, '/api/my/notifications', { token: other.token });
    assert.ok(otherNotifs.data.notifications.some(n => n.type === 'transport' && n.refId === sent3.data.request.id));
    assert.equal((await req(base, '/api/transport/requests/nope-123/accept',
      { method: 'POST', token: carrier.token, body: { agreedPrice: 100 } })).status, 404);

    // الواجهة: صفحة خدمات النقل والتسجيل والطلب والقبول، والأصول v38 (ES2018)
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=75/);
    assert.match(home, /styles\.css\?v=75/);
    assert.match(home, /data-view="transport"/);
    assert.match(home, /خدمات النقل/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v75/);
    const js = await (await fetch(base + '/app.js?v=75')).text();
    for (const hook of ['async function transport()', 'saveTransportProvider', 'submitTransportRequest',
      'transportRequestAct', 'toggleTransportRequest', 'setTransportFilter', 'سطحة نقل سيارات',
      'إظهار رقمي للعملاء', 'طلبات نقل وصلتني', 'السعر المتفق عليه', 'transportCommissionRate',
      'خدمات النقل مجانًا في البداية — عمولة المنصة 0%']) {
      assert.ok(js.includes(hook), hook);
    }
    assert.match(js, /phoneButtonsHtml\(p\.phone\)/);
    assert.doesNotMatch(js, /\?\./);
    assert.doesNotMatch(js, /catch \{/);
    const css = await (await fetch(base + '/styles.css?v=75')).text();
    assert.match(css, /\.transport-grid/);
    assert.match(css, /\.transport-card/);
    assert.match(css, /\.transport-filters/);
  } finally { app.server.close(); }
});
