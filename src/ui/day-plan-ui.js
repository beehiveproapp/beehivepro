// ==========================================
// 🗓️ شاشة «خطة اليوم»: تقول لك أي الخلايا تحتاجك اليوم، ولماذا، ثم تبدأ الجولة عليها بضغطة
// ==========================================
import { buildDayPlan, buildPlanText, walkOrder } from '../analytics/day-plan.js';
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { arabicHivesCount, escapeHtml } from '../core/utils.js';
import { startInspectionRound } from './inspection-round.js';
import { pushBackGuard } from './back-guard.js';
import { showNotification } from './notifications.js';

const COUNT_KEY = 'beehive-plan-count';
const OPTIONS = [5, 10, 20, 30];

export async function openDayPlan(manager) {
    if (!manager) return;
    const [hives, history, tasks, site] = await Promise.all([manager.loadHives(), manager.loadHistory(), manager.loadTasks(), DBHelper.get('sites', manager.siteId).catch(() => null)]);
    if (hives.length === 0) return showNotification('أضف خلية واحدة على الأقل لتظهر الخطة.', 'info');

    const cfg = { weak: state.recsConfig?.weakFramesThreshold ?? 3, strong: state.recsConfig?.swarmFramesThreshold ?? 7, intervalDays: state.recsConfig?.inspectIntervalDays ?? 14 };
    let count = parseInt(localStorage.getItem(COUNT_KEY), 10) || 10;
    count = Math.min(count, hives.length);
    let plan = null;

    const root = document.createElement('div');
    root.id = 'round-overlay';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-label', 'خطة اليوم');
    document.body.appendChild(root);
    document.body.classList.add('round-active');
    const releaseGuard = pushBackGuard(() => close());
    const close = () => {
        releaseGuard();
        document.removeEventListener('keydown', onKey);
        document.body.classList.remove('round-active');
        root.remove();
    };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    document.addEventListener('keydown', onKey);

    function compute() {
        plan = buildDayPlan(hives, history, tasks, { count, ...cfg });
    }

    function render() {
        compute();
        const opts = [...new Set([...OPTIONS.filter((n) => n < hives.length), hives.length])];
        const items = walkOrder(plan.picked);
        root.innerHTML = `
            <div class="round-top">
                <button type="button" class="round-x" data-p="close" aria-label="إغلاق">✕ إغلاق</button>
                <span class="round-count">🗓️ خطة اليوم</span>
                <span></span>
            </div>
            <div class="plan-head">
                <div class="plan-q">كم خلية ستفحص اليوم؟</div>
                <div class="plan-counts">${opts.map((n) => `<button type="button" class="plan-count${n === count ? ' on' : ''}" data-count="${n}">${n === hives.length ? `الكل (${n})` : n}</button>`).join('')}</div>
            </div>
            <div class="plan-list">
                ${items.map((p) => `
                    <div class="plan-item">
                        <div class="plan-id">${escapeHtml(String(p.hiveId))}</div>
                        <div class="plan-why">${p.reasons.length ? p.reasons.map((r) => `<div>${escapeHtml(r)}</div>`).join('') : '<div style="opacity:.7;">فحص دوري</div>'}</div>
                    </div>`).join('')}
                ${plan.rest.count ? `<div class="plan-rest">✅ الباقي (${arabicHivesCount(plan.rest.count)}) لا يحتاجك اليوم${plan.rest.freshCount ? ` — منها ${arabicHivesCount(plan.rest.freshCount)} فُحصت قبل أيام قليلة` : ''}.</div>` : ''}
            </div>
            <div class="round-actions">
                <button type="button" class="round-ok" data-p="start">🚶 ابدأ الجولة (${arabicHivesCount(items.length)})</button>
                <div class="round-secondary"><button type="button" data-p="share">📤 أرسل الخطة لعاملي</button></div>
            </div>`;
    }

    root.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-count]');
        if (c) { count = parseInt(c.dataset.count, 10); try { localStorage.setItem(COUNT_KEY, String(count)); } catch { /* التخزين غير متاح */ } render(); return; }
        const b = e.target.closest('[data-p]');
        if (!b) return;
        if (b.dataset.p === 'close') return close();
        if (b.dataset.p === 'start') {
            const ids = plan.picked.map((p) => p.hiveId);
            const reasons = Object.fromEntries(plan.picked.map((p) => [p.hiveId, p.reasons]));
            close();
            return startInspectionRound(manager, { hiveIds: ids, reasons });
        }
        if (b.dataset.p === 'share') {
            const text = buildPlanText(plan.picked, { siteName: site?.name || '' });
            try { if (navigator.share) { await navigator.share({ title: 'خطة اليوم', text }); return; } } catch (err) { if (err && err.name === 'AbortError') return; }
            try { await navigator.clipboard.writeText(text); showNotification('تم نسخ الخطة. الصقها في واتساب.', 'success'); }
            catch { showNotification('تعذر النسخ تلقائياً.', 'error'); }
        }
    });

    render();
}
