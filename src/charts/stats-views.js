// ==========================================
// وظائف العرض الشامل والمقارنة
// ==========================================

import { loadChart } from './chart-loader.js';
import { collectHiveMoves } from '../analytics/hive-moves.js';
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { beehiveManager, escapeHtml, getElement, isStockRecorded } from '../core/utils.js';
import { showModal, showNotification } from '../ui/notifications.js';
import { applyTheme } from '../ui/theme-features.js';

export async function showHiveHistory(hiveId) {
    const manager = beehiveManager.getActive();
    const history = await manager.loadHistoryForHive(hiveId);
    
    if (history.length === 0) return showNotification("لا يوجد سجل لهذه الخلية.", "info");

    let html = `
        <div class="table-wrapper"><table style="min-width: 100%;">
            <thead><tr><th>التاريخ</th><th>الإطارات</th><th>حالة الملكة</th><th>المخزون (ع/ك)</th><th>الملاحظات</th></tr></thead>
            <tbody>${history.slice().reverse().map(rec => `
                <tr>
                    <td>${(new Date(rec.date)).toLocaleDateString("ar-EG", { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
                    <td>${rec.frames}</td><td>${escapeHtml(rec.queenStatus)}</td><td>${isStockRecorded(rec.honeyFrames) || isStockRecorded(rec.pollenFrames) ? `${isStockRecorded(rec.honeyFrames) ? rec.honeyFrames : "—"}/${isStockRecorded(rec.pollenFrames) ? rec.pollenFrames : "—"}` : "—"}</td>
                    <td style="text-align: right; white-space: pre-wrap;">${escapeHtml(rec.notes || "-")}</td>
                </tr>`).join('')}
            </tbody></table></div>`;
    
    // سجل تنقلات الخلية بين المواقع (الأحدث أولاً)، يظهر فقط إن نُقلت الخلية من قبل
    const moves = collectHiveMoves(history);
    if (moves.length > 0) {
        const formatDate = (iso) => (new Date(iso)).toLocaleDateString("ar-EG", { day: "2-digit", month: "2-digit", year: "numeric" });
        html = `
            <div class="hive-moves-trail" style="text-align: right; margin-bottom: 12px;">
                <strong><i class="fas fa-route"></i> سجل التنقلات</strong>
                <ul style="margin: 6px 0 0; padding-inline-start: 20px;">
                    ${moves.slice().reverse().map(m => `
                        <li>${formatDate(m.at)} — من «${escapeHtml(m.fromSiteName || "—")}» إلى «${escapeHtml(m.toSiteName || "—")}»${m.fromHiveId !== m.toHiveId ? ` (كانت الخلية رقم ${m.fromHiveId})` : ""}</li>`).join('')}
                </ul>
            </div>` + html;
    }

    showModal({ title: `سجل الخلية رقم ${hiveId}`, customHTML: html, showConfirm: false, cancelText: "إغلاق" });
}

export async function showGlobalStatsView() {
    getElement("standard-view-wrapper").style.display = "none";
    getElement("site-comparison-view").style.display = "none";
    getElement("global-stats-view").style.display = "block";
    
    const site = await DBHelper.get("sites", state.activeSiteId);
    getElement("active-location-title").textContent = `إحصائيات شاملة - ${site.name}`;
    await renderGlobalCharts();
}

let globalRenderToken = 0;

export async function renderGlobalCharts() {
    // كل ما يحتاج انتظاراً يُجلب أولاً، ثم يُرسم بلا أي انتظار بين التدمير والإنشاء. وإن جاء استدعاء أحدث أثناء الانتظار
    // (تغيّر حجم الشاشة المتكرر في الجوال) فهذا الاستدعاء يتنحّى. (التداخل كان يعطي «Canvas is already in use».)
    const token = ++globalRenderToken;
    const Chart = await loadChart();
    const manager = beehiveManager.getActive();
    const hives = await manager.loadHives();
    const history = await manager.loadHistory();
    const theme = (await DBHelper.get("settings", "theme"))?.value || "light";
    if (token !== globalRenderToken) return;

    Object.values(state.globalCharts).forEach(chart => chart.destroy());
    state.globalCharts = {};

    // الحدود من إعدادات المستشار (نفس منطق قائمة الخلايا ولوحة القيادة)
    const cfgS = state.recsConfig || {};
    const weakMax = cfgS.weakFramesThreshold ?? 3, strongMin = cfgS.swarmFramesThreshold ?? 7;
    const weakLbl = `ضعيفة (1-${weakMax})`, medLbl = `متوسطة (${weakMax + 1}-${strongMin - 1})`, strongLbl = `قوية (${strongMin}+)`;
    const strengthCounts = { [weakLbl]: 0, [medLbl]: 0, [strongLbl]: 0 };
    hives.forEach(h => {
        if (h.frames <= weakMax) strengthCounts[weakLbl]++;
        else if (h.frames < strongMin) strengthCounts[medLbl]++;
        else strengthCounts[strongLbl]++;
    });

    state.globalCharts.strength = new Chart(getElement("globalStrengthCanvas"), {
        type: 'bar',
        data: {
            labels: Object.keys(strengthCounts),
            datasets: [{
                label: "عدد الخلايا",
                data: Object.values(strengthCounts),
                backgroundColor: ["rgba(231, 76, 60, 0.6)", "rgba(241, 196, 15, 0.6)", "rgba(39, 174, 96, 0.6)"],
                borderWidth: 1
            }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });

    const queenAges = {};
    hives.forEach(h => {
        const year = h.queenYear || "غير معروف";
        queenAges[year] = (queenAges[year] || 0) + 1;
    });
    const sortedYears = Object.keys(queenAges).sort((a, b) => b.localeCompare(a));

    state.globalCharts.queenAge = new Chart(getElement("globalQueenAgeCanvas"), {
        type: 'doughnut',
        data: {
            labels: sortedYears,
            datasets: [{
                data: sortedYears.map(y => queenAges[y]),
                backgroundColor: ["#B45309", "#15803D", "#1D4ED8", "#B91C1C", "#7E22CE", "#292524"]
            }]
        },
        options: { responsive: true, maintainAspectRatio: false }
    });

    const weeklyData = {};
    history.forEach(rec => {
        const d = new Date(rec.date);
        const key = `${d.getFullYear()}-${(d.getMonth() + 1).toString().padStart(2, '0')}`;
        weeklyData[key] = weeklyData[key] || [];
        weeklyData[key].push(rec.frames);
    });

    const sortedMonths = Object.keys(weeklyData).sort();
    const averages = sortedMonths.map(m => weeklyData[m].reduce((a, b) => a + b, 0) / weeklyData[m].length);
    
    let displayMonths = sortedMonths;
    if (window.innerWidth < 768 && sortedMonths.length > 8) {
        displayMonths = sortedMonths.filter((_, i) => i % Math.ceil(sortedMonths.length / 8) === 0);
    }

    state.globalCharts.weeklyAvg = new Chart(getElement("globalWeeklyAvgCanvas"), {
        type: 'line',
        data: { labels: displayMonths, datasets: [{ label: "متوسط عدد الإطارات", data: averages, tension: 0.1, fill: false }] },
        options: { responsive: true, maintainAspectRatio: false }
    });

    applyTheme(theme);
}

let comparisonToken = 0;

export async function showSiteComparisonView() {
    const token = ++comparisonToken;       // نفس حماية التداخل: الاستدعاء الأحدث يتولى الرسم
    const Chart = await loadChart();
    getElement("standard-view-wrapper").style.display = "none";
    getElement("global-stats-view").style.display = "none";
    getElement("site-comparison-view").style.display = "block";
    getElement("active-location-title").textContent = "مقارنة شاملة بين جميع المواقع";

    const dataPoints = [];
    for (const site of state.sites) {
        const mgr = beehiveManager.get(site.id);
        const hives = await mgr.loadHives();
        if (hives.length === 0) continue;

        const stats = { strong: 0, medium: 0, weak: 0, totalHoney: 0, honeyRecorded: 0, totalFrames: 0 };
        const cfgC = state.recsConfig || {};
        const weakMaxC = cfgC.weakFramesThreshold ?? 3, strongMinC = cfgC.swarmFramesThreshold ?? 7;
        hives.forEach(h => {
            stats.totalFrames += h.frames;
            if (isStockRecorded(h.honeyFrames)) { stats.totalHoney += h.honeyFrames; stats.honeyRecorded++; }
            if (h.frames >= strongMinC) stats.strong++;
            else if (h.frames <= weakMaxC) stats.weak++;
            else stats.medium++;
        });

        dataPoints.push({
            name: site.name,
            avgStrength: (stats.totalFrames / hives.length).toFixed(1),
            avgHoney: stats.honeyRecorded > 0 ? (stats.totalHoney / stats.honeyRecorded).toFixed(1) : null,
            strongPct: stats.strong / hives.length * 100,
            mediumPct: stats.medium / hives.length * 100,
            weakPct: stats.weak / hives.length * 100
        });
    }

    const labels = dataPoints.map(d => d.name);

    if (token !== comparisonToken) return;
    Object.values(state.comparisonCharts).forEach(chart => chart.destroy());
    state.comparisonCharts = {};

    state.comparisonCharts.avgStrength = new Chart(getElement("siteAvgStrengthCanvas"), {
        type: 'bar',
        data: { labels: labels, datasets: [{ label: "متوسط عدد الإطارات", data: dataPoints.map(d => d.avgStrength), backgroundColor: "rgba(52, 152, 219, 0.7)" }] },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
    });

    state.comparisonCharts.strengthDist = new Chart(getElement("siteStrengthDistCanvas"), {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [
                { label: "خلايا قوية (%)", data: dataPoints.map(d => d.strongPct), backgroundColor: "rgba(39, 174, 96, 0.7)" },
                { label: "خلايا متوسطة (%)", data: dataPoints.map(d => d.mediumPct), backgroundColor: "rgba(241, 196, 15, 0.7)" },
                { label: "خلايا ضعيفة (%)", data: dataPoints.map(d => d.weakPct), backgroundColor: "rgba(231, 76, 60, 0.7)" }
            ]
        },
        options: { responsive: true, maintainAspectRatio: false, scales: { x: { stacked: true }, y: { stacked: true, max: 100, ticks: { callback: v => v + "%" } } } }
    });

    state.comparisonCharts.avgHoney = new Chart(getElement("siteAvgHoneyCanvas"), {
        type: 'bar',
        data: { labels: labels, datasets: [{ label: "متوسط إطارات العسل المختوم", data: dataPoints.map(d => d.avgHoney), backgroundColor: "rgba(243, 156, 18, 0.7)" }] },
        options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true } } }
    });

    const theme = (await DBHelper.get("settings", "theme"))?.value || "light";
    applyTheme(theme);
}
