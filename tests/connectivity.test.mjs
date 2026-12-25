import test from 'node:test';
import assert from 'node:assert/strict';

// المتصفح يقول «متصل» دائماً (حالة Chrome مع واي فاي بلا إنترنت)
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
const { isOnline, probe, onChange, hasChecked } = await import('../src/services/connectivity.js');

const reject = () => Promise.reject(new TypeError('Failed to fetch'));
const hangUntilAborted = (_url, { signal }) => new Promise((_, rej) => signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError'))));

test('قبل أول تجربة: لا نعرف الحالة فعلاً (نتجنب «متصل» تخميناً)', () => {
    assert.equal(hasChecked(), false);
    assert.equal(isOnline(), true);   // التخمين الابتدائي من المتصفح
});

test('المتصفح يقول متصل لكن الطلب يفشل: نعتبره غير متصل ونُبلغ المستمعين', async () => {
    const events = [];
    const off = onChange((v) => events.push(v));
    assert.equal(await probe({ fetchFn: reject }), false);
    assert.equal(isOnline(), false);
    assert.equal(hasChecked(), true);
    assert.deepEqual(events, [false]);
    off();
});

test('عودة الوصول: يتحول إلى متصل ويُبلغ مرة واحدة فقط', async () => {
    const events = [];
    const off = onChange((v) => events.push(v));
    assert.equal(await probe({ fetchFn: () => Promise.resolve({ type: 'opaque' }) }), true);
    assert.equal(await probe({ fetchFn: () => Promise.resolve({ type: 'opaque' }) }), true);   // لا تغيير ثانٍ
    assert.equal(isOnline(), true);
    assert.deepEqual(events, [true]);
    off();
});

test('اتصال معلّق (لا رد): ينتهي بمهلة ويُعتبر غير متصل', async () => {
    const t0 = Date.now();
    assert.equal(await probe({ fetchFn: hangUntilAborted, timeoutMs: 60 }), false);
    assert.ok(Date.now() - t0 < 1000);
    assert.equal(isOnline(), false);
});

test('المتصفح يقول «غير متصل» صراحةً: نصدّقه فوراً بلا طلب', async () => {
    await probe({ fetchFn: () => Promise.resolve({}) });   // نعود لمتصل أولاً
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: false }, configurable: true });
    let called = false;
    assert.equal(await probe({ fetchFn: () => { called = true; return Promise.resolve({}); } }), false);
    assert.equal(called, false);
    assert.equal(isOnline(), false);
    Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });
});

test('طلبات متزامنة تتشارك تجربة واحدة', async () => {
    let calls = 0;
    const fetchFn = async () => { calls++; return {}; };
    await Promise.all([probe({ fetchFn }), probe({ fetchFn }), probe({ fetchFn })]);
    assert.equal(calls, 1);
});
