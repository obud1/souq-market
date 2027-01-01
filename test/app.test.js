'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

let server, base, dataFile;
let now = Date.now();
const ADMIN = 'test-admin-token';

before(async () => {
  dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'souq-')), 'store.json');
  ({ server } = createApp({ dataFile, adminToken: ADMIN, commissionRate: 0.05, now: () => now }));
  await new Promise(r => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

async function req(p, { method = 'GET', body, token, admin } = {}) {
  const r = await fetch(base + p, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(admin ? { 'x-admin-token': admin } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => ({})) };
}
async function makeUser(username, name) {
  assert.equal((await req('/api/register', { method: 'POST', body: { username, name, password: 'secret123', termsAccepted: true } })).status, 201);
  const login = await req('/api/login', { method: 'POST', body: { username, password: 'secret123' } });
  assert.equal(login.status, 200);
  return login.data.token;
}

test('الصفحة الرئيسية والصحة والأقسام', async () => {
  const home = await fetch(base + '/');
  assert.equal(home.status, 200);
  assert.match(await home.text(), /غالي/);
  assert.equal((await req('/health')).data.ok, true);
  const meta = await req('/api/meta');
  assert.equal(meta.data.categories.length, 13);
  assert.deepEqual(meta.data.categories.map(c => c.name), ['سيارات', 'أجهزة', 'حيوانات', 'عقارات', 'أثاث', 'مستحضرات تجميل', 'معدات', 'أواني منزلية', 'ملابس وأزياء', 'ساعات ومجوهرات', 'ألعاب إلكترونية', 'خدمات', 'وظائف']);
  assert.equal(meta.data.commissionRate, 0.05);
});

test('الإعلانات التجريبية والبحث والتصفية', async () => {
  const all = await req('/api/listings');
  assert.ok(all.data.listings.length >= 12);
  const cars = await req('/api/listings?category=cars');
  assert.ok(cars.data.listings.every(l => l.category === 'cars'));
  const riyadh = await req('/api/listings?city=' + encodeURIComponent('الرياض'));
  assert.ok(riyadh.data.listings.every(l => l.city === 'الرياض'));
  const cheap = await req('/api/listings?maxPrice=1000');
  assert.ok(cheap.data.listings.every(l => l.price <= 1000));
  const q = await req('/api/listings?q=' + encodeURIComponent('كامري'));
  assert.equal(q.data.listings.length, 1);
});

test('الحسابات: تسجيل ودخول ورفض كلمة مرور خاطئة وتكرار اسم المستخدم', async () => {
  await makeUser('dup.user', 'مكرر');
  assert.equal((await req('/api/register', { method: 'POST', body: { username: 'dup.user', name: 'x', password: 'secret123', termsAccepted: true } })).status, 409);
  assert.equal((await req('/api/login', { method: 'POST', body: { username: 'dup.user', password: 'wrong-pass' } })).status, 401);
  assert.equal((await req('/api/my/listings')).status, 401);
});

test('الحسابات: إنشاء ودخول بالإيميل ومنع التكرار وعدم ظهوره علنًا', async () => {
  await makeUser('email.owner', 'صاحب اسم قديم');
  const created = await req('/api/register', { method: 'POST', body: { name: 'عبود بالإيميل', email: 'Email.Owner@Example.COM', password: 'secret123', termsAccepted: true } });
  assert.equal(created.status, 201);
  assert.equal(created.data.user.email, 'email.owner@example.com');
  assert.equal(created.data.user.username, 'email.owner-2'); // اسم داخلي فريد عند تعارض الجزء قبل @

  const login = await req('/api/login', { method: 'POST', body: { email: 'EMAIL.OWNER@example.com', password: 'secret123' } });
  assert.equal(login.status, 200);
  assert.equal(login.data.user.email, 'email.owner@example.com');
  const me = await req('/api/me', { token: login.data.token });
  assert.equal(me.data.email, 'email.owner@example.com');

  const duplicate = await req('/api/register', { method: 'POST', body: { name: 'مكرر', email: 'email.owner@EXAMPLE.com', password: 'secret123', termsAccepted: true } });
  assert.equal(duplicate.status, 409);
  assert.match(duplicate.data.error, /الإيميل مسجل من قبل/);
  const invalid = await req('/api/register', { method: 'POST', body: { name: 'خطأ', email: 'not-an-email', password: 'secret123', termsAccepted: true } });
  assert.equal(invalid.status, 400);
  assert.match(invalid.data.error, /إيميل صحيح/);

  const ad = await req('/api/listings', { method: 'POST', token: login.data.token,
    body: { title: 'إعلان اختبار خصوصية الإيميل', category: 'electronics', city: 'الرياض', price: 100, description: 'وصف' } });
  assert.equal(ad.status, 201);
  assert.equal(JSON.stringify(ad.data).includes('email.owner@example.com'), false);
  const seller = await req('/api/sellers/' + created.data.user.id);
  assert.equal(seller.status, 200);
  assert.equal(JSON.stringify(seller.data).includes('email.owner@example.com'), false);
});

test('نشر إعلان والمفضلة وإعلاناتي', async () => {
  const seller = await makeUser('seller1', 'بائع أول');
  const created = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'جوال اختبار للضمان', category: 'electronics', city: 'الرياض', price: 1000, description: 'وصف' } });
  assert.equal(created.status, 201);
  const mine = await req('/api/my/listings', { token: seller });
  assert.equal(mine.data.listings.length, 1);
  const fav = await req('/api/favorites/' + created.data.listing.id, { method: 'POST', token: seller });
  assert.equal(fav.data.favorite, true);
  assert.equal((await req('/api/favorites', { token: seller })).data.listings.length, 1);
});

test('مسار شراء كامل: حجز ← شحن ← تأكيد ← خصم عمولة 5% وتحويل البائع', async () => {
  const seller = await makeUser('seller2', 'بائع ثانٍ');
  const buyer = await makeUser('buyer2', 'شاري ثانٍ');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة ألف ريال', category: 'electronics', city: 'جدة', price: 1000, description: '' } })).data.listing;

  // البائع لا يشتري إعلانه
  assert.equal((await req('/api/orders', { method: 'POST', token: seller, body: { listingId: ad.id } })).status, 400);

  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  assert.equal(order.status, 'held');
  assert.equal(order.amount, 1000);
  assert.equal(order.commission, 50);       // عمولة 5%
  assert.equal(order.sellerAmount, 950);    // صافي البائع

  // لا تأكيد قبل الشحن، ولا شحن من الشاري
  assert.equal((await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} })).status, 409);
  assert.equal((await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: buyer, body: {} })).status, 403);

  const shipped = await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  assert.equal(shipped.data.order.status, 'shipped');
  assert.ok(shipped.data.order.confirmDeadline > now);

  const done = await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} });
  assert.equal(done.data.order.status, 'completed');

  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.totalCommission >= 50);
  assert.ok(stats.data.totalPayouts >= 950);
  const types = stats.data.transactions.filter(t => t.orderId === order.id).map(t => t.type);
  assert.deepEqual(types.sort(), ['commission', 'hold', 'payout', 'protection_fee']);
  // الإعلان أصبح مباعًا ولا يظهر في القائمة
  const list = await req('/api/listings?q=' + encodeURIComponent('سلعة ألف'));
  assert.equal(list.data.listings.length, 0);
});

test('إلغاء قبل الشحن يسترد المبلغ ويعيد الإعلان', async () => {
  const seller = await makeUser('seller3', 'بائع ثالث');
  const buyer = await makeUser('buyer3', 'شاري ثالث');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'كنب إلغاء قبل الشحن', category: 'furniture', city: 'الرياض', price: 900, description: '' } })).data.listing;
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  const cancelled = await req(`/api/orders/${order.id}/cancel`, { method: 'POST', token: buyer, body: {} });
  assert.equal(cancelled.data.order.status, 'refunded');
  const back = await req('/api/listings/' + ad.id);
  assert.equal(back.data.listing.status, 'active');
});

test('مسار نزاع: فتح من الشاري وحسم الأدمن بالاسترداد ثم بالإفراج', async () => {
  const seller = await makeUser('seller4', 'بائع رابع');
  const buyer = await makeUser('buyer4', 'شاري رابع');

  async function disputedOrder(title, price) {
    const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title, category: 'electronics', city: 'الدمام', price, description: '' } })).data.listing;
    const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
    await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
    const d = await req(`/api/orders/${order.id}/dispute`, { method: 'POST', token: buyer, body: { reason: 'مختلفة عن الوصف' } });
    assert.equal(d.data.order.status, 'disputed');
    return order;
  }

  const o1 = await disputedOrder('سلعة نزاع استرداد', 2000);
  // بدون رمز أدمن صحيح لا حسم
  assert.equal((await req(`/api/admin/orders/${o1.id}/resolve`, { method: 'POST', body: { decision: 'refund' } })).status, 401);
  const refunded = await req(`/api/admin/orders/${o1.id}/resolve`, { method: 'POST', admin: ADMIN, body: { decision: 'refund' } });
  assert.equal(refunded.data.order.status, 'refunded');

  const o2 = await disputedOrder('سلعة نزاع إفراج', 2000);
  const released = await req(`/api/admin/orders/${o2.id}/resolve`, { method: 'POST', admin: ADMIN, body: { decision: 'release' } });
  assert.equal(released.data.order.status, 'completed');
  assert.equal(released.data.order.commission, 100); // 5% من 2000 حتى في حسم النزاع
  assert.equal(released.data.order.sellerAmount, 1900);

  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.equal(stats.data.disputes.length, 0);
});

test('انتهاء مهلة التأكيد يُكمل الصفقة تلقائيًا', async () => {
  const seller = await makeUser('seller5', 'بائع خامس');
  const buyer = await makeUser('buyer5', 'شاري خامس');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة مهلة', category: 'electronics', city: 'أبها', price: 500, description: '' } })).data.listing;
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  now += 4 * 24 * 3600e3; // تجاوز مهلة 3 أيام
  const mine = await req('/api/my/orders', { token: buyer });
  const found = mine.data.orders.find(o => o.id === order.id);
  assert.equal(found.status, 'completed');
  assert.equal(found.completedVia, 'auto-deadline');
});

// ---------- اختبارات النسخة الثانية ----------
const PNG_1PX = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=';

test('v2: رفع صور حقيقية والتحقق من النوع والعدد والحجم', async () => {
  const seller = await makeUser('seller.img', 'بائع صور');
  const ok = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة بصور', category: 'electronics', city: 'الرياض', price: 300, description: '', images: [PNG_1PX, PNG_1PX] } });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.listing.images.length, 2);
  const img = await fetch(base + ok.data.listing.images[0]);
  assert.equal(img.status, 200);
  assert.match(img.headers.get('content-type'), /image\/png/);
  // نوع غير مدعوم
  assert.equal((await req('/api/listings', { method: 'POST', token: seller, body: { title: 'x', price: 10, images: ['data:text/html;base64,PHNjcmlwdD4='] } })).status, 400);
  // محتوى لا يطابق النوع المعلن
  assert.equal((await req('/api/listings', { method: 'POST', token: seller, body: { title: 'x', price: 10, images: ['data:image/png;base64,aGVsbG8gd29ybGQ='] } })).status, 400);
  // أكثر من 5 صور
  assert.equal((await req('/api/listings', { method: 'POST', token: seller, body: { title: 'x', price: 10, images: Array(6).fill(PNG_1PX) } })).status, 400);
  // مسار صورة غير آمن/غير موجود
  assert.equal((await fetch(base + '/uploads/..%2fstore.json')).status, 403); // v73 جدار الحماية يصد محاولة الخروج من مجلد الصور
});

test('v2: محادثة بين الشاري والبائع مع غير مقروء وإشعار', async () => {
  const seller = await makeUser('seller.chat', 'بائع محادثة');
  const buyer = await makeUser('buyer.chat', 'شاري محادثة');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة محادثة', category: 'electronics', city: 'جدة', price: 700, description: '' } })).data.listing;
  const conv = (await req('/api/conversations', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.conversation;
  assert.ok(conv.id);
  // نفس المحادثة تُعاد لا تُكرر
  const again = (await req('/api/conversations', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.conversation;
  assert.equal(again.id, conv.id);
  const sent = await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: buyer, body: { text: 'مرحبًا، هل السلعة متاحة؟' } });
  assert.equal(sent.status, 201);
  const sellerConvs = await req('/api/my/conversations', { token: seller });
  assert.equal(sellerConvs.data.unreadTotal, 1);
  const notifs = await req('/api/my/notifications', { token: seller });
  assert.ok(notifs.data.notifications.some(n => n.type === 'message'));
  const opened = await req('/api/conversations/' + conv.id, { token: seller });
  assert.equal(opened.data.messages.length, 1);
  // بعد الفتح تصبح مقروءة
  assert.equal((await req('/api/my/conversations', { token: seller })).data.unreadTotal, 0);
  // طرف ثالث لا يصل للمحادثة
  const stranger = await makeUser('stranger1', 'غريب');
  assert.equal((await req('/api/conversations/' + conv.id, { token: stranger })).status, 403);
});

test('v2: مسار كامل عرض سعر ← قبول ← ضمان ← إتمام ← تقييم الطرفين وصفحة البائع', async () => {
  const seller = await makeUser('seller.offer', 'بائع عروض');
  const buyer = await makeUser('buyer.offer', 'شاري عروض');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة عروض', category: 'electronics', city: 'الرياض', price: 1000, description: '' } })).data.listing;

  const offer = (await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: 800 } })).data.offer;
  assert.equal(offer.status, 'pending');
  // إشعار للبائع
  assert.ok((await req('/api/my/notifications', { token: seller })).data.notifications.some(n => n.type === 'offer'));
  // الشاري لا يقبل عرضه
  assert.equal((await req(`/api/offers/${offer.id}/accept`, { method: 'POST', token: buyer, body: {} })).status, 403);

  const accepted = await req(`/api/offers/${offer.id}/accept`, { method: 'POST', token: seller, body: {} });
  assert.equal(accepted.data.offer.status, 'accepted');
  const order = accepted.data.order;
  assert.equal(order.status, 'held');
  assert.equal(order.amount, 800);        // بسعر العرض لا السعر المعلن
  assert.equal(order.commission, 40);     // 5% من 800
  assert.equal(order.sellerAmount, 760);

  // لا تقييم قبل الإتمام
  assert.equal((await req(`/api/orders/${order.id}/rate`, { method: 'POST', token: buyer, body: { stars: 5 } })).status, 409);

  await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  const done = await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} });
  assert.equal(done.data.order.status, 'completed');

  const r1 = await req(`/api/orders/${order.id}/rate`, { method: 'POST', token: buyer, body: { stars: 5, comment: 'بائع ممتاز' } });
  assert.equal(r1.status, 201);
  assert.equal(r1.data.summary.ratingAvg, 5);
  // لا تقييم مكرر
  assert.equal((await req(`/api/orders/${order.id}/rate`, { method: 'POST', token: buyer, body: { stars: 1 } })).status, 409);
  const r2 = await req(`/api/orders/${order.id}/rate`, { method: 'POST', token: seller, body: { stars: 4, comment: 'شاري جاد' } });
  assert.equal(r2.status, 201);

  const sellerId = ad.sellerId;
  const page = await req('/api/sellers/' + sellerId);
  assert.equal(page.data.seller.ratingAvg, 5);
  assert.equal(page.data.seller.ratingCount, 1);
  assert.equal(page.data.seller.completedDeals, 1);
  assert.equal(page.data.ratings[0].comment, 'بائع ممتاز');
});

test('v2: رفض عرض سعر وإشعار الشاري', async () => {
  const seller = await makeUser('seller.rej', 'بائع رافض');
  const buyer = await makeUser('buyer.rej', 'شاري مرفوض');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة رفض', category: 'electronics', city: 'الدمام', price: 900, description: '' } })).data.listing;
  const offer = (await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: 100 } })).data.offer;
  const rejected = await req(`/api/offers/${offer.id}/reject`, { method: 'POST', token: seller, body: {} });
  assert.equal(rejected.data.offer.status, 'rejected');
  assert.ok((await req('/api/my/notifications', { token: buyer })).data.notifications.some(n => n.type === 'offer'));
  // الإعلان يبقى متاحًا
  assert.equal((await req('/api/listings/' + ad.id)).data.listing.status, 'active');
});

