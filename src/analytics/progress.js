// ==========================================
// تقدّمك وملخص الموسم وتقرير المنحل (حسابات نقية بلا DOM)
// ==========================================
// كل رقم هنا يُحسب من سجلاتك الفعلية، ولا يدخل فيه مخزون العسل والكرس (لا في صحة ولا في تقدّم).
// «النمو» يستبعد التغيّرات التي أحدثتَها أنت عمداً (إضافة/سحب إطارات بإجراء سريع، ونقل الدعم بين الخلايا)،
// فلا يُحتسب نقل إطار من خلية إلى أخرى نمواً ولا تراجعاً.

const DAY = 86400000;
const t = (d) => new Date(d).getTime();
const isHuman = (r) => r.source !== 'automation';

function groupByHive(history) {
    const map = new Map();
    (history || []).forEach((r) => {
        if (!map.has(r.hiveId)) map.set(r.hiveId, []);
        map.get(r.hiveId).push(r);
    });
    map.forEach((list) => list.sort((a, b) => t(a.date) - t(b.date)));
    return map;
}

/** مجموع التغيّر الطبيعي في إطارات خلية منذ since (يستبعد إجراءاتك المقصودة ونقل الدعم) */
export function organicChange(records, since) {
    let total = 0, compared = false;
    for (let i = 1; i < records.length; i++) {
        if (t(records[i].date) < since) continue;
        const cur = records[i];
        if (cur.source === 'automation' || cur.transferPartner !== undefined && cur.transferPartner !== null) { compared = true; continue; }
        total += cur.frames - records[i - 1].frames;
        compared = true;
    }
    return compared ? total : null;
}

const midnight = (ms) => new Date(ms).setHours(0, 0, 0, 0);
export function sinceLabel(days) {
    if (days === null) return 'لم تُفحص بعد';
    if (days <= 2) return ['اليوم', 'أمس', 'منذ يومين'][days];
    return `منذ ${days} ${days <= 10 ? 'أيام' : 'يوماً'}`;
}

// منذ متى الخلية بلا ملكة: التاريخ اليدوي إن وُجد، وإلا أول فحص في سلسلة الفحوص الحالية بلا ملكة
export function queenLoss(records, now = Date.now()) {
    const sorted = records.filter((r) => r.queenStatus).sort((a, b) => new Date(a.date) - new Date(b.date));
    let start = sorted.length;
    while (start > 0 && sorted[start - 1].queenStatus !== 'ملكة') start--;
    const streak = sorted.slice(start);
    if (!streak.length) return null;
    const manual = [...streak].reverse().find((r) => r.queenLostDate)?.queenLostDate;
    const since = manual ? new Date(`${manual}T00:00:00`) : new Date(streak[0].date);
    const days = Math.max(0, Math.round((midnight(now) - midnight(since)) / DAY));
    const length = days === 0 ? 'اليوم' : days === 1 ? 'يوم' : days === 2 ? 'يومان' : `${days} ${days <= 10 ? 'أيام' : 'يوماً'}`;
    return { since: since.getTime(), status: streak.at(-1).queenStatus, date: since.toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' }), days, length };
}

export function computeProgress(latestHives, history, { now = Date.now(), coverageDays = 14, growthDays = 30, staleDays = 21 } = {}) {
    const total = latestHives.length;
    const byHive = groupByHive(history);
    const lastHuman = (id) => [...(byHive.get(id) || [])].reverse().find(isHuman);

    let inspected = 0;
    const stale = [];
    latestHives.forEach((h) => {
        const rec = lastHuman(h.hiveId);
        const days = rec ? (now - t(rec.date)) / DAY : Infinity;
        if (days <= coverageDays) inspected++;
        if (days > staleDays) stale.push(h.hiveId);
    });

    // عدد الأيام الفعلي منذ آخر فحص، والخلايا ذات العدد نفسه في مجموعة واحدة
    const groups = new Map();
    [...latestHives].sort((a, b) => a.hiveId - b.hiveId).forEach((h) => {
        const rec = lastHuman(h.hiveId);
        const days = rec ? Math.max(0, Math.round((midnight(now) - midnight(t(rec.date))) / DAY)) : null;
        if (!groups.has(days)) groups.set(days, []);
        groups.get(days).push(h.hiveId);
    });
    const ages = [...groups].sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity)).map(([days, ids]) => ({ days, label: sinceLabel(days), ids }));

    const queenless = [...latestHives].sort((a, b) => a.hiveId - b.hiveId).flatMap((h) => {
        const loss = queenLoss((history || []).filter((r) => r.hiveId === h.hiveId), now);
        return loss ? [{ hiveId: h.hiveId, ...loss }] : [];
    });

    let grew = 0, held = 0, fell = 0;
    const since = now - growthDays * DAY;
    latestHives.forEach((h) => {
        const ch = organicChange(byHive.get(h.hiveId) || [], since);
        if (ch === null) return;
        if (ch > 0) grew++; else if (ch < 0) fell++; else held++;
    });

    const monthStart = new Date(now); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const prevStart = new Date(monthStart); prevStart.setMonth(prevStart.getMonth() - 1);
    const humanRecs = (history || []).filter(isHuman);
    const inspectionsThisMonth = humanRecs.filter((r) => t(r.date) >= monthStart.getTime()).length;
    const inspectionsPrevMonth = humanRecs.filter((r) => t(r.date) >= prevStart.getTime() && t(r.date) < monthStart.getTime()).length;

    return {
        total, inspected, coveragePct: total ? Math.round((inspected / total) * 100) : 0,
        stale: stale.sort((a, b) => a - b), ages, queenless,
        grew, held, fell, compared: grew + held + fell,
        inspectionsThisMonth, inspectionsPrevMonth
    };
}

