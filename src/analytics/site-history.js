// ==========================================
// تجميع السلاسل الزمنية على مستوى الموقع (Site-Level History Aggregation)
// ==========================================
// وحدة حسابية "نقية" بالكامل: تستقبل سجلات الخلايا الخام (كما تُقرأ من
// DBHelper عبر manager.loadHistory()) وتُعيد سلسلة شهرية جاهزة للرسم —
// دون أي لمس لـ DOM أو IndexedDB. هذا ما يسمح باستدعائها من الخيط
// الرئيسي أو من داخل Web Worker بنفس الكود تماماً (انظر history-worker.js
// و history-worker-client.js).
//
// القرار المعماري الأساسي (من التقرير): "الأسبوع" كفترة تجميع يُنتج قيماً
// فارغة كثيفة في الخريف/الشتاء بسبب تباعد الفحوصات، لذا الفترة المعتمدة
// هنا هي **الشهر التقويمي**، مع تعبئة أمامية (LOCF) من fill-strategies.js
// لسد فجوات الأشهر التي لا تحوي أي فحص فعلي.

import { locfFill } from './fill-strategies.js';
import { lttbDownsample } from './lttb.js';

// عتبات "قوية/ضعيفة" مطابقة تماماً لما تستخدمه
// BeehiveManager.calculateDashboardStats بحيث تبقى آخر نقطة في السلسلة
// الشهرية مطابقة رقمياً للقيمة اللحظية المعروضة أعلى البطاقة.
// عتبات افتراضية (تتطابق مع إعدادات المستشار الافتراضية: قوية ≥ 7، ضعيفة ≤ 3).
// تُستبدل بإعدادات المستخدم عبر options.thresholds لأن الـ Worker لا يصل إلى state.
const DEFAULT_THRESHOLDS = { strong: 7, weak: 3 };
const HEALTHY_QUEEN_LABEL = "ملكة";

// أقل عدد نقاط شهرية لازم لرسم اتجاه ذي معنى (نقطتان = مقارنة واحدة ممكنة).
export const MIN_MONTHS_FOR_TREND = 2;
// نافذة العرض في الرسم المصغر: آخر سنة فقط (الأرشيف الكامل متاح أصلاً في
// تبويب "التحليل" و"الإحصائيات الشاملة" بمخططات Chart.js التفصيلية).
export const SPARKLINE_WINDOW_MONTHS = 12;
// عدد نقاط الرسم المستهدف بعد LTTB (لا يُفعَّل عملياً بأقل من هذا العدد
// من الأشهر، لكنه جاهز لبيانات أكثر كثافة مستقبلاً).
const LTTB_TARGET_POINTS = 30;

export const METRIC_KEYS = ["total", "avgFrames", "strongPct", "weakPct", "queenIssuePct"];

// هل الأفضل أن ترتفع هذه القيمة أم تنخفض؟ يحدد لون شارة الاتجاه لاحقاً
// (وليس اتجاه السهم، الذي يعكس دوماً الاتجاه الرياضي الفعلي فقط) — تطبيقاً
// لتحذير التقرير من ربط اللون بالارتفاع/الانخفاض بشكل أعمى بصرف النظر عن
// دلالة المقياس (انخفاض الأمراض إيجابي، انخفاض المحصول سلبي).
export const METRIC_POLARITY = {
    total: "higher-better",
    avgFrames: "higher-better",
    strongPct: "higher-better",
    weakPct: "lower-better",
    queenIssuePct: "lower-better"
};

function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function addMonths(date, count) {
    return new Date(date.getFullYear(), date.getMonth() + count, 1);
}

function enumerateMonths(startDate, endDate) {
    const months = [];
    let cursor = new Date(startDate.getFullYear(), startDate.getMonth(), 1);
    const last = new Date(endDate.getFullYear(), endDate.getMonth(), 1);
    while (cursor <= last) {
        months.push(monthKey(cursor));
        cursor = addMonths(cursor, 1);
    }
    return months;
}

function groupByHive(records) {
    const map = new Map();
    records.forEach(rec => {
        if (!map.has(rec.hiveId)) map.set(rec.hiveId, []);
        map.get(rec.hiveId).push(rec);
    });
    map.forEach(list => list.sort((a, b) => new Date(a.date) - new Date(b.date)));
    return map;
}

/**
 * يبني خريطة (شهر → آخر سجل معروف لهذه الخلية بحلول نهاية ذلك الشهر) عبر
 * مسح أمامي بمؤشر واحد على السجلات المرتّبة (LOCF). الأشهر السابقة لأول
 * سجل للخلية تبقى بلا قيمة (undefined) — أي أن الخلية "لم تكن موجودة بعد"،
 * فلا تُحتسب في متوسط ذلك الشهر بدل أن تُحقن لها قيمة وهمية.
 */
function buildHiveMonthlySnapshots(sortedRecords, months) {
    const snapshotByMonth = new Map();
    let recordIndex = -1; // آخر سجل صرنا بعده زمنياً
    for (const month of months) {
        const [y, m] = month.split("-").map(Number);
        const monthEnd = new Date(y, m, 0, 23, 59, 59, 999); // آخر لحظة في الشهر
        while (
            recordIndex + 1 < sortedRecords.length &&
            new Date(sortedRecords[recordIndex + 1].date) <= monthEnd
        ) {
            recordIndex++;
        }
        const snapshot = recordIndex >= 0 ? locfFill(sortedRecords[recordIndex]) : undefined;
        snapshotByMonth.set(month, snapshot);
    }
    return snapshotByMonth;
}

