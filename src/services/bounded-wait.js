// ==========================================
// أدوات تمنع تعليق الواجهة بسبب عمليات السحابة
// ==========================================
// Firestore يُرجع وعد الكتابة (setDoc/deleteDoc) فقط بعد تأكيد الخادم؛ وبلا إنترنت أو مع اتصال
// ضعيف قد لا يصل التأكيد لدقائق (أو حتى يُعاد فتح التطبيق). الكتابة نفسها محفوظة في طابور الجهاز
// وتُرسل تلقائياً، فلا داعي لأن ننتظرها: الواجهة تعتمد على البيانات المحلية أولاً.

import { isOnline } from './connectivity.js';

export const CLOUD_WRITE_WAIT_MS = 5000;

// ينتظر الوعد بحدٍّ أقصى (بلا إنترنت: لا ينتظر أبداً). لا يرمي أخطاء الوعد؛ معالجتها عند صاحب الوعد.
export async function waitBounded(promise, { ms = CLOUD_WRITE_WAIT_MS, online = isOnline } = {}) {
    if (!online()) return false;
    let timer;
    const timeout = new Promise((resolve) => { timer = setTimeout(() => resolve(false), ms); });
    try {
        return await Promise.race([promise.then(() => true, () => true), timeout]);
    } finally {
        clearTimeout(timer);
    }
}

// ينفّذ fn على عناصر المصفوفة بتوازٍ محدود (بدل انتظار كل عملية سحابية على حدة بالتتابع)
export async function runLimited(items, limit, fn) {
    let next = 0;
    const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const index = next++;
            await fn(items[index], index);
        }
    });
    await Promise.all(workers);
}
