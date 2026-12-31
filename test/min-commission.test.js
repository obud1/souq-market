'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

test('v64: عمولة 2% بحد أدنى 5 + رسوم حماية/دفع منفصلة على المشتري', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-commission-min-'));
  const app = createApp({ dataFile: path.join(dir, 'store.json'), adminToken: 'test-admin', commissionRate: 0.02 });
  await app.ready;
  await new Promise(r => app.server.listen(0, r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  const req = async (p, opts = {}) => {
    const r = await fetch(base + p, { method: opts.method || 'GET',
      headers: Object.assign({ 'Content-Type': 'application/json' }, opts.token ? { Authorization: 'Bearer ' + opts.token } : {}),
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
    assert.equal(meta.commissionRate, 0.02);
    assert.equal(meta.commissionTiers, undefined);
    assert.equal(meta.protectionFeeRate, 0.01);
    assert.equal(meta.commissionMin, 5);
    const seller = await makeUser('min-seller@example.com', 'بائع العمولة');
    const buyer = await makeUser('min-buyer@example.com', 'شاري العمولة');
    const buyAt = async (price, shippingMethod) => {
      const ad = await req('/api/listings', { method: 'POST', token: seller, body: {
        title: 'سلعة اختبار عمولة ' + price, category: 'electronics', city: 'الرياض', price, description: 'اختبار' } });
      assert.equal(ad.status, 201, JSON.stringify(ad.data));
      const order = await req('/api/orders', { method: 'POST', token: buyer,
        body: { listingId: ad.data.listing.id, shippingMethod: shippingMethod || 'agree' } });
      assert.equal(order.status, 201, JSON.stringify(order.data));
      return order.data.order;
    };
    const cases = [[50, 5], [150, 5], [250, 5], [300, 6], [500, 10], [1000, 20], [5000, 100],
      [199, 5], [200, 5], [251, 5.02], [501, 10.02]];
    for (const [price, commission] of cases) {
      const o = await buyAt(price);
      assert.equal(o.commission, commission, 'commission @' + price);
      assert.equal(o.sellerAmount, Math.round((price - commission) * 100) / 100, 'seller net @' + price);
      assert.equal(o.protectionFee, Math.round(price * 0.01 * 100) / 100, 'protection @' + price);
      assert.equal(o.totalHeld, Math.round((price + o.protectionFee) * 100) / 100, 'buyer total @' + price);
      assert.equal(o.buyerTotal, o.totalHeld);
      assert.equal(o.sellerPayout, o.sellerAmount, 'protection not deducted from seller @' + price);
    }
    const tiny = await buyAt(3);
    assert.equal(tiny.commission, 3);
    assert.equal(tiny.sellerAmount, 0);
    const shipped = await buyAt(1000, 'platform');
    assert.equal(shipped.shippingFee, 30);
    assert.equal(shipped.protectionFee, 10);
    assert.equal(shipped.totalHeld, 1040);
    assert.equal(shipped.commission, 20);
    assert.equal(shipped.sellerAmount, 980);
    assert.equal(shipped.sellerPayout, 1010);
    const ad = await req('/api/listings', { method: 'POST', token: seller, body: {
      title: 'سلعة عرض عمولة', category: 'electronics', city: 'الرياض', price: 1000, description: 'اختبار' } });
    assert.equal(ad.status, 201);
    const offer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: ad.data.listing.id, amount: 300, shippingMethod: 'platform' } });
    assert.equal(offer.status, 201, JSON.stringify(offer.data));
    assert.equal(offer.data.offer.commission, 6);
    assert.equal(offer.data.offer.sellerNet, 294);
    assert.equal(offer.data.offer.protectionFee, 3);
    assert.equal(offer.data.offer.buyerTotal, 333);
    const sellerOffers = (await req('/api/my/offers', { token: seller })).data.offers;
    const seen = sellerOffers.find(o => o.id === offer.data.offer.id);
    assert.equal(seen.commission, 6);
    assert.equal(seen.sellerNet, 294);
    for (const p of ['/terms', '/escrow-policy', '/faq']) {
      const text = (await req(p)).text;
      assert.match(text, /2%.*بحد أدنى 5 ريالات/, p);
      assert.match(text, /بـ300 ريال عمولته 6 ريالات/, p);
      assert.doesNotMatch(text, /أقل من 200 ريال/, p);
      assert.match(text, /رسوم الحماية والدفع/, p);
      assert.doesNotMatch(text, /بحد أدنى 10/, p);
    }
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=70/);
    assert.match(home, /styles\.css\?v=70/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v70/);
    const js = await (await fetch(base + '/app.js?v=70')).text();
    assert.match(js, /protectionFeeRate: 0\.01/);
    assert.match(js, /commissionFor = \(price\)/);
    assert.match(js, /رسوم الحماية والدفع/);
    assert.match(js, /قبل القبول: سعر البيعة/);
    assert.match(js, /حساب المشتري/);
    assert.match(js, /commissionMin: 5/);
    assert.doesNotMatch(js, /commissionTiers/);
  } finally { app.server.close(); }
});
