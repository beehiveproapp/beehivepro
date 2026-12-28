import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { swPrecache } from './build/sw-precache.js';

// رقم الإصدار الظاهر في التطبيق يأتي من public/whats-new.json (مصدر واحد مع ملاحظات «ما الجديد»)
const appVersion = JSON.parse(readFileSync(new URL('./public/whats-new.json', import.meta.url), 'utf8')).version;

export default defineConfig({
    define: { __APP_VERSION__: JSON.stringify(appVersion) },

    // مسارات نسبية في الملفات الناتجة: يعمل الموقع على أي رابط أو مجلد فرعي
    // (مثل GitHub Pages) بدون تعديل، وينسجم مع "./" المستخدمة في service-worker.js
    base: './',

    plugins: [swPrecache()],

    build: {
        outDir: 'dist',
        // نفس مستوى التوافق الذي كان عليه الكود الأصلي (ES2020) حتى لا يُنتج
        // المضغِّط صياغة أحدث لا تدعمها هواتف قديمة
        target: 'es2020'
    }
});
