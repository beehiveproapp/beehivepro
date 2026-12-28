// ==========================================
// 📈 تقدّمك + 🌱 ملخص الموسم + 📤 مشاركة تقرير المنحل (الرئيسية)
// ==========================================
import { buildHiveProfiles } from '../analytics/support-learning.js';
import { buildSiteReport, computeProgress, seasonSummary } from '../analytics/progress.js';
import { reportModel } from '../analytics/report-model.js';
import { drawReport, showReportDialog } from './report-image.js';
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { arabicHivesCount, escapeHtml } from '../core/utils.js';
import { showModal, showNotification } from './notifications.js';

// سطر واحد بالأيام الفعلية؛ أرقام الخلايا مفصلة في تقرير المشاركة
function inspectionLine(ages) {
    const done = ages.filter((g) => g.days !== null);
    const never = ages.find((g) => g.days === null)?.ids.length ?? 0;
    const count = done.reduce((n, g) => n + g.ids.length, 0);
    const parts = [];
    if (done.length === 1) parts.push(`فُحصت ${count} خلية: ${done[0].label}`);
    else if (done.length) parts.push(`فُحصت ${count} خلية: الأحدث ${done[0].label}، والأقدم ${done.at(-1).label}`);
    if (never) parts.push(`لم تُفحص بعد: ${never}`);
    return parts.join(' · ');
}

async function gather(manager) {
    const [hives, history, site] = await Promise.all([manager.loadHives(), manager.loadHistory(), DBHelper.get('sites', manager.siteId).catch(() => null)]);
    return { hives, history, siteName: site?.name || '' };
}

const cfg = () => ({ weak: state.recsConfig?.weakFramesThreshold ?? 3, strong: state.recsConfig?.swarmFramesThreshold ?? 7 });

export async function renderProgressCard(manager) {
    const box = document.getElementById('progress-card');
    if (!box) return;
    const { hives, history } = await gather(manager);
    if (hives.length === 0) { box.innerHTML = ''; box.style.display = 'none'; return; }
    box.style.display = '';
    const p = computeProgress(hives, history);
    const trend = p.compared > 0
        ? `📈 ازدادت <strong>${p.grew}</strong> · ثبتت <strong>${p.held}</strong> · تراجعت <strong>${p.fell}</strong> <small>(خلال 30 يوماً، من ${arabicHivesCount(p.compared)} قابلة للمقارنة)</small>`
        : '📈 تظهر هنا حركة قوة الخلايا بعد فحصين متباعدين لكل خلية.';
    const months = p.inspectionsThisMonth + p.inspectionsPrevMonth > 0
        ? `🗒️ فحوصات هذا الشهر: <strong>${p.inspectionsThisMonth}</strong> (الشهر الماضي: ${p.inspectionsPrevMonth})` : '';
    box.innerHTML = `
        <button type="button" class="plan-btn" data-action="open-day-plan">
            <span class="round-start-title">🗓️ خطة اليوم</span>
            <span class="round-start-sub">أي الخلايا تحتاجك اليوم، ولماذا؟</span>
        </button>
        <div class="progress-title">📈 تقدّمك</div>
        <div class="progress-row">🔎 ${inspectionLine(p.ages)}</div>
        <div class="progress-row">${trend}</div>
        ${months ? `<div class="progress-row">${months}</div>` : ''}
        <div class="progress-actions">
            <button type="button" data-action="show-season-summary">🌱 ملخص الموسم</button>
            <button type="button" data-action="share-site-report">📤 مشاركة تقرير المنحل</button>
        </div>`;
}

export async function showSeasonSummary(manager) {
    const { hives, history } = await gather(manager);
    if (hives.length === 0) return showNotification('لا توجد بيانات بعد لملخص الموسم.', 'info');
    const byHive = new Map();
    history.forEach((r) => { if (!byHive.has(r.hiveId)) byHive.set(r.hiveId, []); byHive.get(r.hiveId).push(r); });
    byHive.forEach((l) => l.sort((a, b) => new Date(a.date) - new Date(b.date)));
    const profiles = buildHiveProfiles(byHive, { weak: cfg().weak });
    const s = seasonSummary(hives, history, { supportProfiles: profiles });

    const li = (t) => `<li style="margin-bottom:6px;">${t}</li>`;
    const html = `<div style="text-align:right;font-size:0.92em;line-height:1.7;">
        <p style="margin:0 0 8px;">آخر ${s.days} يوماً، من سجلاتك أنت:</p>
        <ul style="margin:0;padding-inline-start:18px;">
            ${li(`🗒️ عدد الفحوص: <strong>${s.inspections}</strong>`)}
            ${s.strongest.length ? li(`🏆 الأقوى الآن: ${s.strongest.map((h) => `خلية ${h.hiveId} (${h.frames} إطار)`).join('، ')}`) : ''}
            ${s.growth.length ? li(`🌱 الأكثر نمواً: ${s.growth.map((g) => `خلية ${g.hiveId} (+${g.change})`).join('، ')}`) : li('🌱 لا نمو مسجَّل بعد (يحتاج فحصين متباعدين للخلية الواحدة).')}
            ${s.queenYears.length ? li(`👑 متوسط الإطارات بحسب سنة الملكة: ${s.queenYears.map((q) => `${q.year}: ${q.avg} (${q.n} خلايا)`).join(' · ')}`) : ''}
            ${s.support ? li(`⚖️ عمليات الدعم: <strong>${s.support.pairs}</strong>${s.support.responseRate !== null ? `، واستجابت الخلية المدعومة في ${s.support.responseRate}% من المتابَعات (${s.support.followUps})` : ' (لا متابعات بعد)'}`) : ''}
        </ul>
        <p style="margin:10px 0 0;font-size:0.82em;opacity:.7;">أرقام وصفية من تاريخك، وليست حكماً: قد تتأثر بالموسم وبقرارات اتخذتَها.</p>
    </div>`;
    showModal({ title: '🌱 ملخص الموسم', message: '', customHTML: html, showConfirm: false, cancelText: 'إغلاق' });
}

export async function shareSiteReport(manager) {
    const { hives, history, siteName } = await gather(manager);
    if (hives.length === 0) return showNotification('لا توجد خلايا لتقرير عنها.', 'info');
    const { weak, strong } = cfg();
    const text = buildSiteReport({ siteName, latestHives: hives, progress: computeProgress(hives, history), weak, strong });
    await document.fonts?.ready;
    const model = reportModel({ latestHives: hives, progress: computeProgress(hives, history), weak, strong });
    const date = new Date().toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });
    await showReportDialog(drawReport(siteName, date, model), `تقرير المنحل ${siteName}`.trim(), text);
}
