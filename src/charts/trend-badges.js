// ==========================================
// منطق شارات الاتجاه — وحدة نقية (بلا DOM، بلا استيراد خاص بـ Vite)
// ==========================================
// مفصولة عمداً عن dashboard-trends.js (طبقة الربط مع DOM/Worker) حتى تبقى
// قابلة للاختبار المباشر بـ `node` دون أي أدوات تجميع. يطبّق قسم "المبادئ
// الإدراكية وتجربة المستخدم" من التقرير: لون الشارة يعكس دلالة المقياس
// (METRIC_POLARITY) لا اتجاهه الرقمي الخام، بينما يبقى اتجاه السهم معبّراً
// دوماً عن الاتجاه الرياضي الفعلي — حتى لا يعتمد فهم الاتجاه على اللون
// وحده (إمكانية الوصول لعمى الألوان).

import { METRIC_POLARITY } from '../analytics/site-history.js';
import { escapeHtml } from '../core/utils.js';

export const METRIC_CONFIG = {
    total: { label: "إجمالي الخلايا", unit: "خلية", formatValue: (v) => String(Math.round(v)) },
    avgFrames: { label: "متوسط الإطارات", unit: "إطار", formatValue: (v) => v.toFixed(1) },
    strongPct: { label: "نسبة الخلايا القوية", unit: "%", formatValue: (v) => `${Math.round(v)}%` },
    weakPct: { label: "نسبة الخلايا الضعيفة", unit: "%", formatValue: (v) => `${Math.round(v)}%` },
    queenIssuePct: { label: "نسبة مشاكل الملكات", unit: "%", formatValue: (v) => `${Math.round(v)}%` }
};

const DIRECTION_ICON = { up: "fa-arrow-up", down: "fa-arrow-down", flat: "fa-minus" };
// فروق أصغر من هذا تُعامل كـ"مستقر" بدل ‎+0%‎/‎-0%‎ عديمة الفائدة
const FLAT_EPSILON = 0.5;

/** يحوّل شهراً "YYYY-MM" إلى تسمية عربية مقروءة، مثل "سبتمبر 2026". */
export function formatMonthLabel(monthKey) {
    const [y, m] = monthKey.split("-").map(Number);
    return new Intl.DateTimeFormat("ar", { month: "long", year: "numeric" }).format(new Date(y, m - 1, 1));
}

/** الاتجاه الرياضي الخام (صعود/هبوط/استقرار) — مستقل تماماً عن دلالة "جيد/سيئ". */
export function classifyDirection(change) {
    switch (change.kind) {
        case "flat": return "flat";
        case "new": return "up"; // الانتقال من صفر لقيمة موجبة هو ارتفاع دوماً
        case "pct": return Math.abs(change.pct) < FLAT_EPSILON ? "flat" : (change.pct > 0 ? "up" : "down");
        case "points": return Math.abs(change.delta) < FLAT_EPSILON ? "flat" : (change.delta > 0 ? "up" : "down");
        default: return "flat";
    }
}

/** هل هذا الاتجاه تحسّن أم تراجع فعلياً بحسب قطبية المقياس؟ يحدد لون الشارة فقط، لا اتجاه سهمها. */
export function classifyTone(polarity, direction) {
    if (direction === "flat") return "flat";
    const improved = (direction === "up" && polarity === "higher-better") ||
                      (direction === "down" && polarity === "lower-better");
    return improved ? "good" : "bad";
}

export function buildChangeText(change, unit) {
    switch (change.kind) {
        case "flat":
            return "مستقر عن الشهر الماضي";
        case "new":
            return `بيانات جديدة (+${change.delta}${unit ? " " + unit : ""})`;
        case "pct": {
            if (Math.abs(change.pct) < FLAT_EPSILON) return "مستقر عن الشهر الماضي";
            const sign = change.pct > 0 ? "+" : "";
            return `${sign}${change.pct.toFixed(0)}% عن الشهر الماضي`;
        }
        case "points": {
            if (Math.abs(change.delta) < FLAT_EPSILON) return "مستقر عن الشهر الماضي";
            const sign = change.delta > 0 ? "+" : "";
            return `${sign}${change.delta.toFixed(0)} نقطة عن الشهر الماضي`;
        }
        default:
            return "";
    }
}

/** يبني شارة التغيّر النصية الكاملة (أيقونة + نص) القابلة للقراءة عبر قارئ الشاشة مباشرة. */
export function buildTrendBadgeMarkup(metricKey, change) {
    const direction = classifyDirection(change);
    const tone = classifyTone(METRIC_POLARITY[metricKey], direction);
    const icon = DIRECTION_ICON[direction];
    const text = buildChangeText(change, METRIC_CONFIG[metricKey].unit);
    return `<span class="kpi-trend ${tone}"><i class="fas ${icon}" aria-hidden="true"></i> ${escapeHtml(text)}</span>`;
}

/** حالة "بيانات جزئية": موقع جديد لا يملك بعد شهرين كاملين للمقارنة (Progressive Disclosure). */
export function buildPartialNoteMarkup() {
    return `<span class="kpi-trend-note"><i class="fas fa-hourglass-half" aria-hidden="true"></i> جارٍ تجميع البيانات التاريخية</span>`;
}
