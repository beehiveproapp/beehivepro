// ==========================================
// «الصندوق الصادر»: سجل محلي دائم لما لم يُرفع بعد (قاعدة بيانات منفصلة beehive-outbox).
// لا تُحذف العملية إلا بعد تأكيد السحابة، ويُعاد إرسالها عند فتح التطبيق أو عودة الإنترنت.
// ==========================================

const OUTBOX_DB = 'beehive-outbox';

let seq = 0;

function openOutbox() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(OUTBOX_DB, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('ops')) db.createObjectStore('ops', { keyPath: 'key' });
            if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function run(storeName, mode, fn) {
    const db = await openOutbox();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(storeName, mode);
            const result = fn(tx.objectStore(storeName));
            tx.oncomplete = () => resolve(result && 'result' in result ? result.result : undefined);
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
        });
    } finally {
        db.close();
    }
}

export const Outbox = {
    // العمليات المعلّقة لحساب معيّن (وتُحذف عمليات الحسابات الأخرى)
    async listPending(uid) {
        try {
            const all = (await run('ops', 'readonly', (s) => s.getAll())) || [];
            const foreign = all.filter((o) => o.uid !== uid);
            if (foreign.length) {
                await run('ops', 'readwrite', (s) => { foreign.forEach((o) => s.delete(o.key)); return null; });
            }
            return all.filter((o) => o.uid === uid);
        } catch { return []; }
    },

    async clear() {
        try { await run('ops', 'readwrite', (s) => s.clear()); } catch { /* لا شيء */ }
    },

    // يضيف عملية للصندوق (آخر عملية لنفس المستند تحلّ محل السابقة)
    async enqueue({ op, collection, docId, data, uid, deviceId }) {
        const token = `${Date.now()}-${++seq}`;
        const clean = data ? JSON.parse(JSON.stringify(data)) : null;
        await run('ops', 'readwrite', (s) => s.put({
            key: `${collection}/${docId}`, op, collection, docId: String(docId), data: clean, uid, deviceId, token,
        }));
        return token;
    },

    // يزيل العملية بعد نجاح الرفع من الصفحة، فقط إن لم تُستبدل بأحدث منها
    async ack(collection, docId, token) {
        const key = `${collection}/${docId}`;
        try {
            const db = await openOutbox();
            await new Promise((resolve) => {
                const tx = db.transaction('ops', 'readwrite');
                const store = tx.objectStore('ops');
                const getReq = store.get(key);
                getReq.onsuccess = () => {
                    if (getReq.result && getReq.result.token === token) store.delete(key);
                };
                tx.oncomplete = tx.onerror = tx.onabort = () => { db.close(); resolve(); };
            });
            } catch { /* لا شيء */ }
    },
};
