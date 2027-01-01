'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
// الشعار مضمّن Base64 في ملف نصي (أداة رفع GitHub لا تقبل الثنائيات) ويُفكّ مرة واحدة عند الإقلاع
const LOGO_BUFFERS = {};
try {
  const logoData = require('../public/logo-data');
  for (const name of Object.keys(logoData)) LOGO_BUFFERS[name] = Buffer.from(logoData[name], 'base64');
} catch (e) { /* عند غياب الملف نرجع لملفات public الثنائية إن وُجدت */ }

// الأقسام الظاهرة للمستخدم فقط (طلب Obud 2026-12-24): 13 قسمًا
const CATEGORIES = [
  { id: 'cars', name: 'سيارات', icon: '🚗' },
  { id: 'electronics', name: 'أجهزة', icon: '📱' },
  { id: 'animals', name: 'حيوانات', icon: '🐾' },
  { id: 'realestate', name: 'عقارات', icon: '🏠' },
  { id: 'furniture', name: 'أثاث', icon: '🛋️' },
  { id: 'cosmetics', name: 'مستحضرات تجميل', icon: '💄' },
  { id: 'equipment', name: 'معدات', icon: '🏗️' },
  { id: 'kitchenware', name: 'أواني منزلية', icon: '🍳' },
  { id: 'fashion', name: 'ملابس وأزياء', icon: '👗' },
  { id: 'watches', name: 'ساعات ومجوهرات', icon: '⌚' },
  { id: 'gaming', name: 'ألعاب إلكترونية', icon: '🎮' },
  { id: 'services', name: 'خدمات', icon: '🛠️' },
  { id: 'jobs', name: 'وظائف', icon: '💼' },
];
// أقسام قديمة أُزيلت من الواجهة/القوائم: بياناتها تبقى محفوظة ولا تظهر افتراضيًا
const LEGACY_CATEGORIES = [
  { id: 'other', name: 'أخرى', icon: '📦' },
];
const VISIBLE_CATEGORY_IDS = CATEGORIES.map(c => c.id);
const isVisibleCategory = (id) => VISIBLE_CATEGORY_IDS.includes(id);
// لا مزاد رسمي في أي قسم (v28، قرار Obud): البائع يعرض السلعة بسعر،
// والناس تزايد/تسوم في التعليقات، والشراء أو قبول العرض يتم بالضمان.
const NO_AUCTION_CATEGORIES = CATEGORIES.map(c => c.id);
const NO_AUCTION_ERROR = 'لا يوجد مزاد رسمي في غالي — انشر إعلانك بسعر ثابت، والناس تزايد/تسوم في التعليقات، والشراء أو قبول العرض يتم بالضمان';
// v37: باقات تمييز الإعلان (دفع محاكاة) — السعر والمدة من السيرفر فقط، لا من العميل.
const FEATURED_PACKAGES = [
  { id: 'day', days: 1, price: 9, label: 'يوم واحد' },
  { id: 'week', days: 7, price: 29, label: 'أسبوع (7 أيام)' },
  { id: 'month', days: 30, price: 49, label: 'شهر (30 يومًا)' },
  { id: 'year', days: 365, price: 299, label: 'سنة (365 يومًا)' },
];
// v35: كلمات محظورة افتراضية — دفع خارج المنصة + شتائم شائعة (منها شتائم الأم والأب).
// تُدمج مرة واحدة في الإعدادات المخزنة (علامة الإصدار أدناه) دون مسح قائمة الأدمن،
// وبعد الدمج يستطيع الأدمن حذف أي عبارة فلا تعود عند إعادة التشغيل.
const BANNED_WORDS_DEFAULTS_VERSION = 35;
const DEFAULT_BANNED_WORDS = [
  // دفع/تحويل خارج المنصة (يبقى كما كان)
  'حوّل خارج التطبيق', 'تحويل خارج التطبيق', 'ادفع خارج المنصة',
  // شتائم الأم والأب والعائلة وصيغها الشائعة
  'ابن الكلب', 'يابن الكلب', 'يا ابن الكلب', 'ولد الكلب', 'ابن الوسخة', 'ابن الشرموطة',
  'ابن القحبة', 'ابن العاهرة', 'ابن الزنا', 'ابن الحرام', 'بنت الحرام', 'بنت الكلب',
  'كس أمك', 'كس أختك', 'نيك أمك', 'يلعن أمك', 'يلعن أبوك', 'يلعن أختك',
  'أمك شرموطة', 'أمك قحبة', 'أبوك كلب', 'أخو الشرموطة', 'أخو القحبة',
  // ألفاظ بذيئة/جنسية شائعة وصيغها
  'شرموط', 'شرموطة', 'شراميط', 'قحبة', 'قحاب', 'عاهرة', 'عاهرات', 'مومس',
  'منيك', 'منيكة', 'نيك', 'كس', 'زب', 'طيز', 'خول', 'ديوث', 'قواد', 'فاجرة', 'زانية',
  // إهانات عامة شائعة (بصيغ لا تصطدم بإعلانات الحيوانات/الوصف العادي)
  'يا كلب', 'يا حمار', 'يا خنزير', 'يا وسخ', 'يا قذر', 'يا واطي', 'يا سافل',
  'حقير', 'سافل', 'منحط', 'نذل', 'خسيس', 'جبان', 'كذاب', 'نصاب', 'حرامي',
  'زبالة', 'تافه', 'غبي', 'أحمق', 'معتوه', 'مخنث', 'لعين', 'ملعون',
];
// تطبيع للمطابقة فقط: تشكيل وتطويل وأشكال الألف/التاء/الياء وتكرار الحروف والترقيم،
// فيُمسك «أمّك» و«امك» و«شرموطه» و«شرموووطة» بصيغة واحدة.
function normalizeBannedText(text) {
  return String(text == null ? '' : text).toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/(.)\1+/g, '$1')
    .trim();
}
function bannedWordPattern(word) {
  const norm = normalizeBannedText(word);
  if (!norm) return null;
  const body = norm.split(' ').map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s*');
  // حدود كلمة مع سماح بحروف العطف/الجر الملتصقة قبلها ولواحق جمع/ضمير بعدها،
  // حتى لا تُحجب كلمات بريئة تحوي العبارة مصادفة (مثل «عكس إمكانية»).
  return new RegExp('(?:^|[^\\p{L}\\p{N}]|[وفبل])' + body +
    '(?:ات|ين|ون|ها|هم|كم|نا|ه|ي|ك)?(?=$|[^\\p{L}\\p{N}])', 'u');
}
const NO_AUCTION_ERRORS = {
  services: 'الخدمات بسعر خدمة ثابت — لا مزاد رسمي عليها، حدد سعر خدمتك وانشرها',
  jobs: 'الوظائف للإعلانات والتواصل فقط — لا مزاد رسمي ولا شراء بالضمان عليها',
  realestate: 'العقارات للإعلانات والتواصل فقط حاليًا — لا مزاد رسمي ولا عربون ولا عمولة ولا شراء بالضمان عليها',
};
// v61: أقسام تواصل فقط (إعلانات ومحادثة/تعليقات، بلا عروض سعر وبلا ضمان/عربون/عمولة).
// العقار مؤقتًا حتى ترتيب ترخيص الوساطة العقارية؛ والوظائف كما كانت.
const CONTACT_ONLY_CATEGORIES = ['jobs', 'realestate'];
const isContactOnlyCategory = (id) => CONTACT_ONLY_CATEGORIES.includes(id);
const CONTACT_ONLY_ERRORS = {
  jobs: 'الوظائف للإعلانات والتواصل فقط — لا عروض سعر ولا دفع ضمان عليها، راسل المعلن داخل التطبيق',
  realestate: 'العقارات للإعلانات والتواصل فقط حاليًا — لا عروض سعر ولا عربون ولا عمولة ولا دفع ضمان عليها، راسل المعلن داخل التطبيق',
};
// كل مدن ومحافظات السعودية (المناطق الثلاث عشرة) — الأسماء الأولى كما كانت حتى لا تتأثر الإعلانات الحالية
const CITIES = [
  // المدن الحالية
  'الرياض', 'جدة', 'مكة المكرمة', 'المدينة المنورة', 'الدمام', 'الخبر', 'الطائف', 'تبوك', 'أبها', 'حائل', 'القصيم', 'جازان',
  // منطقة الرياض
  'الدرعية', 'الخرج', 'الدوادمي', 'المجمعة', 'القويعية', 'وادي الدواسر', 'الأفلاج', 'الزلفي', 'شقراء', 'حوطة بني تميم', 'عفيف', 'السليل', 'ضرما', 'المزاحمية', 'رماح', 'ثادق', 'حريملاء', 'الحريق', 'الغاط', 'مرات',
  // منطقة مكة المكرمة
  'رابغ', 'القنفذة', 'الليث', 'الجموم', 'خليص', 'الكامل', 'الخرمة', 'رنية', 'تربة', 'المويه', 'ميسان', 'أضم', 'العرضيات', 'بحرة',
  // منطقة المدينة المنورة
  'ينبع', 'العلا', 'المهد', 'الحناكية', 'بدر', 'خيبر', 'العيص', 'وادي الفرع',
  // منطقة القصيم
  'بريدة', 'عنيزة', 'الرس', 'المذنب', 'البكيرية', 'البدائع', 'الأسياح', 'النبهانية', 'الشماسية', 'عيون الجواء', 'رياض الخبراء', 'عقلة الصقور', 'ضرية',
  // المنطقة الشرقية
  'الظهران', 'الأحساء', 'الهفوف', 'المبرز', 'القطيف', 'الجبيل', 'حفر الباطن', 'الخفجي', 'رأس تنورة', 'بقيق', 'النعيرية', 'قرية العليا', 'العديد',
  // منطقة عسير
  'خميس مشيط', 'بيشة', 'النماص', 'محايل عسير', 'ظهران الجنوب', 'سراة عبيدة', 'رجال ألمع', 'بلقرن', 'أحد رفيدة', 'تثليث', 'البرك', 'بارق', 'المجاردة', 'تنومة', 'طريب', 'الحرجة', 'الفرشة',
  // منطقة تبوك
  'ضباء', 'الوجه', 'أملج', 'حقل', 'تيماء', 'البدع',
  // منطقة حائل
  'بقعاء', 'الغزالة', 'الشنان', 'الحائط', 'السليمي', 'الشملي', 'موقق', 'سميراء',
  // منطقة الحدود الشمالية
  'عرعر', 'رفحاء', 'طريف', 'العويقيلة',
  // منطقة جازان
  'صبيا', 'أبو عريش', 'صامطة', 'بيش', 'الدرب', 'الحرث', 'ضمد', 'الريث', 'الدائر', 'العيدابي', 'العارضة', 'أحد المسارحة', 'فرسان', 'فيفا', 'هروب', 'الطوال',
  // منطقة نجران
  'نجران', 'شرورة', 'حبونا', 'بدر الجنوب', 'يدمة', 'ثار', 'خباش', 'الخرخير',
  // منطقة الباحة
  'الباحة', 'بلجرشي', 'المندق', 'المخواة', 'قلوة', 'العقيق', 'القرى', 'غامد الزناد', 'الحجرة', 'بني حسن',
  // منطقة الجوف
  'سكاكا', 'القريات', 'دومة الجندل', 'طبرجل',
];
// خدمات النقل: سطحات سيارات ونقل عفش وحيوانات ونقل عام — مجانًا في البداية (عمولة 0%)؛
// لإعادة تفعيل العمولة لاحقًا غيّر TRANSPORT_COMMISSION_RATE فقط (مثلًا 0.05) وستتحدث الحسابات والإشعارات.
const TRANSPORT_TYPES = [
  { id: 'car_carrier', name: 'سطحة نقل سيارات', icon: '🚛' },
  { id: 'furniture', name: 'سيارة نقل عفش', icon: '🚚' },
  { id: 'animals', name: 'نقل حيوانات', icon: '🐾' },
  { id: 'general', name: 'نقل عام', icon: '📦' },
];
const TRANSPORT_COMMISSION_RATE = 0;
// v64 عمولة المنصة على سعر السلعة فقط (بدون الشحن): COMMISSION_RATE
// (2% افتراضيًا) وبحد أدنى 5 ر.س، ولا تتجاوز العمولة سعر السلعة أبدًا.
const COMMISSION_MIN = 5;
// رسوم الحماية والدفع: بند منفصل يدفعه المشتري فوق السعر والشحن، لا يُخصم من
// عمولة المنصة ولا من مستحقات البائع. القيمة الحالية محاكاة تقديرية 1% من سعر
// السلعة فقط، وتُستبدل برسوم مزوّد الدفع المرخّص الفعلية قبل الإطلاق الحقيقي.
const PROTECTION_FEE_RATE = 0.01;
// v60/v61/v65 عربون السيارات: قسم السيارات لا يُحجز فيه سعر السيارة كاملًا؛ يدفع المشتري
// عربونًا محجوزًا = 2% من سعر السيارة بحد أدنى 200 ر.س وبحد أدنى 200 ر.س وبحد أقصى 5000 ر.س ولا يتجاوز سعرها (= عمولة المنصة)، وباقي السعر ونقل
// الملكية يتمّان خارج التطبيق بعد المعاينة/الفحص. تمت البيعة (تأكيد الطرفين أو
// مرور 3 أيام دون اعتراض/نزاع) => العربون عمولة للمنصة. انسحاب المشتري دون سبب
// => العربون للبائع تعويضًا. انسحاب البائع أو مخالفة الوصف => العربون يرجع للمشتري.
const CAR_DEPOSIT_RATE = 0.02;
const CAR_DEPOSIT_MIN = 200;
const CAR_DEPOSIT_CAP = 5000;
const CAR_DEPOSIT_DAYS = 3;
const transportTypeOf = (type) => TRANSPORT_TYPES.find(t => t.id === type) || null;
// مواصفات حسب القسم (v4، وأنواع كل قسم موسّعة v71): تُحفظ في الإعلان وتُعرض ويُصفّى بها
// أول حقل select في كل قسم هو «النوع» الذي تظهر أزراره للتصفية مثل العقارات (v70).
const SPEC_FIELDS = {
  cars: [
    { key: 'carType', label: 'نوع السيارة', type: 'select', options: ['سيدان', 'جيب', 'دفع رباعي', 'بيك أب', 'هاتشباك', 'كوبيه', 'مكشوفة', 'فان', 'ميني فان', 'شاحنة', 'دباب', 'أخرى'] },
    { key: 'brand', label: 'شركة السيارة', type: 'carBrand' },
    { key: 'model', label: 'اسم السيارة (الموديل)', type: 'carModel' },
    { key: 'year', label: 'سنة الصنع', type: 'number', min: 1950, max: 2100 },
    { key: 'gear', label: 'القير', type: 'select', options: ['أوتوماتيك', 'عادي', 'CVT'] },
    { key: 'mileage', label: 'الممشى (كم)', type: 'number', min: 0 },
  ],
  realestate: [
    { key: 'propertyType', label: 'نوع العقار', type: 'select', options: ['شقة', 'فيلا', 'دوبلكس', 'دور', 'أرض', 'مزرعة', 'استراحة', 'شاليه', 'عمارة', 'قصر', 'بنتهاوس', 'استوديو', 'محل', 'معرض', 'مكتب', 'مستودع', 'ورشة', 'أخرى'] },
    { key: 'dealType', label: 'للبيع أو للإيجار', type: 'select', options: ['للبيع', 'للإيجار'] },
    { key: 'rooms', label: 'عدد الغرف', type: 'number', min: 0 },
    { key: 'area', label: 'المساحة (م²)', type: 'number', min: 0 },
    { key: 'district', label: 'الحي', type: 'text', placeholder: 'مثال: النرجس' },
  ],
  electronics: [
    { key: 'deviceType', label: 'نوع الجهاز', type: 'select', options: ['جوال', 'تابلت', 'لابتوب', 'كمبيوتر', 'تلفزيون', 'ثلاجة', 'غسالة', 'مكيف', 'فرن', 'ميكروويف', 'كاميرا', 'سماعات', 'ساعة ذكية', 'طابعة', 'أجهزة مطبخ', 'أخرى'] },
    { key: 'brand', label: 'الشركة', type: 'text', placeholder: 'مثال: آيفون / سامسونج / إل جي' },
    { key: 'capacity', label: 'السعة', type: 'select', options: ['64GB', '128GB', '256GB', '512GB', '1TB', 'أخرى'] },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل', 'يحتاج صيانة'] },
  ],
  animals: [
    { key: 'animalType', label: 'النوع', type: 'select', options: ['قطط', 'كلاب', 'طيور', 'خيول', 'إبل', 'أغنام', 'ماعز', 'أبقار', 'أسماك', 'أرانب', 'زواحف', 'مستلزمات حيوانات', 'أخرى'] },
    { key: 'age', label: 'العمر', type: 'text', placeholder: 'مثال: 6 شهور / سنتان' },
    { key: 'gender', label: 'الجنس', type: 'select', options: ['ذكر', 'أنثى'] },
  ],
  furniture: [
    { key: 'furnitureType', label: 'النوع', type: 'select', options: ['كنب', 'غرفة نوم', 'سرير', 'طاولات', 'كراسي', 'دواليب', 'مكاتب', 'مجلس', 'سفرة', 'مطبخ', 'ستائر', 'سجاد', 'إضاءة', 'ديكور', 'أثاث حديقة', 'أخرى'] },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل', 'يحتاج صيانة'] },
  ],
  cosmetics: [
    { key: 'cosmeticType', label: 'النوع', type: 'select', options: ['عطور', 'مكياج', 'عناية بالبشرة', 'عناية بالشعر', 'عناية بالجسم', 'أظافر', 'أدوات تجميل', 'منتجات رجالية', 'أخرى'] },
    { key: 'brand', label: 'الماركة', type: 'text', placeholder: 'مثال: ديور / لوريال' },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'مستعمل'] },
  ],
  equipment: [
    { key: 'equipmentType', label: 'النوع', type: 'select', options: ['صناعية', 'بناء', 'زراعية', 'ورش', 'مولدات', 'رافعات', 'حفارات', 'معدات ثقيلة', 'أدوات كهربائية', 'معدات مطاعم', 'معدات طبية', 'أخرى'] },
    { key: 'brand', label: 'الماركة', type: 'text', placeholder: 'مثال: كاتربيلر / بوش' },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل', 'يحتاج صيانة'] },
  ],
  kitchenware: [
    { key: 'kitchenType', label: 'النوع', type: 'select', options: ['قدور', 'مقالي', 'صحون', 'أكواب', 'أدوات طبخ', 'أطقم سفرة', 'أجهزة مطبخ', 'تخزين وتنظيم', 'ترامس وضيافة', 'أخرى'] },
    { key: 'material', label: 'المادة', type: 'select', options: ['ستانلس', 'ألمنيوم', 'سيراميك', 'زجاج', 'بلاستيك', 'خشب', 'أخرى'] },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل'] },
  ],
  fashion: [
    { key: 'fashionType', label: 'النوع', type: 'select', options: ['رجالي', 'نسائي', 'أطفال', 'عبايات', 'فساتين', 'أحذية', 'حقائب', 'إكسسوارات', 'ملابس رياضية', 'ثياب وشماغ', 'أخرى'] },
    { key: 'size', label: 'المقاس', type: 'text', placeholder: 'مثال: L / 42 / مقاس واحد' },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل'] },
  ],
  watches: [
    { key: 'watchType', label: 'النوع', type: 'select', options: ['ساعات', 'ساعات رجالية', 'ساعات نسائية', 'ذهب', 'ألماس', 'فضة', 'أحجار كريمة', 'مجوهرات', 'خواتم', 'سلاسل', 'أخرى'] },
    { key: 'brand', label: 'الماركة', type: 'text', placeholder: 'مثال: رولكس / أوميغا / لازوردي' },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل'] },
  ],
  gaming: [
    { key: 'gamingType', label: 'النوع', type: 'select', options: ['أجهزة ألعاب', 'ألعاب', 'حسابات', 'إكسسوارات', 'يد تحكم', 'سماعات ألعاب', 'كراسي ألعاب', 'بطاقات شحن', 'أخرى'] },
    { key: 'platform', label: 'المنصة', type: 'select', options: ['بلايستيشن', 'إكس بوكس', 'نينتندو', 'كمبيوتر', 'جوال'] },
    { key: 'condition', label: 'الحالة', type: 'select', options: ['جديد', 'شبه جديد', 'مستعمل ممتاز', 'مستعمل'] },
  ],
  services: [
    { key: 'serviceType', label: 'نوع الخدمة', type: 'select', options: ['صيانة', 'سباكة', 'كهرباء', 'تكييف', 'نقل عفش', 'تنظيف', 'تصوير', 'تصميم', 'تعليم', 'مقاولات', 'حدائق', 'سيارات', 'تجميل', 'مناسبات', 'أخرى'] },
  ],
  jobs: [
    { key: 'jobField', label: 'نوع الوظيفة / المجال', type: 'select', options: ['مبيعات', 'محاسبة', 'إدارة', 'تسويق', 'تقنية معلومات', 'هندسة', 'طب وتمريض', 'تعليم', 'سائق', 'توصيل', 'مطاعم وضيافة', 'خدمة عملاء', 'أمن وحراسة', 'عمالة وحرف', 'أخرى'] },
    { key: 'workType', label: 'الدوام', type: 'select', options: ['كامل', 'جزئي', 'عن بعد'] },
  ],
};

// شركات السيارات وموديلاتها الشائعة في السعودية: اختيار متسلسل في النشر والتعديل والبحث
const CAR_MAKES = {
  'تويوتا': ['كامري','كورولا','يارس','أفالون','لاندكروزر','برادو','راف فور','هايلكس','فورتشنر','إنوفا','هايس','كريسيدا','أوريون','راش','فيلوز','كراون','سوبرا','FJ كروزر','سيكويا','تندرا','تاكوما'],
  'لكزس': ['ES','LS','LX','RX','NX','GX','IS','GS','RC','LC','UX','LM'],
  'هيونداي': ['أكسنت','إلنترا','سوناتا','أزيرا','توسان','سانتافي','باليسيد','كونا','كريتا','فيلوستر','H1','ستاريا','أيونيك','i10','i30'],
  'كيا': ['ريو','سيراتو','K5','K8','كادينزا','سبورتاج','سورينتو','تيلورايد','سيلتوس','سونتوس','كارنيفال','بيكانتو','ستينجر','سول'],
  'نيسان': ['صني','ألتيما','مكسيما','باترول','إكستريل','قشقاي','كيكس','بيك أب','نافارا','أرمادا','سينترا','جوك','مورانو','Z','GT-R'],
  'شفروليه': ['سبارك','ماليبو','إمبالا','تاهو','سوبربان','سيلفرادو','كابتيفا','ترافرس','أفيو','كروز','أوبترا','كامارو','كورفيت','كولورادو','جروف','بليزر'],
  'فورد': ['فيوجن','توروس','موستانج','F-150','رينجر','إكسبلورر','إكسبيدشن','إيدج','إسكيب','برونكو','تيريتوري','إيفرست','فيجو'],
  'مرسيدس': ['A-Class','C-Class','E-Class','S-Class','CLA','CLS','GLA','GLC','GLE','GLS','G-Class','AMG GT','مايباخ','فيتو','سبرينتر','GLB','EQA','EQB','EQE','EQS','SL','SLC'],
  'بي إم دبليو': ['الفئة الأولى','الفئة الثالثة','الفئة الخامسة','الفئة السابعة','X1','X3','X4','X5','X6','X7','Z4','M3','M4','M5','iX','i7','الفئة الثانية','الفئة الرابعة','الفئة السادسة','الفئة الثامنة','i4','i5','XM'],
  'أودي': ['A3','A4','A5','A6','A7','A8','Q2','Q3','Q5','Q7','Q8','TT','R8','e-tron'],
  'هوندا': ['أكورد','سيفيك','سيتي','أوديسي','CR-V','HR-V','بايلوت','ريدجلاين','جاز'],
  'مازدا': ['مازدا 2','مازدا 3','مازدا 6','CX-3','CX-5','CX-9','CX-30','CX-60','BT-50','MX-5'],
  'ميتسوبيشي': ['لانسر','أتراج','ميراج','باجيرو','أوتلاندر','ASX','إكليبس كروس','L200','مونتيرو'],
  'إيسوزو': ['D-Max','MU-X','تروبر'],
  'جي إم سي': ['سييرا','يوكون','أكاديا','تيرين','كانيون','همر EV'],
  'دودج': ['تشارجر','تشالنجر','دورانجو','جورني','دارت'],
  'رام': ['1500','2500','3500','بروماستر'],
  'جيب': ['رانجلر','جراند شيروكي','شيروكي','كومباس','رينيجيد','جلاديتور','واجونير'],
  'لاند روفر': ['رينج روفر','رينج روفر سبورت','إيفوك','فيلار','ديفندر','ديسكفري','ديسكفري سبورت','فريلاندر'],
  'بورش': ['911','كايين','ماكان','باناميرا','تايكان','بوكستر','كايمان'],
  'فولكس واجن': ['جولف','باسات','جيتا','تيجوان','طوارق','تيرامونت','بولو','أرتيون','ID.4','ID.6'],
  'سوزوكي': ['سويفت','بالينو','سياز','فيتارا','جيمني','إرتيجا','ديزاير','ألتو'],
  'رينو': ['ميجان','تاليسمان','داستر','كوليوس','كابتشر','سيمبول','فلونس'],
  'بيجو': ['208','301','308','408','508','2008','3008','5008','لاندتريك'],
  'شانجان': ['ألسفن','إيدو','CS35','CS55','CS75','CS85','CS95','يوني-T','يوني-K','يوني-V','هنتر','CS75 بلس','CS35 بلس','بينني','لامور'],
  'جيلي': ['إمجراند','كولراي','أزكارا','توجيلا','مونجارو','أوكافانجو','ستاراي','بريفيس'],
  'هافال': ['H6','H9','جوليان','دارجو','H2','H5'],
  'إم جي': ['MG5','MG6','MG ZS','MG HS','MG RX5','MG RX8','MG GT','MG ONE'],
  'جيتور': ['X70','X90','داشينج','T2'],
  'شيري': ['أريزو 5','أريزو 6','أريزو 8','تيجو 2','تيجو 4','تيجو 4 برو','تيجو 7','تيجو 7 برو','تيجو 8','تيجو 8 برو','تيجو 8 برو ماكس'],
  'بي واي دي': ['هان','تانج','سونج','أتو 3','سيل','دولفين','تشين'],
  'كاديلاك': ['CT4','CT5','CT6','XT4','XT5','XT6','إسكاليد'],
  'لينكون': ['نافيجيتور','أفياتور','كورسير','نوتيلوس','كونتيننتال','MKZ'],
  'إنفينيتي': ['Q50','Q60','QX50','QX55','QX60','QX80'],
  'جينيسيس': ['G70','G80','G90','GV60','GV70','GV80'],
  'سوبارو': ['إمبريزا','ليجاسي','فورستر','أوتباك','XV','BRZ','WRX'],
  'كرايسلر': ['300','باسيفيكا'],
  'فيات': ['500','تيبو','دوبلو'],
  'سكودا': ['أوكتافيا','سوبيرب','كودياك','كاروك','فابيا'],
  'فولفو': ['S60','S90','XC40','XC60','XC90'],
  'تسلا': ['Model 3','Model Y','Model S','Model X','سايبرترك'],
  'جاك': ['J7','JS4','JS8','T8'],
  'جريت وول': ['وينجل','باور'],
  'أوبل': ['أسترا','إنسيجنيا','موكا','جراند لاند'],
  'سيتروين': ['C3','C4','C5 إيركروس'],
  'ميني': ['كوبر','كانتريمان','كلوبمان'],
  'مازيراتي': ['جيبلي','كواتروبورتي','ليفانتي','جريكالي'],
  'بنتلي': ['كونتيننتال','فلاينج سبير','بينتايجا'],
  'رولز رويس': ['فانتوم','جوست','كولينان','رايث'],
  'لامبورجيني': ['أوروس','هوراكان','ريفويلتو'],
  'فيراري': ['روما','بورتوفينو','SF90','بوروسانجوي'],
  // شركات إضافية معروفة في السوق السعودي: يابانية وكورية وأمريكية وألمانية وصينية وأوروبية وغيرها
  'دايهاتسو': ['تيريوس','سيريون','جران ماكس','هايجت'],
  'سانج يونج': ['تيفولي','كوراندو','ريكستون','موسو','توريس'],
  'ألفا روميو': ['جوليا','ستيلفيو','تونالي','جولييتا'],
  'جاكوار': ['XE','XF','XJ','E-Pace','F-Pace','F-Type','I-Pace'],
  'أستون مارتن': ['DB11','DB12','DBX','فانتاج'],
  'ماكلارين': ['720S','570S','GT','أرتورا'],
  'سيات': ['ليون','إبيزا','أتيكا','تاراكو'],
  'كوبرا': ['فورمينتور','ليون','بورن','أريكا'],
  'داسيا': ['داستر','لوجان','سانديرو','جوجر'],
  'دي إس': ['DS 3','DS 4','DS 7','DS 9'],
  'سمارت': ['فورتو','فورفور','سمارت #1','سمارت #3'],
  'بولستار': ['Polestar 2','Polestar 3','Polestar 4'],
  'لوتس': ['إميرا','إليتر','إيميا'],
  'تاتا': ['تياجو','نيكسون','هارير','سفاري','بانش'],
  'ماهيندرا': ['سكوربيو','XUV700','ثار','بيك أب'],
  'هونشي': ['H5','H9','HS5','HS7','E-HS9'],
  'جي إيه سي': ['GS3','GS4','GS8','إمكو','إمباو','GN8'],
  'بيستون': ['B70','T77','T99','T55'],
  'إكسيد': ['LX','TXL','VX','RX'],
  'أومودا': ['C5','S5','E5'],
  'جايكو': ['J5','J7','J8'],
  'تانك': ['تانك 300','تانك 500','تانك 700'],
  'أورا': ['جيد كات','فانكي كات','لايتنينج كات'],
  'زيكر': ['001','007','X','009','ميكس'],
  'نيو': ['ES6','ES8','ET5','ET7','EC6'],
  'إكس بينج': ['P7','P5','G6','G9','X9'],
  'لي أوتو': ['L6','L7','L8','L9','ميجا'],
  'لينك آند كو': ['01','02','03','05','06','09'],
  'دونج فينج': ['AX7','580','T5','ريتش','هيوج'],
  'فاو': ['بيستون B70','هونشي H5','جيفانج'],
  'بايك': ['BJ40','X55','D50','EU5'],
  'فوتون': ['تونلاند','سوفانا','تولاند'],
  'ماكسوس': ['T60','T90','D90','G50','V80'],
  'روي': ['RX5','RX8','i5','i6'],
  'ولينج': ['هونج جوانج','كابتيفا','ألماز'],
  'سكاي ويل': ['ET5','HT-i'],
  'فوياه': ['فري','دريم','باشن'],
  'آي إم': ['L6','L7','LS6','LS7'],
  'ديبال': ['S07','SL03','G318'],
  'أفاتر': ['11','12'],
  'نيتا': ['V','U','S','GT'],
  'ليب موتور': ['C10','C11','C16','T03'],
  'جاك موتورز': ['T6','T8','فيجاس','جراند أفينيو'],
  'ساوإيست': ['DX3','DX7','S07','S09'],
  'هايما': ['7X','8S','S5'],
  'جينبي': ['هايس','جرانسي'],
  'زد إكس أوتو': ['تيرانو','جراند تايجر'],
  'إم جي موتورز': ['MG5','MG6','MG ZS','MG HS'],
  'دايو': ['لانوس','نوبيرا','ليجانزا'],
  'همر': ['H2','H3','H1'],
  'بونتياك': ['جراند بري','G8','سولستيس'],
  'ساب': ['9-3','9-5'],
  'روفر': ['75','25','45'],
  'لادا': ['نيفا','جرانتا','فيستا'],
};

