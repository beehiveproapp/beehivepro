// ==========================================
// إدارة مصادقة Firebase (واجهة تسجيل الدخول)
// ==========================================

import { initializeApp } from '../app/init.js';
import { getElement } from '../core/utils.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { hideModal, showModal, showNotification } from '../ui/notifications.js';

export function showFirebaseAuthModal() {
    showLoginView();
    getElement("firebase-modal").style.display = "flex";
}

export function hideFirebaseAuthModal() {
    getElement("firebase-modal").style.display = "none";
}

// ==========================================
// التبديل بين شاشة الدخول وشاشة "تفعيل الحساب مطلوب"
// داخل نفس نافذة مزامنة السحابة
// ==========================================
export function showLoginView() {
    getElement("auth-login-view").style.display = "block";
    getElement("auth-verify-view").style.display = "none";
}

export function showVerificationPendingView(email) {
    getElement("auth-login-view").style.display = "none";
    getElement("auth-verify-view").style.display = "block";
    getElement("verify-email-display").textContent = email || "-";
    getElement("verify-status-msg").textContent = "";
    getElement("firebase-modal").style.display = "flex";
}

export async function signInWithGoogle() {
    // لا نُخفي نافذة السحابة هنا يدوياً؛ يتولى مستمع onAuthStateChanged في
    // FirebaseHelper إخفاءها فقط عند نجاح الدخول فعلاً. هذا يمنع خللاً سابقاً
    // كان يُخفي النافذة ويكشف التطبيق حتى لو فشلت عملية الدخول أو أُلغيت.
    await FirebaseHelper.signInWithGoogle();
}

export async function signInWithEmail() {
    showModal({
        title: "تسجيل الدخول بالبريد الإلكتروني",
        message: "أدخل بيانات حسابك للمتابعة",
        customHTML: `
            <input type="email" id="email-input" placeholder="البريد الإلكتروني" style="margin-bottom: 15px;">
            <div class="password-wrapper">
                <input type="password" id="password-input" placeholder="كلمة المرور">
                <i class="fas fa-eye password-toggle-icon" data-action="toggle-password" data-target="password-input"></i>
            </div>
            <div style="text-align:left; margin-top:8px;">
                <a href="#" data-action="forgot-password" style="font-size:0.85em; color:var(--info-color);">نسيت كلمة المرور؟</a>
            </div>
        `,
        confirmText: "تسجيل الدخول",
        onConfirm: async () => {
            const email = getElement("email-input").value;
            const password = getElement("password-input").value;
            if (!email || !password) {
                return showNotification("الرجاء ملء جميع الحقول", "error");
            }
            const confirmBtn = getElement("modal-confirm-btn");
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الدخول...';
            try {
                await FirebaseHelper.signInWithEmail(email, password);
            } finally {
                hideModal();
            }
        }
    });
}

export function forgotPassword() {
    const currentEmail = getElement("email-input")?.value || "";
    hideModal();
    showModal({
        title: "إعادة تعيين كلمة المرور",
        message: "أدخل بريدك الإلكتروني وسنرسل لك رابط إعادة التعيين",
        customHTML: `<input type="email" id="reset-email-input" placeholder="البريد الإلكتروني" value="${currentEmail}">`,
        confirmText: "إرسال الرابط",
        onConfirm: async () => {
            const email = getElement("reset-email-input").value;
            if (!email) return showNotification("الرجاء إدخال البريد الإلكتروني", "error");
            const result = await FirebaseHelper.sendPasswordReset(email);
            showNotification(result.message, result.ok ? "success" : "error");
            if (result.ok) hideModal();
        }
    });
}

