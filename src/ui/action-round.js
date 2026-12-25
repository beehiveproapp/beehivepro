// ==========================================
// 🚶 جولة الإجراء: تختار الإجراء مرة واحدة، ثم تمرّ على الخلايا بالترتيب: ✓ لكل خلية
// ==========================================
// كان تطبيق إجراء (مثل «+شمع أساس») على عدة خلايا يعني: تعليم كل خلية بمربع ثم فتح القائمة والاختيار.
// الآن: اختر الإجراء من الشاشة الأولى، ثم لكل خلية ضغطة «تم» (أو «تخطي»). كل خلية تُحفظ بسجلها الخاص
// عبر applyBulkAction نفسها (نفس الأتمتة والتراجع)، فلا يختلف شيء في النتيجة.
// إن علّمتَ خلايا بالمربعات قبل البدء فالجولة عليها فقط، وإلا فعلى كل خلايا الموقع.

import { escapeHtml } from '../core/utils.js';
import { undoLast } from '../core/undo.js';
import { showNotification } from './notifications.js';
import { pushBackGuard } from './back-guard.js';

function durationText(ms) {
    const s = Math.round(ms / 1000);
    const m = Math.floor(s / 60);
    return m > 0 ? `${m} دقيقة و${s % 60} ثانية` : `${s} ثانية`;
}

// نقرأ الإجراءات من القائمة نفسها حتى لا تختلف القائمتان أبداً
function readActions() {
    return [...document.querySelectorAll('#quick-actions-menu [data-action="quick-action"]')].map((el) => ({
        label: el.textContent.replace(/\s+/g, ' ').replace('(فوري)', '').trim(),
        frames: parseInt(el.dataset.frames, 10) || 0,
        message: el.dataset.message || '',
        stockType: el.dataset.stockType || null,
        stock: parseInt(el.dataset.stock, 10) || 0
    }));
}

export async function startActionRound(manager) {
    if (!manager) return;
    const menu = document.getElementById('quick-actions-menu');
    if (menu) menu.style.display = 'none';

    const selected = [...document.querySelectorAll('.hive-select-checkbox:checked')].map((cb) => parseInt(cb.dataset.hiveId, 10));
    const everyone = (await manager.loadHives()).sort((a, b) => a.hiveId - b.hiveId);
    let hives = selected.length ? everyone.filter((h) => selected.includes(h.hiveId)) : everyone;
    if (hives.length === 0) return showNotification('أضف خلية واحدة على الأقل لتبدأ الجولة.', 'info');

    const actions = readActions();
    let action = null;
    let idx = 0;
    let busy = false;
    let lastDoneIdx = null;
    const done = [];
    const t0 = Date.now();

    const root = document.createElement('div');
    root.id = 'round-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'جولة الإجراء');
    document.body.appendChild(root);
    document.body.classList.add('round-active');
    const releaseGuard = pushBackGuard(() => close());   // زر الرجوع يُنهي الجولة بدل الخروج من التطبيق

    const close = () => {
        releaseGuard();
        document.removeEventListener('keydown', onKey);
        document.body.classList.remove('round-active');
        root.remove();
        manager.refreshUI();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);

    function renderChooser() {
        root.innerHTML = `
            <div class="round-top">
                <button type="button" class="round-x" data-r="close" aria-label="إنهاء">✕ إنهاء</button>
                <span class="round-count">${selected.length ? `على المحدد (${hives.length})` : `على كل الخلايا (${hives.length})`}</span>
                <span></span>
            </div>
            <div class="round-card round-chooser">
                <h2>ما الإجراء الذي ستكرره؟</h2>
                <p class="round-last">تختاره مرة واحدة، ثم تضغط «تم» لكل خلية.</p>
                <div class="round-actions-grid">
                    ${actions.map((a, i) => `<button type="button" class="round-action-btn ${a.frames < 0 ? 'minus' : 'plus'}" data-act="${i}">${escapeHtml(a.label)}</button>`).join('')}
                </div>
            </div>`;
    }

    function render() {
        if (idx >= hives.length) return renderSummary();
        const h = hives[idx];
        const after = Math.max(1, h.frames + action.frames);
        root.innerHTML = `
            <div class="round-top">
                <button type="button" class="round-x" data-r="close" aria-label="إنهاء الجولة">✕ إنهاء</button>
                <span class="round-count">الخلية ${idx + 1} من ${hives.length}</span>
                ${lastDoneIdx !== null ? '<button type="button" class="round-undo" data-r="undo">↩️ تراجع</button>' : '<span></span>'}
            </div>
            <div class="round-bar"><div style="width:${Math.round((idx / hives.length) * 100)}%"></div></div>
            <div class="round-card">
                <div class="round-label">${escapeHtml(action.label)}</div>
                <div class="round-id">${escapeHtml(String(h.hiveId))}</div>
                <div class="round-last">الإطارات: ${h.frames} ← <strong>${after}</strong>${action.frames === 0 ? '' : ''}</div>
                ${h.notes ? `<div class="round-note-last">📝 ${escapeHtml(h.notes)}</div>` : ''}
            </div>
            <div class="round-actions">
                <button type="button" class="round-ok" data-r="apply">✓ تم: ${escapeHtml(action.label)}</button>
                <div class="round-secondary"><button type="button" data-r="skip">تخطي ⏭</button></div>
            </div>`;
    }

    function renderSummary() {
        const total = Date.now() - t0;
        root.innerHTML = `
            <div class="round-card round-summary">
                <div class="round-id">🎉</div>
                <h2>انتهت الجولة</h2>
                <p>«${escapeHtml(action.label)}» على <strong>${done.length}</strong> من ${hives.length} ${hives.length === 1 ? 'خلية' : 'خلايا'}${done.length < hives.length ? ` (تخطيتَ ${hives.length - done.length})` : ''}.</p>
                ${done.length ? `<p>الزمن: <strong>${durationText(total)}</strong></p>` : ''}
                <button type="button" class="round-ok" data-r="close">إغلاق</button>
            </div>`;
    }

    async function apply() {
        if (busy) return;
        busy = true;
        try {
            const h = hives[idx];
            await manager.applyBulkAction([h.hiveId], action.frames, action.message, action.stockType, action.stock);
            done.push(h.hiveId);
            lastDoneIdx = idx;
            idx += 1;
            render();
        } finally {
            busy = false;
        }
    }

    root.addEventListener('click', async (e) => {
        const pick = e.target.closest('[data-act]');
        if (pick) { action = actions[parseInt(pick.dataset.act, 10)]; render(); return; }
        const btn = e.target.closest('[data-r]');
        if (!btn) return;
        switch (btn.dataset.r) {
            case 'close': close(); break;
            case 'skip': if (!busy) { idx += 1; render(); } break;
            case 'apply': await apply(); break;
            case 'undo': {
                if (busy) break;
                busy = true;
                const ok = await undoLast();
                busy = false;
                if (ok && lastDoneIdx !== null) {
                    done.pop();
                    idx = lastDoneIdx;
                    lastDoneIdx = null;
                    // نعيد قراءة إطارات الخلايا بعد التراجع
                    const fresh = (await manager.loadHives()).sort((a, b) => a.hiveId - b.hiveId);
                    const ids = hives.map((x) => x.hiveId);
                    hives = fresh.filter((x) => ids.includes(x.hiveId));
                    render();
                }
                break;
            }
        }
    });

    renderChooser();
}
