// ==========================================
// صفحة الإعدادات: التنقل بين الأقسام + فقاعات الشرح (؟)
// ==========================================

// ---------- التنقل بين أقسام الإعدادات ----------
export function showSettingsSection(sectionId) {
    const sections = document.querySelectorAll('.settings-section');
    if (![...sections].some(s => s.dataset.section === sectionId)) return;

    sections.forEach(s => s.classList.toggle('active', s.dataset.section === sectionId));
    document.querySelectorAll('.settings-nav-btn').forEach(btn => {
        const isActive = btn.dataset.section === sectionId;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
    });
    hideHelpTip();
}

// ---------- فقاعة الشرح (؟) ----------
let popover = null;
let currentBtn = null;

function ensurePopover() {
    if (popover) return popover;
    popover = document.createElement('div');
    popover.id = 'help-popover';
    popover.className = 'help-popover';
    popover.setAttribute('role', 'tooltip');
    popover.hidden = true;
    document.body.appendChild(popover);
    return popover;
}

function positionPopover(btn) {
    const r = btn.getBoundingClientRect();
    const p = popover.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;

    let left = r.left + r.width / 2 - p.width / 2;
    left = Math.max(8, Math.min(left, vw - p.width - 8));

    let top = r.bottom + 8;
    if (top + p.height > vh - 8) top = r.top - p.height - 8; // لا مساحة أسفلاً: اعرضها فوق الزر
    top = Math.max(8, top);

    popover.style.left = `${left}px`;
    popover.style.top = `${top}px`;
}

export function hideHelpTip() {
    if (popover) popover.hidden = true;
    if (currentBtn) {
        currentBtn.setAttribute('aria-expanded', 'false');
        currentBtn.removeAttribute('aria-describedby');
    }
    currentBtn = null;
}

export function toggleHelpTip(btn, event) {
    // منع تفعيل عنصر الإعداد المجاور أو طيّ القسم عند الضغط على (؟)
    if (event) { event.preventDefault(); event.stopPropagation(); }

    if (currentBtn === btn) return hideHelpTip();
    hideHelpTip();

    ensurePopover();
    popover.textContent = btn.dataset.help || '';
    popover.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    btn.setAttribute('aria-describedby', 'help-popover');
    currentBtn = btn;
    positionPopover(btn);
}

// إغلاق الفقاعة: ضغط خارجها، Escape، تمرير الصفحة، تغيير الحجم
document.addEventListener('click', (e) => {
    if (!currentBtn) return;
    if (e.target.closest('.help-tip') || e.target.closest('#help-popover')) return;
    hideHelpTip();
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hideHelpTip(); });
window.addEventListener('resize', hideHelpTip);
document.addEventListener('scroll', () => { if (currentBtn) hideHelpTip(); }, true);