export async function signUpWithEmail() {
    showModal({
        title: "إنشاء حساب جديد",
        message: "يرجى تعيين كلمة مرور قوية (6 أحرف على الأقل). سيصلك رابط تفعيل على بريدك لتأكيد ملكيته.",
        customHTML: `
            <input type="email" id="new-email-input" placeholder="البريد الإلكتروني" style="margin-bottom: 15px;">
            <div class="password-wrapper" style="margin-bottom: 15px;">
                <input type="password" id="new-password-input" placeholder="كلمة المرور (6 أحرف على الأقل)">
                <i class="fas fa-eye password-toggle-icon" data-action="toggle-password" data-target="new-password-input"></i>
            </div>
            <div class="password-wrapper">
                <input type="password" id="new-password-confirm-input" placeholder="تأكيد كلمة المرور">
                <i class="fas fa-eye password-toggle-icon" data-action="toggle-password" data-target="new-password-confirm-input"></i>
            </div>
        `,
        confirmText: "إنشاء حساب",
        onConfirm: async () => {
            const email = getElement("new-email-input").value;
            const password = getElement("new-password-input").value;
            const passwordConfirm = getElement("new-password-confirm-input").value;
            if (!email || !password || !passwordConfirm) {
                return showNotification("الرجاء ملء جميع الحقول", "error");
            }
            if (password.length < 6) {
                return showNotification("كلمة المرور يجب أن تكون 6 أحرف على الأقل", "error");
            }
            if (password !== passwordConfirm) {
                return showNotification("كلمتا المرور غير متطابقتين", "error");
            }
            const confirmBtn = getElement("modal-confirm-btn");
            confirmBtn.disabled = true;
            confirmBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الإنشاء...';
            try {
                // محاولة إنشاء الحساب (سيُرسَل رابط تفعيل تلقائياً)
                await FirebaseHelper.signUpWithEmail(email, password);
            } finally {
                hideModal();
            }
            // لا نُغلق نافذة السحابة هنا؛ سيتولى مستمع onAuthStateChanged في
            // FirebaseHelper عرض شاشة "تفعيل الحساب مطلوب" تلقائياً لأن الحساب
            // الجديد ليس موثّقاً بعد.
        }
    });
}

export async function skipLogin() {
    hideFirebaseAuthModal();
    showNotification("يتم الآن العمل محلياً بدون مزامنة سحابية", "info");
    getElement("main-app-content").classList.remove("app-hidden");
    initializeApp();
}

export async function signOut() {
    await FirebaseHelper.signOut();
}

// ==========================================
// أزرار شاشة "تفعيل الحساب مطلوب"
// ==========================================
export async function checkVerification() {
    const statusMsg = getElement("verify-status-msg");
    statusMsg.textContent = "جاري التحقق...";
    const verified = await FirebaseHelper.checkVerificationNow();
    if (!verified) {
        statusMsg.textContent = "لم يتم تفعيل البريد بعد. تحقق من صندوق الوارد (وصندوق الرسائل غير المرغوبة) ثم حاول مجدداً.";
    }
}

export async function resendVerification() {
    const btn = getElement("resend-verification-btn");
    const label = getElement("resend-verification-text");
    const statusMsg = getElement("verify-status-msg");

    btn.disabled = true;
    const result = await FirebaseHelper.resendVerificationEmail();
    statusMsg.textContent = result.message;

    if (result.ok) {
        let remaining = 60;
        label.textContent = `يمكن الإعادة بعد ${remaining} ثانية`;
        const interval = setInterval(() => {
            remaining -= 1;
            if (remaining <= 0) {
                clearInterval(interval);
                label.textContent = "إعادة إرسال رابط التفعيل";
                btn.disabled = false;
            } else {
                label.textContent = `يمكن الإعادة بعد ${remaining} ثانية`;
            }
        }, 1000);
    } else {
        btn.disabled = false;
    }
}

export function continueLocallyUnverified() {
    FirebaseHelper.continueLocallyUnverified();
}

export function useDifferentAccount() {
    // خروج مباشر (بدون نافذة تأكيد) لأن المستخدم أصلاً في وسط عملية إعداد
    // الحساب ولم يدخل بعد للتطبيق؛ يسمح له بإعادة المحاولة ببريد صحيح.
    FirebaseHelper.signOut();
}

// ==========================================
// دالة تأكيد الخروج
// ==========================================
export function confirmSignOut() {
    showModal({
        title: "تسجيل الخروج",
        message: "هل أنت متأكد أنك تريد تسجيل الخروج؟ سيتم إيقاف المزامنة السحابية.",
        confirmText: "نعم، خروج",
        onConfirm: async () => {
            hideModal();
            await FirebaseHelper.signOut();
        },
        cancelText: "تراجع"
    });
}
