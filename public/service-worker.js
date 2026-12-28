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

// ==========================================
// لا تحديث تلقائي أبداً:
//  1) لا skipWaiting عند التثبيت: النسخة الجديدة تنتظر حتى يضغط المستخدم «تحديث الآن».
//  2) الجلب "من الكاش أولاً" لملفات التطبيق: يبقى التطبيق بنسختك الحالية حتى لو نُشر إصدار أحدث
//     وأنت متصل بالإنترنت. (كان "الشبكة أولاً" يجلب النسخة الجديدة بصمت عند أي إعادة تحميل.)
// ==========================================

// النسخة التي وافق عليها المستخدم هي وحدها التي تُعرض. المتصفح يُفعّل العامل الجديد من نفسه بعد
// إغلاق كل النوافذ، فنحفظ اسم كاش النسخة الموافَق عليها ولا ننتقل عنه إلا بزر «تحديث الآن».
const META_CACHE = 'beehive-meta';
const APPROVED_KEY = './__approved_version__';

const readApproved = () => caches.open(META_CACHE)
  .then((c) => c.match(APPROVED_KEY)).then((r) => (r ? r.text() : null));
const writeApproved = (name) => caches.open(META_CACHE)
  .then((c) => c.put(APPROVED_KEY, new Response(name)));
const pruneCaches = (keep) => caches.keys()
  .then((names) => Promise.all(names.filter((n) => !keep.includes(n)).map((n) => caches.delete(n))));

// التثبيت الأول: تنزيل ملفات هذه النسخة كلها إلى كاشها (الكل أو لا شيء)
// cache: 'reload' = الجلب من الخادم دائماً. (بدونه قد يُخزَّن index.html القديم من كاش المتصفح بعد النشر،
// فيشير لملفات لم تعد موجودة على الخادم.)
const precache = () => caches.open(CACHE_NAME)
  .then((cache) => cache.addAll(ASSETS_TO_CACHE.map((url) => new Request(url, { cache: 'reload' }))));

// تنزيل التحديث: ملفاً ملفاً، وكل ملف يكتمل يبقى محفوظاً فتستكمل المحاولة التالية الناقص فقط.
// ملفات assets/ أسماؤها تحمل بصمة محتواها، فما لم يتغيّر منها (كالخطوط) يُنسخ من النسخة الحالية بلا تنزيل.
const progressPorts = new Set();
let downloading = null;

const reportProgress = (done) => progressPorts.forEach((port) =>
  port.postMessage({ progress: { done, total: ASSETS_TO_CACHE.length } }));

// index.html غير المبصوم قد يكون من نشرٍ أحدث من هذه النسخة: نرفضه كي لا تُعتمد نسخة مختلطة
async function assertSameBuild(res) {
  const html = await res.clone().text();
  const refs = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.(?:js|css))"/g)];
  if (refs.some((m) => !ASSETS_TO_CACHE.includes('./' + m[1]))) throw new Error('index.html من نشر آخر');
}

async function downloadFile(cache, old, url) {
  const hashed = url.startsWith('./assets/');
  if (hashed && await cache.match(url, { ignoreVary: true })) return;
  const copy = hashed && old ? await old.match(url, { ignoreVary: true }) : null;
  if (copy) return cache.put(url, copy);

  // مهلة لكل ملف حتى لا يعلق التنزيل على اتصال متوقف
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), 3 * 60 * 1000);
  try {
    const res = await fetch(new Request(url, { cache: 'reload' }), { signal: abort.signal });
    if (!res.ok) throw new Error(url + ' ' + res.status);
    if (url === './index.html' || url === './') await assertSameBuild(res);
    await cache.put(url, res);
  } finally {
    clearTimeout(timer);
  }
}

async function downloadUpdate() {
  const cache = await caches.open(CACHE_NAME);
  const approved = await readApproved();
  const old = approved && approved !== CACHE_NAME && await caches.has(approved) ? await caches.open(approved) : null;
  let done = 0;
  for (const url of ASSETS_TO_CACHE) {
    await downloadFile(cache, old, url);
    reportProgress(++done);
  }
}

// تنزيل واحد في كل مرة: ضغطة ثانية (من نافذة أخرى) تنضم إليه
const downloadOnce = () => downloading
  || (downloading = downloadUpdate().finally(() => { downloading = null; }));

