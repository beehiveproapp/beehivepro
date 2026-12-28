// ==========================================
// إرسال العمليات المعلّقة (الصندوق الصادر) إلى السحابة
// ==========================================
// منطق معزول عن Firebase ليسهل اختباره: send(op) يبدأ الكتابة ويُرجع وعدها، وack(op) يزيل العملية
// من الصندوق. لا نُزيل العملية إلا بعد تأكيد الخادم؛ وبلا تأكيد تبقى لمحاولة لاحقة.

import { runLimited, waitBounded } from './bounded-wait.js';

export async function flushOps({ ops, send, ack, concurrency = 15, waitMs }) {
    let started = 0;
    await runLimited(ops, concurrency, async (op) => {
        try {
            const write = send(op);
            write.then(
                () => ack(op),
                // مرفوضة نهائياً بالصلاحيات: إعادتها كل مرة لا تفيد
                (error) => { if (error && error.code === 'permission-denied') ack(op); },
            );
            started++;
            await waitBounded(write, waitMs ? { ms: waitMs } : undefined);
        } catch (error) {
            console.warn('flushOps: send failed', error);
        }
    });
    return started;
}
