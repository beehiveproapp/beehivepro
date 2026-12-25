// ==========================================
// ↩️ التراجع عن آخر إجراء (يُسجَّل في السجلات) — شريط يظهر بضع ثوانٍ بعد كل توثيق
// ==========================================
import { showNotification } from '../ui/notifications.js';

let last = null;     // { label, undo }
let timer = null;

function bar() {
    let el = document.getElementById('undo-bar');
    if (!el) {
        el = document.createElement('div');
        el.id = 'undo-bar';
        el.setAttribute('role', 'status');
        document.body.appendChild(el);
        enableSwipeToDismiss(el);
    }
    return el;
}

// السحب بالإصبع أفقياً (يميناً أو يساراً) مسافة تقارب نصف الشاشة يُخفي الشريط
function enableSwipeToDismiss(el) {
    let startX = null;
    let dx = 0;
    el.addEventListener('pointerdown', (e) => { startX = e.clientX; dx = 0; });
    el.addEventListener('pointermove', (e) => {
        if (startX === null) return;
        dx = e.clientX - startX;
        if (Math.abs(dx) < 10) return;   // حركة صغيرة = ضغطة عادية على «تراجع»
        el.setPointerCapture(e.pointerId);
        el.style.transform = `translateX(${dx}px)`;
        el.style.opacity = String(Math.max(0.3, 1 - Math.abs(dx) / window.innerWidth));
    });
    const end = (e) => {
        if (startX === null) return;
        startX = null;
        if (e.type === 'pointerup' && Math.abs(dx) >= window.innerWidth * 0.4) {
            last = null;
            hideUndoBar();
        }
        resetPosition(el);
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
}

function resetPosition(el) {
    el.style.transform = '';
    el.style.opacity = '';
}

/** يتراجع عن آخر إجراء مسجَّل (إن وُجد). يُرجع true عند النجاح. */
export async function undoLast() {
    const action = last; last = null;
    hideUndoBar();
    if (!action) return false;
    try {
        await action.undo();
        return true;
    } catch (err) {
        console.error(err);
        showNotification('تعذر التراجع عن الإجراء.', 'error');
        return false;
    }
}

export function hideUndoBar() {
    clearTimeout(timer);
    document.getElementById('undo-bar')?.classList.remove('show');
}

/** يسجّل إجراءً قابلاً للتراجع (آخر إجراء فقط). undo: دالة async تعيد الحال كما كان. */
export function registerUndo({ label, undo, duration = 15000 }) {
    last = { label, undo };
    const el = bar();
    resetPosition(el);
    el.innerHTML = '';
    const text = document.createElement('span');
    text.textContent = `تم: ${label}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = '↩️ تراجع';
    btn.addEventListener('click', async () => {
        const action = last; last = null;
        hideUndoBar();
        if (!action) return;
        btn.disabled = true;
        try {
            await action.undo();
            showNotification(`↩️ تم التراجع عن: ${action.label}`, 'success');
        } catch (err) {
            console.error(err);
            showNotification('تعذر التراجع عن الإجراء.', 'error');
        }
    });
    el.append(text, btn);
    el.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(() => { last = null; hideUndoBar(); }, duration);
}
