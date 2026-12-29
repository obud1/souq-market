'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

test('v60: عمولة بشرائح + رسوم حماية/دفع منفصلة على المشتري', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-commission-tiers-'));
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
    assert.deepEqual(meta.commissionTiers, [{ maxExclusive: 200, fee: 5 }, { maxInclusive: 500, fee: 10 }]);
    assert.equal(meta.protectionFeeRate, 0.01);
    assert.equal(meta.commissionMin, undefined);
    const seller = await makeUser('tier-seller@example.com', 'بائع الشرائح');
    const buyer = await makeUser('tier-buyer@example.com', 'شاري الشرائح');
    const buyAt = async (price, shippingMethod) => {
      const ad = await req('/api/listings', { method: 'POST', token: seller, body: {
        title: 'سلعة اختبار عمولة ' + price, category: 'electronics', city: 'الرياض', price, description: 'اختبار' } });
      assert.equal(ad.status, 201, JSON.stringify(ad.data));
      const order = await req('/api/orders', { method: 'POST', token: buyer,
        body: { listingId: ad.data.listing.id, shippingMethod: shippingMethod || 'agree' } });
      assert.equal(order.status, 201, JSON.stringify(order.data));
      return order.data.order;
    };
    const cases = [[150, 5], [300, 10], [500, 10], [1000, 20], [5000, 100],
      [199, 5], [200, 10], [501, 10.02]];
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
      title: 'سلعة عرض شرائح', category: 'electronics', city: 'الرياض', price: 1000, description: 'اختبار' } });
    assert.equal(ad.status, 201);
    const offer = await req('/api/offers', { method: 'POST', token: buyer,
      body: { listingId: ad.data.listing.id, amount: 300, shippingMethod: 'platform' } });
    assert.equal(offer.status, 201, JSON.stringify(offer.data));
    assert.equal(offer.data.offer.commission, 10);
    assert.equal(offer.data.offer.sellerNet, 290);
    assert.equal(offer.data.offer.protectionFee, 3);
    assert.equal(offer.data.offer.buyerTotal, 333);
    const sellerOffers = (await req('/api/my/offers', { token: seller })).data.offers;
    const seen = sellerOffers.find(o => o.id === offer.data.offer.id);
    assert.equal(seen.commission, 10);
    assert.equal(seen.sellerNet, 290);
    for (const p of ['/terms', '/escrow-policy', '/faq']) {
      const text = (await req(p)).text;
      assert.match(text, /أقل من 200 ريال/, p);
      assert.match(text, /رسوم الحماية والدفع/, p);
      assert.doesNotMatch(text, /بحد أدنى 10/, p);
    }
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=63/);
    assert.match(home, /styles\.css\?v=63/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v63/);
    const js = await (await fetch(base + '/app.js?v=63')).text();
    assert.match(js, /protectionFeeRate: 0\.01/);
    assert.match(js, /commissionFor = \(price\)/);
    assert.match(js, /رسوم الحماية والدفع/);
    assert.match(js, /قبل القبول: سعر البيعة/);
    assert.match(js, /حساب المشتري/);
    assert.doesNotMatch(js, /commissionMin/);
  } finally { app.server.close(); }
});
