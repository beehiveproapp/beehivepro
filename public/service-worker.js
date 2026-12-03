const CACHE_NAME = 'beehive-pro-v4-__BUILD_ID__'; // يُستبدل تلقائياً عند البناء

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './manifest.json',
  // ملفات الحزمة (assets/*): تُضاف تلقائياً عند البناء.
  // Firebase وChart.js وFont Awesome أصبحت الآن جزءاً من هذه الحزمة (مُدارة عبر npm)
  // بدلاً من روابط CDN خارجية، فلم تعد بحاجة لأن تُذكر هنا يدوياً.
  /*__PRECACHE_ASSETS__*/
];

// يسمح للصفحة بطلب تفعيل النسخة الجديدة فوراً بدل انتظار إغلاق كل التبويبات
// (تُستخدم مع نافذة "يوجد تحديث جديد" في register-sw.js)
self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// تثبيت عامل الخدمة وتخزين الملفات
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('Opened cache');
      return cache.addAll(ASSETS_TO_CACHE);
    })
  );
});

// تفعيل عامل الخدمة وتنظيف الكاش القديم (باستثناء كاش النماذج الثابت)
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            return caches.delete(cache);
          }
        })
      );
    })
  );
});

// استراتيجية الجلب (Network First, falling back to Cache)
// نحاول الاتصال بالإنترنت أولاً، إذا فشل نأخذ من الكاش
self.addEventListener('fetch', (event) => {
  // استثناء طلبات Firebase والمواقع الخارجية الديناميكية من الكاش الصارم
  if (event.request.url.includes('firestore.googleapis.com') || 
      event.request.url.includes('googleapis.com')) {
      return; // اترك المتصفح يتعامل معها (فايربيس لديه نظامه الخاص للأوفلاين)
  }

  event.respondWith(
    fetch(event.request)
      .catch(() => {
        return caches.match(event.request);
      })
  );
});