// ==========================================
// غلاف الخيط الرئيسي للتواصل مع history-worker.js
// ==========================================
// `?worker` هو بناء Vite الخاص لاستيراد Worker: يُبنى كملف مستقل (Classic
// Worker مُجمَّع، وليس Module Worker) تلقائياً عند npm run build، وهو الخيار
// الأوسع توافقاً عبر المتصفحات (بعض متصفحات الهواتف الأقدم لا تدعم
// `{type:'module'}` في Worker). أي import يستخدمه history-worker.js داخلياً
// (مثل site-history.js) يُضمَّن تلقائياً في حزمة الـ Worker من Vite.
import HistoryWorker from './history-worker.js?worker';
import { computeSiteHistory as computeSiteHistorySync } from './site-history.js';

let worker = null;
let workerUnavailable = false;
let requestCounter = 0;
const pendingRequests = new Map();

function getOrCreateWorker() {
    if (workerUnavailable) return null;
    if (worker) return worker;

    try {
        worker = new HistoryWorker();
        worker.addEventListener('message', (event) => {
            const { id, result, error } = event.data || {};
            const pending = pendingRequests.get(id);
            if (!pending) return;
            pendingRequests.delete(id);
            if (error) pending.reject(new Error(error));
            else pending.resolve(result);
        });
        worker.addEventListener('error', (event) => {
            // خطأ عام يوقف الـ Worker نفسه (وليس مرتبطاً بطلب واحد بعينه):
            // نرفض كل الطلبات المعلّقة حتى لا تبقى معلَّقة للأبد، ونمنع أي
            // طلب لاحق من محاولة استخدام Worker معطوب.
            pendingRequests.forEach((p) => p.reject(event.error || new Error('history worker crashed')));
            pendingRequests.clear();
            workerUnavailable = true;
            worker = null;
        });
    } catch (err) {
        // بعض بيئات WebView المقيّدة تمنع إنشاء Worker إطلاقاً؛ نتراجع بصمت
        // للحساب المتزامن على الخيط الرئيسي بدل كسر لوحة القيادة بالكامل.
        console.warn('تعذّر إنشاء Web Worker لتحليل السجلات التاريخية؛ سيتم الحساب على الخيط الرئيسي كخطة بديلة.', err);
        workerUnavailable = true;
        return null;
    }
    return worker;
}

/**
 * يحسب السلسلة الشهرية لموقع كامل بشكل غير متزامن، مفضّلاً Web Worker
 * ومتراجعاً تلقائياً للحساب المباشر إن تعذّر إنشاء Worker.
 * @param {Array} records سجلات "hives" الخام لموقع واحد
 * @param {{strong:number, weak:number}} [thresholds] عتبات القوة/الضعف من إعدادات المستشار
 * @returns {Promise<object>} انظر site-history.js → computeSiteHistory
 */
export function computeSiteHistoryAsync(records, thresholds) {
    const activeWorker = getOrCreateWorker();
    if (!activeWorker) {
        // خطة بديلة متزامنة: نفس الدالة النقية تماماً التي يستخدمها الـ Worker.
        // مُغلَّفة في try/catch وتُعاد كـ Promise مرفوض (لا رمي متزامن) حتى
        // يبقى سلوك الدالة موحّداً لكل المستدعين بصرف النظر عن توفر Worker.
        try {
            return Promise.resolve(computeSiteHistorySync(records, { thresholds }));
        } catch (err) {
            return Promise.reject(err);
        }
    }

    const id = ++requestCounter;
    return new Promise((resolve, reject) => {
        pendingRequests.set(id, { resolve, reject });
        activeWorker.postMessage({ id, records, thresholds });
    });
}
