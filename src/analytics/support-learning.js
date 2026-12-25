// ==========================================
// تعلّم الدعم (Support Learning): خبرة تتراكم من تاريخ الدعم بين الخلايا
// ==========================================
// وحدة نقية بلا DOM ولا قاعدة بيانات، فتُختبر مباشرة في Node.
//
// النموذج: كل عملية دعم تُسجَّل في سجلّي الخلية المانحة والمستلمة بالحقول:
//   transferPartner : رقم الخلية الشريكة
//   transferDelta   : صافي تغيّر الإطارات في هذا السجل (يستعمله organicDelta لاستبعاد النقل المقصود)
//   transferRole    : 'donor' | 'receiver'
//   transferRefill  : ماذا وُضع في المانحة بدل الإطار المسحوب: 'none' | 'foundation' | 'from-receiver'
//   transferPulled  : 0 | 1 — هل سُحب إطار من المستلمة (لتغطيتها لكل براويزها أو لتعويض المانحة)
// السجلات القديمة (قبل هذه الحقول) تُقرأ كالتالي: الدور من إشارة transferDelta، ولا تعويض ولا سحب.

export const REFILL = Object.freeze({ NONE: 'none', FOUNDATION: 'foundation', FROM_RECEIVER: 'from-receiver' });

export const REFILL_LABELS = Object.freeze({
    [REFILL.NONE]: 'بلا تعويض',
    [REFILL.FOUNDATION]: 'تعويض ببرواز أساس',
    [REFILL.FROM_RECEIVER]: 'تعويض بإطار مسحوب من المستلمة'
});

// صافي الإطارات الناتج عن اختيارات النقل (إطار حضنة واحد)
export function netFrameChange({ refill = REFILL.NONE, pulled = 0 } = {}) {
    return {
        donor: -1 + (refill === REFILL.NONE ? 0 : 1),
        receiver: 1 - (pulled ? 1 : 0)
    };
}

// توحيد الاختيارات: التعويض بإطار من المستلمة يعني بالضرورة أنه سُحب إطار منها
export function normalizeChoices({ refill, pulled } = {}) {
    const r = Object.values(REFILL).includes(refill) ? refill : REFILL.NONE;
    const p = r === REFILL.FROM_RECEIVER ? 1 : (pulled ? 1 : 0);
    return { refill: r, pulled: p };
}

const organic = (cur, prev) => (cur.frames - prev.frames) - (cur.transferDelta || 0);

function toEvent(rec, next, weak) {
    if (!rec || rec.transferPartner === undefined || rec.transferPartner === null) return null;
    const delta = rec.transferDelta || 0;
    const role = rec.transferRole || (delta < 0 ? 'donor' : 'receiver');
    const refill = Object.values(REFILL).includes(rec.transferRefill) ? rec.transferRefill : REFILL.NONE;
    const pulled = rec.transferPulled ? 1 : 0;
    const ev = { recordId: rec.recordId, date: rec.date, role, partner: rec.transferPartner, refill, pulled, ignored: !!rec.transferIgnore, followUp: !!next, held: null, responded: null };
    if (next) {
        const gain = organic(next, rec);
        ev.held = gain >= 0;                                   // المانحة لم تتراجع بعد السحب
        ev.responded = gain > 0 || (next.frames - (next.transferDelta || 0)) > weak; // المستلمة نمت أو خرجت من الضعف
    }
    return ev;
}

// الأكثر تكراراً، وعند التعادل الأحدث
function mostCommon(values) {
    if (values.length === 0) return null;
    const counts = new Map();
    values.forEach(v => counts.set(v, (counts.get(v) || 0) + 1));
    let best = null, bestN = -1;
    // نمرّ من الأحدث للأقدم كي يفوز الأحدث عند التعادل
    for (let i = values.length - 1; i >= 0; i--) {
        const n = counts.get(values[i]);
        if (n > bestN) { best = values[i]; bestN = n; }
    }
    return { value: best, count: bestN };
}

const emptyDonor = () => ({ count: 0, refillCounts: {}, preferredRefill: null, preferredCount: 0, followUps: 0, held: 0, heldRate: null });
const emptyReceiver = () => ({ count: 0, pulledCounts: { 0: 0, 1: 0 }, preferredPulled: null, preferredCount: 0, followUps: 0, responded: 0, responseRate: null });

/**
 * يبني ملفاً لكل خلية من تاريخها.
 * @param {Map<number, object[]>} historyByHive سجلات كل خلية مرتبة زمنياً
 * @returns {Map<number, {asDonor, asReceiver}>}
 */
