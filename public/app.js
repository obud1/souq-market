'use strict';
const $ = (s) => document.querySelector(s);
const app = $('#app');
let meta = { categories: [{id:'cars',name:'سيارات',icon:'🚗'},{id:'electronics',name:'أجهزة',icon:'📱'},{id:'animals',name:'حيوانات',icon:'🐾'},{id:'realestate',name:'عقارات',icon:'🏠'},{id:'furniture',name:'أثاث',icon:'🛋️'},{id:'cosmetics',name:'مستحضرات تجميل',icon:'💄'},{id:'equipment',name:'معدات',icon:'🏗️'},{id:'kitchenware',name:'أواني منزلية',icon:'🍳'},{id:'fashion',name:'ملابس وأزياء',icon:'👗'},{id:'watches',name:'ساعات ومجوهرات',icon:'⌚'},{id:'gaming',name:'ألعاب إلكترونية',icon:'🎮'},{id:'services',name:'خدمات',icon:'🛠️'},{id:'jobs',name:'وظائف',icon:'💼'}], cities: ['الرياض','جدة','مكة المكرمة','المدينة المنورة','الدمام','الخبر','الطائف','تبوك','أبها','حائل','القصيم','جازان','الدرعية','الخرج','الدوادمي','المجمعة','القويعية','وادي الدواسر','الأفلاج','الزلفي','شقراء','حوطة بني تميم','عفيف','السليل','ضرما','المزاحمية','رماح','ثادق','حريملاء','الحريق','الغاط','مرات','رابغ','القنفذة','الليث','الجموم','خليص','الكامل','الخرمة','رنية','تربة','المويه','ميسان','أضم','العرضيات','بحرة','ينبع','العلا','المهد','الحناكية','بدر','خيبر','العيص','وادي الفرع','بريدة','عنيزة','الرس','المذنب','البكيرية','البدائع','الأسياح','النبهانية','الشماسية','عيون الجواء','رياض الخبراء','عقلة الصقور','ضرية','الظهران','الأحساء','الهفوف','المبرز','القطيف','الجبيل','حفر الباطن','الخفجي','رأس تنورة','بقيق','النعيرية','قرية العليا','العديد','خميس مشيط','بيشة','النماص','محايل عسير','ظهران الجنوب','سراة عبيدة','رجال ألمع','بلقرن','أحد رفيدة','تثليث','البرك','بارق','المجاردة','تنومة','طريب','الحرجة','الفرشة','ضباء','الوجه','أملج','حقل','تيماء','البدع','بقعاء','الغزالة','الشنان','الحائط','السليمي','الشملي','موقق','سميراء','عرعر','رفحاء','طريف','العويقيلة','صبيا','أبو عريش','صامطة','بيش','الدرب','الحرث','ضمد','الريث','الدائر','العيدابي','العارضة','أحد المسارحة','فرسان','فيفا','هروب','الطوال','نجران','شرورة','حبونا','بدر الجنوب','يدمة','ثار','خباش','الخرخير','الباحة','بلجرشي','المندق','المخواة','قلوة','العقيق','القرى','غامد الزناد','الحجرة','بني حسن','سكاكا','القريات','دومة الجندل','طبرجل'], commissionRate: 0.02, commissionMin: 5, protectionFeeRate: 0.01, carDepositRate: 0.02, carDepositMin: 200, carDepositCap: 5000, carDepositDays: 3, contactOnlyCategories: ['jobs','realestate'], featuredPackages: [{id:'day',days:1,price:9,label:'يوم واحد'},{id:'week',days:7,price:29,label:'أسبوع (7 أيام)'},{id:'month',days:30,price:49,label:'شهر (30 يومًا)'},{id:'year',days:365,price:299,label:'سنة (365 يومًا)'}], shippingFee: 30, transportTypes: [{id:'car_carrier',name:'سطحة نقل سيارات',icon:'🚛'},{id:'furniture',name:'سيارة نقل عفش',icon:'🚚'},{id:'animals',name:'نقل حيوانات',icon:'🐾'},{id:'general',name:'نقل عام',icon:'📦'}], transportCommissionRate: 0, noAuctionCategories: ['cars','electronics','animals','realestate','furniture','cosmetics','equipment','kitchenware','fashion','watches','gaming','services','jobs'], storePricePerMonth: 49, freeListingLimit: 5, storeListingLimit: 50, maxImages: null, maxImageBytes: 2097152, googleEnabled: false, passwordResetEnabled: false, specFields: {}, carMakes: {}, preModeration: false };
function storageGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
function storageSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
function storageRemove(k) { try { localStorage.removeItem(k); } catch (e) {} }
// الجلسة في كوكي HttpOnly لا تقرأها الجافاسكربت؛ نمسح أي توكن قديم من التخزين المحلي
storageRemove('souqToken'); storageRemove('souqMe');
let me = null;
let adminTokenMemory = '';
let favIds = new Set();
let pendingImages = [];
let pendingChatImages = [];
let currentListing = null;
let submittingPost = false;
let sendingChat = false;
let readingPostPhotos = 0;
let readingChatPhotos = 0;
let readingEditPhotos = 0;
let postPhotoSeq = 0;
let editPhotoSeq = 0;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (n) => Number(n).toLocaleString('ar-SA') + ' ر.س';
// v37: باقات التمييز تأتي من السيرفر (/api/meta) والسعر النهائي يُحسب هناك.
const DEFAULT_FEATURED_PACKAGES = [{id:'day',days:1,price:9,label:'يوم واحد'},{id:'week',days:7,price:29,label:'أسبوع (7 أيام)'},{id:'month',days:30,price:49,label:'شهر (30 يومًا)'},{id:'year',days:365,price:299,label:'سنة (365 يومًا)'}];
function featuredPackages() { return (meta.featuredPackages && meta.featuredPackages.length) ? meta.featuredPackages : DEFAULT_FEATURED_PACKAGES; }
function featuredPackageOptions(selectedId) {
  return featuredPackages().map(p => '<option value="' + p.id + '"' + (p.id === (selectedId || 'week') ? ' selected' : '') + '>⭐ ' + esc(p.label) + ' — ' + money(p.price) + '</option>').join('');
}
const pctText = (rate) => String(Math.round((Number(rate) || 0) * 10000) / 100);
// v64: عمولة المنصة 2% بحد أدنى 5 ر.س على سعر السلعة فقط، ورسوم حماية/دفع منفصلة على المشتري (محاكاة 1%).
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const commissionFor = (price) => { const amt = Math.max(0, Number(price) || 0);
  return round2(Math.min(amt, Math.max(meta.commissionMin == null ? 5 : meta.commissionMin, amt * (meta.commissionRate || 0.02)))); };
const protectionFeeFor = (price) => round2(Math.max(0, Number(price) || 0) * (meta.protectionFeeRate == null ? 0.01 : meta.protectionFeeRate));
// v65 عربون السيارات: 2% من سعر السيارة بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س ولا يتجاوز سعرها، محجوزة (= عمولة المنصة)، باقي السعر ونقل الملكية خارج التطبيق
const carDepositFor = (price) => { const amt = Math.max(0, Number(price) || 0);
  return round2(Math.min(amt, meta.carDepositCap == null ? 5000 : meta.carDepositCap, Math.max(meta.carDepositMin == null ? 200 : meta.carDepositMin, amt * (meta.carDepositRate == null ? 0.02 : meta.carDepositRate)))); };
