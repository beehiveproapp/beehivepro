import { buildTrendBadgeMarkup } from '../src/charts/trend-badges.js';

let failures = 0;
function assert(label, cond) {
    if (!cond) { failures++; console.error(`❌ ${label}`); } else { console.log(`✅ ${label}`); }
}

// 1) avgFrames (higher-better) ترتفع → أخضر (good) + سهم أعلى
const up1 = buildTrendBadgeMarkup('avgFrames', { kind: 'pct', pct: 15 });
assert('avgFrames +15%: لون good', up1.includes('kpi-trend good'));
assert('avgFrames +15%: سهم للأعلى', up1.includes('fa-arrow-up'));
assert('avgFrames +15%: نص النسبة الصحيح', up1.includes('+15% عن الشهر الماضي'));

// 2) weakPct (lower-better) ترتفع → **أحمر رغم كونها "ارتفاعاً"** + سهم أعلى (الاتجاه الرياضي لا يتغير)
const up2 = buildTrendBadgeMarkup('weakPct', { kind: 'points', delta: 50 });
assert('weakPct +50 نقطة: لون bad رغم الارتفاع (لأن الأكثر ضعفاً أمر سلبي)', up2.includes('kpi-trend bad'));
assert('weakPct +50 نقطة: السهم يبقى للأعلى (الاتجاه الرياضي الفعلي)', up2.includes('fa-arrow-up'));
assert('weakPct +50 نقطة: نص "نقطة" وليس "%"', up2.includes('+50 نقطة عن الشهر الماضي'));

// 3) weakPct تنخفض → أخضر (تحسّن فعلي) + سهم أسفل
const down2 = buildTrendBadgeMarkup('weakPct', { kind: 'points', delta: -50 });
assert('weakPct -50 نقطة: لون good (تحسّن)', down2.includes('kpi-trend good'));
assert('weakPct -50 نقطة: سهم للأسفل', down2.includes('fa-arrow-down'));

// 4) total ينتقل من صفر (new) → دوماً "أعلى" وأخضر لأنه higher-better
const brandNew = buildTrendBadgeMarkup('total', { kind: 'new', delta: 5 });
assert('total بيانات جديدة: لون good', brandNew.includes('kpi-trend good'));
assert('total بيانات جديدة: يذكر الوحدة "خلية"', brandNew.includes('خلية'));
assert('total بيانات جديدة: لا يعرض نسبة مئوية وهمية', !brandNew.includes('%'));

// 5) فرق ضئيل جداً (أقل من العتبة) → مستقر بصرف النظر عن القطبية
const tiny = buildTrendBadgeMarkup('queenIssuePct', { kind: 'points', delta: 0.2 });
assert('فرق ضئيل: لون flat', tiny.includes('kpi-trend flat'));
assert('فرق ضئيل: سهم مستقر (fa-minus)', tiny.includes('fa-minus'));
assert('فرق ضئيل: نص "مستقر"', tiny.includes('مستقر عن الشهر الماضي'));

// 6) flat صريح من computeRatioChange (سابق=حالي=صفر)
const explicitFlat = buildTrendBadgeMarkup('total', { kind: 'flat', pct: 0 });
assert('flat صريح: لون flat ونص مستقر', explicitFlat.includes('kpi-trend flat') && explicitFlat.includes('مستقر'));

console.log(failures === 0 ? '\n🎉 كل الاختبارات نجحت' : `\n💥 عدد الاختبارات الفاشلة: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
