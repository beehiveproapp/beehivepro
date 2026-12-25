// ==========================================
// 🚶 جولة الدعم: زوج واحد في كل شاشة، وضغطة واحدة إن كان ما فعلتَه هو المعتاد
// ==========================================
// الفكرة نفسها: بدل فتح نافذة بسؤالين لكل زوج ثم البحث عن الزوج التالي في البطاقة، يعرف التطبيق «المسار»
// (قائمة الأزواج)، ويقترح ما تفعله عادةً مع هاتين الخليتين، وتؤكد بضغطة أو تغيّر ما يلزم فقط.
// الحفظ يمرّ عبر executeBalancePair (نفس التحقق والتوثيق والتراجع)، فلا يختلف شيء في النتيجة.

import { AutomationEngine } from '../features/automation-engine.js';
import { REFILL, REFILL_LABELS, netFrameChange, normalizeChoices } from '../analytics/support-learning.js';
import { undoLast } from '../core/undo.js';
import { showNotification } from './notifications.js';
import { pushBackGuard } from './back-guard.js';
import { lockBackground } from './modal-inert.js';

function durationText(ms) {
    const s = Math.round(ms / 1000);
    const m = Math.floor(s / 60);
    return m > 0 ? `${m} دقيقة و${s % 60} ثانية` : `${s} ثانية`;
}

