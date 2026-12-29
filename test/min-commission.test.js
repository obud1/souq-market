'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

test('v58: عمولة 2% بحد أدنى 10 ريالات ولا تتجاوز سعر السلعة', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-min-commission-'));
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
    assert.equal(meta.commissionMin, 10);
    const seller = await makeUser('min-seller@example.com', 'بائع الحد الأدنى');
    const buyer = await makeUser('min-buyer@example.com', 'شاري الحد الأدنى');
    const buyAt = async (price) => {
      const ad = await req('/api/listings', { method: 'POST', token: seller, body: {
        title: 'سلعة اختبار عمولة ' + price, category: 'electronics', city: 'الرياض', price, description: 'اختبار' } });
      assert.equal(ad.status, 201, JSON.stringify(ad.data));
      const order = await req('/api/orders', { method: 'POST', token: buyer,
        body: { listingId: ad.data.listing.id, shippingMethod: 'agree' } });
      assert.equal(order.status, 201, JSON.stringify(order.data));
      return order.data.order;
    };
    const small = await buyAt(100);
    assert.equal(small.commission, 10);
    assert.equal(small.commissionMin, 10);
    assert.equal(small.sellerAmount, 90);
    assert.equal(small.sellerPayout, 90);
    const tiny = await buyAt(5);
    assert.equal(tiny.commission, 5);
    assert.equal(tiny.sellerAmount, 0);
    const big = await buyAt(1000);
    assert.equal(big.commission, 20);
    assert.equal(big.sellerPayout, 980);
    for (const p of ['/terms', '/escrow-policy', '/faq']) {
      assert.match((await req(p)).text, /بحد أدنى 10 ريالات/, p);
    }
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=58/);
    assert.match(home, /styles\.css\?v=58/);
    const js = await (await fetch(base + '/app.js?v=58')).text();
    assert.match(js, /commissionMin: 10/);
    assert.match(js, /Math\.min\(l\.price, Math\.max\(l\.price \* meta\.commissionRate, commissionMin\)\)/);
  } finally { app.server.close(); }
});