test('v2: إعلان مميز يظهر أولًا وإيراده منفصل في الأدمن', async () => {
  const seller = await makeUser('seller.feat', 'بائع مميز');
  const a = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'تمييز فريد أقدم', category: 'electronics', city: 'الرياض', price: 100, description: '' } })).data.listing;
  const b = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'تمييز فريد أحدث', category: 'electronics', city: 'الرياض', price: 100, description: '' } })).data.listing;
  const beforeStats = await req('/api/admin/stats', { admin: ADMIN });
  const feat = await req(`/api/listings/${a.id}/feature`, { method: 'POST', token: seller, body: { days: 7 } });
  assert.equal(feat.status, 200);
  assert.equal(feat.data.fee, 29); // باقة أسبوع (7 أيام) = 29 ر.س
  assert.equal(feat.data.listing.featured, true);
  const list = await req('/api/listings?q=' + encodeURIComponent('تمييز فريد'));
  assert.equal(list.data.listings[0].id, a.id); // المميز الأقدم قبل الأحدث
  assert.equal(list.data.listings[0].featured, true);
  const afterStats = await req('/api/admin/stats', { admin: ADMIN });
  assert.equal(afterStats.data.featuredRevenue - beforeStats.data.featuredRevenue, 29);
  assert.ok(afterStats.data.transactions.some(t => t.type === 'featured_fee' && t.listingId === a.id));
  // غير المالك لا يميّز
  const other = await makeUser('other.feat', 'غير مالك');
  assert.equal((await req(`/api/listings/${b.id}/feature`, { method: 'POST', token: other, body: { days: 1 } })).status, 403);
});

test('v2: إبلاغ عن إعلان ومراجعة الأدمن وإخفاؤه', async () => {
  const seller = await makeUser('seller.rep', 'بائع مبلغ عنه');
  const reporter = await makeUser('reporter1', 'مبلغ');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان مشبوه للاختبار', category: 'electronics', city: 'جدة', price: 50, description: '' } })).data.listing;
  const report = (await req(`/api/listings/${ad.id}/report`, { method: 'POST', token: reporter, body: { reason: 'وصف مضلل' } })).data.report;
  assert.equal(report.status, 'pending');
  // بلاغ مكرر مرفوض
  assert.equal((await req(`/api/listings/${ad.id}/report`, { method: 'POST', token: reporter, body: { reason: 'مرة أخرى' } })).status, 409);
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.reports.some(r => r.id === report.id));
  const resolved = await req(`/api/admin/reports/${report.id}/resolve`, { method: 'POST', admin: ADMIN, body: { action: 'hide' } });
  assert.equal(resolved.data.report.status, 'hidden');
  assert.equal(resolved.data.listing.status, 'hidden');
  // لا يظهر في البحث ولا صفحته
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('إعلان مشبوه'))).data.listings.length, 0);
  assert.equal((await req('/api/listings/' + ad.id)).status, 404);
  // إشعار للبائع
  assert.ok((await req('/api/my/notifications', { token: seller })).data.notifications.some(n => n.type === 'report'));
});

test('v2: إشعارات تحديثات الضمان والنزاع وقراءتها', async () => {
  const seller = await makeUser('seller.notif', 'بائع إشعارات');
  const buyer = await makeUser('buyer.notif', 'شاري إشعارات');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة إشعارات', category: 'electronics', city: 'الخبر', price: 600, description: '' } })).data.listing;
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  assert.ok((await req('/api/my/notifications', { token: seller })).data.unread >= 1);
  await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  assert.ok((await req('/api/my/notifications', { token: buyer })).data.notifications.some(n => n.type === 'order'));
  await req(`/api/orders/${order.id}/dispute`, { method: 'POST', token: buyer, body: { reason: 'تأخر' } });
  assert.ok((await req('/api/my/notifications', { token: seller })).data.notifications.some(n => n.type === 'dispute'));
  await req('/api/my/notifications/read', { method: 'POST', token: seller, body: {} });
  assert.equal((await req('/api/my/notifications', { token: seller })).data.unread, 0);
  assert.equal((await req('/health')).data.version, 8);
});

// ---------- اختبارات النسخة الثالثة ----------
test('v3: محفظة شحن تجريبي وشراء بالشحن وحالات شحن وصافي البائع في محفظته', async () => {
  const seller = await makeUser('seller.wallet', 'بائع محفظة');
  const buyer = await makeUser('buyer.wallet', 'شاري محفظة');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة محفظة وشحن', category: 'electronics', city: 'الرياض', price: 1000, description: '' } })).data.listing;
  // رصيد غير كافٍ
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id, deliveryMethod: 'shipping', paymentMethod: 'wallet' } })).status, 400);
  const top = await req('/api/wallet/topup', { method: 'POST', token: buyer, body: { amount: 2000 } });
  assert.equal(top.data.balance, 2000);
  assert.equal(top.data.demo, true);
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id, deliveryMethod: 'shipping', paymentMethod: 'wallet' } })).data.order;
  assert.equal(order.amount, 1000);
  assert.equal(order.shippingFee, 30);
  assert.equal(order.totalHeld, 1040); // 1000 + شحن 30 + حماية/دفع 10
  assert.equal(order.commission, 50);
  assert.equal(order.sellerPayout, 980); // 950 + شحن 30
  assert.equal((await req('/api/wallet', { token: buyer })).data.balance, 960); // 2000 − 1040 محجوز
  // حالات الشحن بالترتيب
  assert.equal((await req(`/api/orders/${order.id}/transit`, { method: 'POST', token: seller, body: {} })).status, 409);
  let r = await req(`/api/orders/${order.id}/prepare`, { method: 'POST', token: seller, body: {} });
  assert.equal(r.data.order.shippingStatus, 'prepared');
  assert.equal(r.data.order.status, 'held');
  r = await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  assert.equal(r.data.order.shippingStatus, 'shipped');
  r = await req(`/api/orders/${order.id}/transit`, { method: 'POST', token: seller, body: {} });
  assert.equal(r.data.order.shippingStatus, 'in_transit');
  r = await req(`/api/orders/${order.id}/delivered`, { method: 'POST', token: seller, body: {} });
  assert.equal(r.data.order.shippingStatus, 'delivered');
  const sellerBefore = (await req('/api/wallet', { token: seller })).data.balance;
  r = await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} });
  assert.equal(r.data.order.status, 'completed');
  assert.equal((await req('/api/wallet', { token: seller })).data.balance, sellerBefore + 980);
  // لا إتمام مكرر ولا خصم مكرر
  assert.equal((await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} })).status, 409);
  assert.equal((await req('/api/wallet', { token: seller })).data.balance, sellerBefore + 980);
  const wtx = (await req('/api/wallet', { token: buyer })).data.transactions;
  assert.ok(wtx.some(t => t.type === 'topup') && wtx.some(t => t.type === 'hold_debit'));
});

test('v3: استرداد للمحفظة عند الإلغاء', async () => {
  const seller = await makeUser('seller.refundw', 'بائع استرداد');
  const buyer = await makeUser('buyer.refundw', 'شاري استرداد');
  await req('/api/wallet/topup', { method: 'POST', token: buyer, body: { amount: 500 } });
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة استرداد محفظة', category: 'electronics', city: 'جدة', price: 400, description: '' } })).data.listing;
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id, paymentMethod: 'wallet' } })).data.order;
  assert.equal((await req('/api/wallet', { token: buyer })).data.balance, 96); // 500 − (400 + حماية/دفع 4)
  await req(`/api/orders/${order.id}/cancel`, { method: 'POST', token: buyer, body: {} });
  assert.equal((await req('/api/wallet', { token: buyer })).data.balance, 500);
});

test('v28: لا مزاد رسمي — سعر ثابت وسوم في التعليقات وشراء/عرض بالضمان', async () => {
  const seller = await makeUser('seller.noauction', 'بائع سعر ثابت');
  const buyer = await makeUser('buyer.noauction', 'شاري سوم');
  // إنشاء مزاد مرفوض في أي قسم
  for (const cat of ['cars', 'electronics', 'animals', 'realestate', 'services', 'jobs']) {
    const a = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'محاولة مزاد ' + cat, category: cat, city: 'الرياض', price: 500, description: '', type: 'auction', endsInMinutes: 60 } });
    assert.equal(a.status, 400, cat);
    assert.match(a.data.error, /لا مزاد رسمي|لا يوجد مزاد رسمي/, cat);
  }
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة سوم بالتعليقات', category: 'electronics', city: 'الرياض', price: 500, description: '' } })).data.listing;
  assert.equal(ad.type, 'fixed');
  assert.equal(ad.price, 500);
  assert.equal(ad.startPrice, undefined);
  assert.equal(ad.currentBid, undefined);
  // المزايدة الرسمية مرفوضة وتوجّه للتعليقات
  const bid = await req(`/api/listings/${ad.id}/bid`, { method: 'POST', token: buyer, body: { amount: 600 } });
  assert.equal(bid.status, 400);
  assert.match(bid.data.error, /التعليقات/);
  // السوم في التعليقات يعمل
  const comment = await req(`/api/listings/${ad.id}/comments`, { method: 'POST', token: buyer, body: { text: 'أسوم 450 ريال' } });
  assert.equal(comment.status, 201);
  assert.ok(comment.data.comments.some(c => c.text.includes('450')));
  // العرض والشراء بالضمان باقيان
  const offer = await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: 450 } });
  assert.equal(offer.status, 201);
  const detail = await req('/api/listings/' + ad.id);
  assert.deepEqual(detail.data.bids, []);
  assert.equal(detail.data.listing.type, 'fixed');
});

test('v28: إعلان مزاد قديم يتحول لسعر ثابت ويُعاد حجز المحفظة دون حذف البيانات', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'souq-old-auction-'));
  const file = path.join(dir, 'store.json');
  fs.writeFileSync(file, JSON.stringify({
    users: [{ id: 'old-bidder', username: 'oldbidder', name: 'مزايد قديم', walletBalance: 170 }],
    sessions: [], favorites: {}, orders: [], transactions: [], conversations: [], messages: [],
    offers: [], ratings: [], notifications: [], reports: [],
    bids: [{ id: 'bid-old-1', listingId: 'old-auction-1', listingTitle: 'ساعة قديمة', bidderId: 'old-bidder',
      bidderName: 'مزايد قديم', amount: 800, shippingMethod: 'platform', deliveryMethod: 'shipping',
      paymentMethod: 'wallet', walletReserved: true, reservedTotal: 830, status: 'leading', at: now }],
    walletTransactions: [], savedSearches: [], verificationRequests: [], coupons: [], fraudFlags: [],
    auditLog: [], comments: [], follows: [], resetTokens: [], transportProviders: [], transportRequests: [],
    settings: { preModeration: false },
    listings: [{ id: 'old-auction-1', category: 'electronics', title: 'ساعة قديمة', price: 800, startPrice: 500,
      currentBid: 800, bidCount: 1, highestBidderId: 'old-bidder', highestBidderName: 'مزايد قديم',
      endsAt: now + 3600e3, auctionStatus: 'active', city: 'الرياض', icon: '⌚', description: '',
      sellerId: 'old-seller', sellerName: 'بائع قديم', status: 'active', images: [], featuredUntil: null,
      specs: {}, priceHistory: [], createdAt: now, publishedAt: now, type: 'auction', views: 0 }],
  }));
  const legacy = createApp({ dataFile: file, adminToken: ADMIN, now: () => now });
  await new Promise(r => legacy.server.listen(0, r));
  const lbase = 'http://127.0.0.1:' + legacy.server.address().port;
  try {
    const detail = await (await fetch(lbase + '/api/listings/old-auction-1')).json();
    assert.equal(detail.listing.type, 'fixed');
    assert.equal(detail.listing.price, 800); // أعلى مزايدة سابقة أصبحت السعر الثابت
    assert.equal(detail.listing.currentBid, undefined);
    assert.deepEqual(detail.bids, []);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    const savedListing = saved.listings.find(l => l.id === 'old-auction-1');
    assert.equal(savedListing.type, 'fixed');
    assert.equal(savedListing.startPrice, 500); // بيانات قديمة محفوظة للسجل
    assert.equal(saved.bids[0].status, 'cancelled');
    assert.equal(saved.users[0].walletBalance, 1000); // 170 + إعادة حجز 830
    assert.ok(saved.walletTransactions.some(t => t.type === 'bid_release' && t.amount === 830));
    assert.ok(saved.notifications.some(n => /أُلغي المزاد الرسمي/.test(n.text)));
  } finally { legacy.server.close(); }
});

test('v3: متجر واشتراك وشارة وحد إعلانات أعلى وتوثيق بائع', async () => {
  const seller = await makeUser('seller.store', 'صاحب متجر');
  // حد الإعلانات المجاني 5
  for (let i = 0; i < 5; i++)
    assert.equal((await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان حد ' + i, category: 'electronics', city: 'الرياض', price: 10, description: '' } })).status, 201);
  assert.equal((await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان سادس', category: 'electronics', city: 'الرياض', price: 10, description: '' } })).status, 409);
  // إنشاء متجر واشتراك يحتاج رصيدًا
  const store = await req('/api/my/store', { method: 'POST', token: seller, body: { name: 'متجر الاختبار', logo: '🌴', description: 'متجر تجريبي' } });
  assert.equal(store.data.store.name, 'متجر الاختبار');
  assert.equal((await req('/api/my/store/subscribe', { method: 'POST', token: seller, body: { months: 1 } })).status, 400);
  await req('/api/wallet/topup', { method: 'POST', token: seller, body: { amount: 500 } });
  const sub = await req('/api/my/store/subscribe', { method: 'POST', token: seller, body: { months: 1 } });
  assert.equal(sub.data.fee, 49);
  assert.equal(sub.data.storeActive, true);
  assert.equal(sub.data.balance, 451);
  // الآن يستطيع النشر فوق الحد المجاني وتظهر شارة المتجر
  const sixth = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان متجر سادس', category: 'electronics', city: 'الرياض', price: 10, description: '' } });
  assert.equal(sixth.status, 201);
  assert.equal(sixth.data.listing.storeBadge, true);
  assert.equal(sixth.data.listing.storeName, 'متجر الاختبار');
  const storePage = await req('/api/stores/' + sixth.data.listing.sellerId);
  assert.equal(storePage.data.store.badge, true);
  assert.ok(storePage.data.listings.length >= 6);
  // إيراد المتجر في الأدمن منفصل
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.storeRevenue >= 49);
  assert.ok(stats.data.totalRevenue >= stats.data.totalCommission + stats.data.featuredRevenue + 49);
  // توثيق بالمحاكاة
  const vreq = await req('/api/verification/request', { method: 'POST', token: seller, body: { note: 'طلب توثيق' } });
  assert.equal(vreq.status, 201);
  assert.match(vreq.data.warning, /تحقق هوية رسمي/);
  assert.equal((await req('/api/verification/request', { method: 'POST', token: seller, body: {} })).status, 409);
  const stats2 = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats2.data.verificationRequests.some(v => v.id === vreq.data.request.id));
  const approved = await req(`/api/admin/verification/${vreq.data.request.id}/resolve`, { method: 'POST', admin: ADMIN, body: { decision: 'approve' } });
  assert.equal(approved.data.verified, true);
  assert.equal((await req('/api/listings/' + sixth.data.listing.id)).data.listing.sellerVerified, true);
  assert.equal((await req('/api/me', { token: seller })).data.verified, true);
});

test('v3: بحث محفوظ ينبّه عند إعلان مطابق وعدّاد مشاهدات ولوحة بائع', async () => {
  const watcher = await makeUser('watcher1', 'مراقب بحث');
  const seller = await makeUser('seller.views', 'بائع مشاهدات');
  const saved = await req('/api/my/saved-searches', { method: 'POST', token: watcher, body: { q: 'كاميرا نادرة', category: 'electronics', city: 'الرياض', maxPrice: 3000 } });
  assert.equal(saved.status, 201);
  assert.equal((await req('/api/my/saved-searches', { token: watcher })).data.savedSearches.length, 1);
  // إعلان غير مطابق لا ينبّه
  await req('/api/listings', { method: 'POST', token: seller, body: { title: 'طاولة خشبية', category: 'furniture', city: 'جدة', price: 200, description: '' } });
  assert.ok(!(await req('/api/my/notifications', { token: watcher })).data.notifications.some(n => n.type === 'saved_search'));
  // إعلان مطابق ينبّه
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'كاميرا نادرة قديمة', category: 'electronics', city: 'الرياض', price: 2500, description: '' } })).data.listing;
  assert.ok((await req('/api/my/notifications', { token: watcher })).data.notifications.some(n => n.type === 'saved_search'));
  // مشاهدات: زائر غير المالك يزيد العداد، المالك لا
  const v1 = (await req('/api/listings/' + ad.id, { token: watcher })).data.listing.views;
  const v2 = (await req('/api/listings/' + ad.id, { token: watcher })).data.listing.views;
  assert.equal(v2, v1 + 1);
  const vOwner = (await req('/api/listings/' + ad.id, { token: seller })).data.listing.views;
  assert.equal(vOwner, v2);
  const dash = (await req('/api/my/dashboard', { token: seller })).data;
  assert.ok(dash.totalViews >= v2);
  assert.equal(dash.topListings[0].id, ad.id);
  // حذف البحث المحفوظ
  assert.equal((await req('/api/my/saved-searches/' + saved.data.savedSearch.id, { method: 'DELETE', token: watcher })).status, 200);
  assert.equal((await req('/api/my/saved-searches', { token: watcher })).data.savedSearches.length, 0);
  assert.equal((await req('/health')).data.version, 8);
});

