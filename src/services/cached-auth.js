// ==========================================
// قراءة المستخدم المسجَّل من التخزين المحلي لـ Firebase Auth
// ==========================================
// عند فتح التطبيق بإنترنت منقطع أو ضعيف، لا يُبلغ Firebase Auth عن حالة الدخول إلا بعد أن ينتهي
// من التحقق من الخادم (قد يمتد حتى نحو نصف دقيقة)، فيبدو التطبيق «غير مسجّل» رغم أنك مسجّل.
// نقرأ المستخدم المحفوظ على الجهاز فوراً لنعرض حالته الصحيحة، ثم يحلّ محله المستخدم الحقيقي
// حين يصل إشعار Firebase. لا ننشئ قاعدة البيانات إن لم تكن موجودة (حتى لا نُفسد تخزين Firebase).

export function readCachedAuthUser(apiKey) {
    return new Promise((resolve) => {
        if (typeof indexedDB === 'undefined' || !apiKey) { resolve(null); return; }
        let req;
        try { req = indexedDB.open('firebaseLocalStorageDb'); } catch { resolve(null); return; }
        req.onupgradeneeded = () => { try { req.transaction.abort(); } catch { /* لا شيء */ } };
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
        req.onsuccess = () => {
            const db = req.result;
            try {
                if (!db.objectStoreNames.contains('firebaseLocalStorage')) { db.close(); resolve(null); return; }
                const all = db.transaction('firebaseLocalStorage', 'readonly').objectStore('firebaseLocalStorage').getAll();
                all.onsuccess = () => {
                    db.close();
                    const rec = (all.result || []).find((r) => String(r.fbase_key || '').startsWith('firebase:authUser:' + apiKey));
                    const v = rec && rec.value;
                    if (!v || !v.uid) { resolve(null); return; }
                    resolve({
                        uid: v.uid,
                        email: v.email || null,
                        emailVerified: Boolean(v.emailVerified),
                        displayName: v.displayName || null,
                        providerData: Array.isArray(v.providerData) ? v.providerData : [],
                        isCachedUser: true,   // ليس كائن Firebase الحقيقي: للعرض وحفظ الصندوق الصادر فقط
                    });
                };
                all.onerror = () => { db.close(); resolve(null); };
            } catch { try { db.close(); } catch { /* لا شيء */ } resolve(null); }
        };
    });
}
