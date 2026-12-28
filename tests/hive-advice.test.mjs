import {
    isSidrSeason, isSeasonalDrop, detectSeasonalShrink, hasRecentSqueeze,
    growthOverWindow, findStalledStrongHives
} from '../src/analytics/hive-advice.js';

let failures = 0;
function check(label, actual, expected) {
    const pass = JSON.stringify(actual) === JSON.stringify(expected);
    if (!pass) { failures++; console.error(`❌ ${label}\n   متوقع: ${JSON.stringify(expected)}\n   فعلي:  ${JSON.stringify(actual)}`); }
    else console.log(`✅ ${label}`);
}

const d = (s) => new Date(s + 'T12:00:00Z');
const rec = (hiveId, date, frames, extra = {}) => ({ hiveId, date: d(date).toISOString(), frames, ...extra });

// ---- موسم السدر ----
check('أكتوبر ضمن السدر', isSidrSeason(d('2026-10-01')), true);
check('ديسمبر ضمن السدر', isSidrSeason(d('2026-12-31')), true);
check('سبتمبر خارج السدر', isSidrSeason(d('2026-09-30')), false);
check('يناير خارج السدر', isSidrSeason(d('2027-01-05')), false);

// ---- قاعدة التراجع ----
check('8→4 تراجع موسمي', isSeasonalDrop(8, 4), true);
check('8→3 (أو أقل) تراجع موسمي', isSeasonalDrop(8, 3), true);
check('5→3 تراجع موسمي', isSeasonalDrop(5, 3), true);
check('5→2 (أو أقل) تراجع موسمي', isSeasonalDrop(5, 2), true);
check('8→5 ليس تراجعاً موسمياً', isSeasonalDrop(8, 5), false);
check('5→4 ليس تراجعاً موسمياً', isSeasonalDrop(5, 4), false);
check('4→2 لا يُعدّ (القمة أقل من 5)', isSeasonalDrop(4, 2), false);

// ---- الكشف مع التاريخ ----
const now = d('2026-11-12');
check('8→4 في نوفمبر ⇒ انكماش', detectSeasonalShrink([rec(1, '2026-10-20', 8), rec(1, '2026-11-10', 4)], now), { from: 8, to: 4 });
check('5→3 في نوفمبر ⇒ انكماش', detectSeasonalShrink([rec(1, '2026-10-25', 5), rec(1, '2026-11-10', 3)], now), { from: 5, to: 3 });
check('نفس التراجع في مارس ⇒ ليس موسمياً', detectSeasonalShrink([rec(1, '2026-02-20', 8), rec(1, '2026-03-10', 4)], d('2026-03-12')), null);
check('فحص قديم (> 45 يوماً) لا يُحكم عليه', detectSeasonalShrink([rec(1, '2026-08-01', 8), rec(1, '2026-09-20', 4)], now), null);
check('قمة خارج نافذة 45 يوماً لا تُحتسب', detectSeasonalShrink([rec(1, '2026-08-20', 8), rec(1, '2026-11-10', 4)], now), null);
check('نقل حضنة مقصود (مانحة 6→5) ليس انكماشاً', detectSeasonalShrink([rec(1, '2026-11-01', 6), rec(1, '2026-11-10', 5, { transferDelta: -1 })], now), null);
check('سجل واحد فقط ⇒ لا حكم', detectSeasonalShrink([rec(1, '2026-11-10', 3)], now), null);

// ---- الضغط الموثّق ----
const sq = rec(1, '2026-11-05', 4, { source: 'automation', autoTag: 'squeeze' });
check('ضغط موثّق قبل 7 أيام ⇒ نعم', hasRecentSqueeze([sq], now), true);
check('ضغط قبل 20 يوماً ⇒ لا', hasRecentSqueeze([rec(1, '2026-10-20', 4, { source: 'automation', autoTag: 'squeeze' })], now), false);
check('توثيق آخر (balance) ليس ضغطاً', hasRecentSqueeze([rec(1, '2026-11-05', 4, { source: 'automation', autoTag: 'balance' })], now), false);

// ---- النمو والركود (موسم التوسعة) ----
const spring = d('2026-04-15');
const grow = (id, a, b) => [rec(id, '2026-03-20', a), rec(id, '2026-04-12', b)];
check('نمو 6→8 = +2', growthOverWindow(grow(1, 6, 8), spring), 2);
check('قراءتان بينهما أقل من أسبوع ⇒ null', growthOverWindow([rec(1, '2026-04-10', 6), rec(1, '2026-04-12', 8)], spring), null);
check('النقل المقصود لا يُحتسب نمواً', growthOverWindow([rec(1, '2026-03-20', 7), rec(1, '2026-04-12', 8, { transferDelta: 1 })], spring), 0);

const hv = (id, f) => ({ hiveId: id, frames: f });
const hist = new Map([
    [1, grow(1, 8, 8)],   // قوية متوقفة
    [2, grow(2, 4, 6)],   // نمت +2
    [3, grow(3, 3, 5)],   // نمت +2
]);
check('قوية متوقفة بينما غيرها نما ⇒ تنبيه', findStalledStrongHives({ hives: [hv(1, 8), hv(2, 6), hv(3, 5)], historyByHive: hist, strongThreshold: 7, now: spring }),
    [{ hiveId: 1, frames: 8, growth: 0, peerAvg: 2 }]);

const hist2 = new Map([[1, grow(1, 8, 8)], [2, grow(2, 6, 6)], [3, grow(3, 5, 5)]]);
check('الكل متوقف ⇒ لا تنبيه (ليس ركوداً نسبياً)', findStalledStrongHives({ hives: [hv(1, 8), hv(2, 6), hv(3, 5)], historyByHive: hist2, strongThreshold: 7, now: spring }), []);

const hist3 = new Map([[1, grow(1, 6, 8)], [2, grow(2, 4, 6)]]);
check('القوية نامية ⇒ لا تنبيه', findStalledStrongHives({ hives: [hv(1, 8), hv(2, 6)], historyByHive: hist3, strongThreshold: 7, now: spring }), []);

check('خلية وحيدة بلا مقارنة ⇒ لا تنبيه', findStalledStrongHives({ hives: [hv(1, 8)], historyByHive: new Map([[1, grow(1, 8, 8)]]), strongThreshold: 7, now: spring }), []);

check('الضعيفة المتوقفة لا تُنبَّه (القوية فقط)', findStalledStrongHives({ hives: [hv(1, 3), hv(2, 6)], historyByHive: new Map([[1, grow(1, 3, 3)], [2, grow(2, 4, 6)]]), strongThreshold: 7, now: spring }), []);

if (failures) { console.error(`\n${failures} اختبار فشل`); process.exit(1); }
console.log('\nكل الاختبارات نجحت');
