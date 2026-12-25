import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifyError, ERROR_MESSAGES } from '../src/core/error-kind.js';

test('أخطاء الرسم لا تُزعج المستخدم', () => {
    assert.equal(classifyError(new Error("Canvas is already in use. Chart with ID '3' must be destroyed")), 'visual');
    assert.equal(classifyError(new Error('ResizeObserver loop completed')), 'visual');
    assert.equal(classifyError(new Error('"bar" is not a registered controller.')), 'visual');
});

test('أخطاء التخزين تُصنَّف بياناتٍ وتنصح بالنسخ الاحتياطي', () => {
    assert.equal(classifyError(Object.assign(new Error('x'), { name: 'QuotaExceededError' })), 'data');
    assert.equal(classifyError(new Error("Failed to execute 'put' on 'IDBObjectStore'")), 'data');
    assert.equal(classifyError(new Error('The transaction has finished.')), 'data');
    assert.match(ERROR_MESSAGES.data, /نسخة احتياطية/);
});

test('أي خطأ آخر برسالة هادئة بلا تخويف ولا ذكر نسخ احتياطي', () => {
    assert.equal(classifyError(new Error('Cannot read properties of undefined')), 'other');
    assert.equal(classifyError('نص خطأ'), 'other');
    assert.equal(classifyError(undefined), 'other');
    assert.ok(!/احتياطية|خطأ غير متوقع/.test(ERROR_MESSAGES.other));
});
