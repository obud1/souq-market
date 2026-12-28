'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createApp } = require('../src/server');

let server, base;

before(async () => {
  const dataFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'souq-v31-')), 'store.json');
  ({ server } = createApp({ dataFile, adminToken: 'test-admin-token-v31' }));
  await new Promise(r => server.listen(0, r));
  base = 'http://127.0.0.1:' + server.address().port;
});
after(() => server.close());

test('v31: الهيدر الكبير داخل قائمة جانبية ☰ بالجوال والصفحة تبدأ خفيفة', async () => {
  const home = await (await fetch(base + '/')).text();
  assert.match(home, /app\.js\?v=31/);
  assert.match(home, /styles\.css\?v=31/);
  // شريط علوي خفيف فيه زر الخطوط والشعار المصغر
  assert.match(home, /class="mobile-topbar"/);
  assert.match(home, /id="drawerToggle"[^>]*aria-controls="siteHeader"[^>]*aria-expanded="false"[^>]*>☰</);
  assert.match(home, /class="mobile-brand"/);
  // شارة «بالضمان» زر يفتح شرح الضمان (escrowGuide) وليست نصًا فقط
  assert.match(home, /<button type="button" class="mobile-topbar-note" onclick="show\('escrow'\)"[^>]*>🛡️ بالضمان<\/button>/);
  // الهيدر الأصلي صار الدرج، وفيه الشعار والدخول واللغة والضمان
  assert.match(home, /<header id="siteHeader">/);
  assert.match(home, /id="drawerClose"/);
  assert.match(home, /id="drawerBackdrop"[^>]*hidden/);
  const header = home.slice(home.indexOf('<header id="siteHeader">'), home.indexOf('</header>'));
  assert.match(header, /brand-logo/);
  assert.match(header, /id="langToggle"/);
  assert.match(header, /id="themeToggle"/);
  assert.match(header, /id="authBar"/);
  assert.match(header, /trust-strip/);
  assert.match(header, /كيف يعمل الضمان؟/);
  // زر الأدمن بالشريط السفلي كما هو: مخفي افتراضيًا
  assert.match(home, /id="adminBottomBtn"[^>]*hidden/);

  const css = await (await fetch(base + '/styles.css?v=31')).text();
  // الدرج والهيرو المخفي للجوال فقط
  assert.match(css, /@media\(max-width:767px\)\{[\s\S]*header#siteHeader\{position:fixed/);
  assert.match(css, /html\[dir="rtl"\] header#siteHeader\{transform:translateX\(105%\)\}/);
  assert.match(css, /body\.drawer-open header#siteHeader\{transform:translateX\(0\);visibility:visible\}/);
  assert.match(css, /\.hero\{display:none\}/);
  assert.match(css, /\.mobile-topbar,\.drawer-backdrop,\.drawer-close\{display:none\}/);
  assert.match(css, /\.mobile-topbar-note\{[^}]*cursor:pointer/);

  const js = await (await fetch(base + '/app.js?v=31')).text();
  assert.match(js, /function openDrawer\(\)/);
  assert.match(js, /function closeDrawer\(returnFocus\)/);
  assert.match(js, /aria-expanded/);
  assert.match(js, /e\.key === 'Escape'/);
  // الأقسام قبل الفلاتر في الرئيسية
  const homeFn = js.slice(js.indexOf('async function home()'), js.indexOf('function categoriesView()'));
  assert.ok(homeFn.indexOf('${catTilesHtml()}') < homeFn.indexOf('<div class="filters">'), 'الأقسام قبل الفلاتر');
  assert.ok(homeFn.indexOf('<div class="filters">') < homeFn.indexOf('أحدث الإعلانات'), 'الفلاتر قبل الإعلانات');

  assert.match(await (await fetch(base + '/sw.js')).text(), /ghali-v31/);
});
