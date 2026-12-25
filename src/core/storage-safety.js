// ==========================================
// سلامة البيانات: حماية التخزين + تتبّع آخر نسخة احتياطية + تذكير هادئ
// ==========================================
// بيانات المنحل تُحفظ على الجهاز فقط (ما لم تُفعَّل المزامنة)، فخسارتها أغلى ما قد يحدث.
//  - navigator.storage.persist(): يطلب من المتصفح ألا يحذف البيانات عند امتلاء ذاكرة الجهاز.
//  - تسجيل وقت آخر نسخة احتياطية وعرضه، وتذكير بسيط (مرة كل أسبوع كحد أقصى) إن طال الغياب.
import { DBHelper } from './db-helper.js';
import { showNotification } from '../ui/notifications.js';

const BACKUP_KEY = 'beehive-last-backup';
const REMIND_KEY = 'beehive-backup-reminded';
const REMIND_AFTER_DAYS = 14;
const REMIND_EVERY_DAYS = 7;
const DAY = 86400000;

const read = (k) => { try { return Number(localStorage.getItem(k)) || 0; } catch { return 0; } };
const write = (k, v) => { try { localStorage.setItem(k, String(v)); } catch { /* التخزين غير متاح */ } };

export const daysBetween = (from, now = Date.now()) => Math.floor((now - from) / DAY);

/** حالة حماية التخزين دون أي طلب (لا نافذة إذن): true/false، أو null إن لم يكن مدعوماً. */
export async function storageProtectionState() {
    try {
        if (!navigator.storage || !navigator.storage.persisted) return null;
        return await navigator.storage.persisted();
    } catch {
        return null;
    }
}

/** يطلب حماية التخزين من الحذف التلقائي، ويُستدعى بضغطة المستخدم فقط
 *  (Firefox يعرض نافذة إذن عند الطلب؛ لا نفاجئ المستخدم بها عند فتح التطبيق). */
export async function enablePersistentStorage() {
    try {
        if (!navigator.storage || !navigator.storage.persist) {
            showNotification('هذا المتصفح لا يدعم حماية التخزين. صدّر نسخة احتياطية دورياً.', 'info');
            return null;
        }
        const ok = await navigator.storage.persist();
        showNotification(ok ? '🛡️ تم. بيانات هاتفك محمية الآن.' : 'لم يوافق المتصفح على الحماية الآن. احفظ نسخة احتياطية، ثم جرّب لاحقاً.', ok ? 'success' : 'warning');
        refreshBackupStatus();
        return ok;
    } catch {
        return null;
    }
}

export function markBackupDone() {
    write(BACKUP_KEY, Date.now());
    refreshBackupStatus();
}

/** نص حالة النسخ الاحتياطي (يُختبر منفصلاً) */
export function backupStatusText(lastBackupMs, now = Date.now()) {
    if (!lastBackupMs) return 'آخر نسخة احتياطية: لم تُصدَّر بعد.';
    const d = daysBetween(lastBackupMs, now);
    return d <= 0 ? 'آخر نسخة احتياطية: اليوم ✅' : d === 1 ? 'آخر نسخة احتياطية: أمس.' : `آخر نسخة احتياطية: قبل ${d} ${d <= 10 ? 'أيام' : 'يوماً'}.`;
}

export function storageStatusText(persisted, signedIn) {
    if (persisted) return '🛡️ بيانات هاتفك محمية من الحذف التلقائي عند امتلاء الذاكرة.';
    return signedIn
        ? '⚠️ ما رُفع إلى حسابك محفوظ. أما ما سجّلته بلا إنترنت ولم يُرفع بعد فهو على هاتفك فقط، وقد يُحذف إذا امتلأت الذاكرة.'
        : '⚠️ بياناتك على هذا الهاتف فقط، وقد يحذفها المتصفح إذا امتلأت الذاكرة.';
}

export async function refreshBackupStatus() {
    const el = document.getElementById('backup-status');
    if (!el) return;
    const persisted = await storageProtectionState();
    // المسجَّل دخوله (وحسابه مفعّل) ما رُفع من بياناته محفوظ في حسابه، فنقول له ما المعرّض للضياع فعلاً
    const signedIn = !!document.getElementById('current-sync-status')?.classList.contains('signed-in');
    const storage = persisted === null ? '' : `<div>${storageStatusText(persisted, signedIn)}</div>`;
    const button = persisted === false
        ? '<button type="button" data-action="protect-storage" style="display:block;margin:8px 0;min-height:44px;">🛡️ احمِ بياناتي</button>'
        : '';
    const tip = persisted === null ? '' : '<div>احفظ نسخة احتياطية من وقت لآخر، فالحماية لا تفيد إذا مسحت بيانات المتصفح أو فقدت الهاتف.</div>';
    el.innerHTML = `<div>${backupStatusText(read(BACKUP_KEY))}</div>${storage}${button}${tip}`;
}

/** تذكير هادئ عند فتح التطبيق: فقط إن وُجدت بيانات، وطالت المدة، ولم نذكّر خلال الأسبوع الأخير */
export async function maybeRemindBackup() {
    try {
        const hives = await DBHelper.getAll('hives');
        if (!hives || hives.length === 0) return;
        const now = Date.now();
        const last = read(BACKUP_KEY);
        const stale = !last || daysBetween(last, now) >= REMIND_AFTER_DAYS;
        const recentlyReminded = read(REMIND_KEY) && daysBetween(read(REMIND_KEY), now) < REMIND_EVERY_DAYS;
        if (!stale || recentlyReminded) return;
        write(REMIND_KEY, now);
        showNotification(last
            ? `💾 مضى ${daysBetween(last, now)} يوماً على آخر نسخة احتياطية. صدّرها من الإعدادات ← الحساب والبيانات.`
            : '💾 لم تصدّر نسخة احتياطية بعد. صدّرها من الإعدادات ← الحساب والبيانات كي لا تضيع بياناتك.', 'info', 9000);
    } catch { /* لا نزعج المستخدم بخطأ تذكير */ }
}
