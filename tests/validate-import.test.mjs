import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateImport } from '../src/services/validate-import.js';

const good = () => ({
    sites: [{ id: 's1', name: 'منحل "الوادي"' }],
    hives: [{ siteId: 's1', hiveId: 3, frames: 5, date: '2026-12-01T00:00:00Z', notes: 'إطارات < 4 "ضعيفة"' }],
    tasks: [{ siteId: 's1', text: 'فحص' }],
    settings: [{ key: 'theme', value: 'dark' }]
});

test('يقبل نسخة سليمة', () => assert.doesNotThrow(() => validateImport(good())));

test('يرفض الملف الخبيث أو التالف', () => {
    const bad = [
        (d) => { d.hives[0].hiveId = '7"><img src=x>'; },
        (d) => { d.hives[0].frames = '<img src=x>'; },
        (d) => { d.sites.push({ id: 's2' }); },
        (d) => { d.hives.push(null); },
        (d) => { d.settings.push({ value: 1 }); }
    ];
    for (const spoil of bad) {
        const d = good(); spoil(d);
        assert.throws(() => validateImport(d));
    }
});
