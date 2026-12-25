import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildDayPlan, taskHiveIds, taskDueMs, walkOrder, buildPlanText } from '../src/analytics/day-plan.js';

const DAY = 86400000;
const NOW = new Date('2026-12-10T09:00:00').getTime();
const at = (d) => new Date(NOW - d * DAY).toISOString();
const rec = (hiveId, daysAgo, frames, extra = {}) => ({ hiveId, date: at(daysAgo), frames, queenStatus: 'ملكة', notes: '', ...extra });
const latest = (history) => { const m = new Map(); history.forEach((r) => m.set(r.hiveId, r)); return [...m.values()]; };

test('التصنيف: الغياب الطويل والرسالة والملكة قبل الخلية المريحة والمفحوصة حديثاً', () => {
    const history = [
        rec(1, 40, 6),                                       // غائبة 40 يوماً
        rec(2, 5, 6, { nextNote: 'افحص الملكة وعدّ الحضنة' }),// رسالة منك
        rec(3, 6, 6, { queenStatus: 'بدون ملكة' }),          // بلا ملكة
        rec(4, 1, 6),                                        // فُحصت أمس
        rec(5, 7, 6)                                         // عادية
    ];
    const plan = buildDayPlan(latest(history), history, [], { now: NOW, count: 3 });
    const ids = plan.picked.map((p) => p.hiveId);
    assert.deepEqual(ids.slice().sort(), [1, 2, 3]);          // الأربعة والخمسة خارج الأولويات الثلاث
    assert.ok(!ids.includes(4));
    assert.equal(plan.rest.count, 2);
    assert.equal(plan.rest.freshCount, 1);
    const p2 = plan.picked.find((p) => p.hiveId === 2);
    assert.ok(p2.reasons[0].startsWith('📌 افحص الملكة'));    // الرسالة أول الأسباب
    assert.ok(plan.picked.find((p) => p.hiveId === 1).reasons.some((r) => r.includes('40 يوماً')));
    assert.ok(plan.picked.find((p) => p.hiveId === 3).reasons.some((r) => r.includes('الملكة')));
});

test('مهمة مستحقة ترفع الخلية، وتُقرأ من الحقل أو من وسوم النص', () => {
    assert.deepEqual(taskHiveIds({ hiveIds: [7, 9] }), [7, 9]);
    assert.deepEqual(taskHiveIds({ text: '🤖 [2026-12-09] [خلية #4] (تغذية): ...' }), [4]);
    assert.deepEqual(taskHiveIds({ text: '[2026-12-09] [خلايا: 3,5, 8] (علاج)' }), [3, 5, 8]);
    assert.equal(taskDueMs({ text: 'x [2026-12-09] y' }), new Date('2026-12-09T00:00:00').getTime());
    const history = [rec(1, 10, 6), rec(2, 10, 6)];
    const tasks = [{ text: '🤖 [2026-12-09] [خلية #2] (علاج): متابعة' }];
    const plan = buildDayPlan(latest(history), history, tasks, { now: NOW, count: 1 });
    assert.equal(plan.picked[0].hiveId, 2);
    assert.ok(plan.picked[0].reasons.some((r) => r.startsWith('مهمة مستحقة')));
});

test('الملاحظات الإيجابية ترفع، والنفي لا يرفع', () => {
    const history = [
        rec(1, 8, 6, { notes: 'ظهرت بيوت ملكية.' }),
        rec(2, 8, 6, { notes: 'لا توجد بيوت ملكية، والطائفة هادئة.' }),
        rec(3, 8, 6, { notes: 'رُصدت فاروا.' })
    ];
    const plan = buildDayPlan(latest(history), history, [], { now: NOW, count: 3 });
    const byId = Object.fromEntries(plan.picked.map((p) => [p.hiveId, p]));
    assert.ok(byId[1].score > byId[2].score);
    assert.ok(byId[3].score > byId[2].score);
    assert.ok(!byId[2].reasons.some((r) => r.includes('بيوت ملكية')));
});

test('سجلات الأتمتة لا تُعدّ فحصاً، لكن رسالتك تبقى فيها', () => {
    const history = [
        rec(1, 30, 6, { nextNote: 'راجع التغذية' }),
        rec(1, 1, 7, { source: 'automation', nextNote: 'راجع التغذية' })   // إجراء سريع بعد الفحص
    ];
    const plan = buildDayPlan(latest(history), history, [], { now: NOW, count: 1 });
    assert.equal(plan.picked[0].daysSince, 30);                            // آخر فحص حقيقي قبل 30 يوماً
    assert.ok(plan.picked[0].reasons[0].includes('راجع التغذية'));
});

test('خلية بلا فحص بشري لم تُفحص بعد، ولا يدخل المخزون في الدرجة', () => {
    const history = [{ hiveId: 9, date: at(2), frames: 6, queenStatus: 'ملكة', source: 'automation', honeyFrames: 0, pollenFrames: 0 }];
    const plan = buildDayPlan(latest(history), history, [], { now: NOW, count: 1 });
    assert.ok(plan.picked[0].reasons.includes('لم تُفحص بعد'));
    const a = buildDayPlan(latest([rec(1, 8, 6, { honeyFrames: 0 })]), [rec(1, 8, 6, { honeyFrames: 0 })], [], { now: NOW });
    const b = buildDayPlan(latest([rec(1, 8, 6, { honeyFrames: 9 })]), [rec(1, 8, 6, { honeyFrames: 9 })], [], { now: NOW });
    assert.equal(a.picked[0].score, b.picked[0].score);
});

test('ترتيب المشي بالأرقام ونص المشاركة', () => {
    const picked = [{ hiveId: 40, reasons: ['ضعيفة (2 إطارات)'] }, { hiveId: 3, reasons: ['📌 راجع الملكة', 'لم تُفحص منذ 30 يوماً'] }];
    assert.deepEqual(walkOrder(picked).map((p) => p.hiveId), [3, 40]);
    const text = buildPlanText(picked, { siteName: 'الشرقي', now: new Date(NOW) });
    assert.ok(text.includes('خطة اليوم — الشرقي'));
    assert.ok(text.indexOf('1) خلية 3') < text.indexOf('2) خلية 40'));
    assert.ok(text.includes('📌 راجع الملكة · لم تُفحص منذ 30 يوماً'));
});