// ---------- اختبارات النسخة الرابعة ----------
test('v4: نشر سيارة بمواصفات واقتراح سعر وتصفية متقدمة', async () => {
  const seller = await makeUser('seller.specs', 'بائع مواصفات');
  // اقتراح سعر من سيارات الرياض التجريبية (كامري 78000)
  const sug = await req('/api/price-suggestion?category=cars&city=' + encodeURIComponent('الرياض') + '&brand=' + encodeURIComponent('تويوتا'));
  assert.equal(sug.status, 200);
  assert.ok(sug.data.count >= 1);
  assert.ok(sug.data.average > 0 && sug.data.suggestedLow <= sug.data.suggestedHigh);
  assert.match(sug.data.disclaimer, /ليس تقييمًا رسميًا/);
  const created = await req('/api/listings', { method: 'POST', token: seller, body: {
    title: 'تويوتا كورولا مواصفات فريدة', category: 'cars', city: 'الرياض', price: 60000, description: '',
    specs: { brand: 'تويوتا', model: 'كورولا', year: 2022, gear: 'أوتوماتيك', mileage: 40000, hack: 'x' } } });
  assert.equal(created.status, 201);
  assert.deepEqual(created.data.listing.specs, { brand: 'تويوتا', model: 'كورولا', year: 2022, gear: 'أوتوماتيك', mileage: 40000 });
  assert.ok(created.data.priceSuggestion.count >= 1);
  // تصفية متقدمة
  const byBrand = await req('/api/listings?category=cars&spec_brand=' + encodeURIComponent('تويوتا') + '&spec_year_min=2022&spec_mileage_max=50000&spec_gear=' + encodeURIComponent('أوتوماتيك'));
  assert.ok(byBrand.data.listings.some(l => l.id === created.data.listing.id));
  assert.ok(byBrand.data.listings.every(l => l.specs.year >= 2022 && l.specs.mileage <= 50000));
  const none = await req('/api/listings?category=cars&spec_year_min=2023&spec_model=' + encodeURIComponent('كورولا'));
  assert.equal(none.data.listings.length, 0);
  // عقار وجوال بمواصفات
  const flat = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'شقة مواصفات', category: 'realestate', city: 'جدة', price: 30000, description: '', specs: { propertyType: 'شقة', rooms: 4, area: 160, district: 'الروضة' } } });
  assert.equal(flat.data.listing.specs.rooms, 4);
  const phone = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'جوال مواصفات', category: 'electronics', city: 'جدة', price: 2000, description: '', specs: { deviceType: 'جوال', brand: 'آيفون', capacity: '128GB', condition: 'جديد' } } });
  assert.equal(phone.data.listing.specs.capacity, '128GB');
  assert.equal(phone.data.listing.specs.deviceType, 'جوال');
  const meta = await req('/api/meta');
  assert.equal(meta.data.specFields.cars.length, 6);
});

test('v4: تعديل إعلان وانخفاض سعر ينبّه المفضلة والبحث المحفوظ وإيقاف وحذف وحماية صفقة جارية', async () => {
  const seller = await makeUser('seller.edit', 'بائع تعديل');
  const fan = await makeUser('fan.price', 'متابع سعر');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة انخفاض سعر فريدة', category: 'electronics', city: 'الرياض', price: 1000, description: 'قبل' } })).data.listing;
  await req('/api/favorites/' + ad.id, { method: 'POST', token: fan });
  await req('/api/my/saved-searches', { method: 'POST', token: fan, body: { q: 'انخفاض سعر فريدة' } });
  // غير المالك لا يعدّل
  assert.equal((await req('/api/listings/' + ad.id, { method: 'PATCH', token: fan, body: { price: 1 } })).status, 403);
  const edited = await req('/api/listings/' + ad.id, { method: 'PATCH', token: seller, body: { price: 800, description: 'بعد' } });
  assert.equal(edited.data.listing.price, 800);
  assert.equal(edited.data.listing.priceHistory.length, 1);
  assert.ok(edited.data.priceDropNotified >= 1);
  assert.ok((await req('/api/my/notifications', { token: fan })).data.notifications.some(n => n.type === 'price_drop'));
  // إيقاف وإعادة تفعيل
  assert.equal((await req(`/api/listings/${ad.id}/pause`, { method: 'POST', token: seller, body: {} })).data.listing.status, 'paused');
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('انخفاض سعر فريدة'))).data.listings.length, 0);
  assert.equal((await req('/api/listings/' + ad.id, { token: fan })).status, 404);
  assert.equal((await req(`/api/listings/${ad.id}/resume`, { method: 'POST', token: seller, body: {} })).data.listing.status, 'active');
  // صفقة جارية تحمي من التعديل والحذف والإيقاف
  const buyer = await makeUser('buyer.edit', 'شاري حماية');
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  assert.equal((await req('/api/listings/' + ad.id, { method: 'PATCH', token: seller, body: { price: 700 } })).status, 409);
  assert.equal((await req('/api/listings/' + ad.id, { method: 'DELETE', token: seller })).status, 409);
  assert.equal((await req(`/api/listings/${ad.id}/pause`, { method: 'POST', token: seller, body: {} })).status, 409);
  await req(`/api/orders/${order.id}/cancel`, { method: 'POST', token: buyer, body: {} });
  // بعد الإلغاء يمكن الحذف
  assert.equal((await req('/api/listings/' + ad.id, { method: 'DELETE', token: seller })).data.deleted, true);
  assert.equal((await req('/api/listings/' + ad.id)).status, 404);
});

test('v4: نزاع بأدلة صور وتعليقات الطرفين وحسم أدمن', async () => {
  const seller = await makeUser('seller.evidence', 'بائع أدلة');
  const buyer = await makeUser('buyer.evidence', 'شاري أدلة');
  const stranger = await makeUser('stranger.evidence', 'غريب أدلة');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة أدلة نزاع', category: 'electronics', city: 'جدة', price: 1500, description: '' } })).data.listing;
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  // لا أدلة قبل النزاع
  assert.equal((await req(`/api/orders/${order.id}/dispute/evidence`, { method: 'POST', token: buyer, body: { files: [PNG_1PX] } })).status, 409);
  await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  await req(`/api/orders/${order.id}/dispute`, { method: 'POST', token: buyer, body: { reason: 'وصلت مكسورة' } });
  const ev = await req(`/api/orders/${order.id}/dispute/evidence`, { method: 'POST', token: buyer, body: { files: [PNG_1PX], note: 'صورة الكسر' } });
  assert.equal(ev.status, 201);
  assert.equal(ev.data.evidence[0].role, 'buyer');
  const img = await fetch(base + ev.data.evidence[0].url);
  assert.equal(img.status, 200);
  // ملف غير صورة مرفوض
  assert.equal((await req(`/api/orders/${order.id}/dispute/evidence`, { method: 'POST', token: seller, body: { files: ['data:text/html;base64,PHNjcmlwdD4='] } })).status, 400);
  const ev2 = await req(`/api/orders/${order.id}/dispute/evidence`, { method: 'POST', token: seller, body: { files: [PNG_1PX], note: 'صورة قبل الشحن' } });
  assert.equal(ev2.data.allEvidence.length, 2);
  const c1 = await req(`/api/orders/${order.id}/dispute/comments`, { method: 'POST', token: seller, body: { text: 'شحنتها سليمة وهذا الدليل' } });
  assert.equal(c1.status, 201);
  const thread = await req(`/api/orders/${order.id}/dispute/comments`, { token: buyer });
  assert.equal(thread.data.evidence.length, 2);
  assert.equal(thread.data.comments.length, 1);
  assert.equal((await req(`/api/orders/${order.id}/dispute/comments`, { token: stranger })).status, 403);
  // الأدمن يرى الأدلة في النزاعات قبل الحسم
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  const dispute = stats.data.disputes.find(o => o.id === order.id);
  assert.equal(dispute.disputeEvidence.length, 2);
  assert.equal(dispute.disputeComments.length, 1);
  const resolved = await req(`/api/admin/orders/${order.id}/resolve`, { method: 'POST', admin: ADMIN, body: { decision: 'refund' } });
  assert.equal(resolved.data.order.status, 'refunded');
});

test('v4: كوبون على الشحن فقط ومنع التكرار والانتهاء وكوبون تمييز', async () => {
  const seller = await makeUser('seller.coupon', 'بائع كوبون');
  const buyer = await makeUser('buyer.coupon', 'شاري كوبون');
  const created = await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'ship50', type: 'percent', value: 50, appliesTo: 'shipping', maxUses: 10, expiresInDays: 7 } });
  assert.equal(created.status, 201);
  assert.equal(created.data.coupon.code, 'SHIP50');
  assert.equal((await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'SHIP50', type: 'percent', value: 10 } })).status, 409);
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة كوبون شحن', category: 'electronics', city: 'الرياض', price: 1000, description: '' } })).data.listing;
  // كوبون بلا شحن مرفوض لأنه لا يمس سعر البائع
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id, couponCode: 'SHIP50' } })).status, 400);
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id, deliveryMethod: 'shipping', couponCode: 'ship50' } })).data.order;
  assert.equal(order.shippingFee, 30);
  assert.equal(order.couponDiscount, 15);       // 50% من الشحن فقط
  assert.equal(order.totalHeld, 1025);          // 1000 + 30 + حماية/دفع 10 − كوبون 15
  assert.equal(order.commission, 50);           // العمولة على سعر البائع كاملًا
  assert.equal(order.sellerPayout, 980);        // صافي البائع لم يتأثر بالكوبون
  // تكرار نفس الكوبون لنفس الشاري مرفوض
  const ad2 = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة كوبون ثانية', category: 'electronics', city: 'الرياض', price: 500, description: '' } })).data.listing;
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad2.id, deliveryMethod: 'shipping', couponCode: 'SHIP50' } })).status, 400);
  // كوبون منتهٍ
  await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'OLD10', type: 'fixed', value: 10, appliesTo: 'both', expiresInDays: 1 } });
  now += 2 * 24 * 3600e3;
  const buyer2 = await makeUser('buyer.coupon2', 'شاري كوبون منتهٍ');
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer2, body: { listingId: ad2.id, deliveryMethod: 'shipping', couponCode: 'OLD10' } })).status, 400);
  // كوبون تمييز بمبلغ ثابت
  await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'FEAT40', type: 'fixed', value: 40, appliesTo: 'featured', maxUses: 5, expiresInDays: 30 } });
  const feat = await req(`/api/listings/${ad2.id}/feature`, { method: 'POST', token: seller, body: { packageId: 'month', couponCode: 'FEAT40' } });
  assert.equal(feat.data.grossFee, 49); // باقة شهر
  assert.equal(feat.data.couponDiscount, 40);
  assert.equal(feat.data.fee, 9);
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.couponDiscounts >= 55);
  assert.ok(stats.data.coupons.some(c => c.code === 'SHIP50' && c.usedCount === 1));
});

test('v4: تحليلات بائع موسعة رسم 14 يومًا ومعدل إتمام وزمن رد وأفضل قسم', async () => {
  const seller = await makeUser('seller.analytics', 'بائع تحليلات');
  const buyer = await makeUser('buyer.analytics', 'شاري تحليلات');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: { title: 'سلعة تحليلات', category: 'electronics', city: 'الرياض', price: 2000, description: '' } })).data.listing;
  // محادثة برد بعد 30 دقيقة
  const conv = (await req('/api/conversations', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.conversation;
  await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: buyer, body: { text: 'متاحة؟' } });
  now += 30 * 60e3;
  await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: seller, body: { text: 'نعم متاحة' } });
  const order = (await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.order;
  await req(`/api/orders/${order.id}/ship`, { method: 'POST', token: seller, body: {} });
  await req(`/api/orders/${order.id}/confirm`, { method: 'POST', token: buyer, body: {} });
  const dash = (await req('/api/my/dashboard', { token: seller })).data;
  assert.equal(dash.last14Days.length, 14);
  assert.equal(dash.last14Days[13].sales, 2000);
  assert.equal(dash.completionRate, 100);
  assert.equal(dash.avgResponseMinutes, 30);
  assert.equal(dash.bestCategory.category, 'electronics');
  assert.equal(dash.bestCategory.sales, 2000);
});

test('v4: صفحة مشاركة وPWA وبيانات وصفية', async () => {
  const ad = (await req('/api/listings?category=cars')).data.listings[0];
  const page = await fetch(base + '/ad/' + ad.id);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /property="og:title"/);
  assert.match(html, /rel="canonical"/);
  assert.match(html, new RegExp(ad.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  const manifest = await fetch(base + '/manifest.webmanifest');
  assert.equal(manifest.status, 200);
  const mf = await manifest.json();
  assert.equal(mf.short_name, 'غالي');
  assert.equal(mf.display, 'standalone');
  const iconSvg = await fetch(base + '/icon.svg');
  assert.equal(iconSvg.status, 200);
  assert.match(await iconSvg.text(), /data:image\/png;base64,/);
  assert.ok(mf.icons.some(i => i.src === '/icon-192.png' && i.sizes === '192x192'));
  assert.ok(mf.icons.some(i => i.src === '/icon-512.png' && i.sizes === '512x512'));
  // الأيقونات مضمّنة Base64 في ملف نصي (رفع GitHub لا يقبل الثنائيات) وتُقدَّم بنفس البايتات
  const logoData = require('../public/logo-data');
  for (const iconPath of ['/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/apple-touch-icon.png', '/favicon.png', '/favicon.ico']) {
    const iconRes = await fetch(base + iconPath);
    assert.equal(iconRes.status, 200, iconPath);
    assert.match(iconRes.headers.get('content-type') || '', /^image\//);
    const served = Buffer.from(await iconRes.arrayBuffer());
    assert.ok(served.length > 1000, iconPath);
    assert.ok(served.equals(Buffer.from(logoData[iconPath.slice(1)], 'base64')), iconPath);
    if (iconPath.endsWith('.png')) assert.deepEqual([...served.subarray(0, 4)], [0x89, 0x50, 0x4e, 0x47], iconPath);
  }
  const sw = await fetch(base + '/sw.js');
  assert.equal(sw.status, 200);
  assert.match(await sw.text(), /ghali-v76/);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /manifest\.webmanifest/);
  assert.match(home, /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/);
  assert.match(home, /class="brand-mark brand-logo" src="\/icon-192\.png"/);
});

test('v4: مراجعة مسبقة اختيارية وطابور أدمن اعتماد وإخفاء', async () => {
  const seller = await makeUser('seller.moderation', 'بائع مراجعة');
  const on = await req('/api/admin/settings', { method: 'POST', admin: ADMIN, body: { preModeration: true } });
  assert.equal(on.data.settings.preModeration, true);
  const created = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان بانتظار مراجعة فريد', category: 'electronics', city: 'جدة', price: 100, description: '' } });
  assert.equal(created.data.listing.status, 'pending_review');
  // لا يظهر في البحث قبل الاعتماد
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('بانتظار مراجعة فريد'))).data.listings.length, 0);
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.ok(stats.data.moderationQueue.some(l => l.id === created.data.listing.id));
  const approved = await req(`/api/admin/listings/${created.data.listing.id}/moderate`, { method: 'POST', admin: ADMIN, body: { action: 'approve' } });
  assert.equal(approved.data.listing.status, 'active');
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('بانتظار مراجعة فريد'))).data.listings.length, 1);
  // إعلان آخر يُخفى من الطابور
  const created2 = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان سيخفى بالمراجعة', category: 'electronics', city: 'جدة', price: 100, description: '' } });
  const hidden = await req(`/api/admin/listings/${created2.data.listing.id}/moderate`, { method: 'POST', admin: ADMIN, body: { action: 'hide' } });
  assert.equal(hidden.data.listing.status, 'hidden');
  // إيقاف المراجعة يعيد النشر الفوري
  await req('/api/admin/settings', { method: 'POST', admin: ADMIN, body: { preModeration: false } });
  const instant = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان فوري بعد إيقاف المراجعة', category: 'electronics', city: 'جدة', price: 100, description: '' } });
  assert.equal(instant.data.listing.status, 'active');
  assert.equal((await req('/health')).data.version, 8);
});

