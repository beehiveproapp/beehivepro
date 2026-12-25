// ==========================================
// واجهة المستخدم والإشعارات
// ==========================================

import { getElement } from '../core/utils.js';
import { pushBackGuard } from './back-guard.js';

// مدة الظهور: قصيرة بحسب النوع (تُزاد قليلاً للنص الطويل)، والأخطاء والتحذيرات أطول لتُقرأ.
// المدد الصريحة القديمة (4000/6000...) تُخفَّف إلى نحو النصف حتى لا تتراكم الإشعارات فوق المحتوى.
const BASE_MS = { success: 1800, info: 2200, warning: 3500, error: 4000 };
const MAX_VISIBLE = 3;   // أكثر من ثلاثة معاً: يُزال الأقدم فوراً

export function showNotification(text, type = "info", duration) {
    const container = getElement("notification-container");
    const notification = document.createElement("div");
    notification.className = `notification ${type}`;

    let icon = "fas fa-info-circle";
    if (type === "success") icon = "fas fa-check-circle";
    if (type === "warning") icon = "fas fa-exclamation-triangle";
    if (type === "error") icon = "fas fa-times-circle";

    notification.innerHTML = `<i class="${icon}"></i><span>${text}</span>`;
    container.appendChild(notification);

    // لا يتجاوز عدد الإشعارات الظاهرة ثلاثة
    while (container.children.length > MAX_VISIBLE) container.firstElementChild.remove();

    const base = BASE_MS[type] ?? BASE_MS.info;
    const plainLength = notification.textContent.length;
    const visibleMs = duration === undefined
        ? base + Math.min(1200, plainLength * 15)
        : Math.max(base, Math.round(duration * 0.55));

    const dismiss = () => {
        notification.style.opacity = "0";
        notification.style.transform = "translateX(-120%)";
        setTimeout(() => notification.remove(), 300);
    };
    notification.style.cursor = "pointer";
    notification.addEventListener("click", dismiss);   // النقر عليه يخفيه فوراً
    setTimeout(dismiss, visibleMs);
}

let releaseModalGuard = null;

export function showModal({ title, message, onConfirm, showConfirm = true, confirmText = "تأكيد", customHTML = "", cancelText = "إلغاء" }) {
    getElement("modal-title").textContent = title;
    getElement("modal-message").textContent = message;
    getElement("modal-custom-content").innerHTML = customHTML;
    
    const modal = getElement("custom-modal");
    modal.style.display = "flex";
    if (!releaseModalGuard) releaseModalGuard = pushBackGuard(hideModal);   // زر الرجوع يغلق النافذة
    
    const confirmBtn = getElement("modal-confirm-btn");
    const cancelBtn = getElement("modal-cancel-btn");
    const closeBtn = modal.querySelector(".modal-close-btn");

    // استبدال الزر لإزالة المستمعين السابقين
    const newConfirmBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newConfirmBtn, confirmBtn);

    newConfirmBtn.textContent = confirmText;
    // cloneNode ينسخ حالة الزر السابقة، ومنها disabled الذي يضعه تسجيل الدخول/إنشاء الحساب
    // بالبريد أثناء الانتظار. بدون هذا السطر يبقى زر التأكيد معطّلاً في كل نافذة لاحقة
    // (دمج البيانات، حذف موقع...) إلى أن يُغلق التطبيق ويُفتح.
    newConfirmBtn.disabled = false;
    newConfirmBtn.style.display = showConfirm ? "flex" : "none";
    newConfirmBtn.addEventListener("click", () => { onConfirm(); });

    cancelBtn.textContent = cancelText;
    cancelBtn.disabled = false;
    // cancelBtn و closeBtn هما نفس العنصر في كل استدعاء (لم يُستبدلا كـ newConfirmBtn)،
    // واستخدام نفس مرجع الدالة hideModal يمنع addEventListener من تكرار المستمع.
    cancelBtn.addEventListener("click", hideModal);
    closeBtn.addEventListener("click", hideModal);
}

export function hideModal() {
    getElement("custom-modal").style.display = "none";
    // نُعيد تفعيل زر التأكيد عند الإغلاق، لتبقى النافذة المشتركة سليمة مهما كان من أغلقها
    const confirmBtn = getElement("modal-confirm-btn");
    if (confirmBtn) confirmBtn.disabled = false;
    if (releaseModalGuard) { const r = releaseModalGuard; releaseModalGuard = null; r(); }
}
