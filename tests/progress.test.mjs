import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queenLoss, organicChange, computeProgress, seasonSummary, buildSiteReport } from '../src/analytics/progress.js';

const DAY = 86400000;
const NOW = Date.UTC(2026, 11, 10);
const at = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const rec = (hiveId, daysAgo, frames, extra = {}) => ({ hiveId, date: at(daysAgo), frames, ...extra });

test('التغطية: من فُحص آخر 14 يوماً (تُهمل سجلات الأتمتة)', () => {
    const hives = [rec(1, 2, 6), rec(2, 20, 5), rec(3, 40, 4)];
    const history = [rec(1, 2, 6), rec(2, 20, 5), rec(3, 40, 4), rec(3, 1, 4, { source: 'automation' })];
    const p = computeProgress(hives, history, { now: NOW });
    assert.equal(p.inspected, 1);
    assert.equal(p.coveragePct, 33);
    assert.deepEqual(p.stale, [3]);                      // 40 يوماً > 21، وسجل الأتمتة لا يُحسب فحصاً
});

test('النمو يستبعد الإجراءات المقصودة ونقل الدعم', () => {
    const h1 = [rec(1, 40, 5), rec(1, 20, 6)];                                         // نمت +1
    const h2 = [rec(2, 40, 8), rec(2, 20, 7, { transferPartner: 3, transferDelta: -1, transferRole: 'donor' })];   // نقل دعم: ليس تراجعاً
    const h3 = [rec(3, 40, 6), rec(3, 20, 7, { source: 'automation' })];               // إضافة إطار بإجراء: ليس نمواً
    const h4 = [rec(4, 40, 7), rec(4, 20, 5)];                                         // تراجعت
    const history = [...h1, ...h2, ...h3, ...h4];
    const latest = [h1[1], h2[1], h3[1], h4[1]];
    const p = computeProgress(latest, history, { now: NOW });
    assert.equal(p.grew, 1);
    assert.equal(p.fell, 1);
    assert.equal(p.held, 2);
    assert.equal(organicChange([rec(9, 5, 5)], NOW - 30 * DAY), null);                   // لا مقارنة ممكنة
});

test('عدد الفحوص هذا الشهر مقابل السابق', () => {
    const d = new Date(NOW); d.setDate(1);
    const firstOfMonthAgo = Math.round((NOW - d.getTime()) / DAY);
    const history = [rec(1, 0, 6), rec(1, Math.max(0, firstOfMonthAgo - 1), 6), rec(1, firstOfMonthAgo + 5, 6), rec(1, firstOfMonthAgo + 6, 6, { source: 'automation' })];
    const p = computeProgress([history[0]], history, { now: NOW });
    assert.ok(p.inspectionsThisMonth >= 1);
    assert.equal(p.inspectionsPrevMonth, 1);                                                // الأتمتة لا تُحسب
});

test('ملخص الموسم: الأقوى والأكثر نمواً وسنوات الملكات', () => {
    const latest = [rec(1, 1, 10, { queenYear: 2025 }), rec(2, 1, 9, { queenYear: 2025 }), rec(3, 1, 4, { queenYear: 2023 }), rec(4, 1, 5, { queenYear: 2023 })];
    const history = [rec(1, 60, 7), ...latest];
    const s = seasonSummary(latest, history, { now: NOW });
    assert.deepEqual(s.strongest.map((x) => x.hiveId), [1, 2, 4]);
    assert.deepEqual(s.growth.map((x) => x.hiveId), [1]);
    assert.deepEqual(s.queenYears.map((q) => [q.year, q.avg]), [[2023, 4.5], [2025, 9.5]]);
    const single = seasonSummary([rec(1, 1, 8, { queenYear: 2025 }), rec(2, 1, 6, { queenYear: 2025 })], [], { now: NOW });
    assert.deepEqual(single.queenYears, []);                                                // مجموعة واحدة: لا مقارنة
});

test('تقرير المنحل: أرقام صحيحة، بلا ذكر للمخزون، وبلا نقص في الأقسام', () => {
    const latest = [
        { hiveId: 1, frames: 9, queenStatus: 'ملكة', honeyFrames: 4 },
        { hiveId: 2, frames: 2, queenStatus: 'بدون ملكة', pollenFrames: 2 },
        { hiveId: 3, frames: 7, queenStatus: 'ملكة' }
    ];
    const progress = { ages: [{ days: 0, label: 'اليوم', ids: [1, 3] }, { days: 25, label: 'منذ 25 يوماً', ids: [2] }] };
    const text = buildSiteReport({ siteName: 'المنحل الشرقي', latestHives: latest, progress, now: new Date(NOW) });
    assert.match(text, /المنحل الشرقي/);
    assert.match(text, /الخلايا: 3 \| متوسط الإطارات: 6/);
    assert.match(text, /قوية \(7 إطارات فأكثر\): 2/);
    assert.match(text, /الضعيفة: 2/);
    assert.match(text, /تحتاج ملكة أو متابعة: 2/);
    assert.ok(!text.includes('آخر فحص'));
    assert.match(text, /الخلايا القوية: 1 \(9\)، 3 \(7\)\n/);
    assert.ok(!/عسل|كرس/.test(text));
});

test('تقرير المنحل: الخلايا القوية تطابق العدد ولو زادت على 3', () => {
    const latest = [59, 51, 13, 70].map((hiveId, i) => ({ hiveId, frames: [8, 7, 6, 6][i] }));
    const text = buildSiteReport({ latestHives: latest, strong: 6 });
    assert.match(text, /الخلايا القوية: 59 \(8\)، 51 \(7\)، 13 \(6\)، 70 \(6\)/);
});

test('آخر فحص: عدد الأيام الفعلي لكل خلية', () => {
    const at = (d) => new Date(NOW - d * 86400000).toISOString();
    const p = computeProgress([{ hiveId: 1 }, { hiveId: 2 }, { hiveId: 3 }], [{ hiveId: 1, date: at(0) }, { hiveId: 2, date: at(5) }], { now: NOW });
    assert.deepEqual(p.ages.map((g) => [g.label, g.ids]), [['اليوم', [1]], ['منذ 5 أيام', [2]], ['لم تُفحص بعد', [3]]]);
});

test('فقدان الملكة: من أول فحص في السلسلة الحالية، والتاريخ اليدوي يغلبه', () => {
    const at = (d, queenStatus, extra) => ({ date: new Date(NOW - d * 86400000).toISOString(), queenStatus, ...extra });
    const recs = [at(60, 'بدون ملكة'), at(40, 'ملكة'), at(24, 'بدون ملكة'), at(3, 'مكذبة')];
    assert.equal(queenLoss(recs, NOW).days, 24);
    assert.equal(queenLoss(recs, NOW).status, 'مكذبة');
    const manual = new Date(NOW - 30 * 86400000).toISOString().slice(0, 10);
    assert.equal(queenLoss([...recs, at(0, 'مكذبة', { queenLostDate: manual })], NOW).days, 30);
    assert.equal(queenLoss([at(5, 'ملكة')], NOW), null);
});
