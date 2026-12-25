// ==========================================
// أزرار الملاحظات السريعة: ضغطة بدل الكتابة (الإضافة تتم بالضغط، والضغط الثاني يلغيها)
// ==========================================
import { buildNoteChips, hasNote, toggleNote } from '../analytics/note-habits.js';
import { escapeHtml } from '../core/utils.js';

export function chipsHtml(chips, text) {
    return chips.map((c) => `<button type="button" class="note-chip${hasNote(text, c.text) ? ' active' : ''}${c.learned ? ' learned' : ''}" data-note="${escapeHtml(c.text)}">${escapeHtml(c.label)}</button>`).join('');
}

export async function loadNoteChips(manager, limit = 12) {
    try {
        return buildNoteChips(await manager.loadHistory(), { limit });
    } catch {
        return buildNoteChips([], { limit });
    }
}

// مجموعات القائمة المخفية في استمارة الفحص
const GROUPS = [['learned', 'تكتبها كثيراً'], ['state', 'حالة الخلية'], ['done', 'ما قمت به']];
const noIcon = (label) => label.replace(/^[^\p{L}\p{N}]+/u, '');

function panelHtml(chips, text, open) {
    const toggle = `<button type="button" class="note-toggle" data-toggle aria-expanded="${open}">${open ? '−' : '+'} ملاحظة جاهزة</button>`;
    if (!open) return toggle;
    const groups = GROUPS.map(([key, title]) => {
        const list = chips.filter((c) => (c.learned ? 'learned' : c.group) === key);
        if (!list.length) return '';
        const items = list.map((c) => ({ ...c, label: noIcon(c.label) }));
        return `<div class="note-group-title">${title}</div><div class="note-group note-group-${key}">${chipsHtml(items, text)}</div>`;
    }).join('');
    return `${toggle}<div class="note-panel">${groups}<button type="button" class="note-done" data-done>تم</button></div>`;
}

const boxes = new Map();   // containerId -> { textareaId, chips, grouped, open }

function paint(containerId) {
    const info = boxes.get(containerId);
    const box = document.getElementById(containerId);
    const area = info && document.getElementById(info.textareaId);
    if (!box || !area) return;
    box.classList.toggle('grouped', info.grouped);
    box.innerHTML = info.grouped ? panelHtml(info.chips, area.value, info.open) : chipsHtml(info.chips, area.value);
}

/** يعرض الأزرار تحت حقل ملاحظات (الفحص الجديد أو نافذة التعديل) ويربطها به. */
export async function mountNoteChips({ containerId, textareaId, manager, limit = 12, grouped = false }) {
    const box = document.getElementById(containerId);
    const area = document.getElementById(textareaId);
    if (!box || !area) return;
    const chips = await loadNoteChips(manager, limit);
    // تحديث الواجهة يعيد التركيب؛ لا نُغلق قائمة فتحها المستخدم
    boxes.set(containerId, { textareaId, chips, grouped, open: !!boxes.get(containerId)?.open });
    paint(containerId);
    if (!box.dataset.bound) {
        box.dataset.bound = '1';
        box.addEventListener('click', (e) => {
            if (e.target.closest('[data-toggle], [data-done]')) {
                const info = boxes.get(containerId);
                info.open = !!e.target.closest('[data-toggle]') && !info.open;
                paint(containerId);
                return;
            }
            const btn = e.target.closest('[data-note]');
            if (!btn) return;
            const a = document.getElementById(boxes.get(containerId).textareaId);
            a.value = toggleNote(a.value, btn.dataset.note);
            a.dispatchEvent(new Event('input', { bubbles: true }));
            paint(containerId);
        });
        area.addEventListener('input', () => paint(containerId));
    }
}

/** تحديث حالة الأزرار بعد تفريغ الحقل برمجياً (clearInputs لا يطلق حدث input) */
export function syncNoteChips(containerId = 'note-chips') {
    const info = boxes.get(containerId);
    if (info) info.open = false;   // بعد الحفظ تُطوى القائمة للخلية التالية
    paint(containerId);
}
