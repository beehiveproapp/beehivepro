import { mapValuesToPoints, renderSparklineMarkup } from '../src/charts/sparklines.js';

let failures = 0;
function assert(label, cond) {
    if (!cond) { failures++; console.error(`❌ ${label}`); } else { console.log(`✅ ${label}`); }
}

// 1) خط تصاعدي بسيط: القيمة القصوى يجب أن تكون أقرب للأعلى (y صغير) والدنيا للأسفل (y كبير)
const rising = mapValuesToPoints([1, 2, 3, 4, 5]);
assert('نقطة القيمة الدنيا (أول عنصر) في الأسفل نسبياً', rising[0].y > rising[rising.length - 1].y);
assert('إحداثيات x متصاعدة بلا تكرار', rising.every((p, i) => i === 0 || p.x > rising[i - 1].x));

// 2) خط مسطح تماماً (كل القيم متساوية) يجب ألا يرمي خطأ، ويُركَّز عمودياً
const flat = mapValuesToPoints([5, 5, 5, 5]);
assert('الخط المسطح: كل نقاط y متساوية (لا انقسام على صفر)', flat.every(p => p.y === flat[0].y));

// 3) بناء ترميز SVG كامل — وضع زخرفي (decorative) الافتراضي
const svgDecorative = renderSparklineMarkup([3, 5, 4, 7, 6], ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو'], {
    valueLabel: 'متوسط الإطارات', formatValue: v => v.toFixed(1)
});
assert('يحوي aria-hidden في الوضع الزخرفي', svgDecorative.includes('aria-hidden="true"'));
assert('لا يحوي role="img" في الوضع الزخرفي', !svgDecorative.includes('role="img"'));
assert('يحوي non-scaling-stroke على المسار', svgDecorative.includes('vector-effect="non-scaling-stroke"'));
assert('يحوي جدول sr-only حتى في الوضع الزخرفي', svgDecorative.includes('class="sr-only"'));
assert('جدول sr-only يحوي شهر يناير', svgDecorative.includes('يناير'));
assert('viewBox بالنسبة الثابتة 100×40', svgDecorative.includes('viewBox="0 0 100 40"'));

// 4) الوضع غير الزخرفي: role=img + title/desc مرتبطان عبر aria-labelledby
const svgAccessible = renderSparklineMarkup([10, 20, 15], ['يناير', 'فبراير', 'مارس'], {
    decorative: false, title: 'اتجاه صاعد', description: 'ارتفاع بنسبة 50% خلال 3 أشهر', id: 'test123'
});
assert('role="img" في الوضع غير الزخرفي', svgAccessible.includes('role="img"'));
assert('aria-labelledby يشير لعنوان ووصف', svgAccessible.includes('aria-labelledby="test123-title test123-desc"'));
assert('عنصر title موجود بالنص الصحيح', svgAccessible.includes('<title id="test123-title">اتجاه صاعد</title>'));

// 5) الهروب من الحروف الخاصة (XSS / كسر HTML) في التسميات
const svgEscaped = renderSparklineMarkup([1, 2], ['<script>a</script>', 'فبراير'], {});
assert('تهريب الحروف الخاصة في تسميات الأشهر', !svgEscaped.includes('<script>'));

// 6) أقل من نقطتين → سلسلة فارغة (لا رسم بلا معنى)
assert('أقل من نقطتين يُرجع نصاً فارغاً', renderSparklineMarkup([5], ['يناير'], {}) === '');

console.log(failures === 0 ? '\n🎉 كل الاختبارات نجحت' : `\n💥 عدد الاختبارات الفاشلة: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
