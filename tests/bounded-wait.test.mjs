import test from 'node:test';
import assert from 'node:assert/strict';
import { waitBounded, runLimited } from '../src/services/bounded-wait.js';

const never = () => new Promise(() => {});

test('waitBounded: بلا إنترنت لا ينتظر أبداً حتى لو لم يصل التأكيد', async () => {
    const t0 = Date.now();
    const result = await waitBounded(never(), { ms: 5000, online: () => false });
    assert.equal(result, false);
    assert.ok(Date.now() - t0 < 200);
});

test('waitBounded: مع إنترنت وتأكيد معلّق ينتظر الحدّ الأقصى فقط ثم يكمل', async () => {
    const t0 = Date.now();
    const result = await waitBounded(never(), { ms: 60, online: () => true });
    assert.equal(result, false);
    const elapsed = Date.now() - t0;
    assert.ok(elapsed >= 50 && elapsed < 500, `elapsed=${elapsed}`);
});

test('waitBounded: يكمل فور وصول التأكيد، ولا يرمي عند فشل الكتابة', async () => {
    assert.equal(await waitBounded(Promise.resolve(), { ms: 5000, online: () => true }), true);
    assert.equal(await waitBounded(Promise.reject(new Error('denied')), { ms: 5000, online: () => true }), true);
});

test('runLimited: ينفّذ كل العناصر بتوازٍ لا يتجاوز الحدّ', async () => {
    let running = 0, peak = 0;
    const seen = [];
    await runLimited([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (n) => {
        running++; peak = Math.max(peak, running);
        await new Promise((r) => setTimeout(r, 10));
        seen.push(n); running--;
    });
    assert.equal(seen.length, 10);
    assert.deepEqual([...seen].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.ok(peak <= 3 && peak > 1, `peak=${peak}`);
});

test('runLimited: قائمة فارغة لا تفعل شيئاً', async () => {
    await runLimited([], 5, () => { throw new Error('should not run'); });
});
