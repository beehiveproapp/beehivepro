// ==========================================
// المربع الأخضر في لوحة المعلومات: حالة الاتصال + زر «مزامنة الآن»
// ==========================================
//  - مسجّل ومتصل بالإنترنت: أخضر «متصل: البريد».
//  - مسجّل وغير متصل: أحمر «غير متصل: البريد».
//  - غير مسجّل: أحمر «غير مسجّل»، والضغط عليه يفتح نافذة تسجيل الدخول.
//  - الضغط عليه وأنت مسجّل يزامن فوراً (يرفع التعديلات المعلّقة ويجلب أحدث بيانات الحساب).
// هذا المربع لا يغيّر شيئاً في البيانات من تلقاء نفسه؛ فقط يعرض الحالة.

import { FirebaseHelper } from '../services/firebase-helper.js';
import { showFirebaseAuthModal, showVerificationPendingView } from '../auth/auth-ui.js';
import { getElement } from '../core/utils.js';
import { showNotification } from './notifications.js';
import { hasChecked, isOnline, onChange, startMonitoring } from '../services/connectivity.js';

function paint(box, { cssClass, icon, text }) {
    box.className = 'auth-status ' + cssClass;
    const i = document.createElement('i');
    i.className = 'fas ' + icon;
    box.replaceChildren(i, document.createTextNode(' ' + text));
}

// يعرض الحالة الحالية للمربع. حساب بريده غير مفعّل لا نلمسه هنا: رسالته يضعها updateAuthUI.
export function renderConnectionBox() {
    const box = getElement('sync-status-indicator');
    if (!box || box.dataset.busy === '1') return;
    const user = FirebaseHelper.currentUser;

    if (user && !FirebaseHelper.isTrustedUser(user)) return;

    box.style.display = 'block';
    if (!user) {
        paint(box, { cssClass: 'offline', icon: 'fa-cloud', text: 'غير مسجّل — اضغط لتسجيل الدخول والمزامنة' });
    } else if (!hasChecked()) {
        // لم تنتهِ أول تجربة وصول بعد: لا نقول «متصل» تخميناً
        paint(box, { cssClass: 'signed-in', icon: 'fa-sync-alt fa-spin', text: 'جاري التحقق من الاتصال...' });
    } else if (isOnline()) {
        paint(box, { cssClass: 'signed-in', icon: 'fa-cloud', text: 'متصل: ' + user.email });
    } else {
        paint(box, { cssClass: 'offline', icon: 'fa-cloud', text: 'غير متصل: ' + user.email });
    }
}

export async function handleSyncButton() {
    const box = getElement('sync-status-indicator');
    const user = FirebaseHelper.currentUser;
    if (!box) return;
    if (!user) { showFirebaseAuthModal(); return; }
    if (!FirebaseHelper.isTrustedUser(user)) { showVerificationPendingView(user.email); return; }
    if (box.dataset.busy === '1') return;

    box.dataset.busy = '1';
    paint(box, { cssClass: 'signed-in', icon: 'fa-sync-alt fa-spin', text: 'جاري المزامنة...' });
    try {
        const result = await FirebaseHelper.syncNow();
        if (result.reason === 'offline') {
            showNotification('لا يوجد اتصال بالإنترنت. اتصل ثم اضغط للمزامنة', 'warning');
        } else if (result.ok && result.pendingFlushed) {
            showNotification('تمت المزامنة بنجاح', 'success');
        } else if (result.ok) {
            showNotification('وصلت بيانات السحابة، لكن بعض تعديلاتك لم تُرفع بعد وستُرفع عند توفر الاتصال', 'warning');
        } else {
            showNotification('تعذرت المزامنة الآن (الاتصال ضعيف أو الخادم لا يستجيب). حاول مرة أخرى', 'warning');
        }
    } finally {
        delete box.dataset.busy;
        renderConnectionBox();
    }
}

export function initConnectionBox() {
    // حالة الاتصال الفعلية (تجربة وصول حقيقية لا navigator.onLine وحده). عند عودة الإنترنت نُعيد
    // إرسال ما أُجري بلا اتصال ولم يُؤكَّد رفعه (لا يفعل شيئاً بلا حساب مسجّل).
    onChange((nowOnline) => {
        renderConnectionBox();
        if (nowOnline) FirebaseHelper.flushPending();
    });
    startMonitoring();
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') { renderConnectionBox(); FirebaseHelper.flushPending(); }
    });
    const box = getElement('sync-status-indicator');
    if (box) {
        box.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleSyncButton(); }
        });
    }
}
