// ==========================================
// 🗓️ خطة اليوم: أي الخلايا تحتاجك اليوم؟
// ==========================================
// حين يكثر النحل لا يتسع الانتباه لكل الخلايا بالتساوي. تُرتَّب الخلايا بدرجة «احتياج» تُحسب من بياناتك:
// طول الغياب، ورسالتك لنفسك، والملكة، والمهام المستحقة، وما ذكرتَه في آخر فحص. كل درجة معها سبب مقروء.
// وحدة نقية بلا DOM. (مخزون العسل والكرس لا يدخل هنا إطلاقاً.)
import { hasKeyword } from './note-keywords.js';

const DAY = 86400000;
const t = (d) => new Date(d).getTime();
const isHuman = (r) => r.source !== 'automation';
const short = (s, n = 40) => { const x = String(s || '').replace(/\s+/g, ' ').trim(); return x.length > n ? `${x.slice(0, n).trim()}…` : x; };

/** أرقام الخلايا التي تخصّها مهمة (من الحقل أو من وسوم النص) */
export function taskHiveIds(task) {
    if (Array.isArray(task.hiveIds) && task.hiveIds.length) return task.hiveIds.map(Number);
    const text = String(task.text || '');
    const ids = [];
    for (const m of text.matchAll(/\[خلية #(\d+)\]/g)) ids.push(Number(m[1]));
    for (const m of text.matchAll(/\[خلايا: ([\d,\s]+)\]/g)) m[1].split(',').forEach((x) => { const n = parseInt(x, 10); if (!Number.isNaN(n)) ids.push(n); });
    return ids;
}

/** موعد المهمة من وسم [YYYY-MM-DD] في نصها (أو null) */
export function taskDueMs(task) {
    const m = String(task.text || '').match(/\[(\d{4}-\d{2}-\d{2})\]/);
    return m ? t(`${m[1]}T00:00:00`) : null;
}

const taskTitle = (task) => short(String(task.text || '').replace(/\[[^\]]*\]/g, '').replace(/^[^\p{L}\p{N}(]+/u, ''), 36);

export function scoreHive(hive, records, tasks, { now, weak, strong, intervalDays }) {
    let score = 0;
    const reasons = [];
    const lastHuman = [...records].reverse().find(isHuman);
    const latest = records[records.length - 1] || hive;

    // 1) طول الغياب
    const days = lastHuman ? Math.floor((now - t(lastHuman.date)) / DAY) : 60;
    score += Math.min(days, 60) / intervalDays;
    if (!lastHuman) reasons.push('لم تُفحص بعد');
    else if (days > intervalDays) reasons.push(`لم تُفحص منذ ${days} يوماً`);

    // 2) رسالتك لنفسك (تبقى في السجل الأخير حتى تفحصها)
    if (latest.nextNote) { score += 3; reasons.unshift(`📌 ${short(latest.nextNote)}`); }

    // 3) الملكة
    if (hive.queenStatus && hive.queenStatus !== 'ملكة') { score += 3; reasons.push(`الملكة: ${hive.queenStatus}`); }

    // 4) مهام مستحقة
    const today = new Date(now); today.setHours(0, 0, 0, 0);
    for (const task of tasks) {
        const due = taskDueMs(task);
        if (due === null) continue;
        if (due <= today.getTime()) { score += 3; reasons.push(`مهمة مستحقة: ${taskTitle(task)}`); break; }
        if (due - today.getTime() <= 2 * DAY) { score += 1.5; reasons.push(`مهمة قريبة: ${taskTitle(task)}`); break; }
    }

    // 5) قوة الخلية
    if (hive.frames <= weak) { score += 1.5; reasons.push(`ضعيفة (${hive.frames} إطارات)`); }
    else if (hive.frames >= strong) score += 0.5;

    // 6) ما ذكرتَه في آخر فحص (مع فهم النفي)
    const notes = lastHuman ? lastHuman.notes : '';
    if (notes) {
        if (hasKeyword(notes, ['بيوت ملكية', 'تطريد'])) { score += 2.5; reasons.push('ظهرت بيوت ملكية في آخر فحص'); }
        if (hasKeyword(notes, ['فاروا', 'مرض', 'تكلس'])) { score += 2; reasons.push('ذُكر مرض أو فاروا في آخر فحص'); }
        if (hasKeyword(notes, ['شرس', 'هجوم'])) { score += 1; reasons.push('شرسة'); }
    }

    // 7) فُحصت قبل قليل: لا داعي لها اليوم
    if (lastHuman && days < 3) score -= 3;

    return { hiveId: hive.hiveId, score: Math.round(score * 100) / 100, reasons, daysSince: lastHuman ? days : null };
}

/**
 * @returns {{ picked: object[], rest: { count: number, freshCount: number } }}
 *   picked مرتّبة بالأولوية (الأعلى احتياجاً أولاً)
 */
export function buildDayPlan(hives, history, tasks, { now = Date.now(), count = 10, weak = 3, strong = 7, intervalDays = 14 } = {}) {
    const byHive = new Map();
    (history || []).forEach((r) => { if (!byHive.has(r.hiveId)) byHive.set(r.hiveId, []); byHive.get(r.hiveId).push(r); });
    byHive.forEach((l) => l.sort((a, b) => t(a.date) - t(b.date)));

    const tasksByHive = new Map();
    (tasks || []).forEach((task) => taskHiveIds(task).forEach((id) => {
        if (!tasksByHive.has(id)) tasksByHive.set(id, []);
        tasksByHive.get(id).push(task);
    }));

    const scored = hives.map((h) => scoreHive(h, byHive.get(h.hiveId) || [], tasksByHive.get(h.hiveId) || [], { now, weak, strong, intervalDays }));
    scored.sort((a, b) => (b.score - a.score) || ((b.daysSince ?? 99) - (a.daysSince ?? 99)) || (a.hiveId - b.hiveId));
    const picked = scored.slice(0, Math.max(0, count));
    const rest = scored.slice(picked.length);
    return { picked, rest: { count: rest.length, freshCount: rest.filter((r) => r.daysSince !== null && r.daysSince < 3).length } };
}

/** ترتيب المشي في المنحل: بأرقام الخلايا */
export const walkOrder = (picked) => [...picked].sort((a, b) => a.hiveId - b.hiveId);

export function buildPlanText(picked, { siteName = '', now = new Date() } = {}) {
    const date = new Date(now).toLocaleDateString('ar-EG', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const lines = [`🗓️ خطة اليوم${siteName ? ` — ${siteName}` : ''}`, `📅 ${date}`, ''];
    walkOrder(picked).forEach((p, i) => lines.push(`${i + 1}) خلية ${p.hiveId}${p.reasons.length ? ` — ${p.reasons.slice(0, 3).join(' · ')}` : ''}`));
    lines.push('', '— من تطبيق إدارة المناحل');
    return lines.join('\n');
}
