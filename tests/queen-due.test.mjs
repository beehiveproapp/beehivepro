import { test } from 'node:test';
import assert from 'node:assert/strict';
import { queenDueDate, daysSince, QUEEN_STAGES } from '../src/features/queen-due.js';

const now = new Date('2026-12-28T10:00:00');
test('موعد مهمة الملكة من تاريخ الفقدان اليدوي', () => {
    assert.equal(queenDueDate('2026-12-20', 3, now), '2026-12-28');    // فات موعده
    assert.equal(queenDueDate('2026-12-20', 14, now), '2027-01-03');
    assert.equal(queenDueDate('', 3, now), '2026-12-31');              // بلا تاريخ: من اليوم
});

test('مراحل ما بعد فقدان الملكة حسب ترتيب النحال', () => {
    assert.deepEqual(QUEEN_STAGES.map((s) => s.days), [4, 16, 8]);
    assert.equal(daysSince('2026-12-20', now), 8);
    assert.ok(daysSince('2026-12-20', now) > QUEEN_STAGES[0].last);   // فات وقت هدم البيوت
});
