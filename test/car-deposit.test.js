'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

test('v65: عربون السيارات 2% بحد أدنى 200 وسقف 5000 والعقارات تواصل فقط', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-car-deposit-'));
  let now = Date.now();
  const app = createApp({ dataFile: path.join(dir, 'store.json'), adminToken: 'test-admin', commissionRate: 0.02, now: () => now });
  await app.ready;
  await new Promise(r => app.server.listen(0, r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (p, opts = {}) => {
    const r = await fetch(base + p, { method: opts.method || 'GET',
      headers: Object.assign({ 'Content-Type': 'application/json' },
        opts.token ? { Authorization: 'Bearer ' + opts.token } : {},
        opts.admin ? { 'x-admin-token': 'test-admin' } : {}),
      body: opts.body ? JSON.stringify(opts.body) : undefined });
    const text = await r.text(); let data = {}; try { data = JSON.parse(text); } catch (e) {}
    return { status: r.status, data, text };
  };
  const makeUser = async (email, name) => {
    assert.equal((await req('/api/register', { method: 'POST', body: { name, email, password: 'secret123', termsAccepted: true } })).status, 201);
    const login = await req('/api/login', { method: 'POST', body: { email, password: 'secret123' } });
    assert.equal(login.status, 200);
    return login.data.token;
  };
  try {
    const meta = (await req('/api/meta')).data;
    assert.equal(meta.carDepositRate, 0.02);
    assert.equal(meta.carDepositMin, 200);
    assert.equal(meta.carDepositCap, 5000);
    assert.equal(meta.carDepositDays, 3);
    assert.deepEqual(meta.contactOnlyCategories, ['jobs', 'realestate']);
    const seller = await makeUser('car-seller@example.com', 'بائع سيارات');
    const buyer = await makeUser('car-buyer@example.com', 'مشتري سيارات');
    let seq = 0;
    const makeCar = async (price) => {
      seq += 1;
      const ad = await req('/api/listings', { method: 'POST', token: seller, body: {
        title: 'سيارة اختبار عربون ' + seq, category: 'cars', city: 'الرياض', price, description: 'اختبار عربون' } });
      assert.equal(ad.status, 201, JSON.stringify(ad.data));
      return ad.data.listing;
    };
    const buyCar = async (price) => {
      const listing = await makeCar(price);
      const order = await req('/api/orders', { method: 'POST', token: buyer,
        body: { listingId: listing.id, shippingMethod: 'platform' } });
      assert.equal(order.status, 201, JSON.stringify(order.data));
      return { listing, order: order.data.order };
    };
    const myOrder = async (token, id) => (await req('/api/my/orders', { token })).data.orders.find(o => o.id === id);
    const listingStatus = async (id) => (await req('/api/listings/' + id)).data.listing.status;

    // 1) حجز عربون فقط: 50000 ← 1000 محجوزة = العمولة، باقي 49000 خارج التطبيق
    const a = await buyCar(50000);
    assert.equal(a.order.kind, 'car_deposit');
    assert.equal(a.order.category, 'cars');
    assert.equal(a.order.amount, 50000);
    assert.equal(a.order.depositAmount, 1000);
    assert.equal(a.order.commission, 1000);
    assert.equal(a.order.totalHeld, 1000);
    assert.equal(a.order.buyerTotal, 1000);
    assert.equal(a.order.sellerAmount, 49000);
    assert.equal(a.order.sellerPayout, 0);
    assert.equal(a.order.shippingFee, 0);
    assert.equal(a.order.protectionFee, 0);
    assert.equal(a.order.status, 'held');
    assert.ok(Math.abs(a.order.confirmDeadline - (now + 3 * 24 * 3600e3)) < 5000);
    // لا شحن للسيارات
    assert.equal((await req('/api/orders/' + a.order.id + '/ship', { method: 'POST', token: seller, body: {} })).status, 409);
    // تأكيد طرف واحد لا يكمل، وتأكيد الطرفين يكمل والعربون عمولة
    let r = await req('/api/orders/' + a.order.id + '/confirm-sale', { method: 'POST', token: buyer, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'held');
    assert.ok(r.data.order.buyerConfirmedSaleAt);
    r = await req('/api/orders/' + a.order.id + '/confirm-sale', { method: 'POST', token: seller, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'completed');
    assert.equal(r.data.order.sellerPayout, 0);
    assert.equal(await listingStatus(a.listing.id), 'sold');
    assert.equal((await req('/api/wallet', { token: seller })).data.balance, 0);

    // 2) انسحاب المشتري دون سبب: العربون للبائع والإعلان يرجع
    const b = await buyCar(50000);
    r = await req('/api/orders/' + b.order.id + '/withdraw', { method: 'POST', token: buyer, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'deposit_forfeited');
    assert.equal(r.data.order.sellerPayout, 1000);
    assert.equal((await req('/api/wallet', { token: seller })).data.balance, 1000);
    assert.equal(await listingStatus(b.listing.id), 'active');

    // 3) انسحاب البائع: العربون يرجع للمشتري
    const c = await buyCar(30000);
    assert.equal(c.order.depositAmount, 600);
    r = await req('/api/orders/' + c.order.id + '/seller-withdraw', { method: 'POST', token: seller, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'refunded');
    assert.equal(await listingStatus(c.listing.id), 'active');

    // 4) نزاع مخالفة وصف: العربون محجوز، والأدمن يرجّعه للمشتري
    const d = await buyCar(40000);
    r = await req('/api/orders/' + d.order.id + '/dispute', { method: 'POST', token: buyer, body: { reason: 'السيارة مخالفة للوصف' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'disputed');
    r = await req('/api/admin/orders/' + d.order.id + '/resolve', { method: 'POST', admin: true, body: { decision: 'refund' } });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.status, 'refunded');

    // 5) نزاع يحسمه الأدمن لصالح البائع (forfeit) وآخر تمت بيعة (release)
    const e = await buyCar(20000);
    await req('/api/orders/' + e.order.id + '/dispute', { method: 'POST', token: buyer, body: { reason: 'غيّرت رأيي' } });
    r = await req('/api/admin/orders/' + e.order.id + '/resolve', { method: 'POST', admin: true, body: { decision: 'forfeit' } });
    assert.equal(r.data.order.status, 'deposit_forfeited');
    const f = await buyCar(20000);
    await req('/api/orders/' + f.order.id + '/dispute', { method: 'POST', token: buyer, body: { reason: 'خلاف' } });
    r = await req('/api/admin/orders/' + f.order.id + '/resolve', { method: 'POST', admin: true, body: { decision: 'release' } });
    assert.equal(r.data.order.status, 'completed');

    // 6) عرض سعر على سيارة: العربون 2% من العرض، والقبول يحجز العربون فقط
    const gListing = await makeCar(60000);
    const offer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: gListing.id, amount: 50000, shippingMethod: 'platform' } });
    assert.equal(offer.status, 201, JSON.stringify(offer.data));
    assert.equal(offer.data.offer.kind, 'car_deposit');
    assert.equal(offer.data.offer.depositAmount, 1000);
    assert.equal(offer.data.offer.commission, 1000);
    assert.equal(offer.data.offer.sellerNet, 49000);
    assert.equal(offer.data.offer.buyerTotal, 1000);
    assert.equal(offer.data.offer.protectionFee, 0);
    assert.equal(offer.data.offer.shippingFee, 0);
    const sellerOffer = (await req('/api/my/offers', { token: seller })).data.offers.find(o => o.id === offer.data.offer.id);
    assert.equal(sellerOffer.depositAmount, 1000);
    assert.equal(sellerOffer.sellerNet, 49000);
    r = await req('/api/offers/' + offer.data.offer.id + '/accept', { method: 'POST', token: seller, body: {} });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    assert.equal(r.data.order.kind, 'car_deposit');
    assert.equal(r.data.order.totalHeld, 1000);

    // 7) مرور 3 أيام دون اعتراض: العربون يصبح عمولة تلقائيًا
    const h = await buyCar(50000);
    now += 3 * 24 * 3600e3 + 1000;
    const after = await myOrder(buyer, h.order.id);
    assert.equal(after.status, 'completed');
    assert.equal(after.completedVia, 'car-deposit-auto-3days');
    // صفقة العرض المقبولة أكملت أيضًا بالمهلة نفسها
    assert.equal((await myOrder(buyer, r.data.order.id)).status, 'completed');

    // 8) سقف العربون: 400000 ← 5000 فقط لا 8000، والحد 250000 ← 5000
    // بائع ثانٍ حتى لا نصطدم بحد الإعلانات النشطة للبائع الأول
    const seller2 = await makeUser('car-seller2@example.com', 'بائع ثانٍ');
    const makeAd2 = async (category, price, title) => {
      const ad = await req('/api/listings', { method: 'POST', token: seller2, body: {
        title, category, city: 'الرياض', price, description: 'اختبار v61' } });
      assert.equal(ad.status, 201, JSON.stringify(ad.data));
      return ad.data.listing;
    };
    const capListing = await makeAd2('cars', 400000, 'سيارة اختبار سقف العربون');
    const capOrder = await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: capListing.id } });
    assert.equal(capOrder.status, 201, JSON.stringify(capOrder.data));
    const capCar = { listing: capListing, order: capOrder.data.order };
    assert.equal(capCar.order.depositAmount, 5000);
    assert.equal(capCar.order.commission, 5000);
    assert.equal(capCar.order.totalHeld, 5000);
    assert.equal(capCar.order.buyerTotal, 5000);
    assert.equal(capCar.order.sellerAmount, 395000);
    assert.equal(capCar.order.depositCap, 5000);
    const edgeListing = await makeAd2('cars', 300000, 'سيارة اختبار حد السقف');
    const edgeOffer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: edgeListing.id, amount: 250000 } });
    assert.equal(edgeOffer.status, 201, JSON.stringify(edgeOffer.data));
    assert.equal(edgeOffer.data.offer.depositAmount, 5000);
    assert.equal(edgeOffer.data.offer.sellerNet, 245000);
    assert.equal(edgeOffer.data.offer.depositCap, 5000);

    // 8ب) حد أدنى للعربون: سيارة 5000 ← 200 لا 100، و10000 ← 200، وعرض 8000 ← 200
    const cheapListing = await makeAd2('cars', 5000, 'سيارة اختبار حد أدنى للعربون');
    const cheapOrder = await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: cheapListing.id } });
    assert.equal(cheapOrder.status, 201, JSON.stringify(cheapOrder.data));
    assert.equal(cheapOrder.data.order.depositAmount, 200);
    assert.equal(cheapOrder.data.order.commission, 200);
    assert.equal(cheapOrder.data.order.totalHeld, 200);
    assert.equal(cheapOrder.data.order.sellerAmount, 4800);
    assert.equal(cheapOrder.data.order.depositMin, 200);
    const cheap2Listing = await makeAd2('cars', 12000, 'سيارة اختبار عرض حد أدنى');
    const cheapOffer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: cheap2Listing.id, amount: 8000 } });
    assert.equal(cheapOffer.status, 201, JSON.stringify(cheapOffer.data));
    assert.equal(cheapOffer.data.offer.depositAmount, 200);
    assert.equal(cheapOffer.data.offer.sellerNet, 7800);
    assert.equal(cheapOffer.data.offer.depositMin, 200);

    // 9) العقارات تواصل فقط: لا شراء/ضمان ولا عروض سعر
    const villa = { data: { listing: await makeAd2('realestate', 1000000, 'فيلا اختبار تواصل فقط') } };
    const villaBuy = await req('/api/orders', { method: 'POST', token: buyer, body: { listingId: villa.data.listing.id } });
    assert.equal(villaBuy.status, 400);
    assert.match(villaBuy.data.error, /العقارات للإعلانات والتواصل فقط.*لا عروض سعر ولا عربون ولا عمولة ولا دفع ضمان/);
    const villaOffer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: villa.data.listing.id, amount: 900000 } });
    assert.equal(villaOffer.status, 400);
    assert.match(villaOffer.data.error, /العقارات للإعلانات والتواصل فقط/);
    assert.equal((await req('/api/my/orders', { token: buyer })).data.orders.some(o => o.listingId === villa.data.listing.id), false);

    // 10) السياسات والواجهة والإصدار
    for (const p of ['/terms', '/escrow-policy', '/faq']) {
      const text = (await req(p)).text;
      assert.match(text, /عربون/, p);
      assert.match(text, /2% من سعر السيارة بحد أدنى 200 ريال وبحد أقصى 5000 ريال/, p);
      assert.match(text, /5000 ريال.*عربون(ها)? 200 ريال/, p);
      assert.match(text, /50000/, p);
      assert.match(text, /400000/, p);
      assert.match(text, /العقارات.*للإعلانات والتواصل فقط/, p);
      assert.match(text, /(لا|بلا) عربون و(لا|بلا) عمولة/, p);
      assert.doesNotMatch(text, /إفراغ صك/, p);
      assert.match(text, /انسح[اب].*دون سبب/, p);
    }
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=74/);
    assert.match(home, /styles\.css\?v=74/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v74/);
    const js = await (await fetch(base + '/app.js?v=74')).text();
    assert.match(js, /carDepositFor/);
    assert.match(js, /احجز بعربون 2% بحد أدنى 200 وبحد أقصى 5,000 ر\.س/);
    assert.match(js, /carDepositMin/);
    assert.match(js, /carDepositCap/);
    assert.match(js, /العقارات للإعلانات والتواصل فقط/);
    assert.match(js, /عقار — تواصل فقط/);
    assert.match(js, /تمت البيعة/);
    assert.match(js, /العربون للبائع/);
    assert.match(js, /حساب عربون السيارة/);
    // v65: روابط التذييل فوق الشريط السفلي، وزر الأدمن مخفي افتراضيًا تمامًا
    const css = await (await fetch(base + '/styles.css?v=74')).text();
    assert.match(css, /footer\{padding-bottom:calc\(112px \+ env\(safe-area-inset-bottom\)\)\}/);
    assert.match(css, /\.legal-links\{display:block;padding-bottom:10px\}/);
    assert.match(home, /id="adminBottomBtn"[^>]*hidden style="display:none"/);
    assert.match(js, /adminBottomBtn\.style\.display = isAdminUser \? '' : 'none'/);
  } finally { app.server.close(); }
});
