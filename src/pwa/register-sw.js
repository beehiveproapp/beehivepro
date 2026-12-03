// ==========================================
// تسجيل عامل الخدمة + اكتشاف التحديثات
// ==========================================
// (لا يُسجَّل أثناء التطوير `npm run dev` حتى لا يتدخل الكاش مع التحديث الفوري)
//
// ملاحظة مهمة: هذا الملف يحل مشكلة "محتوى التطبيق ما يتحدث" (كود، تنسيقات،
// شاشات) عبر بانر داخل التطبيق يطلب من المستخدم الضغط للتحديث، بدل الاعتماد
// على إغلاق كل التبويبات أو مسح الكاش يدوياً.
//
// أما أيقونة الشاشة الرئيسية نفسها فهي حالة مختلفة تماماً ولا يمكن التحكم
// بها من كود الصفحة: على أندرويد، Chrome يبني WebAPK صغير وقت التثبيت،
// ويتحقق من manifest.json تلقائياً في الخلفية (عادة كل بضعة أيام عند فتح
// التطبيق وأنت متصل بالإنترنت) ويحدّث الأيقونة بنفسه بصمت دون أي إجراء من
// المستخدم ودون حذف/إعادة تثبيت — فقط تحتاج صبر يوم أو يومين مع فتح التطبيق
// وأنت أونلاين. على iOS، Safari لا يعيد فحص الأيقونة إطلاقاً بعد "إضافة
// للشاشة الرئيسية"، وإعادة الإضافة يدوياً هي الطريقة الوحيدة هناك — لا يوجد
// حل برمجي لهذا القيد.

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js')
            .then((registration) => {
                console.log('ServiceWorker registration successful with scope: ', registration.scope);
                watchForUpdates(registration);
            }, (err) => {
                console.log('ServiceWorker registration failed: ', err);
            });

        // إعادة تحميل الصفحة تلقائياً مرة واحدة فقط بعد تفعيل النسخة الجديدة
        let refreshing = false;
        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (refreshing) return;
            refreshing = true;
            window.location.reload();
        });
    });
}

function watchForUpdates(registration) {
    // حالة 1: يوجد إصدار جديد ينتظر التفعيل بالفعل (مثلاً تحديث حصل بينما
    // كان التطبيق مغلقاً ثم فُتح الآن)
    if (registration.waiting) {
        promptUpdate(registration.waiting);
    }

    // حالة 2: إصدار جديد بدأ التثبيت الآن بينما التطبيق مفتوح
    registration.addEventListener('updatefound', () => {
        const newWorker = registration.installing;
        if (!newWorker) return;

        newWorker.addEventListener('statechange', () => {
            // "installed" + وجود controller نشط = هذا تحديث فعلي، وليس أول تثبيت
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                promptUpdate(newWorker);
            }
        });
    });

    // تحقق دوري من وجود تحديث كل ما رجع المستخدم للتطبيق (مثلاً بعد فتحه من الخلفية)
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            registration.update().catch(() => {});
        }
    });
}

function promptUpdate(worker) {
    // استيراد ديناميكي لتفادي أي حلقة استيراد مبكرة قبل جاهزية باقي الوحدات
    import('../ui/notifications.js').then(({ showModal }) => {
        showModal({
            title: 'يوجد تحديث جديد',
            message: 'نسخة جديدة من التطبيق جاهزة. حدّث الآن للحصول على آخر الإصلاحات والتحسينات.',
            confirmText: 'تحديث الآن',
            cancelText: 'لاحقاً',
            onConfirm: () => {
                worker.postMessage('SKIP_WAITING');
            }
        });
    });
}
