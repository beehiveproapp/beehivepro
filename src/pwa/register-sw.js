// ==========================================
// تسجيل عامل الخدمة + نافذة التحديث الاختيارية
// ==========================================
// سياسة التحديث: لا يتحدّث التطبيق من تلقاء نفسه أبداً.
//  - عند فتح التطبيق (أو العودة إليه) وتوفّر نسخة جديدة تظهر نافذة اختيارية:
//    «تحديث الآن» أو «لاحقاً»، وفيها زر «ما الجديد» يعرض ملاحظات الإصدار.
//  - «لاحقاً» لا يغيّر شيئاً، وتظهر النافذة مجدداً في المرة القادمة التي تفتح فيها التطبيق.
//  - لا إعادة تحميل للصفحة إلا إذا ضغطتَ «تحديث الآن» في هذه الصفحة.
//  - لا تظهر النافذة وسط عمل: إن كانت نافذة أخرى مفتوحة أو تكتب في حقل، تُؤجَّل لفتحة قادمة.
//
// ملاحظات «ما الجديد» تأتي من public/whats-new.json (تُجلب من الشبكة دائماً، فتعرض النسخة
// القديمة ما في النسخة الجديدة قبل أن تُحدِّث). (أيقونة الشاشة الرئيسية يتولاها النظام نفسه.)

import { showModal, hideModal, showNotification } from '../ui/notifications.js';

const CURRENT_VERSION = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
const VERSION_KEY = 'beehive-app-version';
const UPDATED_KEY = 'beehive-just-updated';

let registration = null;
let pendingWorker = null;
let askedSinceOpen = false;
let userRequestedUpdate = false;

// ---- رقم الإصدار + تأكيد «تم التحديث» مرة واحدة بعد كل تحديث ----
window.addEventListener('DOMContentLoaded', () => {
    const el = document.getElementById('app-version');
    if (el && CURRENT_VERSION) el.textContent = `الإصدار ${CURRENT_VERSION}`;
    try {
        const last = localStorage.getItem(VERSION_KEY);
        const justUpdated = sessionStorage.getItem(UPDATED_KEY);
        sessionStorage.removeItem(UPDATED_KEY);
        if (justUpdated || (CURRENT_VERSION && last && last !== CURRENT_VERSION)) {
            setTimeout(() => showNotification('✅ تم التحديث', 'success', 6000), 800);
        }
        if (CURRENT_VERSION) localStorage.setItem(VERSION_KEY, CURRENT_VERSION);
    } catch { /* التخزين غير متاح */ }
});

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js')
            .then((reg) => {
                registration = reg;
                console.log('ServiceWorker registration successful with scope: ', reg.scope);
                watchForUpdates(reg);
            }, (err) => {
                console.log('ServiceWorker registration failed: ', err);
            });

        // نعيد تحميل الصفحة فقط إذا طلب المستخدم التحديث بنفسه في هذه الصفحة
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (!userRequestedUpdate || refreshing) return;
            refreshing = true;
            restart();
        });
    });
}

function restart() {
    try { sessionStorage.setItem(UPDATED_KEY, '1'); } catch { /* التخزين غير متاح */ }
    window.location.reload();
}

// يسأل عامل الخدمة ويُرجع ردّه، أو null إن لم يردّ
// المهلة تُحسب من آخر خبر تقدّم، لا من بداية الطلب
function ask(worker, type, timeout = 4000, onProgress) {
    return new Promise((resolve) => {
        const channel = new MessageChannel();
        let timer;
        const arm = () => { clearTimeout(timer); timer = setTimeout(() => resolve(null), timeout); };
        arm();
        channel.port1.onmessage = (e) => {
            if (e.data?.progress) { arm(); onProgress?.(e.data.progress); return; }
            clearTimeout(timer);
            resolve(e.data);
        };
        worker.postMessage({ type, progress: !!onProgress }, [channel.port2]);
    });
}