self.addEventListener('message', (event) => {
  const type = event.data?.type || event.data;
  const reply = (data) => event.ports?.[0]?.postMessage(data);

  if (type === 'VERSION_STATUS') {
    event.waitUntil(readApproved().then((name) => reply({ pending: !!name && name !== CACHE_NAME })));
  } else if (type === 'APPLY_UPDATE' || type === 'SKIP_WAITING') {   // SKIP_WAITING: ترسلها النسخ السابقة
    const isActive = self.registration.active === self.serviceWorker;
    // الموافقة أولاً ثم التنزيل: لا نعتمد النسخة إلا بعد اكتمال تنزيلها
    const port = event.data?.progress ? event.ports?.[0] : null;
    if (port) progressPorts.add(port);
    event.waitUntil(downloadOnce()
      .finally(() => progressPorts.delete(port))
      .then(() => writeApproved(CACHE_NAME))
      .then(() => (isActive ? pruneCaches([CACHE_NAME, META_CACHE]) : self.skipWaiting()))
      .then(() => reply({ ok: true }), () => reply({ ok: false })));
  }
});

// تثبيت عامل الخدمة: أول مرة فقط ننزّل الملفات هنا. عند وجود نسخة معتمدة لا ننزّل شيئاً
// حتى يضغط المستخدم «تحديث الآن» (حفاظاً على باقته).
self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const approved = await readApproved();
    if (approved && await caches.has(approved)) return;
    await precache();
  })());
});

// عند التفعيل نحذف الكاشات الزائدة، مع إبقاء النسخة الموافَق عليها والنسخة الجديدة
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    let approved = await readApproved();
    // أول مرة (أو ضاع كاش النسخة الموافَق عليها): نعتمد هذه النسخة
    if (!approved || !(await caches.has(approved))) {
      approved = CACHE_NAME;
      await writeApproved(approved);
    }
    await pruneCaches([approved, CACHE_NAME, META_CACHE]);
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  // طلبات Firebase والمواقع الخارجية: يتعامل معها المتصفح (فايربيس له نظامه الخاص للأوفلاين)
  const url = new URL(req.url);
  if (url.origin !== self.location.origin ||
      req.url.includes('firestore.googleapis.com') ||
      req.url.includes('googleapis.com')) {
    return;
  }

  // ملاحظات «ما الجديد» يجب أن تأتي من الشبكة دائماً: النسخة القديمة تعرض ما في النسخة الجديدة
  if (url.pathname.endsWith('/whats-new.json')) return;

  // ملفات التطبيق: من كاش هذا الإصدار تحديداً أولاً، وإن لم توجد فمن الشبكة.
  // (caches.match بلا اسم يفتّش في كل الكاشات بترتيب إنشائها، فقد يعرض الإصدار القديم لحظة التفعيل قبل حذف كاشه.)
  event.respondWith(
    readApproved().then((name) => caches.open(name || CACHE_NAME)).then((cache) =>
      // ignoreVary: بعض الخوادم ترسل «Vary: Origin» فلا يطابق الكاش ملفاته، وبعد نشر نسخة جديدة تتعلق الصفحة
      cache.match(req, { ignoreSearch: true, ignoreVary: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).catch(() => {
          // بلا إنترنت وطلب تنقّل: نعرض صفحة التطبيق المخزّنة
          if (req.mode === 'navigate') return cache.match('./index.html', { ignoreVary: true });
          return Response.error();
        });
      })
    )
  );
});

// ==========================================
// إشعارات التغييرات من الأجهزة الأخرى (Web Push)
// ==========================================
// تُرسلها دالة Firebase (مجلد functions) عند تسجيل بيانات من جهاز آخر. الإشعار
// تنبيه فقط؛ لا نجلب بيانات هنا، وتتحدث البيانات عند فتح التطبيق.

self.addEventListener('push', (event) => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (e) { payload = {}; }
  const title = payload.title || 'بيانات جديدة في منحلك';
  const options = {
    body: payload.body || 'سُجّلت تحديثات من جهاز آخر. افتح التطبيق لتصلك.',
    icon: 'icon-192.png',
    badge: 'icon-monochrome-72.png',
    tag: 'beehive-changes',   // الإشعارات المتتالية تحلّ محل بعضها بدل أن تتراكم
    renotify: true,
    lang: 'ar',
    dir: 'rtl',
  };
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // التطبيق أمام عينيك: مستمعوه يحدّثونه فوراً ولا حاجة لإشعار
    if (wins.some((w) => w.focused || w.visibilityState === 'visible')) return;
    await self.registration.showNotification(title, options);
  })());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (wins.length) {
      try { await wins[0].focus(); return; } catch (e) { /* نفتح نافذة جديدة */ }
    }
    await self.clients.openWindow(new URL('./index.html', self.registration.scope).href);
  })());
});
