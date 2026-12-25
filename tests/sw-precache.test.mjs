// يضمن أن تعديل index.html وحده يُنتج رقم إصدار جديد للكاش (لأن الجلب "من الكاش أولاً")
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { injectPrecache } from '../build/sw-precache.js';

function fakeDist(indexHtml) {
    const dir = mkdtempSync(join(tmpdir(), 'dist-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'assets', 'index-abc123.js'), 'x');
    writeFileSync(join(dir, 'index.html'), indexHtml);
    writeFileSync(join(dir, 'service-worker.js'), "const CACHE_NAME = 'v-__BUILD_ID__';\n[ /*__PRECACHE_ASSETS__*/ ]");
    return dir;
}
const quiet = { warn() {}, info() {} };

test('تعديل index.html وحده يغيّر رقم إصدار الكاش', () => {
    const a = injectPrecache({ outDir: fakeDist('<title>A</title>'), log: quiet });
    const b = injectPrecache({ outDir: fakeDist('<title>B</title>'), log: quiet });
    const a2 = injectPrecache({ outDir: fakeDist('<title>A</title>'), log: quiet });
    assert.notEqual(a.buildId, b.buildId);
    assert.equal(a.buildId, a2.buildId);          // نفس المحتوى = نفس الرقم
});

test('service-worker لا يحتوي skipWaiting إلا عند رسالة صريحة، ولا "الشبكة أولاً"', () => {
    const sw = readFileSync(new URL('../public/service-worker.js', import.meta.url), 'utf8');
    const code = sw.replace(/\/\/.*$/gm, '');
    assert.equal((code.match(/skipWaiting\(\)/g) || []).length, 1);
    const installBlock = code.slice(code.indexOf("'install'"), code.indexOf("'activate'"));
    assert.ok(!installBlock.includes('skipWaiting'));
    assert.ok(!code.includes('clients.claim'));
    assert.ok(code.includes("cache: 'reload'"));   // التخزين المسبق من الخادم لا من كاش المتصفح
    assert.ok(code.includes('cache.match(req'));   // من كاش هذا الإصدار أولاً
    assert.ok(!code.includes('caches.match('));    // لا بحث في كل الكاشات (يعرض القديم لحظة التفعيل)
});

test('خطوط ttf المكررة لا تدخل التخزين المسبق (woff2 تكفي)', () => {
    const dir = fakeDist('<title>A</title>');
    writeFileSync(join(dir, 'assets', 'fa-solid-900-abc.woff2'), 'x');
    writeFileSync(join(dir, 'assets', 'fa-solid-900-abc.ttf'), 'x');
    const { assets } = injectPrecache({ outDir: dir, log: quiet });
    assert.ok(assets.some((a) => a.endsWith('.woff2')));
    assert.ok(!assets.some((a) => a.endsWith('.ttf')));
});