test('v5: جدولة نشر إعلان ووضع إجازة البائع يمنع الشراء والعروض ثم إعادة تفعيل', async () => {
  const seller = await makeUser('v5vacSeller', 'بائع إجازة');
  const buyer = await makeUser('v5vacBuyer', 'شاري إجازة');
  const ad = (await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'سلعة إجازة فريدة', category: 'electronics', city: 'الرياض', price: 500, description: '' } })).data.listing;
  const vac = await req('/api/my/vacation', { method: 'POST', token: seller, body: { active: true, message: 'مسافر وأعود قريبًا', days: 2 } });
  assert.equal(vac.status, 200);
  assert.equal(vac.data.vacation.active, true);
  const search = await req('/api/listings?q=' + encodeURIComponent('سلعة إجازة فريدة'));
  assert.equal(search.data.listings.length, 0); // لا يظهر في البحث أثناء الإجازة
  const buy = await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } });
  assert.equal(buy.status, 409);
  assert.match(buy.data.error, /إجازة/);
  const offer = await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: 450 } });
  assert.equal(offer.status, 409);
  const detail = await req('/api/listings/' + ad.id, { token: buyer });
  assert.equal(detail.data.listing.sellerOnVacation, true);
  assert.match(detail.data.listing.vacationMessage, /مسافر/);
  await req('/api/my/vacation', { method: 'POST', token: seller, body: { active: false } });
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('سلعة إجازة فريدة'))).data.listings.length, 1);
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: ad.id } })).status, 201);

  // جدولة نشر
  const sched = await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'إعلان مجدول فريد', category: 'electronics', city: 'جدة', price: 700, description: '', publishInMinutes: 60 } });
  assert.equal(sched.status, 201);
  assert.equal(sched.data.listing.status, 'scheduled');
  assert.equal((await req('/api/listings?q=' + encodeURIComponent('إعلان مجدول فريد'))).data.listings.length, 0);
  now += 61 * 60e3; // تقديم الوقت: يُنشر عند أول طلب
  const after = await req('/api/listings?q=' + encodeURIComponent('إعلان مجدول فريد'));
  assert.equal(after.data.listings.length, 1);
  assert.equal(after.data.listings[0].status, 'active');
});

test('v5: استيراد CSV مع معاينة أخطاء وتصدير إعلاناتي وصفقاتي', async () => {
  const seller = await makeUser('v5csvSeller', 'بائع CSV');
  const buyer = await makeUser('v5csvBuyer', 'شاري CSV');
  const csv = 'title,category,city,price,description\n'
    + '"جوال مستورد, نظيف",electronics,الرياض,900,حالة ممتازة\n'
    + 'كنب مستورد,furniture,جدة,1200,نظيف\n'
    + ',electronics,الرياض,100,بدون عنوان\n'
    + 'سلعة بسعر خاطئ,electronics,الرياض,abc,\n'
    + 'سلعة مدينة خاطئة,electronics,مدينة وهمية,100,\n';
  const preview = await req('/api/my/listings/import', { method: 'POST', token: seller, body: { csv, dryRun: true } });
  assert.equal(preview.status, 200);
  assert.equal(preview.data.valid, 2);
  assert.equal(preview.data.errors.length, 3);
  assert.equal((await req('/api/my/listings', { token: seller })).data.listings.length, 0); // المعاينة لا تنشئ
  const done = await req('/api/my/listings/import', { method: 'POST', token: seller, body: { csv } });
  assert.equal(done.status, 201);
  assert.equal(done.data.created, 2);
  const mine = (await req('/api/my/listings', { token: seller })).data.listings;
  assert.equal(mine.length, 2);
  assert.ok(mine.some(l => l.title === 'جوال مستورد, نظيف'));
  // شراء لتوليد صفقة ثم تصدير
  assert.equal((await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: mine[0].id } })).status, 201);
  const expListings = await fetch(base + '/api/my/export/listings.csv', { headers: { Authorization: 'Bearer ' + seller } });
  assert.equal(expListings.status, 200);
  assert.match(expListings.headers.get('content-type'), /text\/csv/);
  assert.match(await expListings.text(), /جوال مستورد/);
  const expOrders = await fetch(base + '/api/my/export/orders.csv', { headers: { Authorization: 'Bearer ' + buyer } });
  assert.equal(expOrders.status, 200);
  const ordersCsv = await expOrders.text();
  assert.match(ordersCsv, /listingTitle/);
  assert.match(ordersCsv, /buyer/);
  assert.equal((await fetch(base + '/api/my/export/orders.csv')).status, 401);
});

test('v5: إشارات احتيال سعر منخفض ومكرر وكلمات محظورة حجبًا وتنبيهًا', async () => {
  const seller = await makeUser('v5fraudSeller', 'بائع إشارات');
  // سعر منخفض جدًا مقارنة بالمشابه في الأثاث
  const cheap = await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'كنب بسعر لا يصدق', category: 'furniture', city: 'جازان', price: 50, description: '' } });
  assert.equal(cheap.status, 201);
  assert.ok(cheap.data.fraudSignals >= 1);
  // إعلان مكرر مطابق
  const dupBody = { title: 'طاولة مكررة للاختبار', category: 'furniture', city: 'الرياض', price: 2000, description: '' };
  await req('/api/listings', { method: 'POST', token: seller, body: dupBody });
  const blockedDup = await req('/api/listings', { method: 'POST', token: seller, body: dupBody });
  assert.equal(blockedDup.status, 409); // منع الضغط المزدوج خلال دقائق
  now += 11 * 60e3; // بعد نافذة منع التكرار تبقى إشارة الاحتيال للمكرر
  const dup2 = await req('/api/listings', { method: 'POST', token: seller, body: dupBody });
  assert.equal(dup2.status, 201);
  assert.ok(dup2.data.fraudSignals >= 1);
  let stats = (await req('/api/admin/stats', { admin: ADMIN })).data;
  assert.ok(stats.fraudFlags.some(f => f.type === 'low_price'));
  assert.ok(stats.fraudFlags.some(f => f.type === 'duplicate'));
  // كلمة محظورة: حجب افتراضيًا
  const blocked = await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'سلعة مشبوهة', category: 'electronics', city: 'الرياض', price: 300, description: 'حوّل خارج التطبيق وخلاص' } });
  assert.equal(blocked.status, 400);
  // تحويل الإجراء إلى تنبيه: يُسمح مع إشارة
  await req('/api/admin/settings', { method: 'POST', admin: ADMIN, body: { bannedWordAction: 'flag' } });
  const flagged = await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'سلعة مشبوهة ثانية', category: 'electronics', city: 'الرياض', price: 300, description: 'حوّل خارج التطبيق وخلاص' } });
  assert.equal(flagged.status, 201);
  stats = (await req('/api/admin/stats', { admin: ADMIN })).data;
  const flag = stats.fraudFlags.find(f => f.type === 'banned_word' && f.listingId === flagged.data.listing.id);
  assert.ok(flag);
  // حسم الإشارة بإخفاء الإعلان + تدقيق
  const resolved = await req('/api/admin/fraud-flags/' + flag.id + '/resolve', { method: 'POST', admin: ADMIN, body: { action: 'hide' } });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.data.listing.status, 'hidden');
  stats = (await req('/api/admin/stats', { admin: ADMIN })).data;
  assert.ok(stats.auditLog.some(a => a.action === 'fraud_flag'));
  // إعادة الحجب الافتراضي لبقية الاختبارات
  await req('/api/admin/settings', { method: 'POST', admin: ADMIN, body: { bannedWordAction: 'block' } });
});

test('v35: دمج شتائم افتراضية مع قائمة الأدمن مرة واحدة دون إعادة ما يحذفه', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'souq-banned-'));
  const file = path.join(dir, 'store.json');
  // إعدادات مخزنة قديمة: قائمة مخصصة بلا علامة إصدار الافتراضيات
  fs.writeFileSync(file, JSON.stringify({ settings: {
    bannedWords: ['عبارة مخصصة للأدمن', 'حوّل خارج التطبيق'], bannedWordAction: 'block' } }));
  let app2 = createApp({ dataFile: file, adminToken: ADMIN, now: () => now });
  await new Promise(r => app2.server.listen(0, r));
  let b2 = 'http://127.0.0.1:' + app2.server.address().port;
  const req2 = async (p2, { method = 'GET', body, token, admin } = {}) => {
    const r = await fetch(b2 + p2, { method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(admin ? { 'x-admin-token': admin } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  try {
    const settings = (await req2('/api/admin/stats', { admin: ADMIN })).data.settings;
    assert.equal(settings.bannedWordsDefaultsVersion, 35);
    assert.ok(settings.bannedWords.length >= 65);
    assert.equal(new Set(settings.bannedWords).size, settings.bannedWords.length);
    assert.ok(settings.bannedWords.includes('عبارة مخصصة للأدمن')); // المخصصة لم تُمسح
    assert.ok(settings.bannedWords.includes('حوّل خارج التطبيق')); // دفع خارج المنصة باقٍ
    assert.ok(settings.bannedWords.some(w => w.includes('أمك'))); // شتائم الأم
    assert.ok(settings.bannedWords.some(w => w.includes('أبوك'))); // شتائم الأب
    await req2('/api/register', { method: 'POST', body: { username: 'banned.seller', name: 'بائع حجب', password: 'secret123', termsAccepted: true } });
    const seller = (await req2('/api/login', { method: 'POST', body: { username: 'banned.seller', password: 'secret123' } })).data.token;
    // صيغ مختلفة: ملتصقة، تشكيل، تاء مربوطة/هاء، تكرار حروف
    for (const [i, text] of ['يابن الكلب', 'يلعن أبوك', 'شرموووطه', 'كس أمّك', 'عبارة مخصصة للأدمن'].entries()) {
      const r = await req2('/api/listings', { method: 'POST', token: seller, body: {
        title: 'إعلان حجب ' + i, category: 'electronics', city: 'الرياض', price: 100 + i, description: text } });
      assert.equal(r.status, 400, text);
    }
    // عبارات بريئة مشابهة لا تُحجب، وأسماء الحيوانات وحدها مسموحة في قسمها
    const ok = await req2('/api/listings', { method: 'POST', token: seller, body: {
      title: 'كلب للتبني', category: 'animals', city: 'الرياض', price: 500,
      description: 'عكس إمكانية الاستبدال، كلب أليف وحمار صغير بصحة جيدة' } });
    assert.equal(ok.status, 201, JSON.stringify(ok.data));
    // الأدمن يحذف الافتراضيات ويبقي المخصصة فقط
    const saved = await req2('/api/admin/settings', { method: 'POST', admin: ADMIN,
      body: { bannedWords: 'عبارة مخصصة للأدمن' } });
    assert.deepEqual(saved.data.settings.bannedWords, ['عبارة مخصصة للأدمن']);
  } finally { app2.server.close(); }
  // إعادة التشغيل لا تعيد الافتراضيات المحذوفة
  app2 = createApp({ dataFile: file, adminToken: ADMIN, now: () => now });
  await new Promise(r => app2.server.listen(0, r));
  b2 = 'http://127.0.0.1:' + app2.server.address().port;
  try {
    const settings = (await req2('/api/admin/stats', { admin: ADMIN })).data.settings;
    assert.deepEqual(settings.bannedWords, ['عبارة مخصصة للأدمن']);
    assert.equal(settings.bannedWordsDefaultsVersion, 35);
  } finally { app2.server.close(); }
});

test('v5: حدود معدل النشر والرسائل قابلة للضبط، والمزايدة مرفوضة', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'souq-rate-'));
  const app2 = createApp({ dataFile: path.join(dir, 'store.json'), adminToken: ADMIN, now: () => now,
    rateLimits: { listings: { max: 2, windowMs: 3600e3 }, messages: { max: 1, windowMs: 3600e3 }, bids: { max: 1, windowMs: 3600e3 } } });
  await new Promise(r => app2.server.listen(0, r));
  const b2 = 'http://127.0.0.1:' + app2.server.address().port;
  const req2 = async (p, { method = 'GET', body, token } = {}) => {
    const r = await fetch(b2 + p, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  };
  try {
    await req2('/api/register', { method: 'POST', body: { username: 'rate.seller', name: 'بائع معدل', password: 'secret123', termsAccepted: true } });
    await req2('/api/register', { method: 'POST', body: { username: 'rate.buyer', name: 'شاري معدل', password: 'secret123', termsAccepted: true } });
    const seller = (await req2('/api/login', { method: 'POST', body: { username: 'rate.seller', password: 'secret123' } })).data.token;
    const buyer = (await req2('/api/login', { method: 'POST', body: { username: 'rate.buyer', password: 'secret123' } })).data.token;
    const mk = (n) => req2('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان معدل ' + n, category: 'electronics', city: 'الرياض', price: 100 + n, description: '' } });
    const ad1 = await mk(1); assert.equal(ad1.status, 201);
    assert.equal((await mk(2)).status, 201);
    assert.equal((await mk(3)).status, 429);
    // رسائل: واحدة ثم حجب
    const conv = (await req2('/api/conversations', { method: 'POST', token: buyer, body: { listingId: ad1.data.listing.id } })).data.conversation;
    assert.equal((await req2('/api/conversations/' + conv.id + '/messages', { method: 'POST', token: buyer, body: { text: 'مرحبًا' } })).status, 201);
    assert.equal((await req2('/api/conversations/' + conv.id + '/messages', { method: 'POST', token: buyer, body: { text: 'رسالة ثانية' } })).status, 429);
    // لا مزاد رسمي: الإنشاء والمزايدة مرفوضان
    const auction = await req2('/api/listings', { method: 'POST', token: seller,
      body: { title: 'محاولة مزاد معدل', category: 'electronics', city: 'الرياض', price: 800, description: '', type: 'auction', endsInMinutes: 1440 } });
    assert.equal(auction.status, 400);
    assert.equal((await req2('/api/listings/' + ad1.data.listing.id + '/bid', { method: 'POST', token: buyer, body: { amount: 900 } })).status, 400);
  } finally { app2.server.close(); }
});

test('v5: لوحة أدمن أغنى تحليلات وبحث وسجل تدقيق', async () => {
  const stats = (await req('/api/admin/stats', { admin: ADMIN })).data;
  assert.equal(stats.last14Days.length, 14);
  assert.ok(Array.isArray(stats.topSellers));
  assert.ok(Array.isArray(stats.topCategories));
  assert.equal(typeof stats.disputeRate, 'number');
  assert.equal(typeof stats.completionRate, 'number');
  assert.ok(stats.auditLog.length >= 1);
  const search = await req('/api/admin/search?q=' + encodeURIComponent('بائع إجازة'), { admin: ADMIN });
  assert.equal(search.status, 200);
  assert.ok(search.data.users.some(u => u.username === 'v5vacseller'));
  const searchAd = await req('/api/admin/search?q=' + encodeURIComponent('سلعة إجازة'), { admin: ADMIN });
  assert.ok(searchAd.data.listings.length >= 1);
  assert.ok(searchAd.data.orders.length >= 1);
  assert.equal((await req('/api/admin/search?q=x')).status, 401);
});

test('v5: نسخ احتياطي واستعادة بتحقق صارم ونسخة أمان', async () => {
  const backupRes = await fetch(base + '/api/admin/backup', { headers: { 'x-admin-token': ADMIN } });
  assert.equal(backupRes.status, 200);
  const backup = await backupRes.json();
  assert.equal(backup.app, 'ghali-market');
  assert.equal(backup.version, 8);
  assert.ok(Array.isArray(backup.store.users) && backup.store.users.length > 0);
  // استعادة غير صالحة تُرفض
  assert.equal((await req('/api/admin/restore', { method: 'POST', admin: ADMIN, body: { backup: { store: { users: [] } } } })).status, 400);
  assert.equal((await req('/api/admin/restore', { method: 'POST', admin: ADMIN, body: { backup: 'نص' } })).status, 400);
  // استعادة صالحة مع نسخة أمان وبقاء البيانات
  const restored = await req('/api/admin/restore', { method: 'POST', admin: ADMIN, body: { backup } });
  assert.equal(restored.status, 200);
  assert.ok(restored.data.safetyBackup.includes('pre-restore'));
  assert.equal(restored.data.users, backup.store.users.length);
  assert.equal((await req('/health')).data.version, 8);
  assert.ok((await req('/api/listings')).data.listings.length >= 1); assert.ok((await req('/api/listings')).data.listings.every(l => !l.isSeed)); // التجريبية مخفية بعد وجود إعلانات حقيقية
  const stats = (await req('/api/admin/stats', { admin: ADMIN })).data;
  assert.ok(stats.auditLog.some(a => a.action === 'restore'));
  assert.ok(stats.auditLog.some(a => a.action === 'backup'));
});

