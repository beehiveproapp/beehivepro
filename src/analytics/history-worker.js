// ==========================================
// Web Worker: تشغيل التجميع الشهري وLTTB خارج الخيط الرئيسي
// ==========================================
// يطبّق قسم "عمارة الويب التقدمية (PWA) والمعالجة غير المتزامنة" من
// التقرير: حقن مسارات SVG ومعالجة سلاسل زمنية طويلة على الخيط الرئيسي قد
// يُجمّد التمرير (Jank)، فيُنقل العبء الحسابي هنا. الـ Worker لا يفتح أي
// اتصال IndexedDB بنفسه (لتفادي ازدواج منطق إدارة الإصدار الحسّاس الموجود
// أصلاً في db-helper.js على الخيط الرئيسي) — يستقبل فقط سجلات جاهزة
// (مصفوفة عادية قابلة للـ structured clone) عبر postMessage، وهذا وحده
// يكفي لتحقيق الفائدة المطلوبة: إبقاء الحساب الثقيل بعيداً عن واجهة المستخدم.

import { computeSiteHistory } from './site-history.js';

self.onmessage = (event) => {
    const { id, records, thresholds } = event.data || {};
    try {
        const result = computeSiteHistory(records, { thresholds });
        self.postMessage({ id, result });
    } catch (err) {
        self.postMessage({ id, error: (err && err.message) || String(err) });
    }
};
