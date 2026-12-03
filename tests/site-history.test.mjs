import {
    computeSiteHistory,
    computeRatioChange,
    computePointDelta,
    SPARKLINE_WINDOW_MONTHS
} from '../src/analytics/site-history.js';

function rec(hiveId, dateStr, frames, queenStatus) {
    return { hiveId, siteId: 's1', date: new Date(dateStr).toISOString(), frames, queenStatus };
}

let failures = 0;
function check(label, actual, expected) {
    const pass = JSON.stringify(actual) === JSON.stringify(expected);
    if (!pass) {
        failures++;
        console.error(`❌ ${label}\n   متوقع: ${JSON.stringify(expected)}\n   فعلي:  ${JSON.stringify(actual)}`);
    } else {
        console.log(`✅ ${label}`);
    }
}
function checkClose(label, actual, expected, eps = 0.001) {
    const pass = Math.abs(actual - expected) < eps;
    if (!pass) { failures++; console.error(`❌ ${label} — متوقع ${expected}، فعلي ${actual}`); }
    else console.log(`✅ ${label}`);
}

// --- 1) موقع فارغ تماماً ---
check('موقع بلا أي سجل → status=empty', computeSiteHistory([]).status, 'empty');

// --- 2) بيانات جزئية (شهر واحد فقط) ---
const partial = computeSiteHistory([rec(1, '2026-01-10', 5, 'ملكة')], { now: new Date('2026-01-20') });
check('شهر واحد فقط → status=partial', partial.status, 'partial');

// --- 3) السيناريو الكامل: فجوات + خلية جديدة تنضم لاحقاً + تغيّر حالة الملكة ---
const records = [
    rec(1, '2026-01-05', 5, 'ملكة'),
    rec(1, '2026-03-10', 7, 'ملكة'),   // فجوة فبراير تُملأ بـ LOCF من يناير
    rec(2, '2026-05-01', 8, 'ملكة'),   // خلية جديدة تنضم في مايو (غير موجودة قبل ذلك)
    rec(1, '2026-06-15', 3, 'بدون ملكة'),
    rec(2, '2026-06-20', 8, 'ملكة'),
];
const result = computeSiteHistory(records, { now: new Date('2026-06-25') });
check('حالة الجاهزية', result.status, 'ready');
check('عدد الأشهر = 6 (يناير..يونيو)', result.months, ['2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06']);

check('total عبر الأشهر (LOCF يمنع القيم الفارغة، والخلية الجديدة لا تُحتسب قبل انضمامها)',
    result.metrics.total.values, [1, 1, 1, 1, 2, 2]);

checkClose('avgFrames يناير', result.metrics.avgFrames.values[0], 5);
checkClose('avgFrames فبراير (LOCF من يناير، وليس صفراً أو فارغاً)', result.metrics.avgFrames.values[1], 5);
checkClose('avgFrames مارس', result.metrics.avgFrames.values[2], 7);
checkClose('avgFrames مايو (متوسط خليتين: 7 و 8)', result.metrics.avgFrames.values[4], 7.5);
checkClose('avgFrames يونيو (متوسط 3 و 8)', result.metrics.avgFrames.values[5], 5.5);

check('strongPct (>6 إطارات) عبر الأشهر', result.metrics.strongPct.values, [0, 0, 100, 100, 100, 50]);
check('weakPct (<4 إطارات) عبر الأشهر', result.metrics.weakPct.values, [0, 0, 0, 0, 0, 50]);
check('queenIssuePct عبر الأشهر', result.metrics.queenIssuePct.values, [0, 0, 0, 0, 0, 50]);

// --- 4) التغيّر بين آخر شهرين (مايو=سابق، يونيو=حالي) ---
check('تغيّر total (2→2 قياسي وليس صفرياً) = 0%', result.metrics.total.change, { kind: 'pct', pct: 0 });
checkClose('تغيّر avgFrames % ((5.5-7.5)/7.5*100)', result.metrics.avgFrames.change.pct, ((5.5 - 7.5) / 7.5) * 100);
check('تغيّر strongPct بالنقاط المئوية (100→50)', result.metrics.strongPct.change, { kind: 'points', delta: -50 });
check('تغيّر weakPct بالنقاط المئوية (0→50)', result.metrics.weakPct.change, { kind: 'points', delta: 50 });
check('تغيّر queenIssuePct بالنقاط المئوية (0→50)', result.metrics.queenIssuePct.change, { kind: 'points', delta: 50 });

// --- 5) دوال حراسة القسمة على صفر بمعزل ---
check('computeRatioChange(0,0) → مستقر 0%', computeRatioChange(0, 0), { kind: 'flat', pct: 0 });
check('computeRatioChange(0,5) → إخفاء % وإظهار الفارق المطلق', computeRatioChange(0, 5), { kind: 'new', delta: 5 });
check('computeRatioChange(10,5) → -50% قياسي', computeRatioChange(10, 5), { kind: 'pct', pct: -50 });
check('computePointDelta(20,35) → +15 نقطة', computePointDelta(20, 35), { kind: 'points', delta: 15 });

// --- 6) نافذة العرض: أكثر من 12 شهراً يجب أن تُقتطع لآخر 12 فقط ---
const longRecords = [];
for (let m = 0; m < 15; m++) {
    const d = new Date(2025, m, 1); // كانون الثاني 2025 + m شهراً (يتدحرج تلقائياً عبر السنة)
    longRecords.push({ hiveId: 1, siteId: 's1', date: d.toISOString(), frames: 5, queenStatus: 'ملكة' });
}
const longResult = computeSiteHistory(longRecords, { now: new Date('2026-03-15') }); // مارس 2026 = الشهر الـ15
check(`نافذة العرض محدودة بـ ${SPARKLINE_WINDOW_MONTHS} شهراً`, longResult.months.length, SPARKLINE_WINDOW_MONTHS);
check('نافذة العرض تبدأ من الشهر الرابع (2025-04) وتنتهي عند 2026-03', 
    [longResult.months[0], longResult.months[longResult.months.length - 1]],
    ['2025-04', '2026-03']);


// --- العتبات المخصصة (من إعدادات المستشار) تغيّر نسبة الضعيفة/القوية في الاتجاهات ---
const thrRecords = ['2026-05-10', '2026-06-10'].flatMap(d => [3, 4, 4, 7].map((frames, i) => ({ hiveId: i + 1, siteId: 's1', date: new Date(d).toISOString(), frames, queenStatus: 'ملكة' })));
const lastOf = (r, k) => r.metrics[k].values[r.metrics[k].values.length - 1];
const thrDefault = computeSiteHistory(thrRecords, { now: new Date('2026-06-25') });
check('افتراضي: ضعيفة ≤3 → خلية واحدة من 4 = 25%', lastOf(thrDefault, 'weakPct'), 25);
check('افتراضي: قوية ≥7 → 25%', lastOf(thrDefault, 'strongPct'), 25);
const thrCustom = computeSiteHistory(thrRecords, { now: new Date('2026-06-25'), thresholds: { weak: 4, strong: 5 } });
check('مخصص: ضعيفة ≤4 → ثلاث خلايا من 4 = 75%', lastOf(thrCustom, 'weakPct'), 75);
check('مخصص: قوية ≥5 → خلية واحدة = 25%', lastOf(thrCustom, 'strongPct'), 25);

console.log(failures === 0 ? '\n🎉 كل الاختبارات نجحت' : `\n💥 عدد الاختبارات الفاشلة: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