test('v5: صفحات قانونية وواجهة عربي/إنجليزي ووضع ليلي وإمكانية وصول', async () => {
  for (const p of ['/terms', '/escrow-policy', '/privacy', '/faq']) {
    const r = await fetch(base + p);
    assert.equal(r.status, 200, p);
    const html = await r.text();
    assert.match(html, /مسودة/);
    assert.match(html, /مراجعة واعتمادًا قانونيًا|مراجعة.*قانون/);
  }
  const terms = await (await fetch(base + '/terms')).text();
  assert.match(terms, /عمولة المنصة على سعر السلعة فقط دون الشحن: 2% من سعر السلعة وبحد أدنى 5 ريالات/);
  const escrowPolicy = await (await fetch(base + '/escrow-policy')).text();
  assert.match(escrowPolicy, /رسوم الحماية والدفع كبند منفصل/);
  const faq = await (await fetch(base + '/faq')).text();
  for (const s of ['النشر مجاني', '2% وبحد أدنى 5 ريالات', 'بيع بـ50 ريالًا عمولته 5 ريالات', 'بـ300 ريال عمولته 6 ريالات', 'رسوم الحماية والدفع', 'مهلة التأكيد 3 أيام', 'افتح نزاعًا', 'الشحن عن طريق التطبيق', 'خدمات النقل', 'الرقم مخفي افتراضيًا', 'الاتصال وواتساب', 'للتواصل فقط', 'بعد إتمام الصفقة فقط', 'نسخة تجريبية بالمحاكاة']) {
    assert.match(faq, new RegExp(s), s);
  }
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /langToggle/);
  assert.match(home, /themeToggle/);
  assert.match(home, /skip-link/);
  assert.match(home, /aria-label/);
  assert.match(home, /\/escrow-policy/);
  const js = await (await fetch(base + '/app.js')).text();
  assert.match(js, /souqLang/);
  assert.match(js, /souqTheme/);
  assert.match(js, /TAB_EN/);
  assert.match(js, /aria-label/);
  const css = await (await fetch(base + '/styles.css')).text();
  assert.match(css, /data-theme="dark"/);
  assert.match(css, /:focus-visible/);
});

test('v6: إخفاء التجريبية بعد الحقيقي ومنع التكرار والنشر الفوري بلا جدولة', async () => {
  const seller = await makeUser('v6seller', 'بائع سادس');
  const body = { title: 'شفروليه سبارك تجربة سادسة', category: 'cars', city: 'الرياض', price: 10000,
    description: 'نظيفة', specs: { brand: 'شفروليه', model: 'سبارك', year: 2019 },
    publishMode: 'now', publishAt: now - 3600e3 }; // وقت قديم متبقٍّ لا يرفض النشر الفوري
  const created = await req('/api/listings', { method: 'POST', token: seller, body });
  assert.equal(created.status, 201);
  assert.equal(created.data.listing.status, 'active');
  assert.equal(created.data.listing.isSeed, false);
  assert.ok(created.data.listing.publishedAt);
  const duplicate = await req('/api/listings', { method: 'POST', token: seller, body });
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.data.duplicate, true);
  assert.equal(duplicate.data.listingId, created.data.listing.id);
  const list = await req('/api/listings');
  assert.equal(list.data.demoListingsHidden, true);
  assert.ok(list.data.listings.length >= 1);
  assert.ok(list.data.listings.every(l => !l.isSeed && !String(l.id).startsWith('seed-')));
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.doesNotMatch(js, /id="publishAt"|جدولة النشر|وقت النشر المجدول/);
  assert.match(js, /submitPostBtn/);
  assert.match(js, /btn\.disabled = true/);
  assert.match(js, /publishMode: 'now'/);
});

test('v6: صور المحادثة وإعلانات مشابهة وواتساب وتنبيه وبطاقة وشرح الضمان', async () => {
  const seller = await makeUser('v6chatSeller', 'بائع محادثة سادس');
  const buyer = await makeUser('v6chatBuyer', 'شاري محادثة سادس');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: {
    title: 'هيونداي أكسنت مشابهة سادسة', category: 'cars', city: 'جدة', price: 22000, description: 'حالة ممتازة',
    specs: { brand: 'هيونداي', model: 'أكسنت', year: 2020 }, images: [PNG_1PX, PNG_1PX] } })).data.listing;
  const similarAd = (await req('/api/listings', { method: 'POST', token: seller, body: {
    title: 'هيونداي إلنترا مشابهة سادسة', category: 'cars', city: 'جدة', price: 24000, description: 'قريبة',
    specs: { brand: 'هيونداي', model: 'إلنترا', year: 2021 } } })).data.listing;
  assert.equal(ad.imageCount, 2);
  const detail = await req('/api/listings/' + ad.id, { token: buyer });
  assert.equal(detail.status, 200);
  assert.ok(detail.data.similar.some(l => l.id === similarAd.id));
  assert.ok(detail.data.similar.every(l => l.id !== ad.id && !l.isSeed));

  const conv = (await req('/api/conversations', { method: 'POST', token: buyer, body: { listingId: ad.id } })).data.conversation;
  const photoMsg = await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: buyer,
    body: { text: 'هذه صورة توضيحية', images: [PNG_1PX] } });
  assert.equal(photoMsg.status, 201);
  assert.equal(photoMsg.data.message.images.length, 1);
  assert.match(photoMsg.data.message.images[0], /^\/uploads\//);
  const imageOnly = await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: seller,
    body: { images: [PNG_1PX, PNG_1PX] } });
  assert.equal(imageOnly.status, 201);
  assert.equal(imageOnly.data.message.text, '');
  assert.equal((await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: buyer,
    body: { images: ['data:image/png;base64,aGVsbG8gd29ybGQ='] } })).status, 400);
  assert.equal((await req(`/api/conversations/${conv.id}/messages`, { method: 'POST', token: buyer,
    body: { images: Array(4).fill(PNG_1PX) } })).status, 400);
  const opened = await req('/api/conversations/' + conv.id, { token: buyer });
  assert.equal(opened.data.messages.filter(m => m.images && m.images.length).length, 2);
  const convList = await req('/api/my/conversations', { token: buyer });
  assert.ok(convList.data.conversations.some(c => c.id === conv.id && c.lastMessage === '📷 صورة'));

  const home = await (await fetch(base + '/')).text();
  assert.match(home, /styles\.css\?v=76/);
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /كيف يعمل الضمان/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /إعلانات مشابهة/);
  // v68: عنوان المشابهات موحّد «إعلانات مشابهة» في كل الأقسام، والفراغ «لا توجد إعلانات مشابهة بعد.»
  assert.doesNotMatch(js, /سيارات مشابهة|أجهزة مشابهة|حيوانات مشابهة|عقارات مشابهة|أثاث مشابه|منتجات مشابهة|معدات مشابهة|أوانٍ مشابهة|قطع مشابهة|ساعات ومجوهرات مشابهة|ألعاب مشابهة|خدمات مشابهة|وظائف مشابهة|سلع مشابهة/);
  assert.match(js, /'لا توجد ' \+ catUi\(l\.category\)\.similar \+ ' بعد\.'/);
  assert.match(js, /whatsapp-btn/);
  assert.match(js, /شارك الإعلان في واتساب/);
  assert.match(js, /نبهني عند نزول إعلان مشابه/);
  assert.match(js, /relativeTime/);
  assert.match(js, /photo-count/);
  assert.match(js, /escrowGuide/);
  assert.match(js, /chatPhotos/);
  assert.equal((await req('/health')).data.version, 8);
  assert.equal((await req('/api/meta')).data.version, 8);
});

test('شركات السيارات وموديلاتها: بيانات وفلترة وحفظ الاختيار', async () => {
  const meta = (await req('/api/meta')).data;
  assert.ok(meta.carMakes);
  const makes = Object.keys(meta.carMakes);
  assert.ok(makes.length >= 100, 'جميع الشركات تقريبًا: ' + makes.length);
  for (const make of ['تويوتا', 'لكزس', 'هيونداي', 'كيا', 'نيسان', 'شفروليه', 'فورد', 'مرسيدس', 'بي إم دبليو', 'أودي', 'هوندا', 'مازدا', 'ميتسوبيشي', 'إيسوزو', 'جي إم سي', 'دودج', 'جيب', 'لاند روفر', 'بورش', 'فولكس واجن', 'سوزوكي', 'رينو', 'بيجو', 'شانجان', 'جيلي', 'هافال', 'إم جي', 'شيري', 'دايهاتسو', 'سانج يونج', 'ألفا روميو', 'جاكوار', 'تسلا', 'هونشي', 'جي إيه سي', 'إكسيد', 'أومودا', 'جايكو', 'تانك', 'زيكر', 'نيو', 'إكس بينج', 'لي أوتو', 'دونج فينج', 'ماكسوس', 'كاديلاك', 'إنفينيتي', 'جينيسيس'])
    assert.ok(Array.isArray(meta.carMakes[make]) && meta.carMakes[make].length >= 3, make);
  for (const model of ['كامري', 'كورولا', 'لاندكروزر', 'هايلكس']) assert.ok(meta.carMakes['تويوتا'].includes(model));
  for (const model of ['ES', 'LX', 'RX']) assert.ok(meta.carMakes['لكزس'].includes(model));
  assert.ok(!meta.carMakes['تويوتا'].includes('لكزس')); // لكزس شركة مستقلة
  for (const model of ['سبارك', 'تاهو', 'سيلفرادو']) assert.ok(meta.carMakes['شفروليه'].includes(model));
  const totalModels = makes.reduce((n, m) => n + meta.carMakes[m].length, 0);
  assert.ok(totalModels >= 600, 'موديلات: ' + totalModels);
  // تأكيد Obud: مرسيدس وبي إم دبليو وشانجان وشيري بموديلاتها الشائعة
  for (const model of ['C-Class', 'E-Class', 'S-Class', 'GLE', 'G-Class']) assert.ok(meta.carMakes['مرسيدس'].includes(model));
  for (const model of ['الفئة الثالثة', 'الفئة الخامسة', 'X5', 'X6', 'M4']) assert.ok(meta.carMakes['بي إم دبليو'].includes(model));
  for (const model of ['CS75', 'CS95', 'ألسفن', 'يوني-T', 'هنتر']) assert.ok(meta.carMakes['شانجان'].includes(model));
  for (const model of ['تيجو 7 برو', 'تيجو 8 برو', 'أريزو 6']) assert.ok(meta.carMakes['شيري'].includes(model));
  // حقول السيارة أصبحت اختيارًا متسلسلًا مع بقاء السنة/القير/الممشى
  const carFields = meta.specFields.cars;
  assert.equal(carFields.find(f => f.key === 'brand').type, 'carBrand');
  assert.equal(carFields.find(f => f.key === 'model').type, 'carModel');
  assert.deepEqual(carFields.map(f => f.key), ['carType', 'brand', 'model', 'year', 'gear', 'mileage']);

  // حفظ اختيار من القائمة والفلترة به (مثل إعلان شفروليه سبارك الحالي)
  const seller = await makeUser('carseller', 'بائع سيارات');
  const ad = (await req('/api/listings', { method: 'POST', token: seller, body: {
    title: 'تويوتا لاندكروزر اختيار متسلسل', category: 'cars', city: 'الرياض', price: 180000, description: 'فل كامل',
    specs: { brand: 'تويوتا', model: 'لاندكروزر', year: 2022, gear: 'أوتوماتيك', mileage: 60000 } } })).data.listing;
  assert.deepEqual(ad.specs, { brand: 'تويوتا', model: 'لاندكروزر', year: 2022, gear: 'أوتوماتيك', mileage: 60000 });
  const byBrandModel = await req('/api/listings?category=cars&spec_brand=' + encodeURIComponent('تويوتا') + '&spec_model=' + encodeURIComponent('لاندكروزر'));
  assert.ok(byBrandModel.data.listings.some(l => l.id === ad.id));
  const wrongModel = await req('/api/listings?category=cars&spec_brand=' + encodeURIComponent('تويوتا') + '&spec_model=' + encodeURIComponent('سبارك'));
  assert.ok(!wrongModel.data.listings.some(l => l.id === ad.id));
  const spark = await req('/api/listings?category=cars&spec_brand=' + encodeURIComponent('شفروليه') + '&spec_model=' + encodeURIComponent('سبارك'));
  assert.ok(spark.data.listings.some(l => l.specs && l.specs.brand === 'شفروليه' && l.specs.model === 'سبارك'));

  // شركة/موديل يدويان عبر «أخرى» يُحفظان كما هما ويُفلتر بهما
  const custom = (await req('/api/listings', { method: 'POST', token: seller, body: {
    title: 'سيارة شركة يدوية فريدة', category: 'cars', city: 'جدة', price: 30000, description: '',
    specs: { brand: 'شركة يدوية', model: 'موديل يدوي', year: 2018 } } })).data.listing;
  assert.equal(custom.specs.brand, 'شركة يدوية');
  assert.equal(custom.specs.model, 'موديل يدوي');
  const byCustom = await req('/api/listings?category=cars&spec_brand=' + encodeURIComponent('شركة يدوية'));
  assert.ok(byCustom.data.listings.some(l => l.id === custom.id));

  // الواجهة: اختيار متسلسل في النشر/التعديل والفلاتر، بلا جدولة، أصول v11
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /carBrandSelectHtml/);
  assert.match(js, /carModelSelectHtml/);
  assert.match(js, /carSpecChanged/);
  assert.match(js, /filterCarChanged/);
  assert.match(js, /أخرى \(اكتبها بنفسك\)/);
  assert.match(js, /موديل آخر \(اكتبه بنفسك\)/);
  assert.match(js, /اختر الشركة أولًا/);
  assert.doesNotMatch(js, /id="publishAt"|وقت النشر المجدول/);
  assert.doesNotMatch(js, /\?\.|\?\?|catch \{/);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /styles\.css\?v=76/);
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  assert.equal((await req('/health')).data.version, 8);
});