const isContactOnlyCat = (cat) => (meta.contactOnlyCategories || ['jobs', 'realestate']).includes(cat);
const isCarDeposit = (o) => !!o && (o.kind === 'car_deposit' || o.category === 'cars');
const commissionRuleText = () => pctText(meta.commissionRate) + '% بحد أدنى ' + (meta.commissionMin == null ? 5 : meta.commissionMin) + ' ر.س';
const LEGACY_CAT_NAMES = { other: 'أخرى' };
const catName = (id) => (meta.categories.find(c => c.id === id) || {}).name || LEGACY_CAT_NAMES[id] || id;
// تسميات كل قسم (v28): لا مزاد رسمي في أي قسم — البائع يعرض بسعر، والناس تزايد/تسوم في التعليقات،
// والشراء أو قبول العرض يتم بالضمان. الخدمات بسعر خدمة، والوظائف راتب/مقابل وتواصل فقط
const CAT_UI = {
  cars: { auction: false, step1: 'وش السيارة؟', step2: 'السعر والوصف', price: 'سعر السيارة (ريال)', editPrice: 'سعر السيارة (ريال)', titlePh: 'مثال: هيونداي النترا 2020 نظيفة', descLabel: 'وصف السيارة', descPh: 'اكتب حالة السيارة والممشى والصيانة والحوادث بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن السيارة في التعليقات...', buyLabel: '🚗 احجز بعربون 2% بحد أدنى 200 وبحد أقصى 5,000 ر.س (دفع تجريبي)' },
  electronics: { auction: false, step1: 'وش الجهاز؟', step2: 'السعر والوصف', price: 'سعر الجهاز (ريال)', editPrice: 'سعر الجهاز (ريال)', titlePh: 'مثال: آيفون 14 نظيف', descLabel: 'وصف الجهاز', descPh: 'اكتب حالة الجهاز والبطارية والملحقات والضمان بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن الجهاز في التعليقات...' },
  animals: { auction: false, step1: 'وش الحيوان؟', step2: 'السعر والوصف', price: 'سعر الحيوان (ريال)', editPrice: 'سعر الحيوان (ريال)', titlePh: 'مثال: قط شيرازي صغير للبيع', descLabel: 'وصف الحيوان', descPh: 'اكتب العمر والسلالة والصحة والتطعيمات بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن الحيوان في التعليقات...' },
  realestate: { auction: false, step1: 'وش العقار؟', step2: 'السعر/الإيجار والوصف', price: 'السعر/الإيجار (ريال)', editPrice: 'السعر/الإيجار (ريال)', pricePrefix: 'السعر/الإيجار: ', fixedOption: 'بيع/إيجار بسعر ثابت', titlePh: 'مثال: شقة للإيجار في حي النرجس', descLabel: 'وصف العقار', descPh: 'اكتب هل هو بيع أو إيجار، والمساحة والموقع وعدد الغرف ومدة الإيجار إن وجدت', similar: 'إعلانات مشابهة', commentPh: 'اسأل عن العقار في التعليقات...', kicker: 'انشر عقارك وتواصل مع المهتمين داخل التطبيق', postTitle: '🏠 انشر عقارك مجانًا', noSuggestion: true },
  furniture: { auction: false, step1: 'وش قطعة الأثاث؟', step2: 'السعر والوصف', price: 'سعر الأثاث (ريال)', editPrice: 'سعر الأثاث (ريال)', titlePh: 'مثال: كنب 7 مقاعد نظيف', descLabel: 'وصف الأثاث', descPh: 'اكتب الحالة والمقاسات والخامة ومدة الاستخدام بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن الأثاث في التعليقات...' },
  cosmetics: { auction: false, step1: 'وش المنتج؟', step2: 'السعر والوصف', price: 'سعر المنتج (ريال)', editPrice: 'سعر المنتج (ريال)', titlePh: 'مثال: عطر أصلي 100 مل', descLabel: 'وصف المنتج', descPh: 'اكتب الأصالة والحجم وتاريخ الانتهاء وهل المنتج مفتوح أو جديد', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن المنتج في التعليقات...' },
  equipment: { auction: false, step1: 'وش المعدة؟', step2: 'السعر والوصف', price: 'سعر المعدة (ريال)', editPrice: 'سعر المعدة (ريال)', titlePh: 'مثال: مولد كهرباء 5 كيلو', descLabel: 'وصف المعدة', descPh: 'اكتب حالة المعدة وساعات التشغيل والصيانة والملحقات بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن المعدة في التعليقات...' },
  kitchenware: { auction: false, step1: 'وش الأداة المنزلية؟', step2: 'السعر والوصف', price: 'سعر الأداة (ريال)', editPrice: 'سعر الأداة (ريال)', titlePh: 'مثال: طقم قدور ستانلس 10 قطع', descLabel: 'وصف الأداة', descPh: 'اكتب الخامة والمقاس وعدد القطع والحالة بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن الأداة في التعليقات...' },
  fashion: { auction: false, step1: 'وش القطعة؟', step2: 'السعر والوصف', price: 'سعر القطعة (ريال)', editPrice: 'سعر القطعة (ريال)', titlePh: 'مثال: حذاء رياضي مقاس 42', descLabel: 'وصف القطعة', descPh: 'اكتب المقاس واللون والماركة والحالة بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن القطعة في التعليقات...' },
  watches: { auction: false, step1: 'وش الساعة/المجوهرات؟', step2: 'السعر والوصف', price: 'سعر القطعة (ريال)', editPrice: 'سعر القطعة (ريال)', titlePh: 'مثال: ساعة يد أصلية مع العلبة', descLabel: 'وصف القطعة', descPh: 'اكتب الماركة والأصالة والفاتورة/الشهادة والضمان والحالة بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن القطعة في التعليقات...' },
  gaming: { auction: false, step1: 'وش اللعبة/الجهاز؟', step2: 'السعر والوصف', price: 'سعر اللعبة/الجهاز (ريال)', editPrice: 'سعر اللعبة/الجهاز (ريال)', titlePh: 'مثال: بلايستيشن 5 مع يدتين', descLabel: 'وصف اللعبة/الجهاز', descPh: 'اكتب الحالة والملحقات والألعاب المرفقة بصدق — بدون كلمات مرور', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن اللعبة/الجهاز في التعليقات...' },
  services: { auction: false, kicker: 'اعرض خدمتك، والعميل يدفع بالضمان', postTitle: '🛠️ انشر خدمتك مجانًا', step1: 'وش الخدمة؟', step2: 'سعر الخدمة والوصف', price: 'سعر الخدمة (ريال)', editPrice: 'سعر الخدمة (ريال)', pricePrefix: 'سعر الخدمة: ', titlePh: 'مثال: سباكة وصيانة منازل', descLabel: 'وصف الخدمة', descPh: 'اشرح الخدمة ونطاقها ومدة التنفيذ وما يشمله السعر', submit: 'نشر الخدمة الآن', similar: 'إعلانات مشابهة', commentPh: 'اسأل عن الخدمة...', noSuggestion: true, buyLabel: '🛡️ اطلب الخدمة بالضمان (دفع تجريبي)' },
  jobs: { auction: false, kicker: 'انشر وظيفتك وتواصل مع المتقدمين داخل التطبيق', postTitle: '💼 انشر وظيفة مجانًا', step1: 'وش الوظيفة؟', step2: 'الراتب والوصف', price: 'الراتب/المقابل (ريال)', editPrice: 'الراتب/المقابل (ريال)', pricePrefix: 'الراتب/المقابل: ', titlePh: 'مثال: مطلوب موظف مبيعات', descLabel: 'وصف الوظيفة', descPh: 'اكتب مهام الوظيفة والخبرة المطلوبة والمزايا وساعات العمل', submit: 'نشر الوظيفة الآن', similar: 'إعلانات مشابهة', commentPh: 'اسأل عن الوظيفة...', noSuggestion: true },
};
const catUi = (cat) => CAT_UI[cat] || { auction: false, step1: 'وش تبيع؟', step2: 'السعر والوصف', price: 'السعر (ريال)', editPrice: 'السعر (ريال)', titlePh: 'مثال: آيفون 14 نظيف', descLabel: 'الوصف', descPh: 'اكتب حالة السلعة ومواصفاتها بصدق', similar: 'إعلانات مشابهة', commentPh: 'زايد/سوم أو اسأل عن السلعة في التعليقات...' };
const NO_AUCTION_CATS = ['cars','electronics','animals','realestate','furniture','cosmetics','equipment','kitchenware','fashion','watches','gaming','services','jobs'];

const stars = (avg, count) => avg == null ? 'لا تقييم بعد' : '⭐ ' + avg + ' (' + count + ')';
const starsVisual = (avg, count) => {
  if (avg == null) return '<span class="stars-visual" aria-label="لا تقييم بعد">☆☆☆☆☆</span> <span class="meta">لا تقييم بعد</span>';
  const full = Math.max(0, Math.min(5, Math.round(avg)));
  return '<span class="stars-visual" aria-label="التقييم ' + avg + ' من 5">' + '★'.repeat(full) + '☆'.repeat(5 - full) + '</span> <b>' + avg + '</b> <span class="meta">(' + count + ' تقييم)</span>';
};
const avatarInitial = (name) => esc(String(name || 'غ').trim().charAt(0) || 'غ');
const isLogoUrl = (x) => typeof x === 'string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(x);
const avatarInner = (name, logo) => isLogoUrl(logo)
  ? '<img class="seller-logo-img" src="' + esc(logo) + '" alt="لوجو ' + esc(name || 'البائع') + '">'
  : avatarInitial(name);
const followBtnHtml = (sellerId, isFollowing, followers) =>
  '<button type="button" class="btn small follow-btn' + (isFollowing ? ' gray' : ' blue') + '" data-follow-seller="' + esc(sellerId) + '" onclick="followSeller(\'' + sellerId + '\',this)">' + (isFollowing ? '✔ تتابع' : '➕ متابعة') + '</button>'
  + ' <span class="meta follow-count" data-follow-count="' + esc(sellerId) + '">👥 ' + (followers || 0) + ' متابِع</span>';
const isSellerPhone = (x) => typeof x === 'string' && /^\+?\d{9,15}$/.test(x);
const waNumber = (phone) => {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.indexOf('00') === 0) d = d.slice(2);
  else if (d.length === 10 && d.indexOf('05') === 0) d = '966' + d.slice(1);
  else if (d.length === 9 && d.charAt(0) === '5') d = '966' + d;
  return d;
};
// v46: شارة تفضيل التواصل الكتابي — تظهر للناس حتى يراسلوا البائع كتابة بدل الاتصال صوتيًا
const textOnlyBadgeHtml = '<span class="text-only-badge">💬 تواصل كتابي فقط — بدون مكالمات</span>';
// أزرار الاتصال تظهر فقط لو البائع فعّل إظهار رقمه (sellerPhone موجود في الحمولة).
// لو البائع مفضّل التواصل الكتابي، يختفي زر الاتصال الصوتي ويبقى واتساب للكتابة فقط.
const phoneButtonsHtml = (phone, textOnly) => isSellerPhone(phone)
  ? (textOnly ? '' : '<a class="btn small call-btn" href="tel:' + esc(phone) + '">📞 اتصال <span dir="ltr">' + esc(phone) + '</span></a>')
    + ' <a class="btn small whatsapp-call-btn" target="_blank" rel="noopener" href="https://wa.me/' + waNumber(phone) + '">' + (textOnly ? '💬 واتساب كتابة' : '💬 واتساب') + '</a>'
  : '';
window.followSeller = async (sellerId, btn) => {
  if (!me) return needLogin();
  try {
    const d = await api('/api/sellers/' + sellerId + '/follow', { method: 'POST', body: '{}' });
    document.querySelectorAll('[data-follow-seller="' + sellerId + '"]').forEach(b => {
      b.textContent = d.following ? '✔ تتابع' : '➕ متابعة';
      b.classList.toggle('gray', d.following); b.classList.toggle('blue', !d.following);
    });
    document.querySelectorAll('[data-follow-count="' + sellerId + '"]').forEach(el => { el.textContent = '👥 ' + d.followersCount + ' متابِع'; });
  } catch (e) { alert(e.message); }
};
const STATUS = { held: '💰 المبلغ محجوز عند المنصة', shipped: '🚚 تم الشحن/التسليم — بانتظار تأكيد الاستلام', completed: '✅ مكتملة — تم خصم العمولة وتحويل البائع', disputed: '⚠️ نزاع مفتوح — المبلغ محجوز', refunded: '↩️ ملغية/مستردة للشاري', deposit_forfeited: '🚗 انسحب المشتري — العربون للبائع' };
const orderStatusLabel = (o) => isCarDeposit(o) ? ({ held: '🚗 عربون السيارة محجوز عند المنصة', completed: '✅ تمت البيعة — العربون عمولة المنصة', disputed: '⚠️ نزاع على العربون — محجوز', refunded: '↩️ رجع العربون للمشتري', deposit_forfeited: '🚗 انسحب المشتري دون سبب — العربون للبائع' }[o.status] || STATUS[o.status] || o.status) : (STATUS[o.status] || o.status);
const OFFER_STATUS = { pending: '⏳ بانتظار رد البائع', accepted: '✅ مقبول — بدأ الضمان', rejected: '❌ مرفوض' };
const SHIP_STATUS = { pending: '⏳ بانتظار تجهيز الطلب', prepared: '📦 تم تجهيز الطلب', shipped: '🚚 تم الشحن/التسليم', in_transit: '🛣️ في الطريق', delivered: '📬 تم التسليم — افحص وأكّد' };
const shippingMethodOf = (o) => o && (o.shippingMethod === 'platform' || o.shippingMethod === 'agree')
  ? o.shippingMethod : (o && o.deliveryMethod === 'shipping' ? 'platform' : 'agree');
const shippingMethodLabel = (o) => shippingMethodOf(o) === 'platform'
  ? '🚚 شحن عن طريق التطبيق' : '🤝 اتفاق مع البائع على الشحن/الاستلام';
const timeLeft = (endsAt) => { const ms = endsAt - Date.now(); if (ms <= 0) return 'انتهى'; const h = Math.floor(ms / 3600e3), m = Math.floor(ms % 3600e3 / 60e3); return h >= 24 ? Math.floor(h / 24) + ' يوم و' + (h % 24) + ' ساعة' : h + ' ساعة و' + m + ' دقيقة'; };
const relativeTime = (at) => {
  if (!at) return '';
  const diff = Math.max(0, Date.now() - at), min = Math.floor(diff / 60e3);
  if (min < 1) return 'الآن';
  if (min < 60) return 'منذ ' + min + (min === 1 ? ' دقيقة' : min === 2 ? ' دقيقتين' : ' دقائق');
  const h = Math.floor(min / 60);
  if (h < 24) return 'منذ ' + h + (h === 1 ? ' ساعة' : h === 2 ? ' ساعتين' : ' ساعات');
  const d = Math.floor(h / 24);
  if (d < 30) return 'منذ ' + d + (d === 1 ? ' يوم' : d === 2 ? ' يومين' : ' أيام');
  const mo = Math.floor(d / 30);
  return 'منذ ' + mo + (mo === 1 ? ' شهر' : mo === 2 ? ' شهرين' : ' أشهر');
};
const badges = (l) => `${l.sellerVerified ? '<span class="vbadge">✔ موثق</span>' : ''} ${l.storeBadge ? `<span class="sbadge">${esc(l.storeLogo || '🏪')} ${esc(l.storeName || 'متجر موثق')}</span>` : ''} ${l.sellerTextOnlyContact ? textOnlyBadgeHtml : ''}`;
const specFields = (cat) => (meta.specFields || {})[cat] || [];
const specsHtml = (l) => { const rows = specFields(l.category).filter(f => l.specs && l.specs[f.key] != null);
  return rows.length ? `<table class="specs">${rows.map(f => `<tr><th>${esc(f.label)}</th><td>${esc(l.specs[f.key])}</td></tr>`).join('')}</table>` : ''; };
const carMakes = () => meta.carMakes || {};
const carModels = (brand) => carMakes()[brand] || [];
const OTHER = '__other__';
// قيمة حقل شركة/موديل: الاختيار من القائمة أو الكتابة اليدوية عند «أخرى»
const specValue = (prefix, key) => { const el = document.getElementById(prefix + key); if (!el) return '';
  if (el.value === OTHER) { const manual = document.getElementById(prefix + key + '_other'); return manual ? manual.value.trim() : ''; }
  return el.value; };
const carBrandSelectHtml = (prefix, value, onchange) => { const makes = Object.keys(carMakes());
  const known = makes.indexOf(value) >= 0;
  return `<select id="${prefix}brand" onchange="${onchange}"><option value="">— اختر شركة السيارة —</option>`
    + makes.map(m => `<option value="${esc(m)}" ${value === m ? 'selected' : ''}>${esc(m)}</option>`).join('')
    + `<option value="${OTHER}" ${value && !known ? 'selected' : ''}>أخرى (اكتبها بنفسك)</option></select>`
    + `<input id="${prefix}brand_other" aria-label="اكتب اسم شركة السيارة" placeholder="اكتب اسم الشركة" value="${esc(value && !known ? value : '')}" style="display:${value && !known ? 'block' : 'none'}">`; };
const carModelSelectHtml = (prefix, brand, value, onchange) => { const models = carModels(brand);
  const known = models.indexOf(value) >= 0;
  return `<select id="${prefix}model" onchange="${onchange}"><option value="">${brand ? '— اختر اسم السيارة —' : 'اختر الشركة أولًا'}</option>`
    + models.map(m => `<option value="${esc(m)}" ${value === m ? 'selected' : ''}>${esc(m)}</option>`).join('')
    + `<option value="${OTHER}" ${value && !known ? 'selected' : ''}>موديل آخر (اكتبه بنفسك)</option></select>`
    + `<input id="${prefix}model_other" aria-label="اكتب اسم موديل السيارة" placeholder="اكتب اسم السيارة" value="${esc(value && !known ? value : '')}" style="display:${value && !known ? 'block' : 'none'}">`; };
// عند تغيير الشركة/الموديل في نموذج النشر أو التعديل: حدّث الموديلات وأظهر الكتابة اليدوية عند الحاجة
window.carSpecChanged = (prefix) => {
  const brandEl = document.getElementById(prefix + 'brand');
  const modelEl = document.getElementById(prefix + 'model');
  if (!brandEl || !modelEl) return;
  const brandOther = document.getElementById(prefix + 'brand_other');
  if (brandOther) brandOther.style.display = brandEl.value === OTHER ? 'block' : 'none';
  const stateKey = '_carBrand_' + prefix;
  if (window[stateKey] !== brandEl.value) {
    window[stateKey] = brandEl.value;
    const wrap = document.getElementById(prefix + 'model_wrap');
    if (wrap) wrap.innerHTML = carModelSelectHtml(prefix, brandEl.value === OTHER ? '' : brandEl.value, '', "carSpecChanged('" + prefix + "')");
  } else {
    const modelOther = document.getElementById(prefix + 'model_other');
    if (modelOther) modelOther.style.display = modelEl.value === OTHER ? 'block' : 'none';
  }
  if (prefix === 'spec_') postSuggestion();
};
const specInputsHtml = (cat, values, prefix) => {
  values = values || {}; prefix = prefix || 'spec_';
  if (cat === 'cars') window['_carBrand_' + prefix] = values.brand && carMakes()[values.brand] ? values.brand : (values.brand ? OTHER : '');
  return specFields(cat).map(f => {
    if (cat === 'cars' && f.key === 'brand')
      return `<label for="${prefix}brand">🚗 ${esc(f.label)}</label>` + carBrandSelectHtml(prefix, values.brand || '', "carSpecChanged('" + prefix + "')");
    if (cat === 'cars' && f.key === 'model')
      return `<label for="${prefix}model">🏷️ ${esc(f.label)}</label><div id="${prefix}model_wrap">`
        + carModelSelectHtml(prefix, values.brand || '', values.model || '', "carSpecChanged('" + prefix + "')") + '</div>';
    return f.type === 'select'
      ? `<label for="${prefix}${f.key}">${esc(f.label)}</label><select id="${prefix}${f.key}" aria-label="${esc(f.label)}"><option value="">— اختر —</option>${f.options.map(o => `<option ${values[f.key] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : `<label for="${prefix}${f.key}">${esc(f.label)}</label><input id="${prefix}${f.key}" aria-label="${esc(f.label)}" type="${f.type}" value="${esc(values[f.key] == null ? '' : values[f.key])}" placeholder="${esc(f.placeholder || '')}">`;
  }).join('');
};
const collectSpecs = (cat, prefix) => { prefix = prefix || 'spec_'; const out = {};
  for (const f of specFields(cat)) {
    if (cat === 'cars' && (f.key === 'brand' || f.key === 'model')) {
      const v = specValue(prefix, f.key); if (v) out[f.key] = v; continue;
    }
    const el = document.getElementById(prefix + f.key);
    if (el && el.value !== '') out[f.key] = f.type === 'number' ? Number(el.value) : el.value;
  }
  return out; };
const shareUrl = (id) => location.origin + '/ad/' + id;
window.copyShare = async (id) => { try { if (!navigator.clipboard) throw new Error('no clipboard'); await navigator.clipboard.writeText(shareUrl(id)); alert('🔗 تم نسخ رابط الإعلان'); }
  catch (e) { prompt('انسخ رابط الإعلان:', shareUrl(id)); } };
// v44: اقتراح السعر محذوف من صفحة الإعلان بطلب عبود (يأخذ مساحة) — للرجوع: اجعل العلم true فقط.
// يبقى الاقتراح شغالًا في النشر والتعديل، وكود صفحة الإعلان محفوظ خلف هذا العلم.
const DETAIL_PRICE_SUGGESTION = false;
// v75: بطاقة البحث الكبيرة مخفية بطلب عبود (تأخذ مساحة) — للرجوع: اجعل العلم true فقط.
// الأقسام وأنواعها وشركات السيارات باقية وتشتغل كما هي.
const HOME_SEARCH_CARD = false;
// v75: فلاتر مواصفات السيارات (القير والممشى) مخفية بطلب عبود — للرجوع: اجعل العلم true فقط.
// أنواع السيارات وشركاتها وموديلاتها وسنة الموديل باقية كما هي.
const CAR_SPEC_FILTERS = false;
const suggestionHtml = (d) => d && d.count
  ? `💡 <b>اقتراح سعر:</b> مشابهات (${d.count}) نطاقها <b>${money(d.suggestedLow)} – ${money(d.suggestedHigh)}</b> (تقدير تقريبي)`
  : '💡 لا مشابهات كافية لاقتراح سعر بعد.';

// ---- v5: عربي/إنجليزي للواجهة الرئيسية + وضع ليلي (يُحفظ الاختيار) ----
let lang = storageGet('souqLang') || 'ar';
let theme = storageGet('souqTheme') || 'light';
// v46: وضع سهولة الوصول للصم وضعاف السمع — خط/أزرار أكبر وإشارات بصرية بسيطة، يُحفظ على الجهاز
let accessMode = storageGet('souqAccess') === 'on';
let currentView = 'home';
const I18N = {
  ar: { skip: 'تخطَّ إلى المحتوى', brand: 'غالي', tagline: 'بيع واشترِ بضمان — فلوسك محجوزة لحد ما تستلم',
    demo: '⚠️ نسخة تجريبية: الدفع محاكاة بدون فلوس حقيقية. التشغيل الحقيقي يحتاج شركة دفع/ضمان مرخصة في السعودية.',
    footer: 'غالي © — عمولة المنصة تُخصم من المبلغ المحجوز قبل تحويل الباقي للبائع، فحق المنصة وحق الطرفين مضمون.',
    searchPh: '🔍 ابحث عن سيارة، جوال، قطة، شقة، كنب...', allCities: 'كل المدن', priceFrom: 'السعر من', priceTo: 'السعر إلى',
    allTypes: 'كل الإعلانات', fixed: 'بيع مباشر بسعر ثابت', search: 'بحث', saveSearch: '🔔 نبهني عند نزول إعلان مشابه',
    all: 'الكل', loading: 'جاري التحميل...', noResults: 'لا توجد إعلانات مطابقة 🔍', login: 'تسجيل الدخول / حساب جديد', logout: 'خروج', hello: '👋 أهلًا ' },
  en: { skip: 'Skip to content', brand: 'Ghali', tagline: 'Buy and sell with escrow — your money is held until you receive',
    demo: '⚠️ Demo version: payments are simulated, no real money. Real operation needs a licensed Saudi payment/escrow provider.',
    footer: 'Ghali © — platform commission is deducted from the held amount before paying the seller, so everyone\'s rights are guaranteed.',
    searchPh: '🔍 Search cars, phones, pets, apartments, furniture...', allCities: 'All cities', priceFrom: 'Price from', priceTo: 'Price to',
    allTypes: 'All ads', fixed: 'Fixed price', search: 'Search', saveSearch: '🔔 Alert me about similar ads',
    all: 'All', loading: 'Loading...', noResults: 'No matching listings 🔍', login: 'Log in / New account', logout: 'Log out', hello: '👋 Hello ' },
};
const TAB_EN = { home: '🏠 Home', post: '➕ Post ad', favorites: '❤️ Favorites', my: '📋 My ads', chats: '✉️ Chats',
  offers: '💬 Offers', orders: '🛡️ My orders', wallet: '👛 Wallet', dashboard: '📊 Seller dashboard',
  store: '🏪 My store', transport: '🚛 Transport services', saved: '🔎 Saved search', notifications: '🔔 Notifications', admin: '👑 Admin' };
const t = (k) => (I18N[lang] && I18N[lang][k]) || I18N.ar[k] || k;
function applyLangTheme() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'en' ? 'ltr' : 'rtl';
  document.documentElement.dataset.theme = theme;
  document.querySelectorAll('[data-i18n]').forEach(el => { el.textContent = t(el.dataset.i18n); });
  document.querySelectorAll('#tabs button').forEach(b => {
    if (!b.dataset.labelAr) b.dataset.labelAr = b.innerHTML;
    b.dataset.label = lang === 'en' ? (TAB_EN[b.dataset.view] || b.dataset.labelAr) : b.dataset.labelAr;
    b.innerHTML = b.dataset.label;
    b.setAttribute('aria-label', b.dataset.label.replace(/<[^>]+>/g, ''));
  });
  const lt = document.getElementById('langToggle'); if (lt) lt.textContent = lang === 'en' ? '🌐 العربية' : '🌐 English';
  const tt = document.getElementById('themeToggle');
  if (tt) { tt.textContent = theme === 'dark' ? '☀️' : '🌙'; tt.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false'); }
}
window.toggleLang = () => { lang = lang === 'en' ? 'ar' : 'en'; storageSet('souqLang', lang); applyLangTheme(); renderAuth(); refreshBadges(); show(currentView); };
window.toggleTheme = () => { theme = theme === 'dark' ? 'light' : 'dark'; storageSet('souqTheme', theme); applyLangTheme(); };
function applyAccess() {
  document.documentElement.dataset.access = accessMode ? 'on' : 'off';
  const at = document.getElementById('accessToggle');
  if (at) { at.textContent = accessMode ? '🤟 سهولة الوصول: شغال ✔' : '🤟 سهولة الوصول'; at.setAttribute('aria-pressed', accessMode ? 'true' : 'false'); }
  const banner = document.getElementById('accessBanner');
  if (banner) banner.hidden = !accessMode;
}
window.toggleAccess = () => {
  accessMode = !accessMode;
  storageSet('souqAccess', accessMode ? 'on' : 'off');
  applyAccess();
  announce(accessMode ? 'تم تشغيل وضع سهولة الوصول: خط وأزرار أكبر، وتواصل كتابي فقط بدون مكالمات' : 'تم إيقاف وضع سهولة الوصول');
  // v47: أغلق القائمة الجانبية حتى يرى المستخدم التغيير فورًا (كان يبدو أن الزر لا يعمل)
  if (typeof closeDrawer === 'function') closeDrawer(false);
  if (typeof show === 'function') show(currentView);
  window.scrollTo(0, 0);
};
// v47: ربط صريح بالتفويض بدل الاعتماد على onclick فقط — يعمل حتى مع إعادة رسم الصفحة
document.addEventListener('click', function (e) {
  const btn = e.target && e.target.closest ? e.target.closest('[data-access-toggle]') : null;
  if (btn) { e.preventDefault(); window.toggleAccess(); }
});
const downloadFile = async (path, filename, headers = {}) => {
  const r = await fetch(path, { credentials: 'same-origin', headers: { 'X-Ghali-Request': '1', ...headers } });
  if (!r.ok) { const d = await r.json().catch(() => ({})); throw new Error(d.error || 'فشل التنزيل'); }
  const blob = await r.blob();
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(a.href);
};

async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Ghali-Request': '1', ...(opts.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data.error || 'حدث خطأ');
  return data;
}
function msg(text, ok = true) { return `<div class="msg ${ok ? 'ok' : 'err'}" role="${ok ? 'status' : 'alert'}">${esc(text)}</div>`; }
// v46: إعلانات صوتية لقارئ الشاشة (للمكفوفين) دون تغيير شكل الصفحة
function announce(text) { const el = document.getElementById('srAnnouncer'); if (!el) return; el.textContent = ''; setTimeout(function () { el.textContent = text; }, 50); }

// ---- عارض الصور بملء الشاشة ----
let lightboxState = null;
let lightboxTouchX = null;
let imageSetSeq = 0;
const imageSets = {};
function registerImages(images, title, key) {
  if (!images || !images.length) return '';
  const id = key ? 'set-' + String(key).replace(/[^\w-]/g, '-') : 'set-' + (++imageSetSeq);
  imageSets[id] = { images: images.slice(), title: title || '' };
  return id;
}
const arabicNum = (n) => String(n).replace(/[0-9]/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
function lightboxEl() {
  let el = document.getElementById('lightbox');
  if (el) return el;
  el = document.createElement('div');
  el.id = 'lightbox';
  el.className = 'lightbox';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'عارض الصور');
  el.innerHTML = '<button type="button" class="lightbox-close" aria-label="إغلاق الصورة">✕</button>'
    + '<div class="lightbox-counter" aria-live="polite"></div>'
    + '<button type="button" class="lightbox-nav lightbox-prev" aria-label="الصورة السابقة">›</button>'
    + '<div class="lightbox-stage"><img class="lightbox-img" alt="" draggable="false"></div>'
    + '<button type="button" class="lightbox-nav lightbox-next" aria-label="الصورة التالية">‹</button>'
    + '<div class="lightbox-caption"></div>';
  document.body.appendChild(el);
  el.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  el.addEventListener('click', function (e) {
    if (e.target === el || e.target.className === 'lightbox-stage') closeLightbox();
  });
  el.querySelector('.lightbox-close').onclick = closeLightbox;
  el.querySelector('.lightbox-prev').onclick = function () { stepLightbox(-1); };
  el.querySelector('.lightbox-next').onclick = function () { stepLightbox(1); };
  el.addEventListener('touchstart', function (e) {
    lightboxTouchX = e.changedTouches && e.changedTouches[0] ? e.changedTouches[0].clientX : null;
  }, { passive: true });
  el.addEventListener('touchend', function (e) {
    if (lightboxTouchX == null || !e.changedTouches || !e.changedTouches[0]) return;
    const dx = e.changedTouches[0].clientX - lightboxTouchX;
    lightboxTouchX = null;
    if (Math.abs(dx) < 45) return;
    stepLightbox(dx < 0 ? 1 : -1); // سحب لليسار = التالية، لليمين = السابقة
  }, { passive: true });
  document.addEventListener('keydown', function (e) {
    if (!lightboxState) return;
    if (e.key === 'Escape') closeLightbox();
    else if (e.key === 'ArrowLeft') stepLightbox(1);
    else if (e.key === 'ArrowRight') stepLightbox(-1);
  });
  return el;
}
function renderLightbox() {
  if (!lightboxState) return;
  const el = lightboxEl();
  const img = el.querySelector('.lightbox-img');
  img.src = lightboxState.images[lightboxState.index];
  img.alt = lightboxState.title || 'صورة مكبرة';
  el.querySelector('.lightbox-counter').textContent = arabicNum(lightboxState.index + 1) + ' / ' + arabicNum(lightboxState.images.length);
  el.querySelector('.lightbox-caption').textContent = lightboxState.title || '';
  const multi = lightboxState.images.length > 1;
  el.querySelector('.lightbox-prev').style.display = multi ? '' : 'none';
  el.querySelector('.lightbox-next').style.display = multi ? '' : 'none';
}
function openLightbox(images, index, title) {
  if (!images || !images.length) return;
  lightboxState = { images: images.slice(), index: Math.max(0, Math.min(index || 0, images.length - 1)), title: title || '' };
  const el = lightboxEl();
  el.classList.add('open');
  document.body.classList.add('lightbox-open');
  renderLightbox();
  const closeBtn = el.querySelector('.lightbox-close');
  if (closeBtn) closeBtn.focus();
}
function closeLightbox() {
  lightboxState = null;
  const el = document.getElementById('lightbox');
  if (el) el.classList.remove('open');
  document.body.classList.remove('lightbox-open');
}
function stepLightbox(delta) {
  if (!lightboxState || lightboxState.images.length < 2) return;
  const n = lightboxState.images.length;
  lightboxState.index = (lightboxState.index + delta + n) % n;
  renderLightbox();
}
window.openImageSet = function (id, index, event) {
  if (event) { event.preventDefault(); event.stopPropagation(); }
  const set = imageSets[id];
  if (set) openLightbox(set.images, index, set.title);
};
window.closeLightbox = closeLightbox;
window.stepLightbox = stepLightbox;

function thumb(l, cls) {
  return (l.images && l.images.length)
    ? `<img class="${cls}" src="${esc(l.images[0])}" alt="${esc(l.title)}">`
    : `<div class="${cls === 'thumb' ? 'icon cat-' + esc(l.category || 'other') : 'big-icon'}">${esc(l.icon || '📦')}</div>`;
}
async function refreshBadges() {
  if (!me) return;
  try {
    const d = await api('/api/me');
    const set = (view, n) => { document.querySelectorAll(`#tabs button[data-view="${view}"], #bottomNav button[data-view="${view}"]`).forEach(b => {
      if (!b.dataset.label) b.dataset.label = b.innerHTML;
      b.innerHTML = b.dataset.label + (n ? ` <span class="pill">${n}</span>` : ''); }); };
    set('chats', d.unreadMessages); set('notifications', d.unreadNotifications);
  } catch (e) { /* جلسة منتهية */ }
}
function needLogin() {
  app.innerHTML = `<div class="panel auth-panel"><div class="panel-kicker">أهلًا بك في غالي</div><h2>🔐 سجل الدخول أولًا</h2>
  ${meta.googleEnabled ? '<label class="phone-toggle terms-agree google-terms-check" for="googleTermsAgree"><input id="googleTermsAgree" type="checkbox" required aria-required="true" onchange="toggleGoogleTerms()"><span>أوافق على <a href="/terms" target="_blank" rel="noopener">شروط الاستخدام</a> و<a href="/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a></span></label><button type="button" id="googleBtn" class="btn google-btn btn-big" disabled aria-disabled="true" onclick="googleLogin()"><svg class="google-g" viewBox="0 0 48 48" aria-hidden="true"><path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C36.9 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/></svg><span>المتابعة باستخدام Google</span></button><p class="google-terms" id="googleTermsHint">علّم على المربع أولًا عشان تقدر تدخل بجوجل</p><div class="auth-divider"><span>أو بالإيميل</span></div>' : ''}
  <label for="u">الإيميل</label><input id="u" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com">
  <label for="p">كلمة المرور</label><input id="p" type="password" autocomplete="current-password">
  <div id="m"></div><button class="btn btn-big" onclick="login()">دخول</button>
  <button type="button" class="link-btn" onclick="showForgot()">نسيت كلمة السر؟</button>
  <hr><h3>جديد هنا؟ حساب جديد بالإيميل</h3>
  <label for="rn">الاسم الظاهر</label><input id="rn" autocomplete="name" placeholder="مثال: عبود">
  <label for="re">الإيميل</label><input id="re" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com">
  <label for="rp">كلمة المرور</label><input id="rp" type="password" autocomplete="new-password" placeholder="8 أحرف على الأقل">
  <label class="phone-toggle terms-agree" for="termsAgree"><input id="termsAgree" type="checkbox" required aria-required="true"><span>أوافق على <a href="/terms" target="_blank" rel="noopener">شروط الاستخدام</a> و<a href="/privacy" target="_blank" rel="noopener">سياسة الخصوصية</a></span></label>
  <div id="rm"></div><button class="btn blue btn-big" onclick="register()">إنشاء حساب والدخول فورًا</button></div>`;
}
window.toggleGoogleTerms = () => {
  const box = $('#googleTermsAgree');
  const btn = $('#googleBtn');
  const hint = $('#googleTermsHint');
  const ok = !!(box && box.checked);
  if (btn) { btn.disabled = !ok; btn.setAttribute('aria-disabled', ok ? 'false' : 'true'); }
  if (hint) hint.style.display = ok ? 'none' : '';
};
window.googleLogin = () => {
  const box = $('#googleTermsAgree');
  if (!box || !box.checked) {
    const hint = $('#googleTermsHint');
    if (hint) hint.style.display = '';
    if (box) box.focus();
    return;
  }
  location.href = '/api/auth/google';
};
window.login = async () => {
  try { const d = await api('/api/login', { method: 'POST', body: JSON.stringify({ email: $('#u').value, password: $('#p').value }) });
    me = d.user;
    renderAuth(); refreshBadges(); show('home'); } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.register = async () => {
  const termsEl = $('#termsAgree');
  if (!termsEl || !termsEl.checked) {
    const box = $('#rm') || $('#m');
    if (box) box.innerHTML = msg('لازم توافق على شروط الاستخدام وسياسة الخصوصية لإنشاء الحساب', false);
    if (termsEl) termsEl.focus();
    return;
  }
  try {
    const email = $('#re').value, password = $('#rp').value;
    await api('/api/register', { method: 'POST', body: JSON.stringify({ name: $('#rn').value, email: email, password: password, termsAccepted: true }) });
    const d = await api('/api/login', { method: 'POST', body: JSON.stringify({ email: email, password: password }) });
    me = d.user;
    renderAuth(); refreshBadges(); show('home');
  } catch (e) { const box = $('#rm') || $('#m'); if (box) box.innerHTML = msg(e.message, false); }
};
window.showForgot = () => {
  const prefill = $('#u') ? $('#u').value : '';
  app.innerHTML = `<div class="panel auth-panel"><div class="panel-kicker">أهلًا بك في غالي</div><h2>🔑 استعادة كلمة السر</h2>
  <p class="meta">اكتب إيميل حسابك وسنرسل له رابطًا لتعيين كلمة مرور جديدة (صالح لمدة ساعة).</p>
  <label for="forgotEmail">الإيميل</label><input id="forgotEmail" type="email" inputmode="email" autocomplete="email" placeholder="name@example.com" value="${esc(prefill)}">
  <div id="forgotMsg"></div><button class="btn btn-big" onclick="sendForgot()">إرسال رابط الاستعادة</button>
  <button type="button" class="link-btn" onclick="needLogin()">رجوع لتسجيل الدخول</button></div>`;
};
window.sendForgot = async () => {
  try {
    const d = await api('/api/auth/forgot', { method: 'POST', body: JSON.stringify({ email: $('#forgotEmail').value }) });
    $('#forgotMsg').innerHTML = msg(d.message || 'إذا كان هذا الإيميل مسجلًا عندنا، أرسلنا له رابط استعادة كلمة المرور. افتح إيميلك واضغط الرابط خلال ساعة.');
  } catch (e) { $('#forgotMsg').innerHTML = msg(e.message, false); }
};
let pendingResetToken = '';
function showReset(token) {
  pendingResetToken = token;
  app.innerHTML = `<div class="panel auth-panel"><div class="panel-kicker">أهلًا بك في غالي</div><h2>🔑 كلمة مرور جديدة</h2>
  <p class="meta">اكتب كلمة مرور جديدة لحسابك (8 أحرف على الأقل)، وبعدها سجل الدخول بها.</p>
  <label for="resetPassword">كلمة المرور الجديدة</label><input id="resetPassword" type="password" autocomplete="new-password" placeholder="8 أحرف على الأقل">
  <label for="resetPassword2">تأكيد كلمة المرور</label><input id="resetPassword2" type="password" autocomplete="new-password" placeholder="اكتبها مرة أخرى">
  <div id="resetMsg"></div><button class="btn btn-big" onclick="submitReset()">حفظ كلمة المرور الجديدة</button>
  <button type="button" class="link-btn" onclick="needLogin()">رجوع لتسجيل الدخول</button></div>`;
}
window.showReset = showReset;
window.submitReset = async () => {
  const next = $('#resetPassword').value;
  if (next.length < 8) { $('#resetMsg').innerHTML = msg('كلمة المرور الجديدة 8 أحرف على الأقل', false); return; }
  if (next !== $('#resetPassword2').value) { $('#resetMsg').innerHTML = msg('كلمتا المرور غير متطابقتين — اكتبهما بنفس الشكل', false); return; }
  try {
    const d = await api('/api/auth/reset', { method: 'POST', body: JSON.stringify({ token: pendingResetToken, newPassword: next }) });
    pendingResetToken = '';
    me = null; favIds = new Set(); renderAuth();
    try { history.replaceState(null, '', location.pathname); } catch (e) {}
    app.innerHTML = `<div class="panel auth-panel"><div class="panel-kicker">أهلًا بك في غالي</div><h2>✅ تم تغيير كلمة المرور</h2>`
      + msg(d.message || 'تم تعيين كلمة المرور الجديدة — سجل الدخول بها الآن')
      + `<button class="btn btn-big" onclick="needLogin()">تسجيل الدخول</button></div>`;
  } catch (e) { $('#resetMsg').innerHTML = msg(e.message, false); }
};
window.logout = async () => { try { await api('/api/logout', { method: 'POST', body: '{}' }); } catch (e) {}
  me = null; favIds = new Set(); renderAuth(); show('home'); };
window.changePassword = async () => {
  const current = prompt('كلمة المرور الحالية:'); if (!current) return;
  const next = prompt('كلمة المرور الجديدة (8 أحرف على الأقل):'); if (!next) return;
  try { await api('/api/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: current, newPassword: next }) });
    me = null; favIds = new Set(); renderAuth(); alert('تم تغيير كلمة المرور — سجل الدخول من جديد'); needLogin();
  } catch (e) { alert(e.message); }
};
function renderAuth() {
  const isAdminUser = !!(me && me.isAdmin);
  const adminTab = document.querySelector('#tabs button[data-view="admin"]');
  if (adminTab) { adminTab.hidden = !isAdminUser; adminTab.style.display = isAdminUser ? '' : 'none'; }
  // زر الأدمن في الشريط السفلي للجوال: يظهر لحساب الأدمن فقط ويختفي عن كل الناس
  const adminBottomBtn = document.querySelector('#adminBottomBtn');
  if (adminBottomBtn) { adminBottomBtn.hidden = !isAdminUser; adminBottomBtn.style.display = isAdminUser ? '' : 'none'; }
  $('#authBar').innerHTML = me ? `${t('hello')}${esc(me.name)} <button class="auth-small-btn" onclick="changePassword()">🔑 كلمة المرور</button> <button class="auth-small-btn" onclick="logout()">${t('logout')}</button>`
    : `<button onclick="needLogin()">${t('login')}</button>`;
}
window.needLogin = needLogin;

function card(l, extra = '') {
  const imgSet = registerImages(l.images, l.title, 'card-' + l.id);
  return `<div class="card" role="button" tabindex="0" aria-label="${esc(l.title)} — ${money(l.price)}" onclick="detail('${l.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();detail('${l.id}')}">
    <button class="fav" aria-label="المفضلة: ${esc(l.title)}" onclick="event.stopPropagation();toggleFav('${l.id}',this)">${favIds.has(l.id) ? '❤️' : '🤍'}</button>
    ${l.featured ? '<span class="featured-badge">⭐ مميز</span>' : ''}
    ${thumb(l, 'thumb')}${l.images && l.images.length ? `<span class="photo-count">📷 ${l.images.length}</span><button type="button" class="zoom-btn" aria-label="تكبير صور ${esc(l.title)}" title="تكبير الصور" onclick="openImageSet('${imgSet}',0,event)">🔍</button>` : ''}<div class="card-body">${l.category === 'jobs' ? '<span class="escrow-badge">💼 إعلان وظيفة — تواصل فقط</span>' : l.category === 'realestate' ? '<span class="escrow-badge">🏠 عقار — تواصل فقط</span>' : l.category === 'cars' ? '<span class="escrow-badge">🚗 حجز بعربون</span>' : '<span class="escrow-badge">🛡️ شراء بالضمان</span>'}<h3>${esc(l.title)}</h3>
    <div class="price">${(catUi(l.category).pricePrefix || '') + money(l.price)}</div>
    <div class="meta">📍 ${esc(l.city)} • ${esc(catName(l.category))} • 🕒 ${relativeTime(l.publishedAt || l.createdAt)}${l.images && l.images.length ? ' • 📷 ' + l.images.length + (l.images.length === 1 ? ' صورة' : ' صور') : ''} • 👁️ ${l.views || 0}${l.commentCount ? ' • 💬 ' + l.commentCount : ''}</div>
    ${specFields(l.category).some(f => l.specs && l.specs[f.key] != null) ? `<div class="meta">${specFields(l.category).filter(f => l.specs && l.specs[f.key] != null).slice(0, 3).map(f => esc(f.label) + ': ' + esc(l.specs[f.key])).join(' • ')}</div>` : ''}
    <div class="meta seller-line"><span class="seller-mini" aria-hidden="true">${avatarInner(l.sellerName, l.sellerLogo)}</span> ${esc(l.sellerName)} ${badges(l)} ${l.sellerOnVacation ? '<span class="vacation-badge">🏖️ البائع في إجازة</span>' : ''} • ${stars(l.ratingAvg, l.ratingCount)} ${l.status !== 'active' ? '• ' + ({ sold: 'تم البيع', hidden: 'مخفي', ended: 'انتهى', paused: '⏸️ موقوف', pending_review: '⏳ بانتظار المراجعة', scheduled: '📅 مجدول للنشر', deleted: 'محذوف' }[l.status] || 'محجوز') : ''}</div>
    ${extra}</div></div>`;
}
window.toggleFav = async (id, btn) => {
  if (!me) return needLogin();
  try { const d = await api('/api/favorites/' + id, { method: 'POST' });
    d.favorite ? favIds.add(id) : favIds.delete(id); btn.textContent = (d.favorite ? '❤️' : '🤍') + (btn.dataset.label ? ' ' + btn.dataset.label : '');
  } catch (e) { alert(e.message); }
};

let activeCat = '';
let postCat = '';
let activeBrand = '';
let activeModel = '';
let activeYear = '';
let activePropertyType = '';
let activeSubtype = '';
let subtypeExpanded = false;
let activeDealType = '';
let homeFilters = { q: '', city: '', min: '', max: '', type: '' };
function captureHomeFilters() {
  homeFilters = {
    q: $('#q') ? $('#q').value : (HOME_SEARCH_CARD ? homeFilters.q : ''),
    city: $('#city') ? $('#city').value : homeFilters.city,
    min: $('#min') ? $('#min').value : (HOME_SEARCH_CARD ? homeFilters.min : ''),
    max: $('#max') ? $('#max').value : (HOME_SEARCH_CARD ? homeFilters.max : ''),
    type: $('#type') ? $('#type').value : (HOME_SEARCH_CARD ? homeFilters.type : ''),
  };
}
function homeSearchCardHtml() {
  if (!HOME_SEARCH_CARD) {
    const adv = advFiltersHtml();
    return adv ? '<div id="advFilters" class="adv-filters-only">' + adv + '</div>' : '';
  }
  return `<div class="filters">
    <input id="q" value="${esc(homeFilters.q)}" placeholder="${t('searchPh')}" aria-label="${t('search')}" onkeydown="if(event.key==='Enter')search()">
    <input id="min" type="number" value="${esc(homeFilters.min)}" placeholder="${t('priceFrom')}" aria-label="${t('priceFrom')}">
    <input id="max" type="number" value="${esc(homeFilters.max)}" placeholder="${t('priceTo')}" aria-label="${t('priceTo')}">
    <select id="type" aria-label="${t('allTypes')}"><option value="">${t('allTypes')}</option><option value="fixed"${homeFilters.type === 'fixed' ? ' selected' : ''}>${t('fixed')}</option></select>
    <button class="btn search-action-btn" style="margin:0" onclick="search()">${t('search')}</button>
    <button class="btn blue notify-action-btn" style="margin:0" onclick="saveSearch()">${t('saveSearch')}</button>
    <div id="advFilters" style="grid-column:1/-1">${advFiltersHtml()}</div></div>`;
}
function catTilesHtml() {
  return '<div class="cat-tiles" role="group" aria-label="كل الأقسام">'
    + '<button type="button" class="cat-tile' + (!activeCat ? ' active' : '') + '" onclick="setCat(\'\')"><span class="cat-tile-icon">🛍️</span><span>الكل</span></button>'
    + meta.categories.map(c => '<button type="button" class="cat-tile' + (activeCat === c.id ? ' active' : '') + '" onclick="setCat(\'' + c.id + '\')"><span class="cat-tile-icon">' + esc(c.icon || '📦') + '</span><span>' + esc(c.name) + '</span></button>').join('')
    + '</div>';
}
function carChipsHtml() {
  if (activeCat !== 'cars') return '';
  const brands = Object.keys(carMakes());
  let html = '<div class="chips-label">🚗 شركات السيارات</div><div class="chips-row" role="group" aria-label="شركات السيارات">'
    + brands.map(b => '<button type="button" class="chip' + (activeBrand === b ? ' active' : '') + '" onclick="setBrand(this.dataset.brand)" data-brand="' + esc(b) + '">' + esc(b) + '</button>').join('') + '</div>';
  if (activeBrand) {
    const models = carModels(activeBrand);
    html += '<div class="chips-label">موديلات ' + esc(activeBrand) + '</div><div class="chips-row" role="group" aria-label="موديلات السيارة">'
      + '<button type="button" class="chip' + (!activeModel ? ' active' : '') + '" onclick="setModel(\'\')">كل الموديلات</button>'
      + models.map(m => '<button type="button" class="chip' + (activeModel === m ? ' active' : '') + '" onclick="setModel(this.dataset.model)" data-model="' + esc(m) + '">' + esc(m) + '</button>').join('') + '</div>';
  }
  return html;
}
const PROPERTY_TYPES = ['شقة', 'فيلا', 'دوبلكس', 'دور', 'أرض', 'مزرعة', 'استراحة', 'شاليه', 'عمارة', 'قصر', 'بنتهاوس', 'استوديو', 'محل', 'معرض', 'مكتب', 'مستودع', 'ورشة', 'أخرى'];
// v71: أنواع كل قسم أزرار تصفية مثل العقارات — الخيارات من الخادم، وهذه احتياطية قبل تحميله
const SUBTYPES = {
  cars: { key: 'carType', label: 'أنواع السيارات', icon: '🚗', types: ['سيدان', 'جيب', 'دفع رباعي', 'بيك أب', 'هاتشباك', 'كوبيه', 'مكشوفة', 'فان', 'ميني فان', 'شاحنة', 'دباب', 'أخرى'] },
  electronics: { key: 'deviceType', label: 'أنواع الأجهزة', icon: '📱', types: ['جوال', 'تابلت', 'لابتوب', 'كمبيوتر', 'تلفزيون', 'ثلاجة', 'غسالة', 'مكيف', 'فرن', 'ميكروويف', 'كاميرا', 'سماعات', 'ساعة ذكية', 'طابعة', 'أجهزة مطبخ', 'أخرى'] },
  animals: { key: 'animalType', label: 'أنواع الحيوانات', icon: '🐾', types: ['قطط', 'كلاب', 'طيور', 'خيول', 'إبل', 'أغنام', 'ماعز', 'أبقار', 'أسماك', 'أرانب', 'زواحف', 'مستلزمات حيوانات', 'أخرى'] },
  realestate: { key: 'propertyType', label: 'أنواع العقارات', icon: '🏠', types: PROPERTY_TYPES },
  furniture: { key: 'furnitureType', label: 'أنواع الأثاث', icon: '🛋️', types: ['كنب', 'غرفة نوم', 'سرير', 'طاولات', 'كراسي', 'دواليب', 'مكاتب', 'مجلس', 'سفرة', 'مطبخ', 'ستائر', 'سجاد', 'إضاءة', 'ديكور', 'أثاث حديقة', 'أخرى'] },
  cosmetics: { key: 'cosmeticType', label: 'أنواع مستحضرات التجميل', icon: '💄', types: ['عطور', 'مكياج', 'عناية بالبشرة', 'عناية بالشعر', 'عناية بالجسم', 'أظافر', 'أدوات تجميل', 'منتجات رجالية', 'أخرى'] },
  equipment: { key: 'equipmentType', label: 'أنواع المعدات', icon: '🏗️', types: ['صناعية', 'بناء', 'زراعية', 'ورش', 'مولدات', 'رافعات', 'حفارات', 'معدات ثقيلة', 'أدوات كهربائية', 'معدات مطاعم', 'معدات طبية', 'أخرى'] },
  kitchenware: { key: 'kitchenType', label: 'أنواع الأواني المنزلية', icon: '🍳', types: ['قدور', 'مقالي', 'صحون', 'أكواب', 'أدوات طبخ', 'أطقم سفرة', 'أجهزة مطبخ', 'تخزين وتنظيم', 'ترامس وضيافة', 'أخرى'] },
  fashion: { key: 'fashionType', label: 'أنواع الملابس والأزياء', icon: '👗', types: ['رجالي', 'نسائي', 'أطفال', 'عبايات', 'فساتين', 'أحذية', 'حقائب', 'إكسسوارات', 'ملابس رياضية', 'ثياب وشماغ', 'أخرى'] },
  watches: { key: 'watchType', label: 'أنواع الساعات والمجوهرات', icon: '⌚', types: ['ساعات', 'ساعات رجالية', 'ساعات نسائية', 'ذهب', 'ألماس', 'فضة', 'أحجار كريمة', 'مجوهرات', 'خواتم', 'سلاسل', 'أخرى'] },
  gaming: { key: 'gamingType', label: 'أنواع الألعاب الإلكترونية', icon: '🎮', types: ['أجهزة ألعاب', 'ألعاب', 'حسابات', 'إكسسوارات', 'يد تحكم', 'سماعات ألعاب', 'كراسي ألعاب', 'بطاقات شحن', 'أخرى'] },
  services: { key: 'serviceType', label: 'أنواع الخدمات', icon: '🛠️', types: ['صيانة', 'سباكة', 'كهرباء', 'تكييف', 'نقل عفش', 'تنظيف', 'تصوير', 'تصميم', 'تعليم', 'مقاولات', 'حدائق', 'سيارات', 'تجميل', 'مناسبات', 'أخرى'] },
  jobs: { key: 'jobField', label: 'أنواع الوظائف', icon: '💼', types: ['مبيعات', 'محاسبة', 'إدارة', 'تسويق', 'تقنية معلومات', 'هندسة', 'طب وتمريض', 'تعليم', 'سائق', 'توصيل', 'مطاعم وضيافة', 'خدمة عملاء', 'أمن وحراسة', 'عمالة وحرف', 'أخرى'] },
};
function subtypeOf(cat) { return SUBTYPES[cat] || null; }
// v74: تخفيف فلاتر الأنواع — أول خمسة بس و«المزيد» للباقي (قابل للتراجع: ارفع الرقم لعدد كبير)
const SUBTYPE_VISIBLE_COUNT = 5;
function subtypeChipsHtml() {
  const sub = subtypeOf(activeCat);
  if (!sub) return '';
  const field = specFields(activeCat).find(f => f.key === sub.key);
  const types = (field && field.options && field.options.length) ? field.options : sub.types;
  const hasMore = types.length > SUBTYPE_VISIBLE_COUNT;
  let visible = (subtypeExpanded || !hasMore) ? types : types.slice(0, SUBTYPE_VISIBLE_COUNT);
  // النوع المختار يبقى ظاهر حتى لو كان من الباقي المخفي
  if (!subtypeExpanded && activeSubtype && visible.indexOf(activeSubtype) < 0 && types.indexOf(activeSubtype) >= 0)
    visible = visible.concat([activeSubtype]);
  return '<div class="chips-label">' + sub.icon + ' ' + esc(sub.label) + '</div><div class="chips-row' + (subtypeExpanded ? ' expanded' : '') + '" role="group" aria-label="' + esc(sub.label) + '">'
    + '<button type="button" class="chip' + (!activeSubtype ? ' active' : '') + '" onclick="setSubtype(\'\')">الكل</button>'
    + visible.map(x => '<button type="button" class="chip' + (activeSubtype === x ? ' active' : '') + '" onclick="setSubtype(this.dataset.subtype)" data-subtype="' + esc(x) + '">' + esc(x) + '</button>').join('')
    + (hasMore ? '<button type="button" class="chip more" aria-expanded="' + (subtypeExpanded ? 'true' : 'false') + '" aria-label="' + (subtypeExpanded ? 'إخفاء باقي ' : 'إظهار كل ') + esc(sub.label) + '" onclick="toggleSubtypeFilters()">' + (subtypeExpanded ? 'أقل ▴' : 'المزيد ▾') + '</button>' : '')
    + '</div>';
}
window.toggleSubtypeFilters = () => { captureHomeFilters(); subtypeExpanded = !subtypeExpanded; home(); };
function propertyChipsHtml() { return activeCat === 'realestate' ? subtypeChipsHtml() : ''; }
// v72: أزرار «للبيع / للإيجار» تحت أنواع العقارات — تصفية مستقلة تجتمع مع نوع العقار
const DEAL_TYPES = ['للبيع', 'للإيجار'];
function dealTypeChipsHtml() {
  if (activeCat !== 'realestate') return '';
  const field = specFields('realestate').find(f => f.key === 'dealType');
  const types = (field && field.options && field.options.length) ? field.options : DEAL_TYPES;
  return '<div class="chips-label">🏠 للبيع ولا للإيجار؟</div><div class="chips-row" role="group" aria-label="للبيع أو للإيجار">'
    + '<button type="button" class="chip' + (!activeDealType ? ' active' : '') + '" onclick="setDealType(\'\')">الكل</button>'
    + types.map(x => '<button type="button" class="chip' + (activeDealType === x ? ' active' : '') + '" onclick="setDealType(this.dataset.dealtype)" data-dealtype="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>';
}
function yearOptionsHtml() {
  const nowY = new Date().getFullYear() + 1;
  let html = '<option value="">سنة الموديل: الكل</option>';
  for (let y = nowY; y >= 1990; y--) html += '<option value="' + y + '"' + (String(activeYear) === String(y) ? ' selected' : '') + '>' + y + '</option>';
  return html;
}
async function home() {
  app.innerHTML = `<section class="hero"><div class="hero-copy"><div class="hero-kicker">🛡️ سوق سعودي بالضمان</div><h1>بيع واشترِ… وفلوسك <em>محفوظة</em> لحد ما تستلم</h1><p>المبلغ يُحجز عند المنصة، ولا يصل للبائع إلا بعد تأكيدك الاستلام. حق الشاري والبائع والمنصة مضمون من أول خطوة.</p><div class="hero-points"><span>💰 مبلغ محجوز</span><span>📦 استلام وتأكيد</span><span>⚖️ نزاع محفوظ</span></div><button type="button" class="hero-escrow-btn" onclick="show('escrow')">🛡️ كيف يعمل الضمان؟</button></div><div class="hero-visual" aria-hidden="true"><div class="hero-shield">🛡️</div><h2>صفقة آمنة في 3 خطوات</h2><div class="hero-step"><b>1</b> ادفع للمنصة</div><div class="hero-step"><b>2</b> استلم وتأكد</div><div class="hero-step"><b>3</b> يصل المبلغ للبائع</div></div></section>${catTilesHtml()}${homeSearchCardHtml()}
    ${subtypeChipsHtml()}${dealTypeChipsHtml()}${carChipsHtml()}
    <div class="quick-filters">
      <select id="city" aria-label="المنطقة / المدينة" onchange="setCityFilter(this.value)"><option value="">📍 كل المدن</option>${meta.cities.map(c => `<option${homeFilters.city === c ? ' selected' : ''}>${c}</option>`).join('')}</select>
      ${activeCat === 'cars' ? `<select id="yearFilter" aria-label="سنة الموديل" onchange="setYearFilter(this.value)">${yearOptionsHtml()}</select>` : ''}
    </div>
    <div class="section-head"><h2>أحدث الإعلانات</h2><span>كل عملية شراء محمية بالضمان</span></div><div id="results"><div class="empty loading-box">⏳ ${t('loading')}</div></div>`;
  search();
}
function categoriesView() {
  const links = [['my', '📋 إعلاناتي'], ['favorites', '❤️ المفضلة'], ['offers', '💬 عروضي'], ['orders', '🛡️ صفقاتي'],
    ['wallet', '👛 محفظتي'], ['dashboard', '📊 لوحة البائع'], ['store', '🏪 متجري'], ['transport', '🚛 خدمات النقل'], ['saved', '🔎 بحثي المحفوظ']];
  if (me && me.isAdmin) links.push(['admin', '👑 الأدمن']);
  app.innerHTML = '<div class="section-head"><h2>كل الأقسام</h2><span>اختر قسمًا لتصفح إعلاناته</span></div>'
    + '<div class="panel access-panel"><h2>🤟 سهولة الوصول</h2><p>للصم وضعاف السمع والمكفوفين: خط وأزرار أكبر، إشارات بصرية بسيطة، تسميات واضحة لقارئ الشاشة، وتواصل بالكتابة بدون مكالمات.</p>'
    + '<button type="button" class="btn blue" aria-pressed="' + (accessMode ? 'true' : 'false') + '" data-access-toggle="1">' + (accessMode ? '✔ وضع سهولة الوصول شغال — اضغط للإيقاف' : '🤟 تشغيل وضع سهولة الوصول') + '</button></div>'
    + catTilesHtml()
    + '<div class="section-head"><h2>حسابي</h2></div><div class="account-links">'
    + links.map(x => '<button type="button" class="account-link" onclick="show(\'' + x[0] + '\')">' + x[1] + '</button>').join('') + '</div>';
}
function advFiltersHtml() {
  if (activeCat === 'cars' && !CAR_SPEC_FILTERS) return '';
  const fields = specFields(activeCat);
  if (!fields.length) return HOME_SEARCH_CARD ? '<div class="meta">اختر قسمًا لتظهر فلاتر مواصفاته المتقدمة.</div>' : '';
  const sub = subtypeOf(activeCat);
  const shown = fields.filter(f => !(sub && f.key === sub.key) && !(activeCat === 'realestate' && f.key === 'dealType') && !(activeCat === 'cars' && ['brand', 'model', 'year'].indexOf(f.key) >= 0));
  if (!shown.length) return HOME_SEARCH_CARD ? '<div class="meta">اختر الشركة والموديل وسنة الصنع من الأزرار والفلاتر تحت الأقسام.</div>' : '';
  return '<b>🎛️ فلاتر مواصفات ' + esc(catName(activeCat)) + ':</b><div class="adv-grid">' + shown.map(f => {
    if (activeCat === 'cars' && f.key === 'brand')
      return '<div>' + carBrandSelectHtml('f_', '', 'filterCarChanged()') + '</div>';
    if (activeCat === 'cars' && f.key === 'model')
      return '<div id="f_model_wrap">' + carModelSelectHtml('f_', '', '', 'filterCarChanged()') + '</div>';
    return f.type === 'number'
      ? `<input id="f_${f.key}_min" type="number" aria-label="${esc(f.label)} من" placeholder="${esc(f.label)} من"><input id="f_${f.key}_max" type="number" aria-label="${esc(f.label)} إلى" placeholder="${esc(f.label)} إلى">`
      : f.type === 'select'
        ? `<select id="f_${f.key}" aria-label="${esc(f.label)}"><option value="">${esc(f.label)}: الكل</option>${f.options.map(o => `<option>${esc(o)}</option>`).join('')}</select>`
        : `<input id="f_${f.key}" aria-label="${esc(f.label)}" placeholder="${esc(f.label)}">`;
  }).join('') + '</div>';
}
window.filterCarChanged = () => {
  const brandEl = document.getElementById('f_brand');
  const modelEl = document.getElementById('f_model');
  if (!brandEl) return;
  const brandOther = document.getElementById('f_brand_other');
  if (brandOther) brandOther.style.display = brandEl.value === OTHER ? 'block' : 'none';
  // تغيير الشركة يعيد بناء قائمة الموديلات؛ تغيير الموديل وحده يظهر الكتابة اليدوية فقط
  if (window._filterBrand !== brandEl.value) {
    window._filterBrand = brandEl.value;
    const wrap = document.getElementById('f_model_wrap');
    if (wrap) wrap.innerHTML = carModelSelectHtml('f_', brandEl.value === OTHER ? '' : brandEl.value, '', 'filterCarChanged()');
  } else if (modelEl) {
    const modelOther = document.getElementById('f_model_other');
    if (modelOther) modelOther.style.display = modelEl.value === OTHER ? 'block' : 'none';
  }
};
window.setCat = (c) => { captureHomeFilters(); activeCat = c; postCat = c; activeBrand = ''; activeModel = ''; activeYear = ''; activePropertyType = ''; activeSubtype = ''; subtypeExpanded = false; activeDealType = ''; window._filterBrand = ''; show('home'); };
window.setSubtype = (x) => { captureHomeFilters(); activeSubtype = activeSubtype === x ? '' : x; activePropertyType = activeCat === 'realestate' ? activeSubtype : ''; home(); };
window.setPropertyType = (x) => { captureHomeFilters(); activeSubtype = activeSubtype === x ? '' : x; activePropertyType = activeSubtype; home(); };
window.setDealType = (x) => { captureHomeFilters(); activeDealType = activeDealType === x ? '' : x; home(); };
window.setBrand = (b) => { captureHomeFilters(); activeBrand = activeBrand === b ? '' : b; activeModel = ''; home(); };
window.setModel = (m) => { captureHomeFilters(); activeModel = activeModel === m ? '' : m; home(); };
window.setYearFilter = (y) => { activeYear = y; captureHomeFilters(); search(); };
window.setCityFilter = (c) => { homeFilters.city = c; captureHomeFilters(); homeFilters.city = c; search(); };
window.search = async () => {
  if (!$('#results')) return;
  captureHomeFilters();
  const params = new URLSearchParams();
  if (homeFilters.q) params.set('q', homeFilters.q);
  if (homeFilters.city) params.set('city', homeFilters.city);
  if (homeFilters.min) params.set('minPrice', homeFilters.min);
  if (homeFilters.max) params.set('maxPrice', homeFilters.max);
  if (homeFilters.type) params.set('type', homeFilters.type);
  if (activeCat) params.set('category', activeCat);
  if (activeCat === 'cars' && activeBrand) params.set('spec_brand', activeBrand);
  if (activeCat === 'cars' && activeModel) params.set('spec_model', activeModel);
  if (activeCat === 'cars' && activeYear) params.set('spec_year', activeYear);
  const sub = subtypeOf(activeCat);
  if (sub && activeSubtype) params.set('spec_' + sub.key, activeSubtype);
  if (activeCat === 'realestate' && activePropertyType) params.set('spec_propertyType', activePropertyType);
  if (activeCat === 'realestate' && activeDealType) params.set('spec_dealType', activeDealType);
  for (const f of specFields(activeCat)) {
    if (sub && f.key === sub.key) continue;
    if (activeCat === 'realestate' && f.key === 'dealType') continue;
    if (f.type === 'number') {
      const lo = document.getElementById('f_' + f.key + '_min'), hi = document.getElementById('f_' + f.key + '_max');
      if (lo && lo.value) params.set('spec_' + f.key + '_min', lo.value);
      if (hi && hi.value) params.set('spec_' + f.key + '_max', hi.value);
    } else if (activeCat === 'cars' && (f.key === 'brand' || f.key === 'model')) {
      const v = specValue('f_', f.key); if (v) params.set('spec_' + f.key, v);
    } else { const el = document.getElementById('f_' + f.key); if (el && el.value) params.set('spec_' + f.key, el.value); }
  }
  try {
    const d = await api('/api/listings?' + params);
    if (!$('#results')) return;
    announce(d.listings.length ? 'وجدنا ' + d.listings.length + ' إعلانًا' : 'لا توجد إعلانات مطابقة');
    $('#results').innerHTML = d.listings.length
      ? `<div class="listing-list">${d.listings.map(l => card(l)).join('')}</div>`
      : `<div class="empty">${t('noResults')}<br><button class="btn blue small" onclick="saveSearch()">🔔 نبهني عند نزول إعلان مشابه</button></div>`;
  } catch (e) {
    if ($('#results')) $('#results').innerHTML = '<div class="empty error-box">تعذّر تحميل الإعلانات. تأكد من اتصالك ثم <button class="btn small" onclick="search()">إعادة المحاولة</button></div>';
  }
};

window.saveSearch = async () => {
  if (!me) return needLogin();
  captureHomeFilters();
  const body = { q: homeFilters.q.trim(), category: activeCat, city: homeFilters.city, minPrice: homeFilters.min, maxPrice: homeFilters.max };
  if (!body.q && !body.category && !body.city && !body.minPrice && !body.maxPrice)
    return alert(HOME_SEARCH_CARD ? 'اكتب كلمة بحث أو اختر قسمًا/مدينة أولًا، وبعدها اضغط «نبهني عند نزول إعلان مشابه».' : 'اختر قسمًا أو مدينة أولًا، وبعدها اضغط «نبهني عند نزول إعلان مشابه».');
  try { await api('/api/my/saved-searches', { method: 'POST', body: JSON.stringify(body) });
    alert('🔔 تمام! سننبّهك داخل التطبيق عند نزول إعلان مشابه لبحثك.');
  } catch (e) { alert(e.message); }
};
window.alertSimilar = async () => {
  if (!me) return needLogin();
  if (!currentListing) return;
  const brand = currentListing.specs && currentListing.specs.brand ? String(currentListing.specs.brand) : '';
  try { await api('/api/my/saved-searches', { method: 'POST', body: JSON.stringify({
      q: brand, category: currentListing.category, city: currentListing.city,
      minPrice: '', maxPrice: Math.round(currentListing.price * 1.1) }) });
    alert('🔔 تمام! سننبّهك عند نزول إعلان مشابه في ' + currentListing.city + '.');
  } catch (e) { alert(e.message); }
};
function escrowGuide() {
  // v64: شرح بسيط بالسعودي النظيف وأمثلة صغيرة — الأرقام محسوبة بنفس دوال العمولة/العربون الحقيقية
  const num = (n) => Number(n).toLocaleString('en-US');
  const cap = meta.carDepositCap == null ? 5000 : meta.carDepositCap;
  const minDeposit = meta.carDepositMin == null ? 200 : meta.carDepositMin;
  const commissionExample = (price) => '<div class="escrow-example"><span>بيعة ' + num(price) + ' ر.س</span>'
    + '<b>عمولتنا ' + num(commissionFor(price)) + ' ر.س</b>'
    + '<span>البائع يصله ' + num(price - commissionFor(price)) + ' ر.س</span></div>';
  const carExample = (price) => '<div class="escrow-example"><span>سيارة ' + num(price) + ' ر.س</span>'
    + '<b>العربون المحجوز ' + num(carDepositFor(price)) + ' ر.س</b>'
    + '<span>الباقي ' + num(price - carDepositFor(price)) + ' ر.س للبائع خارج التطبيق</span></div>';
  const buyerTotal = 1000 + (Number(meta.shippingFee) || 0) + protectionFeeFor(1000);
  app.innerHTML = `<section class="escrow-guide"><button class="btn gray small" onclick="show('home')">→ رجوع للرئيسية</button>
    <div class="escrow-hero"><div class="escrow-shield">🛡️</div><h2>كيف يعمل الضمان؟</h2>
    <p>ببساطة: مبلغك ينحجز عندنا، ولا يصل إلى البائع إلا بعد استلامك وتأكيدك. بهذا يبقى حقك وحق البائع محفوظًا.</p></div>

    <article class="escrow-simple"><h3>🛍️ منتج عادي — 3 خطوات</h3>
    <ol class="escrow-mini-steps">
      <li>تدفع عندنا، فينحجز المبلغ ولا يصل إلى البائع مباشرة.</li>
      <li>يشحن البائع السلعة، وتستلمها وتفحصها.</li>
      <li>تضغط «أكدت الاستلام» — أو تمر 3 أيام دون نزاع — فيصل إلى البائع صافي مبلغه مباشرة.</li>
    </ol>
    <p class="escrow-note">عمولتنا على سعر المنتج فقط، دون الشحن. أمثلة صغيرة:</p>
    <div class="escrow-examples">${commissionExample(50)}${commissionExample(300)}${commissionExample(1000)}</div>
    <p class="escrow-note">يعني: عمولتنا ${pctText(meta.commissionRate)}% بحد أدنى ${meta.commissionMin == null ? 5 : meta.commissionMin} ر.س، ولا تتجاوز سعر المنتج.</p>
    <p class="escrow-note">🧾 مثال المشتري: منتج 1,000 ر.س + شحن المنصة ${num(meta.shippingFee)} ر.س + رسوم حماية ودفع ${num(protectionFeeFor(1000))} ر.س = <b>${num(buyerTotal)} ر.س</b> محجوزة. رسوم الحماية بند مستقل على المشتري، ولا تُخصم من البائع ولا من عمولتنا.</p>
    <p class="escrow-note">⚖️ عند وجود مشكلة: افتح نزاعًا وارفع صورك، ويبقى المبلغ محجوزًا لين نحسم النزاع.</p></article>

    <article class="escrow-simple"><h3>🚗 سيارة؟ عربون فقط</h3>
    <p class="escrow-note">لا نحجز سعر السيارة كاملًا. تحجز عربون ${pctText(meta.carDepositRate)}% فقط، بحد أدنى ${num(minDeposit)} ر.س وبحد أقصى ${num(cap)} ر.س، وتقابل البائع للمعاينة والفحص ونقل الملكية خارج التطبيق:</p>
    <div class="escrow-examples">${carExample(5000)}${carExample(50000)}${carExample(400000)}</div>
    <p class="escrow-note">سيارة 400,000 ر.س عربونها ${num(carDepositFor(400000))} ر.س فقط — هذا هو الحد الأعلى، وليس 8,000 ر.س.</p>
    <p class="escrow-note">🧾 توضيح مهم: إذا تمت البيعة يصبح العربون عمولتنا، ويستلم البائع الباقي فقط خارج التطبيق. مثال: سيارة 50,000 ر.س يدفع المشتري عربون 1,000 ر.س ينحجز عندنا، ويدفع 49,000 ر.س للبائع خارج التطبيق، فيكون مجموع ما دفعه المشتري 50,000 ر.س، ويصل إلى البائع 49,000 ر.س لأن 1,000 ر.س هي عمولتنا.</p>
    <ul class="escrow-mini-steps">
      <li>✅ تمت البيعة (تأكيد الطرفين «تمت البيعة» أو مرور 3 أيام دون اعتراض): يصبح العربون عمولتنا، ويستلم البائع الباقي فقط.</li>
      <li>↩️ انسحابك دون سبب: يذهب العربون إلى البائع تعويضًا عن حجز السيارة.</li>
      <li>↩️ انسحاب البائع أو مخالفة السيارة للوصف: يرجع العربون إليك كاملًا.</li>
    </ul></article>

    <article class="escrow-simple"><h3>🏠 عقار؟ تواصل فقط</h3>
    <p class="escrow-note">شقة أو فلة أو أرض: راسل المعلن داخل التطبيق واتفقوا خارج التطبيق. حاليًا لا عربون، ولا عمولة، ولا حجز مبلغ عندنا على العقارات.</p></article>

    <div class="msg err">⚠️ لا تحوّل أي مبلغ خارج «غالي» لمنتج بالضمان. الدفع الآمن يكون داخل نظام الضمان فقط.</div>
    <div class="row"><button class="btn" onclick="show('home')">تصفح الإعلانات</button><button class="btn blue" onclick="show('post')">انشر إعلانك</button></div>
    <p class="escrow-sim-note">ملاحظة صغيرة: النسخة الحالية تجريبية، والدفع فيها محاكاة دون مبالغ حقيقية حتى تفعيل الدفع الحقيقي.</p></section>`;
}
const buyerBreakdownHtml = (price, shippingMethod) => {
  const ship = shippingMethod === 'platform' ? round2(meta.shippingFee) : 0;
  const fee = protectionFeeFor(price);
  return '🧾 <b>حساب المشتري:</b> سعر السلعة <b>' + money(price) + '</b> + الشحن <b>' + money(ship) + '</b>'
    + ' + رسوم الحماية والدفع <b>' + money(fee) + '</b> (محاكاة ' + pctText(meta.protectionFeeRate) + '% من سعر السلعة، بند منفصل لا يُخصم من البائع)'
    + ' = الإجمالي المحجوز <b>' + money(round2(price + ship + fee)) + '</b>'
    + '<br><span class="meta">الكوبون الصالح يخصم من رسوم الشحن فقط عند تأكيد الشراء.</span>';
};
window.updateBuyerTotal = (price) => {
  const el = document.getElementById('buyerBreakdown');
  const sel = document.getElementById('shippingMethod');
  if (el && sel) el.innerHTML = buyerBreakdownHtml(price, sel.value);
};
const deliveryPaymentHtml = (price, category) => category === 'cars' ? `<div class="steps" style="margin-top:8px">🚗 <b>حساب عربون السيارة:</b> سعر السيارة <b>${money(price)}</b> × عربون ${pctText(meta.carDepositRate)}% بحد أدنى ${money(meta.carDepositMin == null ? 200 : meta.carDepositMin)} وبحد أقصى ${money(meta.carDepositCap == null ? 5000 : meta.carDepositCap)} = المحجوز عند المنصة <b>${money(carDepositFor(price))}</b> (وهو عمولة المنصة عند إتمام البيعة)<br>باقي السعر <b>${money(round2(price - carDepositFor(price)))}</b> تدفعه للبائع خارج التطبيق بعد المعاينة والفحص، ونقل الملكية رسميًا خارج التطبيق. لا شحن ولا رسوم حماية على العربون.<br><span class="meta">أكّد الطرفان «تمت البيعة» أو مرت 3 أيام دون اعتراض/نزاع فيصبح العربون عمولة؛ انسحابك دون سبب يجعل العربون للبائع، وانسحاب البائع أو مخالفة الوصف يعيده لك كاملًا.</span></div>
  <select id="shippingMethod" aria-label="طريقة الاستلام" style="display:none"><option value="agree">معاينة واستلام خارج التطبيق</option></select>
  <label for="paymentMethod">طريقة دفع العربون</label><select id="paymentMethod" aria-label="طريقة الدفع"><option value="direct">💳 دفع مباشر بالمحاكاة</option><option value="wallet">👛 من محفظتي التجريبية</option></select>
  <input id="couponCode" type="hidden" value="">` : `<label for="shippingMethod">اختيار الشحن</label><div class="row">
  <select id="shippingMethod" onchange="updateBuyerTotal(${Number(price) || 0})"><option value="agree">🤝 اتفاق مع البائع على الشحن/الاستلام (بدون رسوم شحن في التطبيق)</option><option value="platform">🚚 شحن عن طريق التطبيق (+${money(meta.shippingFee)})</option></select>
  <select id="paymentMethod" aria-label="طريقة الدفع"><option value="direct">💳 دفع مباشر بالمحاكاة</option><option value="wallet">👛 من محفظتي التجريبية</option></select></div>
  <div id="buyerBreakdown" class="steps" style="margin-top:8px">${buyerBreakdownHtml(price, 'agree')}</div>
  <input id="couponCode" aria-label="كوبون خصم على رسوم الشحن فقط (اختياري)" placeholder="🎟️ كوبون خصم على رسوم الشحن فقط (اختياري — لا يخصم من سعر البائع)" style="margin-top:8px">`;

// v43: شرح الضمان في صفحة الإعلان مختصر في زر يفتح عند الضغط بدل أخذ مساحة كبيرة
window.toggleEscrowDetail = (btn) => {
  const box = document.getElementById('escrowDetailSteps');
  if (!box || !btn) return;
  const open = box.hidden;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('open', open);
};

window.detail = async (id) => {
  const detailData = await api('/api/listings/' + id);
  const l = detailData.listing, similar = detailData.similar;
  const comments = detailData.comments || [];
  const sellerFollowers = detailData.sellerFollowers || 0;
  const isFollowingSeller = !!detailData.isFollowingSeller;
  currentListing = l;
  const commission = isContactOnlyCat(l.category) ? 0 : l.category === 'cars' ? carDepositFor(l.price) : commissionFor(l.price);
  const protectionFee = isContactOnlyCat(l.category) || l.category === 'cars' ? 0 : protectionFeeFor(l.price);
  const mine = me && me.id === l.sellerId;
  app.innerHTML = `<div class="panel">
    <button type="button" class="back-btn" aria-label="رجوع" onclick="show('home')"><span class="back-arrow" aria-hidden="true">→</span><span>رجوع</span></button>
    <nav class="breadcrumb" aria-label="مسار الإعلان"><button type="button" onclick="show('home')">الرئيسية</button> <span>/</span>
      <button type="button" onclick="setCat('${l.category}')">${esc(catName(l.category))}</button>
      ${l.specs && l.specs.brand ? '<span>/</span> <span>' + esc(l.specs.brand) + '</span>' : ''}
      ${l.specs && l.specs.model ? '<span>/</span> <span>' + esc(l.specs.model) + '</span>' : ''}
      ${l.specs && l.specs.year ? '<span>/</span> <span>' + esc(l.specs.year) + '</span>' : ''}</nav>
    ${l.featured ? '<span class="featured-badge static">⭐ إعلان مميز</span>' : ''}
    ${l.images && l.images.length
      ? `<div class="gallery">${l.images.map((src, i) => `<img class="zoomable" src="${esc(src)}" alt="${esc(l.title)}" title="اضغط لتكبير الصورة" role="button" tabindex="0" draggable="false" oncontextmenu="return false" onclick="openImageSet('${registerImages(l.images, l.title, 'detail-' + l.id)}',${i},event)" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openImageSet('${registerImages(l.images, l.title, 'detail-' + l.id)}',${i},event)}">`).join('')}</div><div class="meta gallery-hint">🔍 اضغط أي صورة لتكبيرها بملء الشاشة</div>`
      : `<div class="big-icon">${esc(l.icon || '📦')}</div>`}
    <h2>${esc(l.title)}</h2>
    <div class="price" style="font-size:26px">${(catUi(l.category).pricePrefix || '') + money(l.price)}</div>
    <div class="meta">📍 ${esc(l.city)} • ${esc(catName(l.category))} • 🕒 نُشر ${relativeTime(l.publishedAt || l.createdAt)}${l.images && l.images.length ? ' • 📷 ' + l.images.length + (l.images.length === 1 ? ' صورة' : ' صور') : ''} • 👁️ ${l.views || 0} مشاهدة</div>
    <div class="seller-card">
      <button type="button" class="seller-avatar" aria-label="صفحة البائع ${esc(l.sellerName)}" onclick="sellerPage('${l.sellerId}')">${avatarInner(l.sellerName, l.sellerLogo)}</button>
      <div class="seller-card-body">
        <a href="#" onclick="event.preventDefault();sellerPage('${l.sellerId}')">${esc(l.sellerName)}</a> ${badges(l)}
        <div>${starsVisual(l.ratingAvg, l.ratingCount)}</div>
        <div class="seller-card-actions">${mine ? '<span class="meta">هذا إعلانك</span>' : followBtnHtml(l.sellerId, isFollowingSeller, sellerFollowers) + ' <button type="button" class="btn small" onclick="startChat(\'' + l.id + '\')">✉️ محادثة</button>' + phoneButtonsHtml(l.sellerPhone || detailData.sellerPhone, l.sellerTextOnlyContact || detailData.sellerTextOnlyContact)}</div>
      </div>
    </div>
    <div class="ad-actions">
      <button type="button" onclick="startChat('${l.id}')">✉️ مراسلة</button>
      <button type="button" data-label="تفضيل" onclick="toggleFav('${l.id}',this)">${favIds.has(l.id) ? '❤️' : '🤍'} تفضيل</button>
      <button type="button" onclick="copyShare('${l.id}')">🔗 مشاركة</button>
      <button type="button" onclick="reportAd('${l.id}')">🚩 بلاغ</button>
    </div>
    <p style="line-height:1.9">${esc(l.description)}</p>
    ${specsHtml(l)}
    ${l.category === 'cosmetics' ? '<div class="meta">💄 تنبيه سلامة: تأكد أن المنتج أصلي وغير منتهي الصلاحية قبل الشراء — المنتجات المقلدة قد تضر البشرة.</div>' : ''}
    ${l.category === 'watches' ? '<div class="meta">⌚ تنبيه أصالة: اطلب الفاتورة أو شهادة الأصالة/الضمان وتأكد منها قبل تأكيد الاستلام.</div>' : ''}
    ${l.category === 'gaming' ? '<div class="meta">🎮 تنبيه أمان: لا تشارك كلمة مرور حسابك مع أي شخص، ولا تستلم حسابات خارج المنصة — غيّر كلمة المرور والبريد فور الاستلام داخل الضمان.</div>' : ''}
    ${l.category === 'services' ? '<div class="meta">🛠️ الضمان ينطبق على الخدمات: يُحجز مبلغ الخدمة عند المنصة ولا يصل لمقدمها إلا بعد إتمام الخدمة وتأكيدك.</div>' : ''}
    ${l.category === 'jobs' ? '<div class="meta">💼 الوظائف للإعلانات والتواصل فقط — لا دفع ضمان ولا عروض سعر عليها. راسل المعلن داخل التطبيق، ولا تدفع أي مبلغ مقابل التوظيف.</div>' : ''}
    ${l.category === 'realestate' ? '<div class="meta">🏠 العقارات للإعلانات والتواصل فقط حاليًا — لا عربون ولا عمولة ولا حجز مبلغ ولا ضمان عليها داخل المنصة حتى ترتيب ترخيص الوساطة العقارية. راسل المعلن داخل التطبيق.</div>' : ''}
    <div class="share-actions"><a class="btn whatsapp-btn" target="_blank" rel="noopener"
      href="https://wa.me/?text=${encodeURIComponent(l.title + ' — ' + money(l.price) + ' في ' + l.city + (l.category === 'jobs' ? ' | إعلان وظيفة في غالي: ' : l.category === 'realestate' ? ' | إعلان عقار للتواصل فقط في غالي: ' : l.category === 'cars' ? ' | حجز بعربون في غالي: ' : ' | الشراء بالضمان في غالي: ') + shareUrl(l.id))}">💬 شارك الإعلان في واتساب</a>
    <div class="row"><button class="btn gray small" onclick="copyShare('${l.id}')">🔗 نسخ رابط الإعلان</button>
    <button class="btn blue small" onclick="alertSimilar()">🔔 متابعة العروض المشابهة</button></div></div>
    ${DETAIL_PRICE_SUGGESTION ? '<div id="suggestionBox" class="steps" style="display:none"></div>' : ''}
    ${isContactOnlyCat(l.category) ? '' : `<button type="button" class="escrow-toggle-btn" aria-expanded="false" aria-controls="escrowDetailSteps" onclick="toggleEscrowDetail(this)"><span>🛡️ كيف يعمل الضمان؟</span><span class="escrow-toggle-arrow" aria-hidden="true">▾</span></button>
    <div id="escrowDetailSteps" class="steps escrow-detail-steps" hidden>${l.category === 'cars' ? `<b>🚗 عربون السيارة — كيف يعمل؟</b><br>
    1️⃣ تحجز عربونًا فقط = ${pctText(meta.carDepositRate)}% من سعر السيارة بحد أدنى ${money(meta.carDepositMin == null ? 200 : meta.carDepositMin)} وبحد أقصى ${money(meta.carDepositCap == null ? 5000 : meta.carDepositCap)} <b>${money(l.price)}</b> = <b>${money(commission)}</b> محجوزة عند المنصة، ولا يُحجز باقي السعر.<br>
    2️⃣ تقابل البائع للمعاينة والفحص على الطبيعة، وتدفع باقي السعر <b>${money(round2(l.price - commission))}</b> خارج التطبيق وتنقل الملكية رسميًا خارج التطبيق.<br>
    3️⃣ إذا أكّد الطرفان «تمت البيعة» من «صفقاتي» أو مرت 3 أيام من الحجز دون اعتراض أو نزاع، أصبح العربون عمولة المنصة — فحتى لو اتفقتما خارج التطبيق عمولتنا محجوزة من الأول.<br>
    4️⃣ إذا انسحبت دون سبب ذهب العربون للبائع تعويضًا عن حجز السيارة، وإذا انسحب البائع أو خالفت السيارة الوصف رجع لك العربون كاملًا (افتح نزاعًا بالأدلة عند المخالفة).` : `<b>🛡️ الشراء بالضمان — كيف يحميك ويحمي البائع؟</b><br>
    1️⃣ تدفع سعر السلعة <b>${money(l.price)}</b> + الشحن حسب اختيارك + رسوم الحماية والدفع <b>${money(protectionFee)}</b> (محاكاة ${pctText(meta.protectionFeeRate)}% من سعر السلعة، بند منفصل لا يُخصم من البائع)، والمبلغ يُحجز عند المنصة ولا يصل للبائع فورًا.<br>
    2️⃣ البائع يشحن السلعة أو يسلّمها وهو مطمئن أن المبلغ موجود فعلًا.<br>
    3️⃣ تستلم وتتأكد من سلامتها، ثم تؤكد الاستلام من صفحة «صفقاتي» (مهلة التأكيد 3 أيام بعد الشحن، وبعدها تكتمل الصفقة تلقائيًا).<br>
    4️⃣ عند التأكيد تُخصم عمولة المنصة على سعر السلعة فقط (${commissionRuleText()}) = <b>${money(commission)}</b>، وصافي البائع قبل الشحن: سعر السلعة − العمولة = <b>${money(l.price - commission)}</b> — فحق المنصة مضمون لأن المبلغ عندها أصلًا.<br>
    5️⃣ لو السلعة لم تصلك أو لم تكن كما وُصفت، افتح نزاعًا ويبقى المبلغ محجوزًا حتى تحسمه إدارة المنصة لصالحك أو لصالح البائع.`}</div>`}
    <div id="m"></div>
    ${l.sellerOnVacation && !mine ? `<div class="msg err">🏖️ البائع في إجازة مؤقتًا${l.vacationMessage ? ': ' + esc(l.vacationMessage) : ''} — الشراء والعروض موقوفة حتى يعود.</div>` : ''}
    ${l.status === 'scheduled' && mine ? `<div class="msg ok">📅 إعلانك مجدول للنشر في ${new Date(l.scheduledAt).toLocaleString('ar-SA')} ولن يظهر قبلها.</div>` : ''}
    ${l.status === 'active' && !mine && !l.sellerOnVacation ? (isContactOnlyCat(l.category) ? `
      <button class="btn gray" onclick="startChat('${l.id}')">✉️ راسل المعلن داخل التطبيق</button>
      <button class="btn red small" onclick="reportAd('${l.id}')">🚩 إبلاغ عن الإعلان</button>` : `${deliveryPaymentHtml(l.price, l.category)}
      <button class="btn" onclick="buy('${l.id}')">${catUi(l.category).buyLabel || '🛡️ اشترِ الآن بالضمان (دفع تجريبي)'}</button>
      <div class="row"><input id="offerAmount" type="number" min="1" aria-label="مبلغ عرضك بالريال" placeholder="مبلغ عرضك بالريال">
      <button class="btn blue" style="margin:0" onclick="makeOffer('${l.id}')">${l.category === 'cars' ? '💬 قدّم عرض سعر — العربون 2% بحد أدنى 200 وبحد أقصى 5,000 ر.س من عرضك' : '💬 قدّم عرض سعر'}</button></div>
      <button class="btn gray" onclick="startChat('${l.id}')">✉️ راسل البائع داخل التطبيق</button>
      <button class="btn red small" onclick="reportAd('${l.id}')">🚩 إبلاغ عن الإعلان</button>`)
      : mine ? `<div class="msg ok">هذا إعلانك${l.featured ? ' وهو مميز حتى ' + new Date(l.featuredUntil).toLocaleDateString('ar-SA') : ''}${l.status === 'paused' ? ' وهو موقوف مؤقتًا' : ''}${l.status === 'pending_review' ? ' وهو بانتظار مراجعة الإدارة' : ''}.</div>
      ${l.status === 'active' ? `<label for="featuredPackage">⭐ باقة تمييز إعلانك (دفع تجريبي بالمحاكاة)</label><select id="featuredPackage">${featuredPackageOptions('week')}</select><input id="couponCode" aria-label="كوبون خصم على رسوم التمييز (اختياري)" placeholder="🎟️ كوبون خصم على رسوم التمييز (اختياري)"><button class="btn blue" onclick="featureAd('${l.id}')">⭐ ميّز إعلانك بالباقة المختارة</button>` : ''}
      <button class="btn gray" onclick="editAd('${l.id}')">✏️ تعديل الإعلان (سعر/وصف/صور/مواصفات)</button>
      ${l.status === 'active' ? `<button class="btn gray" onclick="pauseAd('${l.id}','pause')">⏸️ إيقاف الإعلان مؤقتًا</button>` : ''}
      ${l.status === 'paused' ? `<button class="btn" onclick="pauseAd('${l.id}','resume')">▶️ إعادة تفعيل الإعلان</button>` : ''}
      <button class="btn red" onclick="deleteAd('${l.id}')">🗑️ حذف الإعلان</button>`
      : `<div class="msg err">هذا الإعلان غير متاح للشراء حاليًا (${l.status === 'sold' ? 'تم بيعه' : 'محجوز لصفقة جارية'})</div>`}
  </div>
  <section class="panel comments-section" aria-label="التعليقات">
    <div class="section-head"><h2>💬 التعليقات (${comments.length})</h2><span>زايد/سوم في التعليقات أو اسأل البائع هنا</span></div>
    <div id="commentsList">${comments.length ? comments.map(c => commentHtml(c)).join('') : ''}</div>
    ${me ? `<label for="commentText">اكتب تعليقك</label><textarea id="commentText" rows="3" maxlength="500" placeholder="${catUi(l.category).commentPh}"></textarea>
    <button type="button" class="btn blue" onclick="postComment('${l.id}')">نشر التعليق</button>`
      : '<button type="button" class="btn blue" onclick="needLogin()">سجل الدخول للتعليق</button>'}
  </section>
  <section class="similar-section" aria-label="${catUi(l.category).similar}"><div class="section-head"><h2>${catUi(l.category).similar}</h2><button type="button" class="btn blue small" onclick="alertSimilar()">🔔 متابعة العروض المشابهة</button></div>${similar && similar.length ? `<div class="listing-list">${similar.map(x => card(x)).join('')}</div>` : '<div class="empty">' + ('لا توجد ' + catUi(l.category).similar + ' بعد.') + '</div>'}</section>`;
  if (DETAIL_PRICE_SUGGESTION) loadSuggestion(l.category, l.city, (l.specs && l.specs.brand) || '', l.id, 'suggestionBox');
};
function commentHtml(c) {
  return '<div class="comment"><span class="comment-avatar">' + avatarInitial(c.userName) + '</span><div class="comment-body"><b>' + esc(c.userName) + '</b> <span class="meta">' + relativeTime(c.at) + '</span><p>' + esc(c.text) + '</p></div></div>';
}
window.postComment = async (id) => {
  if (!me) return needLogin();
  const el = document.getElementById('commentText');
  const text = el ? el.value.trim() : '';
  if (!text) return alert('اكتب تعليقك أولًا');
  try {
    const d = await api('/api/listings/' + id + '/comments', { method: 'POST', body: JSON.stringify({ text }) });
    const list = document.getElementById('commentsList');
    if (list) list.innerHTML = d.comments.map(c => commentHtml(c)).join('');
    if (el) el.value = '';
  } catch (e) { alert(e.message); }
};
window.loadSuggestion = async (category, city, brand, excludeId, boxId) => {
  const box = document.getElementById(boxId); if (!box) return;
  if (catUi(category).noSuggestion) { box.style.display = 'none'; box.innerHTML = ''; return; }
  try { const d = await api('/api/price-suggestion?category=' + encodeURIComponent(category) + '&city=' + encodeURIComponent(city || '') + '&brand=' + encodeURIComponent(brand || '') + '&excludeId=' + encodeURIComponent(excludeId || ''));
    box.style.display = 'block'; box.innerHTML = suggestionHtml(d);
  } catch (e) { box.style.display = 'none'; }
};
window.buy = async (id) => {
  if (!me) return needLogin();
  const isCar = currentListing && currentListing.category === 'cars';
  if (!confirm(isCar ? 'سيُحجز عربون السيارة (2% من السعر بحد أدنى 200 وبحد أقصى 5,000 ر.س) عند المنصة كمحاكاة تجريبية بدون فلوس حقيقية، وباقي السعر ونقل الملكية خارج التطبيق. متابعة؟' : 'سيُحجز المبلغ عند المنصة كمحاكاة تجريبية بدون فلوس حقيقية. متابعة؟')) return;
  try { await api('/api/orders', { method: 'POST', body: JSON.stringify({ listingId: id, shippingMethod: $('#shippingMethod').value, paymentMethod: $('#paymentMethod').value, couponCode: ($('#couponCode') || {}).value || '' }) });
    alert(isCar ? '✅ تم حجز عربون السيارة عند المنصة. عاين وافحص، وبعد إتمام البيعة اضغط «تمت البيعة» من «صفقاتي».' : '✅ تم حجز المبلغ عند المنصة. تابع صفقتك من «صفقاتي» وانتظر شحن البائع.');
    show('orders');
  } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.makeOffer = async (id) => {
  if (!me) return needLogin();
  try { await api('/api/offers', { method: 'POST', body: JSON.stringify({ listingId: id, amount: $('#offerAmount').value, shippingMethod: $('#shippingMethod').value, paymentMethod: $('#paymentMethod').value, couponCode: ($('#couponCode') || {}).value || '' }) });
    alert(currentListing && currentListing.category === 'cars' ? '✅ تم إرسال عرضك للبائع. لو قبله يُحجز عربون 2% بحد أدنى 200 وبحد أقصى 5,000 ر.س من عرضك عند المنصة تلقائيًا.' : '✅ تم إرسال عرضك للبائع. لو قبله يبدأ الضمان بسعر عرضك تلقائيًا.');
    show('offers');
  } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.reportAd = async (id) => {
  if (!me) return needLogin();
  const reason = prompt('سبب البلاغ (مثال: إعلان احتيالي / سلعة ممنوعة / وصف مضلل):');
  if (!reason) return;
  try { await api(`/api/listings/${id}/report`, { method: 'POST', body: JSON.stringify({ reason }) });
    alert('🚩 وصل بلاغك للإدارة وسيُراجع. شكرًا لك.');
  } catch (e) { alert(e.message); }
};
window.featureAd = async (id) => {
  const sel = $('#featuredPackage');
  const pkg = featuredPackages().find(p => p.id === (sel ? sel.value : 'week')) || featuredPackages()[1] || featuredPackages()[0];
  if (!confirm('تمييز الإعلان باقة ' + pkg.label + ' مقابل ' + money(pkg.price) + ' كدفع تجريبي بالمحاكاة. متابعة؟')) return;
  try { const d = await api(`/api/listings/${id}/feature`, { method: 'POST', body: JSON.stringify({ packageId: pkg.id, couponCode: ($('#couponCode') || {}).value || '' }) });
    alert('⭐ أصبح إعلانك مميزًا ويظهر أولًا لمدة ' + d.days + ' أيام مقابل ' + money(d.fee) + (d.couponDiscount ? ' بعد خصم كوبون ' + money(d.couponDiscount) : '') + '.');
    detail(id);
  } catch (e) { alert(e.message); }
};

window.pauseAd = async (id, action) => {
  try { await api(`/api/listings/${id}/${action}`, { method: 'POST', body: '{}' });
    alert(action === 'pause' ? '⏸️ أوقفت إعلانك مؤقتًا ولن يظهر في البحث.' : '▶️ أعدت تفعيل إعلانك.');
    detail(id);
  } catch (e) { alert(e.message); }
};
window.deleteAd = async (id) => {
  if (!confirm('حذف الإعلان نهائيًا؟ لن يظهر بعدها في غالي.')) return;
  try { await api('/api/listings/' + id, { method: 'DELETE' }); alert('🗑️ تم حذف الإعلان.'); show('my'); }
  catch (e) { alert(e.message); }
};

// v42: ضغط صور الإعلان تلقائيًا قبل الرفع — صور الجوال غالبًا أكبر من حد 2MB في السيرفر،
// فبدل رفضها نصغّرها في المتصفح (أقصى بُعد 1920px وجودة JPEG متدرجة) حتى تنزل تحت الحد.
// الصورة التي حجمها أصلًا ضمن الحد تُرفع كما هي بجودتها الكاملة، وعدد الصور يبقى مفتوحًا.
const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
const PHOTO_TARGET_BYTES = 1900 * 1024;
const PHOTO_MAX_DIMENSION = 1920;
function readFileDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error('read'));
    reader.readAsDataURL(file);
  });
}
function loadPhotoImage(file) {
  const viaImg = () => new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ source: img, width: img.naturalWidth, height: img.naturalHeight,
      close: () => URL.revokeObjectURL(url) });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('decode')); };
    img.src = url;
  });
  if (window.createImageBitmap) {
    try {
      const bmp = createImageBitmap(file, { imageOrientation: 'from-image' });
      if (bmp && bmp.then) return bmp.then((b) => ({ source: b, width: b.width, height: b.height,
        close: () => { if (b.close) b.close(); } }), viaImg);
    } catch (e) { /* متصفح لا يدعم الخيارات — نكمل بالطريقة العادية */ }
  }
  return viaImg();
}
function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    if (canvas.toBlob) {
      canvas.toBlob((blob) => {
        if (!blob) return reject(new Error('encode'));
        readFileDataUrl(blob).then((dataUrl) => resolve({ dataUrl: dataUrl, bytes: blob.size }), reject);
      }, 'image/jpeg', quality);
    } else {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      resolve({ dataUrl: dataUrl, bytes: Math.floor((dataUrl.length - dataUrl.indexOf(',') - 1) * 3 / 4) });
    }
  });
}
async function compressPhoto(file) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('type');
  if (file.size <= MAX_PHOTO_BYTES) return readFileDataUrl(file);
  const loaded = await loadPhotoImage(file);
  try {
    if (!loaded.width || !loaded.height) throw new Error('decode');
    let scale = Math.min(1, PHOTO_MAX_DIMENSION / Math.max(loaded.width, loaded.height));
    const qualities = [0.85, 0.8, 0.75, 0.7, 0.62, 0.55];
    let last = null;
    for (;;) {
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(loaded.width * scale));
      canvas.height = Math.max(1, Math.round(loaded.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(loaded.source, 0, 0, canvas.width, canvas.height);
      for (const q of qualities) {
        last = await canvasToJpeg(canvas, q);
        if (last.bytes <= PHOTO_TARGET_BYTES) return last.dataUrl;
      }
      if (Math.max(canvas.width, canvas.height) <= 800) break;
      scale *= 0.8;
    }
    if (last && last.bytes <= MAX_PHOTO_BYTES) return last.dataUrl;
    throw new Error('too-big');
  } finally { loaded.close(); }
}

