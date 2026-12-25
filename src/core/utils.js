// ==========================================
// الأدوات المساعدة
// ==========================================

import { managers, state } from './state.js';

export const getElement = (id) => document.getElementById(id);

// تهريب الحروف الخاصة قبل حقنها ضمن قوالب innerHTML (مثل تسميات الأشهر في
// الرسوم المصغّرة أو أي نص آخر مصدره بيانات المستخدم)، لمنع كسر الترميز
// أو حقن HTML/script عرضي.
export function escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
}

// يبني جدولاً مخفياً بصرياً (كلاس sr-only) يعرض البيانات الخام لرسم Chart.js
// كبديل نصي كامل لقارئ الشاشة: الـaria-label الثابت على canvas يقول "ما نوع
// الرسم"، وهذا الجدول يضيف "ما قيمه فعلياً" — نفس نمط الجدول المخفي
// المستخدم أصلاً مع الرسوم المصغّرة في charts/sparklines.js، مُعمَّم هنا
// ليقبل أي عدد أعمدة (رسم خطي بعمودين، أو رسم انتشاري... إلخ).
export function renderSrOnlyDataTable(caption, columns, rows) {
    if (!rows || rows.length === 0) {
        return `<p class="sr-only">${escapeHtml(caption)}: لا بيانات متاحة بعد.</p>`;
    }
    const head = columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("");
    const body = rows
        .map((r) => `<tr>${r.map((cell) => `<td>${escapeHtml(String(cell))}</td>`).join("")}</tr>`)
        .join("");
    return (
        `<table class="sr-only">` +
        `<caption class="sr-only">${escapeHtml(caption)}</caption>` +
        `<thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`
    );
}

// دالة لتبديل رؤية كلمة المرور
export function togglePassword(inputId, icon) {
    const input = document.getElementById(inputId);
    if (input.type === "password") {
        input.type = "text";
        icon.classList.remove("fa-eye");
        icon.classList.add("fa-eye-slash");
    } else {
        input.type = "password";
        icon.classList.remove("fa-eye-slash");
        icon.classList.add("fa-eye");
    }
}

// دالة لزيادة/إنقاص قيمة حقل رقمي (تُستخدم في أزرار +/- لعدد الإطارات وغيرها)
// ===== المخزون (كرس/عسل) =====
// الحقل الفارغ = "غير مسجّل" = وضع طبيعي (يُخزَّن null)، وهو مختلف عن 0 المسجّل صراحةً.
// لا يوجد أي منطق تحذير مبني على هذه القيم في التطبيق.
export function parseStockInput(raw) {
    const t = String(raw ?? "").trim();
    if (t === "") return null;
    const n = parseInt(t, 10);
    return Number.isNaN(n) ? null : Math.max(0, n);
}
export const isStockRecorded = (v) => v !== null && v !== undefined && v !== "" && !Number.isNaN(Number(v));

// 1 → «خلية واحدة»، 2 → «خليتان»، 3–10 → «n خلايا»، غير ذلك → «n خلية»
export function arabicHivesCount(n) {
    if (n === 1) return "خلية واحدة";
    if (n === 2) return "خليتان";
    return n >= 3 && n <= 10 ? `${n} خلايا` : `${n} خلية`;
}

export function changeValue(id, delta) {
    const el = getElement(id);
    let val = parseInt(el.value || "0", 10);
    let newVal = val + delta;
    if (newVal < 0) newVal = 0;
    if (id === "frames" && newVal > 10) newVal = 10;
    el.value = newVal;
}

// دالة لتأخير التنفيذ (Debounce) لتحسين الأداء عند البحث وتغيير حجم النافذة
export function debounce(func, wait) {
    let timeout;
    return function (...args) {
        const later = () => {
            clearTimeout(timeout);
            func(...args);
        };
        clearTimeout(timeout);
        timeout = setTimeout(later, wait);
    };
}

export const beehiveManager = {
    get: (id) => managers.get(id),
    getActive: () => managers.get(state.activeSiteId)
};

// شاشة هيكلية (Skeleton Screen): تُعرض بشكل عابر داخل جدول الخلايا أثناء
// انتظار استجابة الشبكة (مثل التنزيل الأولي من السحابة)، وتُستبدل تلقائياً
// بالبيانات الحقيقية بمجرد أن يستدعي أي مسار تحديث موجود displayHives()،
// لأن تلك الدالة أصلاً تُفرغ محتوى الجدول (tbody.innerHTML = "") وتعيد
// بناءه بالكامل — أي أنها لا تتطلب أي منطق إضافي لإزالتها لاحقاً.
export function renderHiveTableSkeleton(rows = 4) {
    const tbody = getElement("hives-table-body");
    if (!tbody) return;
    const cols = 8; // مطابق لعدد أعمدة جدول الخلايا في index.html
    tbody.innerHTML = Array.from({ length: rows }, () =>
        `<tr class="skeleton-row" aria-hidden="true">${
            Array.from({ length: cols }, () => `<td><div class="skeleton-bar"></div></td>`).join("")
        }</tr>`
    ).join("");
}
