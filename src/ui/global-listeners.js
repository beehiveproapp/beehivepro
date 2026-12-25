import { ERROR_MESSAGES, classifyError } from '../core/error-kind.js';
// ==========================================
// مستمعات الأحداث العامة
// ==========================================

import { hideFirebaseAuthModal } from '../auth/auth-ui.js';
import { getElement } from '../core/utils.js';
import { showNotification } from './notifications.js';
import { toggleMobileSidebar } from './mobile-nav.js';

// إغلاق القوائم المنبثقة عند النقر خارجها
window.addEventListener("click", function(event) {
    const menu = getElement("quick-actions-menu");
    const btn = getElement("quick-actions-btn");
    if (menu && btn && menu.style.display === "block" && !menu.contains(event.target) && !btn.contains(event.target)) {
        menu.style.display = "none";
    }
    
    const firebaseModal = getElement("firebase-modal");
    const firebaseBox = getElement("firebase-box");
    // تُغلق فقط بالنقر على الخلفية نفسها. (سابقاً: نفس النقرة التي تفتحها من القائمة كانت تُغلقها فوراً فلا تظهر)
    if (firebaseModal.style.display === "flex" && event.target === firebaseModal) {
        hideFirebaseAuthModal();
    }
});

// إغلاق القائمة الجانبية في الجوال تلقائياً عند الضغط على زر ينقل لصفحة جديدة
window.addEventListener("DOMContentLoaded", () => {
    document.addEventListener('click', function(e) {
        const isMenuButton = e.target.closest('.menu-button') || e.target.closest('.site-button');
        const isDropdownHeader = e.target.closest('.menu-group-header') || e.target.closest('.site-control-btn');
        
        if (isMenuButton && !isDropdownHeader && window.innerWidth <= 768) {
            const sidebar = document.getElementById('main-sidebar');
            if (sidebar.classList.contains('open')) {
                toggleMobileSidebar();
            }
        }
    });
});

// القائمة الجانبية على الجوال: تُغلق بالسحب نحو الحافة، وبمفتاح Escape (إضافة إلى زر «إغلاق» والنقر على الخلفية)
window.addEventListener("DOMContentLoaded", () => {
    const sidebar = document.getElementById('main-sidebar');
    if (!sidebar) return;
    let startX = null, startY = null;
    sidebar.addEventListener('touchstart', (e) => { startX = e.touches[0].clientX; startY = e.touches[0].clientY; }, { passive: true });
    sidebar.addEventListener('touchend', (e) => {
        if (startX === null) return;
        const dx = e.changedTouches[0].clientX - startX;
        const dy = Math.abs(e.changedTouches[0].clientY - startY);
        startX = null;
        // القائمة على اليمين: السحب لليمين = إغلاق
        if (dx > 60 && dy < 50 && sidebar.classList.contains('open')) toggleMobileSidebar();
    }, { passive: true });
    document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && sidebar.classList.contains('open')) toggleMobileSidebar();
    });
});

// أخطاء غير ملتقطة (خاصة في الدوال غير المتزامنة): كانت تفشل بصمت فلا يدري المستخدم أن الإجراء لم يُحفظ.
// نعرض رسالة واحدة على الأكثر كل 6 ثوانٍ كي لا تتراكم.
let lastErrorToast = 0;
function reportUnexpectedError(err) {
    console.error('خطأ غير متوقع:', err);
    const kind = classifyError(err);
    if (kind === 'visual') return;          // خطأ في رسم مخطط: لا يمسّ البيانات، فلا نُقلق المستخدم (يبقى في سجل المطوّر)
    const now = Date.now();
    if (now - lastErrorToast < 6000) return;   // لا نكرر الإشعار خلال 6 ثوانٍ (والخطأ الصامت لا يستهلك هذه الفترة)
    lastErrorToast = now;
    showNotification(ERROR_MESSAGES[kind], kind === 'data' ? 'error' : 'warning');
}
window.addEventListener('unhandledrejection', (e) => reportUnexpectedError(e.reason));
window.addEventListener('error', (e) => {
    if (e.target && e.target !== window) return;                    // أخطاء تحميل ملفات خارجية (صورة/سكربت) لا تعني تعطل الإجراء
    if (/ResizeObserver loop/i.test(e.message || '')) return;       // ضجيج متصفح غير ضار
    reportUnexpectedError(e.error || e.message);
});
