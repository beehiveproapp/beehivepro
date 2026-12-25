import { test } from 'node:test';
import assert from 'node:assert/strict';
import { newRecordKey, withUniqueKey } from '../src/core/record-key.js';

test('المعرّفات أرقام آمنة ولا تتكرر', () => {
    const keys = Array.from({ length: 5000 }, newRecordKey);
    assert.equal(new Set(keys).size, keys.length);
    assert.ok(keys.every(Number.isSafeInteger));
});

test('السجل الجديد يأخذ معرّفاً، والموجود يحتفظ بمعرّفه', () => {
    assert.ok(withUniqueKey('hives', { frames: 6 }).recordId > 1e12);
    assert.ok(withUniqueKey('tasks', {}).id > 1e12);
    assert.equal(withUniqueKey('hives', { recordId: 42 }).recordId, 42);
    assert.deepEqual(withUniqueKey('sites', { name: 'a' }), { name: 'a' });
});