// شريط تقدّم يبقى ظاهراً حتى ينتهي التنزيل، دون أن يمنع استعمال التطبيق
function showProgress(p) {
    let box = document.getElementById('update-progress');
    if (!box) {
        box = document.createElement('div');
        box.id = 'update-progress';
        box.setAttribute('role', 'status');
        box.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 8px);z-index:100000;'
            + 'max-width:420px;margin:0 auto;padding:10px 14px;border-radius:10px;background:#1f2937;color:#fff;'
            + 'text-align:center;font-size:0.9em;box-shadow:0 4px 14px rgba(0,0,0,.35);pointer-events:none;';
        box.innerHTML = '<div></div><progress style="width:100%;height:8px;margin-top:6px;"></progress>';
        document.body.appendChild(box);
    }
    box.firstChild.textContent = `⏳ جارٍ تنزيل التحديث…${p ? ` ${p.done} من ${p.total}` : ''}`;
    if (p) Object.assign(box.lastChild, { max: p.total, value: p.done });
}
const hideProgress = () => document.getElementById('update-progress')?.remove();

async function applyUpdate(worker) {
    userRequestedUpdate = true;
    const wasActive = worker.state === 'activated';
    // الردّ يأتي بعد اكتمال التنزيل، لذلك المهلة طويلة لتناسب الإنترنت البطيء
    showProgress();
    const reply = await ask(worker, 'APPLY_UPDATE', 5 * 60 * 1000, showProgress);
    if (!reply?.ok) {
        userRequestedUpdate = false;
        hideProgress();
        showNotification('تعذّر تنزيل التحديث. تبقى على نسختك الحالية، والمحاولة التالية تكمل الناقص.', 'error', 14000);
    } else if (wasActive) restart();   // المنتظر يُعاد التشغيل عند controllerchange
}

// تأكيد قبل إعادة التشغيل؛ «رجوع» يعيد نافذة التحديث
function confirmUpdate(worker) {
    const cancel = document.getElementById('modal-cancel-btn');
    const back = () => setTimeout(() => promptUpdate(worker), 50);
    showModal({
        title: 'تحديث التطبيق',
        message: 'سيُنزَّل التحديث ثم يُعاد تشغيل التطبيق، وتبقى بياناتك محفوظة كما هي.',
        confirmText: 'استمرار',
        cancelText: 'رجوع',
        onConfirm: () => {
            cancel?.removeEventListener('click', back);
            hideModal();
            applyUpdate(worker);
        }
    });
    cancel?.addEventListener('click', back, { once: true });
}

// نسخة جديدة فُعّلت من نفسها بعد إغلاق التطبيق ولم يوافق المستخدم عليها بعد
async function checkUnapproved(reg) {
    const worker = reg.active;
    if (!worker || reg.waiting || !navigator.serviceWorker.controller) return;
    if ((await ask(worker, 'VERSION_STATUS'))?.pending) updateReady(worker);
}

function isBusy() {
    const modal = document.getElementById('custom-modal');
    const modalOpen = modal && getComputedStyle(modal).display !== 'none';
    const a = document.activeElement;
    const typing = a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.tagName === 'SELECT') && a.type !== 'checkbox' && a.type !== 'radio';
    const authOpen = document.getElementById('firebase-modal')?.style.display === 'flex';
    return !!(modalOpen || typing || authOpen);
}

function updateReady(worker) {
    pendingWorker = worker;
    offerUpdate();
}

// تُعرض النافذة مرة واحدة لكل «فتحة» للتطبيق، وبعد استقرار الواجهة قليلاً
function offerUpdate() {
    if (!pendingWorker || askedSinceOpen || userRequestedUpdate) return;   // لا نافذة أثناء التنزيل
    setTimeout(() => {
        if (!pendingWorker || askedSinceOpen || userRequestedUpdate || isBusy()) return;   // مشغول: تُؤجَّل للفتحة القادمة
        askedSinceOpen = true;
        promptUpdate(pendingWorker);
    }, 1500);
}

