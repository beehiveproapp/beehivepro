// ==========================================
// خوارزمية LTTB (Largest-Triangle-Three-Buckets)
// ==========================================
// المرجع: Sveinn Steinarsson — تقلّص أي سلسلة زمنية إلى عدد نقاط مستهدف
// مع الحفاظ على القمم والقيعان الحادة (التي تمثل أحداثاً استثنائية مثل
// التطريد) خلافاً لطرائق التبسيط الساذجة (EveryNth أو المتوسطات) التي
// تطمس هذه المعالم.
//
// دالة عامة ومستقلة عن سياق النحل بالكامل: مصممة لتصلح لأي سلسلة {x,y}
// مستقبلاً (بيانات مستشعرات الوزن/الحرارة كل 5 دقائق) بقدر صلاحيتها
// لسلسلة الأشهر المستخدمة حالياً في site-history.js. مع 12 نقطة شهرية
// كحد أقصى لكل بطاقة (انظر SPARKLINE_WINDOW_MONTHS) لن تُفعَّل عملياً
// اليوم (threshold=30 يتجاوز عدد النقاط المتاح)، لكنها جاهزة فوراً بلا
// أي تعديل إضافي يوم تُضاف بيانات مستشعرات كثيفة.

/**
 * يقلّص مصفوفة نقاط {x, y} إلى `threshold` نقطة تقريباً، محتفظاً دوماً
 * بالنقطة الأولى والأخيرة كما هما.
 * @param {{x:number, y:number}[]} data السلسلة الأصلية، مُرتّبة تصاعدياً حسب x
 * @param {number} threshold عدد النقاط النهائي المطلوب
 * @returns {{x:number, y:number}[]}
 */
export function lttbDownsample(data, threshold) {
    const n = data.length;
    if (!Number.isFinite(threshold) || threshold >= n || threshold <= 2) {
        return data.slice();
    }

    const sampled = [data[0]];
    // حجم الحزمة: يقسّم النقاط الوسطى (بلا الطرفين) على عدد الحزم المطلوبة
    const bucketSize = (n - 2) / (threshold - 2);
    let selectedIndex = 0; // مؤشر آخر نقطة مُختارة فعلياً (الرأس A للمثلث التالي)

    for (let i = 0; i < threshold - 2; i++) {
        // مدى الحزمة الحالية (تُختار النقطة الممثلة من داخلها)
        const bucketStart = Math.floor(i * bucketSize) + 1;
        const bucketEnd = Math.min(Math.floor((i + 1) * bucketSize) + 1, n - 1);

        // نقطة وهمية C = متوسط إحداثيات الحزمة التالية
        const nextStart = bucketEnd;
        const nextEnd = Math.min(Math.floor((i + 2) * bucketSize) + 1, n);
        let avgX = 0, avgY = 0, count = 0;
        for (let j = nextStart; j < nextEnd; j++) {
            avgX += data[j].x;
            avgY += data[j].y;
            count++;
        }
        if (count === 0) {
            avgX = data[n - 1].x;
            avgY = data[n - 1].y;
        } else {
            avgX /= count;
            avgY /= count;
        }

        const pointA = data[selectedIndex];

        // البحث عن النقطة B داخل الحزمة الحالية التي تُنتج أكبر مساحة مثلث (A, B, C)
        let maxArea = -1;
        let maxAreaIndex = bucketStart;
        for (let j = bucketStart; j < bucketEnd; j++) {
            const area = Math.abs(
                (pointA.x - avgX) * (data[j].y - pointA.y) -
                (pointA.x - data[j].x) * (avgY - pointA.y)
            ) * 0.5;
            if (area > maxArea) {
                maxArea = area;
                maxAreaIndex = j;
            }
        }

        sampled.push(data[maxAreaIndex]);
        selectedIndex = maxAreaIndex;
    }

    sampled.push(data[n - 1]);
    return sampled;
}
