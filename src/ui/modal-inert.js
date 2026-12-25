// ==========================================
// عزل الخلفية أثناء الشاشات الكاملة (جولات الفحص والدعم)
// ==========================================
// الشاشة الكاملة تغطي التطبيق بصرياً، لكن قارئ الشاشة ولوحة المفاتيح كانا ما زالا يصلان إلى الصفحة خلفها.
// inert يمنع التركيز والنقر والقراءة على كل ما سوى الشاشة، والإشعارات تبقى ظاهرة ومقروءة.

const KEEP_IDS = new Set(['notification-container', 'undo-bar']);

export function lockBackground(overlay) {
    overlay.setAttribute('aria-modal', 'true');
    overlay.tabIndex = -1;
    const locked = [];
    [...document.body.children].forEach((el) => {
        if (el === overlay || el.tagName === 'SCRIPT' || KEEP_IDS.has(el.id) || el.hasAttribute('inert')) return;
        el.setAttribute('inert', '');
        locked.push(el);
    });
    overlay.focus();
    return () => locked.forEach((el) => el.removeAttribute('inert'));
}
