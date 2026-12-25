// ==========================================
// 🚶 جولة الفحص: خط إنتاج للفحص الروتيني (فكرة «حذف كل حركة لا حاجة لها»)
// ==========================================
// كان الفحص الروتيني لكل خلية: كتابة رقمها + النزول إلى زر الحفظ + الضغط. هنا يعرف التطبيق «المسار»:
// يمرّ على خلاياك بالترتيب، يعرض آخر حالة، وتحفظ الخلية التي لم يتغيّر فيها شيء بضغطة واحدة.
// الحفظ نفسه يمرّ عبر saveHive (نفس التحقق ومحرك الأتمتة والتراجع) فلا يختلف شيء في النتيجة.

import { escapeHtml } from '../core/utils.js';
import { undoLast } from '../core/undo.js';
import { showNotification } from './notifications.js';
import { pushBackGuard } from './back-guard.js';
import { lockBackground } from './modal-inert.js';
import { toggleNote } from '../analytics/note-habits.js';
import { chipsHtml, loadNoteChips } from './note-chips.js';

const isToday = (iso) => new Date(iso).toDateString() === new Date().toDateString();

function daysAgoText(iso) {
    const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
    if (days <= 0) return 'اليوم';
    if (days === 1) return 'أمس';
    if (days === 2) return 'قبل يومين';
    return days <= 10 ? `قبل ${days} أيام` : `قبل ${days} يوماً`;
}

function durationText(ms) {
    const s = Math.round(ms / 1000);
    const m = Math.floor(s / 60);
    return m > 0 ? `${m} دقيقة و${s % 60} ثانية` : `${s} ثانية`;
}

/**
 * options.hiveIds: جولة على هذه الخلايا فقط (من «خطة اليوم»)، وoptions.reasons: { رقم: [أسباب] } تُعرض على البطاقة.
 */
