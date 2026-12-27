'use strict';
// اختبار DOM خفيف لنموذج النشر: كل قسم يحدّث التسميات والمزاد،
// والقسم المختار من بلاطات الأقسام (مثل وظائف) ينتقل لنموذج النشر بدل الرجوع للسيارات.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');

function extract(startMarker, endMarker) {
  const start = js.indexOf(startMarker);
  assert.ok(start >= 0, 'marker not found: ' + startMarker);
  const end = js.indexOf(endMarker, start);
  assert.ok(end > start, 'end marker not found: ' + endMarker);
  return js.slice(start, end);
}

test('نموذج النشر يبدأ بالقسم المختار من البلاطات لا بالسيارات دائمًا', () => {
  const postFn = extract('function post()', 'const CAT_POST_NOTICES');
  assert.ok(postFn.includes('meta.categories.some(c => c.id === postCat)'), 'initialCat from postCat');
  assert.ok(postFn.includes('meta.categories.some(c => c.id === activeCat)'), 'initialCat from activeCat');
  assert.ok(postFn.includes("c.id === initialCat ? ' selected' : ''"), 'selected option rendered');
  assert.ok(postFn.includes('specInputsHtml(initialCat)'), 'specs for initial category');
  assert.ok(!postFn.includes("specInputsHtml('cars')"), 'no hardcoded cars specs');
  assert.ok(js.includes('activeCat = c; postCat = c;'), 'tile selection syncs post category');
});

test('كل قسم من الأقسام الـ13 يحدّث تسميات نموذج النشر والمزاد', () => {
  const catUiCode = extract('const CAT_UI = {', 'const NO_AUCTION_CATS');
  const handlerCode = extract('const CAT_POST_NOTICES = {', 'window.postSuggestion');

  const elements = {};
  const el = (id) => elements[id] || (elements[id] = {
    id, value: '', textContent: '', placeholder: '', innerHTML: '',
    hidden: false, disabled: false, style: {},
  });
  const windowStub = {};
  const sandbox = {
    window: windowStub,
    document: { getElementById: (id) => el(id) },
    $: (sel) => el(sel.replace('#', '')),
    specInputsHtml: (cat) => '<!--specs:' + cat + '-->',
    postSuggestion: () => {},
    submittingPost: false,
    readingPostPhotos: 0,
  };
  const run = new Function(
    'window', 'document', '$', 'specInputsHtml', 'postSuggestion',
    'submittingPost', 'readingPostPhotos',
    'let postCat = "";' + catUiCode + handlerCode +
    '; return { CAT_UI, catUi, postCatChanged: window.postCatChanged, getPostCat: () => postCat };'
  );
  const { CAT_UI, postCatChanged, getPostCat } = run(
    sandbox.window, sandbox.document, sandbox.$, sandbox.specInputsHtml,
    sandbox.postSuggestion, sandbox.submittingPost, sandbox.readingPostPhotos
  );

  const expected = ['cars', 'electronics', 'animals', 'realestate', 'furniture', 'cosmetics',
    'equipment', 'kitchenware', 'fashion', 'watches', 'gaming', 'services', 'jobs'];
  assert.deepEqual(Object.keys(CAT_UI).sort(), expected.slice().sort(), 'CAT_UI covers all 13 categories');

  for (const cat of expected) {
    const ui = CAT_UI[cat];
    el('c').value = cat;
    el('ltype').value = 'auction'; // حتى لو كان المزاد مختارًا قبل التبديل
    el('ltype').disabled = false;
    postCatChanged();
    assert.equal(getPostCat(), cat, cat + ': postCat remembered');
    assert.equal(el('priceLabel').textContent, ui.price, cat + ': price label');
    assert.equal(el('descLabel').textContent, ui.descLabel, cat + ': desc label');
    assert.equal(el('step1Head').textContent, ui.step1, cat + ': step1');
    assert.equal(el('step2Head').textContent, ui.step2, cat + ': step2');
    assert.equal(el('t').placeholder, ui.titlePh, cat + ': title placeholder');
    assert.equal(el('d').placeholder, ui.descPh, cat + ': desc placeholder');
    assert.equal(el('submitPostBtn').textContent, ui.submit || 'نشر الإعلان الآن', cat + ': submit');
    assert.ok(el('postSpecs').innerHTML.includes('specs:' + cat), cat + ': specs rendered');
    if (ui.auction) {
      assert.equal(el('ltypeWrap').style.display, '', cat + ': auction row visible');
      assert.equal(el('auctionOption').hidden, false, cat + ': auction option visible');
      assert.equal(el('auctionOption').disabled, false, cat + ': auction option enabled');
      assert.equal(el('ltype').disabled, false, cat + ': type select enabled');
      assert.equal(el('auctionFields').style.display, 'block', cat + ': auction fields shown when auction chosen');
    } else {
      assert.equal(el('ltypeWrap').style.display, 'none', cat + ': auction row hidden');
      assert.equal(el('auctionOption').hidden, true, cat + ': auction option hidden');
      assert.equal(el('auctionOption').disabled, true, cat + ': auction option disabled');
      assert.equal(el('ltype').value, 'fixed', cat + ': forced fixed');
      assert.equal(el('ltype').disabled, true, cat + ': type select disabled');
      assert.equal(el('auctionFields').style.display, 'none', cat + ': auction fields hidden');
      assert.equal(el('suggestionBox').style.display, 'none', cat + ': price suggestion hidden');
      assert.ok(!el('priceLabel').textContent.includes('مزاد'), cat + ': no auction wording in price label');
    }
  }

  // الحالة المُبلَّغ عنها تحديدًا: وظائف لا تعرض تسميات السيارات
  el('c').value = 'jobs';
  postCatChanged();
  assert.equal(el('priceLabel').textContent, 'الراتب/المقابل (ريال)');
  assert.equal(el('descLabel').textContent, 'وصف الوظيفة');
  assert.equal(el('postTitle').textContent, '💼 انشر وظيفة مجانًا');
});
