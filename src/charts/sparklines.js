// ==========================================
// رسوم بيانية مصغّرة (Sparklines) — SVG خفيف بلا أي مكتبة خارجية
// ==========================================
// يطبّق هذا الملف قسمي "هندسة توليد الرسوم" و"إمكانية الوصول" من التقرير
// المعماري. يُبقي الوزن خفيفاً عمداً (بلا Chart.js) لأن هذه رسوم بحجم
// الكلمة تتكرر 5 مرات في كل تحميل للوحة القيادة.
//
// قرار هندسي واحد يُحسّن على الوصف الحرفي للتقرير: يقترح التقرير جعل
// أبعاد viewBox مبنية مباشرة على البيانات الخام (العرض = عدد النقاط،
// الارتفاع = القيمة القصوى) ثم تمديدها بصرياً عبر preserveAspectRatio="none"
// لتملأ عرض البطاقة. المشكلة: عندما تختلف نسبة عرض/ارتفاع الصندوق النهائي
// عن نسبة viewBox (وهو المتوقع دوماً هنا)، ينتج تمديد غير متساوٍ للمحورين؛
// هذا لا يضر بالخط نفسه (non-scaling-stroke يحل مشكلة سماكته كما يصف
// التقرير)، لكنه يحوّل نقطة النهاية الدائرية المُبرزة (آخر قيمة) إلى بيضاوي
// مشوّه بصرياً. الحل المعتمد هنا: viewBox بنسبة عرض/ارتفاع ثابتة (100:40)
// تُطابقها بطاقة الواجهة عبر CSS (aspect-ratio)، فيبقى التحجيم متساوي
// المحورين دوماً (خط رفيع + نقطة دائرية فعلاً)، مع نفس فكرة قلب المحور
// الصادي وعدم إجبار المحور على الصفر (قسم توفت/فيو) بلا أي تغيير.

import { escapeHtml } from '../core/utils.js';

const VB_WIDTH = 100;
const VB_HEIGHT = 40;
const PAD_X = 2;
const PAD_TOP = 5;
const PAD_BOTTOM = 5;

/**
 * يحوّل مصفوفة قيم خام إلى نقاط {x, y} داخل مساحة viewBox ثابتة النسبة.
 * لا يُجبر المحور الصادي على البدء من صفر (توصية توفت/ستيفن فيو الواردة
 * في التقرير): النطاق = [أدنى قيمة، أقصى قيمة] الفعليتين، لإظهار التذبذب
 * الدقيق ضمن نطاق ضيق بدل تسطيحه.
 */
export function mapValuesToPoints(values) {
    const n = values.length;
    const min = Math.min(...values);
    const max = Math.max(...values);
    const isFlat = max === min;
    const usableW = VB_WIDTH - PAD_X * 2;
    const usableH = VB_HEIGHT - PAD_TOP - PAD_BOTTOM;

    return values.map((v, i) => {
        const x = PAD_X + (n === 1 ? usableW / 2 : (i / (n - 1)) * usableW);
        // قلب المحور الصادي: القيمة القصوى تصعد لأعلى الرسم (y صغير)
        const norm = isFlat ? 0.5 : (v - min) / (max - min);
        const y = PAD_TOP + (1 - norm) * usableH;
        return { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    });
}

function buildSrOnlyTable(months, values, { valueLabel, formatValue }) {
    const rows = values.map((v, i) => `<tr><td>${escapeHtml(months[i] ?? "")}</td><td>${escapeHtml(formatValue(v))}</td></tr>`).join("");
    return (
        `<table class="sr-only">` +
        `<caption class="sr-only">بيانات الرسم البياني كجدول</caption>` +
        `<thead><tr><th>الشهر</th><th>${escapeHtml(valueLabel)}</th></tr></thead>` +
        `<tbody>${rows}</tbody></table>`
    );
}

/**
 * يبني ترميز SVG كامل لرسم مصغّر واحد + جدول بديل مخفي بصرياً للبيانات
 * الخام (بديل جدولي، آخر صف في جدول إمكانية الوصول بالتقرير).
 *
 * @param {number[]} values القيم بعد أي تقليل عينات (LTTB)
 * @param {string[]} months تسميات الأشهر المقابلة (لجدول sr-only فقط)
 * @param {object} opts
 * @param {boolean} [opts.decorative] عندما تكون نسبة/شارة نصية مجاورة تكفي
 *   لنقل المعنى بالفعل: يُخفي الرسم عن قارئ الشاشة (aria-hidden) بدل تكرار
 *   نفس المعلومة صوتياً — يطابق صف "إخفاء الرسوم التزيينية" في جدول التقرير.
 *   جدول sr-only يبقى مُتاحاً دوماً بصرف النظر عن هذا الخيار لأنه بيانات
 *   إضافية (القيم الشهرية الدقيقة) وليس تكراراً للشارة النصية.
 * @param {string} [opts.title] عنوان قصير يُقرأ صوتياً (يُتجاهل مع decorative)
 * @param {string} [opts.description] وصف الاتجاه (يُتجاهل مع decorative)
 * @param {string} [opts.valueLabel] عنوان عمود القيمة في جدول sr-only
 * @param {(v:number)=>string} [opts.formatValue] تهيئة القيمة لعرضها نصياً
 */
export function renderSparklineMarkup(values, months, opts = {}) {
    const {
        decorative = true,
        title = "",
        description = "",
        valueLabel = "القيمة",
        formatValue = (v) => String(v),
        id = `spark-${Math.random().toString(36).slice(2, 9)}`
    } = opts;

    if (!values || values.length < 2) return "";

    const points = mapValuesToPoints(values);
    const pathD = "M " + points.map(p => `${p.x},${p.y}`).join(" L ");
    const last = points[points.length - 1];

    const titleId = `${id}-title`;
    const descId = `${id}-desc`;
    const a11yRootAttrs = decorative
        ? `aria-hidden="true"`
        : `role="img" aria-labelledby="${titleId} ${descId}"`;
    const a11yDefs = decorative
        ? ""
        : `<title id="${titleId}">${escapeHtml(title)}</title><desc id="${descId}">${escapeHtml(description)}</desc>`;

    const svg = (
        `<svg class="sparkline-svg" viewBox="0 0 ${VB_WIDTH} ${VB_HEIGHT}" ${a11yRootAttrs} focusable="false">` +
        a11yDefs +
        `<path d="${pathD}" fill="none" stroke="var(--sparkline-line-color, var(--text-muted))" ` +
        `stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"></path>` +
        `<circle cx="${last.x}" cy="${last.y}" r="2.75" fill="var(--sparkline-dot-color, var(--header-alt-color))"></circle>` +
        `</svg>`
    );

    const table = buildSrOnlyTable(months, values, { valueLabel, formatValue });
    return svg + table;
}
