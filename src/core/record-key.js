// ==========================================
// معرّف فريد للسجلات الجديدة (الفحوص والمهام)
// الترقيم التسلسلي المحلي كان يعطي جهازين نفس الرقم، فيمسح رفع أحدهما سجل الآخر في السحابة.
// المعرّف رقمي: وقت الإنشاء بالمللي ثانية × 1000 + جزء عشوائي (يبقى ضمن Number.MAX_SAFE_INTEGER).
// ==========================================
const KEY_FIELDS = { hives: 'recordId', tasks: 'id' };

let last = 0;

export function newRecordKey() {
    const key = Date.now() * 1000 + Math.floor(Math.random() * 1000);
    last = key > last ? key : last + 1;   // لا يتكرر داخل الجهاز حتى في نفس المللي ثانية
    return last;
}

/** يُرجع نسخة من السجل بمعرّف فريد إن كان جديداً؛ السجل الذي له معرّف لا يتغيّر. */
export function withUniqueKey(storeName, value) {
    const field = KEY_FIELDS[storeName];
    return field && value[field] == null ? { ...value, [field]: newRecordKey() } : value;
}
