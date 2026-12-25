// ==========================================
// عرض اتجاهات لوحة القيادة داخل بطاقات KPI (طبقة ربط: DOM + Worker)
// ==========================================
// طبقة رقيقة تربط الحساب (site-history.js عبر history-worker-client.js)
// بالعرض (sparklines.js + trend-badges.js) داخل شرائح `[data-trend-slot]`
// في index.html. المنطق النقي (تصنيف الاتجاه/اللون/النص) موجود في
// trend-badges.js القابل للاختبار المباشر بـ Node؛ هذا الملف يقتصر على
// التزامن غير المتزامن ولمس DOM الفعلي.

import { computeSiteHistoryAsync } from '../analytics/history-worker-client.js';
import { METRIC_KEYS } from '../analytics/site-history.js';
import { renderSparklineMarkup } from './sparklines.js';
import { METRIC_CONFIG, formatMonthLabel, buildTrendBadgeMarkup, buildPartialNoteMarkup } from './trend-badges.js';
import { state } from '../core/state.js';

function renderMetricSlot(key, result) {
    const slot = document.querySelector(`[data-trend-slot="${key}"]`);
    if (!slot) return;

    if (result.status === "empty") {
        slot.innerHTML = "";
        return;
    }
    if (result.status === "partial") {
        slot.innerHTML = buildPartialNoteMarkup();
        return;
    }

    const metric = result.metrics[key];
    const config = METRIC_CONFIG[key];
    const monthLabels = metric.months.map(formatMonthLabel);
    const sparkline = renderSparklineMarkup(metric.values, monthLabels, {
        // الشارة النصية المجاورة (buildTrendBadgeMarkup) تنقل المعنى فعلياً،
        // فيبقى الرسم زخرفياً بصرياً بدل تكرار نفس المعلومة صوتياً مرتين
        // (مطابقةً لصف "إخفاء الرسوم التزيينية" في جدول التقرير).
        decorative: true,
        valueLabel: config.label,
        formatValue: config.formatValue,
        id: `spark-${key}`
    });
    const badge = buildTrendBadgeMarkup(key, metric.change);
    slot.innerHTML = `<div class="kpi-sparkline">${sparkline}</div>${badge}`;
}

/**
 * نقطة الدخول: تُحسب السلسلة التاريخية للموقع النشط (عبر Web Worker) وتُحقن
 * النتيجة في شرائح `[data-trend-slot]`. غير مُنتظرة (fire-and-forget) من
 * displayDashboard حتى لا تؤخر ظهور الأرقام اللحظية؛ تلتقط كل أخطائها
 * داخلياً فلا تحتاج من المستدعي أي `.catch()`.
 * @param {import('../managers/beehive-manager.js').BeehiveManager} manager
 */
export async function renderDashboardTrends(manager) {
    const siteId = manager.siteId;
    try {
        const records = await manager.loadHistory();
        // المستخدم قد يكون بدّل الموقع النشط أثناء قراءة IndexedDB
        if (state.activeSiteId !== siteId) return;

        const cfg = state.recsConfig || {};
        const thresholds = { strong: cfg.swarmFramesThreshold ?? 7, weak: cfg.weakFramesThreshold ?? 3 };
        const result = await computeSiteHistoryAsync(records, thresholds);
        // ...وقد يكون بدّله أيضاً أثناء انتظار Web Worker
        if (state.activeSiteId !== siteId) return;

        METRIC_KEYS.forEach(key => renderMetricSlot(key, result));
    } catch (err) {
        console.error("تعذّر حساب اتجاهات لوحة القيادة التاريخية:", err);
    }
}
