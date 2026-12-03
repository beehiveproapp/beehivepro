// ==========================================
// منطق المستشار الصرف (بلا DOM ولا حالة عامة) — قابل للاختبار
//   1) ضغط الخلية الضعيفة قبل الدعم
//   2) الانكماش الموسمي لموسم السدر (أشهر 10–12)
//   3) ركود الخلية القوية مقارنة ببقية الموقع في موسم التوسعة
// ==========================================

const DAY = 24 * 60 * 60 * 1000;

// موسم السدر: من أكتوبر إلى ديسمبر
export const SIDR_MONTHS = [10, 11, 12];
// مدة اعتبار «الضغط» موثّقاً (أيام) قبل أن يُسمح بتوصية الدعم
export const SQUEEZE_VALID_DAYS = 14;
// نافذة مقارنة النمو بين الخلايا (أيام) وأقل مدة بين قراءتين لتُعدّ مقارنة صالحة
export const GROWTH_WINDOW_DAYS = 35;
export const GROWTH_MIN_SPAN_DAYS = 7;

export const isSidrSeason = (now = new Date()) => SIDR_MONTHS.includes(now.getMonth() + 1);

const byDate = (a, b) => new Date(a.date) - new Date(b.date);
const ts = (r) => new Date(r.date).getTime();

// تغيّر الإطارات بين سجلين دون الإطار المنقول عمداً (موازنة حضنة)
export const organicDelta = (cur, prev) => (cur.frames - prev.frames) - (cur.transferDelta || 0);

// تراجع موسمي: كانت الخلية 5 إطارات فأكثر وصارت 60% منها أو أقل (8→4 أو 5→3 أو أقل)
export const isSeasonalDrop = (peak, current) => peak >= 5 && current * 5 <= peak * 3;

/**
 * هل الخلية في انكماش موسمي طبيعي (السدر)؟
 * يقارن آخر سجل بأعلى عدد إطارات سُجّل لها خلال نافذة الرجوع السابقة لآخر سجل.
 * يعيد { from, to } أو null.
 */
export function detectSeasonalShrink(records, now = new Date(), { lookbackDays = 45 } = {}) {
    if (!isSidrSeason(now) || !Array.isArray(records) || records.length < 2) return null;
    const sorted = [...records].sort(byDate);
    const latest = sorted[sorted.length - 1];
    const cutoff = now.getTime() - lookbackDays * DAY;
    if (ts(latest) < cutoff) return null; // فحص قديم جداً لا يُبنى عليه حكم موسمي

    const current = latest.frames - (latest.transferDelta || 0); // قبل أي نقل حضنة مقصود
    const earlier = sorted.slice(0, -1).filter(r => ts(r) >= cutoff);
    if (earlier.length === 0) return null;
    const peak = Math.max(...earlier.map(r => r.frames));
    return isSeasonalDrop(peak, current) ? { from: peak, to: current } : null;
}

// هل وُثّق ضغط (autoTag === 'squeeze') خلال المدة الأخيرة؟
export function hasRecentSqueeze(records, now = new Date(), days = SQUEEZE_VALID_DAYS) {
    const cutoff = now.getTime() - days * DAY;
    return (records || []).some(r => r.source === 'automation' && r.autoTag === 'squeeze' && ts(r) >= cutoff);
}

/**
 * صافي النمو الحقيقي (دون النقل المقصود) خلال النافذة الأخيرة.
 * يعيد null إن لم تتوفر قراءتان تفصل بينهما مدة كافية.
 */
export function growthOverWindow(records, now = new Date(), windowDays = GROWTH_WINDOW_DAYS, minSpanDays = GROWTH_MIN_SPAN_DAYS) {
    if (!Array.isArray(records) || records.length < 2) return null;
    const sorted = [...records].filter(r => ts(r) <= now.getTime()).sort(byDate);
    if (sorted.length < 2) return null;
    const cutoff = now.getTime() - windowDays * DAY;
    const inWindow = sorted.filter(r => ts(r) >= cutoff);
    const before = sorted.filter(r => ts(r) < cutoff);
    const series = before.length ? [before[before.length - 1], ...inWindow] : inWindow;
    if (series.length < 2) return null;
    const span = ts(series[series.length - 1]) - ts(series[0]);
    if (span < minSpanDays * DAY) return null;
    let growth = 0;
    for (let i = 1; i < series.length; i++) growth += organicDelta(series[i], series[i - 1]);
    return growth;
}

/**
 * الخلايا القوية المتوقفة عن النمو بينما نمت بقية خلايا الموقع.
 * الشروط: قوية (≥ العتبة)، نموها ≤ 0، ويوجد غيرها نما ≥ 1 ومتوسط نموّ الباقين يزيد عنها بإطار على الأقل.
 */
export function findStalledStrongHives({ hives, historyByHive, strongThreshold = 7, now = new Date() }) {
    const growth = new Map();
    (hives || []).forEach(h => {
        const g = growthOverWindow(historyByHive.get(h.hiveId), now);
        if (g !== null) growth.set(h.hiveId, g);
    });

    const stalled = [];
    (hives || []).forEach(h => {
        if (h.frames < strongThreshold || !growth.has(h.hiveId)) return;
        const g = growth.get(h.hiveId);
        if (g > 0) return;
        const peers = [...growth.entries()].filter(([id]) => id !== h.hiveId).map(([, v]) => v);
        if (peers.length === 0 || !peers.some(v => v >= 1)) return;
        const peerAvg = peers.reduce((s, v) => s + v, 0) / peers.length;
        if (peerAvg - g >= 1) {
            stalled.push({ hiveId: h.hiveId, frames: h.frames, growth: g, peerAvg: Math.round(peerAvg * 10) / 10 });
        }
    });
    return stalled;
}
