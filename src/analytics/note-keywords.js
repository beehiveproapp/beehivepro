// ==========================================
// قراءة الكلمات المفتاحية في الملاحظات مع فهم النفي
// ==========================================
// كانت القواعد تبحث عن الكلمة فقط، فجملة «لا توجد فاروا» كانت تُشغّل قاعدة الفاروا كأنها رُصدت.
// الآن تُتجاهل الكلمة إذا سبقها نافٍ في الجملة نفسها خلال ثلاث كلمات (لا، لم، ليس، بدون، عدم، غير، خالية...).
// الجمل تُفصل بالنقطة والفاصلة والسطر الجديد؛ فـ«لا توجد فاروا. تمت التغذية بمحلول.» تُقرأ كجملتين مستقلتين.

const NEGATORS = new Set([
    'لا', 'لم', 'لن', 'ليس', 'ليست', 'ليسوا', 'بدون', 'دون', 'عدم', 'غير', 'خال', 'خالي', 'خالية', 'خاليه',
    'مافي', 'ما', 'مفيش', 'ولا', 'ولم', 'وليس', 'وبدون', 'وعدم'
]);

const strip = (s) => String(s || '').replace(/[\u064B-\u0652\u0640]/g, '').toLowerCase();   // التشكيل والتطويل

/** هل تذكر الملاحظة إحدى الكلمات (دون أن تُنفى في جملتها)؟ */
export function hasKeyword(text, words, { window = 3 } = {}) {
    const clauses = strip(text).split(/[.،,;؛!؟?\n]+/);
    for (const clause of clauses) {
        for (const w of words) {
            const key = strip(w);
            let from = 0;
            for (;;) {
                const at = clause.indexOf(key, from);
                if (at === -1) break;
                const before = clause.slice(0, at).trim().split(/\s+/).filter(Boolean).slice(-window);
                const negated = before.some((tok) => NEGATORS.has(tok) || NEGATORS.has(tok.replace(/^[وف]/, '')));
                if (!negated) return true;
                from = at + key.length;
            }
        }
    }
    return false;
}