export async function startSupportRound(pairs, manager) {
    if (!manager || !Array.isArray(pairs) || pairs.length === 0) return;

    const t0 = Date.now();
    let idx = 0;
    let ctx = null;
    let choices = null;           // اختيارات الزوج الحالي
    let editing = false;
    let busy = false;
    let lastDoneIdx = null;       // لإتاحة التراجع عن آخر دعم
    const done = [];              // أزواج تم توثيقها
    const skipped = [];           // أزواج تخطيتها أو تغيّرت حالتها

    const root = document.createElement('div');
    root.id = 'round-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'جولة الدعم');
    document.body.appendChild(root);
    document.body.classList.add('round-active');
    const releaseGuard = pushBackGuard(() => close());   // زر الرجوع يُنهي الجولة بدل الخروج من التطبيق
    const unlockBackground = lockBackground(root);

    const close = () => {
        releaseGuard();
        document.removeEventListener('keydown', onKey);
        document.body.classList.remove('round-active');
        unlockBackground();
        root.remove();
        manager.refreshUI();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);

    const habitText = (s) => {
        const pulled = s.pulled ? 'سحب إطار من المستلمة' : 'لا سحب من المستلمة';
        return `${REFILL_LABELS[s.refill]} · ${pulled}`;
    };

    // يحمّل سياق الزوج الحالي؛ الأزواج التي تغيّرت حالتها تُتخطى تلقائياً
    async function loadCurrent() {
        while (idx < pairs.length) {
            const { donor, receiver } = pairs[idx];
            ctx = await AutomationEngine.getBalanceContext(donor, receiver, manager);
            if (ctx.ok) {
                choices = normalizeChoices(ctx.suggestion);
                editing = false;
                return;
            }
            skipped.push({ ...pairs[idx], reason: ctx.reason });
            idx += 1;
        }
        ctx = null;
    }

    function render() {
        if (!ctx) return renderSummary();
        const { donor, receiver, suggestion, hint } = ctx;
        const net = netFrameChange(choices);
        const dAfter = Math.max(1, donor.frames + net.donor);
        const rAfter = Math.max(1, receiver.frames + net.receiver);
        const changed = choices.refill !== normalizeChoices(suggestion).refill || choices.pulled !== normalizeChoices(suggestion).pulled;
        const radio = (name, value, label, checked) => `
            <label class="round-radio"><input type="radio" name="${name}" value="${value}" ${checked ? 'checked' : ''}><span>${label}</span></label>`;

        root.innerHTML = `
            <div class="round-top">
                <button type="button" class="round-x" data-r="close" aria-label="إنهاء الجولة">✕ إنهاء</button>
                <span class="round-count">الزوج ${idx + 1} من ${pairs.length}</span>
                ${lastDoneIdx !== null ? '<button type="button" class="round-undo" data-r="undo">↩️ تراجع</button>' : '<span></span>'}
            </div>
            <div class="round-bar"><div style="width:${Math.round((idx / pairs.length) * 100)}%"></div></div>
            <div class="round-card">
                <div class="round-label">دعم</div>
                <div class="round-pair"><span>${donor.hiveId}</span><i aria-label="إلى">←</i><span>${receiver.hiveId}</span></div>
                <div class="round-last">المانحة ${donor.hiveId}: ${donor.frames} إطار · المستلمة ${receiver.hiveId}: ${receiver.frames} إطار</div>
                <div class="round-habit">${hint ? '🧠 ' + hint : '🧠 لا خبرة سابقة مع هاتين الخليتين: الافتراضي بلا تعويض.'}</div>
                <div class="round-plan">${changed ? 'ما ستسجّله: ' : 'المعتاد: '}<strong>${habitText(choices)}</strong></div>
                <div class="round-result">بعد الدعم: خلية ${donor.hiveId} ← ${dAfter} · خلية ${receiver.hiveId} ← ${rAfter}</div>
                ${editing ? `
                <div class="round-edit">
                    <div class="round-q">هل سحبتَ إطاراً من الخلية ${receiver.hiveId}؟</div>
                    ${radio('rp', '0', 'لا — تغطي كل براويزها', choices.pulled === 0)}
                    ${radio('rp', '1', 'نعم — سحبتُ إطاراً منها', choices.pulled === 1)}
                    <div class="round-q">ماذا وضعتَ في الخلية ${donor.hiveId} بدل الإطار؟</div>
                    ${radio('rr', REFILL.NONE, 'لا شيء', choices.refill === REFILL.NONE)}
                    ${radio('rr', REFILL.FOUNDATION, 'برواز أساس', choices.refill === REFILL.FOUNDATION)}
                    ${radio('rr', REFILL.FROM_RECEIVER, 'الإطار المسحوب من المستلمة', choices.refill === REFILL.FROM_RECEIVER)}
                </div>` : ''}
            </div>
            <div class="round-actions">
                <button type="button" class="round-ok" data-r="save">${changed ? '✓ تم بالتعديل والتالي' : '✓ تم كما هو معتاد'}</button>
                <div class="round-secondary">
                    <button type="button" data-r="edit">✏️ ${editing ? 'إخفاء التعديل' : 'غيّر'}</button>
                    <button type="button" data-r="skip">تخطي ⏭</button>
                </div>
            </div>`;
    }

    function renderSummary() {
        const total = Date.now() - t0;
        root.innerHTML = `
            <div class="round-card round-summary">
                <div class="round-id">🎉</div>
                <h2>انتهت جولة الدعم</h2>
                <p>وثّقتَ <strong>${done.length}</strong> من ${pairs.length} ${pairs.length === 1 ? 'زوج' : 'أزواج'}${skipped.length ? ` (تخطيتَ ${skipped.length})` : ''}.</p>
                ${skipped.some((s) => s.reason) ? `<p class="round-last">${skipped.filter((s) => s.reason).map((s) => `${s.donor} ← ${s.receiver}: تغيّرت حالتهما`).join(' · ')}</p>` : ''}
                ${done.length ? `<p>الزمن: <strong>${durationText(total)}</strong></p>` : ''}
                <button type="button" class="round-ok" data-r="close">إغلاق</button>
            </div>`;
    }

    async function save() {
        if (busy || !ctx) return;
        busy = true;
        try {
            const { donor, receiver } = pairs[idx];
            const ok = await AutomationEngine.executeBalancePair(donor, receiver, manager, { choices, quiet: true });
            if (ok) {
                done.push(pairs[idx]);
                lastDoneIdx = idx;
                idx += 1;
                await loadCurrent();
                render();
            } else {
                showNotification('تعذر توثيق هذا الزوج.', 'error');
            }
        } finally {
            busy = false;
        }
    }

    async function skip() {
        skipped.push(pairs[idx]);
        idx += 1;
        await loadCurrent();
        render();
    }

    root.addEventListener('change', (e) => {
        if (!ctx || (e.target.name !== 'rp' && e.target.name !== 'rr')) return;
        const pulled = parseInt(root.querySelector('input[name="rp"]:checked')?.value, 10);
        const refill = root.querySelector('input[name="rr"]:checked')?.value;
        // التعويض بإطار من المستلمة يفرض أنه سُحب إطار منها (normalizeChoices)، وإلغاء السحب يلغي هذا التعويض
        choices = normalizeChoices({ refill: e.target.name === 'rp' && pulled === 0 && refill === REFILL.FROM_RECEIVER ? REFILL.NONE : refill, pulled });
        render();
    });

    root.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-r]');
        if (!btn) return;
        switch (btn.dataset.r) {
            case 'close': close(); break;
            case 'edit': editing = !editing; render(); break;
            case 'skip': if (!busy) await skip(); break;
            case 'save': await save(); break;
            case 'undo': {
                if (busy) break;
                busy = true;
                const ok = await undoLast();
                busy = false;
                if (ok && lastDoneIdx !== null) {
                    done.pop();
                    idx = lastDoneIdx;
                    lastDoneIdx = null;
                    await loadCurrent();
                    render();
                }
                break;
            }
        }
    });

    await loadCurrent();
    render();
}
