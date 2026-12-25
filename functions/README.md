# دالة إشعارات التغييرات (Firebase Cloud Functions)

ترسل إشعاراً لأجهزة المستخدم الأخرى كلما سُجّلت أو عُدّلت بيانات (مواقع/خلايا/مهام) من جهاز آخر.
تعمل مع خيار «إشعارات التغييرات» في إعدادات التطبيق.

## متطلبات (مرة واحدة)
1. ترقية مشروع Firebase `beehivepro-450` إلى خطة **Blaze** (Firebase Console ← Upgrade).
   الاستخدام الصغير يدخل غالباً ضمن الحصة المجانية الشهرية، لكن الخطة تتطلب بطاقة دفع.
2. تثبيت أدوات Firebase على حاسوبك (يلزم Node 22):
   `npm install -g firebase-tools` ثم `firebase login`
3. افتح `functions/index.js` وغيّر `REGION` إلى موقع قاعدة Firestore عندك إن لم يكن `us-central1`
   (تجده في Firebase Console ← Firestore Database ← أعلى صفحة Data).

## النشر
من مجلد المشروع (حيث `firebase.json`):

```
cd functions && npm install && cd ..
firebase functions:secrets:set VAPID_PRIVATE_KEY     # الصق المفتاح الخاص حين يُطلب
firebase deploy --only functions
```

أثناء النشر يسألك عن `VAPID_SUBJECT`: اكتب بريدك بهذا الشكل `mailto:you@example.com`.

## ملاحظات
- المفتاح العام موجود في `src/config/push-config.js` وفي `functions/index.js` (يجب أن يتطابقا).
  لا تضع المفتاح الخاص في أي ملف ولا ترفعه إلى git.
- لإيقاف الإشعارات كلياً: `firebase functions:delete notifyHiveChange notifySiteChange notifyTaskChange`.
- الحد: إشعار واحد كحدٍّ أقصى في الدقيقة لكل مستخدم، ولا يُرسل إشعار للجهاز الذي أجرى التعديل.
- قواعد Firestore: يحفظ التطبيق اشتراك كل جهاز في `users/{uid}/settings/push_{deviceId}`
  (نفس مجموعة `settings` التي يكتب فيها التطبيق أصلاً، فلا حاجة لتعديل القواعد).
