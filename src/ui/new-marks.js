// النقطة الحمراء: على رقم الخلية والمهمة المعدّلة من جهاز آخر، وعلى أزرار ما تغيّر في التحديث
// (محدّدة في targets داخل whats-new.json)، وتختفي عند الفتح أو الضغط.
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { escapeHtml } from '../core/utils.js';
import { getDeviceId } from '../services/device-id.js';

const KEY = 'beehive-new-marks', SINCE = 'beehive-new-since', SEEN = 'beehive-features-seen';
const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* التخزين ممتلئ أو محجوب */ } };
const marks = read(KEY, {});   // المفتاح ← { t: وقت التعديل, n: لم يُفتح بعد }
const since = read(SINCE, null) ?? Date.now();   // ما سبق أول تشغيل لا يُعدّ جديداً
write(SINCE, since);
let features = null, timer = 0;

export const markKey = (type, r) =>
    type === 'hives' ? `h:${r.siteId}:${r.hiveId}` : type === 'tasks' ? `k:${r.siteId}:${r.id}` : `s:${r.id}`;

export function noteRemote(type, record, removed = false) {
    const key = markKey(type, record);
    if (removed) delete marks[key];
    else {
        const t = record.lastUpdated?.toMillis?.() ?? 0;
        if (!record.deviceId || record.deviceId === getDeviceId() || t <= Math.max(since, marks[key]?.t ?? 0)) return;
        marks[key] = { t, n: 1 };
    }
    write(KEY, marks);
    schedule();
}

function seen(key) {
    if (!marks[key]?.n) return;
    marks[key].n = 0;
    write(KEY, marks);
    schedule();
}

const fresh = () => Object.keys(marks).filter((k) => /^[hk]:/.test(k) && marks[k].n);
const rowId = (row) => row.querySelector('.hive-select-checkbox')?.dataset.hiveId;

function paint() {
    const keys = fresh();
    document.querySelectorAll('.hive-select-checkbox').forEach((box) => {
        const on = keys.includes(`h:${state.activeSiteId}:${box.dataset.hiveId}`);
        box.closest('tr')?.querySelectorAll('.mobile-id-number, td[data-label="الرقم"]').forEach((el) => el.classList.toggle('has-new', on));
    });
    document.querySelectorAll('[data-action="delete-task"]').forEach((b) =>
        b.closest('li')?.querySelector('span')?.classList.toggle('has-new', keys.includes(`k:${state.activeSiteId}:${b.dataset.id}`)));
    const used = read(SEEN + ':targets', []);
    features?.targets.forEach((sel) =>
        document.querySelectorAll(sel).forEach((el) => el.classList.toggle('has-new', !used.includes(features.signature + sel))));
}

function schedule() {
    clearTimeout(timer);
    timer = setTimeout(() => { try { paint(); } catch (e) { console.warn(e); } }, 100);
}

// يحذف علامات ما لم يعد موجوداً حتى لا تبقى نقطة بلا عنصر
async function prune() {
    if (!fresh().length) return;
    const all = new Set();
    for (const type of ['hives', 'tasks']) (await DBHelper.getAll(type)).forEach((r) => all.add(markKey(type, r)));
    fresh().filter((k) => !all.has(k)).forEach((k) => delete marks[k]);
    write(KEY, marks);
    schedule();
}

function showFeatures() {
    const section = document.querySelector('.settings-section[data-section="general"]');
    if (!features || !section || read(SEEN, '') === features.signature) return;
    section.insertAdjacentHTML('afterbegin', `<div class="new-features"><strong>✨ الجديد في هذا الإصدار</strong><ul>${features.notes.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ul></div>`);
    write(SEEN, features.signature);
}

document.addEventListener('click', (e) => {
    const t = e.target;
    const row = t.closest('tr');
    if (row && rowId(row)) seen(`h:${state.activeSiteId}:${rowId(row)}`);
    const task = t.closest('li')?.querySelector('[data-action="delete-task"]');
    if (task) seen(`k:${state.activeSiteId}:${task.dataset.id}`);
    features?.targets.forEach((sel) => {
        if (t.closest(sel)) write(SEEN + ':targets', [...new Set([...read(SEEN + ':targets', []), features.signature + sel])]);
    });
    if (t.closest('[data-tab="settings-tab"]')) showFeatures();
    prune().catch(() => {});
    schedule();
}, true);

fetch('./whats-new.json', { cache: 'no-store' }).then((r) => r.json()).then((d) => {
    const version = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '';
    if (d.version !== version || !d.notes?.length) return;
    features = { notes: d.notes.map(String), targets: (d.targets || []).map(String), signature: version + '|' + d.notes.join('|') };
    schedule();
}).catch(() => {});

new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
schedule();