test('الأقسام الثلاثة عشر ومواصفاتها وإخفاء أخرى فقط', async () => {
  const meta = (await req('/api/meta')).data;
  assert.deepEqual(meta.categories.map(c => c.id), ['cars', 'electronics', 'animals', 'realestate', 'furniture', 'cosmetics', 'equipment', 'kitchenware', 'fashion', 'watches', 'gaming', 'services', 'jobs']);
  assert.deepEqual(meta.specFields.electronics.map(f => f.key), ['deviceType', 'brand', 'capacity', 'condition']);
  assert.deepEqual(meta.specFields.electronics[0].options, ['جوال', 'تابلت', 'لابتوب', 'كمبيوتر', 'تلفزيون', 'ثلاجة', 'غسالة', 'مكيف', 'فرن', 'ميكروويف', 'كاميرا', 'سماعات', 'ساعة ذكية', 'طابعة', 'أجهزة مطبخ', 'أخرى']);
  assert.deepEqual(meta.specFields.animals.map(f => f.key), ['animalType', 'age', 'gender']);
  assert.deepEqual(meta.specFields.animals[0].options, ['قطط', 'كلاب', 'طيور', 'خيول', 'إبل', 'أغنام', 'ماعز', 'أبقار', 'أسماك', 'أرانب', 'زواحف', 'مستلزمات حيوانات', 'أخرى']);
  assert.deepEqual(meta.specFields.realestate.map(f => f.key), ['propertyType', 'dealType', 'rooms', 'area', 'district']);
  assert.deepEqual(meta.specFields.realestate[0].options, ['شقة', 'فيلا', 'دوبلكس', 'دور', 'أرض', 'مزرعة', 'استراحة', 'شاليه', 'عمارة', 'قصر', 'بنتهاوس', 'استوديو', 'محل', 'معرض', 'مكتب', 'مستودع', 'ورشة', 'أخرى']);
  assert.deepEqual(meta.specFields.furniture.map(f => f.key), ['furnitureType', 'condition']);
  assert.deepEqual(meta.specFields.cosmetics.map(f => f.key), ['cosmeticType', 'brand', 'condition']);
  assert.deepEqual(meta.specFields.cosmetics[2].options, ['جديد', 'مستعمل']);
  assert.deepEqual(meta.specFields.equipment.map(f => f.key), ['equipmentType', 'brand', 'condition']);
  assert.deepEqual(meta.specFields.equipment[0].options, ['صناعية', 'بناء', 'زراعية', 'ورش', 'مولدات', 'رافعات', 'حفارات', 'معدات ثقيلة', 'أدوات كهربائية', 'معدات مطاعم', 'معدات طبية', 'أخرى']);
  assert.deepEqual(meta.specFields.kitchenware.map(f => f.key), ['kitchenType', 'material', 'condition']);
  assert.deepEqual(meta.specFields.kitchenware[0].options, ['قدور', 'مقالي', 'صحون', 'أكواب', 'أدوات طبخ', 'أطقم سفرة', 'أجهزة مطبخ', 'تخزين وتنظيم', 'ترامس وضيافة', 'أخرى']);
  assert.deepEqual(meta.specFields.fashion.map(f => f.key), ['fashionType', 'size', 'condition']);
  assert.deepEqual(meta.specFields.fashion[0].options, ['رجالي', 'نسائي', 'أطفال', 'عبايات', 'فساتين', 'أحذية', 'حقائب', 'إكسسوارات', 'ملابس رياضية', 'ثياب وشماغ', 'أخرى']);
  assert.deepEqual(meta.specFields.watches.map(f => f.key), ['watchType', 'brand', 'condition']);
  assert.deepEqual(meta.specFields.watches[0].options, ['ساعات', 'ساعات رجالية', 'ساعات نسائية', 'ذهب', 'ألماس', 'فضة', 'أحجار كريمة', 'مجوهرات', 'خواتم', 'سلاسل', 'أخرى']);
  assert.deepEqual(meta.specFields.gaming.map(f => f.key), ['gamingType', 'platform', 'condition']);
  assert.deepEqual(meta.specFields.gaming[1].options, ['بلايستيشن', 'إكس بوكس', 'نينتندو', 'كمبيوتر', 'جوال']);
  assert.deepEqual(meta.specFields.services.map(f => f.key), ['serviceType']);
  assert.deepEqual(meta.specFields.services[0].options, ['صيانة', 'سباكة', 'كهرباء', 'تكييف', 'نقل عفش', 'تنظيف', 'تصوير', 'تصميم', 'تعليم', 'مقاولات', 'حدائق', 'سيارات', 'تجميل', 'مناسبات', 'أخرى']);
  assert.deepEqual(meta.specFields.jobs.map(f => f.key), ['jobField', 'workType']);
  assert.deepEqual(meta.specFields.jobs[1].options, ['كامل', 'جزئي', 'عن بعد']);
  assert.equal(meta.specFields.other, undefined);

  const seller = await makeUser('catseller', 'بائع أقسام');
  const cases = [
    ['electronics', 'ثلاجة أجهزة فريدة', { deviceType: 'ثلاجة', brand: 'إل جي', condition: 'مستعمل ممتاز' }, 'spec_deviceType', 'ثلاجة'],
    ['animals', 'قطة حيوانات فريدة', { animalType: 'قطط', age: '6 شهور', gender: 'أنثى' }, 'spec_animalType', 'قطط'],
    ['furniture', 'كنب أثاث فريد', { furnitureType: 'كنب', condition: 'شبه جديد' }, 'spec_furnitureType', 'كنب'],
    ['cosmetics', 'عطر تجميل فريد', { cosmeticType: 'عطور', brand: 'ديور', condition: 'جديد' }, 'spec_cosmeticType', 'عطور'],
    ['equipment', 'رافعة معدات فريدة', { equipmentType: 'بناء', brand: 'كاتربيلر', condition: 'مستعمل' }, 'spec_equipmentType', 'بناء'],
    ['kitchenware', 'قدر أواني فريد', { kitchenType: 'قدور', material: 'ستانلس', condition: 'شبه جديد' }, 'spec_kitchenType', 'قدور'],
    ['fashion', 'عباية أزياء فريدة', { fashionType: 'عبايات', size: '54', condition: 'جديد' }, 'spec_fashionType', 'عبايات'],
    ['watches', 'ساعة مجوهرات فريدة', { watchType: 'ساعات', brand: 'أوميغا', condition: 'شبه جديد' }, 'spec_watchType', 'ساعات'],
    ['gaming', 'جهاز ألعاب فريد', { gamingType: 'أجهزة ألعاب', platform: 'بلايستيشن', condition: 'مستعمل ممتاز' }, 'spec_platform', 'بلايستيشن'],
    ['services', 'خدمة نقل فريدة', { serviceType: 'نقل عفش' }, 'spec_serviceType', 'نقل عفش'],
    ['jobs', 'وظيفة مبيعات فريدة', { jobField: 'مبيعات', workType: 'كامل' }, 'spec_workType', 'كامل'],
  ];
  for (const [category, title, specs, param, value] of cases) {
    const caseSeller = await makeUser('cat.' + category, 'بائع ' + category);
    const created = await req('/api/listings', { method: 'POST', token: caseSeller, body: { title, category, city: 'الرياض', price: 700, description: '', specs } });
    assert.equal(created.status, 201, title);
    assert.deepEqual(created.data.listing.specs, specs);
    const found = await req('/api/listings?category=' + category + '&' + param + '=' + encodeURIComponent(value));
    assert.ok(found.data.listings.some(l => l.id === created.data.listing.id), title);
  }

  // نشر/بحث محفوظ في قسم «أخرى» المحذوف مرفوض، والبحث عنه لا يرجع شيئًا
  for (const legacy of ['other']) {
    const rejected = await req('/api/listings', { method: 'POST', token: seller, body: { title: 'إعلان قسم قديم', category: legacy, city: 'الرياض', price: 100, description: '' } });
    assert.equal(rejected.status, 400);
    assert.match(rejected.data.error, /الأقسام المتاحة الآن/);
    assert.equal((await req('/api/listings?category=' + legacy)).data.listings.length, 0);
    assert.equal((await req('/api/my/saved-searches', { method: 'POST', token: seller, body: { category: legacy } })).status, 400);
  }

  // الواجهة: 13 قسمًا وتنبيهات الأقسام الجديدة وأصول v12، بلا قسم «أخرى»
  const js = await (await fetch(base + '/app.js?v=76')).text();
  for (const name of ['سيارات', 'أجهزة', 'حيوانات', 'عقارات', 'أثاث', 'مستحضرات تجميل', 'معدات', 'أواني منزلية', 'ملابس وأزياء', 'ساعات ومجوهرات', 'ألعاب إلكترونية', 'خدمات', 'وظائف']) assert.match(js, new RegExp(name));
  assert.doesNotMatch(js, /id:'other'/);
  assert.match(js, /المنتجات المقلدة قد تضر البشرة/);
  assert.match(js, /شهادة الأصالة/);
  assert.match(js, /لا تشارك كلمة مرور حسابك/);
  assert.match(js, /الضمان ينطبق على الخدمات/);
  assert.match(js, /الوظائف للإعلانات والتواصل فقط/);
  assert.doesNotMatch(js, /\?\.|\?\?|catch \{/);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /styles\.css\?v=76/);
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
});

test('بيانات قسم أخرى القديمة محفوظة لكن مخفية، والوظائف والسيارة الحقيقية ظاهرتان', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'souq-legacy-'));
  const file = path.join(dir, 'store.json');
  const mk = (id, category, title, price, specs) => ({ id, category, title, price, city: 'الرياض', icon: '📦',
    description: '', sellerId: 'legacy-owner', sellerName: 'عبود', status: 'active', images: [], featuredUntil: null,
    specs: specs || {}, priceHistory: [], createdAt: Date.now(), publishedAt: Date.now(), type: 'fixed', views: 0 });
  fs.writeFileSync(file, JSON.stringify({ users: [], sessions: [], favorites: {}, orders: [], transactions: [],
    conversations: [], messages: [], offers: [], ratings: [], notifications: [], reports: [], bids: [],
    walletTransactions: [], savedSearches: [], verificationRequests: [], coupons: [], fraudFlags: [], auditLog: [],
    settings: { preModeration: false },
    listings: [
      mk('legacy-job-1', 'jobs', 'وظيفة قديمة محفوظة', 5000),
      mk('legacy-other-1', 'other', 'سلعة أخرى قديمة محفوظة', 300),
      mk('real-spark-1', 'cars', 'شفروليه سبارك 2019', 10000, { brand: 'شفروليه', model: 'سبارك', year: 2019 }),
    ] }));
  const legacy = createApp({ dataFile: file, adminToken: ADMIN, now: () => now });
  await new Promise(r => legacy.server.listen(0, r));
  const lbase = 'http://127.0.0.1:' + legacy.server.address().port;
  try {
    const all = await (await fetch(lbase + '/api/listings')).json();
    assert.deepEqual(all.listings.map(l => l.id).sort(), ['legacy-job-1', 'real-spark-1']); // الوظائف عادت قسمًا ظاهرًا، وأخرى مخفية، والتجريبي مخفي لوجود حقيقي
    assert.equal((await fetch(lbase + '/api/listings/legacy-job-1')).status, 200);
    assert.equal((await fetch(lbase + '/ad/legacy-other-1')).status, 404);
    const spark = await (await fetch(lbase + '/api/listings/real-spark-1')).json();
    assert.equal(spark.listing.title, 'شفروليه سبارك 2019');
    assert.ok(spark.similar.every(l => l.category !== 'other'));
    // البيانات القديمة لم تُحذف من الملف
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.ok(saved.listings.some(l => l.id === 'legacy-job-1'));
    assert.ok(saved.listings.some(l => l.id === 'legacy-other-1'));
  } finally { legacy.server.close(); }
});

test('الوظائف: لا شراء بالضمان ولا عروض، ولا مزاد رسمي في أي قسم، والمحادثة تعمل', async () => {
  const employer = await makeUser('employer1', 'صاحب عمل');
  const seeker = await makeUser('seeker1', 'باحث عن عمل');
  const job = await req('/api/listings', { method: 'POST', token: employer, body: { title: 'مطلوب محاسب', category: 'jobs', city: 'الرياض', price: 6000, description: 'خبرة 3 سنوات', specs: { jobField: 'محاسبة', workType: 'عن بعد' } } });
  assert.equal(job.status, 201);
  assert.deepEqual(job.data.listing.specs, { jobField: 'محاسبة', workType: 'عن بعد' });
  const buy = await req('/api/orders', { method: 'POST', token: seeker, body: { listingId: job.data.listing.id } });
  assert.equal(buy.status, 400); assert.match(buy.data.error, /الوظائف للإعلانات والتواصل فقط/);
  const offer = await req('/api/offers', { method: 'POST', token: seeker, body: { listingId: job.data.listing.id, amount: 5000 } });
  assert.equal(offer.status, 400); assert.match(offer.data.error, /لا عروض سعر/);
  const auction = await req('/api/listings', { method: 'POST', token: employer, body: { title: 'وظيفة مزاد', category: 'jobs', city: 'الرياض', price: 100, description: '', type: 'auction', endsInMinutes: 1440 } });
  assert.equal(auction.status, 400); assert.match(auction.data.error, /لا مزاد/);
  const conv = await req('/api/conversations', { method: 'POST', token: seeker, body: { listingId: job.data.listing.id } });
  assert.equal(conv.status, 200);
  // واجهة الأقسام v28: لا مزاد رسمي في أي قسم، تسمية سعر مناسبة لكل قسم، والسوم في التعليقات
  const js = await (await fetch(base + '/app.js?v=76')).text();
  for (const marker of ["'الراتب/المقابل (ريال)'", "'الراتب والوصف'", "'سعر الخدمة (ريال)'", "'سعر الخدمة والوصف'",
    "'نشر الخدمة الآن'", "'السعر/الإيجار (ريال)'",
    "'سعر السيارة (ريال)'", "'سعر الحيوان (ريال)'",
    "'سعر الجهاز (ريال)'", "'سعر الأثاث (ريال)'",
    "'سعر المنتج (ريال)'", "'سعر المعدة (ريال)'",
    "'سعر الأداة (ريال)'", "'سعر القطعة (ريال)'",
    "'سعر اللعبة/الجهاز (ريال)'",
    'اكتب مهام الوظيفة والخبرة المطلوبة والمزايا وساعات العمل', "'نشر الوظيفة الآن'",
    'انشر بسعرك، والناس تزايد/تسوم في التعليقات',
    'زايد/سوم في التعليقات أو اسأل البائع هنا',
    'if (catUi(category).noSuggestion)']) assert.ok(js.includes(marker), marker);
  for (const gone of ['id="ltypeWrap"', 'id="auctionOption"', 'id="auctionFields"', 'placeBid', 'bidAmount',
    'auction-badge', 'سعر بداية المزاد', '🔨 مزاد', 'مزايداتي'])
    assert.ok(!js.includes(gone), 'يجب ألا يظهر: ' + gone);
  const meta28 = (await req('/api/meta')).data;
  assert.equal(meta28.auctionEnabled, false);
  assert.deepEqual(meta28.noAuctionCategories, meta28.categories.map(c => c.id));
  // المزاد مرفوض من الخادم في الخدمات وكل الأقسام
  const svcAuction = await req('/api/listings', { method: 'POST', token: employer, body: { title: 'خدمة مزاد', category: 'services', city: 'الرياض', price: 100, description: '', type: 'auction', endsInMinutes: 1440 } });
  assert.equal(svcAuction.status, 400); assert.match(svcAuction.data.error, /الخدمات بسعر خدمة ثابت — لا مزاد رسمي عليها/);
  for (const cat of meta28.categories.map(c => c.id)) {
    const a = await req('/api/listings', { method: 'POST', token: employer, body: { title: 'محاولة مزاد ' + cat, category: cat, city: 'الرياض', price: 1000, description: '', type: 'auction', endsInMinutes: 1440 } });
    assert.equal(a.status, 400, cat);
  }
  // الخدمات تبقى بالضمان: شراء خدمة يبدأ حجزًا
  const provider = await makeUser('provider1', 'مقدم خدمة');
  const svc = await req('/api/listings', { method: 'POST', token: provider, body: { title: 'تنظيف منازل', category: 'services', city: 'جدة', price: 300, description: '', specs: { serviceType: 'تنظيف' } } });
  assert.equal(svc.status, 201);
  const order = await req('/api/orders', { method: 'POST', token: seeker, body: { listingId: svc.data.listing.id } });
  assert.equal(order.status, 201);
  assert.equal(order.data.order.status, 'held');
});

test('عارض الصور بملء الشاشة: معرض الإعلان وبطاقة ومحادثة وأدلة، وأصول v15', async () => {
  const js = await (await fetch(base + '/app.js?v=76')).text();
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /styles\.css\?v=76/);
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  // العارض نفسه: إغلاق، أسهم، عداد عربي، سحب، لوحة مفاتيح، إغلاق بالضغط خارج الصورة، منع قائمة السياق
  for (const marker of ['lightbox-close', 'lightbox-prev', 'lightbox-next', 'lightbox-counter', 'arabicNum',
    'touchstart', 'touchend', "e.key === 'Escape'", "e.key === 'ArrowLeft'", "e.key === 'ArrowRight'",
    "addEventListener('contextmenu'", 'openImageSet', 'اضغط أي صورة لتكبيرها']) assert.ok(js.includes(marker), marker);
  // نقاط الفتح: معرض الإعلان، أيقونة تكبير البطاقة، صور المحادثة، أدلة النزاع (طلبات + أدمن)
  for (const marker of ["'detail-' + l.id", "'card-' + l.id", 'zoom-btn', "'chat-' + c.id", "'evidence-' + o.id", "'admin-evidence-' + o.id"])
    assert.ok(js.includes(marker), marker);
  // صورة البطاقة نفسها ما زالت تفتح الإعلان (التنقل غير مكسور)، والتكبير يوقف الانتشار
  assert.match(js, /onclick="detail\('\$\{l\.id\}'\)"/);
  assert.match(js, /event\.stopPropagation\(\)/);
  // تنسيق العارض: ملء الشاشة، صورة بلا قص، منع قائمة الضغط المطول
  for (const marker of ['.lightbox{position:fixed', 'object-fit:contain', '-webkit-touch-callout:none', '.zoom-btn{', 'body.lightbox-open{overflow:hidden}'])
    assert.ok(css.includes(marker), marker);
  assert.doesNotMatch(js, /\?\./);
  assert.doesNotMatch(js, /\?\?/);
  assert.doesNotMatch(js, /catch \{/);
});

test('أمان: رؤوس حماية وكوكي جلسة HttpOnly وخروج وتغيير كلمة مرور يبطل الجلسات', async () => {
  const home = await fetch(base + '/');
  assert.match(home.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.match(home.headers.get('content-security-policy') || '', /frame-ancestors 'none'/);
  assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(home.headers.get('x-frame-options'), 'DENY');
  assert.ok(home.headers.get('referrer-policy'));
  assert.ok(home.headers.get('permissions-policy'));
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.doesNotMatch(js, /storageSet\('souqToken'/);
  assert.doesNotMatch(js, /sessionStorage/);

  await req('/api/register', { method: 'POST', body: { name: 'أمان', email: 'sec@example.com', password: 'secret123', termsAccepted: true } });
  const loginRes = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'sec@example.com', password: 'secret123' }) });
  assert.equal(loginRes.status, 200);
  const cookie = loginRes.headers.get('set-cookie') || '';
  assert.match(cookie, /ghali_session=/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /SameSite=Lax/);
  const pair = cookie.split(';')[0];
  const meRes = await fetch(base + '/api/me', { headers: { Cookie: pair } });
  assert.equal(meRes.status, 200);
  const token = (await loginRes.clone().json().catch(() => ({}))).token;
  // تغيير كلمة المرور يبطل التوكن والكوكي
  const changed = await req('/api/change-password', { method: 'POST', token,
    body: { currentPassword: 'secret123', newPassword: 'secret456' } });
  assert.equal(changed.status, 200);
  assert.equal((await req('/api/me', { token })).status, 401);
  assert.equal((await fetch(base + '/api/me', { headers: { Cookie: pair } })).status, 401);
  // كلمة مرور قصيرة مرفوضة
  assert.equal((await req('/api/register', { method: 'POST',
    body: { name: 'قصير', email: 'short@example.com', password: '1234567', termsAccepted: true } })).status, 400);
});

