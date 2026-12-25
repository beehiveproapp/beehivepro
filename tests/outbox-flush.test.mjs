import test from 'node:test';
import assert from 'node:assert/strict';
import { flushOps } from '../src/services/outbox-flush.js';

const never = () => new Promise(() => {});
const tick = () => new Promise((r) => setTimeout(r, 10));

test('العمليات المؤكدة تُزال من الصندوق', async () => {
    const acked = [];
    const ops = [{ docId: 'a' }, { docId: 'b' }, { docId: 'c' }];
    const started = await flushOps({ ops, send: () => Promise.resolve(), ack: (op) => acked.push(op.docId) });
    await tick();
    assert.equal(started, 3);
    assert.deepEqual(acked.sort(), ['a', 'b', 'c']);
});

test('العملية التي لم يصل تأكيدها تبقى في الصندوق ولا تُوقف الباقي', async () => {
    const acked = [];
    const ops = [{ docId: 'ok' }, { docId: 'hung' }, { docId: 'ok2' }];
    const send = (op) => (op.docId === 'hung' ? never() : Promise.resolve());
    await flushOps({ ops, send, ack: (op) => acked.push(op.docId), waitMs: 40 });
    await tick();
    assert.deepEqual(acked.sort(), ['ok', 'ok2']);   // hung لم تُزَل
});

test('الرفض المؤقت (شبكة) يُبقي العملية، والرفض بالصلاحيات يُسقطها', async () => {
    const acked = [];
    const ops = [{ docId: 'net' }, { docId: 'denied' }];
    const send = (op) => Promise.reject(op.docId === 'denied' ? Object.assign(new Error('x'), { code: 'permission-denied' }) : Object.assign(new Error('y'), { code: 'unavailable' }));
    await flushOps({ ops, send, ack: (op) => acked.push(op.docId) });
    await tick();
    assert.deepEqual(acked, ['denied']);
});

test('خطأ متزامن في send لا يكسر الإرسال', async () => {
    const acked = [];
    const ops = [{ docId: 'boom' }, { docId: 'fine' }];
    const send = (op) => { if (op.docId === 'boom') throw new Error('sync boom'); return Promise.resolve(); };
    const origWarn = console.warn; console.warn = () => {};
    try { await flushOps({ ops, send, ack: (op) => acked.push(op.docId) }); } finally { console.warn = origWarn; }
    await tick();
    assert.deepEqual(acked, ['fine']);
});