export function seasonSummary(latestHives, history, { now = Date.now(), days = 90, supportProfiles = null } = {}) {
    const byHive = groupByHive(history);
    const since = now - days * DAY;
    const humanRecs = (history || []).filter((r) => isHuman(r) && t(r.date) >= since);

    const strongest = [...latestHives].sort((a, b) => b.frames - a.frames || a.hiveId - b.hiveId).slice(0, 3)
        .map((h) => ({ hiveId: h.hiveId, frames: h.frames }));

    const growth = latestHives.map((h) => ({ hiveId: h.hiveId, change: organicChange(byHive.get(h.hiveId) || [], since) }))
        .filter((g) => g.change !== null && g.change > 0)
        .sort((a, b) => b.change - a.change || a.hiveId - b.hiveId).slice(0, 3);

    // متوسط الإطارات بحسب سنة الملكة (فقط إن وُجدت مجموعتان فأكثر بكل منهما خليتان على الأقل)
    const groups = new Map();
    latestHives.forEach((h) => {
        if (!h.queenYear) return;
        const g = groups.get(h.queenYear) || { year: h.queenYear, n: 0, sum: 0 };
        g.n++; g.sum += h.frames; groups.set(h.queenYear, g);
    });
    const qualified = [...groups.values()].filter((g) => g.n >= 2).sort((a, b) => a.year - b.year)
        .map((g) => ({ year: g.year, n: g.n, avg: Math.round((g.sum / g.n) * 10) / 10 }));
    const queenYears = qualified.length >= 2 ? qualified : [];

    let support = null;
    if (supportProfiles) {
        let donations = 0, receptions = 0, responded = 0, followUps = 0;
        supportProfiles.forEach((p) => {
            donations += p.asDonor.count; receptions += p.asReceiver.count;
            responded += p.asReceiver.responded; followUps += p.asReceiver.followUps;
        });
        if (receptions > 0) support = { pairs: receptions, donations, responseRate: followUps ? Math.round((responded / followUps) * 100) : null, followUps };
    }
    return { days, inspections: humanRecs.length, strongest, growth, queenYears, support };
}

export function buildSiteReport({ siteName = '', latestHives, progress, now = new Date(), weak = 3, strong = 7 }) {
    const total = latestHives.length;
    const avg = total ? Math.round((latestHives.reduce((s, h) => s + h.frames, 0) / total) * 10) / 10 : 0;
    const nStrong = latestHives.filter((h) => h.frames >= strong).length;
    const weakIds = latestHives.filter((h) => h.frames <= weak).map((h) => h.hiveId).sort((a, b) => a - b);
    const noQueen = latestHives.filter((h) => h.queenStatus && h.queenStatus !== 'ملكة').map((h) => h.hiveId).sort((a, b) => a - b);
    // كل الخلايا القوية حتى يطابق السطرُ العدد؛ وإن لم توجد قوية فأقوى 3
    const ranked = [...latestHives].sort((a, b) => b.frames - a.frames || a.hiveId - b.hiveId);
    const top = nStrong ? ranked.slice(0, nStrong) : ranked.slice(0, 3);
    const date = new Date(now).toLocaleDateString('ar-EG', { year: 'numeric', month: 'long', day: 'numeric' });

    const lines = [
        `📋 تقرير المنحل${siteName ? ` — ${siteName}` : ''}`,
        `📅 ${date}`,
        '',
        `🐝 الخلايا: ${total} | متوسط الإطارات: ${avg}`,
        `💪 قوية (${strong} إطارات فأكثر): ${nStrong} | ⚠️ ضعيفة (${weak} فأقل): ${weakIds.length}`
    ];
    if (top.length) lines.push(`🏆 ${nStrong ? 'الخلايا القوية' : 'الأقوى'}: ${top.map((h) => `${h.hiveId} (${h.frames})`).join('، ')}`);
    if (weakIds.length) lines.push(`🔻 الضعيفة: ${weakIds.join('، ')}`);
    if (progress?.queenless?.length) lines.push('👑 بلا ملكة:', ...progress.queenless.map((q) => `   الخلية ${q.hiveId} (${q.status}): منذ ${q.date} — ${q.length}`));
    else if (noQueen.length) lines.push(`👑 تحتاج ملكة أو متابعة: ${noQueen.join('، ')}`);
    lines.push('', '— من تطبيق إدارة المناحل');
    return lines.join('\n');
}