function aggregateMonth(hiveSnapshotsThisMonth, thr = DEFAULT_THRESHOLDS) {
    const present = hiveSnapshotsThisMonth.filter(Boolean);
    const total = present.length;
    if (total === 0) {
        return { total: 0, avgFrames: 0, strongPct: 0, weakPct: 0, queenIssuePct: 0 };
    }

    let totalFrames = 0, strong = 0, weak = 0, queenIssue = 0;
    present.forEach(h => {
        totalFrames += h.frames || 0;
        if (h.frames >= thr.strong) strong++;
        if (h.frames <= thr.weak) weak++;
        if (h.queenStatus !== HEALTHY_QUEEN_LABEL) queenIssue++;
    });

    return {
        total,
        avgFrames: totalFrames / total,
        strongPct: (strong / total) * 100,
        weakPct: (weak / total) * 100,
        queenIssuePct: (queenIssue / total) * 100
    };
}

/**
 * معادلة التغيّر النسبي بحراسة القسمة على صفر (وفق جدول التقرير):
 *  - سابق=0 وحالي=0  → مستقر 0%
 *  - سابق=0 وحالي>0  → إخفاء النسبة، إرجاع الفارق المطلق فقط
 *  - غير ذلك         → الصيغة القياسية ((حالي-سابق)/سابق)×100
 * مناسبة لمقاييس "العدّ/المتوسط" (total, avgFrames) حيث تُقارن قيمتان من
 * نفس الوحدة عبر نسبة مئوية للنمو.
 */
export function computeRatioChange(previous, current) {
    if (previous == null || current == null) return { kind: "unknown" };
    if (previous === 0 && current === 0) return { kind: "flat", pct: 0 };
    if (previous === 0 && current > 0) return { kind: "new", delta: current };
    return { kind: "pct", pct: ((current - previous) / previous) * 100 };
}

/**
 * فارق بالنقاط المئوية (وليس نسبة مئوية من نسبة مئوية) — الأسلوب الصحيح
 * إحصائياً لمقارنة مقياسين هما أصلاً نسبتان مئويتان (strongPct, weakPct,
 * queenIssuePct). طرح بسيط بلا قسمة، فمشكلة القسمة على صفر لا تنشأ هنا
 * أصلاً — ولهذا لا يُستخدم computeRatioChange معها.
 */
export function computePointDelta(previous, current) {
    if (previous == null || current == null) return { kind: "unknown" };
    return { kind: "points", delta: current - previous };
}

/**
 * نقطة الدخول الرئيسية: سجلات خام لموقع كامل ← سلسلة شهرية + حالة الجاهزية.
 * @param {Array} records كل سجلات "hives" لموقع واحد (siteId ثابت)
 * @param {{now?: Date, thresholds?: {strong:number, weak:number}}} options `now` للاختبار فقط؛ `thresholds` من إعدادات المستشار
 */
export function computeSiteHistory(records, options = {}) {
    const now = options.now || new Date();
    const thresholds = { ...DEFAULT_THRESHOLDS, ...(options.thresholds || {}) };

    if (!records || records.length === 0) {
        return { status: "empty", months: [], metrics: {} };
    }

    const byHive = groupByHive(records);
    const earliestDate = records.reduce(
        (min, r) => (new Date(r.date) < min ? new Date(r.date) : min),
        new Date(records[0].date)
    );
    const allMonths = enumerateMonths(earliestDate, now);

    const perHiveSnapshots = new Map();
    byHive.forEach((sortedRecords, hiveId) => {
        perHiveSnapshots.set(hiveId, buildHiveMonthlySnapshots(sortedRecords, allMonths));
    });

    const monthlyAggregates = allMonths.map(month => {
        const snapshotsThisMonth = [];
        perHiveSnapshots.forEach(snapshotByMonth => snapshotsThisMonth.push(snapshotByMonth.get(month)));
        return aggregateMonth(snapshotsThisMonth, thresholds);
    });

    // نافذة العرض: آخر SPARKLINE_WINDOW_MONTHS شهراً فقط
    const windowStart = Math.max(0, allMonths.length - SPARKLINE_WINDOW_MONTHS);
    const displayMonths = allMonths.slice(windowStart);
    const displayAggregates = monthlyAggregates.slice(windowStart);

    if (displayMonths.length < MIN_MONTHS_FOR_TREND) {
        return { status: "partial", months: displayMonths, metrics: {} };
    }

    const metrics = {};
    METRIC_KEYS.forEach(key => {
        const rawSeries = displayAggregates.map((m, i) => ({ x: i, y: m[key] }));
        const downsampled = lttbDownsample(rawSeries, LTTB_TARGET_POINTS);
        const values = downsampled.map(p => p.y);
        const previous = displayAggregates[displayAggregates.length - 2][key];
        const current = displayAggregates[displayAggregates.length - 1][key];
        const change = METRIC_POLARITY[key] && (key === "strongPct" || key === "weakPct" || key === "queenIssuePct")
            ? computePointDelta(previous, current)
            : computeRatioChange(previous, current);

        metrics[key] = { values, months: displayMonths, change };
    });

    return { status: "ready", months: displayMonths, metrics };
}
