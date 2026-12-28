// ==========================================
// ملاحظات سريعة: صياغات جاهزة + ما تكتبه أنت غالباً (يتعلمه التطبيق من تاريخك)
// ==========================================
// وحدة نقية بلا DOM. الصياغات الجاهزة مكتوبة عمداً بالكلمات التي تقرؤها الأتمتة والتوصيات
// (مثل «تغذية» و«علاج» و«بيوت ملكية» و«شرسة»)، فتعمل القواعد دائماً ولا يفسدها خطأ إملائي في الكتابة.
// (ملاحظة: القواعد تقرأ الكلمة فقط ولا تفهم النفي؛ لذلك لا توجد صياغة جاهزة من نوع «لا فاروا».)

export const PRESET_NOTES = Object.freeze([
    { label: '✅ سليمة', text: 'الخلية سليمة.', group: 'state' },
    { label: '👑 ملكة نشيطة', text: 'ملكة نشيطة وحضنة منتظمة.', group: 'state' },
    { label: '🍬 تغذية', text: 'تمت التغذية بمحلول.', group: 'done' },
    { label: '🍞 عجينة', text: 'تمت التغذية بعجينة.', group: 'done' },
    { label: '🧴 رُصدت فاروا', text: 'رُصدت فاروا.', group: 'state' },
    { label: '💊 تم العلاج', text: 'تم العلاج بالشرائط.', group: 'done' },
    { label: '🐝 بيوت ملكية', text: 'ظهرت بيوت ملكية.', group: 'state' },
    { label: '😡 شرسة', text: 'الطائفة شرسة.', group: 'state' },
    { label: '📦 إضافة عاسلة', text: 'تم إضافة عاسلة.', group: 'done' },
    { label: '🍯 عسل ناضج', text: 'عسل ناضج جاهز للقطف.', group: 'state' }
]);

const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();

export const hasNote = (text, phrase) => norm(text).includes(norm(phrase));

/** يضيف الصياغة إن لم تكن موجودة، ويحذفها إن كانت موجودة (الضغط الثاني على الزر يلغيها). */
export function toggleNote(text, phrase) {
    const current = String(text || '');
    const p = norm(phrase);
    if (!p) return current;
    if (hasNote(current, p)) {
        return norm(current.replace(p, ' ').replace(/\s{2,}/g, ' '));
    }
    const base = norm(current);
    return base ? `${base} ${p}` : p;
}

const trunc = (t, n = 16) => (t.length > n ? `${t.slice(0, n).trim()}…` : t);

/**
 * أكثر ما كتبتَه تكراراً في فحوصك (نص الملاحظة كاملاً، مرتين فأكثر)، لتصير أزراراً.
 * يُهمل سجلات الأتمتة والملاحظات الطويلة، وما يطابق صياغة جاهزة.
 */
export function topNotes(records, { min = 2, limit = 4, maxLen = 70 } = {}) {
    const presetTexts = new Set(PRESET_NOTES.map((p) => norm(p.text)));
    const stats = new Map();
    (records || []).forEach((r) => {
        if (!r || r.source === 'automation') return;
        const t = norm(r.notes);
        if (!t || t.length > maxLen || presetTexts.has(t)) return;
        const s = stats.get(t) || { text: t, count: 0, last: 0 };
        s.count += 1;
        s.last = Math.max(s.last, new Date(r.date).getTime() || 0);
        stats.set(t, s);
    });
    return [...stats.values()]
        .filter((s) => s.count >= min)
        .sort((a, b) => (b.count - a.count) || (b.last - a.last))
        .slice(0, limit)
        .map((s) => ({ label: `⭐ ${trunc(s.text)}`, text: s.text, count: s.count, learned: true }));
}

/** القائمة النهائية للأزرار: ما تعلّمه التطبيق منك أولاً ثم الجاهزة (بحد أقصى limit). */
export function buildNoteChips(records, { limit = 12 } = {}) {
    return [...topNotes(records), ...PRESET_NOTES].slice(0, limit);
}