function watchForUpdates(reg) {
    // شاشة تسجيل الدخول تؤجّل نافذة التحديث؛ فنعرضها فور إغلاقها بدل انتظار فتحة قادمة
    const authModal = document.getElementById('firebase-modal');
    if (authModal) new MutationObserver(() => offerUpdate()).observe(authModal, { attributes: true, attributeFilter: ['style', 'class'] });

    // نسخة جديدة تنتظر بالفعل (نُزّلت في فتحة سابقة)
    if (reg.waiting) updateReady(reg.waiting);
    else checkUnapproved(reg);

    // نسخة جديدة بدأ تنزيلها أثناء فتح التطبيق
    reg.addEventListener('updatefound', () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener('statechange', () => {
            // "installed" + وجود controller نشط = تحديث فعلي وليس أول تثبيت
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) updateReady(newWorker);
        });
    });

    // كل عودة إلى التطبيق = «فتحة» جديدة: فحص صامت (بلا تنزيل لملفات التطبيق) ثم عرض النافذة إن وُجد تحديث
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') {
            askedSinceOpen = false;
        } else {
            reg.update().catch(() => {});
            offerUpdate();
        }
    });
}

async function fetchWhatsNew() {
    try {
        const res = await fetch('./whats-new.json', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        return { version: String(data.version || ''), notes: Array.isArray(data.notes) ? data.notes.map(String) : [] };
    } catch {
        return null;   // بلا إنترنت أو ملف غير متاح
    }
}

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function promptUpdate(worker) {
    const info = await fetchWhatsNew();
    const notes = info && info.notes.length ? info.notes : ['تحسينات وإصلاحات عامة.'];
    const versionLine = info?.version && info.version !== CURRENT_VERSION
        ? `الإصدار ${esc(info.version)} جاهز.` : 'نسخة جديدة من التطبيق جاهزة.';

    showModal({
        title: '🔄 يوجد تحديث جديد',
        message: `${versionLine} التحديث اختياري، ولن يُنزَّل أو يتغيّر شيء إلا إذا ضغطتَ «تحديث الآن».`,
        customHTML: `
            <details style="text-align:right;margin-bottom:10px;border:1px solid var(--border-color);border-radius:8px;padding:8px 10px;">
                <summary style="cursor:pointer;font-weight:bold;min-height:36px;display:flex;align-items:center;">✨ ما الجديد في هذا التحديث</summary>
                <ul id="whats-new-list" style="margin:8px 0 0;padding-inline-start:18px;max-height:220px;overflow-y:auto;font-size:0.88em;line-height:1.7;text-align:right;">
                    ${notes.map((n) => `<li style="margin-bottom:6px;">${esc(n)}</li>`).join('')}
                </ul>
            </details>
            <div style="text-align:right;font-size:0.85em;line-height:1.6;">
                💾 يُنصح بتصدير نسخة احتياطية قبل التحديث.
                <button type="button" id="update-export-btn" style="margin:8px 0 0;min-height:40px;width:100%;font-size:0.95em;">تصدير نسخة احتياطية</button>
            </div>`,
        confirmText: 'تحديث الآن',
        cancelText: 'لاحقاً',
        onConfirm: () => confirmUpdate(worker)
    });

    document.getElementById('update-export-btn')?.addEventListener('click', async () => {
        try {
            // التصدير يفتح نافذته الخاصة (نسخ/مشاركة) فتحلّ محل هذه؛ نُعيد نافذة التحديث عند إغلاقها
            const { exportData } = await import('../services/data-transfer.js');
            await exportData();
            const reopen = () => setTimeout(() => promptUpdate(worker), 0);
            document.getElementById('modal-cancel-btn')?.addEventListener('click', reopen, { once: true });
            document.querySelector('#custom-modal .modal-close-btn')?.addEventListener('click', reopen, { once: true });
        } catch (err) {
            console.error(err);
            showNotification('تعذر التصدير. جرّب من الإعدادات ← النسخ الاحتياطي.', 'error');
        }
    });
}
