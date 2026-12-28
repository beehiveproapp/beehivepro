// ==========================================
// تصنيف الأخطاء غير المتوقعة: ما الذي يستحق إزعاج المستخدم؟
// ==========================================
//  - 'visual': خطأ في رسم مخطط أو شكل: لا يمسّ البيانات، فلا إشعار (نكتفي بالسجل التقني).
//  - 'data'  : خطأ في التخزين/قاعدة البيانات: قد يتصل بسلامة البيانات، فنُنبّه وننصح بنسخة احتياطية.
//  - 'other' : أي خطأ آخر: رسالة هادئة بلا تخويف.
const VISUAL = /(canvas is already in use|chart\.js|chartjs|getcontext|resizeobserver|failed to execute 'drawimage'|is not a registered (scale|controller|element))/i;
const DATA = /(indexeddb|quotaexceeded|quota exceeded|dberror|database|transaction (has )?(finished|aborted|inactive)|failed to execute '(put|add|delete|get|getall|open)'|storage)/i;

export function classifyError(err) {
    const text = [err?.name, err?.message, typeof err === 'string' ? err : ''].filter(Boolean).join(' ');
    if (DATA.test(text)) return 'data';
    if (VISUAL.test(text)) return 'visual';
    return 'other';
}

export const ERROR_MESSAGES = Object.freeze({
    data: 'تعذّر حفظ البيانات أو قراءتها. إن تكرر هذا فصدّر نسخة احتياطية من الإعدادات.',
    other: 'لم يكتمل الإجراء. حاول مرة أخرى.'
});
