// ==========================================
// إعداد «إشعارات التغييرات» في صفحة الإعدادات
// ==========================================

import { PushNotifications } from '../services/push-notifications.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { getElement } from '../core/utils.js';
import { showNotification } from './notifications.js';

const MSG_ON = 'مفعّلة: يصلك إشعار على هذا الهاتف حين يسجّل جهاز آخر بياناتٍ في حسابك. افتح التطبيق وأنت متصل لتصلك البيانات.';
const MSG_OFF = 'مطفأة: لن يصلك تنبيه عند تسجيل بيانات من جهاز آخر.';
const MSG_UNSUPPORTED = 'غير مدعومة على هذا الجهاز أو المتصفح. على آيفون تعمل فقط لتطبيق مثبّت على الشاشة الرئيسية (iOS 16.4 فأحدث).';
const MSG_BLOCKED = 'الإشعارات محظورة لهذا التطبيق في إعدادات المتصفح أو الهاتف. اسمح بها ثم أعد المحاولة.';

export function initPushUI() {
    const box = getElement('push-checkbox');
    const status = getElement('push-status');
    if (!box || !status) return;

    if (!PushNotifications.isSupported()) {
        box.checked = false;
        box.disabled = true;
        status.textContent = MSG_UNSUPPORTED;
        return;
    }
    box.checked = PushNotifications.isEnabled();
    status.textContent = box.checked ? MSG_ON : (PushNotifications.permission() === 'denied' ? MSG_BLOCKED : MSG_OFF);
}

export async function togglePushNotifications() {
    const box = getElement('push-checkbox');
    const status = getElement('push-status');
    if (!box || !status) return;

    if (!box.checked) {
        await PushNotifications.disable(FirebaseHelper.currentUser);
        status.textContent = MSG_OFF;
        return;
    }

    if (!FirebaseHelper.currentUser) {
        box.checked = false;
        status.textContent = 'سجّل الدخول بحسابك أولاً لتصلك الإشعارات.';
        showNotification('سجّل الدخول بحسابك أولاً', 'warning');
        return;
    }

    status.textContent = 'جاري التفعيل...';
    const result = await PushNotifications.enable(FirebaseHelper.currentUser);
    if (result.ok) {
        status.textContent = MSG_ON;
        showNotification('تم تفعيل إشعارات التغييرات', 'success');
        return;
    }

    box.checked = false;
    const reasons = {
        denied: MSG_BLOCKED,
        unsupported: MSG_UNSUPPORTED,
        offline: 'التفعيل يحتاج اتصالاً بالإنترنت. أعد المحاولة وأنت متصل.',
    };
    status.textContent = reasons[result.reason] || 'تعذر التفعيل على هذا الجهاز.';
}
