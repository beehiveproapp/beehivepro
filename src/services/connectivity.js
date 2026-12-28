// ==========================================
// حالة الاتصال الفعلية بالإنترنت
// ==========================================
// navigator.onLine لا يُعتمد عليه وحده: Chrome وSamsung Browser يبلّغان «متصل» ما دام الجهاز موصولاً
// بشبكة (واي فاي بلا إنترنت مثلاً)، فيعرض التطبيق «متصل» والإنترنت مقطوع فعلاً. لذلك نجرّب
// الوصول فعلياً إلى خدمة Google التي يعتمد عليها التطبيق (طلب خفيف جداً بلا قراءة للرد)،
// ونعتمد نتيجته. المتصفح الذي يبلّغ «غير متصل» صراحةً نصدّقه فوراً بلا تجربة.

const PROBE_URL = 'https://firestore.googleapis.com/';
const PROBE_TIMEOUT_MS = 5000;
const POLL_ONLINE_MS = 30000;    // نتأكد دورياً أن الاتصال ما زال قائماً
const POLL_OFFLINE_MS = 5000;    // وحين ينقطع نعيد التجربة بسرعة لنلتقط عودته

const hasNavigator = () => typeof navigator !== 'undefined';

let online = hasNavigator() ? navigator.onLine !== false : true;
let checked = false;   // اكتملت أول تجربة وصول (قبلها حالتنا تخمين من المتصفح فقط)
let inflight = null;
let pollTimer = null;
let started = false;
const listeners = new Set();

export function isOnline() {
    return online && !(hasNavigator() && navigator.onLine === false);
}

// هل عرفنا الحالة فعلاً؟ (المتصفح قال «غير متصل» صراحةً، أو انتهت أول تجربة وصول)
export function hasChecked() {
    return checked || (hasNavigator() && navigator.onLine === false);
}

export function onChange(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
}

function setOnline(value) {
    if (value === online) return;
    online = value;
    listeners.forEach((fn) => { try { fn(value); } catch (e) { console.warn('connectivity listener failed:', e); } });
}

// يجرّب الوصول فعلياً ويُرجع true/false (ويحدّث الحالة ويُبلغ المستمعين إن تغيّرت)
export function probe({ fetchFn = (typeof fetch !== 'undefined' ? fetch : null), timeoutMs = PROBE_TIMEOUT_MS } = {}) {
    if (hasNavigator() && navigator.onLine === false) { setOnline(false); return Promise.resolve(false); }
    if (!fetchFn) return Promise.resolve(isOnline());
    if (inflight) return inflight;

    inflight = (async () => {
        const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
        const timer = setTimeout(() => controller && controller.abort(), timeoutMs);
        try {
            // no-cors: لا نحتاج قراءة الرد، يكفي أن الطلب وصل للخادم (حتى لو رجع 404)
            await fetchFn(PROBE_URL, { method: 'GET', mode: 'no-cors', cache: 'no-store', signal: controller ? controller.signal : undefined });
            checked = true;
            setOnline(true);
            return true;
        } catch {
            checked = true;
            setOnline(false);
            return false;
        } finally {
            clearTimeout(timer);
            inflight = null;
        }
    })();
    return inflight;
}

function schedulePoll() {
    clearTimeout(pollTimer);
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;   // لا نستهلك شيئاً والتطبيق مخفي
    pollTimer = setTimeout(async () => { await probe(); schedulePoll(); }, online ? POLL_ONLINE_MS : POLL_OFFLINE_MS);
}

export function startMonitoring() {
    if (started || typeof window === 'undefined') return;
    started = true;
    window.addEventListener('online', () => { probe(); });
    window.addEventListener('offline', () => setOnline(false));
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') probe();
        schedulePoll();
    });
    probe();
    schedulePoll();
}