export function buildHiveProfiles(historyByHive, { weak = 3 } = {}) {
    const profiles = new Map();
    historyByHive.forEach((records, hiveId) => {
        const asDonor = emptyDonor();
        const asReceiver = emptyReceiver();
        const donorRefills = [];
        const receiverPulls = [];

        records.forEach((rec, i) => {
            const ev = toEvent(rec, records[i + 1], weak);
            if (!ev || ev.ignored) return;     // ما استبعدته من التعلّم يبقى في السجل ولا يدخل الخبرة
            if (ev.role === 'donor') {
                asDonor.count++;
                asDonor.refillCounts[ev.refill] = (asDonor.refillCounts[ev.refill] || 0) + 1;
                donorRefills.push(ev.refill);
                if (ev.followUp) { asDonor.followUps++; if (ev.held) asDonor.held++; }
            } else {
                asReceiver.count++;
                asReceiver.pulledCounts[ev.pulled]++;
                receiverPulls.push(ev.pulled);
                if (ev.followUp) { asReceiver.followUps++; if (ev.responded) asReceiver.responded++; }
            }
        });

        const dPref = mostCommon(donorRefills);
        if (dPref) { asDonor.preferredRefill = dPref.value; asDonor.preferredCount = dPref.count; }
        const rPref = mostCommon(receiverPulls);
        if (rPref) { asReceiver.preferredPulled = rPref.value; asReceiver.preferredCount = rPref.count; }
        if (asDonor.followUps > 0) asDonor.heldRate = asDonor.held / asDonor.followUps;
        if (asReceiver.followUps > 0) asReceiver.responseRate = asReceiver.responded / asReceiver.followUps;

        if (asDonor.count > 0 || asReceiver.count > 0) profiles.set(hiveId, { asDonor, asReceiver });
    });
    return profiles;
}

// هل للمانحة سجل متعثّر؟ (تراجعت بعد السحب في أغلب المرات المتابَعة، بعد عينتين على الأقل)
export const isDonorRisky = (profile) =>
    !!profile && profile.asDonor.followUps >= 2 && profile.asDonor.heldRate < 0.5;

/** ترتيب المانحات: الأقوى أولاً، وعند التساوي الأكثر تحمّلاً للسحب بحسب خبرتك معها */
export function rankDonors(ids, framesOf, profiles) {
    const rate = (id) => profiles.get(id)?.asDonor.heldRate ?? 0.5;
    return [...ids].sort((a, b) => (framesOf.get(b) - framesOf.get(a)) || (rate(b) - rate(a)));
}

/** ترتيب المستلمات: الأضعف أولاً، وعند التساوي الأكثر استجابة للدعم */
export function rankReceivers(ids, framesOf, profiles) {
    const rate = (id) => profiles.get(id)?.asReceiver.responseRate ?? 0.5;
    return [...ids].sort((a, b) => (framesOf.get(a) - framesOf.get(b)) || (rate(b) - rate(a)));
}

/** الاختيارات المقترحة لزوج (مانحة، مستلمة) من عاداتك السابقة، مع عدد العينات خلف كل اقتراح */
export function suggestChoices(donorId, receiverId, profiles) {
    const d = profiles.get(donorId)?.asDonor;
    const r = profiles.get(receiverId)?.asReceiver;
    const refill = d?.preferredRefill ?? REFILL.NONE;
    const pulled = r?.preferredPulled ?? 0;
    return {
        ...normalizeChoices({ refill, pulled }),
        donorSamples: d?.count || 0,
        receiverSamples: r?.count || 0
    };
}

/** سطر وصف مقروء لخبرتك مع الزوج (فارغ إن لم تكن هناك خبرة بعد) */
export function describePair(donorId, receiverId, profiles) {
    const parts = [];
    const d = profiles.get(donorId)?.asDonor;
    if (d && d.count > 0) {
        let s = `خلية ${donorId}: عادتك معها ${REFILL_LABELS[d.preferredRefill]} (${d.preferredCount} من ${d.count})`;
        if (d.followUps > 0) s += `، ولم تتراجع بعد السحب في ${d.held} من ${d.followUps}`;
        parts.push(s);
    }
    const r = profiles.get(receiverId)?.asReceiver;
    if (r && r.count > 0) {
        const pullsMostly = r.preferredPulled === 1;
        let s = `خلية ${receiverId}: ${pullsMostly ? 'تسحب منها إطاراً عادةً' : 'لا تسحب منها شيئاً عادةً (تغطي براويزها)'} (${r.preferredCount} من ${r.count})`;
        if (r.followUps > 0) s += `، واستجابت للدعم في ${r.responded} من ${r.followUps}`;
        parts.push(s);
    }
    return parts.join(' — ');
}

/** كل عمليات الدعم في تاريخ خلية (بما فيها المستبعدة من التعلّم) لعرضها وتصحيحها */
export function listTransferEvents(records, { weak = 3 } = {}) {
    return records.map((rec, i) => toEvent(rec, records[i + 1], weak)).filter(Boolean);
}
