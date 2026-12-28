'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { notifyOtherDevices } = require('../lib/notify');

function fakeDb({ subs, lastPushAt }) {
  const deleted = [];
  const docs = subs.map((s, i) => ({ data: () => s, ref: { delete: async () => deleted.push(i) } }));
  let throttle = lastPushAt == null ? null : { lastPushAt };
  return {
    deleted,
    getThrottle: () => throttle,
    collection: () => ({ where: () => ({ get: async () => ({ docs }) }) }),
    doc: () => ({}),
    runTransaction: async (fn) => fn({
      get: async () => ({ exists: !!throttle, data: () => throttle }),
      set: (_ref, v) => { throttle = Object.assign({}, throttle, v); },
    }),
  };
}
const sub = (deviceId) => ({ deviceId, endpoint: 'https://push/' + deviceId, keys: { p256dh: 'a', auth: 'b' }, kind: 'push-subscription' });
const quiet = { error() {} };

test('لا يُشعر الجهاز الذي أجرى التعديل ويُشعر الباقي', async () => {
  const sent = [];
  const webpush = { sendNotification: async (s) => { sent.push(s.endpoint); } };
  const r = await notifyOtherDevices({ db: fakeDb({ subs: [sub('A'), sub('B'), sub('C')] }), webpush, uid: 'u', writerDeviceId: 'A', now: 1e9 });
  assert.deepStrictEqual(sent.sort(), ['https://push/B', 'https://push/C']);
  assert.strictEqual(r.sent, 2);
});

test('لا شيء يُرسل إن كان الجهاز الوحيد هو من كتب', async () => {
  const webpush = { sendNotification: async () => { throw new Error('should not send'); } };
  const db = fakeDb({ subs: [sub('A')] });
  const r = await notifyOtherDevices({ db, webpush, uid: 'u', writerDeviceId: 'A', now: 1e9 });
  assert.strictEqual(r.sent, 0);
  assert.strictEqual(db.getThrottle(), null);   // ولا يستهلك حدّ الدقيقة
});

test('حدّ إشعار واحد في الدقيقة', async () => {
  let n = 0;
  const webpush = { sendNotification: async () => { n++; } };
  const db = fakeDb({ subs: [sub('B')] });
  await notifyOtherDevices({ db, webpush, uid: 'u', writerDeviceId: 'A', now: 1_000_000 });
  const second = await notifyOtherDevices({ db, webpush, uid: 'u', writerDeviceId: 'A', now: 1_000_000 + 30_000 });
  const third = await notifyOtherDevices({ db, webpush, uid: 'u', writerDeviceId: 'A', now: 1_000_000 + 61_000 });
  assert.strictEqual(second.throttled, true);
  assert.strictEqual(n, 2);
  assert.strictEqual(third.sent, 1);
});

test('يحذف الاشتراك المنتهي (410) ولا يتوقف عند خطأ جهاز آخر', async () => {
  const webpush = { sendNotification: async (s) => {
    if (s.endpoint.endsWith('B')) { const e = new Error('gone'); e.statusCode = 410; throw e; }
    if (s.endpoint.endsWith('C')) { const e = new Error('boom'); e.statusCode = 500; throw e; }
  } };
  const db = fakeDb({ subs: [sub('B'), sub('C'), sub('D')] });
  const r = await notifyOtherDevices({ db, webpush, uid: 'u', writerDeviceId: 'A', now: 1e9, log: quiet });
  assert.deepStrictEqual(db.deleted, [0]);
  assert.strictEqual(r.sent, 1);
});

test('يتجاهل مستندات اشتراك ناقصة', async () => {
  const webpush = { sendNotification: async () => { throw new Error('no'); } };
  const r = await notifyOtherDevices({ db: fakeDb({ subs: [{ deviceId: 'B', kind: 'push-subscription' }] }), webpush, uid: 'u', writerDeviceId: 'A', now: 1e9 });
  assert.strictEqual(r.targets, 0);
});
