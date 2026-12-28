// ==========================================
// استراتيجيات معالجة الفجوات الزمنية (Data Imputation)
// ==========================================
// يطبّق هذا الملف الجدول الوارد في التقرير المعماري لمقارنة ثلاث
// استراتيجيات لملء القيم المفقودة في سلسلة زمنية غير منتظمة.
//
// المُستخدمة فعلياً حالياً: LOCF فقط — لأن كل البيانات في هذا التطبيق
// مصدرها فحوصات يدوية للخلايا (عدد الإطارات، حالة الملكة...)، وهذه
// مقاييس "تتغير بتدخل أو حدث ملموس" وليست قراءات مستشعر مستمرة. افتراض
// نمو خطي (Linear Interpolation) خلال توقف شتوي كامل كان سيولّد بيانات
// وهمية تشوّه الرسم، لذلك LOCF هي الوحيدة المفعّلة في site-history.js.
//
// linearInterpolationFill و movingAverageFill موجودتان وجاهزتان لكنهما
// غير مستخدَمتين اليوم؛ الغرض منهما توثيق القرار المعماري ذاته وتجهيز
// الطريق ليوم تُضاف فيه بيانات مستشعرات مستمرة (وزن/حرارة كل 5 دقائق)
// كما ورد في قسم "الأداء المتقدم" من التقرير — عندها تُستبدل locfFill بهما
// لتلك المقاييس تحديداً دون تعديل بنية site-history.js نفسها.

/**
 * التعبئة الأمامية (Forward Fill): تسحب آخر قيمة معروفة للأمام حتى تتوفر
 * قراءة جديدة. مناسبة للمقاييس الفئوية/المستقرة نسبياً.
 * @param {*} previousValue آخر قيمة معروفة (أو undefined إن لم تظهر الخلية بعد)
 * @returns {*} نفس القيمة، بلا تغيير
 */
export function locfFill(previousValue) {
    return previousValue;
}

/**
 * الاستيفاء الخطي: يقدّر نقطة بين قيمتين معروفتين بافتراض معدل تغيّر ثابت.
 * مناسبة لبيانات المستشعرات المستمرة (حرارة، رطوبة، وزن) — غير مستخدمة
 * حالياً لعدم وجود هذا النوع من البيانات في هذا التطبيق بعد.
 * @param {number} beforeValue القيمة قبل الفجوة
 * @param {number} afterValue القيمة بعد الفجوة
 * @param {number} ratio موضع النقطة داخل الفجوة (0 = عند beforeValue، 1 = عند afterValue)
 */
export function linearInterpolationFill(beforeValue, afterValue, ratio) {
    return beforeValue + (afterValue - beforeValue) * ratio;
}

/**
 * متوسط متحرك: يُستخدم لتنعيم مقاييس دورية ذات بيانات تاريخية كثيفة.
 * غير مستخدمة حالياً لنفس سبب الاستيفاء الخطي أعلاه.
 * @param {number[]} surroundingValues القيم المحيطة بالفجوة
 */
export function movingAverageFill(surroundingValues) {
    if (!surroundingValues || surroundingValues.length === 0) return null;
    const sum = surroundingValues.reduce((a, b) => a + b, 0);
    return sum / surroundingValues.length;
}
