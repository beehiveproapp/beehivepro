// يُفحص ملف الاستيراد كاملاً قبل كتابة أي شيء، فإما أن يُقبل كله أو يُرفض كله.
const FREE_TEXT_KEY = /notes?|text|name|queenYear/i;   // نص يكتبه المستخدم: يُنقّى عند العرض
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function hasMarkup(value, key = '') {
    if (typeof value === 'string') return !FREE_TEXT_KEY.test(key) && /[<"]/.test(value);
    if (value && typeof value === 'object') {
        return Object.entries(value).some(([k, v]) => hasMarkup(v, Array.isArray(value) ? key : k));
    }
    return false;
}

const RULES = {
    sites: (s) => typeof s.name === 'string' && s.name.trim() !== '' && s.id != null,
    hives: (h) => /^\d+$/.test(String(h.hiveId)),
    tasks: () => true,
    settings: (s) => typeof s.key === 'string' && s.key !== ''
};

export function validateImport(data) {
    const fail = () => { throw new Error("تنسيق الملف غير صالح أو تالف."); };
    if (!isObject(data)) fail();
    for (const [store, isValid] of Object.entries(RULES)) {
        if (!Array.isArray(data[store])) fail();
        // إعدادات التطبيق قد تحمل نصوصاً داخل value ولا تُعرض كـ HTML
        if (!data[store].every((r) => isObject(r) && isValid(r) && (store === 'settings' || !hasMarkup(r)))) fail();
    }
}