export async function startInspectionRound(manager, options = {}) {
    if (!manager) return;
    let all = (await manager.loadHives()).sort((a, b) => a.hiveId - b.hiveId);
    if (Array.isArray(options.hiveIds)) all = all.filter((h) => options.hiveIds.includes(h.hiveId));
    if (all.length === 0) return showNotification('أضف خلية واحدة على الأقل لتبدأ الجولة.', 'info');
    const reasons = options.reasons || {};

    // نبدأ من أول خلية لم تُفحص اليوم (إن فُحصت كلها اليوم نبدأ من الأولى). وفي جولة الخطة نبدأ من الأولى دائماً.
    let hives = all;
    let idx = options.hiveIds ? 0 : Math.max(0, all.findIndex((h) => !isToday(h.date)));
    const startIdx = idx;
    const t0 = Date.now();
    const saved = [];             // { hiveId, ms }
    let lastSaveAt = t0;
    let frames = 0;
    let noteOpen = false;
    let noteText = '';             // ملاحظة الخلية الحالية (من الأزرار أو الكتابة)
    let nextText = '';             // رسالة لنفسك للفحص القادم
    let nextOpen = false;
    const chips = await loadNoteChips(manager, 8);
    let busy = false;
    let lastSavedIdx = null;      // لإتاحة التراجع عن آخر حفظ

    const root = document.createElement('div');
    root.id = 'round-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'جولة الفحص');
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

    function render() {
        if (idx >= hives.length) return renderSummary();
        const h = hives[idx];
        if (frames === 0) frames = h.frames;
        const done = isToday(h.date);
        const changed = frames !== h.frames;
        const progress = Math.round((idx / hives.length) * 100);
        const stock = (h.honeyFrames > 0 || h.pollenFrames > 0)
            ? ` · عسل ${h.honeyFrames ?? '—'} · كرس ${h.pollenFrames ?? '—'}` : '';

        root.innerHTML = `
            <div class="round-top">
                <button type="button" class="round-x" data-r="close" aria-label="إنهاء الجولة">✕ إنهاء</button>
                <span class="round-count">الخلية ${idx + 1} من ${hives.length}</span>
                ${lastSavedIdx !== null ? '<button type="button" class="round-undo" data-r="undo">↩️ تراجع</button>' : '<span></span>'}
            </div>
            <div class="round-bar"><div style="width:${progress}%"></div></div>
            <div class="round-card">
                <div class="round-label">خلية رقم</div>
                <div class="round-id">${escapeHtml(String(h.hiveId))}</div>
                <div class="round-last">آخر فحص: ${escapeHtml(daysAgoText(h.date))}${done ? ' ✅' : ''}</div>
                <div class="round-last">${h.frames} إطار${h.queenYear ? ` · ملكة ${escapeHtml(String(h.queenYear))}` : ''}${stock}</div>
                ${h.nextNote ? `<div class="round-msg">📌 <strong>رسالتك لنفسك:</strong> ${escapeHtml(h.nextNote)}</div>` : ''}
                ${(reasons[h.hiveId] || []).length ? `<div class="round-why">🎯 لماذا اليوم: ${escapeHtml(reasons[h.hiveId].filter((r) => !r.startsWith('📌')).join(' · '))}</div>` : ''}
                ${h.notes ? `<div class="round-note-last">📝 ${escapeHtml(h.notes)}</div>` : ''}
                <div class="round-frames">
                    <button type="button" data-r="minus" aria-label="إنقاص إطار">−</button>
                    <div><strong>${frames}</strong><small>إطار${changed ? ` (كانت ${h.frames})` : ''}</small></div>
                    <button type="button" data-r="plus" aria-label="زيادة إطار">+</button>
                </div>
                <div class="note-chips round-chips" aria-label="ملاحظات سريعة">${chipsHtml(chips, noteText)}</div>
                ${nextOpen ? '<input id="round-next" type="text" maxlength="140" placeholder="رسالة لنفسك في الفحص القادم لهذه الخلية" value="' + escapeHtml(nextText) + '">' : (nextText ? '<div class="round-last">📌 للفحص القادم: ' + escapeHtml(nextText) + '</div>' : '')}
                ${noteOpen ? '<textarea id="round-note" rows="2" placeholder="ملاحظة على هذه الخلية (اختياري)">' + escapeHtml(noteText) + '</textarea>' : ''}
            </div>
            <div class="round-actions">
                <button type="button" class="round-ok" data-r="save">${changed ? '✓ حفظ بالتعديل والتالي' : '✓ تمام — نفس الحال'}</button>
                <div class="round-secondary">
                    <button type="button" data-r="next">📌 ${nextText || nextOpen ? 'للفحص القادم ✓' : 'للفحص القادم'}</button>
                    <button type="button" data-r="note">📝 ${noteOpen ? 'إخفاء الكتابة' : 'اكتب ملاحظة'}</button>
                    <button type="button" data-r="skip">تخطي ⏭</button>
                </div>
            </div>`;
        if (noteOpen) root.querySelector('#round-note')?.focus();
    }

    function renderSummary() {
        const total = Date.now() - t0;
        const avg = saved.length ? total / saved.length : 0;
        root.innerHTML = `
            <div class="round-card round-summary">
                <div class="round-id">🎉</div>
                <h2>انتهت الجولة</h2>
                <p>حفظتَ <strong>${saved.length}</strong> من ${hives.length - startIdx} خلية${saved.length < hives.length - startIdx ? ` (تخطيتَ ${hives.length - startIdx - saved.length})` : ''}.</p>
                ${saved.length ? `<p>الزمن: <strong>${durationText(total)}</strong><br>المتوسط: <strong>${durationText(avg)}</strong> لكل خلية.</p>` : ''}
                <button type="button" class="round-ok" data-r="close">إغلاق</button>
            </div>`;
    }

    async function save() {
        if (busy) return;
        busy = true;
        const h = hives[idx];
        const note = noteText.trim();
        const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
        try {
            await manager.prefillFromLast(h.hiveId);          // حالة الملكة من آخر فحص
            set('hive-id', h.hiveId);
            set('frames', frames);
            set('notes', note);
            set('next-note', nextText.trim());
            set('honey-frames', '');
            set('pollen-frames', '');
            await manager.saveHive();
            if (document.getElementById('hive-id')?.value !== '') {   // لم يُحفظ (فشل تحقق)
                showNotification('تعذر حفظ هذه الخلية.', 'error');
            } else {
                const now = Date.now();
                saved.push({ hiveId: h.hiveId, ms: now - lastSaveAt });
                lastSaveAt = now;
                lastSavedIdx = idx;
                next();
            }
        } finally {
            busy = false;
        }
    }

    function next() {
        idx += 1;
        frames = 0;
        noteOpen = false;
        noteText = '';
        nextText = '';
        nextOpen = false;
        render();
    }

    root.addEventListener('input', (e) => { if (e.target.id === 'round-note') noteText = e.target.value; if (e.target.id === 'round-next') nextText = e.target.value; });

    root.addEventListener('click', async (e) => {
        const chip = e.target.closest('[data-note]');
        if (chip) { noteText = toggleNote(noteText, chip.dataset.note); render(); return; }
        const btn = e.target.closest('[data-r]');
        if (!btn) return;
        switch (btn.dataset.r) {
            case 'close': close(); break;
            case 'plus': frames += 1; render(); break;
            case 'minus': frames = Math.max(1, frames - 1); render(); break;
            case 'note': noteOpen = !noteOpen; render(); break;
            case 'next': nextOpen = !nextOpen; render(); if (nextOpen) root.querySelector('#round-next')?.focus(); break;
            case 'skip': next(); break;
            case 'save': await save(); break;
            case 'undo': {
                if (busy) break;
                busy = true;
                const ok = await undoLast();
                busy = false;
                if (ok && lastSavedIdx !== null) {
                    saved.pop();
                    idx = lastSavedIdx;
                    lastSavedIdx = null;
                    frames = 0;
                    noteText = '';
                    nextText = '';
                    nextOpen = false;
                    // نعيد قراءة آخر حالة بعد التراجع (وفي جولة «خطة اليوم» نبقى على خلاياها فقط)
                    hives = (await manager.loadHives()).sort((a, b) => a.hiveId - b.hiveId)
                        .filter((h) => !Array.isArray(options.hiveIds) || options.hiveIds.includes(h.hiveId));
                    render();
                }
                break;
            }
        }
    });

    render();
}