test('أمان: CSRF وحجم الطلب ونوع المحتوى وحد محاولات الدخول', async () => {
  const cross = await fetch(base + '/api/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://evil.example' },
    body: JSON.stringify({ email: 'sec@example.com', password: 'secret456' }) });
  assert.equal(cross.status, 403);
  const wrongType = await fetch(base + '/api/login', { method: 'POST',
    headers: { 'Content-Type': 'text/plain' }, body: 'email=x' });
  assert.equal(wrongType.status, 415);
  const big = await fetch(base + '/api/login', { method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'a@b.co', password: 'x'.repeat(300000) }) });
  assert.equal(big.status, 413);
  let last = 0;
  for (let i = 0; i < 11; i++)
    last = (await req('/api/login', { method: 'POST', body: { email: 'victim@example.com', password: 'wrong-pass' } })).status;
  assert.equal(last, 429);
});

test('أمان: لا تسريب جلسات في النسخة الاحتياطية وحدود المبالغ والمفضلة وXSS في صفحة المشاركة', async () => {
  const backupRes = await fetch(base + '/api/admin/backup', { headers: { 'x-admin-token': ADMIN } });
  assert.equal(backupRes.status, 200);
  const backup = await backupRes.json();
  assert.deepEqual(backup.store.sessions, []);
  assert.equal((await req('/api/admin/stats', { admin: 'wrong' })).status, 401);

  const seller = await makeUser('sec.seller', 'بائع أمان');
  const buyer = await makeUser('sec.buyer', 'شاري أمان');
  const ad = (await req('/api/listings', { method: 'POST', token: seller,
    body: { title: '<script>alert(1)</script>', category: 'electronics', city: 'الرياض', price: 500, description: 'وصف' } })).data.listing;
  const share = await (await fetch(base + '/ad/' + ad.id)).text();
  assert.doesNotMatch(share, /<script>alert/);
  assert.match(share, /&lt;script&gt;/);
  assert.equal((await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: 999999 } })).status, 400);
  assert.equal((await req('/api/offers', { method: 'POST', token: buyer, body: { listingId: ad.id, amount: -5 } })).status, 400);
  assert.equal((await req('/api/favorites/ad-nonexistent', { method: 'POST', token: buyer })).status, 404);
  assert.equal((await req('/api/listings', { method: 'POST', token: seller,
    body: { title: 'سعر ضخم', category: 'cars', city: 'الرياض', price: 999999999, description: '' } })).status, 400);
  const pub = JSON.stringify((await req('/api/listings')).data);
  assert.doesNotMatch(pub, /pwHash|tokenHash|submissionKey/);
});


