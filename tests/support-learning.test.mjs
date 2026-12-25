import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
    REFILL, netFrameChange, normalizeChoices, buildHiveProfiles,
    rankDonors, rankReceivers, suggestChoices, describePair, isDonorRisky
} from '../src/analytics/support-learning.js';

const rec = (date, frames, extra = {}) => ({ date, frames, ...extra });
const byHive = (obj) => new Map(Object.entries(obj).map(([k, v]) => [Number(k), v]));

test('صافي الإطارات يتبع اختياراتك', () => {
    assert.deepEqual(netFrameChange({ refill: REFILL.NONE, pulled: 0 }), { donor: -1, receiver: 1 });
    assert.deepEqual(netFrameChange({ refill: REFILL.FOUNDATION, pulled: 0 }), { donor: 0, receiver: 1 });
    assert.deepEqual(netFrameChange({ refill: REFILL.FROM_RECEIVER, pulled: 1 }), { donor: 0, receiver: 0 });
    assert.deepEqual(netFrameChange({ refill: REFILL.NONE, pulled: 1 }), { donor: -1, receiver: 0 });
});

test('التعويض بإطار من المستلمة يفرض أنه سُحب منها إطار', () => {
    assert.deepEqual(normalizeChoices({ refill: REFILL.FROM_RECEIVER, pulled: 0 }), { refill: REFILL.FROM_RECEIVER, pulled: 1 });
    assert.deepEqual(normalizeChoices({ refill: 'غير معروف' }), { refill: REFILL.NONE, pulled: 0 });
});

test('المانحة: تتعلم العادة الغالبة ونسبة التحمّل', () => {
    const h = byHive({
        1: [
            rec('2026-01-01', 9),
            rec('2026-01-10', 8, { transferPartner: 2, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.FOUNDATION }),
            rec('2026-01-20', 9),
            rec('2026-02-01', 8, { transferPartner: 3, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.FOUNDATION }),
            rec('2026-02-10', 9),
            rec('2026-03-01', 8, { transferPartner: 2, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.NONE }),
            rec('2026-03-10', 6)               // تراجعت بعد السحب
        ]
    });
    const p = buildHiveProfiles(h).get(1).asDonor;
    assert.equal(p.count, 3);
    assert.equal(p.preferredRefill, REFILL.FOUNDATION);
    assert.equal(p.preferredCount, 2);
    assert.equal(p.followUps, 3);
    assert.equal(p.held, 2);
    assert.ok(Math.abs(p.heldRate - 2 / 3) < 1e-9);
});

test('المستلمة: عادة السحب ونسبة الاستجابة', () => {
    const h = byHive({
        2: [
            rec('2026-01-01', 2),
            rec('2026-01-10', 3, { transferPartner: 1, transferDelta: 1, transferRole: 'receiver', transferRefill: REFILL.NONE, transferPulled: 0 }),
            rec('2026-01-20', 5),              // نمت
            rec('2026-02-01', 3, { transferPartner: 1, transferDelta: 1, transferRole: 'receiver', transferRefill: REFILL.NONE, transferPulled: 0 }),
            rec('2026-02-10', 2)               // لم تستجب (ما زالت ضعيفة وتراجعت)
        ]
    });
    const p = buildHiveProfiles(h, { weak: 3 }).get(2).asReceiver;
    assert.equal(p.count, 2);
    assert.equal(p.preferredPulled, 0);
    assert.equal(p.responseRate, 0.5);
});

test('السجلات القديمة بلا حقول الدور تُقرأ من إشارة transferDelta', () => {
    const h = byHive({
        5: [rec('2026-01-01', 9), rec('2026-01-05', 8, { transferPartner: 6, transferDelta: -1 }), rec('2026-01-15', 8)],
        6: [rec('2026-01-01', 2), rec('2026-01-05', 3, { transferPartner: 5, transferDelta: 1 }), rec('2026-01-15', 4)]
    });
    const prof = buildHiveProfiles(h);
    assert.equal(prof.get(5).asDonor.count, 1);
    assert.equal(prof.get(5).asDonor.preferredRefill, REFILL.NONE);
    assert.equal(prof.get(6).asReceiver.count, 1);
    assert.equal(prof.get(6).asReceiver.responded, 1);
});

test('الترتيب والاقتراح والوصف من الخبرة', () => {
    const h = byHive({
        1: [rec('2026-01-05', 8, { transferPartner: 9, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.FOUNDATION }), rec('2026-01-20', 9)],
        2: [rec('2026-01-05', 8, { transferPartner: 9, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.NONE }), rec('2026-01-20', 6)]
    });
    const profiles = buildHiveProfiles(h);
    const frames = new Map([[1, 8], [2, 8], [9, 2]]);
    assert.deepEqual(rankDonors([2, 1], frames, profiles), [1, 2]);         // التعادل بالإطارات: الأكثر تحمّلاً أولاً
    assert.deepEqual(rankReceivers([9], frames, profiles), [9]);
    assert.equal(suggestChoices(1, 9, profiles).refill, REFILL.FOUNDATION);
    assert.equal(suggestChoices(7, 9, profiles).refill, REFILL.NONE);       // لا خبرة: الافتراضي القديم
    assert.ok(describePair(1, 9, profiles).includes('خلية 1'));
    assert.equal(describePair(7, 8, profiles), '');
    assert.equal(isDonorRisky(profiles.get(2)), false);                     // عينة واحدة لا تكفي للحكم
});

test('العملية المستبعدة لا تدخل الخبرة لكنها تظهر في القائمة', async () => {
    const { listTransferEvents } = await import('../src/analytics/support-learning.js');
    const records = [
        rec('2026-01-01', 9),
        rec('2026-01-05', 8, { recordId: 11, transferPartner: 2, transferDelta: -1, transferRole: 'donor', transferRefill: REFILL.FOUNDATION, transferIgnore: true }),
        rec('2026-01-20', 9)
    ];
    assert.equal(buildHiveProfiles(new Map([[1, records]])).has(1), false);
    const events = listTransferEvents(records);
    assert.equal(events.length, 1);
    assert.equal(events[0].ignored, true);
    assert.equal(events[0].recordId, 11);
});