const CONFIRM_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const APP_VERSION = 8;
const ASSET_VERSION = 23;
// صور الإعلان: عدد مفتوح (طلب Obud 2026-12-26). الحماية على حجم كل صورة ومجموع طلب واحد،
// ويمكن إضافة المزيد بالتعديل على دفعات. MAX_IMAGES يبقى لصور المحادثة/أدلة النزاع فقط.
const MAX_IMAGES = 5;
const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_IMAGES_TOTAL_BYTES = 32 * 1024 * 1024;
const IMAGE_TYPES = {
  'image/png': { ext: 'png', magic: (b) => b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  'image/jpeg': { ext: 'jpg', magic: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  'image/webp': { ext: 'webp', magic: (b) => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  'image/gif': { ext: 'gif', magic: (b) => b.length > 6 && ['GIF87a', 'GIF89a'].includes(b.toString('ascii', 0, 6)) },
};

function seedListings() {
  const now = Date.now();
  const rows = [
    ['cars', 'تويوتا كامري 2021 فل كامل', 78000, 'الرياض', '🚗', 'كامري هايبرد، ممشى 85 ألف، صيانة وكالة، خالية من الحوادث، استمارة وفحص جديد.', { brand:'تويوتا', model:'كامري', year:2021, gear:'أوتوماتيك', mileage:85000 }],
    ['cars', 'هيونداي إلنترا 2020', 46500, 'جدة', '🚙', 'إلنترا أوتوماتيك، ممشى 120 ألف، مكيف بارد، جاهزة للنقل.', { brand:'هيونداي', model:'إلنترا', year:2020, gear:'أوتوماتيك', mileage:120000 }],
    ['electronics', 'آيفون 15 برو ماكس 256GB', 4200, 'الرياض', '📱', 'لون تيتانيوم، بطارية 94%، مع العلبة والشاحن، بدون خدوش.', { deviceType:'جوال', brand:'آيفون', capacity:'256GB', condition:'شبه جديد' }],
    ['electronics', 'سامسونج جالكسي S24 ألترا', 3650, 'الدمام', '📲', '512GB، قلم أصلي، ضمان محلي باقي 8 شهور.', { deviceType:'جوال', brand:'سامسونج', capacity:'512GB', condition:'مستعمل ممتاز' }],
    ['electronics', 'لابتوب ماك بوك إير M2', 3400, 'الخبر', '💻', 'رام 16GB، تخزين 512GB، دورات بطارية قليلة، حالة ممتازة.', { deviceType:'لابتوب', brand:'آبل', capacity:'512GB', condition:'مستعمل ممتاز' }],
    ['realestate', 'شقة للإيجار 3 غرف بحي النرجس', 38000, 'الرياض', '🏠', 'شقة جديدة، مدخلين، مطبخ راكب، موقف خاص، الإيجار سنوي.', { propertyType:'شقة', dealType:'للإيجار', rooms:3, area:140, district:'النرجس' }],
    ['realestate', 'فيلا دوبلكس للبيع بحي الياسمين', 1450000, 'جدة', '🏡', 'مساحة 300م، 5 غرف نوم، مجلس ومقلط، تشطيب راقي.', { propertyType:'فيلا', dealType:'للبيع', rooms:5, area:300, district:'الياسمين' }],
    ['furniture', 'كنب مجلس 7 مقاعد قماش', 1800, 'الطائف', '🛋️', 'كنب نظيف جدًا، استخدام سنة، لون بيج، مع الطاولات.', { furnitureType:'كنب', condition:'مستعمل ممتاز' }],
    ['furniture', 'غرفة نوم خشب زان كاملة', 5200, 'مكة المكرمة', '🛏️', 'سرير 180، دولاب 6 أبواب، تسريحة، خشب طبيعي ثقيل.', { furnitureType:'غرفة نوم', condition:'مستعمل ممتاز' }],
    ['animals', 'قطة شيرازي عمرها 6 شهور', 900, 'الرياض', '🐱', 'قطة أليفة، مطعّمة، متعودة على الليتر بوكس.', { animalType:'قطط', age:'6 شهور', gender:'أنثى' }],
    ['animals', 'ببغاء كاسكو متكلم', 2800, 'جدة', '🦜', 'كاسكو أفريقي، ينطق كلمات كثيرة، مع القفص.', { animalType:'طيور', age:'سنتان', gender:'ذكر' }],
    ['cosmetics', 'عطر فرنسي أصلي 100 مل', 450, 'الرياض', '💄', 'عطر جديد مختوم، ثبات وفوحان ممتاز، مع الفاتورة.', { cosmeticType:'عطور', brand:'ديور', condition:'جديد' }],
    ['equipment', 'مولد كهرباء ديزل 10 كيلو', 6800, 'الدمام', '🏗️', 'مولد بحالة ممتازة، صيانة دورية، مناسب للورش والمزارع.', { equipmentType:'صناعية', brand:'كاتربيلر', condition:'مستعمل ممتاز' }],
    ['kitchenware', 'طقم قدور ستانلس 10 قطع', 380, 'الخبر', '🍳', 'قدور ستانلس ثقيلة، استخدام خفيف، مع الأغطية.', { kitchenType:'قدور', material:'ستانلس', condition:'مستعمل ممتاز' }],
    ['electronics', 'تلفزيون سامسونج 65 بوصة 4K', 2300, 'أبها', '📺', 'شاشة نظيفة بدون خطوط، مع الريموت والقاعدة.', { deviceType:'تلفزيون', brand:'سامسونج', condition:'مستعمل ممتاز' }],
    ['fashion', 'عباية سوداء مطرزة مقاس 54', 280, 'الرياض', '👗', 'عباية جديدة بالتغليف، قماش كريب فاخر، مع الطرحة.', { fashionType:'عبايات', size:'54', condition:'جديد' }],
    ['watches', 'ساعة سويسرية أصلية مع الفاتورة', 9500, 'جدة', '⌚', 'ساعة أصلية مع العلبة والفاتورة وشهادة الضمان.', { watchType:'ساعات', brand:'أوميغا', condition:'شبه جديد' }],
    ['gaming', 'بلايستيشن 5 نسخة القرص', 1850, 'الدمام', '🎮', 'جهاز نظيف مع يدتين تحكم وثلاث ألعاب.', { gamingType:'أجهزة ألعاب', platform:'بلايستيشن', condition:'مستعمل ممتاز' }],
    ['services', 'نقل عفش داخل الرياض', 600, 'الرياض', '🛠️', 'نقل وفك وتركيب أثاث بأيدي فنيين، السعر حسب حجم النقلة.', { serviceType:'نقل عفش' }],
    ['jobs', 'مطلوب موظف مبيعات', 5000, 'الرياض', '💼', 'مطلوب موظف مبيعات لمعرض سيارات، خبرة سنتين، الراتب الشهري 5000 ريال.', { jobField:'مبيعات', workType:'كامل' }],
  ];
  const listings = rows.map((r, i) => ({
    id: 'seed-' + (i + 1), category: r[0], title: r[1], price: r[2], city: r[3], icon: r[4],
    description: r[5], sellerId: 'seed-seller-' + ((i % 4) + 1),
    sellerName: ['أبو فهد', 'أم سارة', 'خالد العتيبي', 'متجر النخبة'][i % 4],
    status: 'active', images: [], featuredUntil: null, specs: r[6] || {}, priceHistory: [], createdAt: now - (i + 1) * 3600e3,
    type: 'fixed', views: 0,
  }));
  listings.push({ id: 'seed-fixed-smartwatch', category: 'electronics', title: 'ساعة ذكية إصدار خاص', price: 800,
    city: 'الرياض', icon: '⌚',
    description: 'ساعة ذكية بحالة ممتازة مع العلبة. سوم في التعليقات أو اشترِ الآن بالضمان.',
    sellerId: 'seed-seller-4', sellerName: 'متجر النخبة', status: 'active', images: [], featuredUntil: null, specs: { deviceType:'أخرى', brand:'أخرى', condition:'شبه جديد' }, priceHistory: [],
    createdAt: now - 1800e3, type: 'fixed', views: 0 });
  return listings;
}

// رقم تواصل البائع: يُخزَّن بصيغة موحدة (+ اختياري ثم 9-15 رقمًا) ولا يظهر إلا باختيار صاحبه
function canonicalPhone(raw) {
  if (raw == null) return '';
  const digits = String(raw).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))
    .replace(/[۰-۹]/g, d => '۰۱۲۳۴۵۶۷۸۹'.indexOf(d))
    .replace(/[\s\-().]/g, '');
  if (!digits) return '';
  return /^\+?\d{9,15}$/.test(digits) ? digits : null;
}

function emptyStore() {
  return { users: [], sessions: [], listings: seedListings(), favorites: {}, orders: [], transactions: [],
    conversations: [], messages: [], offers: [], ratings: [], notifications: [], reports: [],
    bids: [], walletTransactions: [], savedSearches: [], verificationRequests: [], coupons: [], fraudFlags: [], auditLog: [], comments: [], follows: [], resetTokens: [],
    transportProviders: [], transportRequests: [], supportTickets: [],
    settings: { preModeration: false, bannedWords: [...DEFAULT_BANNED_WORDS], bannedWordsDefaultsVersion: BANNED_WORDS_DEFAULTS_VERSION, bannedWordAction: 'block' } };
}

function createApp(options = {}) {
  const dataFile = options.dataFile || process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'store.json');
  const uploadDir = options.uploadDir || process.env.UPLOAD_DIR || path.join(path.dirname(dataFile), 'uploads');
  const clampNum = (v, lo, hi, dflt) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
  const commissionRate = clampNum(options.commissionRate != null ? options.commissionRate
    : (process.env.COMMISSION_RATE != null ? process.env.COMMISSION_RATE : 0.02), 0, 0.5, 0.02);
  const adminToken = options.adminToken != null ? options.adminToken : (process.env.ADMIN_TOKEN || '');
  const shippingFee = options.shippingFee != null ? options.shippingFee
    : (process.env.SHIPPING_FEE != null ? clampNum(process.env.SHIPPING_FEE, 0, 10000, 30) : 30);
  const storePricePerMonth = options.storePricePerMonth != null ? options.storePricePerMonth
    : (process.env.STORE_PRICE_PER_MONTH != null ? clampNum(process.env.STORE_PRICE_PER_MONTH, 0, 100000, 49) : 49);
  const freeListingLimit = options.freeListingLimit != null ? options.freeListingLimit : 5;
  const storeListingLimit = options.storeListingLimit != null ? options.storeListingLimit : 50;
  const nowFn = options.now || (() => Date.now());
  const rateLimits = { listings: { max: 30, windowMs: 3600e3 }, messages: { max: 120, windowMs: 3600e3 }, bids: { max: 120, windowMs: 3600e3 }, offers: { max: 60, windowMs: 3600e3 }, orders: { max: 30, windowMs: 3600e3 }, topup: { max: 20, windowMs: 3600e3 }, reports: { max: 20, windowMs: 3600e3 }, uploads: { max: 60, windowMs: 3600e3 }, comments: { max: 30, windowMs: 3600e3 }, follows: { max: 60, windowMs: 3600e3 }, profile: { max: 60, windowMs: 3600e3 }, transport: { max: 30, windowMs: 3600e3 }, transportRequests: { max: 30, windowMs: 3600e3 }, support: { max: 10, windowMs: 3600e3 }, ...(options.rateLimits || {}) };
  const rateEvents = new Map();
  // v73 جدار حماية داخل التطبيق: حدود خشنة حسب IP فوق حدود المستخدم الموجودة،
  // حتى لا يخنق شبكة جوال مشتركة ولا يكسر الأدمن/جوجل/استعادة الإيميل.
  // الجدار الخارجي الحقيقي (WAF/Cloudflare) يبقى خطوة لاحقة مع دومين وحساب صاحب المشروع.
  const firewallLimits = {
    global: { max: 3000, windowMs: 60e3 },
    mutating: { max: 1000, windowMs: 60e3 },
    auth: { max: 300, windowMs: 15 * 60e3 },
    publish: { max: 300, windowMs: 3600e3 },
    messages: { max: 1000, windowMs: 3600e3 },
    reports: { max: 300, windowMs: 3600e3 },
    admin: { max: 1200, windowMs: 15 * 60e3 },
    probes: { max: 30, windowMs: 10 * 60e3 },
    ...(options.firewallLimits || {}),
  };
  const firewallEvents = new Map();
  const spamEvents = new Map();
  const spamRepeatLimit = options.spamRepeatLimit != null ? options.spamRepeatLimit : 8;
  const fetchImpl = options.fetchImpl || (typeof fetch === 'function' ? fetch : null);
  // ---- الحفظ الخارجي الدائم (اختياري، يُفعَّل بمتغيرات البيئة فقط) ----
  // Supabase: جدول ghali_state (حالة JSONB) + Storage bucket للصور، فيبقى الاثنان معًا بعد أي تحديث.
  // بدون هذه المتغيرات يعمل الوضع الحالي (ملف محلي) كما هو للتجربة المحلية.
  const supabaseUrl = String(options.supabaseUrl || process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const supabaseKey = options.supabaseKey || process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const supabaseBucket = options.supabaseBucket || process.env.SUPABASE_PHOTOS_BUCKET || 'ghali-photos';
  const stateId = options.stateId || process.env.GHALI_STATE_ID || 'main';
  const externalEnabled = !!(supabaseUrl && supabaseKey && fetchImpl);
  const persistence = { mode: externalEnabled ? 'supabase' : 'file', ready: !externalEnabled,
    loadFailed: false, lastError: null, lastSavedAt: null, pendingPhotos: 0 };
  // ---- دخول جوجل (اختياري، يُفعَّل بمتغيرات البيئة فقط، لا أسرار في الكود) ----
  const googleClientId = options.googleClientId || process.env.GOOGLE_CLIENT_ID || '';
  const googleClientSecret = options.googleClientSecret || process.env.GOOGLE_CLIENT_SECRET || '';
  const googleRedirectUriEnv = options.googleRedirectUri || process.env.GOOGLE_REDIRECT_URI || '';
  const publicBaseUrl = String(options.publicBaseUrl || process.env.PUBLIC_BASE_URL || '').replace(/\/+$/, '');
  const googleEnabled = !!(googleClientId && googleClientSecret && fetchImpl);
  // ---- استعادة كلمة المرور بالإيميل عبر Brevo (اختيارية، بمتغيرات البيئة فقط) ----
  // بدون BREVO_API_KEY + MAIL_FROM تبقى الميزة خامدة: رد عام دائمًا ولا يُرسل شيء.
  const brevoApiKey = options.brevoApiKey || process.env.BREVO_API_KEY || '';
  const mailFrom = String(options.mailFrom || process.env.MAIL_FROM || '').trim().toLowerCase();
  const mailFromName = String(options.mailFromName || process.env.MAIL_FROM_NAME || 'غالي').trim() || 'غالي';
  const appBaseUrl = (() => {
    const raw = String(options.appUrl || process.env.APP_URL || publicBaseUrl || '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    try { const u = new URL(raw); return (u.protocol === 'http:' || u.protocol === 'https:') ? raw : ''; }
    catch (e) { return ''; }
  })();
  const commissionPctText = () => String(Math.round(commissionRate * 10000) / 100);
  const commissionFor = (amount) => {
    const amt = Math.max(0, Number(amount) || 0);
    return round2(Math.min(amt, Math.max(COMMISSION_MIN, amt * commissionRate)));
  };
  const protectionFeeFor = (amount) => round2(Math.max(0, Number(amount) || 0) * PROTECTION_FEE_RATE);
  const carDepositFor = (amount) => { const amt = Math.max(0, Number(amount) || 0);
    return round2(Math.min(amt, CAR_DEPOSIT_CAP, Math.max(CAR_DEPOSIT_MIN, amt * CAR_DEPOSIT_RATE))); };
  const isCarDeposit = (o) => !!o && o.kind === 'car_deposit';
  const commissionRuleText = () => commissionPctText() + '% بحد أدنى ' + COMMISSION_MIN + ' ر.س';
  // اختيار الشحن في الصفقة: platform = شحن عن طريق التطبيق برسوم ثابتة،
  // agree = اتفاق الشاري والبائع على من يتكفل بالشحن/الاستلام بدون رسوم في التطبيق.
  // deliveryMethod القديم (shipping/pickup) يبقى للتوافق الخلفي ويُشتق منه الاختيار عند غيابه.
  const SHIPPING_METHOD_LABELS = { platform: 'شحن عن طريق التطبيق', agree: 'اتفاق مع البائع على الشحن/الاستلام' };
  const normalizeShippingMethod = (shippingMethod, deliveryMethod) =>
    shippingMethod === 'platform' || shippingMethod === 'agree' ? shippingMethod
      : (deliveryMethod === 'shipping' ? 'platform' : 'agree');
  const shippingMethodLabel = (shippingMethod, deliveryMethod) =>
    SHIPPING_METHOD_LABELS[normalizeShippingMethod(shippingMethod, deliveryMethod)];

  let store;
  try { store = JSON.parse(fs.readFileSync(dataFile, 'utf8')); }
  catch { store = emptyStore(); }
  function normalizeStore() {
  // ترقية بيانات v1 وv2 إلى v3
  for (const k of ['users', 'sessions', 'listings', 'orders', 'transactions', 'conversations', 'messages', 'offers', 'ratings', 'notifications', 'reports', 'bids', 'walletTransactions', 'savedSearches', 'verificationRequests', 'coupons', 'fraudFlags', 'auditLog', 'comments', 'follows', 'resetTokens', 'transportProviders', 'transportRequests', 'supportTickets'])
    if (!Array.isArray(store[k])) store[k] = [];
  if (!store.favorites || typeof store.favorites !== 'object') store.favorites = {};
  // رموز استعادة كلمة المرور: هاشات فقط، وتُحذف المنتهية/المستخدمة/المشوّهة عند أي ترقية/استعادة
  store.resetTokens = store.resetTokens.filter(x => x && typeof x.userId === 'string'
    && typeof x.tokenHash === 'string' && /^[a-f0-9]{64}$/.test(x.tokenHash)
    && typeof x.expiresAt === 'number' && x.expiresAt > nowFn() && !x.usedAt);
  // ترقية v3 إلى v4
  if (!store.settings || typeof store.settings !== 'object') store.settings = {};
  if (store.settings.preModeration === undefined) store.settings.preModeration = false;
  if (!Array.isArray(store.settings.bannedWords)) {
    store.settings.bannedWords = [...DEFAULT_BANNED_WORDS];
    store.settings.bannedWordsDefaultsVersion = BANNED_WORDS_DEFAULTS_VERSION;
  } else if (!(Number(store.settings.bannedWordsDefaultsVersion) >= BANNED_WORDS_DEFAULTS_VERSION)) {
    // v35: دمج الافتراضيات الجديدة مرة واحدة مع قائمة الأدمن الحالية دون حذف أي عبارة مخصصة،
    // وإزالة التكرار بعد التطبيع. علامة الإصدار تمنع إعادة إضافة ما يحذفه الأدمن لاحقًا.
    const seenBanned = new Set();
    store.settings.bannedWords = [...DEFAULT_BANNED_WORDS, ...store.settings.bannedWords]
      .map(w => (typeof w === 'string' ? w.trim().slice(0, 80) : ''))
      .filter(w => { const k = normalizeBannedText(w); if (!k || seenBanned.has(k)) return false; seenBanned.add(k); return true; })
      .slice(0, 250);
    store.settings.bannedWordsDefaultsVersion = BANNED_WORDS_DEFAULTS_VERSION;
  }
  if (!['block', 'flag'].includes(store.settings.bannedWordAction)) store.settings.bannedWordAction = 'block';
  for (const c of store.coupons) { if (!Array.isArray(c.usedBy)) c.usedBy = []; if (typeof c.usedCount !== 'number') c.usedCount = c.usedBy.length; if (c.active === undefined) c.active = true; }
  for (const u of store.users) {
    if (typeof u.walletBalance !== 'number') u.walletBalance = 0;
    if (u.verified === undefined) u.verified = false;
    if (u.store === undefined) u.store = null;
    if (!u.vacation || typeof u.vacation !== 'object') u.vacation = { active: false, message: '', until: null };
    u.email = typeof u.email === 'string' && u.email.trim() ? u.email.trim().toLowerCase() : null;
    if (u.googleSub === undefined) u.googleSub = null;
    u.logo = typeof u.logo === 'string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(u.logo) ? u.logo : null;
    u.phone = canonicalPhone(u.phone) || null;
    u.showPhone = !!(u.showPhone && u.phone);
    u.textOnlyContact = u.textOnlyContact === true;
  }
  for (const l of store.listings) {
    if (!Array.isArray(l.images)) l.images = [];
    if (l.featuredUntil === undefined) l.featuredUntil = null;
    if (!l.type) l.type = 'fixed';
    if (typeof l.views !== 'number') l.views = 0;
    if (!l.specs || typeof l.specs !== 'object') l.specs = {};
    if (!Array.isArray(l.priceHistory)) l.priceHistory = [];
    if (l.scheduledAt === undefined) l.scheduledAt = null;
    if (!l.publishedAt && l.status === 'active') l.publishedAt = l.createdAt || null;
    if (l.type === 'auction') {
      // v28: إعلان مزاد قديم يتحول لسعر ثابت (أعلى مزايدة سابقة أو سعر البداية)
      // دون حذف أي بيانات؛ حقول المزاد القديمة تبقى في التخزين للسجل فقط.
      const fixedPrice = Number(l.currentBid) > 0 ? Number(l.currentBid)
        : (Number(l.price) > 0 ? Number(l.price) : Number(l.startPrice));
      if (fixedPrice > 0) l.price = fixedPrice;
      l.type = 'fixed';
      l.auctionStatus = 'ended';
      if (l.status === 'ended') l.status = 'active'; // كان منتهيًا بالمزاد فقط
    }
  }
  for (const m of store.messages) { if (!Array.isArray(m.images)) m.images = []; if (typeof m.text !== 'string') m.text = ''; }
  for (const o of store.orders) {
    o.shippingMethod = normalizeShippingMethod(o.shippingMethod, o.deliveryMethod);
    o.deliveryMethod = o.shippingMethod === 'platform' ? 'shipping' : 'pickup';
    if (typeof o.shippingFee !== 'number') o.shippingFee = 0;
    if (typeof o.totalHeld !== 'number') o.totalHeld = o.amount + o.shippingFee;
    if (!o.paymentMethod) o.paymentMethod = 'direct';
    if (o.walletCharged === undefined) o.walletCharged = false;
    if (!o.shippingStatus) o.shippingStatus = o.status === 'shipped' ? 'shipped' : 'pending';
    if (typeof o.sellerPayout !== 'number') o.sellerPayout = o.sellerAmount + o.shippingFee;
    if (!Array.isArray(o.disputeEvidence)) o.disputeEvidence = [];
    if (!Array.isArray(o.disputeComments)) o.disputeComments = [];
    if (typeof o.couponDiscount !== 'number') o.couponDiscount = 0;
    if (o.couponCode === undefined) o.couponCode = null;
    if (!o.kind) o.kind = 'escrow';
    if (o.category === undefined) o.category = null;
    if (typeof o.depositAmount !== 'number') o.depositAmount = isCarDeposit(o) ? o.totalHeld : 0;
    if (o.depositRate === undefined) o.depositRate = isCarDeposit(o) ? CAR_DEPOSIT_RATE : null;
    if (o.depositCap === undefined) o.depositCap = isCarDeposit(o) ? CAR_DEPOSIT_CAP : null;
    if (o.depositMin === undefined) o.depositMin = isCarDeposit(o) ? CAR_DEPOSIT_MIN : null;
    if (o.buyerConfirmedSaleAt === undefined) o.buyerConfirmedSaleAt = null;
    if (o.sellerConfirmedSaleAt === undefined) o.sellerConfirmedSaleAt = null;
  }
  for (const o of store.offers) {
    o.shippingMethod = normalizeShippingMethod(o.shippingMethod, o.deliveryMethod);
    o.deliveryMethod = o.shippingMethod === 'platform' ? 'shipping' : 'pickup';
  }
  for (const b of store.bids) {
    b.shippingMethod = normalizeShippingMethod(b.shippingMethod, b.deliveryMethod);
    b.deliveryMethod = b.shippingMethod === 'platform' ? 'shipping' : 'pickup';
    // v28: إلغاء المزاد الرسمي — أي حجز محفظة لمزايدة قائمة يُعاد لصاحبه مرة واحدة
    if (b.status === 'leading') {
      b.status = 'cancelled';
      if (b.walletReserved && Number(b.reservedTotal) > 0) {
        const bidder = store.users.find(u => u.id === b.bidderId);
        if (bidder) {
          bidder.walletBalance = Math.round(((bidder.walletBalance || 0) + Number(b.reservedTotal)) * 100) / 100;
          store.walletTransactions.push({ id: 'wtx-' + crypto.randomBytes(8).toString('hex'), userId: bidder.id,
            type: 'bid_release', amount: Number(b.reservedTotal), balanceAfter: bidder.walletBalance,
            note: 'إعادة حجز مزايدة قديمة «' + (b.listingTitle || '') + '» بعد إلغاء المزاد الرسمي — السوم الآن في التعليقات (محاكاة)',
            refId: b.listingId || null, at: nowFn(), demo: true });
          store.notifications.push({ id: 'notif-' + crypto.randomBytes(8).toString('hex'), userId: bidder.id,
            type: 'auction', text: 'أُلغي المزاد الرسمي في غالي وأُعيد حجز مزايدتك على «' + (b.listingTitle || '') + '» إلى محفظتك. السوم الآن في تعليقات الإعلان.',
            refId: b.listingId || null, read: false, at: nowFn() });
        }
        b.walletReserved = false;
      }
    }
  }
  // خدمات النقل: تنظيف البيانات القديمة/المستعادة — رقم غير صالح يُحذف ويُقفل إظهاره،
  // والعمولة تُعاد حسابها من السعر المتفق عليه حتى لا تحمل البيانات أرقامًا متناقضة.
  const seenProviderUsers = new Set();
  store.transportProviders = store.transportProviders.filter(p => {
    if (!p || typeof p.id !== 'string' || typeof p.userId !== 'string') return false;
    if (!store.users.some(u => u.id === p.userId) || seenProviderUsers.has(p.userId)) return false;
    seenProviderUsers.add(p.userId);
    p.type = transportTypeOf(p.type) ? p.type : 'general';
    p.city = CITIES.includes(p.city) ? p.city : '';
    p.phone = canonicalPhone(p.phone) || null;
    p.showPhone = !!(p.showPhone && p.phone);
    p.description = typeof p.description === 'string' ? p.description.slice(0, 1000) : '';
    p.active = p.active !== false;
    if (typeof p.createdAt !== 'number') p.createdAt = nowFn();
    if (typeof p.updatedAt !== 'number') p.updatedAt = p.createdAt;
    return true;
  });
  store.transportRequests = store.transportRequests.filter(r => {
    if (!r || typeof r.id !== 'string' || typeof r.providerId !== 'string'
      || typeof r.providerUserId !== 'string' || typeof r.customerId !== 'string') return false;
    if (!['pending', 'accepted', 'declined'].includes(r.status)) r.status = 'pending';
    r.fromCity = CITIES.includes(r.fromCity) ? r.fromCity : '';
    r.toCity = CITIES.includes(r.toCity) ? r.toCity : '';
    r.what = typeof r.what === 'string' ? r.what.slice(0, 200) : '';
    r.notes = typeof r.notes === 'string' ? r.notes.slice(0, 1000) : '';
    if (r.status === 'accepted' && Number(r.agreedPrice) > 0) {
      r.agreedPrice = Math.round(Number(r.agreedPrice) * 100) / 100;
      r.commissionRate = TRANSPORT_COMMISSION_RATE;
      r.commissionAmount = Math.round(r.agreedPrice * TRANSPORT_COMMISSION_RATE * 100) / 100;
      r.providerNet = Math.round((r.agreedPrice - r.commissionAmount) * 100) / 100;
    } else {
      if (r.status === 'accepted') r.status = 'pending';
      r.agreedPrice = null; r.commissionRate = TRANSPORT_COMMISSION_RATE;
      r.commissionAmount = null; r.providerNet = null;
    }
    r.simulated = true;
    if (typeof r.createdAt !== 'number') r.createdAt = nowFn();
    if (r.respondedAt === undefined) r.respondedAt = null;
    return true;
  });

  }
  normalizeStore();

  function persistLocal() {
    fs.mkdirSync(path.dirname(dataFile), { recursive: true, mode: 0o700 });
    const tmp = dataFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), { mode: 0o600 });
    fs.renameSync(tmp, dataFile);
  }
  // المفاتيح الجديدة sb_secret_ ليست JWT: تُرسل في apikey فقط. القديمة service_role تُرسل في الاثنين.
  const sbHeaders = (extra) => Object.assign(
    supabaseKey.indexOf('sb_') === 0 ? { apikey: supabaseKey } : { apikey: supabaseKey, Authorization: 'Bearer ' + supabaseKey },
    extra || {});
  let externalSaveChain = Promise.resolve();
  let externalSnapshot = null;
  function scheduleExternalSave() {
    if (!externalEnabled || persistence.loadFailed) return; // لا نكتب فوق بيانات خارجية لم نقرأها
    externalSnapshot = JSON.stringify(store);
    externalSaveChain = externalSaveChain.then(async () => {
      if (externalSnapshot == null) return;
      const body = externalSnapshot; externalSnapshot = null;
      try {
        const r = await fetchImpl(supabaseUrl + '/rest/v1/ghali_state?on_conflict=id', {
          method: 'POST',
          headers: sbHeaders({ 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }),
          body: JSON.stringify([{ id: stateId, state: JSON.parse(body), updated_at: new Date(nowFn()).toISOString() }]),
        });
        if (!r.ok) throw new Error('Supabase state save HTTP ' + r.status);
        persistence.lastSavedAt = nowFn(); persistence.lastError = null;
      } catch (e) {
        persistence.lastError = 'state-save: ' + e.message;
        console.error('Ghali persistence:', persistence.lastError);
        if (externalSnapshot == null) externalSnapshot = body; // إعادة محاولة مع الحفظ التالي/التفريغ
      }
    });
  }
  const photoUploads = new Map(); // name -> {buf, type}
  function queuePhotoUpload(name, buf, type) {
    if (!externalEnabled) return;
    photoUploads.set(name, { buf, type });
    persistence.pendingPhotos = photoUploads.size;
    externalSaveChain = externalSaveChain.then(async () => {
      const item = photoUploads.get(name);
      if (!item) return;
      try {
        const r = await fetchImpl(supabaseUrl + '/storage/v1/object/' + encodeURIComponent(supabaseBucket) + '/' + encodeURIComponent(name), {
          method: 'POST', headers: sbHeaders({ 'Content-Type': item.type, 'x-upsert': 'true' }), body: item.buf,
        });
        if (!r.ok) throw new Error('Supabase photo upload HTTP ' + r.status);
        photoUploads.delete(name); persistence.pendingPhotos = photoUploads.size;
      } catch (e) {
        persistence.lastError = 'photo-upload: ' + e.message;
        console.error('Ghali persistence:', persistence.lastError);
      }
    });
  }
  async function flushPersistence() {
    scheduleExternalSave();
    await externalSaveChain;
    return { mode: persistence.mode, ready: persistence.ready, loadFailed: persistence.loadFailed,
      lastError: persistence.lastError, lastSavedAt: persistence.lastSavedAt, pendingPhotos: photoUploads.size };
  }
  function persist() {
    persistLocal();
    scheduleExternalSave();
  }
  // التحميل الخارجي عند الإقلاع: إن وُجدت حالة خارجية نعتمدها، وإن لم توجد نرفع الحالة المحلية الحالية
  // كترحيل أول مرة (لا فقدان). عند فشل القراءة نوقف الكتابة الخارجية حتى لا نمسح بيانات لم نقرأها.
  const readyPromise = (async () => {
    if (!externalEnabled) { persistLocal(); return persistence; }
    try {
      const r = await fetchImpl(supabaseUrl + '/rest/v1/ghali_state?id=eq.' + encodeURIComponent(stateId) + '&select=state',
        { headers: sbHeaders({ Accept: 'application/json' }) });
      if (!r.ok) throw new Error('Supabase state load HTTP ' + r.status);
      const rows = await r.json();
      if (Array.isArray(rows) && rows[0] && rows[0].state && typeof rows[0].state === 'object') {
        store = rows[0].state;
        normalizeStore();
      }
      persistence.ready = true;
      persist(); // كاش محلي + ترحيل/تثبيت الحالة الخارجية
      await flushPersistence();
    } catch (e) {
      persistence.loadFailed = true; persistence.ready = false;
      persistence.lastError = 'state-load: ' + e.message;
      console.error('Ghali persistence:', persistence.lastError);
      persistLocal();
    }
    return persistence;
  })();
  const id = (p) => p + '-' + crypto.randomBytes(8).toString('hex');
  const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
  const hashPw = (pw, salt) => crypto.scryptSync(String(pw), salt, 64, SCRYPT).toString('hex');
  const hashPwLegacy = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');
  const DUMMY_SALT = '0'.repeat(32);
  const DUMMY_HASH = hashPw('ghali-dummy-password-for-timing', DUMMY_SALT);
  function verifyPw(pw, user) {
    if (!user || !user.pwHash || !user.salt) { hashPw(pw, DUMMY_SALT); return false; } // حساب جوجل بلا كلمة مرور
    const candidate = Buffer.from(hashPw(pw, user.salt), 'hex');
    const expected = Buffer.from(user.pwHash, 'hex');
    if (candidate.length === expected.length && crypto.timingSafeEqual(candidate, expected)) return true;
    if (user && user.pwVersion !== 2) { // حسابات قديمة بمعايير scrypt الافتراضية
      const legacy = Buffer.from(hashPwLegacy(pw, user.salt), 'hex');
      return legacy.length === expected.length && crypto.timingSafeEqual(legacy, expected);
    }
    return false;
  }
  const tokenHash = (t) => crypto.createHash('sha256').update(t).digest('hex');
  const round2 = (n) => Math.round(n * 100) / 100;

  function ledger(entry) {
    store.transactions.push({ id: id('tx'), orderId: null, listingId: null, at: nowFn(), ...entry });
  }
  function notify(userId, type, text, refId) {
    if (!store.users.some(u => u.id === userId)) return; // بائعون تجريبيون بلا حساب
    store.notifications.push({ id: id('notif'), userId, type, text, refId: refId || null, read: false, at: nowFn() });
  }
  // v76 الدعم داخل التطبيق: تذاكر محفوظة عندنا، الأدمن يرد من لوحته،
  // والمستخدم يشوف الرد والحالة في صفحة الدعم ويوصله إشعار — بدون أي حساب خارجي.
  const SUPPORT_CATEGORIES = { account: 'حسابي والدخول', listing: 'إعلان', order: 'صفقة وضمان', payment: 'دفع وعمولة', other: 'شي ثاني' };
  const SUPPORT_STATUS = { open: '⏳ بانتظار رد الدعم', answered: '💬 رد عليك الدعم', closed: '✅ منتهية' };
  function publicSupportTicket(ticket, forAdmin) {
    const user = store.users.find(u => u.id === ticket.userId);
    return { id: ticket.id, category: ticket.category, categoryLabel: SUPPORT_CATEGORIES[ticket.category] || ticket.category,
      subject: ticket.subject, message: ticket.message, status: ticket.status,
      statusLabel: SUPPORT_STATUS[ticket.status] || ticket.status,
      replies: Array.isArray(ticket.replies) ? ticket.replies : [],
      createdAt: ticket.createdAt, updatedAt: ticket.updatedAt || ticket.createdAt,
      ...(forAdmin ? { userId: ticket.userId, userName: ticket.userName,
        userEmail: user ? (user.email || null) : null } : {}) };
  }
  // ---- المحفظة بالمحاكاة ----
  function walletTx(user, type, amount, note, refId) {
    // amount موقّع: موجب إيداع، سالب خصم. لا رصيد سالب أبدًا.
    const next = round2((user.walletBalance || 0) + amount);
    if (next < 0) return null;
    user.walletBalance = next;
    const tx = { id: id('wtx'), userId: user.id, type, amount: round2(amount), balanceAfter: next,
      note, refId: refId || null, at: nowFn(), demo: true };
    store.walletTransactions.push(tx);
    return tx;
  }
  function storeActive(user) {
    return !!(user && user.store && user.store.subscribedUntil && user.store.subscribedUntil > nowFn());
  }
  function completeOrder(order, via) {
    if (['completed', 'refunded', 'deposit_forfeited'].includes(order.status)) return; // منع التكرار
    order.status = 'completed'; order.completedAt = nowFn(); order.completedVia = via;
    if (isCarDeposit(order)) {
      // تمت بيعة السيارة: العربون المحجوز (2%) هو عمولة المنصة، وباقي السعر
      // (amount - deposit) دُفع للبائع خارج التطبيق ونقل الملكية خارج التطبيق.
      order.sellerPayout = 0;
      ledger({ orderId: order.id, listingId: order.listingId, type: 'commission', amount: order.commission, note: 'عمولة المنصة من عربون السيارة المحجوز (2% من سعر السيارة ' + order.amount + ' ر.س بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س) — تمت البيعة وباقي السعر ونقل الملكية خارج التطبيق' });
      const carListing = store.listings.find(l => l.id === order.listingId);
      if (carListing) carListing.status = 'sold';
      notify(order.sellerId, 'order', 'تمت بيعة سيارتك «' + order.listingTitle + '» والعربون المحجوز ' + order.depositAmount + ' ر.س أصبح عمولة المنصة (2% بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س). باقي السعر ' + order.sellerAmount + ' ر.س ونقل الملكية خارج التطبيق (محاكاة).', order.id);
      notify(order.buyerId, 'order', 'تمت بيعة السيارة «' + order.listingTitle + '» والعربون المحجوز ' + order.depositAmount + ' ر.س أصبح عمولة المنصة. ادفع باقي السعر ' + order.sellerAmount + ' ر.س للبائع وأتمم نقل الملكية رسميًا خارج التطبيق. قيّم البائع من صفقاتي.', order.id);
      return;
    }
    const payout = round2(order.sellerAmount + (order.shippingFee || 0));
    order.sellerPayout = payout;
    ledger({ orderId: order.id, listingId: order.listingId, type: 'commission', amount: order.commission, note: 'عمولة المنصة على سعر السلعة (' + commissionRuleText() + ')' });
    if (order.protectionFee) ledger({ orderId: order.id, listingId: order.listingId, type: 'protection_fee', amount: order.protectionFee, note: 'رسوم الحماية والدفع (محاكاة 1% من سعر السلعة) — منفصلة، لا تُخصم من عمولة المنصة ولا من البائع' });
    ledger({ orderId: order.id, listingId: order.listingId, type: 'payout', amount: payout, note: 'تحويل صافي البائع لمحفظته بعد خصم العمولة' + (order.shippingFee ? ' شاملًا رسوم الشحن' : '') });
    const seller = store.users.find(u => u.id === order.sellerId);
    if (seller) walletTx(seller, 'payout_credit', payout, 'صافي صفقة «' + order.listingTitle + '» بعد خصم عمولة ' + order.commission + ' ر.س (محاكاة)', order.id);
    const listing = store.listings.find(l => l.id === order.listingId);
    if (listing) listing.status = 'sold';
    notify(order.sellerId, 'order', 'اكتملت صفقتك «' + order.listingTitle + '» ونزل صافي مستحقاتك ' + payout + ' ر.س في محفظتك بعد خصم العمولة (محاكاة).', order.id);
    notify(order.buyerId, 'order', 'اكتملت صفقتك «' + order.listingTitle + '». قيّم البائع من صفحة صفقاتي.', order.id);
  }
  function refundOrder(order, via) {
    if (['completed', 'refunded', 'deposit_forfeited'].includes(order.status)) return;
    order.status = 'refunded'; order.refundedAt = nowFn(); order.completedVia = via;
    const total = round2(order.totalHeld != null ? order.totalHeld : order.amount + (order.shippingFee || 0) - (order.couponDiscount || 0));
    ledger({ orderId: order.id, listingId: order.listingId, type: 'refund', amount: total, note: (isCarDeposit(order) ? 'إعادة عربون السيارة كاملًا للمشتري (انسحاب البائع أو مخالفة الوصف)' : 'إعادة المبلغ كاملًا للشاري') + (order.walletCharged ? ' إلى محفظته' : '') });
    if (order.walletCharged) {
      const buyer = store.users.find(u => u.id === order.buyerId);
      if (buyer) walletTx(buyer, 'refund_credit', total, 'استرداد صفقة «' + order.listingTitle + '» إلى المحفظة (محاكاة)', order.id);
    }
    const listing = store.listings.find(l => l.id === order.listingId);
    if (listing && listing.status === 'reserved') listing.status = 'active';
    notify(order.buyerId, 'order', 'تم استرداد مبلغ صفقتك «' + order.listingTitle + '» كاملًا ' + total + ' ر.س' + (order.walletCharged ? ' إلى محفظتك' : '') + ' (محاكاة).', order.id);
    notify(order.sellerId, 'order', 'أُلغيت/استُردت صفقة «' + order.listingTitle + '».', order.id);
  }
  function forfeitCarDeposit(order, via) {
    if (!isCarDeposit(order) || ['completed', 'refunded', 'deposit_forfeited'].includes(order.status)) return;
    order.status = 'deposit_forfeited'; order.completedAt = nowFn(); order.completedVia = via;
    order.sellerPayout = order.depositAmount;
    ledger({ orderId: order.id, listingId: order.listingId, type: 'deposit_forfeit', amount: order.depositAmount, note: 'عربون السيارة للبائع تعويضًا عن انسحاب المشتري دون سبب — المنصة لا تأخذ عمولة' });
    const seller = store.users.find(u => u.id === order.sellerId);
    if (seller) walletTx(seller, 'payout_credit', order.depositAmount, 'عربون سيارة «' + order.listingTitle + '» تعويضًا عن انسحاب المشتري دون سبب (محاكاة)', order.id);
    const listing = store.listings.find(l => l.id === order.listingId);
    if (listing && listing.status === 'reserved') listing.status = 'active';
    notify(order.sellerId, 'order', 'انسحب المشتري من سيارتك «' + order.listingTitle + '» دون سبب، فالعربون ' + order.depositAmount + ' ر.س لك تعويضًا عن حجز السيارة ونزل في محفظتك (محاكاة).', order.id);
    notify(order.buyerId, 'order', 'انسحبت من السيارة «' + order.listingTitle + '» دون سبب، فذهب العربون ' + order.depositAmount + ' ر.س للبائع تعويضًا عن حجز السيارة.', order.id);
  }
  function createOrder(listing, buyer, amount, opts = {}) {
    if (isContactOnlyCategory(listing.category)) return { error: CONTACT_ONLY_ERRORS[listing.category] };
    if (listing.category === 'cars') {
      // عربون فقط: لا شحن ولا رسوم حماية ولا كوبون على عربون السيارة
      const deposit = carDepositFor(amount);
      const paymentMethod = opts.paymentMethod === 'wallet' ? 'wallet' : 'direct';
      let walletCharged = false;
      if (paymentMethod === 'wallet' && !opts.prepaidWallet) {
        if ((buyer.walletBalance || 0) < deposit) return { error: 'رصيد محفظتك التجريبية لا يكفي: عربون السيارة ' + deposit + ' ر.س. اشحن محفظتك بالمحاكاة أولًا.' };
        walletTx(buyer, 'hold_debit', -deposit, 'حجز عربون سيارة «' + listing.title + '» من المحفظة (محاكاة)', listing.id);
        walletCharged = true;
      } else if (opts.prepaidWallet) walletCharged = true;
      const order = {
        id: id('order'), kind: 'car_deposit', category: 'cars',
        listingId: listing.id, listingTitle: listing.title, icon: listing.icon,
        images: listing.images || [], offerId: opts.offerId || null, auctionId: null,
        buyerId: buyer.id, buyerName: buyer.name, sellerId: listing.sellerId, sellerName: listing.sellerName,
        amount, commissionRate: CAR_DEPOSIT_RATE,
        commission: deposit, depositAmount: deposit, depositRate: CAR_DEPOSIT_RATE, depositMin: CAR_DEPOSIT_MIN, depositCap: CAR_DEPOSIT_CAP,
        sellerAmount: round2(amount - deposit), // باقي السعر يُدفع للبائع خارج التطبيق
        protectionFee: 0, protectionFeeRate: 0, buyerTotal: deposit,
        shippingMethod: 'agree', deliveryMethod: 'pickup', shippingFee: 0,
        couponCode: null, couponDiscount: 0,
        disputeEvidence: [], disputeComments: [], totalHeld: deposit, paymentMethod, walletCharged,
        sellerPayout: 0, shippingStatus: 'pending',
        status: 'held', createdAt: nowFn(), shippedAt: null,
        confirmDeadline: nowFn() + CAR_DEPOSIT_DAYS * 24 * 3600e3, disputeReason: null,
        buyerConfirmedSaleAt: null, sellerConfirmedSaleAt: null,
      };
      listing.status = 'reserved';
      store.orders.push(order);
      ledger({ orderId: order.id, listingId: listing.id, type: 'hold', amount: deposit, note: 'حجز عربون سيارة ' + deposit + ' ر.س (2% من سعر السيارة ' + amount + ' ر.س بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س) عند المنصة' + (walletCharged ? ' من محفظة الشاري' : '') + ' — باقي السعر ونقل الملكية خارج التطبيق (محاكاة تجريبية)' });
      notify(listing.sellerId, 'order', 'حجز مشترٍ سيارتك «' + listing.title + '» بعربون ' + deposit + ' ر.س (2% من السعر بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س) محجوز عند المنصة. قابله للمعاينة والفحص، وبعد إتمام البيعة اضغطا «تمت البيعة» في صفقاتي فيصبح العربون عمولة المنصة وباقي السعر ' + order.sellerAmount + ' ر.س لك خارج التطبيق.', order.id);
      return { order };
    }
    const shippingMethod = normalizeShippingMethod(opts.shippingMethod, opts.deliveryMethod);
    const deliveryMethod = shippingMethod === 'platform' ? 'shipping' : 'pickup';
    const shipFee = shippingMethod === 'platform' ? round2(shippingFee) : 0;
    let coupon = null, couponDiscount = 0;
    if (opts.couponCode) {
      if (!shipFee) return { error: 'الكوبون يخصم من رسوم الشحن فقط — اختر شحن عن طريق التطبيق لتطبيقه، ولا يخصم من سعر البائع.' };
      const found = findCoupon(opts.couponCode, buyer.id, 'shipping');
      if (found.error) return { error: found.error };
      coupon = found.coupon;
      couponDiscount = couponDiscountFor(coupon, shipFee);
    }
    const protectionFee = protectionFeeFor(amount);
    const totalHeld = round2(amount + shipFee + protectionFee - couponDiscount);
    const paymentMethod = opts.paymentMethod === 'wallet' ? 'wallet' : 'direct';
    let walletCharged = false;
    if (paymentMethod === 'wallet' && !opts.prepaidWallet) {
      if ((buyer.walletBalance || 0) < totalHeld) return { error: 'رصيد محفظتك التجريبية لا يكفي: تحتاج ' + totalHeld + ' ر.س. اشحن محفظتك بالمحاكاة أولًا.' };
      walletTx(buyer, 'hold_debit', -totalHeld, 'حجز ضمان «' + listing.title + '» من المحفظة (محاكاة)', listing.id);
      walletCharged = true;
    } else if (opts.prepaidWallet) walletCharged = true;
    const commission = commissionFor(amount);
    const order = {
      id: id('order'), kind: 'escrow', category: listing.category, depositAmount: 0, depositRate: null,
      buyerConfirmedSaleAt: null, sellerConfirmedSaleAt: null,
      listingId: listing.id, listingTitle: listing.title, icon: listing.icon,
      images: listing.images || [], offerId: opts.offerId || null, auctionId: opts.auctionId || null,
      buyerId: buyer.id, buyerName: buyer.name, sellerId: listing.sellerId, sellerName: listing.sellerName,
      amount, commissionRate, commissionMin: COMMISSION_MIN, commission, sellerAmount: round2(amount - commission),
      protectionFee, protectionFeeRate: PROTECTION_FEE_RATE, buyerTotal: totalHeld,
      shippingMethod, deliveryMethod, shippingFee: shipFee, couponCode: coupon ? coupon.code : null, couponDiscount,
      disputeEvidence: [], disputeComments: [], totalHeld, paymentMethod, walletCharged,
      sellerPayout: round2(amount - commission + shipFee), shippingStatus: 'pending',
      status: 'held', createdAt: nowFn(), shippedAt: null, confirmDeadline: null, disputeReason: null,
    };
    listing.status = 'reserved';
    store.orders.push(order);
    ledger({ orderId: order.id, listingId: listing.id, type: 'hold', amount: totalHeld, note: 'حجز مبلغ الشراء ' + amount + ' ر.س' + (shipFee ? ' + الشحن ' + shipFee + ' ر.س' : '') + ' + رسوم الحماية والدفع ' + protectionFee + ' ر.س (محاكاة، منفصلة)' + (couponDiscount ? ' − خصم كوبون ' + coupon.code + ' على الشحن ' + couponDiscount + ' ر.س' : '') + ' عند المنصة' + (walletCharged ? ' من محفظة الشاري' : '') + ' (محاكاة تجريبية)' });
    if (coupon) { markCouponUsed(coupon, buyer.id);
      ledger({ orderId: order.id, listingId: listing.id, type: 'coupon_discount', amount: couponDiscount, note: 'خصم كوبون ' + coupon.code + ' على رسوم الشحن فقط (محاكاة) — لا يمس سعر البائع' }); }
    notify(listing.sellerId, 'order', 'صفقة جديدة بالضمان على «' + listing.title + '» بمبلغ ' + totalHeld + ' ر.س محجوز عند المنصة. اختيار الشحن: ' + shippingMethodLabel(shippingMethod) + '. جهّز الطلب واشحن/سلّم من صفقاتي.', order.id);
    return { order };
  }
  function sweepDeadlines() {
    let changed = false;
    for (const o of store.orders) {
      if (o.status === 'shipped' && o.confirmDeadline && nowFn() > o.confirmDeadline) {
        completeOrder(o, 'auto-deadline'); changed = true;
      }
      if (isCarDeposit(o) && o.status === 'held' && o.confirmDeadline && nowFn() > o.confirmDeadline) {
        completeOrder(o, 'car-deposit-auto-3days'); changed = true;
      }
    }
    for (const l of store.listings) {
      if (l.status === 'scheduled' && l.scheduledAt && nowFn() >= l.scheduledAt) {
        l.status = store.settings.preModeration ? 'pending_review' : 'active';
        l.scheduledAt = null; l.publishedAt = nowFn();
        if (l.status === 'active') alertSavedSearches(l);
        notify(l.sellerId, 'listing', l.status === 'active'
          ? '📅 نُشر إعلانك المجدول «' + l.title + '» الآن وأصبح ظاهرًا.'
          : '⏳ حان وقت إعلانك المجدول «' + l.title + '» وهو بانتظار مراجعة الإدارة.', l.id);
        changed = true;
      }
    }
    for (const u of store.users)
      if (u.vacation && u.vacation.active && u.vacation.until && nowFn() >= u.vacation.until) { u.vacation.active = false; changed = true; }
    if (changed) persist();
  }

  function ratingSummary(userId) {
    const rows = store.ratings.filter(r => r.rateeId === userId);
    return { ratingAvg: rows.length ? Math.round(rows.reduce((s, r) => s + r.stars, 0) / rows.length * 10) / 10 : null, ratingCount: rows.length };
  }
  const safeLogo = (u) => (u && typeof u.logo === 'string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(u.logo) ? u.logo : null);
  // الرقم المخفي لا يخرج في أي حمولة عامة أبدًا؛ يظهر فقط إن فعّل صاحبه الإظهار
  const publicSellerPhone = (u) => (u && u.showPhone ? (canonicalPhone(u.phone) || null) : null);
  // مقدم نقل: الرقم لا يخرج في الحمولة العامة إلا إن فعّل صاحبه الإظهار صراحة
  const publicTransportProvider = (p, ownerView) => {
    const owner = store.users.find(u => u.id === p.userId);
    const type = transportTypeOf(p.type) || TRANSPORT_TYPES[3];
    const phone = canonicalPhone(p.phone) || null;
    return { id: p.id, userId: p.userId, name: owner ? owner.name : (p.name || 'مقدم نقل'),
      logo: safeLogo(owner), type: type.id, typeLabel: type.name, icon: type.icon,
      city: p.city, description: p.description || '', active: p.active !== false,
      phone: ownerView ? phone : (p.showPhone ? phone : null),
      showPhone: !!(p.showPhone && phone),
      commissionRate: TRANSPORT_COMMISSION_RATE, createdAt: p.createdAt, updatedAt: p.updatedAt };
  };
  const publicTransportRequest = (r) => {
    const provider = store.transportProviders.find(p => p.id === r.providerId);
    const type = transportTypeOf(provider ? provider.type : r.type) || TRANSPORT_TYPES[3];
    return { id: r.id, providerId: r.providerId, providerUserId: r.providerUserId,
      providerName: r.providerName, providerPhone: provider ? publicTransportProvider(provider).phone : null,
      type: type.id, typeLabel: type.name, icon: type.icon,
      customerId: r.customerId, customerName: r.customerName,
      fromCity: r.fromCity, toCity: r.toCity, what: r.what, notes: r.notes || '',
      status: r.status, agreedPrice: r.agreedPrice == null ? null : r.agreedPrice,
      commissionRate: TRANSPORT_COMMISSION_RATE,
      commissionAmount: r.commissionAmount == null ? null : r.commissionAmount,
      providerNet: r.providerNet == null ? null : r.providerNet,
      simulated: true, createdAt: r.createdAt, respondedAt: r.respondedAt || null };
  };
  const followersCount = (sellerId) => (store.follows || []).filter(f => f.sellerId === sellerId).length;
  const isFollowing = (followerId, sellerId) => !!followerId && (store.follows || []).some(f => f.followerId === followerId && f.sellerId === sellerId);
  const publicComment = (c) => ({ id: c.id, listingId: c.listingId, userId: c.userId, userName: c.userName, text: c.text, at: c.at });
  const listingComments = (listingId) => (store.comments || []).filter(c => c.listingId === listingId)
    .sort((a, b) => a.at - b.at).map(publicComment);
  const isSeedListing = (l) => !!l && (String(l.id || '').startsWith('seed-') || String(l.sellerId || '').startsWith('seed-seller-'));
  const hasRealActiveListings = () => store.listings.some(l => l.status === 'active' && isVisibleCategory(l.category) && !isSeedListing(l) && !sellerOnVacation(l.sellerId));
  function similarListings(listing, limit) {
    const hideSeed = hasRealActiveListings();
    return store.listings
      .filter(l => l.id !== listing.id && l.status === 'active' && isVisibleCategory(l.category) && !sellerOnVacation(l.sellerId) && (!hideSeed || !isSeedListing(l)))
      .map(l => {
        let score = 0;
        if (l.category === listing.category) score += 50;
        if (l.city === listing.city) score += 18;
        if (l.type === listing.type) score += 6;
        const brand = listing.specs && listing.specs.brand;
        if (brand && l.specs && String(l.specs.brand || '').includes(brand)) score += 22;
        if (listing.price > 0 && l.price > 0) score += Math.max(0, 20 - Math.abs(Math.log(l.price / listing.price)) * 12);
        if (l.featuredUntil && l.featuredUntil > nowFn()) score += 3;
        return { l, score };
      })
      .filter(x => x.l.category === listing.category || x.score >= 45)
      .sort((a, b) => b.score - a.score || (b.l.publishedAt || b.l.createdAt || 0) - (a.l.publishedAt || a.l.createdAt || 0))
      .slice(0, limit || 6).map(x => publicListing(x.l));
  }
  function publicListing(l) {
    const seller = store.users.find(u => u.id === l.sellerId);
    const safeImages = (Array.isArray(l.images) ? l.images : []).filter(x => typeof x === 'string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(x));
    const out = { ...l, images: safeImages, imageCount: safeImages.length,
      isSeed: isSeedListing(l), publishedAt: l.publishedAt || l.createdAt || null,
      views: l.views || 0, type: 'fixed',
      price: Number(l.currentBid) > 0 && l.type === 'auction' ? Number(l.currentBid) : l.price,
      featured: !!(l.featuredUntil && l.featuredUntil > nowFn()),
      sellerVerified: !!(seller && seller.verified),
      sellerLogo: safeLogo(seller),
      sellerPhone: publicSellerPhone(seller),
      sellerTextOnlyContact: !!(seller && seller.textOnlyContact),
      storeName: seller && seller.store ? seller.store.name : null,
      storeLogo: seller && seller.store ? seller.store.logo : null,
      storeBadge: storeActive(seller),
      auctionLive: false,
      sellerOnVacation: !!sellerOnVacation(l.sellerId),
      vacationMessage: (sellerOnVacation(l.sellerId) || {}).message || '',
      commentCount: (store.comments || []).filter(c => c.listingId === l.id).length,
      sellerFollowers: followersCount(l.sellerId),
      ...ratingSummary(l.sellerId) };
    delete out.submissionKey;
    // حقول مزاد قديمة لا تخرج للواجهة (تبقى في التخزين للسجل فقط)
    delete out.startPrice; delete out.currentBid; delete out.bidCount;
    delete out.highestBidderId; delete out.highestBidderName;
    delete out.endsAt; delete out.auctionStatus;
    return out;
  }
  function matchesSavedSearch(s, l) {
    if (s.category && l.category !== s.category) return false;
    if (s.city && l.city !== s.city) return false;
    if (s.q && !(l.title + ' ' + l.description).includes(s.q)) return false;
    if (s.minPrice && l.price < s.minPrice) return false;
    if (s.maxPrice && l.price > s.maxPrice) return false;
    return true;
  }
  function alertSavedSearches(listing) {
    if (!isVisibleCategory(listing.category)) return;
    for (const s of store.savedSearches) {
      if (s.userId === listing.sellerId) continue;
      if (matchesSavedSearch(s, listing))
        notify(s.userId, 'saved_search', '🔎 إعلان جديد يطابق بحثك المحفوظ: «' + listing.title + '» بـ' + listing.price + ' ر.س في ' + listing.city + '.', listing.id);
    }
  }
  function publicOffer(o, userId) {
    const shippingMethod = normalizeShippingMethod(o.shippingMethod, o.deliveryMethod);
    const offerListing = store.listings.find(l => l.id === o.listingId);
    const category = o.category || (offerListing ? offerListing.category : null);
    if (isContactOnlyCategory(category)) {
      return { ...o, category, kind: 'contact_only', shippingMethod: 'agree',
        shippingMethodLabel: category === 'realestate' ? '🏠 عقار — إعلانات وتواصل فقط، بلا عربون ولا عمولة ولا ضمان' : '💼 وظيفة — تواصل فقط',
        role: o.buyerId === userId ? 'buyer' : 'seller',
        commission: 0, depositAmount: 0, depositRate: null, depositMin: null, depositCap: null,
        sellerNet: o.amount, remainingAmount: o.amount,
        protectionFee: 0, protectionFeeRate: 0, shippingFee: 0, buyerTotal: 0 };
    }
    if (category === 'cars') {
      const deposit = carDepositFor(o.amount);
      return { ...o, category, kind: 'car_deposit', shippingMethod: 'agree',
        shippingMethodLabel: '🚗 عربون سيارة — معاينة ونقل ملكية خارج التطبيق',
        role: o.buyerId === userId ? 'buyer' : 'seller',
        commission: deposit, depositAmount: deposit, depositRate: CAR_DEPOSIT_RATE, depositMin: CAR_DEPOSIT_MIN, depositCap: CAR_DEPOSIT_CAP,
        sellerNet: round2(o.amount - deposit), remainingAmount: round2(o.amount - deposit),
        protectionFee: 0, protectionFeeRate: 0, shippingFee: 0, buyerTotal: deposit };
    }
    const commission = commissionFor(o.amount);
    const protectionFee = protectionFeeFor(o.amount);
    const shippingFeePreview = shippingMethod === 'platform' ? round2(shippingFee) : 0;
    return { ...o, shippingMethod, shippingMethodLabel: SHIPPING_METHOD_LABELS[shippingMethod],
      role: o.buyerId === userId ? 'buyer' : 'seller',
      commission, sellerNet: round2(o.amount - commission),
      category, kind: 'escrow', depositAmount: 0, depositRate: null, depositMin: null, depositCap: null,
      protectionFee, protectionFeeRate: PROTECTION_FEE_RATE, shippingFee: shippingFeePreview,
      buyerTotal: round2(o.amount + shippingFeePreview + protectionFee) };
  }
  function publicOrder(o, userId) {
    const mine = store.ratings.find(r => r.orderId === o.id && r.raterId === userId);
    const shippingMethod = normalizeShippingMethod(o.shippingMethod, o.deliveryMethod);
    return { ...o, shippingMethod, shippingMethodLabel: SHIPPING_METHOD_LABELS[shippingMethod],
      role: o.buyerId === userId ? 'buyer' : 'seller', myRating: mine ? mine.stars : null };
  }
  function parseCookies(req) {
    const out = {};
    for (const part of String(req.headers.cookie || '').split(';')) {
      const i = part.indexOf('='); if (i < 0) continue;
      try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch (e) {}
    }
    return out;
  }
  function sessionToken(req) {
    const h = req.headers.authorization || '';
    if (h.startsWith('Bearer ')) return h.slice(7);
    return parseCookies(req).ghali_session || '';
  }
  function authUser(req) {
    const t = sessionToken(req);
    if (!t || t.length > 200) return null;
    const s = store.sessions.find(x => x.tokenHash === tokenHash(t) && x.expiresAt > nowFn());
    if (!s) return null;
    return store.users.find(u => u.id === s.userId) || null;
  }
  const isHttps = (req) => !!(req.socket && req.socket.encrypted)
    || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
  function sessionCookie(req, token, maxAgeSec) {
    return 'ghali_session=' + encodeURIComponent(token) + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAgeSec
      + (isHttps(req) ? '; Secure' : '');
  }
  // حدود محاولات الدخول/التسجيل/الأدمن حسب IP والحساب
  const authAttempts = new Map();
  function clientIp(req) {
    const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return (fwd && /^[0-9a-fA-F.:]+$/.test(fwd) ? fwd : (req.socket && req.socket.remoteAddress) || 'unknown');
  }
  function authRateLimited(key, max, windowMs) {
    const rows = (authAttempts.get(key) || []).filter(t => nowFn() - t < windowMs);
    authAttempts.set(key, rows);
    return rows.length >= max;
  }
  function recordAuthAttempt(key) {
    const rows = authAttempts.get(key) || []; rows.push(nowFn()); authAttempts.set(key, rows);
    if (authAttempts.size > 10000) authAttempts.clear();
  }
  function clearAuthAttempts(key) { authAttempts.delete(key); }
  function isAdmin(req) {
    if (!adminToken) return false;
    const t = String(req.headers['x-admin-token'] || '');
    if (!t || t.length > 500) return false;
    return crypto.timingSafeEqual(crypto.createHash('sha256').update(t).digest(),
      crypto.createHash('sha256').update(adminToken).digest());
  }
  function securityHeaders(req) {
    const h = {
      'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; worker-src 'self'; manifest-src 'self'",
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'same-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'X-Permitted-Cross-Domain-Policies': 'none',
      'Origin-Agent-Cluster': '?1',
      'X-DNS-Prefetch-Control': 'off',
    };
    if (isHttps(req)) h['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains';
    return h;
  }
  function send(res, code, obj, extraHeaders) {
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
      ...(res._secHeaders || {}), ...(extraHeaders || {}) });
    res.end(JSON.stringify(obj));
  }
  function readBody(req) {
    const limit = req._bodyLimit || 256 * 1024;
    return new Promise((resolve) => {
      const chunks = []; let size = 0, tooBig = false;
      req.on('data', c => { size += c.length; if (size > limit) { tooBig = true; return; } chunks.push(c); });
      req.on('end', () => { if (tooBig) return resolve(null);
        try { const d = Buffer.concat(chunks).toString('utf8'); resolve(d ? JSON.parse(d) : {}); } catch (e) { resolve(null); } });
      req.on('error', () => resolve(null));
    });
  }
  const clean = (s, max = 200) => String(s == null ? '' : s).trim().slice(0, max);
  const normalizeEmail = (value) => clean(value, 254).toLowerCase();
  const isValidEmail = (email) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  function usernameFromEmail(email) {
    let base = email.split('@')[0].toLowerCase().replace(/[^a-z0-9_.-]+/g, '.').replace(/^[._-]+|[._-]+$/g, '').slice(0, 32);
    if (base.length < 3) base = ('user.' + base).replace(/\.+$/, '').slice(0, 32);
    let username = base, suffix = 2;
    while (store.users.some(u => u.username === username)) {
      const tail = '-' + suffix++;
      username = base.slice(0, 40 - tail.length) + tail;
    }
    return username;
  }
  // ---- v5: تدقيق، حدود معدل، كلمات محظورة، إجازة بائع، احتيال، CSV ----
  function audit(action, detail) {
    store.auditLog.push({ id: id('audit'), action, detail: clean(detail, 500), at: nowFn() });
    if (store.auditLog.length > 500) store.auditLog = store.auditLog.slice(-500);
  }
  function checkRate(userId, kind) {
    const lim = rateLimits[kind]; if (!lim) return null;
    const key = kind + ':' + userId;
    const rows = (rateEvents.get(key) || []).filter(t => nowFn() - t < lim.windowMs);
    if (rows.length >= lim.max) { rateEvents.set(key, rows); return 'وصلت حد ' + ({ listings: 'نشر الإعلانات', messages: 'الرسائل', bids: 'المزايدات', offers: 'العروض', orders: 'الشراء', topup: 'شحن المحفظة', reports: 'البلاغات', support: 'رسائل الدعم', uploads: 'رفع الصور', comments: 'التعليقات', follows: 'المتابعة' }[kind] || kind) + ' المسموح الحين، انتظر شوي وحاول مرة ثانية.'; }
    rows.push(nowFn()); rateEvents.set(key, rows);
    return null;
  }
  function firewallHit(key, bucket) {
    const lim = firewallLimits[bucket];
    if (!lim || !(lim.max > 0)) return 0;
    const now = nowFn();
    const rows = (firewallEvents.get(key) || []).filter(t => now - t < lim.windowMs);
    if (rows.length >= lim.max) {
      firewallEvents.set(key, rows);
      return Math.max(1, Math.ceil((lim.windowMs - (now - rows[0])) / 1000));
    }
    rows.push(now); firewallEvents.set(key, rows);
    if (firewallEvents.size > 20000) firewallEvents.clear();
    return 0;
  }
  function firewallTooMany(res, retryAfter, what) {
    return send(res, 429, { error: 'وقفنا ' + what + ' مؤقتًا لحماية غالي من الإزعاج والهجمات، انتظر شوي وحاول مرة ثانية.', retryAfter },
      { 'Retry-After': String(retryAfter) });
  }
  function isSuspiciousProbe(req, p) {
    const ua = String(req.headers['user-agent'] || '');
    if (ua.length > 1024) return true;
    if (/(sqlmap|nikto|nmap|masscan|zgrab|hydra|dirbuster|gobuster|wpscan|acunetix|nessus)/i.test(ua)) return true;
    let decoded = p;
    try { decoded = decodeURIComponent(p); } catch (e) { return true; }
    if (/[\u0000-\u001f\u007f]/.test(decoded)) return true;
    if (/(^|\/)\.\.(\/|$)/.test(decoded)) return true;
    if (/(^|\/)(\.env|\.git|wp-admin|wp-login\.php|phpmyadmin|xmlrpc\.php)(\/|$)/i.test(decoded)) return true;
    if (/\.(php|asp|aspx|jsp|sql|bak|old|swp)$/i.test(decoded)) return true;
    return false;
  }
  // يرجع true إذا وقف الجدار الطلب وردّ على العميل.
  function applyFirewall(req, res, p, method) {
    if (p === '/health') return false;
    const ip = clientIp(req);
    if (String(req.url || '').length > 8192) {
      send(res, 414, { error: 'رابط الطلب طويل بزيادة، قصّره وحاول مرة ثانية.' });
      return true;
    }
    if (isSuspiciousProbe(req, p)) {
      const retry = firewallHit('probes:' + ip, 'probes');
      if (retry) { firewallTooMany(res, retry, 'الطلبات المشبوهة'); return true; }
      send(res, 403, { error: 'وقفنا الطلب لأنه شكله فحص أو هجوم على الموقع.' });
      return true;
    }
    let retry = firewallHit('global:' + ip, 'global');
    if (retry) { firewallTooMany(res, retry, 'الطلبات'); return true; }
    if (['POST', 'PATCH', 'DELETE'].includes(method)) {
      retry = firewallHit('mutating:' + ip, 'mutating');
      if (retry) { firewallTooMany(res, retry, 'الطلبات'); return true; }
    }
    const bucket = p.startsWith('/api/admin/') ? 'admin'
      : (method === 'POST' && ['/api/register', '/api/login', '/api/change-password', '/api/auth/forgot', '/api/auth/reset'].includes(p))
        || (method === 'GET' && p === '/api/auth/google') ? 'auth'
      : method === 'POST' && (p === '/api/listings' || p === '/api/my/listings/import') ? 'publish'
      : method === 'POST' && (/^\/api\/conversations\/[\w-]+\/messages$/.test(p)
        || /^\/api\/listings\/[\w-]+\/comments$/.test(p) || p === '/api/conversations') ? 'messages'
      : method === 'POST' && (/^\/api\/listings\/[\w-]+\/report$/.test(p) || p === '/api/support' || /^\/api\/support\/[\w-]+\/reply$/.test(p)) ? 'reports'
      : null;
    if (bucket) {
      retry = firewallHit(bucket + ':' + ip, bucket);
      if (retry) {
        firewallTooMany(res, retry, ({ auth: 'محاولات الدخول', publish: 'نشر الإعلانات', messages: 'الرسائل', reports: 'البلاغات', admin: 'طلبات الإدارة' })[bucket] || 'الطلبات');
        return true;
      }
    }
    return false;
  }
  // سبام النص المكرر والروابط الكثيرة في الرسائل/التعليقات/البلاغات.
  function spamGuard(userId, kind, text) {
    const value = String(text || '');
    const links = value.match(/https?:\/\//gi) || [];
    if (links.length > 8) return 'الروابط في النص كثيرة بزيادة، قلّلها وحاول مرة ثانية.';
    const norm = normalizeBannedText(value);
    if (!norm || !(spamRepeatLimit > 0)) return null;
    const key = kind + ':' + userId + ':' + crypto.createHash('sha256').update(norm).digest('hex');
    const now = nowFn();
    const rows = (spamEvents.get(key) || []).filter(t => now - t < 10 * 60e3);
    if (rows.length >= spamRepeatLimit) {
      spamEvents.set(key, rows);
      return 'كررت نفس النص واجد، انتظر شوي قبل ما ترسله مرة ثانية.';
    }
    rows.push(now); spamEvents.set(key, rows);
    if (spamEvents.size > 20000) spamEvents.clear();
    return null;
  }
  function bannedWordIn(text) {
    const t = normalizeBannedText(text);
    if (!t) return null;
    return (store.settings.bannedWords || []).find(w => {
      const re = bannedWordPattern(w);
      return re && re.test(t);
    }) || null;
  }
  // يرجع {error} عند الحجب، أو {word} عند التنبيه فقط
  function checkBanned(text) {
    const word = bannedWordIn(text);
    if (!word) return {};
    if (store.settings.bannedWordAction === 'block')
      return { error: 'يحتوي النص على عبارة محظورة («' + word + '») لحماية التعامل داخل ضمان المنصة.' };
    return { word };
  }
  function sellerOnVacation(sellerId) {
    const u = store.users.find(x => x.id === sellerId);
    if (!u || !u.vacation || !u.vacation.active) return null;
    if (u.vacation.until && nowFn() >= u.vacation.until) { u.vacation.active = false; return null; }
    return u.vacation;
  }
  function addFraudFlag(listing, type, detail) {
    if (store.fraudFlags.some(f => f.listingId === listing.id && f.type === type && f.status === 'open')) return null;
    const flag = { id: id('fraud'), listingId: listing.id, listingTitle: listing.title, sellerId: listing.sellerId,
      sellerName: listing.sellerName, type, detail, status: 'open', at: nowFn() };
    store.fraudFlags.push(flag);
    return flag;
  }
  function scanFraud(listing) {
    const flags = [];
    const sug = priceSuggestion({ category: listing.category, city: listing.city,
      brand: (listing.specs && listing.specs.brand) || '', excludeId: listing.id });
    if (sug.count >= 2 && sug.median > 0 && listing.price < sug.median * 0.4)
      flags.push(addFraudFlag(listing, 'low_price', 'سعر ' + listing.price + ' ر.س أقل بكثير من وسيط المشابه (' + sug.median + ' ر.س من ' + sug.count + ' إعلان)'));
    const norm = (t) => clean(t, 200).replace(/\s+/g, ' ');
    const dup = store.listings.find(l => l.id !== listing.id && l.sellerId === listing.sellerId
      && ['active', 'scheduled', 'pending_review'].includes(l.status)
      && norm(l.title) === norm(listing.title) && l.price === listing.price);
    if (dup) flags.push(addFraudFlag(listing, 'duplicate', 'إعلان مطابق لعنوان وسعر إعلان آخر لنفس البائع (' + dup.id + ')'));
    const word = bannedWordIn(listing.title + ' ' + listing.description);
    if (word) flags.push(addFraudFlag(listing, 'banned_word', 'عبارة محظورة في الإعلان: «' + word + '»'));
    return flags.filter(Boolean);
  }
  function parseCsv(text) {
    const rows = []; let row = [], field = '', inQ = false;
    const src = String(text || '').replace(/^\uFEFF/, '');
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (inQ) {
        if (c === '"') { if (src[i + 1] === '"') { field += '"'; i++; } else inQ = false; }
        else field += c;
      } else if (c === '"') inQ = true;
      else if (c === ',') { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && src[i + 1] === '\n') i++;
        row.push(field); field = '';
        if (row.some(x => x.trim() !== '')) rows.push(row);
        row = [];
      } else field += c;
    }
    row.push(field);
    if (row.some(x => x.trim() !== '')) rows.push(row);
    return rows;
  }
  const csvCell = (v) => { let t = String(v == null ? '' : v); if (/^[=+\-@\t\r]/.test(t)) t = "'" + t; return '"' + t.replace(/"/g, '""') + '"'; };
  const toCsv = (headers, rows) => '\uFEFF' + [headers, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';

  // ---- v4: مواصفات القسم ----
  function sanitizeSpecs(category, input) {
    const fields = SPEC_FIELDS[category] || [];
    const out = {};
    if (!input || typeof input !== 'object') return out;
    for (const f of fields) {
      const v = input[f.key];
      if (v == null || v === '') continue;
      if (f.type === 'number') {
        const n = Math.round(Number(v));
        if (!Number.isFinite(n)) continue;
        if (f.min != null && n < f.min) continue;
        if (f.max != null && n > f.max) continue;
        out[f.key] = n;
      } else if (f.type === 'select') {
        if (f.options.includes(String(v))) out[f.key] = String(v);
      } else {
        const t = clean(v, 60); if (t) out[f.key] = t;
      }
    }
    return out;
  }
  // ---- v4: اقتراح سعر محلي من إعلانات مشابهة ----
  function priceSuggestion({ category, city, brand, excludeId }) {
    let rows = store.listings.filter(l => isVisibleCategory(category) && l.category === category && l.status === 'active' && l.id !== excludeId && l.price > 0);
    let basis = 'إعلانات نشطة في نفس القسم';
    const byCity = city ? rows.filter(l => l.city === city) : [];
    const byBrand = brand ? rows.filter(l => l.specs && String(l.specs.brand || '').includes(brand)) : [];
    const byBoth = byCity.filter(l => byBrand.includes(l));
    if (byBoth.length >= 2) { rows = byBoth; basis = 'إعلانات نشطة بنفس القسم والماركة في ' + city; }
    else if (byBrand.length >= 2) { rows = byBrand; basis = 'إعلانات نشطة بنفس القسم والماركة'; }
    else if (byCity.length >= 2) { rows = byCity; basis = 'إعلانات نشطة في نفس القسم في ' + city; }
    if (!rows.length) return { count: 0, basis, disclaimer: 'تقدير من بيانات التطبيق فقط وليس تقييمًا رسميًا، ولا توجد إعلانات مشابهة كافية بعد.' };
    const prices = rows.map(l => l.price).sort((a, b) => a - b);
    const avg = Math.round(prices.reduce((a, b) => a + b, 0) / prices.length);
    const median = prices.length % 2 ? prices[(prices.length - 1) / 2] : Math.round((prices[prices.length / 2 - 1] + prices[prices.length / 2]) / 2);
    const q = (f) => prices[Math.min(prices.length - 1, Math.max(0, Math.floor(f * prices.length)))];
    let low = q(0.25), high = q(0.75);
    if (low === high) { low = Math.round(avg * 0.85); high = Math.round(avg * 1.15); }
    return { count: prices.length, average: avg, median, min: prices[0], max: prices[prices.length - 1],
      suggestedLow: low, suggestedHigh: high, basis,
      disclaimer: 'تقدير من بيانات التطبيق فقط وليس تقييمًا رسميًا — راجع حالة السلعة ومواصفاتها قبل التسعير.' };
  }
  // ---- v4: كوبونات المنصة بالمحاكاة (على رسوم الشحن/التمييز فقط) ----
  function findCoupon(code, userId, appliesTo) {
    const c = store.coupons.find(x => x.code === clean(code, 40).toUpperCase());
    if (!c) return { error: 'الكوبون غير موجود' };
    if (!c.active) return { error: 'الكوبون موقوف' };
    if (c.expiresAt && nowFn() > c.expiresAt) return { error: 'انتهت صلاحية الكوبون' };
    if (c.appliesTo !== 'both' && c.appliesTo !== appliesTo)
      return { error: appliesTo === 'shipping' ? 'هذا الكوبون لرسوم التمييز فقط' : 'هذا الكوبون لرسوم الشحن فقط' };
    if (c.maxUses && c.usedCount >= c.maxUses) return { error: 'استُنفدت مرات استخدام الكوبون' };
    if (userId && c.usedBy.includes(userId)) return { error: 'استخدمت هذا الكوبون من قبل — لا يمكن تكراره' };
    return { coupon: c };
  }
  function couponDiscountFor(coupon, fee) {
    if (!coupon || !(fee > 0)) return 0;
    const d = coupon.type === 'percent' ? fee * coupon.value / 100 : coupon.value;
    return round2(Math.min(fee, d));
  }
  function markCouponUsed(coupon, userId) {
    coupon.usedCount += 1;
    if (userId && !coupon.usedBy.includes(userId)) coupon.usedBy.push(userId);
  }
  // ---- v4: تنبيه انخفاض السعر للمفضلة والبحث المحفوظ ----
  function notifyPriceDrop(listing, oldPrice) {
    if (!isVisibleCategory(listing.category)) return 0;
    const text = '📉 انخفض سعر «' + listing.title + '» من ' + oldPrice + ' إلى ' + listing.price + ' ر.س في ' + listing.city + '.';
    const targets = new Set();
    for (const [uid, ids] of Object.entries(store.favorites))
      if (Array.isArray(ids) && ids.includes(listing.id) && uid !== listing.sellerId) targets.add(uid);
    for (const s of store.savedSearches)
      if (s.userId !== listing.sellerId && matchesSavedSearch(s, listing)) targets.add(s.userId);
    for (const uid of targets) notify(uid, 'price_drop', text, listing.id);
    return targets.size;
  }

  // التحقق من الصور المرفوعة (data URL) وحفظها بأسماء عشوائية آمنة
  function saveImages(images, maxImages, label) {
    if (images == null) return { urls: [] };
    if (!Array.isArray(images)) return { error: 'الصور غير صالحة' };
    const max = maxImages === null ? Infinity : (maxImages || MAX_IMAGES);
    if (images.length > max) return { error: 'الحد الأقصى ' + max + ' صور ' + (label || 'للإعلان') };
    const urls = [], saved = [];
    let totalBytes = 0;
    try {
      fs.mkdirSync(uploadDir, { recursive: true, mode: 0o700 });
      for (const img of images) {
        const m = typeof img === 'string' && img.match(/^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
        if (!m) throw new Error('صيغة صورة غير مدعومة — استخدم PNG أو JPG أو WebP أو GIF');
        const buf = Buffer.from(m[2], 'base64');
        if (!buf.length || buf.length > MAX_IMAGE_BYTES) throw new Error('حجم الصورة يجب ألا يتجاوز 2MB');
        totalBytes += buf.length;
        if (totalBytes > MAX_IMAGES_TOTAL_BYTES)
          throw new Error('مجموع صور هذا الطلب أكبر من 32MB — انشر الآن ثم أضف باقي الصور بالتعديل على دفعات');
        if (!IMAGE_TYPES[m[1]].magic(buf)) throw new Error('محتوى الملف لا يطابق نوع الصورة المعلن');
        const name = crypto.randomBytes(16).toString('hex') + '.' + IMAGE_TYPES[m[1]].ext;
        const fp = path.join(uploadDir, name);
        fs.writeFileSync(fp, buf, { mode: 0o644 }); saved.push(fp);
        queuePhotoUpload(name, buf, m[1]);
        urls.push('/uploads/' + name);
      }
      return { urls };
    } catch (e) {
      for (const fp of saved) try { fs.unlinkSync(fp); } catch {}
      return { error: e.message };
    }
  }

  async function handler(req, res) {
    sweepDeadlines();
    res._secHeaders = securityHeaders(req);
    const url = new URL(req.url, 'http://x');
    const p = url.pathname;
    const method = req.method;
    if (!['GET', 'HEAD', 'POST', 'PATCH', 'DELETE'].includes(method))
      return send(res, 405, { error: 'طريقة الطلب هذي ما هي مسموحة.' });
    if (applyFirewall(req, res, p, method)) return;
    if (['POST', 'PATCH', 'DELETE'].includes(method) && p.startsWith('/api/')) {
      const imageRoute = p === '/api/me/logo' || p === '/api/listings' || /^\/api\/listings\/[\w-]+$/.test(p)
        || /\/messages$/.test(p) || /\/dispute\/evidence$/.test(p);
      const listingRoute = p === '/api/listings' || /^\/api\/listings\/[\w-]+$/.test(p);
      const authRoute = ['/api/register', '/api/login', '/api/logout', '/api/change-password', '/api/auth/forgot', '/api/auth/reset'].includes(p);
      const smallTextRoute = /^\/api\/listings\/[\w-]+\/(report|comments)$/.test(p) || p === '/api/support' || /^\/api\/support\/[\w-]+\/(reply|close)$/.test(p);
      req._bodyLimit = p === '/api/admin/restore' ? 16 * 1024 * 1024
        : listingRoute ? 48 * 1024 * 1024
        : p === '/api/my/listings/import' ? 2 * 1024 * 1024
        : imageRoute ? 14 * 1024 * 1024
        : authRoute ? 16 * 1024
        : smallTextRoute ? 32 * 1024 : 256 * 1024;
      const declared = Number(req.headers['content-length'] || 0);
      if (declared > req._bodyLimit) return send(res, 413, { error: 'حجم الطلب أكبر من المسموح، قلّل حجم الصور أو النص وحاول مرة ثانية.' });
      const ctype = String(req.headers['content-type'] || '');
      if (declared > 0 && !/^application\/json(\s*;|$)/i.test(ctype))
        return send(res, 415, { error: 'لازم ترسل البيانات بصيغة JSON.' });
      // حماية CSRF: طلبات المتصفح المغيّرة يجب أن تأتي من نفس الأصل وتحمل ترويسة مخصصة
      const origin = req.headers.origin;
      if (origin) {
        let originHost = '';
        try { originHost = new URL(origin).host; } catch (e) {}
        if (!originHost || originHost !== req.headers.host)
          return send(res, 403, { error: 'وقفنا الطلب لأنه جاي من مصدر ما نثق فيه.' });
      }
      const secFetchSite = String(req.headers['sec-fetch-site'] || '');
      if (secFetchSite && !['same-origin', 'same-site', 'none'].includes(secFetchSite))
        return send(res, 403, { error: 'وقفنا الطلب لأنه جاي من مصدر ما نثق فيه.' });
    }

    if (method === 'HEAD' && (p === '/' || p === '/health')) {
      res.writeHead(200, { 'Content-Type': p === '/health' ? 'application/json; charset=utf-8' : 'text/html; charset=utf-8', ...res._secHeaders });
      return res.end();
    }
    if (method === 'GET' && (p === '/' || p === '/index.html' || p === '/app.js' || p === '/styles.css' || p === '/icon-192.png' || p === '/icon-512.png' || p === '/icon-maskable-512.png' || p === '/apple-touch-icon.png' || p === '/favicon.png' || p === '/favicon.ico')) {
      const file = p === '/' ? 'index.html' : p.slice(1);
      const fp = path.join(__dirname, '..', 'public', file);
      const types = { 'index.html': 'text/html', 'app.js': 'text/javascript', 'styles.css': 'text/css', 'icon-192.png': 'image/png', 'icon-512.png': 'image/png', 'icon-maskable-512.png': 'image/png', 'apple-touch-icon.png': 'image/png', 'favicon.png': 'image/png', 'favicon.ico': 'image/x-icon' };
      try {
        // الأيقونات تأتي من Base64 المضمّن؛ الملف الثنائي المحلي احتياط فقط
        const data = LOGO_BUFFERS[file] || fs.readFileSync(fp);
        res.writeHead(200, { 'Content-Type': types[file] + (types[file].startsWith('image/') ? '' : '; charset=utf-8'), 'Content-Length': data.length, 'Cache-Control': ['index.html', 'app.js', 'styles.css'].includes(file) ? 'no-cache' : 'public, max-age=86400', ...res._secHeaders });
        return res.end(data);
      } catch { return send(res, 404, { error: 'غير موجود' }); }
    }
    if (method === 'GET' && p === '/manifest.webmanifest') {
      res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8', ...res._secHeaders });
      return res.end(JSON.stringify({ name: 'غالي — إعلانات مبوبة مع ضمان', short_name: 'غالي', lang: 'ar', dir: 'rtl',
        start_url: '/', scope: '/', display: 'standalone', background_color: '#f5f2ff', theme_color: '#17113f',
        icons: [{ src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' }, { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }] }));
    }
    if (method === 'GET' && p === '/icon.svg') {
      // غلاف SVG حول نفس PNG المضمّن حتى تظهر الهوية الجديدة لأي مرجع قديم
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Security-Policy': "default-src 'none'; img-src data:; sandbox", 'Cache-Control': 'public, max-age=86400', ...res._secHeaders });
      if (LOGO_BUFFERS['icon-512.png'])
        return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><image width="512" height="512" href="data:image/png;base64,' + LOGO_BUFFERS['icon-512.png'].toString('base64') + '"/></svg>');
      return res.end('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="112" fill="#17113f"/><text x="256" y="348" font-family="Arial,sans-serif" font-size="270" font-weight="900" fill="#ffffff" text-anchor="middle">غ</text></svg>');
    }
    if (method === 'GET' && p === '/sw.js') {
      res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Service-Worker-Allowed': '/', 'Cache-Control': 'no-cache', ...res._secHeaders });
      return res.end("const C='ghali-v76';self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(['/','/app.js?v=76','/styles.css?v=76','/manifest.webmanifest','/icon-192.png','/icon-512.png','/favicon.png'])).then(()=>self.skipWaiting()))});"
        + "self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==C).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});"
        + "self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||e.request.url.includes('/api/'))return;e.respondWith(fetch(e.request).then(r=>{const cp=r.clone();caches.open(C).then(c=>c.put(e.request,cp));return r}).catch(()=>caches.match(e.request)))})");
    }
    // صفحة مشاركة لكل إعلان ببيانات وصفية
    const shareMatch = p.match(/^\/ad\/([\w-]+)$/);
    if (shareMatch && method === 'GET') {
      const l = store.listings.find(x => x.id === shareMatch[1]);
      if (!l || ['hidden', 'deleted'].includes(l.status) || !isVisibleCategory(l.category)) return send(res, 404, { error: 'الإعلان غير موجود' });
      const escHtml = (t) => String(t == null ? '' : t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const hostOk = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(String(req.headers.host || ''));
      const origin = (isHttps(req) ? 'https://' : 'http://') + (hostOk ? req.headers.host : 'localhost');
      const shareUrl = origin + '/ad/' + l.id;
      const firstImg = (l.images || []).find(x => /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(String(x)));
      const img = firstImg ? origin + firstImg : origin + '/icon-512.png';
      const desc = (l.description || '') + ' — ' + l.price + ' ر.س في ' + l.city + (isContactOnlyCategory(l.category) ? '، إعلان للتواصل فقط في غالي.' : l.category === 'cars' ? '، والحجز بعربون في غالي.' : '، والشراء بالضمان في غالي.');
      const specRows = (SPEC_FIELDS[l.category] || []).filter(f => l.specs && l.specs[f.key] != null)
        .map(f => '<tr><th>' + escHtml(f.label) + '</th><td>' + escHtml(l.specs[f.key]) + '</td></tr>').join('');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...res._secHeaders });
      return res.end('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
        + '<meta name="viewport" content="width=device-width, initial-scale=1">'
        + '<title>' + escHtml(l.title) + ' — غالي</title>'
        + '<meta name="description" content="' + escHtml(desc) + '">'
        + '<link rel="canonical" href="' + escHtml(shareUrl) + '">'
        + '<meta property="og:type" content="product"><meta property="og:site_name" content="غالي">'
        + '<meta property="og:title" content="' + escHtml(l.title) + '">'
        + '<meta property="og:description" content="' + escHtml(desc) + '">'
        + '<meta property="og:url" content="' + escHtml(shareUrl) + '">'
        + '<meta property="og:image" content="' + escHtml(img) + '">'
        + '<meta name="twitter:card" content="summary_large_image">'
        + '<link rel="manifest" href="/manifest.webmanifest"><link rel="icon" href="/favicon.png" type="image/png"><link rel="apple-touch-icon" href="/apple-touch-icon.png">'
        + '<link rel="stylesheet" href="/styles.css?v=76"></head><body>'
        + '<header><div class="header-inner"><div class="brand-row"><img class="brand-mark brand-logo" src="/icon-192.png" alt="شعار غالي" width="62" height="62"><div><div class="logo">غالي<span class="logo-dot">.</span></div><div class="tagline">بيع واشترِ بضمان</div></div></div></div></header>'
        + '<main><div class="panel"><div class="big-icon">' + escHtml(l.icon) + '</div>'
        + '<h2>' + escHtml(l.title) + '</h2><div class="price" style="font-size:26px">' + l.price + ' ر.س</div>'
        + '<div class="meta">📍 ' + escHtml(l.city) + ' • البائع: ' + escHtml(l.sellerName) + '</div>'
        + (specRows ? '<table>' + specRows + '</table>' : '')
        + '<p style="line-height:1.9">' + escHtml(l.description) + '</p>'
        + '<a class="btn" style="display:block;text-align:center;text-decoration:none" href="/?ad=' + escHtml(l.id) + '">' + (isContactOnlyCategory(l.category) ? 'افتح الإعلان في غالي وراسل المعلن' : l.category === 'cars' ? 'افتح الإعلان في غالي واحجز بعربون' : 'افتح الإعلان في غالي واشترِ بالضمان') + '</a>'
        + '<div class="meta">⚠️ نسخة تجريبية: الدفع محاكاة بدون فلوس حقيقية.</div>'
        + '</div></main></body></html>');
    }
    const uploadMatch = p.match(/^\/uploads\/([a-f0-9]{32}\.(?:png|jpg|webp|gif))$/);
    if (uploadMatch && method === 'GET') {
      const fp = path.join(uploadDir, uploadMatch[1]);
      const types = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif' };
      const servePhoto = (data) => {
        res.writeHead(200, { 'Content-Type': types[uploadMatch[1].split('.')[1]], 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=86400, immutable', 'Content-Security-Policy': "default-src 'none'; sandbox", 'Content-Disposition': 'inline', ...res._secHeaders });
        return res.end(data);
      };
      try { return servePhoto(fs.readFileSync(fp)); } catch (e) { /* ليست محليًا: جرّب التخزين الخارجي */ }
      if (externalEnabled) {
        try {
          const r = await fetchImpl(supabaseUrl + '/storage/v1/object/' + encodeURIComponent(supabaseBucket) + '/' + encodeURIComponent(uploadMatch[1]),
            { headers: sbHeaders() });
          if (r.ok) {
            const data = Buffer.from(await r.arrayBuffer());
            const ext = uploadMatch[1].split('.')[1];
            const magicOk = Object.values(IMAGE_TYPES).some(t => t.ext === ext && t.magic(data));
            if (data.length && data.length <= MAX_IMAGE_BYTES && magicOk) {
              try { fs.mkdirSync(uploadDir, { recursive: true, mode: 0o700 }); fs.writeFileSync(fp, data, { mode: 0o644 }); } catch (e) {}
              return servePhoto(data);
            }
          }
        } catch (e) { console.error('Ghali photo fetch:', e.message); }
      }
      return send(res, 404, { error: 'الصورة غير موجودة' });
    }
    const legalPages = {
      '/terms': ['شروط الاستخدام', ['باستخدامك «غالي» توافق على أن المنصة وسيط إعلانات وضمان بين الشاري والبائع، وأن البائع مسؤول عن صدق إعلانه وسلامة سلعته.', 'يُمنع نشر سلع ممنوعة أو مسروقة أو مضللة، ويحق للإدارة إخفاء أي إعلان مخالف وإيقاف الحسابات المسيئة.', 'عمولة المنصة على سعر السلعة فقط دون الشحن: 2% من سعر السلعة وبحد أدنى 5 ريالات، ولا تتجاوز العمولة سعر السلعة أبدًا (بيع بـ50 ريالًا عمولته 5 ريالات، وبـ150 ريالًا عمولته 5 ريالات، وبـ300 ريال عمولته 6 ريالات، وبـ500 ريال عمولته 10 ريالات، وبـ1000 ريال عمولته 20 ريالًا، وبـ5000 ريال عمولته 100 ريال)، وتُخصم من المبلغ المحجوز قبل تحويل صافي البائع. رسوم الحماية والدفع بند منفصل يدفعه المشتري فوق سعر السلعة والشحن ويظهر قبل الدفع، ولا تُخصم من عمولة المنصة ولا من مستحقات البائع؛ قيمتها الحالية محاكاة تقديرية 1% من سعر السلعة وتُستبدل برسوم مزوّد الدفع المرخّص الفعلية قبل الإطلاق الحقيقي. رسوم التمييز والمتجر والشحن تظهر قبل تأكيد أي عملية.', 'السيارات بنظام العربون لا الحجز الكامل: يدفع المشتري عربونًا محجوزًا عند المنصة = 2% من سعر السيارة بحد أدنى 200 ريال وبحد أقصى 5000 ريال (سيارة بـ5000 ريال عربونها 200 ريال وهو الحد الأدنى، وسيارة بـ50000 ريال عربونها 1000 ريال، وسيارة بـ400000 ريال عربونها 5000 ريال فقط لا 8000 ريال، وهو عمولة المنصة)، ولا يُحجز باقي السعر؛ المعاينة والفحص ودفع باقي السعر ونقل الملكية رسميًا تتم خارج التطبيق. إذا أكّد الطرفان «تمت البيعة» أو مرت 3 أيام من حجز العربون دون اعتراض أو نزاع، أصبح العربون عمولة للمنصة ودفع المشتري باقي السعر للبائع خارج التطبيق. إذا انسحب المشتري دون سبب ذهب العربون للبائع تعويضًا عن حجز السيارة ولم تأخذ المنصة شيئًا. إذا انسحب البائع أو كانت السيارة مخالفة للوصف رجع العربون للمشتري كاملًا. أما العقارات (فلل وأراضٍ وشقق) فهي في الوقت الحالي للإعلانات والتواصل فقط: لا عربون ولا عمولة ولا حجز مبلغ ولا ضمان عليها داخل المنصة، حتى يتم ترتيب ترخيص الوساطة العقارية اللازم؛ وأي اتفاق أو دفع خارج المنصة يكون على مسؤولية الطرفين ولا تضمنه المنصة.']],
      '/escrow-policy': ['سياسة الضمان والاسترداد والنزاعات', ['يُحجز مبلغ الشاري عند المنصة ولا يُحوَّل للبائع إلا بعد تأكيد الاستلام أو انتهاء مهلة التأكيد (3 أيام بعد الشحن) دون نزاع، يدفع المشتري سعر السلعة + الشحن (إن اختار شحن المنصة) + رسوم الحماية والدفع كبند منفصل (محاكاة تقديرية 1% من سعر السلعة حاليًا، لا تُخصم من عمولة المنصة ولا من البائع)، ويبقى المبلغ محجوزًا ومعلّقًا لدى مزوّد دفع مرخّص عند الإطلاق الحقيقي ولا يصل للبائع فورًا. عند الإفراج تُخصم عمولة المنصة على سعر السلعة فقط (2% وبحد أدنى 5 ريالات، ولا تتجاوز سعر السلعة؛ فبيع بـ50 ريالًا عمولته 5 ريالات، وبـ300 ريال عمولته 6 ريالات، وبـ1000 ريال عمولته 20 ريالًا) قبل تحويل صافي البائع، ويرى البائع قبل قبول أي عرض: سعر البيعة − عمولة المنصة = صافيّه. وبعد تأكيد المشتري الاستلام يصل صافي مبلغ البائع إلى حسابه البنكي خلال 1 إلى 3 أيام عمل (بعد تفعيل الدفع الحقيقي؛ حاليًا الدفع محاكاة).', 'قبل الشحن يستطيع الشاري الإلغاء واسترداد كامل المبلغ. بعد الشحن يكون الطريق هو فتح نزاع مع رفع الأدلة والتعليقات.', 'في النزاع يبقى المبلغ محجوزًا حتى تحسمه الإدارة: إفراج للبائع بعد خصم عمولة المنصة (2% من سعر السلعة وبحد أدنى 5 ريالات، ولا تتجاوز سعر السلعة)، أو استرداد كامل للشاري شاملًا رسوم الحماية والدفع المحجوزة. قرار الإدارة مبني على الأدلة المقدمة من الطرفين.', 'الكوبونات تخصم من رسوم الشحن/التمييز فقط ولا تمس سعر البائع، والكوبون المستهلك في صفقة مستردة يبقى مستهلكًا.', 'السيارات استثناء من الحجز الكامل وتعمل بالعربون: عربون محجوز = 2% من سعر السيارة بحد أدنى 200 ريال وبحد أقصى 5000 ريال فقط (5000 ريال ← عربون 200 ريال وهو الحد الأدنى، و50000 ريال ← عربون 1000 ريال، و400000 ريال ← عربون 5000 ريال فقط لا 8000 ريال، وهو عمولة المنصة)، بلا شحن وبلا رسوم حماية على العربون، وباقي السعر ونقل الملكية خارج التطبيق بعد المعاينة والفحص. تمت البيعة بتأكيد الطرفين «تمت البيعة» أو بمرور 3 أيام دون اعتراض أو نزاع فيصبح العربون عمولة للمنصة. انسحاب المشتري دون سبب يجعل العربون للبائع تعويضًا عن حجز السيارة. انسحاب البائع أو مخالفة السيارة للوصف يعيد العربون للمشتري كاملًا، وطول ما النزاع مفتوح يبقى العربون محجوزًا حتى تحسمه الإدارة. أما العقارات فهي حاليًا للإعلانات والتواصل فقط، بلا عربون وبلا عمولة وبلا حجز مبلغ أو ضمان داخل المنصة، حتى ترتيب ترخيص الوساطة العقارية؛ فلا يوجد مبلغ عقار محجوز لدى المنصة للإفراج عنه.']],
      '/privacy': ['سياسة الخصوصية', ['نجمع الحد الأدنى لتشغيل الخدمة: بيانات الحساب والإعلانات والمحادثات والصفقات وسجل المعاملات.', 'لا نبيع بيانات المستخدمين، ولا تظهر بيانات التواصل الخاصة للطرف الآخر؛ التواصل داخل التطبيق.', 'أدلة النزاع والصور تُستخدم لمراجعة الإدارة وحسم النزاعات فقط، ويجب تحديد مدة احتفاظ بها قبل الإنتاج.']],
      '/faq': ['الأسئلة الشائعة', [
        'هل نشر الإعلان مجاني؟ نعم، النشر مجاني ضمن الحد المجاني. تمييز الإعلان اختياري بباقات: يوم واحد 9 ريالات، أسبوع (7 أيام) 29 ريالًا، شهر (30 يومًا) 49 ريالًا، سنة (365 يومًا) 299 ريالًا (دفع محاكاة حاليًا)، واشتراك المتجر اختياري بـ49 ريالًا شهريًا.',
        'كيف يحميني الضمان؟ فلوسك محجوزة عند المنصة ولا تصل للبائع حتى تؤكد الاستلام أو تنتهي المهلة دون نزاع.',
        'كم عمولة المنصة؟ على سعر السلعة فقط دون الشحن: 2% وبحد أدنى 5 ريالات، ولا تتجاوز سعر السلعة؛ فبيع بـ50 ريالًا عمولته 5 ريالات، وبـ150 ريالًا عمولته 5 ريالات، وبـ300 ريال عمولته 6 ريالات، وبـ500 ريال عمولته 10 ريالات، وبـ1000 ريال عمولته 20 ريالًا، وبـ5000 ريال عمولته 100 ريال. تُخصم العمولة من المحجوز قبل تحويل صافي البائع، ويرى البائع قبل قبول العرض: سعر البيعة − العمولة = صافيّه. وما رسوم الحماية والدفع؟ بند منفصل يدفعه المشتري فوق السعر والشحن ويظهر قبل الدفع (محاكاة تقديرية 1% من سعر السلعة حاليًا، تُستبدل برسوم مزوّد الدفع المرخّص الفعلية قبل الإطلاق الحقيقي)، ولا تُخصم من عمولة المنصة ولا من مستحقات البائع.',
        'متى يصل المبلغ للبائع؟ بعد تأكيد المشتري الاستلام من صفحة «صفقاتي»، ومهلة التأكيد 3 أيام بعد الشحن؛ فإن انتهت دون تأكيد أو نزاع اكتملت الصفقة تلقائيًا. وبعد تأكيد المشتري الاستلام يصل صافي مبلغ البائع إلى حسابه البنكي خلال 1 إلى 3 أيام عمل (بعد تفعيل الدفع الحقيقي؛ حاليًا الدفع محاكاة).',
        'ماذا لو لم تصلني السلعة أو وصلت مختلفة عن الوصف؟ افتح نزاعًا من صفحة «صفقاتي» وارفع الأدلة، ويبقى المبلغ محجوزًا حتى تحسمه الإدارة: استرداد للمشتري أو إفراج للبائع.',
        'كيف يتم بيع السيارات؟ بالعربون لا بحجز السعر كاملًا: تحجز عربونًا = 2% من سعر السيارة بحد أدنى 200 ريال وبحد أقصى 5000 ريال عند المنصة (سيارة بـ5000 ريال عربونها 200 ريال وهو الحد الأدنى، وسيارة بـ50000 ريال عربونها 1000 ريال، وسيارة بـ400000 ريال عربونها 5000 ريال فقط لا 8000 ريال)، ثم تعاين وتفحص وتدفع باقي السعر للبائع وتنقل الملكية رسميًا خارج التطبيق. إذا أكّد الطرفان «تمت البيعة» أو مرت 3 أيام دون اعتراض أو نزاع أصبح العربون عمولة المنصة. إذا انسحبت دون سبب ذهب العربون للبائع تعويضًا عن حجز السيارة، وإذا انسحب البائع أو خالفت السيارة الوصف رجع لك العربون كاملًا. وكيف يتم التعامل مع العقارات؟ العقارات حاليًا للإعلانات والتواصل فقط داخل التطبيق: لا عربون ولا عمولة ولا حجز مبلغ ولا ضمان عليها، حتى ترتيب ترخيص الوساطة العقارية، فراسل المعلن داخل التطبيق ولا تعتبر أي دفع خارج المنصة مضمونًا منها.',
        'ما خيارات الشحن عند الشراء؟ تختار بين الشحن عن طريق التطبيق برسوم تظهر قبل التأكيد، أو الاتفاق مع البائع على الشحن/الاستلام دون رسوم شحن في التطبيق.',
        'ما «خدمات النقل»؟ قسم لسطحات نقل السيارات وسيارات نقل العفش ونقل الحيوانات والنقل العام؛ تطلب الخدمة ويقبلها المزود بسعر متفق عليه، وهي مجانًا في البداية بدون عمولة من المنصة.',
        'هل يظهر رقم جوالي للآخرين؟ لا، الرقم مخفي افتراضيًا؛ ومن «متجري» تقدر تفعّل إظهاره فيظهر زرّا الاتصال وواتساب في إعلاناتك، وتقدر تخفيه في أي وقت.',
        'كيف تعمل إعلانات الوظائف والعقارات؟ كلاهما للتواصل فقط داخل التطبيق حاليًا، بلا دفع ضمان ولا عروض سعر؛ والعقارات بلا عربون ولا عمولة حتى ترتيب ترخيص الوساطة العقارية، ولا تدفع أي مبلغ مقابل التوظيف.',
        'متى أقيّم الطرف الآخر؟ بعد إتمام الصفقة فقط، فكل تقييم مرتبط بصفقة مكتملة فعلًا.',
        'هل الدفع حقيقي الآن؟ لا، هذه نسخة تجريبية بالمحاكاة حتى التعاقد مع شركة دفع/ضمان مرخصة.',
      ]],
    };
    if (method === 'GET' && legalPages[p]) {
      const [title, paras] = legalPages[p];
      const escHtml = (t) => String(t).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', ...res._secHeaders });
      return res.end('<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="utf-8">'
        + '<meta name="viewport" content="width=device-width, initial-scale=1"><title>' + escHtml(title) + ' — غالي</title>'
        + '<link rel="stylesheet" href="/styles.css?v=76"></head><body>'
        + '<header><div class="header-inner"><div class="brand-row"><img class="brand-mark brand-logo" src="/icon-192.png" alt="شعار غالي" width="62" height="62"><div><div class="logo">غالي<span class="logo-dot">.</span></div><div class="tagline">بيع واشترِ بضمان</div></div></div></div></header>'
        + '<main><div class="panel"><h2>' + escHtml(title) + '</h2>'
        + '<div class="msg err">⚠️ مسودة للنسخة التجريبية — تحتاج مراجعة واعتمادًا قانونيًا قبل الإنتاج الحقيقي، والدفع حاليًا محاكاة بدون فلوس حقيقية.</div>'
        + paras.map(x => '<p style="line-height:2">' + escHtml(x) + '</p>').join('')
        + '<nav aria-label="صفحات قانونية" style="position:static;box-shadow:none">'
        + '<a href="/terms">الشروط</a> • <a href="/escrow-policy">سياسة الضمان والاسترداد</a> • <a href="/privacy">الخصوصية</a> • <a href="/faq">الأسئلة الشائعة</a> • <a href="/">الرئيسية</a></nav>'
        + '</div></main></body></html>');
    }
    if (p === '/health') return send(res, 200, { ok: true, app: 'ghali-market', version: APP_VERSION,
      persistence: { mode: persistence.mode, ready: persistence.ready, degraded: !!persistence.lastError } });
    if (p === '/api/meta') return send(res, 200, { categories: CATEGORIES, cities: CITIES, commissionRate, commissionMin: COMMISSION_MIN, protectionFeeRate: PROTECTION_FEE_RATE, carDepositRate: CAR_DEPOSIT_RATE, carDepositMin: CAR_DEPOSIT_MIN, carDepositCap: CAR_DEPOSIT_CAP, carDepositDays: CAR_DEPOSIT_DAYS, contactOnlyCategories: CONTACT_ONLY_CATEGORIES, featuredPackages: FEATURED_PACKAGES, shippingFee, shippingMethodLabels: SHIPPING_METHOD_LABELS, transportTypes: TRANSPORT_TYPES, transportCommissionRate: TRANSPORT_COMMISSION_RATE, noAuctionCategories: NO_AUCTION_CATEGORIES, auctionEnabled: false, storePricePerMonth, freeListingLimit, storeListingLimit, maxImages: null, maxImageBytes: MAX_IMAGE_BYTES, googleEnabled, passwordResetEnabled: !!(brevoApiKey && isValidEmail(mailFrom) && fetchImpl), persistenceMode: persistence.mode,
      specFields: SPEC_FIELDS, carMakes: CAR_MAKES, preModeration: !!store.settings.preModeration, version: APP_VERSION, demo: true });

    // ---- الحسابات ----
    function createSession(user) {
      store.sessions = store.sessions.filter(x => x.expiresAt > nowFn());
      const mine = store.sessions.filter(x => x.userId === user.id);
      if (mine.length >= 10) store.sessions = store.sessions.filter(x => x.userId !== user.id || mine.slice(-9).includes(x));
      const token = crypto.randomBytes(32).toString('hex');
      store.sessions.push({ tokenHash: tokenHash(token), userId: user.id, createdAt: nowFn(), expiresAt: nowFn() + 30 * 24 * 3600e3 });
      return token;
    }
    const b64url = (buf) => Buffer.from(buf).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    const fromB64url = (t) => Buffer.from(String(t).replace(/-/g, '+').replace(/_/g, '/'), 'base64');
    function googleRedirectUri(req) {
      if (googleRedirectUriEnv) return googleRedirectUriEnv;
      if (publicBaseUrl) return publicBaseUrl + '/api/auth/google/callback';
      const hostOk = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(String(req.headers.host || ''));
      return (isHttps(req) ? 'https://' : 'http://') + (hostOk ? req.headers.host : 'localhost') + '/api/auth/google/callback';
    }
    if (p === '/api/auth/google' && method === 'GET') {
      if (!googleEnabled) return send(res, 404, { error: 'الدخول بجوجل غير مفعّل بعد' });
      const gKey = 'google:' + clientIp(req);
      if (authRateLimited(gKey, 30, 15 * 60e3)) return send(res, 429, { error: 'محاولات الدخول كثيرة، انتظر شوي وحاول مرة ثانية.' });
      recordAuthAttempt(gKey);
      const state = b64url(crypto.randomBytes(24));
      const nonce = b64url(crypto.randomBytes(24));
      const verifier = b64url(crypto.randomBytes(48));
      const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
      const cookieVal = b64url(JSON.stringify({ state, nonce, verifier, exp: nowFn() + 10 * 60e3 }));
      const params = new URLSearchParams({ client_id: googleClientId, redirect_uri: googleRedirectUri(req),
        response_type: 'code', scope: 'openid email profile', state, nonce,
        code_challenge: challenge, code_challenge_method: 'S256', prompt: 'select_account' });
      res.writeHead(302, { Location: 'https://accounts.google.com/o/oauth2/v2/auth?' + params.toString(),
        'Set-Cookie': 'ghali_oauth=' + cookieVal + '; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=600' + (isHttps(req) ? '; Secure' : ''),
        ...res._secHeaders });
      return res.end();
    }
    if (p === '/api/auth/google/callback' && method === 'GET') {
      const fail = () => { res.writeHead(302, { Location: '/?authError=google',
        'Set-Cookie': 'ghali_oauth=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0' + (isHttps(req) ? '; Secure' : ''),
        ...res._secHeaders }); return res.end(); };
      if (!googleEnabled) return send(res, 404, { error: 'الدخول بجوجل غير مفعّل بعد' });
      try {
        const saved = JSON.parse(fromB64url(parseCookies(req).ghali_oauth || '').toString('utf8'));
        const state = url.searchParams.get('state') || '';
        const code = url.searchParams.get('code') || '';
        if (!code || !saved.state || saved.exp < nowFn()
          || state.length !== saved.state.length
          || !crypto.timingSafeEqual(Buffer.from(state), Buffer.from(saved.state))) return fail();
        const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ code, client_id: googleClientId, client_secret: googleClientSecret,
            redirect_uri: googleRedirectUri(req), grant_type: 'authorization_code', code_verifier: saved.verifier }).toString(),
        });
        if (!tokenRes.ok) return fail();
        const tokens = await tokenRes.json();
        if (!tokens.access_token || !tokens.id_token) return fail();
        // التحقق من توقيع id_token بمفاتيح جوجل العامة (RS256/JWKS) وادعاءاته
        const parts = String(tokens.id_token).split('.');
        if (parts.length !== 3) return fail();
        const header = JSON.parse(fromB64url(parts[0]).toString('utf8'));
        const claims = JSON.parse(fromB64url(parts[1]).toString('utf8'));
        if (header.alg !== 'RS256' || !header.kid) return fail();
        const certsRes = await fetchImpl('https://www.googleapis.com/oauth2/v3/certs');
        if (!certsRes.ok) return fail();
        const jwk = ((await certsRes.json()).keys || []).find(k => k.kid === header.kid);
        if (!jwk) return fail();
        const pub = crypto.createPublicKey({ key: jwk, format: 'jwk' });
        const sigOk = crypto.verify('RSA-SHA256', Buffer.from(parts[0] + '.' + parts[1]), pub, fromB64url(parts[2]));
        if (!sigOk) return fail();
        if (claims.aud !== googleClientId
          || !['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
          || !(claims.exp * 1000 > nowFn()) || claims.nonce !== saved.nonce || !claims.sub) return fail();
        const infoRes = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo',
          { headers: { Authorization: 'Bearer ' + tokens.access_token } });
        if (!infoRes.ok) return fail();
        const info = await infoRes.json();
        const email = normalizeEmail(info.email || claims.email);
        const emailVerified = info.email_verified === true || info.email_verified === 'true'
          || claims.email_verified === true || claims.email_verified === 'true';
        if (info.sub !== claims.sub || !isValidEmail(email) || !emailVerified) return fail();
        let user = store.users.find(u => u.googleSub && u.googleSub === claims.sub);
        if (!user) user = store.users.find(u => u.email && u.email.toLowerCase() === email);
        if (user) {
          if (user.googleSub && user.googleSub !== claims.sub) return fail();
          user.googleSub = claims.sub;
          if (!user.email) user.email = email;
        } else {
          user = { id: id('user'), name: clean(info.name || claims.name || email.split('@')[0], 60) || 'مستخدم غالي',
            username: usernameFromEmail(email), email, googleSub: claims.sub,
            salt: null, pwHash: null, pwVersion: 0, createdAt: nowFn(),
            walletBalance: 0, verified: false, store: null, phone: null, showPhone: false, textOnlyContact: false, vacation: { active: false, message: '', until: null } };
          store.users.push(user);
        }
        const token = createSession(user);
        persist();
        res.writeHead(302, { Location: '/',
          'Set-Cookie': [sessionCookie(req, token, 30 * 24 * 3600),
            'ghali_oauth=; Path=/api/auth/google; HttpOnly; SameSite=Lax; Max-Age=0' + (isHttps(req) ? '; Secure' : '')],
          ...res._secHeaders });
        return res.end();
      } catch (e) { console.error('Ghali google auth:', e.message); return fail(); }
    }
    if (p === '/api/register' && method === 'POST') {
      const regKey = 'register:' + clientIp(req);
      if (authRateLimited(regKey, 60, 3600e3)) return send(res, 429, { error: 'محاولات إنشاء الحساب كثيرة، انتظر ساعة وحاول مرة ثانية.' });
      recordAuthAttempt(regKey);
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      if (b.termsAccepted !== true) return send(res, 400, { error: 'لازم توافق على شروط الاستخدام وسياسة الخصوصية لإنشاء الحساب' });
      const name = clean(b.name, 60), password = String(b.password || '');
      const email = normalizeEmail(b.email);
      let username = clean(b.username, 40).toLowerCase();
      if (!name) return send(res, 400, { error: 'اكتب الاسم الظاهر' });
      if (email) {
        if (!isValidEmail(email)) return send(res, 400, { error: 'اكتب إيميل صحيح، مثال: name@example.com' });
        if (store.users.some(u => u.email && u.email.toLowerCase() === email))
          return send(res, 409, { error: 'هذا الإيميل مسجل من قبل، سجل الدخول به أو استخدم إيميل آخر' });
        username = usernameFromEmail(email);
      } else if (username) {
        // توافق مع الحسابات/العملاء القدامى فقط؛ الواجهة الحالية تسجل بالإيميل.
        if (!/^[a-z0-9_.-]{3,40}$/.test(username)) return send(res, 400, { error: 'اسم مستخدم غير صالح (حروف إنجليزية وأرقام، 3 أحرف على الأقل)' });
        if (store.users.some(u => u.username === username)) return send(res, 409, { error: 'اسم المستخدم مستخدم من قبل' });
      } else {
        return send(res, 400, { error: 'اكتب الإيميل لإنشاء الحساب' });
      }
      if (password.length < 8 || password.length > 200) return send(res, 400, { error: 'كلمة المرور 8 أحرف على الأقل' });
      const salt = crypto.randomBytes(16).toString('hex');
      const user = { id: id('user'), name, username, email: email || null, salt, pwHash: hashPw(password, salt), pwVersion: 2, createdAt: nowFn(),
        walletBalance: 0, verified: false, store: null, phone: null, showPhone: false, textOnlyContact: false, termsAcceptedAt: nowFn() };
      store.users.push(user); persist();
      return send(res, 201, { ok: true, user: { id: user.id, name: user.name, username: user.username, email: user.email } });
    }
    if (p === '/api/login' && method === 'POST') {
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const identifier = clean(b.email || b.username || b.identifier, 254).toLowerCase();
      const ipKey = 'login-ip:' + clientIp(req);
      const idKey = 'login-id:' + identifier;
      if (authRateLimited(ipKey, 30, 15 * 60e3) || authRateLimited(idKey, 10, 15 * 60e3))
        return send(res, 429, { error: 'محاولات الدخول كثيرة، انتظر 15 دقيقة وحاول مرة ثانية.' });
      const user = store.users.find(u => (u.email && u.email.toLowerCase() === identifier) || u.username === identifier);
      if (!verifyPw(String(b.password || ''), user || null) || !user) {
        recordAuthAttempt(ipKey); recordAuthAttempt(idKey);
        return send(res, 401, { error: 'الإيميل أو كلمة المرور غير صحيحة' });
      }
      clearAuthAttempts(idKey);
      if (user.pwVersion !== 2) { // ترقية هاش الحسابات القديمة عند أول دخول ناجح
        user.salt = crypto.randomBytes(16).toString('hex');
        user.pwHash = hashPw(String(b.password || ''), user.salt); user.pwVersion = 2;
      }
      const token = createSession(user);
      persist();
      return send(res, 200, { token, user: { id: user.id, name: user.name, username: user.username, email: user.email || null } },
        { 'Set-Cookie': sessionCookie(req, token, 30 * 24 * 3600) });
    }
    if (p === '/api/logout' && method === 'POST') {
      const t = sessionToken(req);
      if (t) store.sessions = store.sessions.filter(x => x.tokenHash !== tokenHash(t));
      persist();
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (p === '/api/change-password' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const pwKey = 'change-pw:' + u.id;
      if (authRateLimited(pwKey, 5, 15 * 60e3)) return send(res, 429, { error: 'المحاولات كثيرة، انتظر 15 دقيقة وحاول مرة ثانية.' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      if (u.pwHash && !verifyPw(String(b.currentPassword || ''), u)) {
        recordAuthAttempt(pwKey);
        return send(res, 401, { error: 'كلمة المرور الحالية غير صحيحة' });
      }
      const next = String(b.newPassword || '');
      if (next.length < 8 || next.length > 200) return send(res, 400, { error: 'كلمة المرور الجديدة 8 أحرف على الأقل' });
      u.salt = crypto.randomBytes(16).toString('hex');
      u.pwHash = hashPw(next, u.salt); u.pwVersion = 2;
      store.sessions = store.sessions.filter(x => x.userId !== u.id); // إبطال كل الجلسات
      persist();
      return send(res, 200, { ok: true, note: 'تم تغيير كلمة المرور وإنهاء كل الجلسات — سجل الدخول من جديد' },
        { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    // ---- استعادة كلمة المرور بالإيميل (Brevo) ----
    // الرد عام دائمًا حتى لا يُكشف وجود الحساب؛ الرمز الخام لا يُحفظ ولا يُسجَّل، هاشه فقط.
    const RESET_GENERIC = 'إذا كان هذا الإيميل مسجلًا عندنا، أرسلنا له رابط استعادة كلمة المرور. افتح إيميلك واضغط الرابط خلال ساعة.';
    function resetLink(req, token) {
      let base = appBaseUrl;
      if (!base) {
        const hostOk = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(String(req.headers.host || ''));
        base = (isHttps(req) ? 'https://' : 'http://') + (hostOk ? req.headers.host : 'localhost');
      }
      return base + '/?reset=' + encodeURIComponent(token);
    }
    async function sendResetEmail(user, link) {
      if (!brevoApiKey || !isValidEmail(mailFrom) || !fetchImpl) return false; // خامدة بدون إعداد
      const escHtml = (t) => String(t == null ? '' : t).replace(/[&<>"']/g,
        c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
      const r = await fetchImpl('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'api-key': brevoApiKey, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          sender: { name: mailFromName, email: mailFrom },
          to: [{ email: user.email, name: user.name || '' }],
          subject: 'استعادة كلمة المرور في غالي',
          textContent: 'أهلًا ' + (user.name || '') + '،\n\nطلبت استعادة كلمة مرور حسابك في غالي. افتح الرابط التالي لتعيين كلمة مرور جديدة (صالح لمدة ساعة واحدة):\n'
            + link + '\n\nإذا لم تطلب الاستعادة، تجاهل هذا الإيميل وكلمة مرورك لن تتغير.',
          htmlContent: '<div dir="rtl" style="font-family:Arial,sans-serif;line-height:1.9">'
            + '<p>أهلًا ' + escHtml(user.name || '') + '،</p>'
            + '<p>طلبت استعادة كلمة مرور حسابك في <b>غالي</b>. اضغط الزر التالي لتعيين كلمة مرور جديدة (الرابط صالح لمدة ساعة واحدة):</p>'
            + '<p><a href="' + escHtml(link) + '" style="display:inline-block;background:#6d28d9;color:#fff;padding:12px 26px;border-radius:12px;text-decoration:none;font-weight:bold">تعيين كلمة مرور جديدة</a></p>'
            + '<p>أو انسخ هذا الرابط في متصفحك:<br>' + escHtml(link) + '</p>'
            + '<p>إذا لم تطلب الاستعادة، تجاهل هذا الإيميل وكلمة مرورك لن تتغير.</p></div>',
        }),
      });
      if (!r.ok) throw new Error('Brevo HTTP ' + r.status);
      return true;
    }
    if (p === '/api/auth/forgot' && method === 'POST') {
      const b = await readBody(req) || {};
      const email = normalizeEmail(b.email);
      const ipKey = 'forgot-ip:' + clientIp(req);
      const emailKey = 'forgot-email:' + email;
      if (authRateLimited(ipKey, 20, 3600e3) || (email && authRateLimited(emailKey, 5, 3600e3)))
        return send(res, 429, { error: 'محاولات استعادة كلمة المرور كثيرة، انتظر شوي وحاول مرة ثانية.' });
      recordAuthAttempt(ipKey);
      if (email) recordAuthAttempt(emailKey);
      const user = isValidEmail(email)
        ? store.users.find(u => u.email && u.email.toLowerCase() === email) : null;
      if (user && user.pwHash && user.salt) {
        // رمز جديد يلغي أي روابط سابقة لهذا الحساب، ويُحفظ هاشه فقط لمدة ساعة
        store.resetTokens = store.resetTokens.filter(x => x.userId !== user.id && !x.usedAt && x.expiresAt > nowFn());
        const token = crypto.randomBytes(32).toString('hex');
        store.resetTokens.push({ id: id('reset'), userId: user.id, tokenHash: tokenHash(token),
          createdAt: nowFn(), expiresAt: nowFn() + 3600e3, usedAt: null });
        persist();
        try { await sendResetEmail(user, resetLink(req, token)); }
        catch (e) { console.error('Ghali password reset email failed:', e.message); }
      } else {
        tokenHash(crypto.randomBytes(32).toString('hex')); // عمل مماثل حتى لا يفضح التوقيت وجود الحساب
      }
      return send(res, 200, { ok: true, message: RESET_GENERIC });
    }
    if (p === '/api/auth/reset' && method === 'POST') {
      const b = await readBody(req) || {};
      const token = String(b.token || '').trim();
      const next = String(b.newPassword || '');
      const ipKey = 'reset-ip:' + clientIp(req);
      if (authRateLimited(ipKey, 20, 15 * 60e3))
        return send(res, 429, { error: 'المحاولات كثيرة، انتظر 15 دقيقة واطلب رابط استعادة جديد.' });
      if (next.length < 8 || next.length > 200)
        return send(res, 400, { error: 'كلمة المرور الجديدة 8 أحرف على الأقل' });
      recordAuthAttempt(ipKey);
      const invalid = () => send(res, 400, { error: 'رابط الاستعادة غير صالح أو منتهي — اطلب رابطًا جديدًا من «نسيت كلمة السر؟»' });
      if (!token || token.length > 200) return invalid();
      const hash = tokenHash(token);
      const entry = store.resetTokens.find(x => x.tokenHash === hash);
      if (!entry || entry.usedAt || !(entry.expiresAt > nowFn())) {
        store.resetTokens = store.resetTokens.filter(x => !x.usedAt && x.expiresAt > nowFn());
        persist();
        return invalid();
      }
      const user = store.users.find(u => u.id === entry.userId);
      if (!user || !user.pwHash) {
        store.resetTokens = store.resetTokens.filter(x => x.userId !== entry.userId);
        persist();
        return invalid();
      }
      user.salt = crypto.randomBytes(16).toString('hex');
      user.pwHash = hashPw(next, user.salt); user.pwVersion = 2;
      store.resetTokens = store.resetTokens.filter(x => x.userId !== user.id); // الرمز لمرة واحدة
      store.sessions = store.sessions.filter(x => x.userId !== user.id); // إبطال كل الجلسات
      if (user.email) clearAuthAttempts('login-id:' + user.email.toLowerCase());
      persist();
      return send(res, 200, { ok: true, message: 'تم تعيين كلمة المرور الجديدة — سجل الدخول بها الآن' },
        { 'Set-Cookie': sessionCookie(req, '', 0) });
    }
    if (p === '/api/me') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      return send(res, 200, { id: u.id, name: u.name, username: u.username, email: u.email || null, isAdmin: !!(process.env.ADMIN_EMAIL && u.email && u.email.toLowerCase() === String(process.env.ADMIN_EMAIL).trim().toLowerCase()), ...ratingSummary(u.id),
        walletBalance: u.walletBalance || 0, verified: !!u.verified, logo: safeLogo(u), phone: canonicalPhone(u.phone) || null, showPhone: !!(u.showPhone && u.phone), textOnlyContact: u.textOnlyContact === true,
        store: u.store, storeActive: storeActive(u), vacation: u.vacation || { active: false, message: '', until: null },
        verificationStatus: (store.verificationRequests.filter(v => v.userId === u.id).sort((a, b) => b.at - a.at)[0] || {}).status || null,
        unreadMessages: store.messages.filter(m => m.toId === u.id && !m.readAt).length,
        unreadNotifications: store.notifications.filter(n => n.userId === u.id && !n.read).length });
    }

    // ---- لوجو البائع/المعرض ----
    if (p === '/api/me/logo' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا لرفع اللوجو' });
      const rateLogo = checkRate(u.id, 'uploads'); if (rateLogo) return send(res, 429, { error: rateLogo });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const image = b.image || b.logo;
      if (typeof image !== 'string' || !image) return send(res, 400, { error: 'اختر صورة اللوجو أولًا' });
      const saved = saveImages([image], 1, 'للشعار');
      if (saved.error) return send(res, 400, { error: saved.error });
      u.logo = saved.urls[0];
      persist();
      return send(res, 200, { ok: true, logo: u.logo, sellerLogo: u.logo });
    }
    if (p === '/api/me/logo' && method === 'DELETE') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      u.logo = null;
      persist();
      return send(res, 200, { ok: true, logo: null, sellerLogo: null });
    }

    // ---- رقم تواصل البائع مع اختيار الإظهار/الإخفاء ----
    if (p === '/api/me/phone' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const ratePhone = checkRate(u.id, 'profile'); if (ratePhone) return send(res, 429, { error: ratePhone });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      let phone = canonicalPhone(u.phone) || null;
      let clearing = false;
      if (Object.prototype.hasOwnProperty.call(b, 'phone')) {
        const parsed = canonicalPhone(b.phone);
        if (parsed === null) return send(res, 400, { error: 'اكتب رقم جوال صحيحًا (9 إلى 15 رقمًا، ويمكن أن يبدأ بـ +)' });
        phone = parsed || null; // قيمة فارغة = حذف الرقم (ويُلغى الإظهار تلقائيًا)
        clearing = !parsed;
      }
      const showPhone = b.showPhone === true;
      if (showPhone && !phone && !clearing) return send(res, 400, { error: 'اكتب رقم جوالك أولًا ثم فعّل إظهاره في إعلاناتك' });
      u.phone = phone;
      u.showPhone = !!(showPhone && phone);
      // v46: تفضيل التواصل الكتابي فقط (بدون مكالمات) — غياب الحقل يبقي الاختيار الحالي
      if (Object.prototype.hasOwnProperty.call(b, 'textOnlyContact')) u.textOnlyContact = b.textOnlyContact === true;
      persist();
      return send(res, 200, { ok: true, phone: u.phone, showPhone: u.showPhone, textOnlyContact: u.textOnlyContact === true });
    }

    // ---- خدمات النقل: سطحات ونقل عفش وحيوانات ونقل عام ----
    // التسجيل/التعديل: حساب واحد لكل مستخدم، والرقم باختيار إظهار/إخفاء صريح
    // (افتراضيًا ظاهر للمقدم الجديد حتى يتواصل معه العملاء، ويقدر يقفله أي وقت).
    if (p === '/api/transport/providers' && method === 'GET') {
      const type = url.searchParams.get('type') || '';
      const city = url.searchParams.get('city') || '';
      if (type && !transportTypeOf(type)) return send(res, 400, { error: 'نوع نقل غير معروف' });
      if (city && !CITIES.includes(city)) return send(res, 400, { error: 'مدينة غير معروفة' });
      const providers = store.transportProviders
        .filter(x => x.active !== false && (!type || x.type === type) && (!city || x.city === city))
        .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
        .map(x => publicTransportProvider(x));
      return send(res, 200, { providers, types: TRANSPORT_TYPES, commissionRate: TRANSPORT_COMMISSION_RATE, simulated: true });
    }
    if (p === '/api/my/transport-provider' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const mine = store.transportProviders.find(x => x.userId === u.id);
      return send(res, 200, { provider: mine ? publicTransportProvider(mine, true) : null,
        types: TRANSPORT_TYPES, commissionRate: TRANSPORT_COMMISSION_RATE, simulated: true });
    }
    if (p === '/api/my/transport-provider' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا لتسجيل خدمة النقل' });
      const rateTransport = checkRate(u.id, 'transport'); if (rateTransport) return send(res, 429, { error: rateTransport });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const existing = store.transportProviders.find(x => x.userId === u.id);
      const type = transportTypeOf(b.type) ? b.type : (existing && b.type === undefined ? existing.type : null);
      if (!type) return send(res, 400, { error: 'اختر نوع النقل: سطحة نقل سيارات، سيارة نقل عفش، نقل حيوانات، أو نقل عام' });
      const city = b.city === undefined && existing ? existing.city : clean(b.city, 80);
      if (!CITIES.includes(city)) return send(res, 400, { error: 'اختر مدينة من قائمة مدن ومحافظات السعودية' });
      let phone = existing ? (canonicalPhone(existing.phone) || null) : null;
      if (Object.prototype.hasOwnProperty.call(b, 'phone')) {
        const parsed = canonicalPhone(b.phone);
        if (parsed === null) return send(res, 400, { error: 'اكتب رقم جوال صحيحًا (9 إلى 15 رقمًا، ويمكن أن يبدأ بـ +)' });
        phone = parsed || null;
      }
      if (!phone) return send(res, 400, { error: 'اكتب رقم جوالك حتى يتواصل معك العملاء' });
      const description = b.description === undefined && existing ? existing.description : clean(b.description, 1000);
      const bannedDescription = checkBanned(description);
      if (bannedDescription.error) return send(res, 400, { error: bannedDescription.error });
      const showPhone = b.showPhone === undefined
        ? (existing ? !!existing.showPhone : true) : b.showPhone === true;
      const active = b.active === undefined
        ? (existing ? existing.active !== false : true) : b.active === true;
      let provider = existing;
      if (!provider) {
        provider = { id: id('transport'), userId: u.id, createdAt: nowFn() };
        store.transportProviders.push(provider);
      }
      provider.name = u.name; provider.type = type; provider.city = city; provider.phone = phone;
      provider.showPhone = !!(showPhone && phone); provider.description = description;
      provider.active = active; provider.updatedAt = nowFn();
      persist();
      return send(res, existing ? 200 : 201, { ok: true, provider: publicTransportProvider(provider, true),
        commissionRate: TRANSPORT_COMMISSION_RATE, simulated: true });
    }
    const transportRequestMatch = p.match(/^\/api\/transport\/providers\/([\w-]+)\/requests$/);
    if (transportRequestMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا لطلب النقل' });
      const rateRequest = checkRate(u.id, 'transportRequests'); if (rateRequest) return send(res, 429, { error: rateRequest });
      const provider = store.transportProviders.find(x => x.id === transportRequestMatch[1] && x.active !== false);
      if (!provider) return send(res, 404, { error: 'مقدم النقل غير موجود أو خدمته موقوفة حاليًا' });
      if (provider.userId === u.id) return send(res, 400, { error: 'لا يمكنك طلب النقل من نفسك' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const fromCity = clean(b.fromCity, 80), toCity = clean(b.toCity, 80);
      if (!CITIES.includes(fromCity)) return send(res, 400, { error: 'اختر مدينة الانطلاق من القائمة' });
      if (!CITIES.includes(toCity)) return send(res, 400, { error: 'اختر مدينة الوصول من القائمة' });
      const what = clean(b.what, 200);
      if (!what) return send(res, 400, { error: 'اكتب وش تبي تنقل (مثال: سيارة كامري / عفش شقة / حصان)' });
      const notes = clean(b.notes, 1000);
      const bannedRequest = checkBanned(what + ' ' + notes);
      if (bannedRequest.error) return send(res, 400, { error: bannedRequest.error });
      if (store.transportRequests.some(r => r.providerId === provider.id && r.customerId === u.id
        && r.status === 'pending' && r.fromCity === fromCity && r.toCity === toCity && r.what === what))
        return send(res, 409, { error: 'عندك طلب نقل قيد الانتظار عند نفس المقدم لنفس النقلة — انتظر رده' });
      const owner = store.users.find(x => x.id === provider.userId);
      const request = { id: id('trequest'), providerId: provider.id, providerUserId: provider.userId,
        providerName: owner ? owner.name : (provider.name || 'مقدم نقل'), type: provider.type,
        customerId: u.id, customerName: u.name, fromCity, toCity, what, notes,
        status: 'pending', agreedPrice: null, commissionRate: TRANSPORT_COMMISSION_RATE,
        commissionAmount: null, providerNet: null, simulated: true,
        createdAt: nowFn(), respondedAt: null };
      store.transportRequests.push(request);
      notify(provider.userId, 'transport', '🚛 طلب نقل جديد من ' + u.name + ': «' + what + '» من ' + fromCity + ' إلى ' + toCity
        + '. راجع الطلب من «خدمات النقل» واقبله بسعره المتفق عليه أو ارفضه.', request.id);
      persist();
      return send(res, 201, { ok: true, request: publicTransportRequest(request), simulated: true });
    }
    if (p === '/api/my/transport-requests' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const byNewest = (a, b) => (b.createdAt || 0) - (a.createdAt || 0);
      return send(res, 200, {
        sent: store.transportRequests.filter(r => r.customerId === u.id).sort(byNewest).map(publicTransportRequest),
        received: store.transportRequests.filter(r => r.providerUserId === u.id).sort(byNewest).map(publicTransportRequest),
        commissionRate: TRANSPORT_COMMISSION_RATE, simulated: true });
    }
    const transportActionMatch = p.match(/^\/api\/transport\/requests\/([\w-]+)\/(accept|decline)$/);
    if (transportActionMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rateAction = checkRate(u.id, 'transportRequests'); if (rateAction) return send(res, 429, { error: rateAction });
      const request = store.transportRequests.find(r => r.id === transportActionMatch[1]);
      if (!request) return send(res, 404, { error: 'طلب النقل غير موجود' });
      if (request.providerUserId !== u.id) return send(res, 403, { error: 'هذا الطلب ليس موجهًا إليك' });
      if (request.status !== 'pending') return send(res, 409, { error: 'تم الرد على هذا الطلب من قبل' });
      const b = await readBody(req) || {};
      if (transportActionMatch[2] === 'decline') {
        request.status = 'declined'; request.respondedAt = nowFn();
        request.agreedPrice = null; request.commissionAmount = null; request.providerNet = null;
        notify(request.customerId, 'transport', '🚛 اعتذر ' + u.name + ' عن طلب النقل «' + request.what + '» من '
          + request.fromCity + ' إلى ' + request.toCity + '. جرّب مقدم نقل آخر من «خدمات النقل».', request.id);
        persist();
        return send(res, 200, { ok: true, request: publicTransportRequest(request), simulated: true });
      }
      const agreedPrice = round2(Number(b.agreedPrice));
      if (!(agreedPrice > 0) || agreedPrice > 1000000)
        return send(res, 400, { error: 'اكتب السعر المتفق عليه للنقلة بالريال (أكبر من صفر)' });
      request.status = 'accepted'; request.respondedAt = nowFn();
      request.agreedPrice = agreedPrice;
      request.commissionRate = TRANSPORT_COMMISSION_RATE;
      request.commissionAmount = round2(agreedPrice * TRANSPORT_COMMISSION_RATE);
      request.providerNet = round2(agreedPrice - request.commissionAmount);
      notify(request.customerId, 'transport', '✅ قبل ' + u.name + ' طلب النقل «' + request.what + '» من ' + request.fromCity
        + ' إلى ' + request.toCity + ' بسعر متفق عليه ' + agreedPrice + ' ر.س. '
        + (TRANSPORT_COMMISSION_RATE > 0
          ? 'عمولة المنصة ' + Math.round(TRANSPORT_COMMISSION_RATE * 10000) / 100 + '% = ' + request.commissionAmount
          : 'خدمات النقل مجانًا في البداية، عمولة المنصة 0% = ' + request.commissionAmount)
        + ' ر.س، وصافي مقدم النقل ' + request.providerNet + ' ر.س (محاكاة — لا دفع حقيقي الآن).', request.id);
      persist();
      return send(res, 200, { ok: true, request: publicTransportRequest(request), simulated: true });
    }

    // ---- المحفظة بالمحاكاة ----
    if (p === '/api/wallet' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      return send(res, 200, { balance: u.walletBalance || 0, demo: true,
        transactions: store.walletTransactions.filter(t => t.userId === u.id).sort((a, b) => b.at - a.at).slice(0, 100) });
    }
    if (p === '/api/wallet/topup' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rateTop = checkRate(u.id, 'topup'); if (rateTop) return send(res, 429, { error: rateTop });
      const b = await readBody(req) || {};
      const amount = round2(Number(b.amount));
      if (!(amount > 0) || amount > 100000) return send(res, 400, { error: 'أدخل مبلغ شحن تجريبي صحيحًا (حتى 100,000 ر.س)' });
      const tx = walletTx(u, 'topup', amount, 'شحن محفظة تجريبي بالمحاكاة — ليس فلوسًا حقيقية', null);
      persist();
      return send(res, 200, { balance: u.walletBalance, transaction: tx, demo: true });
    }

    // ---- متجر البائع واشتراكه بالمحاكاة ----
    if (p === '/api/my/store' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const b = await readBody(req) || {};
      const name = clean(b.name, 80);
      if (!name) return send(res, 400, { error: 'أدخل اسم المتجر' });
      u.store = { name, logo: clean(b.logo, 8) || '🏪', description: clean(b.description, 1000),
        subscribedUntil: u.store ? u.store.subscribedUntil : null,
        createdAt: u.store ? u.store.createdAt : nowFn() };
      persist();
      return send(res, 200, { store: u.store, storeActive: storeActive(u) });
    }
    if (p === '/api/my/store/subscribe' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      if (!u.store) return send(res, 400, { error: 'أنشئ متجرك أولًا ثم اشترك' });
      const b = await readBody(req) || {};
      const months = Math.min(12, Math.max(1, Math.round(Number(b.months) || 1)));
      const fee = round2(months * storePricePerMonth);
      if ((u.walletBalance || 0) < fee)
        return send(res, 400, { error: 'رصيد محفظتك التجريبية لا يكفي لاشتراك المتجر (' + fee + ' ر.س). اشحنها بالمحاكاة أولًا.' });
      walletTx(u, 'store_subscription', -fee, 'اشتراك متجر «' + u.store.name + '» ' + months + ' شهر (محاكاة)', null);
      const from = Math.max(nowFn(), u.store.subscribedUntil || 0);
      u.store.subscribedUntil = from + months * 30 * 24 * 3600e3;
      ledger({ listingId: null, type: 'store_fee', amount: fee, note: 'اشتراك متجر «' + u.store.name + '» ' + months + ' شهر (دفع محاكاة)' });
      notify(u.id, 'store', '🏪 فعّلت اشتراك متجرك «' + u.store.name + '»: شارة متجر موثق وحد إعلانات أعلى حتى ' + new Date(u.store.subscribedUntil).toLocaleDateString('ar-SA') + '.', null);
      persist();
      return send(res, 200, { store: u.store, storeActive: true, fee, months, balance: u.walletBalance, demo: true });
    }
    const storeMatch = p.match(/^\/api\/stores\/([\w-]+)$/);
    if (storeMatch && method === 'GET') {
      const sid = storeMatch[1];
      const user = store.users.find(u => u.id === sid);
      if (!user || !user.store) return send(res, 404, { error: 'المتجر غير موجود' });
      return send(res, 200, {
        store: { ...user.store, ownerId: sid, ownerName: user.name, ownerLogo: safeLogo(user), sellerLogo: safeLogo(user), sellerPhone: publicSellerPhone(user), badge: storeActive(user),
          verified: !!user.verified, ...ratingSummary(sid),
          completedDeals: store.orders.filter(o => o.sellerId === sid && o.status === 'completed').length },
        listings: store.listings.filter(l => l.sellerId === sid && l.status === 'active' && isVisibleCategory(l.category) && !sellerOnVacation(sid)).map(publicListing),
      });
    }

    // ---- توثيق البائع بالمحاكاة ----
    if (p === '/api/verification/request' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      if (u.verified) return send(res, 409, { error: 'حسابك موثق بالفعل (محاكاة)' });
      if (store.verificationRequests.some(v => v.userId === u.id && v.status === 'pending'))
        return send(res, 409, { error: 'طلب توثيقك قيد مراجعة الإدارة' });
      const b = await readBody(req) || {};
      const reqRow = { id: id('verify'), userId: u.id, userName: u.name, username: u.username,
        note: clean(b.note, 500), status: 'pending', at: nowFn(), demo: true };
      store.verificationRequests.push(reqRow); persist();
      return send(res, 201, { request: reqRow, demo: true,
        warning: 'توثيق تجريبي بالمحاكاة — التوثيق الحقيقي يحتاج تحقق هوية رسمي (نفاذ/سجل تجاري).' });
    }

    // ---- البحث المحفوظ والتنبيهات ----
    if (p === '/api/my/saved-searches' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      return send(res, 200, { savedSearches: store.savedSearches.filter(s => s.userId === u.id).sort((a, b) => b.at - a.at) });
    }
    if (p === '/api/my/saved-searches' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const b = await readBody(req) || {};
      if (b.category && !isVisibleCategory(b.category))
        return send(res, 400, { error: 'الأقسام المتاحة الآن: سيارات، أجهزة، حيوانات، عقارات، أثاث، مستحضرات تجميل، معدات، أواني منزلية، ملابس وأزياء، ساعات ومجوهرات، ألعاب إلكترونية، خدمات، وظائف فقط' });
      const row = { id: id('search'), userId: u.id, q: clean(b.q, 100),
        category: CATEGORIES.some(c => c.id === b.category) ? b.category : '',
        city: CITIES.includes(b.city) ? b.city : '',
        minPrice: Number(b.minPrice) > 0 ? Math.round(Number(b.minPrice)) : null,
        maxPrice: Number(b.maxPrice) > 0 ? Math.round(Number(b.maxPrice)) : null, at: nowFn() };
      if (!row.q && !row.category && !row.city && !row.minPrice && !row.maxPrice)
        return send(res, 400, { error: 'حدد كلمة بحث أو قسمًا أو مدينة أو سعرًا على الأقل' });
      store.savedSearches.push(row); persist();
      return send(res, 201, { savedSearch: row });
    }
    const savedDel = p.match(/^\/api\/my\/saved-searches\/([\w-]+)$/);
    if (savedDel && method === 'DELETE') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const i = store.savedSearches.findIndex(s => s.id === savedDel[1] && s.userId === u.id);
      if (i < 0) return send(res, 404, { error: 'البحث المحفوظ غير موجود' });
      store.savedSearches.splice(i, 1); persist();
      return send(res, 200, { ok: true });
    }

    // ---- v5: وضع إجازة البائع ----
    if (p === '/api/my/vacation' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const b = await readBody(req) || {};
      const active = !!b.active;
      let until = null;
      if (active) {
        until = b.until ? Number(b.until) : (Number(b.days) > 0 ? nowFn() + Number(b.days) * 24 * 3600e3 : null);
        if (until && !(until > nowFn())) return send(res, 400, { error: 'وقت انتهاء الإجازة يجب أن يكون في المستقبل' });
      }
      u.vacation = { active, message: clean(b.message, 300) || (active ? 'البائع في إجازة مؤقتًا' : ''), until };
      persist();
      return send(res, 200, { vacation: u.vacation,
        note: active ? 'إعلاناتك موقوفة مؤقتًا: لا تظهر في البحث ولا يمكن الشراء أو تقديم عروض عليها حتى تعود.' : 'عادت إعلاناتك للظهور والشراء.' });
    }
    // ---- v5: استيراد/تصدير CSV ----
    if (p === '/api/my/listings/import' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const b = await readBody(req); if (!b || typeof b.csv !== 'string') return send(res, 400, { error: 'أرسل محتوى CSV في حقل csv' });
      const rows = parseCsv(b.csv);
      if (rows.length < 2) return send(res, 400, { error: 'ملف CSV يحتاج صف عناوين وصف إعلان واحدًا على الأقل' });
      const aliases = { title: ['title', 'العنوان'], category: ['category', 'القسم'], city: ['city', 'المدينة'],
        price: ['price', 'السعر'], description: ['description', 'الوصف'] };
      const header = rows[0].map(h => h.trim().toLowerCase());
      const col = {};
      for (const [key, names] of Object.entries(aliases)) col[key] = header.findIndex(h => names.includes(h));
      if (col.title < 0 || col.price < 0) return send(res, 400, { error: 'العناوين المطلوبة: title,category,city,price,description (أو بالعربية)' });
      const dataRows = rows.slice(1);
      const MAX_IMPORT = 50;
      if (dataRows.length > MAX_IMPORT) return send(res, 400, { error: 'حد الاستيراد ' + MAX_IMPORT + ' إعلانًا في المرة الواحدة' });
      const errors = [], valid = [];
      dataRows.forEach((r, i) => {
        const rowNo = i + 2;
        const title = clean(r[col.title], 120);
        const price = Math.round(Number(String(r[col.price] || '').replace(/[^0-9.]/g, '')));
        const catRaw = col.category >= 0 ? clean(r[col.category], 60) : '';
        const category = (CATEGORIES.find(c => c.id === catRaw || c.name === catRaw
          || (c.id === 'electronics' && catRaw === 'جولات وإلكترونيات')) || {}).id;
        const cityRaw = col.city >= 0 ? clean(r[col.city], 60) : 'الرياض';
        const description = col.description >= 0 ? clean(r[col.description], 2000) : '';
        if (!title) return errors.push({ row: rowNo, error: 'العنوان فارغ' });
        if (!(price > 0) || price > 100000000) return errors.push({ row: rowNo, error: 'السعر غير صحيح' });
        if (!category) return errors.push({ row: rowNo, error: 'قسم غير متاح الآن: ' + (catRaw || '(فارغ)') + ' — الأقسام المتاحة: سيارات، أجهزة، حيوانات، عقارات، أثاث، مستحضرات تجميل، معدات، أواني منزلية، ملابس وأزياء، ساعات ومجوهرات، ألعاب إلكترونية، خدمات، وظائف' });
        if (!CITIES.includes(cityRaw)) return errors.push({ row: rowNo, error: 'مدينة غير معروفة: ' + cityRaw });
        const banned = checkBanned(title + ' ' + description);
        if (banned.error) return errors.push({ row: rowNo, error: banned.error });
        valid.push({ title, price, category, city: cityRaw, description });
      });
      if (b.dryRun) return send(res, 200, { dryRun: true, total: dataRows.length, valid: valid.length, errors,
        preview: valid.slice(0, 5) });
      const limit = storeActive(u) ? storeListingLimit : freeListingLimit;
      const activeCount = store.listings.filter(l => l.sellerId === u.id && ['active', 'scheduled', 'pending_review'].includes(l.status)).length;
      if (activeCount + valid.length > limit)
        return send(res, 409, { error: 'الاستيراد سيتجاوز حد إعلاناتك (' + limit + '). عندك ' + activeCount + ' وتريد إضافة ' + valid.length + '.' });
      const created = [];
      for (const v of valid) {
        const rateErr = checkRate(u.id, 'listings');
        if (rateErr) { errors.push({ row: null, error: rateErr }); break; }
        const cat = CATEGORIES.find(c => c.id === v.category);
        const listing = { id: id('ad'), ...v, icon: cat.icon, images: [], featuredUntil: null, views: 0,
          specs: {}, priceHistory: [], type: 'fixed', scheduledAt: null,
          sellerId: u.id, sellerName: u.name,
          status: store.settings.preModeration ? 'pending_review' : 'active', createdAt: nowFn(), publishedAt: store.settings.preModeration ? null : nowFn() };
        store.listings.push(listing);
        scanFraud(listing);
        if (listing.status === 'active') alertSavedSearches(listing);
        created.push(publicListing(listing));
      }
      persist();
      return send(res, 201, { created: created.length, listings: created, errors });
    }
    if ((p === '/api/my/export/listings.csv' || p === '/api/my/export/orders.csv') && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      let csv, filename;
      if (p.includes('listings')) {
        filename = 'ghali-my-listings.csv';
        csv = toCsv(['id', 'title', 'category', 'city', 'price', 'status', 'type', 'views', 'createdAt'],
          store.listings.filter(l => l.sellerId === u.id).map(l => [l.id, l.title, l.category, l.city, l.price, l.status, l.type || 'fixed', l.views || 0, new Date(l.createdAt).toISOString()]));
      } else {
        filename = 'ghali-my-orders.csv';
        csv = toCsv(['id', 'listingTitle', 'role', 'kind', 'amount', 'depositAmount', 'shippingMethod', 'shippingFee', 'protectionFee', 'couponDiscount', 'totalHeld', 'commission', 'sellerAmount', 'sellerPayout', 'status', 'createdAt'],
          store.orders.filter(o => o.buyerId === u.id || o.sellerId === u.id)
            .map(o => [o.id, o.listingTitle, o.buyerId === u.id ? 'buyer' : 'seller', o.kind || 'escrow', o.amount, o.depositAmount || 0, normalizeShippingMethod(o.shippingMethod, o.deliveryMethod), o.shippingFee || 0, o.protectionFee || 0, o.couponDiscount || 0, o.totalHeld, o.commission, o.sellerAmount, o.sellerPayout, o.status, new Date(o.createdAt).toISOString()]));
      }
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Cache-Control': 'no-store', ...res._secHeaders, 'Content-Disposition': 'attachment; filename="' + filename + '"' });
      return res.end(csv);
    }

    // ---- لوحة البائع ----
    if (p === '/api/my/dashboard') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const mine = store.orders.filter(o => o.sellerId === u.id);
      const completed = mine.filter(o => o.status === 'completed');
      const myListings = store.listings.filter(l => l.sellerId === u.id);
      // تحليلات v4: آخر 14 يومًا، معدل إتمام، زمن رد، أفضل قسم
      const dayMs = 24 * 3600e3;
      const last14Days = Array.from({ length: 14 }, (_, i) => {
        const start = new Date(nowFn() - (13 - i) * dayMs); start.setHours(0, 0, 0, 0);
        const from = start.getTime(), to = from + dayMs;
        const rows = completed.filter(o => (o.completedAt || o.createdAt) >= from && (o.completedAt || o.createdAt) < to);
        return { date: start.toISOString().slice(0, 10), sales: round2(rows.reduce((x, o) => x + o.amount, 0)), orders: rows.length };
      });
      const decided = mine.filter(o => ['completed', 'refunded'].includes(o.status)).length;
      const completionRate = decided ? Math.round(completed.length / decided * 1000) / 10 : null;
      const responseDiffs = [];
      for (const c of store.conversations.filter(x => x.sellerId === u.id)) {
        const msgs = store.messages.filter(m => m.conversationId === c.id).sort((a, b) => a.at - b.at);
        for (let i = 1; i < msgs.length; i++)
          if (msgs[i].fromId === u.id && msgs[i - 1].fromId !== u.id) responseDiffs.push(msgs[i].at - msgs[i - 1].at);
      }
      const avgResponseMinutes = responseDiffs.length
        ? Math.round(responseDiffs.reduce((a, b) => a + b, 0) / responseDiffs.length / 60000 * 10) / 10 : null;
      const byCat = {};
      for (const o of completed) {
        const l = store.listings.find(x => x.id === o.listingId);
        const cat = l ? l.category : 'other';
        byCat[cat] = byCat[cat] || { category: cat, sales: 0, orders: 0 };
        byCat[cat].sales = round2(byCat[cat].sales + o.amount); byCat[cat].orders += 1;
      }
      const bestCategory = Object.values(byCat).sort((a, b) => b.sales - a.sales)[0] || null;
      return send(res, 200, {
        last14Days, completionRate, avgResponseMinutes, responseSamples: responseDiffs.length, bestCategory,
        totalSales: round2(completed.reduce((s, o) => s + o.amount, 0)),
        commissionPaid: round2(completed.reduce((s, o) => s + o.commission, 0)),
        netEarnings: round2(completed.reduce((s, o) => s + o.sellerPayout, 0)),
        pendingHeld: round2(mine.filter(o => ['held', 'shipped', 'disputed'].includes(o.status)).reduce((s, o) => s + o.totalHeld, 0)),
        completedDeals: completed.length,
        activeListings: myListings.filter(l => l.status === 'active').length,
        totalViews: myListings.reduce((s, l) => s + (l.views || 0), 0),
        walletBalance: u.walletBalance || 0, verified: !!u.verified,
        store: u.store, storeActive: storeActive(u),
        topListings: [...myListings].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5).map(publicListing),
        ...ratingSummary(u.id),
      });
    }

    // ---- اقتراح سعر ذكي محلي ----
    if (p === '/api/price-suggestion' && method === 'GET') {
      const category = CATEGORIES.some(c => c.id === url.searchParams.get('category')) ? url.searchParams.get('category') : '';
      return send(res, 200, priceSuggestion({ category, city: clean(url.searchParams.get('city') || '', 60),
        brand: clean(url.searchParams.get('brand') || '', 60), excludeId: clean(url.searchParams.get('excludeId') || '', 80) }));
    }

    // ---- الإعلانات ----
    if (p === '/api/listings' && method === 'GET') {
      const q = clean(url.searchParams.get('q') || '', 100);
      const cat = url.searchParams.get('category') || '';
      const city = url.searchParams.get('city') || '';
      const min = Number(url.searchParams.get('minPrice')) || 0;
      const max = Number(url.searchParams.get('maxPrice')) || Infinity;
      const realActive = hasRealActiveListings();
      let rows = store.listings.filter(l => l.status === 'active' && isVisibleCategory(l.category) && !sellerOnVacation(l.sellerId) && (!realActive || !isSeedListing(l)));
      const type = url.searchParams.get('type') || '';
      if (type) rows = rows.filter(l => (l.type || 'fixed') === type);
      if (cat) rows = rows.filter(l => l.category === cat);
      if (city) rows = rows.filter(l => l.city === city);
      if (q) rows = rows.filter(l => (l.title + ' ' + l.description).includes(q));
      rows = rows.filter(l => l.price >= min && l.price <= max);
      // فلاتر مواصفات متقدمة: spec_brand=تويوتا وspec_year_min=2020 وspec_mileage_max=100000
      for (const fields of Object.values(SPEC_FIELDS)) for (const f of fields) {
        const exact = url.searchParams.get('spec_' + f.key);
        if (exact) rows = rows.filter(l => l.specs && String(l.specs[f.key] == null ? '' : l.specs[f.key]).includes(exact));
        if (f.type === 'number') {
          const lo = Number(url.searchParams.get('spec_' + f.key + '_min'));
          const hi = Number(url.searchParams.get('spec_' + f.key + '_max'));
          if (lo) rows = rows.filter(l => l.specs && Number(l.specs[f.key]) >= lo);
          if (hi) rows = rows.filter(l => l.specs && Number(l.specs[f.key]) <= hi);
        }
      }
      // المميزة أولًا ثم الأحدث
      rows.sort((a, b) => ((b.featuredUntil > nowFn()) - (a.featuredUntil > nowFn())) || (b.createdAt - a.createdAt));
      return send(res, 200, { listings: rows.map(publicListing), demoListingsHidden: realActive });
    }
    const listingMatch = p.match(/^\/api\/listings\/([\w-]+)$/);
    if (listingMatch && method === 'GET') {
      const l = store.listings.find(x => x.id === listingMatch[1]);
      const viewer = authUser(req);
      if (!l || l.status === 'hidden' || l.status === 'deleted'
        || (!isVisibleCategory(l.category) && (!viewer || viewer.id !== l.sellerId))
        || (['paused', 'pending_review', 'scheduled'].includes(l.status) && (!viewer || viewer.id !== l.sellerId)))
        return send(res, 404, { error: 'الإعلان غير موجود' });
      if (!viewer || viewer.id !== l.sellerId) { l.views = (l.views || 0) + 1; persist(); }
      const bids = []; // لا مزاد رسمي — السوم في التعليقات
      return send(res, 200, { listing: publicListing(l), bids, similar: similarListings(l, 6),
        comments: listingComments(l.id), sellerFollowers: followersCount(l.sellerId),
        sellerLogo: safeLogo(store.users.find(x => x.id === l.sellerId)),
        sellerPhone: publicSellerPhone(store.users.find(x => x.id === l.sellerId)),
        sellerTextOnlyContact: !!((store.users.find(x => x.id === l.sellerId) || {}).textOnlyContact),
        isFollowingSeller: viewer ? isFollowing(viewer.id, l.sellerId) : false });
    }
    if (p === '/api/listings' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا لنشر إعلان' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const title = clean(b.title, 120), description = clean(b.description, 2000);
      const price = Math.round(Number(b.price));
      const category = CATEGORIES.some(c => c.id === b.category) ? b.category : '';
      if (!category) return send(res, 400, { error: 'الأقسام المتاحة الآن: سيارات، أجهزة، حيوانات، عقارات، أثاث، مستحضرات تجميل، معدات، أواني منزلية، ملابس وأزياء، ساعات ومجوهرات، ألعاب إلكترونية، خدمات، وظائف فقط' });
      if (b.type === 'auction')
        return send(res, 400, { error: NO_AUCTION_ERRORS[category] || NO_AUCTION_ERROR });
      const city = CITIES.includes(b.city) ? b.city : 'الرياض';
      if (!title || !(price > 0) || price > 100000000) return send(res, 400, { error: 'أدخل عنوانًا وسعرًا صحيحًا (حتى 100 مليون ريال)' });
      const banned = checkBanned(title + ' ' + description);
      if (banned.error) return send(res, 400, { error: banned.error });
      const earlySpecs = sanitizeSpecs(category, b.specs);
      const imageKey = Array.isArray(b.images) ? b.images.map(x => crypto.createHash('sha256').update(String(x)).digest('hex')).join(',') : '';
      const submissionKey = crypto.createHash('sha256').update(JSON.stringify({
        title: title.replace(/\s+/g, ' ').toLowerCase(), description: description.replace(/\s+/g, ' '),
        category, city, price, type: 'fixed', specs: earlySpecs, imageKey,
      })).digest('hex');
      const duplicate = store.listings.find(l => l.sellerId === u.id
        && ['active', 'scheduled', 'pending_review'].includes(l.status)
        && nowFn() - (l.createdAt || 0) <= 10 * 60e3
        && (l.submissionKey === submissionKey || (!l.submissionKey
          && clean(l.title, 120).replace(/\s+/g, ' ').toLowerCase() === title.replace(/\s+/g, ' ').toLowerCase()
          && clean(l.description, 2000).replace(/\s+/g, ' ') === description.replace(/\s+/g, ' ')
          && l.category === category && l.city === city && l.price === price
          && (l.type || 'fixed') === 'fixed')));
      if (duplicate) return send(res, 409, { error: 'يبدو أنك نشرت هذا الإعلان للتو — منعنا تكراره بالضغط المزدوج. تجده في «إعلاناتي».', listingId: duplicate.id, duplicate: true });
      const rateErr = checkRate(u.id, 'listings');
      if (rateErr) return send(res, 429, { error: rateErr });
      let scheduledAt = null;
      const publishMode = b.publishMode === 'now' || b.publishMode === 'scheduled' ? b.publishMode : null;
      if (publishMode === 'scheduled' && !b.publishAt && !(Number(b.publishInMinutes) > 0))
        return send(res, 400, { error: 'اختر وقت النشر المجدول أو اختر «النشر الآن»' });
      if (publishMode !== 'now' && (b.publishAt || Number(b.publishInMinutes) > 0)) {
        scheduledAt = b.publishAt ? Number(b.publishAt) : nowFn() + Math.round(Number(b.publishInMinutes)) * 60e3;
        if (!(scheduledAt > nowFn()) || scheduledAt > nowFn() + 90 * 24 * 3600e3)
          return send(res, 400, { error: 'وقت النشر المجدول يجب أن يكون في المستقبل وخلال 90 يومًا' });
      }
      const limit = storeActive(u) ? storeListingLimit : freeListingLimit;
      const activeCount = store.listings.filter(l => l.sellerId === u.id && ['active', 'scheduled', 'pending_review'].includes(l.status)).length;
      if (activeCount >= limit)
        return send(res, 409, { error: 'بلغت حد الإعلانات النشطة (' + limit + '). اشترك في متجرك لرفع الحد إلى ' + storeListingLimit + ' إعلانًا.' });
      const saved = saveImages(b.images, null);
      if (saved.error) return send(res, 400, { error: saved.error });
      const cat = CATEGORIES.find(c => c.id === category);
      const specs = earlySpecs;
      const listing = { id: id('ad'), category, title, price, city, icon: cat.icon, description,
        images: saved.urls, featuredUntil: null, views: 0, specs, priceHistory: [],
        type: 'fixed',
        sellerId: u.id, sellerName: u.name, scheduledAt, submissionKey,
        status: scheduledAt ? 'scheduled' : (store.settings.preModeration ? 'pending_review' : 'active'),
        createdAt: nowFn(), publishedAt: scheduledAt ? null : nowFn() };
      store.listings.push(listing);
      const fraudFlags = scanFraud(listing);
      if (listing.status === 'active') alertSavedSearches(listing);
      else if (listing.status === 'scheduled') notify(u.id, 'listing', '📅 جُدول إعلانك «' + listing.title + '» للنشر في ' + new Date(scheduledAt).toLocaleString('ar-SA') + '.', listing.id);
      else notify(u.id, 'moderation', '⏳ إعلانك «' + listing.title + '» بانتظار مراجعة الإدارة قبل ظهوره (المراجعة المسبقة مفعّلة).', listing.id);
      persist();
      return send(res, 201, { listing: publicListing(listing), fraudSignals: fraudFlags.length,
        priceSuggestion: priceSuggestion({ category, city, brand: specs.brand || '', excludeId: listing.id }) });
    }
    if (p === '/api/my/listings') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      return send(res, 200, { listings: store.listings.filter(l => l.sellerId === u.id).map(publicListing) });
    }
    // ---- تعديل/إيقاف/حذف الإعلان من مالكه ----
    const editMatch = p.match(/^\/api\/listings\/([\w-]+)$/);
    if (editMatch && (method === 'PATCH' || method === 'DELETE')) {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const listing = store.listings.find(l => l.id === editMatch[1]);
      if (!listing || listing.status === 'deleted') return send(res, 404, { error: 'الإعلان غير موجود' });
      if (listing.sellerId !== u.id) return send(res, 403, { error: 'صاحب الإعلان فقط يعدّله أو يحذفه' });
      const activeOrder = store.orders.some(o => o.listingId === listing.id && ['held', 'shipped', 'disputed'].includes(o.status));
      if (activeOrder || listing.status === 'reserved')
        return send(res, 409, { error: 'لا يمكن تعديل/حذف إعلان له صفقة ضمان جارية — أكمل الصفقة أو احسم نزاعها أولًا.' });
      if (method === 'DELETE') {
        listing.status = 'deleted'; listing.deletedAt = nowFn();
        for (const uid of Object.keys(store.favorites))
          store.favorites[uid] = (store.favorites[uid] || []).filter(x => x !== listing.id);
        persist();
        return send(res, 200, { ok: true, deleted: true });
      }
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const bannedEdit = checkBanned((b.title != null ? b.title : listing.title) + ' ' + (b.description != null ? b.description : listing.description));
      if (bannedEdit.error) return send(res, 400, { error: bannedEdit.error });
      const oldPrice = listing.price;
      if (b.title != null) { const t = clean(b.title, 120); if (!t) return send(res, 400, { error: 'العنوان لا يمكن أن يكون فارغًا' }); listing.title = t; }
      if (b.description != null) listing.description = clean(b.description, 2000);
      if (b.city != null && CITIES.includes(b.city)) listing.city = b.city;
      if (b.price != null) {
        const price = Math.round(Number(b.price));
        if (!(price > 0) || price > 100000000) return send(res, 400, { error: 'أدخل سعرًا صحيحًا (حتى 100 مليون ريال)' });
        if (price !== oldPrice) {
          listing.price = price;
          listing.priceHistory.push({ from: oldPrice, to: price, at: nowFn() });
        }
      }
      if (b.specs != null && isVisibleCategory(listing.category)) listing.specs = sanitizeSpecs(listing.category, b.specs); // إعلان قسم قديم: مواصفاته محفوظة كما هي
      if (b.images != null) {
        if (!Array.isArray(b.images)) return send(res, 400, { error: 'صور غير صالحة' });
        const keep = b.images.filter(x => typeof x === 'string' && /^\/uploads\/[a-f0-9]{32}\.(?:png|jpg|webp|gif)$/.test(x) && (listing.images || []).includes(x));
        const fresh = b.images.filter(x => typeof x === 'string' && x.startsWith('data:'));
        if (keep.length + fresh.length !== b.images.length) return send(res, 400, { error: 'صور غير صالحة' });
        const saved = saveImages(fresh, null);
        if (saved.error) return send(res, 400, { error: saved.error });
        listing.images = [...keep, ...saved.urls];
      }
      listing.updatedAt = nowFn();
      scanFraud(listing);
      let priceDropNotified = 0;
      if (listing.price < oldPrice && listing.status === 'active') priceDropNotified = notifyPriceDrop(listing, oldPrice);
      persist();
      return send(res, 200, { listing: publicListing(listing), priceDropNotified });
    }
    const pauseMatch = p.match(/^\/api\/listings\/([\w-]+)\/(pause|resume)$/);
    if (pauseMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const listing = store.listings.find(l => l.id === pauseMatch[1]);
      if (!listing || listing.status === 'deleted') return send(res, 404, { error: 'الإعلان غير موجود' });
      if (listing.sellerId !== u.id) return send(res, 403, { error: 'صاحب الإعلان فقط يوقفه أو يعيد تفعيله' });
      if (store.orders.some(o => o.listingId === listing.id && ['held', 'shipped', 'disputed'].includes(o.status)) || listing.status === 'reserved')
        return send(res, 409, { error: 'لا يمكن إيقاف إعلان له صفقة ضمان جارية.' });
      if (pauseMatch[2] === 'pause') {
        if (listing.status !== 'active') return send(res, 409, { error: 'الإعلان غير نشط أصلًا' });
        listing.status = 'paused';
      } else {
        if (listing.status !== 'paused') return send(res, 409, { error: 'الإعلان غير موقوف' });
        listing.status = 'active';
        alertSavedSearches(listing);
      }
      persist();
      return send(res, 200, { listing: publicListing(listing) });
    }
    // إعلان مميز مدفوع بالمحاكاة
    const featureMatch = p.match(/^\/api\/listings\/([\w-]+)\/feature$/);
    if (featureMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const listing = store.listings.find(l => l.id === featureMatch[1]);
      if (!listing) return send(res, 404, { error: 'الإعلان غير موجود' });
      if (listing.sellerId !== u.id) return send(res, 403, { error: 'صاحب الإعلان فقط يميّزه' });
      if (listing.status !== 'active') return send(res, 409, { error: 'الإعلان غير نشط' });
      const b = await readBody(req) || {};
      // الباقة من قائمة السيرفر فقط: أي سعر/مدة يرسلها العميل لا تُعتمد،
      // والمدة المقبولة هي مدد الباقات فقط (1/7/30/365) توافقًا مع العملاء القدامى.
      let pkg = null;
      if (b.packageId != null && b.packageId !== '') pkg = FEATURED_PACKAGES.find(x => x.id === String(b.packageId)) || null;
      else if (b.days != null && b.days !== '') pkg = FEATURED_PACKAGES.find(x => x.days === Number(b.days)) || null;
      else pkg = FEATURED_PACKAGES.find(x => x.id === 'week');
      if (!pkg || (b.packageId && b.days != null && b.days !== '' && Number(b.days) !== pkg.days))
        return send(res, 400, { error: 'اختر باقة تمييز صحيحة: يوم واحد 9 ريالات، أسبوع (7 أيام) 29 ريالًا، شهر (30 يومًا) 49 ريالًا، أو سنة (365 يومًا) 299 ريالًا' });
      const days = pkg.days;
      const grossFee = round2(pkg.price);
      let fee = grossFee, featCoupon = null, featDiscount = 0;
      if (b.couponCode) {
        const found = findCoupon(b.couponCode, u.id, 'featured');
        if (found.error) return send(res, 400, { error: found.error });
        featCoupon = found.coupon;
        featDiscount = couponDiscountFor(featCoupon, grossFee);
        fee = round2(grossFee - featDiscount);
      }
      const from = Math.max(nowFn(), listing.featuredUntil || 0);
      listing.featuredUntil = from + days * 24 * 3600e3;
      ledger({ listingId: listing.id, type: 'featured_fee', amount: fee, note: 'تمييز إعلان «' + listing.title + '» باقة ' + pkg.label + (featDiscount ? ' بعد خصم كوبون ' + featCoupon.code + ' بمبلغ ' + featDiscount + ' ر.س من ' + grossFee : '') + ' (دفع محاكاة)' });
      if (featCoupon) { markCouponUsed(featCoupon, u.id);
        ledger({ listingId: listing.id, type: 'coupon_discount', amount: featDiscount, note: 'خصم كوبون ' + featCoupon.code + ' على رسوم التمييز فقط (محاكاة)' }); }
      persist();
      return send(res, 200, { listing: publicListing(listing), fee, grossFee, couponDiscount: featDiscount, days, package: pkg, demo: true });
    }
    // تعليقات الإعلان (v8)
    const commentMatch = p.match(/^\/api\/listings\/([\w-]+)\/comments$/);
    if (commentMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا للتعليق' });
      const listing = store.listings.find(l => l.id === commentMatch[1]);
      if (!listing || listing.status === 'hidden' || listing.status === 'deleted' || !isVisibleCategory(listing.category))
        return send(res, 404, { error: 'الإعلان غير موجود' });
      const b = await readBody(req) || {};
      const text = clean(b.text, 500);
      if (!text) return send(res, 400, { error: 'اكتب تعليقك أولًا' });
      const bannedComment = checkBanned(text);
      if (bannedComment.error) return send(res, 400, { error: bannedComment.error });
      const spamComment = spamGuard(u.id, 'comments', text);
      if (spamComment) return send(res, 429, { error: spamComment });
      const rateComment = checkRate(u.id, 'comments'); if (rateComment) return send(res, 429, { error: rateComment });
      const comment = { id: id('comment'), listingId: listing.id, userId: u.id, userName: u.name, text, at: nowFn() };
      store.comments.push(comment);
      if (bannedComment.word) addFraudFlag(listing, 'banned_word_comment', 'عبارة محظورة في تعليق من ' + u.name + ': «' + bannedComment.word + '»');
      if (listing.sellerId !== u.id)
        notify(listing.sellerId, 'comment', '💬 تعليق جديد من ' + u.name + ' على إعلانك «' + listing.title + '»', listing.id);
      persist();
      return send(res, 201, { comment: publicComment(comment), comments: listingComments(listing.id) });
    }
    // إبلاغ عن إعلان
    const reportMatch = p.match(/^\/api\/listings\/([\w-]+)\/report$/);
    if (reportMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا للإبلاغ' });
      const rateReport = checkRate(u.id, 'reports'); if (rateReport) return send(res, 429, { error: rateReport });
      const listing = store.listings.find(l => l.id === reportMatch[1]);
      if (!listing) return send(res, 404, { error: 'الإعلان غير موجود' });
      if (listing.sellerId === u.id) return send(res, 400, { error: 'لا يمكنك الإبلاغ عن إعلانك' });
      const b = await readBody(req) || {};
      const reason = clean(b.reason, 500);
      if (!reason) return send(res, 400, { error: 'اكتب سبب البلاغ' });
      const spamReport = spamGuard(u.id, 'reports', reason);
      if (spamReport) return send(res, 429, { error: spamReport });
      if (store.reports.some(r => r.listingId === listing.id && r.reporterId === u.id && r.status === 'pending'))
        return send(res, 409, { error: 'بلاغك عن هذا الإعلان قيد المراجعة' });
      const report = { id: id('report'), listingId: listing.id, listingTitle: listing.title,
        reporterId: u.id, reporterName: u.name, reason, status: 'pending', at: nowFn() };
      store.reports.push(report); persist();
      return send(res, 201, { report });
    }

    // ---- لا مزاد رسمي (v28): السوم/المزايدة في تعليقات الإعلان ----
    const bidMatch = p.match(/^\/api\/listings\/([\w-]+)\/bid$/);
    if (bidMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      return send(res, 400, { error: NO_AUCTION_ERROR });
    }
    if (p === '/api/my/bids') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rows = store.bids.filter(b => b.bidderId === u.id).sort((a, b) => b.at - a.at)
        .map(b => { const l = store.listings.find(x => x.id === b.listingId);
          const shippingMethod = normalizeShippingMethod(b.shippingMethod, b.deliveryMethod);
          return { ...b, shippingMethod, shippingMethodLabel: SHIPPING_METHOD_LABELS[shippingMethod],
            currentBid: null, endsAt: null, leading: false }; });
      return send(res, 200, { bids: rows });
    }

    // ---- صفحة البائع ----
    const sellerMatch = p.match(/^\/api\/sellers\/([\w-]+)$/);
    if (sellerMatch && method === 'GET') {
      const sid = sellerMatch[1];
      const user = store.users.find(u => u.id === sid);
      const anyListing = store.listings.find(l => l.sellerId === sid);
      if (!user && !anyListing) return send(res, 404, { error: 'البائع غير موجود' });
      return send(res, 200, {
        seller: { id: sid, name: user ? user.name : anyListing.sellerName, logo: safeLogo(user), sellerLogo: safeLogo(user), sellerPhone: publicSellerPhone(user), textOnlyContact: !!(user && user.textOnlyContact),
          verified: !!(user && user.verified),
          store: user ? user.store : null, storeBadge: storeActive(user),
          memberSince: user ? user.createdAt : null, ...ratingSummary(sid),
          followersCount: followersCount(sid),
          isFollowing: (() => { const viewer = authUser(req); return viewer ? isFollowing(viewer.id, sid) : false; })(),
          completedDeals: store.orders.filter(o => o.sellerId === sid && o.status === 'completed').length },
        listings: store.listings.filter(l => l.sellerId === sid && l.status === 'active' && isVisibleCategory(l.category) && !sellerOnVacation(sid)).map(publicListing),
        ratings: store.ratings.filter(r => r.rateeId === sid).sort((a, b) => b.at - a.at)
          .map(r => ({ stars: r.stars, comment: r.comment, raterName: r.raterName, listingTitle: r.listingTitle, at: r.at })),
      });
    }

    const followMatch = p.match(/^\/api\/sellers\/([\w-]+)\/follow$/);
    if (followMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا للمتابعة' });
      const sid = followMatch[1];
      const seller = store.users.find(x => x.id === sid);
      if (!seller) return send(res, 404, { error: 'البائع غير موجود' });
      if (sid === u.id) return send(res, 400, { error: 'لا يمكنك متابعة نفسك' });
      const rateFollow = checkRate(u.id, 'follows'); if (rateFollow) return send(res, 429, { error: rateFollow });
      const i = store.follows.findIndex(f => f.followerId === u.id && f.sellerId === sid);
      let following;
      if (i >= 0) { store.follows.splice(i, 1); following = false; }
      else {
        store.follows.push({ id: id('follow'), followerId: u.id, sellerId: sid, at: nowFn() });
        following = true;
        notify(sid, 'follow', '👥 بدأ ' + u.name + ' متابعتك في غالي', sid);
      }
      persist();
      return send(res, 200, { following, followersCount: followersCount(sid) });
    }

    // ---- المفضلة ----
    if (p === '/api/favorites' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const ids = store.favorites[u.id] || [];
      return send(res, 200, { listings: store.listings.filter(l => ids.includes(l.id) && l.status !== 'hidden' && isVisibleCategory(l.category)).map(publicListing) });
    }
    const favMatch = p.match(/^\/api\/favorites\/([\w-]+)$/);
    if (favMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const favListing = store.listings.find(l => l.id === favMatch[1] && l.status !== 'deleted' && l.status !== 'hidden' && isVisibleCategory(l.category));
      if (!favListing) return send(res, 404, { error: 'الإعلان غير موجود' });
      const ids = store.favorites[u.id] = store.favorites[u.id] || [];
      if (ids.length >= 500 && !ids.includes(favMatch[1])) return send(res, 409, { error: 'بلغت حد المفضلة (500 إعلان)' });
      const i = ids.indexOf(favMatch[1]);
      if (i >= 0) ids.splice(i, 1); else ids.push(favMatch[1]);
      persist();
      return send(res, 200, { favorite: i < 0 });
    }

    // ---- المحادثات ----
    if (p === '/api/conversations' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا للمحادثة' });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const listing = store.listings.find(l => l.id === b.listingId);
      if (!listing || listing.status === 'hidden' || !isVisibleCategory(listing.category)) return send(res, 404, { error: 'الإعلان غير موجود' });
      if (listing.sellerId === u.id) return send(res, 400, { error: 'هذا إعلانك' });
      let conv = store.conversations.find(c => c.listingId === listing.id && c.buyerId === u.id);
      if (!conv) {
        conv = { id: id('conv'), listingId: listing.id, listingTitle: listing.title, icon: listing.icon,
          buyerId: u.id, buyerName: u.name, sellerId: listing.sellerId, sellerName: listing.sellerName,
          createdAt: nowFn(), lastAt: nowFn() };
        store.conversations.push(conv); persist();
      }
      return send(res, 200, { conversation: conv });
    }
    if (p === '/api/my/conversations') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rows = store.conversations.filter(c => c.buyerId === u.id || c.sellerId === u.id)
        .sort((a, b) => b.lastAt - a.lastAt)
        .map(c => {
          const msgs = store.messages.filter(m => m.conversationId === c.id);
          const last = msgs[msgs.length - 1];
          return { ...c, otherName: c.buyerId === u.id ? c.sellerName : c.buyerName,
            unread: msgs.filter(m => m.toId === u.id && !m.readAt).length,
            lastMessage: last ? (last.text || (last.images && last.images.length ? '📷 صورة' : '')) : '', lastAt: last ? last.at : c.createdAt };
        });
      return send(res, 200, { conversations: rows, unreadTotal: rows.reduce((s, c) => s + c.unread, 0) });
    }
    const convMatch = p.match(/^\/api\/conversations\/([\w-]+)(\/messages)?$/);
    if (convMatch) {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const conv = store.conversations.find(c => c.id === convMatch[1]);
      if (!conv) return send(res, 404, { error: 'المحادثة غير موجودة' });
      if (conv.buyerId !== u.id && conv.sellerId !== u.id) return send(res, 403, { error: 'ليست محادثتك' });
      if (method === 'GET' && !convMatch[2]) {
        let changed = false;
        for (const m of store.messages) if (m.conversationId === conv.id && m.toId === u.id && !m.readAt) { m.readAt = nowFn(); changed = true; }
        if (changed) persist();
        return send(res, 200, { conversation: { ...conv, otherName: conv.buyerId === u.id ? conv.sellerName : conv.buyerName },
          messages: store.messages.filter(m => m.conversationId === conv.id) });
      }
      if (method === 'POST' && convMatch[2]) {
        const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
        const text = clean(b.text, 1000);
        const imageInputs = b.images == null ? [] : b.images;
        if (!text && (!Array.isArray(imageInputs) || !imageInputs.length)) return send(res, 400, { error: 'اكتب رسالة أو أرفق صورة' });
        const bannedMsg = checkBanned(text);
        if (bannedMsg.error) return send(res, 400, { error: bannedMsg.error });
        const spamMsg = spamGuard(u.id, 'messages', text);
        if (spamMsg) return send(res, 429, { error: spamMsg });
        const rateMsg = checkRate(u.id, 'messages');
        if (rateMsg) return send(res, 429, { error: rateMsg });
        const savedChatImages = saveImages(imageInputs, 3, 'في الرسالة الواحدة');
        if (savedChatImages.error) return send(res, 400, { error: savedChatImages.error });
        const toId = conv.buyerId === u.id ? conv.sellerId : conv.buyerId;
        const message = { id: id('msg'), conversationId: conv.id, fromId: u.id, fromName: u.name, toId, text,
          images: savedChatImages.urls, at: nowFn(), readAt: null };
        store.messages.push(message); conv.lastAt = nowFn();
        if (bannedMsg.word) {
          const lst = store.listings.find(l => l.id === conv.listingId);
          if (lst) addFraudFlag(lst, 'banned_word_message', 'عبارة محظورة في رسالة من ' + u.name + ': «' + bannedMsg.word + '»');
        }
        notify(toId, 'message', (message.images.length && !text ? 'صورة جديدة من ' : 'رسالة جديدة من ') + u.name + ' عن «' + conv.listingTitle + '»', conv.id);
        persist();
        return send(res, 201, { message });
      }
    }

    // ---- عروض السعر ----
    if (p === '/api/offers' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا لتقديم عرض' });
      const rateOffer = checkRate(u.id, 'offers'); if (rateOffer) return send(res, 429, { error: rateOffer });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const listing = store.listings.find(l => l.id === b.listingId);
      if (!listing || !isVisibleCategory(listing.category) || listing.status !== 'active') return send(res, 404, { error: 'الإعلان غير متاح' });
      if (isContactOnlyCategory(listing.category)) return send(res, 400, { error: CONTACT_ONLY_ERRORS[listing.category] });
      if (listing.sellerId === u.id) return send(res, 400, { error: 'لا يمكنك تقديم عرض على إعلانك' });
      const vacOffer = sellerOnVacation(listing.sellerId);
      if (vacOffer) return send(res, 409, { error: '🏖️ البائع في إجازة مؤقتًا' + (vacOffer.message ? ': ' + vacOffer.message : '') + ' — تقديم العروض موقوف حتى يعود.' });
      const amount = Math.round(Number(b.amount));
      if (!(amount > 0) || amount > listing.price) return send(res, 400, { error: 'أدخل مبلغ عرض صحيحًا لا يتجاوز سعر الإعلان' });
      const shippingMethod = normalizeShippingMethod(b.shippingMethod, b.deliveryMethod);
      const offer = { id: id('offer'), listingId: listing.id, listingTitle: listing.title, icon: listing.icon,
        listPrice: listing.price, amount, buyerId: u.id, buyerName: u.name,
        shippingMethod, deliveryMethod: shippingMethod === 'platform' ? 'shipping' : 'pickup',
        paymentMethod: b.paymentMethod === 'wallet' ? 'wallet' : 'direct',
        couponCode: b.couponCode ? clean(b.couponCode, 40).toUpperCase() : null,
        category: listing.category, sellerId: listing.sellerId, sellerName: listing.sellerName, status: 'pending', createdAt: nowFn() };
      store.offers.push(offer);
      const preview = publicOffer(offer, u.id);
      notify(listing.sellerId, 'offer', listing.category === 'cars'
        ? 'عرض سعر جديد ' + amount + ' ر.س من ' + u.name + ' على سيارتك «' + listing.title + '» — لو قبلت يحجز المشتري عربونًا ' + preview.depositAmount + ' ر.س (2% بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س) عند المنصة، وباقي السعر ' + preview.sellerNet + ' ر.س لك خارج التطبيق بعد إتمام البيعة.'
        : 'عرض سعر جديد ' + amount + ' ر.س من ' + u.name + ' على «' + listing.title + '» — عمولة المنصة ' + preview.commission + ' ر.س وصافيك قبل الشحن ' + preview.sellerNet + ' ر.س.', offer.id);
      persist();
      return send(res, 201, { offer: preview });
    }
    if (p === '/api/my/offers') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rows = store.offers.filter(o => o.buyerId === u.id || o.sellerId === u.id)
        .sort((a, b) => b.createdAt - a.createdAt)
        .map(o => publicOffer(o, u.id));
      return send(res, 200, { offers: rows });
    }
    const offerAction = p.match(/^\/api\/offers\/([\w-]+)\/(accept|reject)$/);
    if (offerAction && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const offer = store.offers.find(o => o.id === offerAction[1]);
      if (!offer) return send(res, 404, { error: 'العرض غير موجود' });
      if (offer.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط يقبل أو يرفض العرض' });
      if (offer.status !== 'pending') return send(res, 409, { error: 'تم البت في هذا العرض من قبل' });
      if (offerAction[2] === 'reject') {
        offer.status = 'rejected'; offer.decidedAt = nowFn();
        notify(offer.buyerId, 'offer', 'رفض البائع عرضك ' + offer.amount + ' ر.س على «' + offer.listingTitle + '»', offer.id);
        persist();
        return send(res, 200, { offer: publicOffer(offer, u.id) });
      }
      const listing = store.listings.find(l => l.id === offer.listingId);
      if (!listing || !isVisibleCategory(listing.category) || listing.status !== 'active') return send(res, 409, { error: 'الإعلان لم يعد متاحًا' });
      if (isContactOnlyCategory(listing.category)) return send(res, 400, { error: CONTACT_ONLY_ERRORS[listing.category] });
      if (sellerOnVacation(listing.sellerId)) return send(res, 409, { error: '🏖️ أنت في وضع إجازة — أوقف الإجازة أولًا لقبول العروض وبدء الضمان.' });
      const buyer = store.users.find(x => x.id === offer.buyerId);
      if (!buyer) return send(res, 404, { error: 'حساب الشاري غير موجود' });
      const { order, error } = createOrder(listing, buyer, offer.amount, {
        offerId: offer.id, shippingMethod: offer.shippingMethod, deliveryMethod: offer.deliveryMethod, paymentMethod: offer.paymentMethod, couponCode: offer.couponCode || null });
      if (error) return send(res, 400, { error: 'لا يمكن إتمام الضمان: ' + error });
      offer.status = 'accepted'; offer.decidedAt = nowFn();
      for (const o of store.offers) if (o.listingId === listing.id && o.id !== offer.id && o.status === 'pending') {
        o.status = 'rejected'; o.decidedAt = nowFn();
        notify(o.buyerId, 'offer', 'قُبل عرض آخر على «' + o.listingTitle + '» فأُلغي عرضك.', o.id);
      }
      offer.orderId = order.id;
      notify(offer.buyerId, 'offer', isCarDeposit(order)
        ? 'قبل البائع عرضك ' + offer.amount + ' ر.س على السيارة «' + offer.listingTitle + '» وحُجز عربونك ' + order.depositAmount + ' ر.س (2% بحد أدنى 200 ر.س وبحد أقصى 5000 ر.س) عند المنصة. عاين وافحص، وبعد إتمام البيعة اضغط «تمت البيعة» في صفقاتي (محاكاة).'
        : 'قبل البائع عرضك ' + offer.amount + ' ر.س على «' + offer.listingTitle + '» وبدأ الضمان: المبلغ محجوز عند المنصة (محاكاة).', order.id);
      persist();
      return send(res, 200, { offer: publicOffer(offer, u.id), order: publicOrder(order, u.id) });
    }

    // ---- الإشعارات ----
    if (p === '/api/my/notifications' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rows = store.notifications.filter(n => n.userId === u.id).sort((a, b) => b.at - a.at).slice(0, 100);
      return send(res, 200, { notifications: rows, unread: rows.filter(n => !n.read).length });
    }
    if (p === '/api/my/notifications/read' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      for (const n of store.notifications) if (n.userId === u.id) n.read = true;
      persist();
      return send(res, 200, { ok: true });
    }

    // ---- نظام الضمان (محاكاة) ----
    if (p === '/api/orders' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا للشراء بالضمان' });
      const rateOrder = checkRate(u.id, 'orders'); if (rateOrder) return send(res, 429, { error: rateOrder });
      const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
      const listing = store.listings.find(l => l.id === b.listingId);
      if (!listing || !isVisibleCategory(listing.category) || listing.status !== 'active') return send(res, 404, { error: 'الإعلان غير متاح للشراء' });
      if (isContactOnlyCategory(listing.category)) return send(res, 400, { error: CONTACT_ONLY_ERRORS[listing.category] });
      if (listing.sellerId === u.id) return send(res, 400, { error: 'لا يمكنك شراء إعلانك' });
      const vacBuy = sellerOnVacation(listing.sellerId);
      if (vacBuy) return send(res, 409, { error: '🏖️ البائع في إجازة مؤقتًا' + (vacBuy.message ? ': ' + vacBuy.message : '') + ' — الشراء موقوف حتى يعود.' });
      const { order, error } = createOrder(listing, u, listing.price, {
        shippingMethod: b.shippingMethod, deliveryMethod: b.deliveryMethod, paymentMethod: b.paymentMethod, couponCode: b.couponCode || null });
      if (error) return send(res, 400, { error });
      persist();
      return send(res, 201, { order: publicOrder(order, u.id), balance: u.walletBalance });
    }
    if (p === '/api/my/orders') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const rows = store.orders.filter(o => o.buyerId === u.id || o.sellerId === u.id)
        .sort((a, b) => b.createdAt - a.createdAt);
      return send(res, 200, { orders: rows.map(o => publicOrder(o, u.id)) });
    }
    // ---- أدلة النزاع وتعليقات الطرفين ----
    const disputeThread = p.match(/^\/api\/orders\/([\w-]+)\/dispute\/(evidence|comments)$/);
    if (disputeThread) {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const order = store.orders.find(o => o.id === disputeThread[1]);
      if (!order) return send(res, 404, { error: 'الصفقة غير موجودة' });
      if (order.buyerId !== u.id && order.sellerId !== u.id) return send(res, 403, { error: 'أطراف الصفقة فقط يرون أدلة النزاع' });
      if (method === 'GET') return send(res, 200, { evidence: order.disputeEvidence || [], comments: order.disputeComments || [] });
      if (method === 'POST') {
        if (order.status !== 'disputed') return send(res, 409, { error: 'الأدلة والتعليقات داخل نزاع مفتوح فقط' });
        const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
        const role = order.buyerId === u.id ? 'buyer' : 'seller';
        if (disputeThread[2] === 'evidence') {
          const files = b.files != null ? b.files : b.images;
          if (!Array.isArray(files) || !files.length) return send(res, 400, { error: 'ارفع صورة دليل واحدة على الأقل' });
          if ((order.disputeEvidence || []).filter(e => e.byId === u.id).length + files.length > MAX_IMAGES)
            return send(res, 400, { error: 'الحد الأقصى ' + MAX_IMAGES + ' أدلة لكل طرف' });
          const saved = saveImages(files);
          if (saved.error) return send(res, 400, { error: saved.error });
          const rows = saved.urls.map(url => ({ id: id('evidence'), url, byId: u.id, byName: u.name, role,
            note: clean(b.note, 500), at: nowFn() }));
          order.disputeEvidence.push(...rows);
          notify(role === 'buyer' ? order.sellerId : order.buyerId, 'dispute',
            '📎 أضاف ' + u.name + ' دليلًا جديدًا في نزاع «' + order.listingTitle + '».', order.id);
          persist();
          return send(res, 201, { evidence: rows, allEvidence: order.disputeEvidence });
        }
        const text = clean(b.text, 1000);
        if (!text) return send(res, 400, { error: 'اكتب تعليقك في النزاع' });
        const comment = { id: id('dcomment'), byId: u.id, byName: u.name, role, text, at: nowFn() };
        order.disputeComments.push(comment);
        notify(role === 'buyer' ? order.sellerId : order.buyerId, 'dispute',
          '💬 علّق ' + u.name + ' في نزاع «' + order.listingTitle + '».', order.id);
        persist();
        return send(res, 201, { comment, comments: order.disputeComments });
      }
    }
    const rateMatch = p.match(/^\/api\/orders\/([\w-]+)\/rate$/);
    if (rateMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const order = store.orders.find(o => o.id === rateMatch[1]);
      if (!order) return send(res, 404, { error: 'الصفقة غير موجودة' });
      if (order.buyerId !== u.id && order.sellerId !== u.id) return send(res, 403, { error: 'أطراف الصفقة فقط يقيّمون' });
      if (order.status !== 'completed') return send(res, 409, { error: 'التقييم بعد إتمام الصفقة فقط' });
      if (store.ratings.some(r => r.orderId === order.id && r.raterId === u.id))
        return send(res, 409, { error: 'قيّمت هذه الصفقة من قبل' });
      const b = await readBody(req) || {};
      const stars = Math.round(Number(b.stars));
      if (!(stars >= 1 && stars <= 5)) return send(res, 400, { error: 'التقييم من نجمة إلى 5 نجوم' });
      const rateeId = order.buyerId === u.id ? order.sellerId : order.buyerId;
      const rating = { id: id('rating'), orderId: order.id, listingTitle: order.listingTitle,
        raterId: u.id, raterName: u.name, rateeId, stars, comment: clean(b.comment, 500), at: nowFn() };
      store.ratings.push(rating);
      notify(rateeId, 'rating', 'قيّمك ' + u.name + ' بـ' + stars + ' نجوم في صفقة «' + order.listingTitle + '»', order.id);
      persist();
      return send(res, 201, { rating, summary: ratingSummary(rateeId) });
    }
    const orderAction = p.match(/^\/api\/orders\/([\w-]+)\/(prepare|ship|transit|delivered|confirm|confirm-sale|withdraw|seller-withdraw|dispute|cancel)$/);
    if (orderAction && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const order = store.orders.find(o => o.id === orderAction[1]);
      if (!order) return send(res, 404, { error: 'الصفقة غير موجودة' });
      const action = orderAction[2];
      const b = await readBody(req) || {};
      if (action === 'confirm-sale' || (action === 'confirm' && isCarDeposit(order))) {
        if (!isCarDeposit(order)) return send(res, 409, { error: 'تأكيد «تمت البيعة» لصفقات عربون السيارات فقط' });
        if (order.buyerId !== u.id && order.sellerId !== u.id) return send(res, 403, { error: 'طرفا الصفقة فقط يؤكدان «تمت البيعة»' });
        if (order.status !== 'held') return send(res, 409, { error: 'لا يمكن تأكيد البيعة في الحالة الحالية' });
        if (order.buyerId === u.id) order.buyerConfirmedSaleAt = nowFn(); else order.sellerConfirmedSaleAt = nowFn();
        if (order.buyerConfirmedSaleAt && order.sellerConfirmedSaleAt) completeOrder(order, 'car-deposit-both-confirm');
        else notify(order.buyerId === u.id ? order.sellerId : order.buyerId, 'order',
          'أكّد الطرف الآخر «تمت البيعة» لسيارة «' + order.listingTitle + '». أكّد أنت أيضًا من صفقاتي ليصبح العربون ' + order.depositAmount + ' ر.س عمولة المنصة، أو اعترض/افتح نزاعًا قبل مرور 3 أيام من الحجز.', order.id);
      } else if (action === 'withdraw') {
        if (!isCarDeposit(order)) return send(res, 409, { error: 'الانسحاب بالعربون لصفقات السيارات فقط' });
        if (order.buyerId !== u.id) return send(res, 403, { error: 'المشتري فقط ينسحب من عربون السيارة' });
        if (order.status !== 'held') return send(res, 409, { error: 'لا يمكن الانسحاب في الحالة الحالية — افتح نزاعًا إن كانت السيارة مخالفة للوصف' });
        forfeitCarDeposit(order, 'buyer-withdraw-no-reason');
      } else if (action === 'seller-withdraw') {
        if (!isCarDeposit(order)) return send(res, 409, { error: 'انسحاب البائع بالعربون لصفقات السيارات فقط' });
        if (order.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط ينسحب من بيع السيارة' });
        if (order.status !== 'held') return send(res, 409, { error: 'لا يمكن الانسحاب في الحالة الحالية' });
        refundOrder(order, 'seller-withdraw');
      } else if (action === 'prepare') {
        if (order.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط يجهّز الطلب' });
        if (isCarDeposit(order)) return send(res, 409, { error: 'السيارات بالعربون والمعاينة — لا تجهيز ولا شحن داخل التطبيق' });
        if (order.status !== 'held' || order.shippingStatus !== 'pending') return send(res, 409, { error: 'لا يمكن تجهيز الطلب في الحالة الحالية' });
        order.shippingStatus = 'prepared'; order.preparedAt = nowFn();
        notify(order.buyerId, 'order', '📦 جهّز البائع طلبك «' + order.listingTitle + '» وهو بانتظار الشحن/التسليم.', order.id);
      } else if (action === 'ship') {
        if (order.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط يؤكد الشحن/التسليم' });
        if (isCarDeposit(order)) return send(res, 409, { error: 'السيارات بالعربون والمعاينة — لا شحن داخل التطبيق؛ أكّد «تمت البيعة» بعد إتمامها' });
        if (order.status !== 'held') return send(res, 409, { error: 'لا يمكن الشحن في الحالة الحالية' });
        order.status = 'shipped'; order.shippingStatus = 'shipped'; order.shippedAt = nowFn();
        order.confirmDeadline = nowFn() + CONFIRM_WINDOW_MS;
        notify(order.buyerId, 'order', '🚚 شحن/سلّم البائع «' + order.listingTitle + '». أكّد الاستلام من صفقاتي خلال 3 أيام أو افتح نزاعًا.', order.id);
      } else if (action === 'transit') {
        if (order.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط يحدّث حالة الشحن' });
        if (order.status !== 'shipped' || order.shippingStatus !== 'shipped') return send(res, 409, { error: 'الطلب ليس في مرحلة الشحن' });
        order.shippingStatus = 'in_transit'; order.inTransitAt = nowFn();
        notify(order.buyerId, 'order', '🛣️ طلبك «' + order.listingTitle + '» في الطريق إليك الآن.', order.id);
      } else if (action === 'delivered') {
        if (order.sellerId !== u.id) return send(res, 403, { error: 'البائع فقط يحدّث حالة التسليم' });
        if (order.status !== 'shipped' || !['shipped', 'in_transit'].includes(order.shippingStatus)) return send(res, 409, { error: 'لا يمكن تسجيل التسليم في الحالة الحالية' });
        order.shippingStatus = 'delivered'; order.deliveredAt = nowFn();
        notify(order.buyerId, 'order', '📬 سُجّل تسليم طلبك «' + order.listingTitle + '». افحصه ثم أكّد الاستلام من صفقاتي أو افتح نزاعًا.', order.id);
      } else if (action === 'confirm') {
        if (order.buyerId !== u.id) return send(res, 403, { error: 'الشاري فقط يؤكد الاستلام' });
        if (order.status !== 'shipped') return send(res, 409, { error: 'لا يمكن التأكيد قبل الشحن/التسليم' });
        completeOrder(order, 'buyer-confirm');
      } else if (action === 'dispute') {
        if (order.buyerId !== u.id) return send(res, 403, { error: 'الشاري فقط يفتح نزاعًا' });
        if (!['held', 'shipped'].includes(order.status)) return send(res, 409, { error: 'لا يمكن فتح نزاع في الحالة الحالية' });
        order.status = 'disputed'; order.disputeReason = clean(b.reason, 500) || 'بدون سبب مذكور';
        order.disputedAt = nowFn();
        notify(order.sellerId, 'dispute', isCarDeposit(order)
          ? 'فتح المشتري نزاعًا على عربون سيارتك «' + order.listingTitle + '» (مخالفة وصف أو غيرها) والعربون يبقى محجوزًا حتى تحسمه الإدارة: يرجع للمشتري إن ثبتت المخالفة.'
          : 'فتح الشاري نزاعًا في صفقة «' + order.listingTitle + '» والمبلغ يبقى محجوزًا حتى تحسمه الإدارة.', order.id);
      } else if (action === 'cancel') {
        if (order.buyerId !== u.id) return send(res, 403, { error: 'الشاري فقط يلغي قبل الشحن' });
        if (order.status !== 'held') return send(res, 409, { error: 'لا يمكن الإلغاء بعد الشحن — افتح نزاعًا بدلًا من ذلك' });
        if (isCarDeposit(order)) forfeitCarDeposit(order, 'buyer-withdraw-no-reason');
        else refundOrder(order, 'buyer-cancel');
      }
      persist();
      return send(res, 200, { order: publicOrder(order, u.id) });
    }

    // ---- v76 الدعم: إرسال تذكرة ومتابعتها والرد عليها ----
    if (p === '/api/support' && method === 'GET') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا عشان تشوف رسائل الدعم' });
      return send(res, 200, { tickets: store.supportTickets.filter(x => x.userId === u.id)
        .sort((a, b) => (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt))
        .map(x => publicSupportTicket(x, false)) });
    }
    if (p === '/api/support' && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا عشان ترسل للدعم' });
      const b = await readBody(req) || {};
      const category = SUPPORT_CATEGORIES[b.category] ? b.category : 'other';
      const subject = clean(b.subject, 120);
      const message = clean(b.message, 2000);
      if (!subject) return send(res, 400, { error: 'اكتب عنوان رسالتك أولًا' });
      if (message.length < 5) return send(res, 400, { error: 'اشرح لنا وش صار معك باختصار' });
      const bannedSupport = checkBanned(subject + ' ' + message);
      if (bannedSupport.error) return send(res, 400, { error: bannedSupport.error });
      const spamSupport = spamGuard(u.id, 'support', subject + ' ' + message);
      if (spamSupport) return send(res, 429, { error: spamSupport });
      const rateSupport = checkRate(u.id, 'support'); if (rateSupport) return send(res, 429, { error: rateSupport });
      const ticket = { id: id('support'), userId: u.id, userName: u.name, category, subject, message,
        status: 'open', replies: [], createdAt: nowFn(), updatedAt: nowFn() };
      store.supportTickets.push(ticket); persist();
      return send(res, 201, { ticket: publicSupportTicket(ticket, false),
        message: 'وصلت رسالتك للدعم يا هلا، بنرد عليك هنا وبنعلمك بإشعار.' });
    }
    const supportReplyMatch = p.match(/^\/api\/support\/([\w-]+)\/reply$/);
    if (supportReplyMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const ticket = store.supportTickets.find(x => x.id === supportReplyMatch[1] && x.userId === u.id);
      if (!ticket) return send(res, 404, { error: 'رسالة الدعم غير موجودة' });
      if (ticket.status === 'closed') return send(res, 409, { error: 'هذي الرسالة منتهية، افتح رسالة دعم جديدة' });
      const b = await readBody(req) || {};
      const text = clean(b.message, 2000);
      if (text.length < 2) return send(res, 400, { error: 'اكتب ردك أولًا' });
      const spamReply = spamGuard(u.id, 'support', text);
      if (spamReply) return send(res, 429, { error: spamReply });
      const rateReply = checkRate(u.id, 'support'); if (rateReply) return send(res, 429, { error: rateReply });
      if (!Array.isArray(ticket.replies)) ticket.replies = [];
      ticket.replies.push({ by: 'user', byName: u.name, text, at: nowFn() });
      ticket.status = 'open'; ticket.updatedAt = nowFn(); persist();
      return send(res, 200, { ticket: publicSupportTicket(ticket, false) });
    }
    const supportCloseMatch = p.match(/^\/api\/support\/([\w-]+)\/close$/);
    if (supportCloseMatch && method === 'POST') {
      const u = authUser(req); if (!u) return send(res, 401, { error: 'سجل الدخول أولًا' });
      const ticket = store.supportTickets.find(x => x.id === supportCloseMatch[1] && x.userId === u.id);
      if (!ticket) return send(res, 404, { error: 'رسالة الدعم غير موجودة' });
      ticket.status = 'closed'; ticket.updatedAt = nowFn(); persist();
      return send(res, 200, { ticket: publicSupportTicket(ticket, false) });
    }

    // ---- لوحة الأدمن ----
    if (p.startsWith('/api/admin/')) {
      if (!adminToken) return send(res, 404, { error: 'غير موجود' });
      const adminKey = 'admin:' + clientIp(req);
      if (authRateLimited(adminKey, 20, 15 * 60e3)) return send(res, 429, { error: 'محاولات الإدارة كثيرة، انتظر 15 دقيقة وحاول مرة ثانية.' });
      if (!isAdmin(req)) { recordAuthAttempt(adminKey); return send(res, 401, { error: 'رمز الأدمن غير صحيح' }); }
      if (p === '/api/admin/stats') {
        const completed = store.orders.filter(o => o.status === 'completed');
        const totalCommission = round2(completed.reduce((s, o) => s + o.commission, 0));
        const featuredRevenue = round2(store.transactions.filter(t => t.type === 'featured_fee').reduce((s, t) => s + t.amount, 0));
        const storeRevenue = round2(store.transactions.filter(t => t.type === 'store_fee').reduce((s, t) => s + t.amount, 0));
        // v5: تحليلات أدمن
        const dayMs = 24 * 3600e3;
        const revenueTypes = ['commission', 'featured_fee', 'store_fee'];
        const last14Days = Array.from({ length: 14 }, (_, i) => {
          const start = new Date(nowFn() - (13 - i) * dayMs); start.setHours(0, 0, 0, 0);
          const from = start.getTime(), to = from + dayMs;
          const rev = store.transactions.filter(t => revenueTypes.includes(t.type) && t.at >= from && t.at < to);
          const ords = completed.filter(o => (o.completedAt || o.createdAt) >= from && (o.completedAt || o.createdAt) < to);
          return { date: start.toISOString().slice(0, 10), revenue: round2(rev.reduce((x, t) => x + t.amount, 0)),
            orders: ords.length, sales: round2(ords.reduce((x, o) => x + o.amount, 0)) };
        });
        const bySeller = {}, byCatAdmin = {};
        for (const o of completed) {
          bySeller[o.sellerId] = bySeller[o.sellerId] || { sellerId: o.sellerId, sellerName: o.sellerName, sales: 0, orders: 0, commission: 0 };
          bySeller[o.sellerId].sales = round2(bySeller[o.sellerId].sales + o.amount);
          bySeller[o.sellerId].orders += 1;
          bySeller[o.sellerId].commission = round2(bySeller[o.sellerId].commission + o.commission);
          const lst = store.listings.find(x => x.id === o.listingId);
          const cat = lst ? lst.category : 'other';
          byCatAdmin[cat] = byCatAdmin[cat] || { category: cat, sales: 0, orders: 0 };
          byCatAdmin[cat].sales = round2(byCatAdmin[cat].sales + o.amount);
          byCatAdmin[cat].orders += 1;
        }
        const topSellers = Object.values(bySeller).sort((a, b) => b.sales - a.sales).slice(0, 5);
        const topCategories = Object.values(byCatAdmin).sort((a, b) => b.sales - a.sales).slice(0, 6);
        const disputedEver = store.orders.filter(o => o.disputedAt || o.status === 'disputed').length;
        const decidedOrders = store.orders.filter(o => ['completed', 'refunded'].includes(o.status)).length;
        const disputeRate = store.orders.length ? Math.round(disputedEver / store.orders.length * 1000) / 10 : null;
        const completionRate = decidedOrders ? Math.round(completed.length / decidedOrders * 1000) / 10 : null;
        return send(res, 200, {
          commissionRate, commissionMin: COMMISSION_MIN, protectionFeeRate: PROTECTION_FEE_RATE, carDepositRate: CAR_DEPOSIT_RATE, carDepositMin: CAR_DEPOSIT_MIN, carDepositCap: CAR_DEPOSIT_CAP, carDepositDays: CAR_DEPOSIT_DAYS, contactOnlyCategories: CONTACT_ONLY_CATEGORIES, featuredPackages: FEATURED_PACKAGES, shippingFee, storePricePerMonth,
          totalProtectionFees: round2(completed.reduce((s, o) => s + (o.protectionFee || 0), 0)),
          totalSales: completed.reduce((s, o) => s + o.amount, 0),
          totalCommission, featuredRevenue, storeRevenue,
          totalRevenue: round2(totalCommission + featuredRevenue + storeRevenue),
          totalPayouts: round2(completed.reduce((s, o) => s + o.sellerPayout, 0)),
          ordersCount: store.orders.length,
          auctionsCount: store.listings.filter(l => l.type === 'auction').length,
          activeAuctions: store.listings.filter(l => l.type === 'auction' && l.status === 'active').length,
          bidsCount: store.bids.length,
          storesCount: store.users.filter(u => u.store).length,
          activeStores: store.users.filter(u => storeActive(u)).length,
          verifiedCount: store.users.filter(u => u.verified).length,
          walletTotal: round2(store.users.reduce((s, u) => s + (u.walletBalance || 0), 0)),
          heldCount: store.orders.filter(o => ['held', 'shipped'].includes(o.status)).length,
          heldAmount: store.orders.filter(o => ['held', 'shipped', 'disputed'].includes(o.status)).reduce((s, o) => s + o.totalHeld, 0),
          disputes: store.orders.filter(o => o.status === 'disputed'),
          coupons: [...store.coupons].sort((a, b) => b.createdAt - a.createdAt),
          couponDiscounts: round2(store.transactions.filter(t => t.type === 'coupon_discount').reduce((x, t) => x + t.amount, 0)),
          settings: store.settings,
          moderationQueue: store.listings.filter(l => l.status === 'pending_review').sort((a, b) => b.createdAt - a.createdAt).map(publicListing),
          listings: store.listings.filter(l => l.status !== 'deleted').sort((a, b) => b.createdAt - a.createdAt).map(publicListing),
          reports: store.reports.filter(r => r.status === 'pending').sort((a, b) => b.at - a.at),
          supportTickets: [...store.supportTickets].sort((a, b) => (a.status === 'closed') - (b.status === 'closed') || (b.updatedAt || b.createdAt) - (a.updatedAt || a.createdAt)).slice(0, 100).map(x => publicSupportTicket(x, true)),
          supportOpenCount: store.supportTickets.filter(x => x.status === 'open').length,
          verificationRequests: store.verificationRequests.filter(v => v.status === 'pending').sort((a, b) => b.at - a.at),
          orders: [...store.orders].sort((a, b) => b.createdAt - a.createdAt),
          transactions: [...store.transactions].sort((a, b) => b.at - a.at).slice(0, 100),
          listingsCount: store.listings.length, usersCount: store.users.length,
          // v50: قائمة المستخدمين المسجلين للأدمن فقط (هذا المسار محمي برمز الأدمن أعلاه)
          registeredUsers: [...store.users].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map(u => ({
            id: u.id, name: u.name, username: u.username, email: u.email || null,
            phone: canonicalPhone(u.phone) || null, verified: !!u.verified,
            createdAt: u.createdAt || null, termsAcceptedAt: u.termsAcceptedAt || null,
          })),
          last14Days, topSellers, topCategories, disputeRate, completionRate, disputedEver,
          fraudFlags: store.fraudFlags.filter(f => f.status === 'open').sort((a, b) => b.at - a.at),
          auditLog: [...store.auditLog].sort((a, b) => b.at - a.at).slice(0, 100),
        });
      }
      if (p === '/api/admin/settings' && method === 'POST') {
        const b = await readBody(req) || {};
        if (b.preModeration != null) { store.settings.preModeration = !!b.preModeration; audit('settings', 'المراجعة المسبقة: ' + (store.settings.preModeration ? 'مفعّلة' : 'موقوفة')); }
        if (b.bannedWords != null) {
          const words = Array.isArray(b.bannedWords) ? b.bannedWords : String(b.bannedWords).split(/[\n,،]/);
          store.settings.bannedWords = [...new Set(words.map(w => clean(w, 80)).filter(Boolean))].slice(0, 250);
          store.settings.bannedWordsDefaultsVersion = BANNED_WORDS_DEFAULTS_VERSION;
          audit('banned_words', 'حدّث الأدمن الكلمات المحظورة (' + store.settings.bannedWords.length + ' عبارة)');
        }
        if (b.bannedWordAction != null) {
          if (!['block', 'flag'].includes(b.bannedWordAction)) return send(res, 400, { error: 'إجراء الكلمات المحظورة إما block أو flag' });
          store.settings.bannedWordAction = b.bannedWordAction;
          audit('banned_words', 'إجراء الكلمات المحظورة: ' + b.bannedWordAction);
        }
        persist();
        return send(res, 200, { settings: store.settings });
      }
      // v5: بحث أدمن
      if (p === '/api/admin/search' && method === 'GET') {
        const q = clean(url.searchParams.get('q') || '', 100);
        if (!q) return send(res, 400, { error: 'أدخل كلمة بحث' });
        const has = (t) => String(t || '').includes(q);
        return send(res, 200, {
          users: store.users.filter(u => has(u.name) || has(u.username) || u.id === q)
            .map(u => ({ id: u.id, name: u.name, username: u.username, verified: !!u.verified,
              walletBalance: u.walletBalance || 0, store: u.store ? u.store.name : null,
              vacation: !!(u.vacation && u.vacation.active), createdAt: u.createdAt })).slice(0, 20),
          listings: store.listings.filter(l => has(l.title) || has(l.description) || l.id === q || has(l.sellerName))
            .map(publicListing).slice(0, 20),
          orders: store.orders.filter(o => has(o.listingTitle) || has(o.buyerName) || has(o.sellerName) || o.id === q)
            .sort((a, b) => b.createdAt - a.createdAt).slice(0, 20),
        });
      }
      // v5: حسم إشارة احتيال
      const fraudResolve = p.match(/^\/api\/admin\/fraud-flags\/([\w-]+)\/resolve$/);
      if (fraudResolve && method === 'POST') {
        const flag = store.fraudFlags.find(f => f.id === fraudResolve[1]);
        if (!flag) return send(res, 404, { error: 'إشارة الاحتيال غير موجودة' });
        if (flag.status !== 'open') return send(res, 409, { error: 'تم حسم الإشارة من قبل' });
        const b = await readBody(req) || {};
        const listing = store.listings.find(l => l.id === flag.listingId);
        if (b.action === 'hide') {
          if (listing) listing.status = 'hidden';
          flag.status = 'hidden';
          if (listing) notify(listing.sellerId, 'moderation', '🙈 أخفت الإدارة إعلانك «' + listing.title + '» بعد مراجعة إشارة احتيال.', listing.id);
        } else if (b.action === 'dismiss') flag.status = 'dismissed';
        else return send(res, 400, { error: 'الإجراء إما hide أو dismiss' });
        flag.resolvedAt = nowFn();
        audit('fraud_flag', 'حسم إشارة احتيال ' + flag.type + ' على «' + flag.listingTitle + '»: ' + b.action);
        persist();
        return send(res, 200, { flag, listing: listing ? publicListing(listing) : null });
      }
      // v5: نسخ احتياطي واستعادة
      if (p === '/api/admin/backup' && method === 'GET') {
        audit('backup', 'نزّل الأدمن نسخة احتياطية من البيانات');
        persist();
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...res._secHeaders,
          'Content-Disposition': 'attachment; filename="ghali-backup-' + new Date(nowFn()).toISOString().slice(0, 10) + '.json"' });
        // لا تُصدَّر الجلسات أبدًا؛ الهاشات تبقى للاستعادة فقط فاحفظ الملف مشفرًا
        return res.end(JSON.stringify({ app: 'ghali-market', version: APP_VERSION, exportedAt: nowFn(),
          store: { ...store, sessions: [], resetTokens: [] } }, null, 2));
      }
      if (p === '/api/admin/restore' && method === 'POST') {
        const b = await readBody(req);
        const candidate = b && (b.store || (b.backup && b.backup.store) || b);
        const required = ['users', 'sessions', 'listings', 'orders', 'transactions', 'conversations', 'messages', 'offers', 'ratings', 'notifications', 'reports'];
        const invalid = (why) => send(res, 400, { error: 'ملف الاستعادة غير صالح: ' + why });
        if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return invalid('ليس كائن بيانات');
        for (const k of required) if (!Array.isArray(candidate[k])) return invalid('حقل ' + k + ' مفقود أو ليس قائمة');
        if (!candidate.favorites || typeof candidate.favorites !== 'object' || Array.isArray(candidate.favorites)) return invalid('favorites غير صالحة');
        const restoredEmails = new Set();
        for (const u of candidate.users) {
          if (!u || typeof u.id !== 'string' || typeof u.username !== 'string' || typeof u.pwHash !== 'string') return invalid('بيانات مستخدم ناقصة');
          if (u.email != null && u.email !== '') {
            if (typeof u.email !== 'string' || !isValidEmail(normalizeEmail(u.email))) return invalid('إيميل مستخدم غير صالح');
            const restoredEmail = normalizeEmail(u.email);
            if (restoredEmails.has(restoredEmail)) return invalid('إيميل مستخدم مكرر');
            restoredEmails.add(restoredEmail);
          }
        }
        for (const u of candidate.users) {
          if (u.walletBalance != null && !(Number(u.walletBalance) >= 0 && Number(u.walletBalance) <= 1000000000)) return invalid('رصيد محفظة غير صالح');
        }
        for (const l of candidate.listings)
          if (!l || typeof l.id !== 'string' || typeof l.title !== 'string' || !(Number(l.price) > 0)) return invalid('بيانات إعلان ناقصة');
        for (const o of candidate.orders)
          if (!o || typeof o.id !== 'string' || typeof o.status !== 'string') return invalid('بيانات صفقة ناقصة');
        // نسخة أمان من البيانات الحالية قبل الاستبدال
        fs.mkdirSync(path.dirname(dataFile), { recursive: true });
        const safetyFile = dataFile + '.pre-restore-' + new Date(nowFn()).toISOString().replace(/[:.]/g, '-') + '.json';
        fs.writeFileSync(safetyFile, JSON.stringify(store, null, 2), { mode: 0o600 });
        candidate.sessions = []; // لا تُستعاد الجلسات: الجميع يسجل دخوله من جديد
        candidate.resetTokens = []; // ولا رموز الاستعادة: تُطلب روابط جديدة بعد الاستعادة
        store = candidate;
        normalizeStore();
        audit('restore', 'استعاد الأدمن نسخة احتياطية (' + store.users.length + ' مستخدم، ' + store.listings.length + ' إعلان) ونسخة الأمان: ' + path.basename(safetyFile));
        persist();
        return send(res, 200, { ok: true, safetyBackup: path.basename(safetyFile),
          users: store.users.length, listings: store.listings.length, orders: store.orders.length });
      }
      if (p === '/api/admin/coupons' && method === 'POST') {
        const b = await readBody(req); if (!b) return send(res, 400, { error: 'بيانات غير صالحة' });
        const code = clean(b.code, 40).toUpperCase();
        const type = b.type === 'fixed' ? 'fixed' : 'percent';
        const value = round2(Number(b.value));
        const appliesTo = ['shipping', 'featured', 'both'].includes(b.appliesTo) ? b.appliesTo : 'both';
        if (!/^[A-Z0-9_-]{3,40}$/.test(code)) return send(res, 400, { error: 'رمز الكوبون حروف إنجليزية وأرقام (3 على الأقل)' });
        if (!(value > 0) || (type === 'percent' && value > 100)) return send(res, 400, { error: 'قيمة الكوبون غير صحيحة' });
        if (store.coupons.some(c => c.code === code)) return send(res, 409, { error: 'يوجد كوبون بنفس الرمز' });
        const expiresAt = b.expiresAt ? Number(b.expiresAt)
          : (Number(b.expiresInDays) > 0 ? nowFn() + Number(b.expiresInDays) * 24 * 3600e3 : null);
        if (expiresAt && !(expiresAt > nowFn())) return send(res, 400, { error: 'تاريخ انتهاء الكوبون يجب أن يكون في المستقبل' });
        const coupon = { id: id('coupon'), code, type, value, appliesTo,
          maxUses: Number(b.maxUses) > 0 ? Math.round(Number(b.maxUses)) : null,
          usedCount: 0, usedBy: [], expiresAt, active: true, createdAt: nowFn(), demo: true };
        store.coupons.push(coupon); audit('coupon', 'أنشأ الأدمن كوبون ' + coupon.code); persist();
        return send(res, 201, { coupon, note: 'كوبون محاكاة يخصم من رسوم الشحن/التمييز فقط ولا يمس سعر البائع.' });
      }
      const couponOff = p.match(/^\/api\/admin\/coupons\/([\w-]+)\/(deactivate|activate)$/);
      if (couponOff && method === 'POST') {
        const coupon = store.coupons.find(c => c.id === couponOff[1] || c.code === couponOff[1].toUpperCase());
        if (!coupon) return send(res, 404, { error: 'الكوبون غير موجود' });
        coupon.active = couponOff[2] === 'activate';
        audit('coupon', (coupon.active ? 'فعّل' : 'أوقف') + ' الأدمن كوبون ' + coupon.code);
        persist();
        return send(res, 200, { coupon });
      }
      const moderateMatch = p.match(/^\/api\/admin\/listings\/([\w-]+)\/moderate$/);
      if (moderateMatch && method === 'POST') {
        const listing = store.listings.find(l => l.id === moderateMatch[1]);
        if (!listing) return send(res, 404, { error: 'الإعلان غير موجود' });
        const b = await readBody(req) || {};
        if (b.action === 'approve') {
          if (listing.status !== 'pending_review') return send(res, 409, { error: 'الإعلان ليس بانتظار المراجعة' });
          listing.status = 'active';
          alertSavedSearches(listing);
          notify(listing.sellerId, 'moderation', '✅ اعتمدت الإدارة إعلانك «' + listing.title + '» وأصبح ظاهرًا الآن.', listing.id);
        } else if (b.action === 'hide') {
          listing.status = 'hidden';
          notify(listing.sellerId, 'moderation', '🙈 أخفت الإدارة إعلانك «' + listing.title + '» بعد المراجعة.', listing.id);
        } else if (b.action === 'delete') {
          const activeOrder = store.orders.some(o => o.listingId === listing.id && ['held', 'shipped', 'disputed'].includes(o.status));
          if (activeOrder || listing.status === 'reserved')
            return send(res, 409, { error: 'لا يمكن حذف إعلان له صفقة ضمان جارية — أكمل الصفقة أو احسم نزاعها أولًا.' });
          listing.status = 'deleted'; listing.deletedAt = nowFn();
          for (const uid of Object.keys(store.favorites))
            store.favorites[uid] = (store.favorites[uid] || []).filter(x => x !== listing.id);
          notify(listing.sellerId, 'moderation', '🗑️ حذفت الإدارة إعلانك «' + listing.title + '» بعد المراجعة.', listing.id);
        } else return send(res, 400, { error: 'الإجراء إما approve أو hide أو delete' });
        audit('moderation', 'مراجعة إعلان «' + listing.title + '»: ' + b.action);
        persist();
        return send(res, 200, { listing: publicListing(listing) });
      }
      const resolveMatch = p.match(/^\/api\/admin\/orders\/([\w-]+)\/resolve$/);
      if (resolveMatch && method === 'POST') {
        const order = store.orders.find(o => o.id === resolveMatch[1]);
        if (!order) return send(res, 404, { error: 'الصفقة غير موجودة' });
        if (order.status !== 'disputed') return send(res, 409, { error: 'الصفقة ليست في نزاع' });
        const b = await readBody(req) || {};
        if (b.decision === 'release') completeOrder(order, 'admin-release');
        else if (b.decision === 'refund') refundOrder(order, 'admin-refund');
        else if (b.decision === 'forfeit' && isCarDeposit(order)) forfeitCarDeposit(order, 'admin-forfeit-to-seller');
        else return send(res, 400, { error: 'القرار إما release أو refund' + (isCarDeposit(order) ? ' أو forfeit (العربون للبائع)' : '') });
        audit('dispute', 'حسم نزاع «' + order.listingTitle + '»: ' + b.decision);
        persist();
        return send(res, 200, { order });
      }
      const reportResolve = p.match(/^\/api\/admin\/reports\/([\w-]+)\/resolve$/);
      if (reportResolve && method === 'POST') {
        const report = store.reports.find(r => r.id === reportResolve[1]);
        if (!report) return send(res, 404, { error: 'البلاغ غير موجود' });
        if (report.status !== 'pending') return send(res, 409, { error: 'تمت مراجعة البلاغ من قبل' });
        const b = await readBody(req) || {};
        const listing = store.listings.find(l => l.id === report.listingId);
        if (b.action === 'hide') {
          if (listing) listing.status = 'hidden';
          report.status = 'hidden'; report.resolvedAt = nowFn();
          if (listing) notify(listing.sellerId, 'report', 'أخفت الإدارة إعلانك «' + listing.title + '» بعد بلاغ ومراجعة.', listing.id);
        } else if (b.action === 'dismiss') {
          report.status = 'dismissed'; report.resolvedAt = nowFn();
        } else return send(res, 400, { error: 'الإجراء إما hide أو dismiss' });
        audit('report', 'حسم بلاغ على «' + report.listingTitle + '»: ' + b.action);
        persist();
        return send(res, 200, { report, listing: listing ? publicListing(listing) : null });
      }
      const verifyResolve = p.match(/^\/api\/admin\/verification\/([\w-]+)\/resolve$/);
      if (verifyResolve && method === 'POST') {
        const vreq = store.verificationRequests.find(v => v.id === verifyResolve[1]);
        if (!vreq) return send(res, 404, { error: 'طلب التوثيق غير موجود' });
        if (vreq.status !== 'pending') return send(res, 409, { error: 'تمت مراجعة الطلب من قبل' });
        const b = await readBody(req) || {};
        const user = store.users.find(u => u.id === vreq.userId);
        if (b.decision === 'approve') {
          vreq.status = 'approved'; vreq.resolvedAt = nowFn();
          if (user) user.verified = true;
          notify(vreq.userId, 'verification', '✅ تم توثيق حسابك بالمحاكاة وظهرت شارة موثق على إعلاناتك. التوثيق الحقيقي يحتاج تحقق هوية رسمي.', null);
        } else if (b.decision === 'reject') {
          vreq.status = 'rejected'; vreq.resolvedAt = nowFn();
          notify(vreq.userId, 'verification', 'رفضت الإدارة طلب توثيقك بالمحاكاة. يمكنك التقديم مجددًا.', null);
        } else return send(res, 400, { error: 'القرار إما approve أو reject' });
        audit('verification', 'حسم طلب توثيق ' + vreq.userName + ': ' + b.decision);
        persist();
        return send(res, 200, { request: vreq, verified: !!(user && user.verified) });
      }
      const supportAdminReply = p.match(/^\/api\/admin\/support\/([\w-]+)\/reply$/);
      if (supportAdminReply && method === 'POST') {
        const ticket = store.supportTickets.find(x => x.id === supportAdminReply[1]);
        if (!ticket) return send(res, 404, { error: 'رسالة الدعم غير موجودة' });
        const b = await readBody(req) || {};
        const text = clean(b.message, 2000);
        if (text.length < 2) return send(res, 400, { error: 'اكتب رد الدعم أولًا' });
        if (!Array.isArray(ticket.replies)) ticket.replies = [];
        ticket.replies.push({ by: 'admin', byName: 'دعم غالي', text, at: nowFn() });
        ticket.status = b.close ? 'closed' : 'answered'; ticket.updatedAt = nowFn();
        notify(ticket.userId, 'support', '💬 رد عليك دعم غالي على رسالتك «' + ticket.subject + '» — افتح صفحة الدعم وشوف الرد.', ticket.id);
        audit('support', 'رد الأدمن على رسالة دعم «' + ticket.subject + '» من ' + ticket.userName);
        persist();
        return send(res, 200, { ticket: publicSupportTicket(ticket, true) });
      }
      const supportAdminStatus = p.match(/^\/api\/admin\/support\/([\w-]+)\/status$/);
      if (supportAdminStatus && method === 'POST') {
        const ticket = store.supportTickets.find(x => x.id === supportAdminStatus[1]);
        if (!ticket) return send(res, 404, { error: 'رسالة الدعم غير موجودة' });
        const b = await readBody(req) || {};
        if (!['open', 'answered', 'closed'].includes(b.status)) return send(res, 400, { error: 'حالة الدعم إما open أو answered أو closed' });
        ticket.status = b.status; ticket.updatedAt = nowFn();
        audit('support', 'غيّر الأدمن حالة رسالة دعم «' + ticket.subject + '» إلى ' + b.status);
        persist();
        return send(res, 200, { ticket: publicSupportTicket(ticket, true) });
      }
      return send(res, 404, { error: 'غير موجود' });
    }

    return send(res, 404, { error: 'غير موجود' });
  }

  const server = http.createServer((req, res) => {
    handler(req, res).catch(err => { console.error(err); if (!res.headersSent) send(res, 500, { error: 'خطأ داخلي' }); else res.end(); });
  });
  server.headersTimeout = 30000;
  server.requestTimeout = 120000;
  server.keepAliveTimeout = 5000;
  server.maxHeadersCount = 100;
  return { server, get store() { return store; }, persist, ready: readyPromise, flushPersistence,
    persistenceStatus: () => ({ mode: persistence.mode, ready: persistence.ready, loadFailed: persistence.loadFailed,
      lastError: persistence.lastError, lastSavedAt: persistence.lastSavedAt, pendingPhotos: photoUploads.size }) };
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  const app = createApp();
  app.ready.then((st) => {
    console.log('Ghali persistence:', st.mode, st.ready ? 'ready' : 'DEGRADED (local cache only)');
    app.server.listen(port, () => console.log('غالي يعمل على http://localhost:' + port));
  });
}
module.exports = { createApp, CATEGORIES, LEGACY_CATEGORIES, CITIES, SPEC_FIELDS };