let editImages = [], editKeepImages = [];
window.editAd = async (id) => {
  const { listing: l } = await api('/api/listings/' + id);
  editImages = []; editKeepImages = [...(l.images || [])];
  app.innerHTML = `<div class="panel"><h2>✏️ تعديل إعلانك</h2>
    <label for="et">العنوان</label><input id="et" value="${esc(l.title)}">
    <label for="ecity">المدينة</label><select id="ecity">${meta.cities.map(c => `<option ${c === l.city ? 'selected' : ''}>${c}</option>`).join('')}</select>
    <label for="eprice">${catUi(l.category).editPrice}</label><input id="eprice" type="number" min="1" value="${l.price}">
    ${catUi(l.category).noSuggestion ? '' : '<div class="meta">لو خفّضت السعر سننبّه من وضع إعلانك في المفضلة أو بحثه المحفوظ 📉</div>'}
    <div id="suggestionBox" class="steps"></div>
    <div id="especs">${specInputsHtml(l.category, l.specs || {}, 'espec_')}</div>
    <label for="ed">${catUi(l.category).descLabel}</label><textarea id="ed" rows="4" placeholder="${catUi(l.category).descPh}">${esc(l.description)}</textarea>
    <label>الصور الحالية</label><div class="previews">${editKeepImages.map(src => `<img src="${esc(src)}">`).join('') || '<span class="meta">لا صور</span>'}</div>
    <label>استبدال الصور بصور جديدة (اختياري، عدد مفتوح — الصور الكبيرة تُصغّر تلقائيًا قبل الرفع)</label>
    <input type="file" aria-label="استبدال صور الإعلان بصور جديدة" accept="image/png,image/jpeg,image/webp,image/gif" multiple onchange="pickEditPhotos(this)">
    <div id="epreviews" class="previews"></div>
    <div id="m"></div>
    <button id="submitEditBtn" class="btn" onclick="submitEdit('${l.id}','${l.category}')">حفظ التعديلات</button>
    <button class="btn gray" onclick="detail('${l.id}')">إلغاء</button></div>`;
  loadSuggestion(l.category, l.city, (l.specs && l.specs.brand) || '', l.id, 'suggestionBox');
};
window.pickEditPhotos = async (input) => {
  const files = [...input.files];
  const seq = ++editPhotoSeq;
  editImages = new Array(files.length);
  $('#epreviews').innerHTML = '';
  readingEditPhotos = files.length;
  const btn = $('#submitEditBtn');
  if (btn && readingEditPhotos) { btn.disabled = true; btn.textContent = 'جاري تصغير وتجهيز الصور...'; }
  for (let i = 0; i < files.length; i++) {
    try {
      const dataUrl = await compressPhoto(files[i]);
      if (seq !== editPhotoSeq) return;
      editImages[i] = dataUrl;
      const box = $('#epreviews'); if (box) box.innerHTML += `<img src="${dataUrl}" alt="معاينة صورة الإعلان">`;
    } catch (e) {
      if (seq !== editPhotoSeq) return;
      editImages[i] = null;
      alert('تعذّر تجهيز الصورة ' + files[i].name + ' — جرّب صورة ثانية');
    }
    readingEditPhotos--;
  }
  const b = $('#submitEditBtn');
  if (b) { b.disabled = false; b.textContent = 'حفظ التعديلات'; }
};
window.submitEdit = async (id, category) => {
  if (readingEditPhotos) return;
  try { const body = { title: $('#et').value, city: $('#ecity').value, price: $('#eprice').value,
      description: $('#ed').value, specs: collectSpecs(category, 'espec_') };
    const newImages = editImages.filter(Boolean);
    if (newImages.length) body.images = newImages;
    const d = await api('/api/listings/' + id, { method: 'PATCH', body: JSON.stringify(body) });
    alert('✅ تم حفظ التعديلات' + (d.priceDropNotified ? ' ونبّهنا ' + d.priceDropNotified + ' مهتم بانخفاض السعر 📉' : '') + '.');
    detail(id);
  } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.sellerPage = async (sellerId) => {
  const d = await api('/api/sellers/' + sellerId);
  const s = d.seller;
  const mine = me && me.id === s.id;
  const firstListing = d.listings && d.listings.length ? d.listings[0] : null;
  app.innerHTML = `<div class="panel seller-panel">
    <button type="button" class="back-btn" aria-label="رجوع" onclick="show('home')"><span class="back-arrow" aria-hidden="true">→</span><span>رجوع</span></button>
    <div class="seller-hero">
      <div class="seller-avatar big">${avatarInner(s.name, s.logo || s.sellerLogo)}</div>
      <h2>${esc(s.name)} ${s.verified ? '<span class="vbadge">✔ بائع موثق</span>' : ''} ${s.textOnlyContact ? textOnlyBadgeHtml : ''} ${s.storeBadge && s.store ? `<span class="sbadge">${esc(s.store.logo)} ${esc(s.store.name)}</span>` : ''}</h2>
      <div>${starsVisual(s.ratingAvg, s.ratingCount)}</div>
      <div class="meta">👥 ${s.followersCount || 0} متابِع • صفقات مكتملة كبائع: ${s.completedDeals}${s.memberSince ? ' • عضو منذ ' + new Date(s.memberSince).toLocaleDateString('ar-SA') : ''}</div>
      ${s.store ? `<div class="steps"><b>${esc(s.store.logo)} ${esc(s.store.name)}</b>${s.storeBadge ? ' — متجر موثق بالاشتراك' : ''}<br>${esc(s.store.description || '')}</div>` : ''}
      <div class="seller-hero-actions">${mine ? '<span class="meta">هذه صفحتك</span>' : followBtnHtml(s.id, !!s.isFollowing, s.followersCount || 0)}
      ${!mine && firstListing ? `<button type="button" class="btn small" onclick="startChat('${firstListing.id}')">✉️ محادثة</button>` : ''}${!mine ? phoneButtonsHtml(s.sellerPhone, s.textOnlyContact) : ''}</div>
    </div>
    <h3>إعلاناته النشطة</h3>
    ${d.listings.length ? `<div class="listing-list">${d.listings.map(l => card(l)).join('')}</div>` : '<div class="empty">لا إعلانات نشطة</div>'}
    <h3>آراء المشترين</h3>
    ${d.ratings.length ? d.ratings.map(r => `<div class="order">${'⭐'.repeat(r.stars)} <b>${esc(r.raterName)}</b> — ${esc(r.listingTitle)}<br>${esc(r.comment || '')}</div>`).join('') : '<div class="empty">لا تقييمات بعد</div>'}
  </div>`;
};

// ---- المحادثات ----
window.startChat = async (listingId) => {
  if (!me) return needLogin();
  try { const d = await api('/api/conversations', { method: 'POST', body: JSON.stringify({ listingId }) });
    openChat(d.conversation.id);
  } catch (e) { alert(e.message); }
};
async function chats() {
  if (!me) return needLogin();
  const d = await api('/api/my/conversations');
  if (!d.conversations.length) { app.innerHTML = '<div class="empty">لا محادثات بعد ✉️<br>افتح أي إعلان واضغط «راسل البائع».</div>'; return; }
  app.innerHTML = d.conversations.map(c => `<div class="order clickable" onclick="openChat('${c.id}')">
    <b>${esc(c.icon || '📦')} ${esc(c.listingTitle)}</b> ${c.unread ? `<span class="pill">${c.unread} جديد</span>` : ''}<br>
    مع: ${esc(c.otherName)}<br><span class="meta">${esc(c.lastMessage || 'ابدأ المحادثة')}</span></div>`).join('');
}
window.openChat = async (id) => {
  pendingChatImages = [];
  const d = await api('/api/conversations/' + id);
  const c = d.conversation;
  app.innerHTML = `<div class="panel">
    <button class="btn gray small" onclick="show('chats')">→ محادثاتي</button>
    <h3>${esc(c.icon || '📦')} ${esc(c.listingTitle)} — مع ${esc(c.otherName)}</h3>
    <div class="msg ok">🛡️ اتفقوا هنا براحتكم، لكن الدفع الآمن يكون فقط داخل نظام الضمان في التطبيق — لا تحوّل فلوس خارج التطبيق أبدًا.</div>
    <div class="chat-box">${d.messages.length ? d.messages.map((m, mi) => `<div class="bubble ${m.fromId === me.id ? 'mine' : ''}">${m.images && m.images.length ? `<div class="chat-images">${m.images.map((src, i) => `<img class="zoomable" src="${esc(src)}" alt="صورة مرسلة في المحادثة" title="اضغط لتكبير الصورة" draggable="false" oncontextmenu="return false" onclick="openImageSet('${registerImages(m.images, 'صورة من المحادثة', 'chat-' + c.id + '-' + mi)}',${i},event)">`).join('')}</div>` : ''}${esc(m.text)}<div class="meta">${new Date(m.at).toLocaleString('ar-SA')}</div></div>`).join('') : '<div class="empty">لا رسائل بعد — قل مرحبًا 👋</div>'}</div>
    <label class="chat-photo-label" for="chatPhotos">📷 أرفق صورًا (حتى 3، كل صورة 2MB)</label>
    <input id="chatPhotos" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple onchange="pickChatPhotos(this)">
    <div id="chatPreviews" class="previews"></div>
    <div class="row"><input id="chatText" aria-label="اكتب رسالتك" placeholder="اكتب رسالتك..." onkeydown="if(event.key==='Enter')sendChat('${c.id}')">
    <button id="sendChatBtn" class="btn" style="margin:0" onclick="sendChat('${c.id}')">إرسال</button></div>
  </div>`;
  refreshBadges();
};
window.pickChatPhotos = (input) => {
  const files = [...input.files].slice(0, 3).filter(f => {
    if (f.size > 2 * 1024 * 1024) { alert('الصورة ' + f.name + ' أكبر من 2MB ولن تُرفع'); return false; } return true;
  });
  pendingChatImages = new Array(files.length);
  $('#chatPreviews').innerHTML = '';
  readingChatPhotos = files.length;
  const btn = $('#sendChatBtn'); if (btn && readingChatPhotos) { btn.disabled = true; btn.textContent = 'جاري تجهيز الصور...'; }
  files.forEach((f, i) => {
    const reader = new FileReader();
    reader.onload = () => { pendingChatImages[i] = reader.result; $('#chatPreviews').innerHTML += `<img src="${reader.result}" alt="معاينة صورة">`;
      readingChatPhotos--; const b = $('#sendChatBtn'); if (b && !readingChatPhotos && !sendingChat) { b.disabled = false; b.textContent = 'إرسال'; } };
    reader.onerror = () => { pendingChatImages[i] = null; readingChatPhotos--;
      const b = $('#sendChatBtn'); if (b && !readingChatPhotos && !sendingChat) { b.disabled = false; b.textContent = 'إرسال'; } };
    reader.readAsDataURL(f);
  });
};
window.sendChat = async (id) => {
  if (sendingChat || readingChatPhotos) return;
  const text = $('#chatText').value.trim();
  if (!text && !pendingChatImages.length) return;
  sendingChat = true;
  const btn = $('#sendChatBtn'); if (btn) { btn.disabled = true; btn.textContent = 'جاري الإرسال...'; }
  try { await api(`/api/conversations/${id}/messages`, { method: 'POST', body: JSON.stringify({ text, images: pendingChatImages.filter(Boolean) }) }); pendingChatImages = []; await openChat(id); }
  catch (e) { alert(e.message); }
  finally { sendingChat = false; const b = $('#sendChatBtn'); if (b) { b.disabled = false; b.textContent = 'إرسال'; } }
};

// ---- عروض السعر ----
async function offers() {
  if (!me) return needLogin();
  const d = await api('/api/my/offers');
  if (!d.offers.length) { app.innerHTML = '<div class="empty">لا عروض بعد 💬<br>قدّم عرض سعر من صفحة أي إعلان.</div>'; return; }
  app.innerHTML = d.offers.map(o => `<div class="order">
    <b>${esc(o.icon || '📦')} ${esc(o.listingTitle)}</b> <span class="badge b-held">${OFFER_STATUS[o.status]}</span><br>
    ${o.role === 'buyer' ? 'عرضك على البائع ' + esc(o.sellerName) : 'عرض من ' + esc(o.buyerName)} •
    السعر المعلن: ${money(o.listPrice)} • مبلغ العرض: <b>${money(o.amount)}</b><br>
    ${isCarDeposit(o) ? '🚗 عربون سيارة: معاينة وفحص ونقل ملكية خارج التطبيق — لا شحن داخل التطبيق<br>' : 'اختيار الشحن: <b>' + shippingMethodLabel(o) + '</b>' + (shippingMethodOf(o) === 'platform' ? ' (+' + money(meta.shippingFee) + ')' : ' — بدون رسوم شحن في التطبيق') + '<br>'}
    ${isCarDeposit(o)
      ? (o.role === 'seller'
        ? '🧾 قبل القبول: سعر البيعة <b>' + money(o.amount) + '</b> − عربون/عمولة المنصة ' + pctText(meta.carDepositRate) + '% بحد أدنى ' + money(meta.carDepositMin == null ? 200 : meta.carDepositMin) + ' وبحد أقصى ' + money(meta.carDepositCap == null ? 5000 : meta.carDepositCap) + ' <b>' + money(o.depositAmount == null ? carDepositFor(o.amount) : o.depositAmount) + '</b> = باقي السعر لك خارج التطبيق <b>' + money(o.sellerNet == null ? o.amount - carDepositFor(o.amount) : o.sellerNet) + '</b>'
        : '🧾 عربونك المحجوز عند القبول: ' + pctText(meta.carDepositRate) + '% بحد أدنى ' + money(meta.carDepositMin == null ? 200 : meta.carDepositMin) + ' وبحد أقصى ' + money(meta.carDepositCap == null ? 5000 : meta.carDepositCap) + ' من عرضك = <b>' + money(o.depositAmount == null ? carDepositFor(o.amount) : o.depositAmount) + '</b>، وباقي السعر <b>' + money(o.amount - (o.depositAmount == null ? carDepositFor(o.amount) : o.depositAmount)) + '</b> للبائع خارج التطبيق بعد المعاينة')
      : o.role === 'seller'
      ? '🧾 قبل القبول: سعر البيعة <b>' + money(o.amount) + '</b> − عمولة المنصة <b>' + money(o.commission == null ? commissionFor(o.amount) : o.commission) + '</b> = صافيك <b>' + money(o.sellerNet == null ? o.amount - commissionFor(o.amount) : o.sellerNet) + '</b> (قبل أي رسوم شحن منصة)'
      : '🧾 إجمالي المشتري: سعر السلعة <b>' + money(o.amount) + '</b> + الشحن <b>' + money(o.shippingFee || 0) + '</b> + رسوم الحماية والدفع <b>' + money(o.protectionFee == null ? protectionFeeFor(o.amount) : o.protectionFee) + '</b> = <b>' + money(o.buyerTotal == null ? o.amount + (o.shippingFee || 0) + protectionFeeFor(o.amount) : o.buyerTotal) + '</b>'}
    ${o.role === 'seller' && o.status === 'pending' ? `<div>
      <button class="btn small" onclick="offerAct('${o.id}','accept')">${isCarDeposit(o) ? '✅ قبول — يُحجز عربون المشتري 2% بحد أدنى 200 وبحد أقصى 5,000 ر.س' : '✅ قبول — يبدأ الضمان بسعر العرض'}</button>
      <button class="btn red small" onclick="offerAct('${o.id}','reject')">❌ رفض</button></div>` : ''}
  </div>`).join('');
}
window.offerAct = async (id, action) => {
  try { const d = await api(`/api/offers/${id}/${action}`, { method: 'POST', body: '{}' });
    if (action === 'accept') alert(d.order && isCarDeposit(d.order) ? '✅ قبلت العرض وحُجز عربون السيارة عند المنصة. تابع من «صفقاتي» وأكّد «تمت البيعة» بعد إتمامها.' : '✅ قبلت العرض وبدأ الضمان: المبلغ محجوز عند المنصة. تابع من «صفقاتي».');
    offers(); refreshBadges();
  } catch (e) { alert(e.message); }
};

// ---- الإشعارات ----
async function notifications() {
  if (!me) return needLogin();
  const d = await api('/api/my/notifications');
  app.innerHTML = (d.notifications.length
    ? d.notifications.map(n => `<div class="order">${n.read ? '' : '🔵 '}${esc(n.text)}<div class="meta">${new Date(n.at).toLocaleString('ar-SA')}</div></div>`).join('')
    : '<div class="empty">لا إشعارات بعد 🔔</div>');
  if (d.unread) { await api('/api/my/notifications/read', { method: 'POST', body: '{}' }); refreshBadges(); }
}

// ---- نشر إعلان ----
function post() {
  if (!me) return needLogin();
  pendingImages = [];
  // ابدأ بالقسم الذي اختاره المستخدم من بلاطات الأقسام (مثلًا وظائف) بدل الرجوع دائمًا للسيارات
  const initialCat = meta.categories.some(c => c.id === postCat) ? postCat
    : (meta.categories.some(c => c.id === activeCat) ? activeCat : 'cars');
  app.innerHTML = `<div class="panel post-panel"><div class="panel-kicker" id="postKicker">بيع بثقة، والمشتري يدفع بالضمان</div><h2 id="postTitle">➕ انشر إعلانك مجانًا</h2>
    <div class="step-head"><span>1</span> <span id="step1Head">وش تبيع؟</span></div>
    <label for="t">العنوان</label><input id="t" placeholder="مثال: آيفون 14 نظيف">
    <label for="c">القسم</label><select id="c" onchange="postCatChanged()" oninput="postCatChanged()">${meta.categories.map(c => `<option value="${c.id}"${c.id === initialCat ? ' selected' : ''}>${esc(c.icon || '📦')} ${c.name}</option>`).join('')}</select>
    <label for="city">المدينة</label><select id="city" onchange="postSuggestion()">${meta.cities.map(c => `<option>${c}</option>`).join('')}</select>
    <div id="postSpecs">${specInputsHtml(initialCat)}</div>
    <div id="suggestionBox" class="steps"></div>
    <div class="step-head"><span>2</span> <span id="step2Head">السعر والوصف</span></div>
    <div class="meta">💬 انشر بسعرك، والناس تزايد/تسوم في التعليقات — والشراء أو قبول العرض يتم بالضمان داخل التطبيق.</div>
    <label id="priceLabel" for="price">السعر (ريال)</label><input id="price" type="number" min="1">
    <label id="descLabel" for="d">الوصف</label><textarea id="d" rows="4" placeholder="اكتب حالة السلعة ومواصفاتها بصدق"></textarea>
    <div class="step-head"><span>3</span> <span id="step3Head">الصور — عدد مفتوح</span></div>
    <label id="photosLabel" for="photos">صور الإعلان (عدد مفتوح — الصور الكبيرة تُصغّر تلقائيًا قبل الرفع، صوّر من كل الزوايا)</label>
    <input id="photos" type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple onchange="pickPhotos(this)">
    <div id="previews" class="previews"></div>
    <div id="m"></div><button id="submitPostBtn" class="btn btn-big" onclick="submitPost()">نشر الإعلان الآن</button></div>`;
  postCatChanged();
}
const CAT_POST_NOTICES = {
  cosmetics: '<div class="meta">💄 تنبيه سلامة: انشر المنتجات الأصلية فقط، واذكر تاريخ الانتهاء إن وجد — المنتجات المقلدة قد تضر البشرة وتُحذف.</div>',
  watches: '<div class="meta">⌚ اذكر في الوصف هل توجد فاتورة أو شهادة أصالة/ضمان — ترفع ثقة المشتري وسعرك.</div>',
  gaming: '<div class="meta">🎮 تنبيه أمان: لا تكتب كلمة مرور أي حساب في الإعلان أو المحادثة قبل بدء الضمان.</div>',
  realestate: '<div class="meta">🏠 العقارات للإعلانات والتواصل فقط حاليًا — لا عربون ولا عمولة ولا ضمان عليها داخل المنصة حتى ترتيب ترخيص الوساطة العقارية. اذكر في الوصف هل العقار للبيع أو للإيجار ومدة الإيجار إن وجدت.</div>',
  services: '<div class="meta">🛠️ الخدمات بسعر ثابت يناسب نطاق العمل. الضمان ينطبق على خدمتك: يُحجز مبلغها عند المنصة ويصلك بعد إتمامها وتأكيد العميل، وتُخصم عمولة المنصة قبل التحويل.</div>',
  jobs: '<div class="meta">💼 الوظائف للإعلانات والتواصل فقط — لا دفع ضمان ولا عروض سعر عليها، والمبلغ هنا هو الراتب/المقابل المعلن.</div>',
};
window.postCatChanged = () => { const catEl = $('#c'); if (!catEl) return; const cat = catEl.value; const ui = catUi(cat); const jobs = cat === 'jobs';
  postCat = cat;
  const setText = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
  setText('postKicker', ui.kicker || 'بيع بثقة، والمشتري يدفع بالضمان');
  setText('postTitle', ui.postTitle || '➕ انشر إعلانك مجانًا');
  setText('step1Head', ui.step1);
  setText('step2Head', ui.step2);
  setText('step3Head', jobs ? 'الصور — اختيارية' : 'الصور — عدد مفتوح');
  setText('priceLabel', ui.price);
  setText('descLabel', ui.descLabel);
  setText('photosLabel', jobs ? 'صور اختيارية (شعار الشركة أو مقر العمل، عدد مفتوح — الصور الكبيرة تُصغّر تلقائيًا قبل الرفع)' : 'صور الإعلان (عدد مفتوح — الصور الكبيرة تُصغّر تلقائيًا قبل الرفع، صوّر من كل الزوايا)');
  const title = document.getElementById('t');
  if (title) title.placeholder = ui.titlePh;
  const desc = document.getElementById('d');
  if (desc) desc.placeholder = ui.descPh;
  const submitBtn = document.getElementById('submitPostBtn');
  if (submitBtn && !submittingPost && !readingPostPhotos) submitBtn.textContent = ui.submit || 'نشر الإعلان الآن';
  const box = document.getElementById('suggestionBox');
  if (box && ui.noSuggestion) { box.style.display = 'none'; box.innerHTML = ''; }
  // المواصفات واقتراح السعر بعد تحديث التسميات، وأي خطأ فيهما لا يمنع تحديث الواجهة
  try { const specs = $('#postSpecs'); if (specs) specs.innerHTML = specInputsHtml(cat) + (CAT_POST_NOTICES[cat] || ''); } catch (e) {}
  try { postSuggestion(); } catch (e) {} };
window.postSuggestion = () => {
  loadSuggestion($('#c').value, $('#city').value, specValue('spec_', 'brand'), '', 'suggestionBox'); };
const submitPostLabel = () => { const c = document.getElementById('c'); return (c && catUi(c.value).submit) || 'نشر الإعلان الآن'; };
window.pickPhotos = async (input) => {
  const files = [...input.files];
  const seq = ++postPhotoSeq;
  pendingImages = new Array(files.length);
  $('#previews').innerHTML = '';
  readingPostPhotos = files.length;
  const btn = $('#submitPostBtn'); if (btn && readingPostPhotos) { btn.disabled = true; btn.textContent = 'جاري تصغير وتجهيز الصور...'; }
  for (let i = 0; i < files.length; i++) {
    try {
      const dataUrl = await compressPhoto(files[i]);
      if (seq !== postPhotoSeq) return;
      pendingImages[i] = dataUrl;
      const box = $('#previews'); if (box) box.innerHTML += `<img src="${dataUrl}" alt="معاينة صورة الإعلان">`;
    } catch (e) {
      if (seq !== postPhotoSeq) return;
      pendingImages[i] = null;
      alert('تعذّر تجهيز الصورة ' + files[i].name + ' — جرّب صورة ثانية');
    }
    readingPostPhotos--;
  }
  const b = $('#submitPostBtn');
  if (b && !submittingPost) { b.disabled = false; b.textContent = submitPostLabel(); }
};
window.submitPost = async () => {
  if (submittingPost || readingPostPhotos) return;
  submittingPost = true;
  const btn = $('#submitPostBtn');
  if (btn) { btn.disabled = true; btn.textContent = '⏳ جاري نشر إعلانك...'; }
  try { const d = await api('/api/listings', { method: 'POST', body: JSON.stringify({ title: $('#t').value, category: $('#c').value, city: $('#city').value, price: $('#price').value, description: $('#d').value, images: pendingImages.filter(Boolean), type: 'fixed', specs: collectSpecs($('#c').value), publishMode: 'now' }) });
    alert(d.listing.status === 'pending_review' ? '⏳ وصل إعلانك وهو بانتظار مراجعة الإدارة قبل ظهوره.' : '✅ تم نشر إعلانك الآن'); show('my');
  } catch (e) { if ($('#m')) $('#m').innerHTML = msg(e.message, false); }
  finally { submittingPost = false; const b = $('#submitPostBtn'); if (b) { b.disabled = false; b.textContent = submitPostLabel(); } }
};

async function listView(path, emptyText, withFeature) {
  if (!me) return needLogin();
  const d = await api(path);
  app.innerHTML = (path === '/api/my/listings' ? `<div class="row"><button class="btn blue small" onclick="exportCsv('listings')">⬇️ تصدير إعلاناتي CSV</button><button class="btn gray small" onclick="show('store')">⬆️ استيراد إعلانات CSV من متجري</button></div>` : '')
    + (d.listings.length ? `<div class="listing-list">${d.listings.map(l => card(l,
    withFeature && l.status === 'active' ? `<button class="btn blue small" onclick="event.stopPropagation();detail('${l.id}')">⭐ ميّز إعلانك — اختر باقة</button>` : '')).join('')}</div>`
    : `<div class="empty">${emptyText}</div>`);
}

// ---- الصفقات والتقييم ----
async function orders() {
  if (!me) return needLogin();
  const d = await api('/api/my/orders');
  if (!d.orders.length) { app.innerHTML = '<div class="empty">لا توجد صفقات بعد 🛡️<br>اشترِ أي إعلان بالضمان وستظهر صفقتك هنا.</div>'; return; }
  app.innerHTML = `<div class="row"><button class="btn blue small" onclick="exportCsv('orders')">⬇️ تصدير صفقاتي CSV</button></div>`
    + d.orders.map(o => `<div class="order">
    <div style="font-size:30px">${esc(o.icon || '📦')}</div>
    <b>${esc(o.listingTitle)}</b> <span class="badge b-${o.status}">${orderStatusLabel(o)}</span><br>
    ${o.role === 'buyer' ? 'أنت الشاري' : 'أنت البائع'} • الطرف الآخر: ${esc(o.role === 'buyer' ? o.sellerName : o.buyerName)}<br>
    ${isCarDeposit(o) ? '🚗 عربون سيارة — معاينة وفحص وباقي السعر ونقل الملكية خارج التطبيق' : 'اختيار الشحن: <b>' + shippingMethodLabel(o) + '</b>' + (shippingMethodOf(o) === 'agree' ? ' — تتفقان على من يتكفل بالشحن أو الاستلام، بدون رسوم شحن في التطبيق' : '')} • الدفع: ${o.paymentMethod === 'wallet' ? '👛 من محفظة الشاري' : '💳 مباشر بالمحاكاة'}<br>
    ${isCarDeposit(o) ? '' : 'حالة الشحن: <b>' + (SHIP_STATUS[o.shippingStatus] || o.shippingStatus) + '</b><br>'}
    ${isCarDeposit(o)
      ? '🧾 حساب عربون السيارة: سعر السيارة <b>' + money(o.amount) + '</b> × عربون ' + pctText(o.depositRate == null ? meta.carDepositRate : o.depositRate) + '% بحد أدنى ' + money(o.depositMin == null ? (meta.carDepositMin == null ? 200 : meta.carDepositMin) : o.depositMin) + ' وبحد أقصى ' + money(o.depositCap == null ? (meta.carDepositCap == null ? 5000 : meta.carDepositCap) : o.depositCap) + ' = المحجوز عند المنصة <b>' + money(o.depositAmount == null ? o.totalHeld : o.depositAmount) + '</b> (وهو عمولة المنصة عند إتمام البيعة)<br>🧾 باقي السعر للبائع خارج التطبيق: <b>' + money(o.sellerAmount == null ? o.amount - o.commission : o.sellerAmount) + '</b> — لا شحن ولا رسوم حماية على العربون'
        + (o.status === 'held' ? '<br>تأكيد «تمت البيعة»: المشتري ' + (o.buyerConfirmedSaleAt ? '✅ أكّد' : '⏳ لم يؤكد بعد') + ' • البائع ' + (o.sellerConfirmedSaleAt ? '✅ أكّد' : '⏳ لم يؤكد بعد') : '')
      : '🧾 حساب المشتري: سعر السلعة <b>' + money(o.amount) + '</b> + الشحن <b>' + money(o.shippingFee || 0) + '</b> + رسوم الحماية والدفع <b>' + money(o.protectionFee || 0) + '</b> (محاكاة، منفصلة لا تُخصم من البائع)' + (o.couponDiscount ? ' − خصم كوبون ' + esc(o.couponCode || '') + ' على الشحن ' + money(o.couponDiscount) : '') + ' = المحجوز <b>' + money(o.totalHeld) + '</b><br>'
        + '🧾 حساب البائع: سعر السلعة <b>' + money(o.amount) + '</b> − عمولة المنصة (' + commissionRuleText() + ') <b>' + money(o.commission) + '</b> = صافي البائع <b>' + money(o.sellerAmount == null ? o.amount - o.commission : o.sellerAmount) + '</b>' + (o.shippingFee ? ' + رسوم شحن المنصة ' + money(o.shippingFee) + ' = المحوَّل لمحفظته <b>' + money(o.sellerPayout) + '</b>' : '')}
    ${o.role === 'seller' && !isCarDeposit(o) ? '<br>🏦 بعد تأكيد المشتري الاستلام يصل صافي مبلغك إلى حسابك البنكي خلال 1 إلى 3 أيام عمل (بعد تفعيل الدفع الحقيقي؛ حاليًا الدفع محاكاة).' : ''}
    ${o.confirmDeadline && o.status === 'shipped' ? `<br>⏰ مهلة تأكيد الاستلام حتى: ${new Date(o.confirmDeadline).toLocaleString('ar-SA')}` : ''}
    ${isCarDeposit(o) && o.confirmDeadline && o.status === 'held' ? `<br>⏰ إن مرت 3 أيام من حجز العربون دون اعتراض أو نزاع (حتى: ${new Date(o.confirmDeadline).toLocaleString('ar-SA')}) أصبح العربون عمولة المنصة تلقائيًا.` : ''}
    ${o.disputeReason ? `<br>سبب النزاع: ${esc(o.disputeReason)}` : ''}
    ${o.status === 'disputed' ? `<div class="steps"><b>📎 أدلة النزاع وتعليقات الطرفين</b> — تراها الإدارة قبل الحسم.
      ${(o.disputeEvidence || []).length ? `<div class="previews">${o.disputeEvidence.map((e, i) => `<figure style="margin:0"><img class="zoomable" src="${esc(e.url)}" alt="دليل نزاع" title="اضغط لتكبير الصورة" draggable="false" oncontextmenu="return false" onclick="openImageSet('${registerImages(o.disputeEvidence.map(x => x.url), 'أدلة النزاع — ' + o.listingTitle, 'evidence-' + o.id)}',${i},event)"><figcaption class="meta">${e.role === 'buyer' ? 'الشاري' : 'البائع'}: ${esc(e.byName)} ${esc(e.note || '')}</figcaption></figure>`).join('')}</div>` : '<div class="meta">لا أدلة مرفوعة بعد.</div>'}
      ${(o.disputeComments || []).map(c => `<div class="bubble ${c.byId === me.id ? 'mine' : ''}"><b>${esc(c.byName)}</b> (${c.role === 'buyer' ? 'الشاري' : 'البائع'}): ${esc(c.text)}</div>`).join('')}
      <input type="file" id="evFiles_${o.id}" accept="image/png,image/jpeg,image/webp,image/gif" multiple>
      <div class="row"><input id="evNote_${o.id}" placeholder="ملاحظة على الدليل (اختياري)">
      <button class="btn blue small" style="margin:0" onclick="uploadEvidence('${o.id}')">📎 ارفع دليلًا</button></div>
      <div class="row"><input id="dcText_${o.id}" placeholder="تعليقك في النزاع للإدارة والطرف الآخر">
      <button class="btn small" style="margin:0" onclick="disputeComment('${o.id}')">💬 علّق</button></div></div>` : ''}
    <div>
    ${isCarDeposit(o) && o.status === 'held' && !(o.role === 'buyer' ? o.buyerConfirmedSaleAt : o.sellerConfirmedSaleAt) ? `<button class="btn small" onclick="orderAct('${o.id}','confirm-sale')">✅ تمت البيعة</button>` : ''}
    ${isCarDeposit(o) && o.role === 'buyer' && o.status === 'held' ? `<button class="btn gray small" onclick="if(confirm('انسحابك دون سبب يجعل العربون للبائع تعويضًا عن حجز السيارة. متابعة؟'))orderAct('${o.id}','withdraw')">↩️ انسحاب دون سبب — العربون للبائع</button>` : ''}
    ${isCarDeposit(o) && o.role === 'seller' && o.status === 'held' ? `<button class="btn gray small" onclick="if(confirm('انسحابك يعيد العربون للمشتري كاملًا. متابعة؟'))orderAct('${o.id}','seller-withdraw')">↩️ انسحاب البائع — العربون يرجع للمشتري</button>` : ''}
    ${!isCarDeposit(o) && o.role === 'seller' && o.status === 'held' && o.shippingStatus === 'pending' ? `<button class="btn blue small" onclick="orderAct('${o.id}','prepare')">📦 جهّزت الطلب</button>` : ''}
    ${!isCarDeposit(o) && o.role === 'seller' && o.status === 'held' ? `<button class="btn blue small" onclick="orderAct('${o.id}','ship')">🚚 أكد الشحن/التسليم</button>` : ''}
    ${o.role === 'seller' && o.status === 'shipped' && o.shippingStatus === 'shipped' ? `<button class="btn blue small" onclick="orderAct('${o.id}','transit')">🛣️ الطلب في الطريق</button>` : ''}
    ${o.role === 'seller' && o.status === 'shipped' && ['shipped', 'in_transit'].includes(o.shippingStatus) ? `<button class="btn blue small" onclick="orderAct('${o.id}','delivered')">📬 تم التسليم</button>` : ''}
    ${o.role === 'buyer' && o.status === 'shipped' ? `<button class="btn small" onclick="orderAct('${o.id}','confirm')">✅ استلمت — أكد الاستلام وحوّل للبائع</button>` : ''}
    ${o.role === 'buyer' && ['held', 'shipped'].includes(o.status) ? `<button class="btn red small" onclick="dispute('${o.id}')">⚠️ فتح نزاع</button>` : ''}
    ${!isCarDeposit(o) && o.role === 'buyer' && o.status === 'held' ? `<button class="btn gray small" onclick="orderAct('${o.id}','cancel')">↩️ إلغاء واسترداد</button>` : ''}
    </div>
    ${o.status === 'completed' ? (o.myRating
      ? `<div class="meta">تقييمك للطرف الآخر: ${'⭐'.repeat(o.myRating)}</div>`
      : `<div class="rate-box">قيّم ${o.role === 'buyer' ? 'البائع' : 'الشاري'}:
        ${[1, 2, 3, 4, 5].map(n => `<button class="star-btn" onclick="rateOrder('${o.id}',${n})">${'⭐'.repeat(n)}</button>`).join('')}
        </div>`) : ''}
    </div>`).join('');
}
window.uploadEvidence = async (id) => {
  const input = document.getElementById('evFiles_' + id);
  const files = [...(input ? input.files : [])].slice(0, 5);
  if (!files.length) return alert('اختر صورة دليل أولًا');
  const dataUrls = [];
  for (const f of files) {
    if (f.size > 2 * 1024 * 1024) return alert('الصورة ' + f.name + ' أكبر من 2MB');
    dataUrls.push(await new Promise(r => { const rd = new FileReader(); rd.onload = () => r(rd.result); rd.readAsDataURL(f); }));
  }
  try { await api(`/api/orders/${id}/dispute/evidence`, { method: 'POST', body: JSON.stringify({ files: dataUrls, note: document.getElementById('evNote_' + id).value }) });
    alert('📎 تم رفع الدليل وستراه الإدارة قبل حسم النزاع.'); orders();
  } catch (e) { alert(e.message); }
};
window.disputeComment = async (id) => {
  const text = document.getElementById('dcText_' + id).value.trim(); if (!text) return;
  try { await api(`/api/orders/${id}/dispute/comments`, { method: 'POST', body: JSON.stringify({ text }) }); orders(); }
  catch (e) { alert(e.message); }
};
window.rateOrder = async (id, starsN) => {
  const comment = prompt('تعليق قصير عن تجربتك (اختياري):') || '';
  try { await api(`/api/orders/${id}/rate`, { method: 'POST', body: JSON.stringify({ stars: starsN, comment }) });
    alert('⭐ شكرًا، تم تسجيل تقييمك.'); orders();
  } catch (e) { alert(e.message); }
};
window.orderAct = async (id, action) => {
  try { await api(`/api/orders/${id}/${action}`, { method: 'POST', body: '{}' }); orders(); refreshBadges(); }
  catch (e) { alert(e.message); }
};
window.dispute = async (id) => {
  const reason = prompt('اكتب سبب النزاع (مثال: لم تصلني السلعة / مختلفة عن الوصف / السيارة مخالفة للوصف):');
  if (reason == null) return;
  try { await api(`/api/orders/${id}/dispute`, { method: 'POST', body: JSON.stringify({ reason }) });
    alert('⚠️ تم فتح النزاع والمبلغ يبقى محجوزًا حتى تحسمه الإدارة.'); orders();
  } catch (e) { alert(e.message); }
};

window.exportCsv = async (kind) => {
  try { await downloadFile('/api/my/export/' + kind + '.csv', 'ghali-my-' + kind + '.csv'); }
  catch (e) { alert(e.message); }
};

// ---- المحفظة بالمحاكاة ----
const WTX = { topup: 'شحن تجريبي', hold_debit: 'حجز ضمان', refund_credit: 'استرداد للمحفظة', payout_credit: 'صافي بيع', bid_hold: 'حجز مزايدة', bid_release: 'إعادة حجز مزايدة', store_subscription: 'اشتراك متجر' };
async function wallet() {
  if (!me) return needLogin();
  const d = await api('/api/wallet');
  app.innerHTML = `<div class="panel"><h2>👛 محفظتي التجريبية</h2>
    <div class="msg err">⚠️ رصيد محاكاة للتجربة فقط — ليس فلوسًا حقيقية ولا يمكن سحبه.</div>
    <div class="stats"><div class="stat"><b>${money(d.balance)}</b>رصيدك الحالي</div></div>
    <div class="row"><input id="topupAmount" type="number" min="1" placeholder="مبلغ الشحن التجريبي">
    <button class="btn" style="margin:0" onclick="topup()">شحن بالمحاكاة</button></div>
    <h3>سجل حركات المحفظة</h3>
    ${d.transactions.length ? `<table><tr><th>النوع</th><th>المبلغ</th><th>الرصيد بعدها</th><th>ملاحظة</th></tr>
    ${d.transactions.map(t => `<tr><td>${WTX[t.type] || t.type}</td><td>${t.amount > 0 ? '+' : ''}${money(t.amount)}</td><td>${money(t.balanceAfter)}</td><td>${esc(t.note)}</td></tr>`).join('')}</table>`
    : '<div class="empty">لا حركات بعد — اشحن رصيدًا تجريبيًا وجرّب الشراء من المحفظة.</div>'}
  </div>`;
}
window.topup = async () => {
  try { const d = await api('/api/wallet/topup', { method: 'POST', body: JSON.stringify({ amount: $('#topupAmount').value }) });
    alert('👛 تم الشحن التجريبي. رصيدك الآن ' + money(d.balance) + ' (محاكاة).'); wallet();
  } catch (e) { alert(e.message); }
};

// ---- لوحة البائع ----
async function dashboard() {
  if (!me) return needLogin();
  const d = await api('/api/my/dashboard');
  app.innerHTML = `<h2>📊 لوحة البائع ${d.verified ? '<span class="vbadge">✔ موثق</span>' : ''} ${d.storeActive ? `<span class="sbadge">${esc(d.store.logo)} ${esc(d.store.name)}</span>` : ''}</h2>
  <div class="stats">
    <div class="stat"><b>${money(d.totalSales)}</b>مبيعات مكتملة</div>
    <div class="stat"><b>${money(d.commissionPaid)}</b>عمولات خُصمت منك</div>
    <div class="stat"><b>${money(d.netEarnings)}</b>صافي مستحقاتك</div>
    <div class="stat"><b>${money(d.pendingHeld)}</b>محجوز بانتظار الإتمام</div>
    <div class="stat"><b>${d.completedDeals}</b>صفقة مكتملة</div>
    <div class="stat"><b>${money(d.walletBalance)}</b>رصيد محفظتك التجريبية</div>
    <div class="stat"><b>${d.activeListings}</b>إعلان نشط</div>
    <div class="stat"><b>${d.totalViews}</b>مشاهدة لإعلاناتك</div>
    <div class="stat"><b>${stars(d.ratingAvg, d.ratingCount)}</b>تقييمك</div>
  </div>
  <div class="stats">
    <div class="stat"><b>${d.completionRate == null ? '—' : d.completionRate + '%'}</b>معدل إتمام الصفقات</div>
    <div class="stat"><b>${d.avgResponseMinutes == null ? '—' : d.avgResponseMinutes + ' دقيقة'}</b>متوسط زمن ردك على الرسائل (${d.responseSamples || 0} رد)</div>
    <div class="stat"><b>${d.bestCategory ? esc(catName(d.bestCategory.category)) : '—'}</b>أفضل قسم مبيعًا${d.bestCategory ? ' (' + money(d.bestCategory.sales) + ')' : ''}</div>
  </div>
  <h3>📈 مبيعاتك آخر 14 يومًا</h3>
  <div class="chart">${(d.last14Days || []).map(day => { const max = Math.max(1, ...(d.last14Days || []).map(x => x.sales));
    return `<div class="bar-wrap" title="${day.date}: ${money(day.sales)} (${day.orders} صفقة)"><div class="bar" style="height:${Math.max(3, day.sales / max * 100)}%"></div><span>${day.date.slice(5)}</span></div>`; }).join('')}</div>
  <h3>👁️ إعلاناتك الأكثر مشاهدة</h3>
  ${d.topListings.length ? `<div class="grid">${d.topListings.map(l => card(l)).join('')}</div>` : '<div class="empty">لا إعلانات بعد</div>'}`;
}

// ---- متجري والتوثيق ----
async function store() {
  if (!me) return needLogin();
  const d = await api('/api/me');
  const s = d.store || {};
  app.innerHTML = `<div class="panel"><h2>🏪 متجري</h2>
    ${d.storeActive ? `<div class="msg ok">✅ اشتراك متجرك فعّال حتى ${new Date(s.subscribedUntil).toLocaleDateString('ar-SA')} — شارة متجر موثق وحد إعلانات ${meta.storeListingLimit} بدل ${meta.freeListingLimit}.</div>`
      : `<div class="msg ok">اشتراك المتجر ${money(meta.storePricePerMonth)}/شهر بالمحاكاة من محفظتك التجريبية: شارة متجر موثق وحد إعلانات ${meta.storeListingLimit} بدل ${meta.freeListingLimit}.</div>`}
    <h3>🖼️ لوجو المعرض / صورتك</h3>
    <div class="logo-upload">
      <div class="seller-avatar big logo-preview">${avatarInner(d.name, d.logo)}</div>
      <div>
        <label for="logoFile">ارفع لوجو معرضك أو صورتك (PNG أو JPG أو WebP، حتى 2MB) — بيظهر في صفحتك وجنب إعلاناتك</label>
        <input id="logoFile" type="file" accept="image/png,image/jpeg,image/webp,image/gif" onchange="pickLogo(this)">
        ${d.logo ? '<button type="button" class="btn red small" onclick="removeLogo()">🗑️ حذف اللوجو</button>' : '<div class="meta">لسه ما رفعتش لوجو — بيظهر أول حرف من اسمك مكانه.</div>'}
      </div>
    </div>
    <h3>📞 رقم التواصل</h3>
    <label for="sellerPhone">رقم جوالك</label>
    <input id="sellerPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" placeholder="05xxxxxxxx" value="${esc(d.phone || '')}">
    <label class="phone-toggle" for="showPhone"><input id="showPhone" type="checkbox" ${d.showPhone ? 'checked' : ''}> إظهار رقمي في إعلاناتي</label>
    <label class="phone-toggle" for="textOnlyContact"><input id="textOnlyContact" type="checkbox" ${d.textOnlyContact ? 'checked' : ''}> 💬 أفضل التواصل الكتابي فقط (بدون مكالمات)</label>
    <div class="meta">لو فعّلتها، تظهر في إعلاناتك وصفحتك شارة «💬 تواصل كتابي فقط — بدون مكالمات»، ويختفي زر الاتصال الصوتي ويبقى واتساب والرسائل للكتابة.</div>
    <div class="meta">لو الإظهار مقفول، رقمك مش هيظهر لأي حد والتواصل يكون بالرسائل داخل «غالي» بس. ولو مفعّله، هيظهر في إعلاناتك وصفحتك زر اتصال وزر واتساب برقمك. سيب الخانة فاضية واحفظ عشان تحذف الرقم.</div>
    <div id="phoneMsg"></div>
    <button type="button" class="btn blue" onclick="savePhone()">حفظ رقم التواصل</button>
    <label for="storeName">اسم المتجر</label><input id="storeName" value="${esc(s.name || '')}" placeholder="مثال: متجر النخبة">
    <label for="storeLogo">شعار رمزي (إيموجي)</label><input id="storeLogo" value="${esc(s.logo || '🏪')}" maxlength="8">
    <label for="storeDesc">وصف المتجر</label><textarea id="storeDesc" rows="3">${esc(s.description || '')}</textarea>
    <div id="m"></div>
    <button class="btn blue" onclick="saveStore()">حفظ المتجر</button>
    <button class="btn" onclick="subscribeStore()">اشترك شهرًا بـ${money(meta.storePricePerMonth)} من محفظتي التجريبية</button>
    <hr><h3>✔ توثيق البائع</h3>
    ${d.verified ? '<div class="msg ok">حسابك موثق بالمحاكاة وتظهر شارة موثق على إعلاناتك.</div>'
      : d.verificationStatus === 'pending' ? '<div class="msg ok">طلب توثيقك قيد مراجعة الإدارة.</div>'
      : `<div class="meta">توثيق تجريبي بالمحاكاة — التوثيق الحقيقي يحتاج تحقق هوية رسمي (نفاذ/سجل تجاري).</div>
         <button class="btn gray" onclick="requestVerification()">اطلب التوثيق بالمحاكاة</button>`}
    <hr><h3>🏖️ وضع الإجازة</h3>
    ${d.vacation && d.vacation.active
      ? `<div class="msg err">أنت في إجازة: إعلاناتك لا تظهر في البحث ولا يمكن الشراء أو تقديم عروض عليها${d.vacation.until ? ' حتى ' + new Date(d.vacation.until).toLocaleString('ar-SA') : ''}.</div>
         <button class="btn" onclick="setVacation(false)">▶️ إنهاء الإجازة وإعادة إعلاناتي</button>`
      : `<label for="vacMsg">رسالة للزوار أثناء الإجازة</label><input id="vacMsg" placeholder="مثال: مسافر وأعود الأحد">
         <label for="vacDays">مدة الإجازة (أيام، اتركها فارغة لإجازة مفتوحة)</label><input id="vacDays" type="number" min="1">
         <button class="btn blue" onclick="setVacation(true)">🏖️ تفعيل وضع الإجازة</button>`}
    <hr><h3>⬆️ استيراد إعلانات جماعي CSV</h3>
    <div class="meta">العناوين: title,category,city,price,description — حتى 50 إعلانًا. عاين الأخطاء أولًا ثم أكّد.
    مثال:<br><code>title,category,city,price,description<br>جوال نظيف,electronics,الرياض,900,حالة ممتازة</code></div>
    <input type="file" id="csvFile" accept=".csv,text/csv" aria-label="ملف CSV">
    <textarea id="csvText" rows="5" aria-label="الصق محتوى CSV هنا" placeholder="أو الصق محتوى CSV هنا"></textarea>
    <div id="csvOut"></div>
    <div class="row"><button class="btn gray" style="margin:0" onclick="importCsv(true)">👁️ معاينة الأخطاء</button>
    <button class="btn" style="margin:0" onclick="importCsv(false)">✅ تأكيد الاستيراد</button></div>
    <div class="row"><button class="btn blue small" onclick="exportCsv('listings')">⬇️ تصدير إعلاناتي CSV</button>
    <button class="btn blue small" onclick="exportCsv('orders')">⬇️ تصدير صفقاتي CSV</button></div>
  </div>`;
}
window.setVacation = async (active) => {
  try { const d = await api('/api/my/vacation', { method: 'POST', body: JSON.stringify({ active,
      message: ($('#vacMsg') || {}).value || '', days: ($('#vacDays') || {}).value || '' }) });
    alert(d.note); store();
  } catch (e) { alert(e.message); }
};
window.importCsv = async (dryRun) => {
  let csv = $('#csvText').value;
  const file = $('#csvFile').files[0];
  if (file) csv = await file.text();
  if (!csv.trim()) return alert('اختر ملف CSV أو الصق محتواه أولًا');
  try { const d = await api('/api/my/listings/import', { method: 'POST', body: JSON.stringify({ csv, dryRun }) });
    $('#csvOut').innerHTML = dryRun
      ? `<div class="msg ${d.errors.length ? 'err' : 'ok'}">معاينة: ${d.valid} إعلان صالح من ${d.total}${d.errors.length ? '<br>' + d.errors.map(e => 'صف ' + e.row + ': ' + esc(e.error)).join('<br>') : ' — لا أخطاء ✅'}</div>`
      : `<div class="msg ok">✅ استُورد ${d.created} إعلانًا${d.errors.length ? ' مع تخطي ' + d.errors.length + ' صف فيه خطأ' : ''}.</div>`;
    if (!dryRun && d.created) setTimeout(() => show('my'), 1200);
  } catch (e) { $('#csvOut').innerHTML = msg(e.message, false); }
};
window.pickLogo = (input) => {
  const f = input.files && input.files[0];
  if (!f) return;
  if (f.size > 2 * 1024 * 1024) { alert('الصورة أكبر من 2MB — اختر صورة أصغر'); input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const d = await api('/api/me/logo', { method: 'POST', body: JSON.stringify({ image: reader.result }) });
      if (me) me.logo = d.logo;
      alert('🖼️ تم رفع لوجو معرضك ويظهر دلوقتي في صفحتك وجنب إعلاناتك.');
      store();
    } catch (e) { alert(e.message); }
  };
  reader.readAsDataURL(f);
};
window.removeLogo = async () => {
  if (!confirm('حذف اللوجو؟ هيظهر أول حرف من اسمك مكانه.')) return;
  try {
    await api('/api/me/logo', { method: 'DELETE' });
    if (me) me.logo = null;
    alert('تم حذف اللوجو.');
    store();
  } catch (e) { alert(e.message); }
};
window.savePhone = async () => {
  const phoneEl = document.getElementById('sellerPhone');
  const showEl = document.getElementById('showPhone');
  const textOnlyEl = document.getElementById('textOnlyContact');
  try {
    const d = await api('/api/me/phone', { method: 'POST', body: JSON.stringify({
      phone: phoneEl ? phoneEl.value.trim() : '', showPhone: !!(showEl && showEl.checked), textOnlyContact: !!(textOnlyEl && textOnlyEl.checked) }) });
    if (me) { me.phone = d.phone; me.showPhone = d.showPhone; me.textOnlyContact = d.textOnlyContact; }
    alert(d.phone ? (d.showPhone ? '📞 تم الحفظ — رقمك ظاهر دلوقتي في إعلاناتك وصفحتك.' : '📞 تم الحفظ — رقمك مخفي ومش هيظهر لأي حد.') : 'تم حذف رقم التواصل.');
    store();
  } catch (e) { const box = document.getElementById('phoneMsg'); if (box) box.innerHTML = msg(e.message, false); else alert(e.message); }
};
window.saveStore = async () => {
  try { await api('/api/my/store', { method: 'POST', body: JSON.stringify({ name: $('#storeName').value, logo: $('#storeLogo').value, description: $('#storeDesc').value }) });
    alert('🏪 تم حفظ متجرك.'); store();
  } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.subscribeStore = async () => {
  try { await api('/api/my/store', { method: 'POST', body: JSON.stringify({ name: $('#storeName').value, logo: $('#storeLogo').value, description: $('#storeDesc').value }) });
    const d = await api('/api/my/store/subscribe', { method: 'POST', body: JSON.stringify({ months: 1 }) });
    alert('🏪 فعّلت اشتراك متجرك بالمحاكاة. رصيد محفظتك الآن ' + money(d.balance) + '.'); store();
  } catch (e) { $('#m').innerHTML = msg(e.message, false); }
};
window.requestVerification = async () => {
  try { await api('/api/verification/request', { method: 'POST', body: '{}' });
    alert('✔ وصل طلب توثيقك للإدارة (محاكاة).'); store();
  } catch (e) { alert(e.message); }
};

// ---- خدمات النقل: سطحات ونقل عفش وحيوانات ونقل عام ----
let transportFilters = { type: '', city: '' };
const TRANSPORT_STATUS = { pending: '⏳ بانتظار رد مقدم النقل', accepted: '✅ مقبول', declined: '❌ مرفوض' };
const transportTypes = () => meta.transportTypes && meta.transportTypes.length ? meta.transportTypes
  : [{ id: 'car_carrier', name: 'سطحة نقل سيارات', icon: '🚛' }, { id: 'furniture', name: 'سيارة نقل عفش', icon: '🚚' },
     { id: 'animals', name: 'نقل حيوانات', icon: '🐾' }, { id: 'general', name: 'نقل عام', icon: '📦' }];
const transportCommissionRate = () => meta.transportCommissionRate == null ? 0 : meta.transportCommissionRate;
const transportCommissionPct = () => pctText(transportCommissionRate());
const transportCommissionLabel = () => transportCommissionRate() > 0
  ? 'عمولة المنصة ' + transportCommissionPct() + '%'
  : 'خدمات النقل مجانًا في البداية — عمولة المنصة 0%';
const transportCityOptions = (selected, allLabel) =>
  (allLabel ? '<option value="">' + esc(allLabel) + '</option>' : '')
  + meta.cities.map(c => '<option' + (selected === c ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
const transportProviderCard = (p) => {
  const mine = me && me.id === p.userId;
  return '<article class="transport-card">'
    + '<div class="transport-card-head"><div class="transport-icon" aria-hidden="true">' + esc(p.icon || '🚛') + '</div>'
    + '<div><h3>' + esc(p.name) + '</h3><div class="meta"><b>' + esc(p.typeLabel) + '</b> • 📍 ' + esc(p.city) + '</div></div></div>'
    + (p.description ? '<p class="transport-desc">' + esc(p.description) + '</p>' : '')
    + '<div class="transport-actions">' + phoneButtonsHtml(p.phone)
    + (mine ? '<span class="meta">هذا حسابك — عدّل خدمتك من النموذج تحت</span>'
      : '<button type="button" class="btn small blue" onclick="toggleTransportRequest(\'' + p.id + '\')">🚛 اطلب النقل</button>')
    + '</div>'
    + (mine ? '' : '<div id="transportForm-' + p.id + '" class="transport-request-form" style="display:none">'
      + '<label for="trFrom-' + p.id + '">من مدينة</label><select id="trFrom-' + p.id + '">' + transportCityOptions(p.city) + '</select>'
      + '<label for="trTo-' + p.id + '">إلى مدينة</label><select id="trTo-' + p.id + '">' + transportCityOptions(p.city) + '</select>'
      + '<label for="trWhat-' + p.id + '">وش تبي تنقل؟</label><input id="trWhat-' + p.id + '" maxlength="200" placeholder="مثال: سيارة كامري / عفش شقة غرفتين / حصان">'
      + '<label for="trNotes-' + p.id + '">ملاحظات (اختياري)</label><textarea id="trNotes-' + p.id + '" rows="2" maxlength="1000" placeholder="الموعد المناسب، الدور، وجود مصعد..."></textarea>'
      + '<div id="trMsg-' + p.id + '"></div>'
      + '<button type="button" class="btn" onclick="submitTransportRequest(\'' + p.id + '\')">إرسال طلب النقل</button></div>')
    + '</article>';
};
const transportRequestCard = (r, received) => {
  let html = '<div class="order transport-request"><b>' + esc(r.icon || '🚛') + ' ' + esc(r.what) + '</b> '
    + '<span class="badge ' + (r.status === 'accepted' ? 'b-completed' : r.status === 'declined' ? 'b-refunded' : 'b-held') + '">'
    + (TRANSPORT_STATUS[r.status] || esc(r.status)) + '</span><br>'
    + esc(r.typeLabel) + ' • من <b>' + esc(r.fromCity) + '</b> إلى <b>' + esc(r.toCity) + '</b><br>'
    + (received ? 'العميل: <b>' + esc(r.customerName) + '</b>' : 'مقدم النقل: <b>' + esc(r.providerName) + '</b>')
    + ' <span class="meta">• ' + relativeTime(r.createdAt) + '</span>'
    + (r.notes ? '<div class="meta">ملاحظات: ' + esc(r.notes) + '</div>' : '');
  if (r.status === 'accepted') {
    html += '<div class="transport-price">السعر المتفق عليه: <b>' + money(r.agreedPrice) + '</b>'
      + ' • ' + transportCommissionLabel() + ': <b>' + money(r.commissionAmount) + '</b>'
      + ' • صافي مقدم النقل: <b>' + money(r.providerNet) + '</b>'
      + '<div class="meta">محاكاة — لا دفع حقيقي الآن، والعمولة تُحسب وتُعرض فقط.</div></div>'
      + (!received ? '<div class="transport-actions">' + phoneButtonsHtml(r.providerPhone) + '</div>' : '');
  }
  if (received && r.status === 'pending') {
    html += '<label>السعر المتفق عليه للنقلة (ريال)</label>'
      + '<input id="tpPrice-' + r.id + '" type="number" min="1" inputmode="decimal" placeholder="مثال: 400">'
      + '<div class="meta">' + transportCommissionLabel() + ' من السعر (محاكاة) — مثال: سعر 400 ر.س عمولته '
      + money(Math.round(400 * transportCommissionRate() * 100) / 100) + ' وصافيك '
      + money(Math.round((400 - 400 * transportCommissionRate()) * 100) / 100) + '.</div>'
      + '<div><button type="button" class="btn small" onclick="transportRequestAct(\'' + r.id + '\',\'accept\')">✅ قبول بالسعر</button> '
      + '<button type="button" class="btn red small" onclick="transportRequestAct(\'' + r.id + '\',\'decline\')">❌ رفض</button></div>';
  }
  return html + '</div>';
};
async function transport() {
  const params = new URLSearchParams();
  if (transportFilters.type) params.set('type', transportFilters.type);
  if (transportFilters.city) params.set('city', transportFilters.city);
  const d = await api('/api/transport/providers' + (params.toString() ? '?' + params : ''));
  let mine = null, requests = { sent: [], received: [] };
  if (me) {
    mine = (await api('/api/my/transport-provider')).provider;
    requests = await api('/api/my/transport-requests');
  }
  const form = mine || { type: 'car_carrier', city: meta.cities[0], phone: '', showPhone: true, description: '', active: true };
  app.innerHTML = '<div class="section-head"><h2>🚛 خدمات النقل</h2><span>سطحات سيارات • نقل عفش • نقل حيوانات • نقل عام</span></div>'
    + '<div class="msg ok">عندك سطحة أو سيارة نقل؟ سجّل رقمك هنا والناس تتواصل معك وتطلب النقل من التطبيق. '
    + transportCommissionLabel() + ' من السعر المتفق عليه عند قبول الطلب (محاكاة — لا دفع حقيقي الآن).</div>'
    + '<div class="transport-filters"><select id="transportTypeFilter" aria-label="نوع النقل" onchange="setTransportFilter()">'
    + '<option value="">كل أنواع النقل</option>'
    + transportTypes().map(t => '<option value="' + t.id + '"' + (transportFilters.type === t.id ? ' selected' : '') + '>' + esc(t.icon) + ' ' + esc(t.name) + '</option>').join('')
    + '</select><select id="transportCityFilter" aria-label="المدينة" onchange="setTransportFilter()">'
    + transportCityOptions(transportFilters.city, '📍 كل المدن') + '</select></div>'
    + (d.providers.length ? '<div class="transport-grid">' + d.providers.map(transportProviderCard).join('') + '</div>'
      : '<div class="empty">لا مقدمي نقل بهذا الاختيار بعد 🚛<br>جرّب مدينة أو نوعًا آخر، أو كن أول من يسجل خدمته تحت.</div>')
    + (me ? '<div class="panel transport-register"><h2>' + (mine ? '🚛 خدمة النقل الخاصة بي' : '🚛 سجّل خدمة النقل الخاصة بك') + '</h2>'
      + '<label for="tpType">نوع النقل</label><select id="tpType">'
      + transportTypes().map(t => '<option value="' + t.id + '"' + (form.type === t.id ? ' selected' : '') + '>' + esc(t.icon) + ' ' + esc(t.name) + '</option>').join('') + '</select>'
      + '<label for="tpCity">مدينتك</label><select id="tpCity">' + transportCityOptions(form.city) + '</select>'
      + '<label for="tpPhone">رقم جوالك</label><input id="tpPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" maxlength="20" placeholder="05xxxxxxxx" value="' + esc(form.phone || '') + '">'
      + '<label class="phone-toggle" for="tpShowPhone"><input id="tpShowPhone" type="checkbox"' + (form.showPhone ? ' checked' : '') + '> إظهار رقمي للعملاء</label>'
      + '<div class="meta">لو الإظهار مفعّل بيظهر زر اتصال وواتساب برقمك في بطاقتك، ولو مقفول رقمك مش هيظهر لأي حد والطلبات توصلك داخل التطبيق بس.</div>'
      + '<label for="tpDescription">وصف خدمتك (اختياري)</label><textarea id="tpDescription" rows="3" maxlength="1000" placeholder="مثال: سطحة هيدروليك داخل الرياض وخارجها، خدمة 24 ساعة">' + esc(form.description || '') + '</textarea>'
      + '<label class="phone-toggle" for="tpActive"><input id="tpActive" type="checkbox"' + (form.active !== false ? ' checked' : '') + '> خدمتي مفعّلة وظاهرة للعملاء</label>'
      + '<div id="tpMsg"></div><button type="button" class="btn blue" onclick="saveTransportProvider()">'
      + (mine ? 'حفظ تعديلات خدمة النقل' : 'تسجيل خدمة النقل') + '</button></div>'
      + '<h2>📥 طلبات نقل وصلتني</h2>'
      + (requests.received.length ? requests.received.map(r => transportRequestCard(r, true)).join('')
        : '<div class="empty">لا طلبات نقل وصلتك بعد 📥</div>')
      + '<h2>📤 طلبات النقل الخاصة بي</h2>'
      + (requests.sent.length ? requests.sent.map(r => transportRequestCard(r, false)).join('')
        : '<div class="empty">لم تطلب نقلًا بعد 📤 اختر مقدم نقل فوق واضغط «اطلب النقل».</div>')
      : '<div class="panel transport-register"><h2>🚛 عندك سطحة أو سيارة نقل؟</h2>'
        + '<p>سجّل الدخول وحط رقمك، والناس تتواصل معك وتطلب النقل من التطبيق.</p>'
        + '<button type="button" class="btn blue" onclick="needLogin()">تسجيل الدخول وتسجيل خدمتي</button></div>');
}
window.setTransportFilter = () => {
  const typeEl = document.getElementById('transportTypeFilter');
  const cityEl = document.getElementById('transportCityFilter');
  transportFilters = { type: typeEl ? typeEl.value : '', city: cityEl ? cityEl.value : '' };
  transport();
};
window.toggleTransportRequest = (providerId) => {
  if (!me) return needLogin();
  const box = document.getElementById('transportForm-' + providerId);
  if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
};
window.submitTransportRequest = async (providerId) => {
  if (!me) return needLogin();
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  try {
    await api('/api/transport/providers/' + providerId + '/requests', { method: 'POST', body: JSON.stringify({
      fromCity: val('trFrom-' + providerId), toCity: val('trTo-' + providerId),
      what: val('trWhat-' + providerId), notes: val('trNotes-' + providerId) }) });
    alert('🚛 وصل طلب النقل لمقدم الخدمة — هيوصلك إشعار عند قبوله أو رفضه.');
    transport(); refreshBadges();
  } catch (e) {
    const box = document.getElementById('trMsg-' + providerId);
    if (box) box.innerHTML = msg(e.message, false); else alert(e.message);
  }
};
window.saveTransportProvider = async () => {
  if (!me) return needLogin();
  const val = (id) => { const el = document.getElementById(id); return el ? el.value.trim() : ''; };
  const checked = (id) => { const el = document.getElementById(id); return !!(el && el.checked); };
  try {
    const d = await api('/api/my/transport-provider', { method: 'POST', body: JSON.stringify({
      type: val('tpType'), city: val('tpCity'), phone: val('tpPhone'),
      showPhone: checked('tpShowPhone'), description: val('tpDescription'), active: checked('tpActive') }) });
    alert(d.provider.active
      ? '🚛 تم حفظ خدمة النقل — بطاقتك ظاهرة دلوقتي في «خدمات النقل»' + (d.provider.showPhone ? ' ورقمك ظاهر للعملاء.' : ' ورقمك مخفي.')
      : '🚛 تم الحفظ — خدمتك موقوفة ومش ظاهرة للعملاء لحد ما تفعّلها.');
    transport();
  } catch (e) {
    const box = document.getElementById('tpMsg');
    if (box) box.innerHTML = msg(e.message, false); else alert(e.message);
  }
};
window.transportRequestAct = async (requestId, action) => {
  const body = {};
  if (action === 'accept') {
    const el = document.getElementById('tpPrice-' + requestId);
    body.agreedPrice = el ? Number(el.value) : 0;
    if (!(body.agreedPrice > 0)) return alert('اكتب السعر المتفق عليه للنقلة بالريال أولًا.');
  }
  try {
    const d = await api('/api/transport/requests/' + requestId + '/' + action,
      { method: 'POST', body: JSON.stringify(body) });
    alert(action === 'accept'
      ? '✅ قبلت طلب النقل بسعر ' + money(d.request.agreedPrice) + ' — ' + transportCommissionLabel() + ' = '
        + money(d.request.commissionAmount) + ' وصافيك ' + money(d.request.providerNet) + ' (محاكاة).'
      : 'تم رفض طلب النقل وإشعار العميل.');
    transport(); refreshBadges();
  } catch (e) { alert(e.message); }
};

// ---- البحث المحفوظ ----
async function saved() {
  if (!me) return needLogin();
  const d = await api('/api/my/saved-searches');
  app.innerHTML = `<h2>🔎 بحثي المحفوظ</h2>
  ${d.savedSearches.length ? d.savedSearches.map(s => `<div class="order">
    ${s.q ? '«' + esc(s.q) + '» ' : ''}${s.category ? '• ' + esc(catName(s.category)) + ' ' : ''}${s.city ? '• 📍' + esc(s.city) + ' ' : ''}
    ${s.minPrice ? '• من ' + money(s.minPrice) + ' ' : ''}${s.maxPrice ? '• حتى ' + money(s.maxPrice) : ''}
    <button class="btn red small" onclick="deleteSaved('${s.id}')">حذف</button></div>`).join('')
    : '<div class="empty">لا بحث محفوظ — من الرئيسية حدّد بحثك واضغط «نبهني عند نزول إعلان مشابه».</div>'}
`;
}
window.deleteSaved = async (id) => {
  try { await api('/api/my/saved-searches/' + id, { method: 'DELETE' }); saved(); }
  catch (e) { alert(e.message); }
};

// ---- الأدمن ----
// v51: قائمة المستخدمين المسجلين مخفية افتراضيًا خلف زر إظهار/إخفاء عشان ما تاخذش مساحة
window.toggleUsersList = (btn) => {
  const box = document.getElementById('registeredUsersList');
  if (!box || !btn) return;
  const open = box.hidden;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('open', open);
  const label = btn.querySelector('.users-toggle-label');
  if (label) label.textContent = open ? 'إخفاء ▴' : 'إظهار ▾';
};
// v52: قسم «كل الإعلانات — حذف أي إعلان» مخفي افتراضيًا خلف زر إظهار/إخفاء عشان ما ياخذش مساحة
window.toggleAllListings = (btn) => {
  const box = document.getElementById('allListingsList');
  if (!box || !btn) return;
  const open = box.hidden;
  box.hidden = !open;
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('open', open);
  const label = btn.querySelector('.listings-toggle-label');
  if (label) label.textContent = open ? 'إخفاء ▴' : 'إظهار ▾';
};
// v56: سجل تدقيق إجراءات الأدمن — العنوان يبقى ظاهرًا، والجدول لا يُبنى في الصفحة إلا عند الإظهار
// ويُحذف منها تمامًا عند الإخفاء، فلا يظهر الإجراء/التفاصيل/الوقت مهما كان الكاش أو تنسيق الجدول
window._auditLogRows = [];
window.toggleAuditLog = (btn) => {
  const box = document.getElementById('auditLogList');
  if (!box || !btn) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  if (open) {
    const rows = window._auditLogRows || [];
    box.innerHTML = rows.length ? `<table><tr><th>الإجراء</th><th>التفاصيل</th><th>الوقت</th></tr>
        ${rows.map(a => `<tr><td>${esc(a.action)}</td><td>${esc(a.detail)}</td><td>${new Date(a.at).toLocaleString('ar-SA')}</td></tr>`).join('')}</table>`
      : '<div class="empty">لا إجراءات أدمن مسجلة بعد</div>';
  } else {
    box.innerHTML = '';
  }
  box.hidden = !open;
  box.classList.toggle('open', open);
  box.style.display = open ? 'block' : 'none';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('open', open);
  const label = btn.querySelector('.audit-toggle-label');
  if (label) label.textContent = open ? 'إخفاء ▴' : 'إظهار ▾';
};
// v57: سجل المعاملات — نفس أسلوب سجل التدقيق: العنوان ظاهر، والجدول لا يُبنى إلا عند الإظهار ويُحذف عند الإخفاء
window._transactionsRows = [];
window.toggleTransactionsLog = (btn) => {
  const box = document.getElementById('transactionsLogList');
  if (!box || !btn) return;
  const open = btn.getAttribute('aria-expanded') !== 'true';
  if (open) {
    const rows = window._transactionsRows || [];
    box.innerHTML = rows.length ? `<table><tr><th>النوع</th><th>المبلغ</th><th>ملاحظة</th><th>الوقت</th></tr>
        ${rows.map(tx => `<tr><td>${{ hold: 'حجز', commission: 'عمولة', payout: 'تحويل بائع', refund: 'استرداد', featured_fee: 'تمييز إعلان', store_fee: 'اشتراك متجر', coupon_discount: 'خصم كوبون', protection_fee: 'رسوم حماية/دفع', deposit_forfeit: 'عربون للبائع' }[tx.type] || esc(tx.type)}</td><td>${money(tx.amount)}</td><td>${esc(tx.note)}</td><td>${new Date(tx.at).toLocaleString('ar-SA')}</td></tr>`).join('')}</table>`
      : '<div class="empty">لا معاملات بعد</div>';
  } else {
    box.innerHTML = '';
  }
  box.hidden = !open;
  box.classList.toggle('open', open);
  box.style.display = open ? 'block' : 'none';
  btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  btn.classList.toggle('open', open);
  const label = btn.querySelector('.transactions-toggle-label');
  if (label) label.textContent = open ? 'إخفاء ▴' : 'إظهار ▾';
};
document.addEventListener('click', (e) => {
  if (!e.target || !e.target.closest) return;
  const auditBtn = e.target.closest('[data-audit-toggle]');
  if (auditBtn) { window.toggleAuditLog(auditBtn); return; }
  const txBtn = e.target.closest('[data-transactions-toggle]');
  if (txBtn) window.toggleTransactionsLog(txBtn);
});

// v76 الدعم داخل التطبيق — قابل للتراجع بجعل العلم false (يختفي الزر العائم وتبقى الصفحة من القائمة)
const SUPPORT_BUTTON = true;
const SUPPORT_CATS = { account: 'حسابي والدخول', listing: 'إعلان', order: 'صفقة وضمان', payment: 'دفع وعمولة', other: 'شي ثاني' };
const supportStatusLabel = (s) => ({ open: '⏳ بانتظار رد الدعم', answered: '💬 رد عليك الدعم', closed: '✅ منتهية' }[s] || s);
function supportTicketHtml(x) {
  return '<div class="order support-ticket"><b>' + esc(x.subject) + '</b> '
    + '<span class="badge">' + esc(supportStatusLabel(x.status)) + '</span><br>'
    + '<span class="meta">' + esc(SUPPORT_CATS[x.category] || x.category) + ' • ' + relativeTime(x.createdAt) + '</span>'
    + '<div class="bubble">' + esc(x.message) + '</div>'
    + (x.replies || []).map(r => '<div class="bubble' + (r.by === 'admin' ? ' support-admin-reply' : '') + '"><b>'
      + esc(r.by === 'admin' ? '🎧 دعم غالي' : (r.byName || 'أنت')) + '</b>: ' + esc(r.text)
      + '<br><span class="meta">' + relativeTime(r.at) + '</span></div>').join('')
    + (x.status !== 'closed'
      ? '<label for="supportReply-' + x.id + '">ردك على الدعم</label>'
        + '<textarea id="supportReply-' + x.id + '" rows="2" maxlength="2000" placeholder="اكتب ردك هنا..."></textarea>'
        + '<button type="button" class="btn small" onclick="replySupport(\'' + x.id + '\')">إرسال الرد</button> '
        + '<button type="button" class="btn gray small" onclick="closeSupport(\'' + x.id + '\')">انتهت مشكلتي، أغلق الرسالة</button>'
      : '')
    + '</div>';
}
async function support() {
  let ticketsHtml = '';
  if (me) {
    try {
      const d = await api('/api/support');
      ticketsHtml = '<h3>📬 رسائلي للدعم</h3>' + (d.tickets.length
        ? d.tickets.map(supportTicketHtml).join('')
        : '<div class="empty">ما أرسلت للدعم بعد. إذا واجهتك مشكلة اكتب لنا فوق ونرد عليك هنا.</div>');
    } catch (e) { ticketsHtml = msg(e.message, false); }
  }
  app.innerHTML = '<div class="panel support-panel"><div class="panel-kicker">إحنا معك</div>'
    + '<h2>🎧 دعم غالي</h2>'
    + '<p>قبل ما ترسل، يمكن تلقى جوابك جاهز في <a href="/faq"><b>الأسئلة الشائعة</b></a>، '
    + 'أو شوف <a href="#" onclick="event.preventDefault();show(\'escrow\')"><b>كيف يعمل الضمان؟</b></a>.</p>'
    + (me
      ? '<h3>✉️ ارسل رسالة للدعم</h3>'
        + '<label for="supportCat">وش موضوعك؟</label><select id="supportCat">'
        + Object.keys(SUPPORT_CATS).map(k => '<option value="' + k + '">' + SUPPORT_CATS[k] + '</option>').join('')
        + '</select>'
        + '<label for="supportSubject">عنوان الرسالة</label>'
        + '<input id="supportSubject" maxlength="120" placeholder="مثال: ما قدرت أنشر إعلاني">'
        + '<label for="supportMessage">اشرح لنا وش صار</label>'
        + '<textarea id="supportMessage" rows="4" maxlength="2000" placeholder="اكتب التفاصيل: وش سويت، ووش طلع لك، ومتى صار..."></textarea>'
        + '<div id="supportOut"></div>'
        + '<button type="button" class="btn btn-big" onclick="sendSupport()">إرسال للدعم</button>'
        + '<p class="meta">لا ترسل كلمة مرورك أو بيانات بطاقتك أبدًا — الدعم ما يطلبها منك.</p>'
      : '<p>سجل دخولك أولًا عشان تقدر ترسل للدعم وتتابع الرد هنا.</p>'
        + '<button type="button" class="btn btn-big" onclick="needLogin()">تسجيل الدخول</button>')
    + ticketsHtml + '</div>';
  announce('صفحة دعم غالي');
}
window.sendSupport = async () => {
  try {
    const d = await api('/api/support', { method: 'POST', body: JSON.stringify({
      category: $('#supportCat').value, subject: $('#supportSubject').value, message: $('#supportMessage').value }) });
    $('#supportOut').innerHTML = msg(d.message || 'وصلت رسالتك للدعم.');
    setTimeout(support, 900);
  } catch (e) { $('#supportOut').innerHTML = msg(e.message, false); }
};
window.replySupport = async (id) => {
  try {
    await api('/api/support/' + id + '/reply', { method: 'POST',
      body: JSON.stringify({ message: $('#supportReply-' + id).value }) });
    support();
  } catch (e) { alert(e.message); }
};
window.closeSupport = async (id) => {
  if (!confirm('نغلق رسالة الدعم هذي؟')) return;
  try { await api('/api/support/' + id + '/close', { method: 'POST', body: '{}' }); support(); }
  catch (e) { alert(e.message); }
};
window.adminReplySupport = async (id, close) => {
  try {
    await api('/api/admin/support/' + id + '/reply', { method: 'POST', headers: adminHeaders(),
      body: JSON.stringify({ message: $('#adminSupportReply-' + id).value, close: !!close }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
};
window.adminSupportStatus = async (id, status) => {
  try {
    await api('/api/admin/support/' + id + '/status', { method: 'POST', headers: adminHeaders(),
      body: JSON.stringify({ status }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
};

function admin() {
  app.innerHTML = `<div class="panel"><h2>👑 لوحة الأدمن</h2>
    <label>رمز الأدمن (ADMIN_TOKEN)</label><input id="at" type="password" value="" autocomplete="off">
    <button class="btn" onclick="loadAdmin()">عرض الإحصائيات والنزاعات والبلاغات</button>
    <div id="adminOut"></div></div>`;
}
window.loadAdmin = async () => {
  const t = $('#at').value; adminTokenMemory = t;
  try {
    const d = await api('/api/admin/stats', { headers: { 'x-admin-token': t } });
    window._auditLogRows = d.auditLog || [];
    window._transactionsRows = d.transactions || [];
    $('#adminOut').innerHTML = `
    <div class="stat users-count"><b>👥 ${d.usersCount}</b>عدد المستخدمين المسجلين</div>
    <div class="panel users-list">
      <button type="button" class="users-toggle-btn" aria-expanded="false" aria-controls="registeredUsersList" onclick="toggleUsersList(this)"><span>👥 المستخدمون المسجلون (${d.usersCount})</span><span class="users-toggle-label">إظهار ▾</span></button>
      <div id="registeredUsersList" hidden>
      ${(d.registeredUsers || []).length ? d.registeredUsers.map(u => `<div class="user-row"><b>${esc(u.name)}</b>${u.verified ? ' ✔' : ''} <span class="meta">@${esc(u.username || '')}</span><br>${u.email ? `<a href="mailto:${esc(u.email)}" dir="ltr">${esc(u.email)}</a>` : '<span class="meta">بدون إيميل</span>'}${u.phone ? ` • <span dir="ltr">${esc(u.phone)}</span>` : ''}${u.createdAt ? ` • <span class="meta">${new Date(u.createdAt).toLocaleDateString('ar-SA')}</span>` : ''}</div>`).join('')
        : '<div class="empty">لا مستخدمين مسجلين بعد</div>'}
      </div>
    </div>
    <div class="stats">
      <div class="stat"><b>${money(d.totalSales)}</b>إجمالي المبيعات المكتملة</div>
      <div class="stat"><b>${money(d.totalCommission)}</b>عمولات المنصة (${commissionRuleText()})</div>
      <div class="stat"><b>${money(d.totalProtectionFees || 0)}</b>رسوم حماية/دفع محصّلة (محاكاة، منفصلة عن إيراد المنصة)</div>
      <div class="stat"><b>${money(d.featuredRevenue)}</b>إيراد الإعلانات المميزة (محاكاة)</div>
      <div class="stat"><b>${money(d.storeRevenue)}</b>إيراد اشتراكات المتاجر (محاكاة)</div>
      <div class="stat"><b>${money(d.totalRevenue)}</b>إجمالي إيراد المنصة</div>
      <div class="stat"><b>${money(d.totalPayouts)}</b>حُوّلت للبائعين</div>
      <div class="stat"><b>${money(d.heldAmount)}</b>محجوز الآن بالضمان</div>
      <div class="stat"><b>${d.ordersCount}</b>صفقة</div>
      <div class="stat"><b>${d.disputes.length}</b>نزاع مفتوح</div>
      <div class="stat"><b>${d.reports.length}</b>بلاغ بانتظار المراجعة</div>
      <div class="stat"><b>${d.supportOpenCount || 0}</b>رسالة دعم بانتظار الرد</div>
      <div class="stat"><b>${d.listingsCount}</b>إعلان</div>
      <div class="stat"><b>${d.activeStores}</b>متجر مشترك من ${d.storesCount}</div>
      <div class="stat"><b>${d.verifiedCount}</b>بائع موثق (محاكاة)</div>
      <div class="stat"><b>${money(d.couponDiscounts || 0)}</b>خصومات كوبونات (شحن/تمييز)</div>
      <div class="stat"><b>${(d.moderationQueue || []).length}</b>إعلان بانتظار المراجعة</div>
    </div>
    <div class="panel" style="margin-bottom:14px"><h3>🛡️ المراجعة المسبقة للإعلانات</h3>
      <div class="meta">عند تفعيلها لا يظهر الإعلان الجديد في البحث حتى تعتمده من طابور المراجعة. الإعلانات المبلغ عنها تظهر أيضًا في قسم البلاغات بالأسفل.</div>
      <button class="btn ${d.settings && d.settings.preModeration ? 'red' : ''} small" onclick="togglePreModeration(${!(d.settings && d.settings.preModeration)})">${d.settings && d.settings.preModeration ? 'إيقاف المراجعة المسبقة' : 'تفعيل المراجعة المسبقة'}</button>
      <h3>📥 طابور مراجعة الإعلانات الجديدة</h3>
      ${(d.moderationQueue || []).length ? d.moderationQueue.map(l => `<div class="order"><b>${esc(l.title)}</b> — ${money(l.price)} • ${esc(catName(l.category))} • 📍${esc(l.city)} • البائع: ${esc(l.sellerName)}<br>
        ${specsHtml(l)}${esc(l.description || '')}<br>
        <button class="btn small" onclick="moderateAd('${l.id}','approve')">✅ اعتماد ونشر</button>
        <button class="btn red small" onclick="moderateAd('${l.id}','hide')">🙈 إخفاء</button>
        <button class="btn red small" onclick="deleteAdminAd('${l.id}')">🗑️ حذف الإعلان</button></div>`).join('')
        : '<div class="empty">لا إعلانات بانتظار المراجعة 🎉</div>'}
    </div>
    <div class="panel listings-list" style="margin-bottom:14px">
      <button type="button" class="users-toggle-btn listings-toggle-btn" aria-expanded="false" aria-controls="allListingsList" onclick="toggleAllListings(this)"><span>🗂️ كل الإعلانات — حذف أي إعلان (${(d.listings || []).length})</span><span class="users-toggle-label listings-toggle-label">إظهار ▾</span></button>
      <div id="allListingsList" hidden>
      <div class="meta">تقدر تحذف أي إعلان (تجريبي أو مخالف) من هنا. الحذف يخفيه من الموقع فورًا ولا يمكن التراجع عنه.</div>
      ${(d.listings || []).length ? d.listings.map(l => `<div class="order"><b>${esc(l.title)}</b> — ${money(l.price)} • ${esc(catName(l.category))} • 📍${esc(l.city)} • البائع: ${esc(l.sellerName)} • الحالة: ${esc(l.status)}<br>
        <button class="btn red small" onclick="deleteAdminAd('${l.id}')">🗑️ حذف الإعلان</button>
        ${l.status !== 'hidden' ? `<button class="btn gray small" onclick="moderateAd('${l.id}','hide')">🙈 إخفاء</button>` : ''}</div>`).join('')
        : '<div class="empty">لا إعلانات حاليًا</div>'}
      </div>
    </div>
    <div class="panel" style="margin-bottom:14px"><h3>🎟️ كوبونات المنصة بالمحاكاة</h3>
      <div class="meta">الكوبون يخصم من رسوم الشحن أو التمييز فقط، ولا يمس سعر البائع ولا عمولتك على البيع.</div>
      <div class="adv-grid">
        <input id="cpCode" placeholder="رمز الكوبون مثال SHIP50">
        <select id="cpType"><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت ر.س</option></select>
        <input id="cpValue" type="number" placeholder="القيمة">
        <select id="cpApplies"><option value="both">شحن وتمييز</option><option value="shipping">شحن فقط</option><option value="featured">تمييز فقط</option></select>
        <input id="cpMaxUses" type="number" placeholder="حد الاستخدام الكلي">
        <input id="cpDays" type="number" placeholder="ينتهي بعد أيام">
      </div>
      <button class="btn small" onclick="createCoupon()">إنشاء كوبون</button>
      ${(d.coupons || []).length ? `<table><tr><th>الرمز</th><th>الخصم</th><th>يُطبق على</th><th>الاستخدام</th><th>الانتهاء</th><th>الحالة</th><th></th></tr>
      ${d.coupons.map(c => `<tr><td><b>${esc(c.code)}</b></td><td>${c.type === 'percent' ? c.value + '%' : money(c.value)}</td>
        <td>${{ shipping: 'شحن', featured: 'تمييز', both: 'شحن وتمييز' }[c.appliesTo]}</td>
        <td>${c.usedCount}${c.maxUses ? ' / ' + c.maxUses : ''}</td>
        <td>${c.expiresAt ? new Date(c.expiresAt).toLocaleDateString('ar-SA') : 'بدون انتهاء'}</td>
        <td>${c.active ? 'فعّال' : 'موقوف'}</td>
        <td><button class="btn gray small" onclick="toggleCoupon('${c.id}',${!c.active})">${c.active ? 'إيقاف' : 'تفعيل'}</button></td></tr>`).join('')}</table>`
        : '<div class="empty">لا كوبونات بعد 🎟️</div>'}
    </div>
    <h3>⚠️ النزاعات المفتوحة</h3>
    ${d.disputes.length ? d.disputes.map(o => `<div class="order"><b>${esc(o.listingTitle)}</b> — ${money(o.amount)}<br>
      الشاري: ${esc(o.buyerName)} • البائع: ${esc(o.sellerName)}<br>السبب: ${esc(o.disputeReason || '')}<br>
      ${(o.disputeEvidence || []).length ? `<b>📎 الأدلة:</b><div class="previews">${o.disputeEvidence.map((e, i) => `<figure style="margin:0"><img class="zoomable" src="${esc(e.url)}" alt="دليل نزاع" title="اضغط لتكبير الصورة" draggable="false" oncontextmenu="return false" onclick="openImageSet('${registerImages(o.disputeEvidence.map(x => x.url), 'أدلة النزاع — ' + o.listingTitle, 'admin-evidence-' + o.id)}',${i},event)"><figcaption class="meta">${e.role === 'buyer' ? 'الشاري' : 'البائع'}: ${esc(e.byName)} ${esc(e.note || '')}</figcaption></figure>`).join('')}</div>` : '<div class="meta">لا أدلة مرفوعة بعد.</div>'}
      ${(o.disputeComments || []).map(c => `<div class="bubble"><b>${esc(c.byName)}</b> (${c.role === 'buyer' ? 'الشاري' : 'البائع'}): ${esc(c.text)}</div>`).join('')}
      ${isCarDeposit(o) ? '<span class="meta">🚗 نزاع عربون سيارة: المحجوز ' + money(o.depositAmount == null ? o.totalHeld : o.depositAmount) + ' (2% من ' + money(o.amount) + ')</span><br>'
        + '<button class="btn small" onclick="resolveDispute(\'' + o.id + '\',\'release\')">✅ تمت البيعة — العربون عمولة المنصة</button> '
        + '<button class="btn blue small" onclick="resolveDispute(\'' + o.id + '\',\'forfeit\')">🚗 العربون للبائع (انسحاب المشتري دون سبب)</button> '
        + '<button class="btn red small" onclick="resolveDispute(\'' + o.id + '\',\'refund\')">↩️ العربون يرجع للمشتري (مخالفة وصف/انسحاب بائع)</button>'
        : '<button class="btn small" onclick="resolveDispute(\'' + o.id + '\',\'release\')">✅ لصالح البائع (خصم العمولة وتحويله)</button> '
        + '<button class="btn red small" onclick="resolveDispute(\'' + o.id + '\',\'refund\')">↩️ لصالح الشاري (استرداد كامل)</button>'}</div>`).join('')
      : '<div class="empty">لا نزاعات مفتوحة 🎉</div>'}
    <h3>🚩 بلاغات الإعلانات</h3>
    ${d.reports.length ? d.reports.map(r => `<div class="order"><b>${esc(r.listingTitle)}</b><br>
      المُبلِّغ: ${esc(r.reporterName)} • السبب: ${esc(r.reason)}<br>
      <button class="btn red small" onclick="resolveReport('${r.id}','hide')">🙈 إخفاء الإعلان</button>
      <button class="btn gray small" onclick="resolveReport('${r.id}','dismiss')">تجاهل البلاغ</button></div>`).join('')
      : '<div class="empty">لا بلاغات بانتظار المراجعة 🎉</div>'}
    <h3>🎧 رسائل الدعم</h3>
    ${(d.supportTickets || []).length ? d.supportTickets.map(x => `<div class="order support-ticket"><b>${esc(x.subject)}</b>
      <span class="badge">${esc(supportStatusLabel(x.status))}</span><br>
      من: ${esc(x.userName)}${x.userEmail ? ' • <span dir="ltr">' + esc(x.userEmail) + '</span>' : ''} • ${esc(SUPPORT_CATS[x.category] || x.category)} • ${relativeTime(x.createdAt)}
      <div class="bubble">${esc(x.message)}</div>
      ${(x.replies || []).map(r => `<div class="bubble${r.by === 'admin' ? ' support-admin-reply' : ''}"><b>${esc(r.by === 'admin' ? '🎧 دعم غالي' : r.byName)}</b>: ${esc(r.text)}<br><span class="meta">${relativeTime(r.at)}</span></div>`).join('')}
      ${x.status !== 'closed' ? `<label for="adminSupportReply-${x.id}">رد الدعم</label>
      <textarea id="adminSupportReply-${x.id}" rows="2" maxlength="2000" placeholder="اكتب ردك للعميل هنا..."></textarea>
      <button class="btn small" onclick="adminReplySupport('${x.id}',false)">💬 إرسال الرد</button>
      <button class="btn blue small" onclick="adminReplySupport('${x.id}',true)">✅ رد وإغلاق</button>
      <button class="btn gray small" onclick="adminSupportStatus('${x.id}','closed')">إغلاق بدون رد</button>`
      : `<button class="btn gray small" onclick="adminSupportStatus('${x.id}','open')">إعادة فتح</button>`}
      </div>`).join('')
      : '<div class="empty">لا رسائل دعم بعد 🎉</div>'}
    <h3>✔ طلبات توثيق البائعين (محاكاة)</h3>
    ${d.verificationRequests.length ? d.verificationRequests.map(v => `<div class="order"><b>${esc(v.userName)}</b> (@${esc(v.username)})<br>
      ${esc(v.note || '')}<br>
      <button class="btn small" onclick="resolveVerification('${v.id}','approve')">✅ قبول التوثيق</button>
      <button class="btn red small" onclick="resolveVerification('${v.id}','reject')">❌ رفض</button></div>`).join('')
      : '<div class="empty">لا طلبات توثيق بانتظار المراجعة 🎉</div>'}
    <div class="stats">
      <div class="stat"><b>${d.completionRate == null ? '—' : d.completionRate + '%'}</b>نسبة إتمام الصفقات</div>
      <div class="stat"><b>${d.disputeRate == null ? '—' : d.disputeRate + '%'}</b>نسبة النزاعات (${d.disputedEver || 0})</div>
      <div class="stat"><b>${(d.fraudFlags || []).length}</b>إشارة احتيال مفتوحة</div>
    </div>
    <h3>📈 إيرادات وصفقات آخر 14 يومًا</h3>
    <div class="chart">${(d.last14Days || []).map(day => { const max = Math.max(1, ...(d.last14Days || []).map(x => x.revenue));
      return `<div class="bar-wrap" title="${day.date}: إيراد ${money(day.revenue)} — ${day.orders} صفقة مكتملة"><div class="bar" style="height:${Math.max(3, day.revenue / max * 100)}%"></div><span>${day.date.slice(5)}</span></div>`; }).join('')}</div>
    <div class="adv-grid">
      <div class="panel"><h3>🏆 أفضل البائعين</h3>
      ${(d.topSellers || []).length ? `<table><tr><th>البائع</th><th>المبيعات</th><th>صفقات</th><th>عمولة</th></tr>
        ${d.topSellers.map(x => `<tr><td>${esc(x.sellerName)}</td><td>${money(x.sales)}</td><td>${x.orders}</td><td>${money(x.commission)}</td></tr>`).join('')}</table>`
        : '<div class="empty">لا مبيعات مكتملة بعد</div>'}</div>
      <div class="panel"><h3>🏆 أفضل الأقسام</h3>
      ${(d.topCategories || []).length ? `<table><tr><th>القسم</th><th>المبيعات</th><th>صفقات</th></tr>
        ${d.topCategories.map(x => `<tr><td>${esc(catName(x.category))}</td><td>${money(x.sales)}</td><td>${x.orders}</td></tr>`).join('')}</table>`
        : '<div class="empty">لا مبيعات مكتملة بعد</div>'}</div>
    </div>
    <div class="panel" style="margin:14px 0"><h3>🔎 بحث الأدمن</h3>
      <div class="row"><input id="adminQ" placeholder="ابحث عن مستخدم أو إعلان أو صفقة..." aria-label="بحث الأدمن">
      <button class="btn" style="margin:0" onclick="adminSearch()">بحث</button></div>
      <div id="adminSearchOut"></div>
    </div>
    <div class="panel" style="margin-bottom:14px"><h3>🚨 إشارات الاحتيال التلقائية</h3>
      <div class="meta">سعر منخفض جدًا عن المشابه، إعلانات مكررة، أو عبارات محظورة. راجعها واحسمها.</div>
      ${(d.fraudFlags || []).length ? d.fraudFlags.map(f => `<div class="order"><b>${esc(f.listingTitle)}</b>
        <span class="badge b-disputed">${{ low_price: 'سعر منخفض جدًا', duplicate: 'إعلان مكرر', banned_word: 'عبارة محظورة', banned_word_message: 'عبارة محظورة في رسالة' }[f.type] || f.type}</span><br>
        البائع: ${esc(f.sellerName)} • ${esc(f.detail)}<br>
        <button class="btn red small" onclick="resolveFraud('${f.id}','hide')">🙈 إخفاء الإعلان</button>
        <button class="btn gray small" onclick="resolveFraud('${f.id}','dismiss')">تجاهل الإشارة</button></div>`).join('')
        : '<div class="empty">لا إشارات احتيال مفتوحة 🎉</div>'}
      <h3>🚫 الكلمات المحظورة</h3>
      <label>عبارة في كل سطر</label>
      <textarea id="bannedWords" rows="4">${esc(((d.settings || {}).bannedWords || []).join('\n'))}</textarea>
      <label>عند وجودها في إعلان أو رسالة</label>
      <select id="bannedAction">
        <option value="block" ${(d.settings || {}).bannedWordAction !== 'flag' ? 'selected' : ''}>حجب النشر/الإرسال</option>
        <option value="flag" ${(d.settings || {}).bannedWordAction === 'flag' ? 'selected' : ''}>السماح مع إشارة احتيال للأدمن</option>
      </select>
      <button class="btn small" onclick="saveBannedWords()">حفظ الكلمات المحظورة</button>
    </div>
    <div class="panel" style="margin-bottom:14px"><h3>💾 النسخ الاحتياطي والاستعادة</h3>
      <div class="meta">نزّل نسخة JSON كاملة من البيانات، أو استعد نسخة سابقة. قبل أي استعادة تُحفظ نسخة أمان من البيانات الحالية تلقائيًا على الخادم.</div>
      <button class="btn blue small" onclick="downloadBackup()">⬇️ تنزيل نسخة احتياطية</button>
      <input type="file" id="restoreFile" accept=".json,application/json" aria-label="ملف الاستعادة">
      <button class="btn red small" onclick="restoreBackup()">♻️ استعادة من ملف</button>
      <div id="restoreOut"></div>
    </div>
    <div class="panel audit-list" style="margin-bottom:14px">
      <button type="button" class="users-toggle-btn audit-toggle-btn" data-audit-toggle aria-expanded="false" aria-controls="auditLogList"><span>📜 سجل تدقيق إجراءات الأدمن (${(d.auditLog || []).length})</span><span class="users-toggle-label audit-toggle-label">إظهار ▾</span></button>
      <div id="auditLogList" hidden style="display:none"></div>
    </div>
    <div class="panel transactions-list" style="margin-bottom:14px">
      <button type="button" class="users-toggle-btn transactions-toggle-btn" data-transactions-toggle aria-expanded="false" aria-controls="transactionsLogList"><span>🧾 سجل المعاملات (${(d.transactions || []).length})</span><span class="users-toggle-label transactions-toggle-label">إظهار ▾</span></button>
      <div id="transactionsLogList" hidden style="display:none"></div>
    </div>`;
  } catch (e) { $('#adminOut').innerHTML = msg(e.message, false); }
};
window.resolveDispute = async (id, decision) => {
  try { await api(`/api/admin/orders/${id}/resolve`, { method: 'POST', headers: { 'x-admin-token': adminTokenMemory }, body: JSON.stringify({ decision }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
};
window.resolveReport = async (id, action) => {
  try { await api(`/api/admin/reports/${id}/resolve`, { method: 'POST', headers: { 'x-admin-token': adminTokenMemory }, body: JSON.stringify({ action }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
};

const adminHeaders = () => ({ 'x-admin-token': adminTokenMemory });
window.togglePreModeration = async (on) => {
  try { await api('/api/admin/settings', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ preModeration: on }) }); loadAdmin(); }
  catch (e) { alert(e.message); }
};
window.moderateAd = async (id, action) => {
  try { await api(`/api/admin/listings/${id}/moderate`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ action }) }); loadAdmin(); }
  catch (e) { alert(e.message); }
};
window.deleteAdminAd = async (id) => {
  if (!confirm('حذف هذا الإعلان نهائيًا من الموقع؟ لا يمكن التراجع.')) return;
  try { await api(`/api/admin/listings/${id}/moderate`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ action: 'delete' }) });
    alert('🗑️ تم حذف الإعلان.'); loadAdmin(); }
  catch (e) { alert(e.message); }
};
window.createCoupon = async () => {
  try { const d = await api('/api/admin/coupons', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({
      code: $('#cpCode').value, type: $('#cpType').value, value: $('#cpValue').value, appliesTo: $('#cpApplies').value,
      maxUses: $('#cpMaxUses').value, expiresInDays: $('#cpDays').value }) });
    alert('🎟️ تم إنشاء الكوبون ' + d.coupon.code + ' — يخصم من رسوم الشحن/التمييز فقط.'); loadAdmin();
  } catch (e) { alert(e.message); }
};
window.toggleCoupon = async (id, activate) => {
  try { await api(`/api/admin/coupons/${id}/${activate ? 'activate' : 'deactivate'}`, { method: 'POST', headers: adminHeaders(), body: '{}' }); loadAdmin(); }
  catch (e) { alert(e.message); }
};
window.resolveVerification = async (id, decision) => {
  try { await api(`/api/admin/verification/${id}/resolve`, { method: 'POST', headers: { 'x-admin-token': adminTokenMemory }, body: JSON.stringify({ decision }) });
    loadAdmin();
  } catch (e) { alert(e.message); }
};

window.adminSearch = async () => {
  try { const d = await api('/api/admin/search?q=' + encodeURIComponent($('#adminQ').value), { headers: adminHeaders() });
    $('#adminSearchOut').innerHTML =
      '<h4>المستخدمون (' + d.users.length + ')</h4>' + (d.users.map(u => `<div class="order">👤 <b>${esc(u.name)}</b> @${esc(u.username)} ${u.verified ? '✔' : ''} ${u.vacation ? '🏖️ إجازة' : ''} • محفظة ${money(u.walletBalance)}${u.store ? ' • متجر: ' + esc(u.store) : ''}</div>`).join('') || '<div class="empty">لا نتائج</div>')
      + '<h4>الإعلانات (' + d.listings.length + ')</h4>' + (d.listings.map(l => `<div class="order">${esc(l.title)} — ${money(l.price)} • ${esc(l.status)} • البائع: ${esc(l.sellerName)}<br><button class="btn red small" onclick="deleteAdminAd('${l.id}')">🗑️ حذف الإعلان</button></div>`).join('') || '<div class="empty">لا نتائج</div>')
      + '<h4>الصفقات (' + d.orders.length + ')</h4>' + (d.orders.map(o => `<div class="order">${esc(o.listingTitle)} — ${money(o.amount)} • ${esc(o.status)} • ${esc(o.buyerName)} ← ${esc(o.sellerName)}</div>`).join('') || '<div class="empty">لا نتائج</div>');
  } catch (e) { $('#adminSearchOut').innerHTML = msg(e.message, false); }
};
window.resolveFraud = async (id, action) => {
  try { await api(`/api/admin/fraud-flags/${id}/resolve`, { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ action }) }); loadAdmin(); }
  catch (e) { alert(e.message); }
};
window.saveBannedWords = async () => {
  try { await api('/api/admin/settings', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({
      bannedWords: $('#bannedWords').value, bannedWordAction: $('#bannedAction').value }) });
    alert('🚫 تم حفظ الكلمات المحظورة وإجراء التعامل معها.'); loadAdmin();
  } catch (e) { alert(e.message); }
};
window.downloadBackup = async () => {
  try { await downloadFile('/api/admin/backup', 'ghali-backup.json', adminHeaders()); }
  catch (e) { alert(e.message); }
};
window.restoreBackup = async () => {
  const file = $('#restoreFile').files[0];
  if (!file) return alert('اختر ملف النسخة الاحتياطية أولًا');
  if (!confirm('استعادة النسخة ستستبدل البيانات الحالية (ستُحفظ نسخة أمان منها على الخادم أولًا). متابعة؟')) return;
  try { const backup = JSON.parse(await file.text());
    const d = await api('/api/admin/restore', { method: 'POST', headers: adminHeaders(), body: JSON.stringify({ backup }) });
    $('#restoreOut').innerHTML = msg('♻️ تمت الاستعادة: ' + d.users + ' مستخدم، ' + d.listings + ' إعلان. نسخة الأمان: ' + d.safetyBackup);
    setTimeout(loadAdmin, 1000);
  } catch (e) { $('#restoreOut').innerHTML = msg(e.message, false); }
};

const views = { home, categories: categoriesView, post, escrow: escrowGuide, favorites: () => listView('/api/favorites', 'لا مفضلة بعد ❤️ اضغط القلب على أي إعلان'),
  my: () => listView('/api/my/listings', 'لا إعلانات لك بعد — انشر أول إعلان', true),
  chats, offers, notifications, orders, wallet, dashboard, store, transport, saved, support, admin };
let userNavigated = false;
window.show = (view) => {
  userNavigated = true;
  currentView = view;
  document.querySelectorAll('#tabs button, #bottomNav button').forEach(b => { b.classList.toggle('active', b.dataset.view === view);
    if (b.dataset.view === view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  document.querySelectorAll('.more-tabs').forEach(d => { d.open = false; });
  Promise.resolve().then(function () { return views[view](); }).catch(function (e) { app.innerHTML = '<div class="panel error-box"><h2>حدث خطأ</h2><p>' + esc(e && e.message ? e.message : 'تعذّر فتح هذه الصفحة') + '</p><button class="btn" onclick="show(\'home\')">العودة للرئيسية</button></div>'; });
};
document.querySelectorAll('#tabs button, #bottomNav button').forEach(b => { b.onclick = () => show(b.dataset.view); });

// ---- v30: قائمة جانبية ☰ للجوال — الهيدر الكبير مخفي داخلها ----
function closeDrawer(returnFocus) {
  if (!document.body.classList.contains('drawer-open')) return;
  document.body.classList.remove('drawer-open');
  const toggle = document.getElementById('drawerToggle');
  const backdrop = document.getElementById('drawerBackdrop');
  if (toggle) toggle.setAttribute('aria-expanded', 'false');
  if (backdrop) backdrop.hidden = true;
  if (returnFocus && toggle) toggle.focus();
}
function openDrawer() {
  document.body.classList.add('drawer-open');
  const toggle = document.getElementById('drawerToggle');
  const backdrop = document.getElementById('drawerBackdrop');
  const closeBtn = document.getElementById('drawerClose');
  if (toggle) toggle.setAttribute('aria-expanded', 'true');
  if (backdrop) backdrop.hidden = false;
  if (closeBtn) closeBtn.focus();
}
window.openDrawer = openDrawer;
window.closeDrawer = closeDrawer;
(function initDrawer() {
  const toggle = document.getElementById('drawerToggle');
  const closeBtn = document.getElementById('drawerClose');
  const backdrop = document.getElementById('drawerBackdrop');
  const header = document.getElementById('siteHeader');
  if (toggle) toggle.addEventListener('click', function () {
    if (document.body.classList.contains('drawer-open')) closeDrawer(true); else openDrawer();
  });
  if (closeBtn) closeBtn.addEventListener('click', function () { closeDrawer(true); });
  if (backdrop) backdrop.addEventListener('click', function () { closeDrawer(true); });
  if (header) header.addEventListener('click', function (e) {
    // الدخول/الخروج وكيف يعمل الضمان تنقل المستخدم لصفحة — أغلق القائمة بعدها
    const target = e.target && e.target.closest ? e.target.closest('.trust-link, #authBar button') : null;
    if (target) closeDrawer(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeDrawer(true);
  });
  window.addEventListener('resize', function () {
    if (window.innerWidth > 767) closeDrawer(false);
  });
})();
applyLangTheme();
applyAccess();
if (!SUPPORT_BUTTON) { var sf = document.getElementById('supportFab'); if (sf) sf.style.display = 'none'; }
renderAuth();

let metaLoaded = false;
window.initApp = async function () {
  if (location.search.indexOf('authError=google') >= 0) { setTimeout(function () { alert('تعذر الدخول بجوجل — جرّب مرة أخرى أو ادخل بالإيميل.'); }, 300); }
  if (!userNavigated) app.innerHTML = '<div class="empty loading-box"><div class="spinner"></div>جاري تحميل غالي...</div>';
  try {
    meta = await api('/api/meta');
    metaLoaded = true;
  } catch (e) {
    renderAuth();
    const resetOnError = new URLSearchParams(location.search).get('reset');
    if (resetOnError && !userNavigated) { showReset(resetOnError); return; }
    if (!userNavigated) {
      app.innerHTML = '<div class="panel error-box"><div class="error-icon">📡</div><h2>تعذّر الاتصال بالخادم</h2><p>تأكد من اتصال الإنترنت ثم حاول مرة أخرى. يمكنك أيضًا فتح تبويب «انشر إعلان» وسيعمل بعد تسجيل الدخول.</p><button class="btn" onclick="initApp()">إعادة المحاولة</button></div>';
    }
    return;
  }
  try { me = await api('/api/me'); } catch (e) { me = null; }
  if (me) { try { const d = await api('/api/favorites'); favIds = new Set(d.listings.map(l => l.id)); } catch (e) { /* جلسة منتهية */ } }
  renderAuth(); refreshBadges();
  try {
    if ('serviceWorker' in navigator) {
      // v56: عند وصول تحديث جديد أعد تحميل الصفحة المفتوحة مرة واحدة حتى لا تبقى نسخة قديمة على الجوال
      var hadController = !!navigator.serviceWorker.controller;
      var swReloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (hadController && !swReloaded) { swReloaded = true; location.reload(); }
      });
      navigator.serviceWorker.register('/sw.js').then(function (reg) {
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') reg.update().catch(function () {});
        });
      }).catch(function () {});
    }
  } catch (e) {}
  if (userNavigated) { show(currentView); return; }
  userNavigated = false;
  const resetToken = new URLSearchParams(location.search).get('reset');
  if (resetToken) { showReset(resetToken); userNavigated = false; return; }
  const adId = new URLSearchParams(location.search).get('ad');
  if (adId) { show('home'); Promise.resolve().then(function () { return detail(adId); }).catch(function () { show('home'); }); }
  else show('home');
  userNavigated = false;
};
initApp();
