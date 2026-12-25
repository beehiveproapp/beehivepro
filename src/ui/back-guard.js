// ==========================================
// زر الرجوع (Back) يغلق النافذة المفتوحة بدل أن يُخرجك من التطبيق
// ==========================================
// التطبيق صفحة واحدة بلا تنقّل في سجل المتصفح، فكان زر الرجوع في الجوال يغادر التطبيق كله ولو كانت
// جولة الفحص أو نافذة مفتوحة. الآن كل نافذة/جولة/قائمة مفتوحة تضيف «خطوة» في السجل:
//  - زر الرجوع يغلق آخر ما فُتح فقط (ولا يغادر التطبيق).
//  - إن أُغلقت النافذة بزرّها فتُزال خطوتها من السجل كي لا يبقى رجوع «وهمي».
const stack = [];          // نوافذ مفتوحة (الأحدث أخيراً)
let silent = 0;            // عدد أحداث popstate التي سببناها نحن ويجب تجاهلها

/**
 * يسجّل نافذة مفتوحة. close: دالة تغلقها فعلاً. تُرجع دالة release تُستدعى عند إغلاقها بأي طريقة.
 */
export function pushBackGuard(close) {
    const entry = { close, popped: false };
    stack.push(entry);
    try { history.pushState({ beehiveGuard: true }, ''); } catch { /* بيئة بلا history */ }
    return function release() {
        const i = stack.indexOf(entry);
        if (i === -1) return;
        stack.splice(i, 1);
        if (!entry.popped) {              // أُغلقت بغير زر الرجوع: نزيل خطوتها من السجل
            silent += 1;
            try { history.back(); } catch { silent -= 1; }
        }
    };
}

window.addEventListener('popstate', () => {
    if (silent > 0) { silent -= 1; return; }
    const entry = stack[stack.length - 1];
    if (!entry) return;                   // لا نافذة مفتوحة: السلوك العادي
    entry.popped = true;
    stack.pop();
    entry.close();
});

export const openGuardCount = () => stack.length;
