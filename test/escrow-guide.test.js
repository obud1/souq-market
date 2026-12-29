'use strict';
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

test('v62: صفحة الضمان بسيطة بأمثلة صغيرة للعمولة والعربون والعقار', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ghali-escrow-guide-'));
  const app = createApp({ dataFile: path.join(dir, 'store.json'), adminToken: 'test-admin', commissionRate: 0.02 });
  await app.ready;
  await new Promise(r => app.server.listen(0, r));
  const base = 'http://127.0.0.1:' + app.server.address().port;
  try {
    const home = await (await fetch(base + '/')).text();
    assert.match(home, /app\.js\?v=62/);
    assert.match(home, /styles\.css\?v=62/);
    assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v62/);

    const js = await (await fetch(base + '/app.js?v=62')).text();
    // شرح بسيط بثلاثة أقسام فقط
    assert.match(js, /ببساطة: فلوسك تتحجز عندنا/);
    assert.match(js, /منتج عادي — 3 خطوات/);
    assert.match(js, /سيارة\؟ عربون بس/);
    assert.match(js, /عقار\؟ تواصل بس/);
    // أمثلة شرائح العمولة محسوبة بالدالة الحقيقية: 150←5، 300←10، 1000←20
    assert.match(js, /tierExample\(150\)/);
    assert.match(js, /tierExample\(300\)/);
    assert.match(js, /tierExample\(1000\)/);
    assert.match(js, /أقل من 200 ر\.س عمولتنا 5 ر\.س، ومن 200 إلى 500 ر\.س عمولتنا 10 ر\.س/);
    assert.match(js, /مثال المشتري: منتج 1,000 ر\.س/);
    assert.match(js, /رسوم الحماية بند لوحده/);
    // أمثلة عربون السيارة مع السقف: 50,000←1,000 و400,000←5,000
    assert.match(js, /carExample\(50000\)/);
    assert.match(js, /carExample\(400000\)/);
    assert.match(js, /دا السقف، مش 8,000 ر\.س/);
    assert.match(js, /انسحبت بدون سبب: العربون يروح للبائع/);
    assert.match(js, /البائع انسحب أو السيارة مخالفة الوصف: العربون يرجع لك كامل/);
    // العقار تواصل فقط بلا عربون/عمولة/حجز
    assert.match(js, /شقة أو فلة أو أرض: راسل المعلن داخل التطبيق/);
    assert.match(js, /لا عربون، لا عمولة، ولا حجز فلوس عندنا على العقارات/);

    const css = await (await fetch(base + '/styles.css?v=62')).text();
    assert.match(css, /\.escrow-simple\{/);
    assert.match(css, /\.escrow-examples\{/);
    assert.match(css, /\.escrow-example\{/);
  } finally { app.server.close(); }
});