test('v37: باقات التمييز يوم/أسبوع/شهر/سنة بسعر السيرفر وكوبونات محدودة بالرسوم', async () => {
  const meta = await req('/api/meta');
  assert.deepEqual(meta.data.featuredPackages, [
    { id: 'day', days: 1, price: 9, label: 'يوم واحد' },
    { id: 'week', days: 7, price: 29, label: 'أسبوع (7 أيام)' },
    { id: 'month', days: 30, price: 49, label: 'شهر (30 يومًا)' },
    { id: 'year', days: 365, price: 299, label: 'سنة (365 يومًا)' },
  ]);
  assert.equal(meta.data.featuredPricePerDay, undefined);
  const seller = await makeUser('seller.packages', 'بائع باقات');
  const mk = async (title) => (await req('/api/listings', { method: 'POST', token: seller,
    body: { title, category: 'electronics', city: 'الرياض', price: 100, description: '' } })).data.listing;
  for (const pkg of meta.data.featuredPackages) {
    const ad = await mk('باقة تمييز ' + pkg.id);
    const before = now;
    // سعر مرسل من العميل يجب تجاهله تمامًا
    const feat = await req(`/api/listings/${ad.id}/feature`, { method: 'POST', token: seller,
      body: { packageId: pkg.id, price: 1, fee: 1 } });
    assert.equal(feat.status, 200, pkg.id);
    assert.equal(feat.data.grossFee, pkg.price, pkg.id);
    assert.equal(feat.data.fee, pkg.price, pkg.id);
    assert.equal(feat.data.days, pkg.days, pkg.id);
    assert.equal(feat.data.package.id, pkg.id);
    assert.equal(feat.data.demo, true);
    assert.equal(feat.data.listing.featuredUntil, before + pkg.days * 24 * 3600e3, pkg.id);
  }
  const ad = await mk('باقة تمييز مرفوضة');
  assert.equal((await req(`/api/listings/${ad.id}/feature`, { method: 'POST', token: seller, body: { days: 3 } })).status, 400);
  assert.equal((await req(`/api/listings/${ad.id}/feature`, { method: 'POST', token: seller, body: { packageId: 'bogus' } })).status, 400);
  assert.equal((await req(`/api/listings/${ad.id}/feature`, { method: 'POST', token: seller, body: { packageId: 'week', days: 30 } })).status, 400);
  // كوبون ثابت أكبر من رسوم باقة اليوم: الخصم يُحدّ بالرسوم فلا يصير السعر سالبًا
  await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'FEATCAP', type: 'fixed', value: 40, appliesTo: 'featured', maxUses: 5, expiresInDays: 30 } });
  const capped = await req(`/api/listings/${ad.id}/feature`, { method: 'POST', token: seller, body: { packageId: 'day', couponCode: 'FEATCAP' } });
  assert.equal(capped.data.grossFee, 9);
  assert.equal(capped.data.couponDiscount, 9);
  assert.equal(capped.data.fee, 0);
  // كوبون نسبة على باقة الشهر
  await req('/api/admin/coupons', { method: 'POST', admin: ADMIN, body: { code: 'FEAT50', type: 'percent', value: 50, appliesTo: 'featured', maxUses: 5, expiresInDays: 30 } });
  const seller2 = await makeUser('seller.packages2', 'بائع باقات ثانٍ');
  const ad2 = (await req('/api/listings', { method: 'POST', token: seller2,
    body: { title: 'باقة تمييز نسبة', category: 'electronics', city: 'الرياض', price: 100, description: '' } })).data.listing;
  const pct = await req(`/api/listings/${ad2.id}/feature`, { method: 'POST', token: seller2, body: { packageId: 'month', couponCode: 'FEAT50' } });
  assert.equal(pct.data.grossFee, 49);
  assert.equal(pct.data.couponDiscount, 24.5);
  assert.equal(pct.data.fee, 24.5);
  // الواجهة: اختيار باقة من صفحة الإعلان، ولا سعر يومي قديم
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /id="featuredPackage"/);
  assert.match(js, /featuredPackageOptions/);
  assert.match(js, /سنة \(365 يومًا\)/);
  assert.match(js, /packageId: pkg\.id/);
  assert.doesNotMatch(js, /featuredPricePerDay/);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  assert.match(await (await fetch(base + '/faq')).text(), /سنة \(365 يومًا\) 299 ريالًا/);
  assert.match(await (await fetch(base + '/faq')).text(), /خدمات النقل.*مجانًا في البداية بدون عمولة/);
  assert.equal((await req('/api/meta')).data.transportCommissionRate, 0);
  // v39: اشتراك المتجر 49 ريالًا شهريًا في meta والواجهة والأسئلة الشائعة
  assert.equal((await req('/api/meta')).data.storePricePerMonth, 49);
  assert.match(js, /storePricePerMonth: 49/);
  assert.match(await (await fetch(base + '/faq')).text(), /اشتراك المتجر اختياري بـ49 ريالًا شهريًا/);
  // v40: موعد وصول صافي البائع لحسابه البنكي 1-3 أيام عمل بعد تأكيد الاستلام
  assert.match(await (await fetch(base + '/faq')).text(), /يصل صافي مبلغ البائع إلى حسابه البنكي خلال 1 إلى 3 أيام عمل/);
  assert.match(await (await fetch(base + '/escrow-policy')).text(), /يصل صافي مبلغ البائع إلى حسابه البنكي خلال 1 إلى 3 أيام عمل/);
  assert.match(js, /يصل صافي مبلغك إلى حسابك البنكي خلال 1 إلى 3 أيام عمل/);
  // v60/v61: السيارات بالعربون 2% بسقف 5000 بدل الحجز الكامل، والعقارات تواصل فقط
  assert.match(await (await fetch(base + '/faq')).text(), /بيع السيارات\؟ بالعربون.*2% من سعر السيارة بحد أدنى 200 ريال وبحد أقصى 5000 ريال.*400000 ريال عربونها 5000 ريال فقط لا 8000 ريال.*العقارات حاليًا للإعلانات والتواصل فقط.*لا عربون ولا عمولة ولا حجز مبلغ ولا ضمان/);
  assert.match(await (await fetch(base + '/escrow-policy')).text(), /السيارات استثناء من الحجز الكامل وتعمل بالعربون.*بحد أدنى 200 ريال وبحد أقصى 5000 ريال.*العقارات فهي حاليًا للإعلانات والتواصل فقط، بلا عربون وبلا عمولة وبلا حجز مبلغ أو ضمان/);
  assert.match(await (await fetch(base + '/terms')).text(), /السيارات بنظام العربون لا الحجز الكامل.*بحد أدنى 200 ريال وبحد أقصى 5000 ريال.*العقارات \(فلل وأراضٍ وشقق\) فهي في الوقت الحالي للإعلانات والتواصل فقط: لا عربون ولا عمولة ولا حجز مبلغ ولا ضمان/);
  // v42: ضغط صور الإعلان تلقائيًا قبل الرفع بدل رفض صور الجوال الأكبر من 2MB، وعدد الصور مفتوح
  assert.match(js, /async function compressPhoto\(file\)/);
  assert.match(js, /PHOTO_MAX_DIMENSION = 1920/);
  assert.match(js, /PHOTO_TARGET_BYTES = 1900 \* 1024/);
  assert.match(js, /qualities = \[0\.85, 0\.8, 0\.75, 0\.7, 0\.62, 0\.55\]/);
  assert.match(js, /window\.pickPhotos = async/);
  assert.match(js, /window\.pickEditPhotos = async/);
  assert.equal((js.match(/await compressPhoto\(files\[i\]\)/g) || []).length, 2);
  assert.match(js, /الصور الكبيرة تُصغّر تلقائيًا قبل الرفع/);
  assert.doesNotMatch(js, /عدد مفتوح، كل صورة 2MB/);
  assert.equal((await req('/api/meta')).data.maxImages, null);
  assert.equal((await req('/api/meta')).data.maxImageBytes, 2 * 1024 * 1024);
  // v43: شرح الضمان في صفحة الإعلان مختصر في زر «كيف يعمل الضمان؟» يفتح عند الضغط
  assert.match(js, /class="escrow-toggle-btn" aria-expanded="false" aria-controls="escrowDetailSteps" onclick="toggleEscrowDetail\(this\)"/);
  assert.match(js, /<span>🛡️ كيف يعمل الضمان؟<\/span>/);
  assert.match(js, /id="escrowDetailSteps" class="steps escrow-detail-steps" hidden/);
  assert.match(js, /window\.toggleEscrowDetail = \(btn\) =>/);
  assert.match(js, /box\.hidden = !open/);
  assert.match(js, /btn\.setAttribute\('aria-expanded', open \? 'true' : 'false'\)/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.escrow-toggle-btn\{/);
  assert.match(css, /\.escrow-detail-steps\[hidden\]\{display:none\}/);
  // v44: اقتراح السعر محذوف من صفحة الإعلان (علم إيقاف قابل للرجوع)، وباقٍ في النشر/التعديل بسطر قصير
  assert.match(js, /const DETAIL_PRICE_SUGGESTION = false;/);
  assert.match(js, /\$\{DETAIL_PRICE_SUGGESTION \? '<div id="suggestionBox"/);
  assert.match(js, /if \(DETAIL_PRICE_SUGGESTION\) loadSuggestion\(l\.category/);
  assert.match(js, /اقتراح سعر:<\/b> مشابهات \(\$\{d\.count\}\) نطاقها/);
  assert.match(js, /💡 لا مشابهات كافية لاقتراح سعر بعد\./);
  assert.doesNotMatch(js, /اقتراح سعر ذكي/);
  assert.doesNotMatch(js, /لا توجد إعلانات مشابهة كافية لاقتراح سعر بعد/);
  assert.match(css, /#suggestionBox\{padding:10px 14px/);
  // v45: صندوق «لا تعليقات بعد» محذوف من صفحة الإعلان، وحقل «اكتب تعليقك» باقٍ
  assert.doesNotMatch(js, /لا تعليقات بعد/);
  assert.match(js, /id="commentsList">\$\{comments\.length \? comments\.map\(c => commentHtml\(c\)\)\.join\(''\) : ''\}/);
  assert.match(js, /<label for="commentText">اكتب تعليقك<\/label>/);
  // v46: وضع سهولة الوصول للصم وضعاف السمع + شارة التواصل الكتابي فقط
  assert.match(home, /id="accessToggle"[^>]*aria-pressed="false"[^>]*data-access-toggle="1">🤟 سهولة الوصول/);
  // v47: أزرار سهولة الوصول مربوطة بالتفويض وتغلق القائمة ليرى المستخدم التغيير
  assert.match(js, /closest\('\[data-access-toggle\]'\)/);
  assert.match(js, /closeDrawer\(false\)/);
  assert.match(home, /data-access-toggle="1">✕ إيقاف الوضع/);
  assert.match(home, /id="accessBanner" class="access-banner" role="status" hidden/);
  assert.match(home, /💬 تواصل كتابي فقط — بدون مكالمات/);
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  assert.match(js, /let accessMode = storageGet\('souqAccess'\) === 'on';/);
  assert.match(js, /window\.toggleAccess = \(\) => \{/);
  assert.match(js, /document\.documentElement\.dataset\.access = accessMode \? 'on' : 'off';/);
  assert.match(js, /id="textOnlyContact" type="checkbox"/);
  assert.match(js, /textOnlyContact: !!\(textOnlyEl && textOnlyEl\.checked\)/);
  assert.match(js, /const phoneButtonsHtml = \(phone, textOnly\)/);
  assert.match(js, /💬 واتساب كتابة/);
  const css48 = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css48, /html\[data-access="on"\] \.btn,html\[data-access="on"\] button\{min-height:56px;font-size:17px\}/);
  assert.match(css48, /html\[data-access="on"\] input,html\[data-access="on"\] select,html\[data-access="on"\] textarea\{min-height:56px;font-size:18px/);
  assert.match(css48, /\.text-only-badge\{/);
  // تفضيل التواصل الكتابي يُحفظ ويظهر في الإعلان وصفحة البائع و/api/me
  const phoneSave = await req('/api/me/phone', { method: 'POST', token: seller,
    body: { phone: '0551234567', showPhone: true, textOnlyContact: true } });
  assert.equal(phoneSave.status, 200);
  assert.equal(phoneSave.data.textOnlyContact, true);
  assert.equal((await req('/api/me', { token: seller })).data.textOnlyContact, true);
  const adDetail46 = await req('/api/listings/' + ad.id);
  assert.equal(adDetail46.data.listing.sellerTextOnlyContact, true);
  assert.equal(adDetail46.data.sellerTextOnlyContact, true);
  const sellerPage46 = await req('/api/sellers/' + adDetail46.data.listing.sellerId);
  assert.equal(sellerPage46.data.seller.textOnlyContact, true);
  // غياب الحقل لا يلغي الاختيار (توافق مع عملاء قدامى)
  const phoneKeep = await req('/api/me/phone', { method: 'POST', token: seller, body: { showPhone: true } });
  assert.equal(phoneKeep.data.textOnlyContact, true);
  // v46: مكفوفون/قارئ شاشة — منطقة إعلان صوتي، تسميات مرتبطة بالحقول، ورسائل بأدوار واضحة
  assert.match(home, /id="srAnnouncer" class="sr-only" role="status" aria-live="polite"/);
  assert.match(home, /وضع سهولة الوصول للصم وضعاف السمع والمكفوفين وقارئ الشاشة/);
  assert.match(js, /function announce\(text\)/);
  assert.match(js, /تم تشغيل وضع سهولة الوصول/);
  assert.match(js, /announce\(d\.listings\.length \? 'وجدنا '/);
  assert.match(js, /role="\$\{ok \? 'status' : 'alert'\}"/);
  assert.match(js, /<label for="t">العنوان<\/label>/);
  assert.match(js, /<label for="c">القسم<\/label>/);
  assert.match(js, /<label id="priceLabel" for="price">/);
  assert.match(js, /<label id="photosLabel" for="photos">/);
  assert.match(js, /aria-label="مبلغ عرضك بالريال"/);
  assert.match(js, /aria-label="اكتب رسالتك"/);
  assert.match(css48, /\.sr-only\{/);
});

test('v48: موافقة الشروط إلزامية عند إنشاء الحساب', async () => {
  const noTerms = await req('/api/register', { method: 'POST', body: { name: 'بدون موافقة', email: 'noterms@example.com', password: 'secret123' } });
  assert.equal(noTerms.status, 400);
  assert.match(noTerms.data.error, /توافق على شروط الاستخدام وسياسة الخصوصية/);
  const falseTerms = await req('/api/register', { method: 'POST', body: { name: 'رفض', email: 'falseterms@example.com', password: 'secret123', termsAccepted: false } });
  assert.equal(falseTerms.status, 400);
  const okTerms = await req('/api/register', { method: 'POST', body: { name: 'موافق', email: 'noterms@example.com', password: 'secret123', termsAccepted: true } });
  assert.equal(okTerms.status, 201);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /id="termsAgree" type="checkbox" required/);
  assert.match(js, /id="googleTermsAgree" type="checkbox" required aria-required="true" onchange="toggleGoogleTerms\(\)"/);
  assert.match(js, /أوافق على <a href="\/terms"[^>]*>شروط الاستخدام<\/a> و<a href="\/privacy"[^>]*>سياسة الخصوصية<\/a>/);
  assert.match(js, /id="googleBtn" class="btn google-btn btn-big" disabled aria-disabled="true" onclick="googleLogin\(\)"/);
  assert.match(js, /btn\.disabled = !ok/);
  assert.match(js, /علّم على المربع أولًا عشان تقدر تدخل بجوجل/);
  assert.doesNotMatch(js, /<a class="btn google-btn btn-big" href="\/api\/auth\/google">/);
  assert.match(js, /href="\/terms"[^>]*>شروط الاستخدام/);
  assert.match(js, /href="\/privacy"[^>]*>سياسة الخصوصية/);
  assert.match(js, /termsAccepted: true/);
  assert.match(js, /لازم توافق على شروط الاستخدام وسياسة الخصوصية لإنشاء الحساب/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.terms-agree\{/);
  assert.match(css, /\.google-terms\{[^}]*font-size:12\.5px/);
  assert.match(css, /\.google-btn:disabled\{[^}]*cursor:not-allowed/);
});

test('v49: عدد المستخدمين بارز في إحصائيات الأدمن', async () => {
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.equal(stats.status, 200);
  assert.equal(typeof stats.data.usersCount, 'number');
  assert.ok(stats.data.usersCount > 0);
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /class="stat users-count"><b>👥 \$\{d\.usersCount\}<\/b>عدد المستخدمين المسجلين/);
  assert.doesNotMatch(js, /<b>\$\{d\.usersCount\}<\/b>مستخدم</);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.stat\.users-count\{/);
});

test('v50: قائمة المستخدمين المسجلين بالإيميلات للأدمن فقط وبشكل مضغوط', async () => {
  const noToken = await req('/api/admin/stats');
  assert.equal(noToken.status, 401);
  assert.equal(noToken.data.registeredUsers, undefined);
  const wrong = await req('/api/admin/stats', { admin: 'wrong-token' });
  assert.equal(wrong.status, 401);
  const stats = await req('/api/admin/stats', { admin: ADMIN });
  assert.equal(stats.status, 200);
  assert.ok(Array.isArray(stats.data.registeredUsers));
  assert.equal(stats.data.registeredUsers.length, stats.data.usersCount);
  const withEmail = stats.data.registeredUsers.find(u => u.email === 'noterms@example.com');
  assert.ok(withEmail, 'registered user email listed for admin');
  assert.ok(withEmail.name);
  for (const u of stats.data.registeredUsers) {
    assert.equal(u.pwHash, undefined);
    assert.equal(u.salt, undefined);
    assert.equal(u.googleSub, undefined);
  }
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /المستخدمون المسجلون/);
  assert.match(js, /d\.registeredUsers/);
  assert.match(js, /mailto:\$\{esc\(u\.email\)\}/);
  const css = await (await fetch(base + '/styles\.css?v=76')).text();
  assert.match(css, /\.users-list\{/);
  assert.match(css, /\.user-row\{font-size:13px/);
});

test('v51: قائمة المستخدمين في الأدمن مخفية افتراضيًا خلف زر إظهار/إخفاء', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /class="users-toggle-btn" aria-expanded="false" aria-controls="registeredUsersList" onclick="toggleUsersList\(this\)"/);
  assert.match(js, /<div id="registeredUsersList" hidden>/);
  assert.match(js, /window\.toggleUsersList/);
  assert.match(js, /إظهار ▾/);
  assert.match(js, /إخفاء ▴/);
  assert.match(js, /d\.registeredUsers/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.users-toggle-btn\{/);
  assert.match(css, /\.users-toggle-label\{/);
});

test('v52: قسم كل الإعلانات في الأدمن مخفي افتراضيًا خلف زر إظهار/إخفاء', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /class="users-toggle-btn listings-toggle-btn" aria-expanded="false" aria-controls="allListingsList" onclick="toggleAllListings\(this\)"/);
  assert.match(js, /<div id="allListingsList" hidden>/);
  assert.match(js, /window\.toggleAllListings/);
  assert.match(js, /كل الإعلانات — حذف أي إعلان/);
  assert.match(js, /deleteAdminAd/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.listings-toggle-btn\{/);
  assert.match(css, /\.listings-toggle-label\{/);
});

test('v56: سجل تدقيق الأدمن — الجدول غير موجود في الصفحة إلا عند الإظهار', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /class="users-toggle-btn audit-toggle-btn" data-audit-toggle aria-expanded="false" aria-controls="auditLogList"/);
  assert.match(js, /closest\('\[data-audit-toggle\]'\)/);
  assert.match(js, /box\.classList\.toggle\('open', open\)/);
  assert.match(js, /<div id="auditLogList" hidden style="display:none"><\/div>/);
  assert.match(js, /box\.innerHTML = ''/);
  assert.match(js, /window\._auditLogRows = d\.auditLog/);
  assert.match(js, /box\.style\.display = open \? 'block' : 'none'/);
  assert.match(js, /window\.toggleAuditLog/);
  assert.match(js, /سجل تدقيق إجراءات الأدمن/);
  assert.match(js, /controllerchange/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.audit-toggle-btn\{/);
  assert.match(css, /\.audit-toggle-label\{/);
  assert.match(css, /#auditLogList\{display:none!important\}/);
  assert.match(css, /#auditLogList\.open\{display:block!important\}/);
});

test('v57: سجل المعاملات في الأدمن قابل للإخفاء والإظهار ومخفي افتراضيًا', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /class="users-toggle-btn transactions-toggle-btn" data-transactions-toggle aria-expanded="false" aria-controls="transactionsLogList"/);
  assert.match(js, /closest\('\[data-transactions-toggle\]'\)/);
  assert.match(js, /<div id="transactionsLogList" hidden style="display:none"><\/div>/);
  assert.match(js, /window\._transactionsRows = d\.transactions/);
  assert.match(js, /window\.toggleTransactionsLog/);
  assert.match(js, /🧾 سجل المعاملات/);
  assert.doesNotMatch(js, /<h3>🧾 سجل المعاملات<\/h3>/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.transactions-toggle-btn\{/);
  assert.match(css, /\.transactions-toggle-label\{/);
  assert.match(css, /#transactionsLogList\{display:none!important\}/);
  assert.match(css, /#transactionsLogList\.open\{display:block!important\}/);
});

test('v69: القلب فوق الصورة لا الشارة، زرا كلمة المرور/خروج أصغر، وشريط التجربة صغير وباقٍ', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(home, /demo-banner/);
  assert.match(home, /نسخة تجريبية: الدفع محاكاة بدون فلوس حقيقية/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /<button class="auth-small-btn" onclick="changePassword\(\)">🔑 كلمة المرور<\/button>/);
  assert.match(js, /<button class="auth-small-btn" onclick="logout\(\)">/);
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(css, /\.listing-list \.fav\{inset-inline-start:auto;inset-inline-end:10px;top:10px\}/);
  assert.match(css, /#authBar button\.auth-small-btn\{padding:6px 14px;font-size:13px/);
  assert.match(css, /header#siteHeader #authBar button\.auth-small-btn\{width:auto;min-height:40px/);
  assert.match(css, /\.demo-banner\{padding:5px 10px;font-size:11\.5px/);
});

test('v70: أنواع العقارات أزرار تصفية وخيارات نشر', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /أنواع العقارات/);
  assert.match(js, /setPropertyType/);
  assert.match(js, /spec_propertyType/);
  for (const x of ['شقة', 'فيلا', 'مزرعة', 'أرض', 'استراحة', 'شاليه', 'عمارة', 'مستودع']) assert.match(js, new RegExp(x));
  const meta = await (await fetch(base + '/api/meta')).json();
  assert.ok(meta.specFields.realestate[0].options.includes('مزرعة'));
  assert.deepEqual(meta.specFields.realestate[1].options, ['للبيع', 'للإيجار']);
  const farm = await (await fetch(base + '/api/listings?category=realestate&spec_propertyType=' + encodeURIComponent('مزرعة'))).json();
  assert.ok(farm.listings.every(l => l.specs && l.specs.propertyType === 'مزرعة'));
});

test('v71: أنواع كل الأقسام أزرار تصفية وخيارات نشر مثل العقارات', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /subtypeChipsHtml/);
  assert.match(js, /setSubtype/);
  for (const label of ['أنواع السيارات', 'أنواع الأجهزة', 'أنواع الحيوانات', 'أنواع العقارات', 'أنواع الأثاث', 'أنواع مستحضرات التجميل', 'أنواع المعدات', 'أنواع الأواني المنزلية', 'أنواع الملابس والأزياء', 'أنواع الساعات والمجوهرات', 'أنواع الألعاب الإلكترونية', 'أنواع الخدمات', 'أنواع الوظائف'])
    assert.match(js, new RegExp(label));
  const meta = await (await fetch(base + '/api/meta')).json();
  const subtypeKey = { cars: 'carType', electronics: 'deviceType', animals: 'animalType', realestate: 'propertyType', furniture: 'furnitureType', cosmetics: 'cosmeticType', equipment: 'equipmentType', kitchenware: 'kitchenType', fashion: 'fashionType', watches: 'watchType', gaming: 'gamingType', services: 'serviceType', jobs: 'jobField' };
  for (const cat of Object.keys(subtypeKey)) {
    const field = meta.specFields[cat].find(f => f.key === subtypeKey[cat]);
    assert.ok(field && field.type === 'select' && field.options.length >= 8, cat);
    assert.ok(field.options.includes('أخرى'), cat);
  }
  assert.ok(meta.specFields.cars[0].options.includes('جيب'));
  assert.ok(meta.specFields.electronics[0].options.includes('تابلت'));
  assert.ok(meta.specFields.jobs[0].options.includes('تقنية معلومات'));
  // التصفية بالنوع تعمل فعليًا في أكثر من قسم
  for (const [cat, key, val] of [['electronics', 'deviceType', 'جوال'], ['animals', 'animalType', 'قطط'], ['furniture', 'furnitureType', 'كنب'], ['services', 'serviceType', 'نقل عفش'], ['jobs', 'jobField', 'مبيعات']]) {
    const d = await (await fetch(base + '/api/listings?category=' + cat + '&spec_' + key + '=' + encodeURIComponent(val))).json();
    assert.ok(d.listings.every(l => l.category === cat && l.specs && l.specs[key] === val), cat);
  }
});

test('v72: أزرار للبيع/للإيجار في العقارات تصفّي وتجتمع مع النوع', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /dealTypeChipsHtml/);
  assert.match(js, /setDealType/);
  assert.match(js, /spec_dealType/);
  assert.match(js, /للبيع ولا للإيجار/);
  const token = await makeUser('dealtype.user', 'مختبر البيع والإيجار');
  const rentAd = await req('/api/listings', { method: 'POST', token, body: { title: 'شقة اختبار للإيجار v72', category: 'realestate', city: 'الرياض', price: 30000, description: '', specs: { propertyType: 'شقة', dealType: 'للإيجار', rooms: 3, area: 120, district: 'النرجس' } } });
  assert.equal(rentAd.status, 201);
  const saleAd = await req('/api/listings', { method: 'POST', token, body: { title: 'فيلا اختبار للبيع v73', category: 'realestate', city: 'الرياض', price: 900000, description: '', specs: { propertyType: 'فيلا', dealType: 'للبيع', rooms: 5, area: 300, district: 'الياسمين' } } });
  assert.equal(saleAd.status, 201);
  const rent = await (await fetch(base + '/api/listings?category=realestate&spec_dealType=' + encodeURIComponent('للإيجار'))).json();
  assert.ok(rent.listings.some(l => l.id === rentAd.data.listing.id));
  assert.ok(rent.listings.every(l => l.category === 'realestate' && l.specs && l.specs.dealType === 'للإيجار'));
  const sale = await (await fetch(base + '/api/listings?category=realestate&spec_dealType=' + encodeURIComponent('للبيع'))).json();
  assert.ok(sale.listings.some(l => l.id === saleAd.data.listing.id));
  assert.ok(sale.listings.every(l => l.category === 'realestate' && l.specs && l.specs.dealType === 'للبيع'));
  const flatRent = await (await fetch(base + '/api/listings?category=realestate&spec_propertyType=' + encodeURIComponent('شقة') + '&spec_dealType=' + encodeURIComponent('للإيجار'))).json();
  assert.ok(flatRent.listings.some(l => l.id === rentAd.data.listing.id));
  assert.ok(flatRent.listings.every(l => l.specs && l.specs.propertyType === 'شقة' && l.specs.dealType === 'للإيجار'));
});

test('v74: فلاتر الأنواع خفيفة — أول خمسة وزر المزيد يوسع الباقي', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  const css = await (await fetch(base + '/styles.css?v=76')).text();
  assert.match(js, /SUBTYPE_VISIBLE_COUNT = 5/);
  assert.match(js, /toggleSubtypeFilters/);
  assert.match(js, /المزيد ▾/);
  assert.match(js, /أقل ▴/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /subtypeExpanded = false/);
  assert.match(css, /\.chip\.more\{/);
  assert.match(css, /\.chips-row\.expanded\{/);
  // كل الأنواع باقية في خيارات النشر والتصفية رغم تخفيف العرض
  const meta = await (await fetch(base + '/api/meta')).json();
  assert.ok(meta.specFields.realestate[0].options.length >= 18);
  assert.ok(meta.specFields.electronics[0].options.includes('أجهزة مطبخ'));
  const d = await (await fetch(base + '/api/listings?category=animals&spec_animalType=' + encodeURIComponent('زواحف'))).json();
  assert.ok(d.listings.every(l => l.category === 'animals' && l.specs && l.specs.animalType === 'زواحف'));
});

test('v75: بطاقة البحث وفلاتر مواصفات السيارات مخفية بعلمين قابلين للتراجع', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=76/);
  assert.match(home, /styles\.css\?v=76/);
  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v76/);
  const js = await (await fetch(base + '/app.js?v=76')).text();
  assert.match(js, /const HOME_SEARCH_CARD = false;/);
  assert.match(js, /const CAR_SPEC_FILTERS = false;/);
  assert.match(js, /function homeSearchCardHtml\(\)/);
  assert.match(js, /if \(!HOME_SEARCH_CARD\)/);
  assert.match(js, /activeCat === 'cars' && !CAR_SPEC_FILTERS/);
  // كود البطاقة محفوظ للرجوع بجعل العلم true
  assert.match(js, /id="q"/);
  assert.match(js, /id="min"/);
  assert.match(js, /id="max"/);
  assert.match(js, /notify-action-btn/);
  // الأقسام والأنواع وشركات السيارات باقية، والبحث لا يعتمد على خانات البطاقة المخفية
  assert.match(js, /catTilesHtml\(\)/);
  assert.match(js, /subtypeChipsHtml\(\)/);
  assert.match(js, /carChipsHtml\(\)/);
  assert.doesNotMatch(js, /if \(!\$\('#q'\) \|\| !\$\('#results'\)\) return;/);
  const d = await (await fetch(base + '/api/listings?category=cars')).json();
  assert.ok(Array.isArray(d.listings));
  const cats = await (await fetch(base + '/api/listings?category=animals&spec_animalType=' + encodeURIComponent('قطط'))).json();
  assert.ok(cats.listings.every(l => l.category === 'animals' && l.specs && l.specs.animalType === 'قطط'));
});
