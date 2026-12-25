// ==========================================
// إشعارات التغييرات من الأجهزة الأخرى (Web Push)
// ==========================================
// عند التفعيل يشترك هذا الجهاز في إشعارات المتصفح ويحفظ اشتراكه في حسابك
// (users/{uid}/settings/push_{deviceId}). وحين يسجّل جهاز آخر بيانات، تُرسل
// دالة Firebase (مجلد functions) إشعاراً لهذا الجهاز؛ وعند فتح التطبيق تتحدث
// البيانات تلقائياً بالمستمعين المعتادين. لا تُجلب أي بيانات في الخلفية.

import { doc, setDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../config/firebase-config.js';
import { VAPID_PUBLIC_KEY } from '../config/push-config.js';
import { getDeviceId } from './device-id.js';

const FLAG_KEY = 'beehive_push';
const SAVED_KEY = 'beehive_push_saved';   // "uid|endpoint" آخر اشتراك حُفظ في السحابة
const CLOUD_TIMEOUT_MS = 10000;

function withTimeout(promise, ms) {
    return Promise.race([
        promise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
    ]);
}

function urlBase64ToUint8Array(base64) {
    const padding = '='.repeat((4 - (base64.length % 4)) % 4);
    const raw = atob((base64 + padding).replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

function subscriptionDocRef(uid) {
    return doc(db, 'users', uid, 'settings', 'push_' + getDeviceId());
}

export const PushNotifications = {
    isSupported() {
        return typeof window !== 'undefined'
            && 'serviceWorker' in navigator
            && 'PushManager' in window
            && 'Notification' in window;
    },

    isEnabled() {
        try {
            return localStorage.getItem(FLAG_KEY) === '1'
                && this.isSupported()
                && Notification.permission === 'granted';
        } catch { return false; }
    },

    permission() {
        return this.isSupported() ? Notification.permission : 'unsupported';
    },

    async _subscribe(reg) {
        const existing = await reg.pushManager.getSubscription();
        if (existing) return existing;
        return reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        });
    },

    async _saveToCloud(uid, sub) {
        const json = sub.toJSON();
        await withTimeout(setDoc(subscriptionDocRef(uid), {
            key: 'push_' + getDeviceId(),
            kind: 'push-subscription',
            deviceId: getDeviceId(),
            endpoint: json.endpoint,
            keys: json.keys,
            userId: uid,
            lastUpdated: serverTimestamp(),
        }), CLOUD_TIMEOUT_MS);
        try { localStorage.setItem(SAVED_KEY, uid + '|' + json.endpoint); } catch { /* لا شيء */ }
    },

    // يجب استدعاؤها مباشرة من ضغطة المستخدم (طلب الإذن يحتاج ذلك)
    async enable(user) {
        if (!this.isSupported()) return { ok: false, reason: 'unsupported' };
        if (!user) return { ok: false, reason: 'no-user' };

        const permission = await Notification.requestPermission();
        if (permission !== 'granted') return { ok: false, reason: 'denied' };

        let sub;
        try {
            const reg = await navigator.serviceWorker.ready;
            sub = await this._subscribe(reg);
            await this._saveToCloud(user.uid, sub);
        } catch (e) {
            console.warn('Push enable failed:', e);
            try { if (sub) await sub.unsubscribe(); } catch { /* لا شيء */ }
            return { ok: false, reason: e && e.message === 'timeout' ? 'offline' : 'error' };
        }
        try { localStorage.setItem(FLAG_KEY, '1'); } catch { return { ok: false, reason: 'storage' }; }
        return { ok: true };
    },

    async disable(user) {
        try { localStorage.removeItem(FLAG_KEY); localStorage.removeItem(SAVED_KEY); } catch { /* لا شيء */ }
        try {
            const reg = await navigator.serviceWorker.ready;
            const sub = await reg.pushManager.getSubscription();
            if (sub) await sub.unsubscribe();
        } catch { /* لا شيء */ }
        if (user) {
            try { await withTimeout(deleteDoc(subscriptionDocRef(user.uid)), CLOUD_TIMEOUT_MS); } catch { /* لا شيء */ }
        }
    },

    // عند تسجيل الخروج: نوقف إشعارات هذا الجهاز لحساب خرج منه
    async disableForSignOut(user) {
        if (localStorage.getItem(FLAG_KEY) === '1') await this.disable(user);
    },

    // عند فتح التطبيق/تسجيل الدخول: نتأكد أن اشتراك هذا الجهاز محفوظ لحساب المستخدم الحالي
    async refresh(user) {
        try {
            if (!user || !this.isEnabled()) return;
            const reg = await navigator.serviceWorker.ready;
            const sub = await this._subscribe(reg);
            const saved = localStorage.getItem(SAVED_KEY);
            if (saved !== user.uid + '|' + sub.endpoint) await this._saveToCloud(user.uid, sub);
        } catch (e) {
            console.warn('Push refresh failed:', e);
        }
    },
};
