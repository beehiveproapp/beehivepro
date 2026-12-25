import { test } from 'node:test';
import assert from 'node:assert/strict';

let mod = null;
try { mod = await import('../src/core/storage-safety.js'); } catch { /* بيئة بلا DOM */ }

test('نص حالة النسخة الاحتياطية', { skip: !mod }, () => {
    const now = Date.UTC(2026, 11, 10);
    const day = 86400000;
    assert.match(mod.backupStatusText(0, now), /لم تُصدَّر بعد/);
    assert.match(mod.backupStatusText(now - 2 * 3600000, now), /اليوم/);
    assert.match(mod.backupStatusText(now - day, now), /أمس/);
    assert.match(mod.backupStatusText(now - 5 * day, now), /قبل 5 أيام/);
    assert.match(mod.backupStatusText(now - 20 * day, now), /قبل 20 يوماً/);
    assert.equal(mod.daysBetween(now - 3 * day, now), 3);
});
