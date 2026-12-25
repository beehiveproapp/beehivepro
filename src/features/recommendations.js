// ==========================================
// 🧠 نظام المستشار الذكي المتقدم جداً (إصدار 2026 - مدعوم بالأتمتة والإعدادات المخصصة)
// ==========================================

import { state } from '../core/state.js';
import { escapeHtml, getElement } from '../core/utils.js';
import { hasKeyword } from '../analytics/note-keywords.js';
import { getCurrentStarSeason } from './star-seasons.js';
import { buildHiveProfiles, describePair, isDonorRisky, rankDonors, rankReceivers } from '../analytics/support-learning.js';
import { detectSeasonalShrink, hasRecentSqueeze, findStalledStrongHives, GROWTH_WINDOW_DAYS } from '../analytics/hive-advice.js';

// تغيّر الإطارات بين سجلين دون الإطار المنقول عمداً (موازنة حضنة): النمو أو التراجع الحقيقي فقط
const organicDelta = (cur, prev) => (cur.frames - prev.frames) - (cur.transferDelta || 0);

export function generateHiveRecommendations(manager, history) {
    const listDiv = getElement("recommendations-list");
    listDiv.innerHTML = "";
    
    if (history.length === 0) {
        return listDiv.innerHTML = `
        <div class="recommendation-card info empty-state">
            <i class="fas fa-robot" aria-hidden="true"></i>
            <p>أحتاج لبعض السجلات لأبدأ التحليل السحري لهذه الخلية.</p>
            <button data-action="show-main-tab" data-tab="hives-tab"><i class="fas fa-edit"></i> إضافة سجل فحص</button>
        </div>`;
    }

    const cfg = state.recsConfig || {};
    const maxQueenAge = cfg.maxQueenAge ?? 2;
    const swarmFramesThreshold = cfg.swarmFramesThreshold ?? 7;
    const rules = cfg.rules || {};
    const on = (k) => rules[k] !== false;
    const dayOf = (k, def) => Math.max(1, parseInt(cfg.followUpDays?.[k], 10) || def);
    const weakFrames = cfg.weakFramesThreshold ?? 3;

    const recommendations = [];
    const latest = history[history.length - 1];
    const { hiveId, frames, queenYear, queenStatus, notes = "" } = latest;
    // المخزون الفارغ (null) = وضع طبيعي؛ لا تُبنى عليه أي تحذيرات، وتُستعمل القيم فقط للإشارات الإيجابية
    const honeyFrames = latest.honeyFrames ?? 0;
    const pollenFrames = latest.pollenFrames ?? 0;
    const currentSeason = getCurrentStarSeason();
    // انكماش موسم السدر (أشهر 10–12): تراجع الإطارات فيه طبيعي وليس ضعفاً ولا فشل ملكة
    const sidrShrink = on('squeeze') ? detectSeasonalShrink(history) : null;
    
    // --- 1. محرك تحليل كفاءة الملكة (Queen Performance AI) ---
    let queenScore = 100;
    const qAge = queenYear ? (new Date().getFullYear() - parseInt(queenYear, 10)) : 0;
    if (qAge >= maxQueenAge) queenScore -= 30; // خصم للعمر بناءً على إعدادات النحال
    if (frames <= weakFrames && !sidrShrink) queenScore -= 20; // خصم لضعف الحضنة (لا يُخصم في انكماش السدر الطبيعي)
    if (history.length >= 2) {
        const prev = history[history.length - 2];
        const growth = organicDelta(latest, prev); // لا يُحتسب إطار نُقل عمداً في موازنة الحضنة
        if (growth > 1) queenScore = Math.min(100, queenScore + 20); // مكافأة للنمو السريع
        else if (growth < 0 && !sidrShrink) queenScore -= 15; // خصم للتراجع (إلا الانكماش الموسمي)
    }
    if (queenStatus !== "ملكة") queenScore = 0;

    // --- 2. محرك قراءة النصوص والسلوك (NLP Engine) ---
    // نحلّل ملاحظات آخر فحص بشري فقط؛ سجلات الأتمتة لا تُعدّ دليلاً على مرض أو سلوك
    const latestHuman = [...history].reverse().find(r => r.source !== 'automation');
    const textAnalysis = (latestHuman?.notes || "").toLowerCase();
    const treatedAfter = !!latestHuman && history.some(r =>
        r.source === 'automation' && r.autoTag === 'treatment' && new Date(r.date) > new Date(latestHuman.date));
    const isAggressive = hasKeyword(textAnalysis, ["شرس", "هجوم"]);
    const hasDiseases = !treatedAfter && hasKeyword(textAnalysis, ["فاروا", "مرض", "تكلس"]);

    // 🔴 الحالات الحرجة (تدخل فوري اليوم)
    if (on('queen') && queenStatus === "مكذبة") {
        recommendations.push({
            type: "danger",
            icon: "fa-skull-crossbones",
            title: "توقف! خلية مكذبة",
            text: "النظام يرفض استمرار هذه الخلية. انفض النحل بعيداً لمسافة 50 متراً وأنقذ الصناديق والإطارات فوراً.",
            autoSchedule: { category: "معالجة تكذيب", title: "نفض الخلية المكذبة أو ضمها", autoNotes: "⚡ تم نفض ومعالجة الخلية المكذبة", daysOffset: dayOf('falseQueen', 2) }
        });
    } else if (on('queen') && queenStatus === "بدون ملكة") {
        recommendations.push({
            type: "danger",
            icon: "fa-exclamation-triangle",
            title: "طوارئ: طائفة يتيمة",
            text: "كل يوم يمر يقربها من التكذيب. أضف ملكة ملقحة أو ضمها لأقرب خلية قوية لإنقاذ جيش الشغالات.",
            autoExec: { label: "⚡ توثيق إمداد بيض/ملكة", framesChange: 0, stockType: "", stockChange: 0, noteText: "⚡ [أتمتة]: تم إمداد الخلية اليتيمة بإطار بيض / بيت ملكي" },
            autoSchedule: { category: "فحص ملكات", title: "فحص قبول الملكة أو بيوت الطوارئ", autoNotes: "⚡ تم فحص حالة الملكة الجديدة", daysOffset: dayOf('queenCheck', 3) }
        });
    }
    if (on('varroa') && hasDiseases) {
         recommendations.push({
             type: "danger",
             icon: "fa-bug",
             title: "رصد وباء",
             text: "تم تسجيل إصابة مرضية/فاروا. استخدم العلاج المناسب فوراً وركز على الإطارات المفتوحة.",
             autoExec: { label: "⚡ توثيق بدء العلاج", tag: "treatment", framesChange: 0, stockType: "", stockChange: 0, noteText: "⚡ [أتمتة]: تم تطبيق الجرعة العلاجية الأولى (فاروا/مرض)" },
             autoSchedule: { category: "فحص فاروا", title: "فحص تساقط الفاروا بعد العلاج", autoNotes: "⚡ تم فحص تساقط الفاروا وتقييم العلاج", daysOffset: dayOf('varroaCheck', 4) }
         });
    }

    // 🟠 التحذيرات والتوقعات (تدخل خلال أسبوع)
    if (on('collapse') && !sidrShrink && history.length >= 3 && queenStatus === "ملكة") {
         const prev1 = history[history.length - 2];
         const prev2 = history[history.length - 3];
         if (organicDelta(latest, prev1) < 0 && organicDelta(prev1, prev2) < 0) {
             recommendations.push({
                 type: "warning",
                 icon: "fa-chart-line-down",
                 title: "انهيار تدريجي مرصود",
                 text: "المنحنى في هبوط لـ 3 فحوصات متتالية! تأكد من عدم وجود (دبور، سرقة، أو ملكة فاشلة).",
                 autoSchedule: { category: "فحص شامل", title: "فحص أسباب تراجع الكثافة وتضييق الخلية", autoNotes: "⚡ تم تضييق الخلية وفحص أسباب التراجع", daysOffset: 2 }
             });
         }
    }
    if (sidrShrink && !hasRecentSqueeze(history)) {
         recommendations.push({
             type: "info",
             icon: "fa-compress-arrows-alt",
             title: "🍂 انكماش موسم السدر (طبيعي)",
             text: `تراجعت الخلية من ${sidrShrink.from} إلى ${sidrShrink.to} إطار في موسم السدر، وهذا انكماش موسمي طبيعي وليس انهياراً. اضغطها على قدر نحلها: ارفع الإطارات الزائدة غير المغطاة بالنحل وابقِ الفاصل على قدر الطائفة.`,
             autoExec: { label: "✅ تم الضغط", tag: "squeeze", framesChange: 0, stockType: "", stockChange: 0, noteText: "⚡ [أتمتة]: تم ضغط الخلية على قدر نحلها ورفع الإطارات الزائدة (انكماش السدر)" },
             autoSchedule: { category: "ضغط خلية", title: "ضغط الخلية على قدر نحلها (انكماش السدر)", autoNotes: "⚡ تم ضغط الخلية على قدر نحلها", daysOffset: 1 }
         });
    }
    if (on('swarm') && (cfg.swarmSeasonOnly === false || (currentSeason && currentSeason.name.includes("بدء التوسعة"))) && frames >= swarmFramesThreshold && qAge > 0) {
         const honeyPressure = honeyFrames > 4 ? "، ويوجد ضغط عسل يضيق على الملكة" : "";
         recommendations.push({
             type: "warning",
             icon: "fa-wind",
             title: "خوارزمية التطريد تطلق إنذاراً",
             text: `الخلية قوية والملكة ليست جديدة${honeyPressure}. نسبة التطريد تتجاوز 80%. قم بالتقسيم أو رفع عاسلة فوراً.`,
             autoSchedule: { category: "منع تطريد", title: "فحص البيوت الملكية والتوسيع", autoNotes: "⚡ تم فحص التطريد ومراجعة التوسعة", daysOffset: dayOf('swarm', 5) }
         });
    }

    // 🔵 توجيهات استراتيجية واقتصادية (إدارة ذكية)
    if (queenStatus === "ملكة") {
        let qHtml = `أداء الملكة مقدر بـ <b>${queenScore}%</b>. `;
        if (queenScore >= 80 && on('economic')) {
             qHtml += "هذه الملكة (نخبة)، فكر في التربية منها وأخذ يرقات لإنتاج ملكات جديدة للمنحل.";
             recommendations.push({ type: "info", icon: "fa-crown", title: "جينات ممتازة مرصودة", text: qHtml });
        } else if (queenScore < 50 && on('replacement')) {
             qHtml += "ملكة غير منتجة وتستهلك موارد المنحل عبثاً. ضعها في جدول (الاستبدال أو الإعدام) للموسم القادم.";
             recommendations.push({
                 type: "warning",
                 icon: "fa-sync-alt",
                 title: "قرار استبدال استراتيجي",
                 text: qHtml,
                 autoSchedule: { category: "استبدال ملكة", title: "استبدال الملكة الضعيفة بملكة فتية", autoNotes: "⚡ تم استبدال الملكة ضمن خطة التجديد", daysOffset: 7 }
             });
        }
    }

    if (on('economic') && frames >= 8 && honeyFrames >= 5 && pollenFrames >= 2) {
         recommendations.push({
             type: "success",
             icon: "fa-medal",
             title: "جاهزية اقتصادية قصوى",
             text: "توازن مثالي بين الجيش والمؤونة. الخلية جاهزة تماماً لقطفة العسل القادمة.",
             autoSchedule: { category: "رفع عاسلة/فرز", title: "تركيب عاسلة أو تجهيز لقطفة العسل", autoNotes: "⚡ تم تجهيز الخلية للفيض / رفع العاسلة", daysOffset: 2 }
         });
    }
    
    if (on('behavior') && isAggressive) recommendations.push({ type: "info", icon: "fa-shield-alt", title: "سلوك عدواني", text: "الذكاء الاصطناعي لاحظ تسجيلك لطباع شرسة. هذه الجينات مزعجة في الإدارة، فكر بتغيير السلالة تدريجياً." });

    // تطبيق فلتر نمط العرض من إعدادات المستشار الذكي
    const filteredRecs = cfg.mode === 'critical'
        ? recommendations.filter(r => r.type === 'danger' || r.type === 'warning')
        : recommendations;

    if (filteredRecs.length === 0) {
        filteredRecs.push({ type: "success", icon: "fa-check-double", title: (cfg.mode === 'critical' && recommendations.length > 0) ? "لا تنبيهات حرجة" : "انسجام تام", text: (cfg.mode === 'critical' && recommendations.length > 0) ? `لا توجد حالات حرجة حالياً، و${recommendations.length} توصية غير حرجة مخفية (نمط الطوارئ فقط مفعّل).` : "معادلة الخلية (حضنة/عمر الملكة) في أفضل حالاتها الممكنة حالياً." });
    }

    // طباعة النتائج بتصميم 2026 مع أزرار data-action
    filteredRecs.forEach(rec => {
        let extraHTML = "";
        if (rec.title.includes("جينات") || rec.title.includes("استبدال")) {
             extraHTML = `<div style="background: rgba(0,0,0,0.1); border-radius:10px; height:6px; margin-top:8px; overflow:hidden;"><div style="width:${queenScore}%; background:var(--header-color); height:100%;"></div></div>`;
        }

        let actionsHTML = "";
        if (hiveId && (rec.autoExec || rec.autoSchedule)) {
            actionsHTML = `
                <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:10px;">
                    ${rec.autoExec ? `
                        <button type="button"
                            data-action="rec-exec-now"
                            data-hives="${hiveId}"
                            data-frames="${rec.autoExec.framesChange}"
                            data-stock-type="${rec.autoExec.stockType || ''}"
                            data-stock="${rec.autoExec.stockChange}"
                            data-note="${rec.autoExec.noteText}"
                            data-tag="${rec.autoExec.tag || ''}"
                            style="background:var(--success-color, #10b981); color:#fff; border:none; border-radius:6px; padding:5px 10px; font-size:0.8rem; cursor:pointer; font-weight:bold;">
                            ${rec.autoExec.label}
                        </button>` : ''}
                    ${rec.autoSchedule ? `
                        <button type="button"
                            data-action="rec-schedule-task"
                            data-hives="${hiveId}"
                            data-category="${rec.autoSchedule.category}"
                            data-title="${rec.autoSchedule.title}"
                            data-notes="${rec.autoSchedule.autoNotes}"
                            data-days="${rec.autoSchedule.daysOffset}"
                            data-frames-delta="${rec.autoSchedule.framesDelta || 0}"
                            data-honey-delta="${rec.autoSchedule.honeyDelta || 0}"
                            style="background:var(--info-color, #3b82f6); color:#fff; border:none; border-radius:6px; padding:5px 10px; font-size:0.8rem; cursor:pointer; font-weight:bold;">
                            📅 جدولة للمتابعة
                        </button>` : ''}
                </div>
            `;
        }

        listDiv.innerHTML += `
        <div class="recommendation-card ${rec.type}" style="position:relative; padding-right: 45px; overflow:hidden;">
            <div style="position:absolute; right:10px; top:15px; font-size:1.5rem; opacity:0.8;"><i class="fas ${rec.icon}"></i></div>
            <h4 style="margin-bottom:5px;">${rec.title}</h4>
            <p style="font-size:0.9rem; margin:0; line-height:1.5;">${rec.text}</p>
            ${extraHTML}
            ${actionsHTML}
        </div>`;
    });
}

let siteRenderToken = 0;

export async function generateSiteRecommendations(manager) {
    const listDiv = getElement("site-recommendations-list");
    // رمز الاستدعاء: أي استدعاء أحدث يُلغي القديم فلا تتكرر البطاقات
    const token = ++siteRenderToken;
    const hives = await manager.loadHives();
    const allHistory = await manager.loadHistory();
    if (token !== siteRenderToken) return;
    let html = "";
    
    if (hives.length === 0) return listDiv.innerHTML = `
        <div class="recommendation-card info empty-state">
            <i class="fas fa-seedling" aria-hidden="true"></i>
            <p>بانتظار بيانات الموقع لإنشاء الخرائط التحليلية.</p>
            <button data-action="show-main-tab" data-tab="hives-tab"><i class="fas fa-plus"></i> إضافة أول خلية</button>
        </div>`;

    const cfg = state.recsConfig || {};
    const epidemicMin = cfg.epidemicMinHives ?? 3;
    const swarmThreshold = cfg.swarmFramesThreshold ?? 7;
    const rules = cfg.rules || {};
    const on = (k) => rules[k] !== false;
    const weakFrames = cfg.weakFramesThreshold ?? 3;

    const recommendations = [];
    const count = hives.length;
    
    // --- محرك تحليل الموقع الذكي (Site-wide AI) ---
    
    // 1. حساب مؤشر قوة الموقع العام (Site Vigor Index)
    let totalScore = 0;
    let totalHoney = 0;
    let honeyRecorded = 0; // خلايا سُجّل لها عسل فقط (الفارغ لا يدخل المتوسط)
    let strongHives = [], weakHives = [];
    
    hives.forEach(h => {
        totalScore += manager.calculateHealthScore(h);
        if (h.honeyFrames !== null && h.honeyFrames !== undefined) { totalHoney += h.honeyFrames; honeyRecorded++; }
        if (h.frames >= swarmThreshold) strongHives.push(h.hiveId);
        if (h.frames <= weakFrames) weakHives.push(h.hiveId);
    });
    
    const avgHealth = Math.round(totalScore / count);
    const avgHoney = honeyRecorded > 0 ? totalHoney / honeyRecorded : null;

    // 1.5 سياق الموسم: انكماش السدر، والضغط الموثّق، وسجلات كل خلية
    const now = new Date();
    const currentSeason = getCurrentStarSeason();
    const historyByHive = new Map();
    allHistory.forEach(r => {
        if (!historyByHive.has(r.hiveId)) historyByHive.set(r.hiveId, []);
        historyByHive.get(r.hiveId).push(r);
    });
    historyByHive.forEach(list => list.sort((a, b) => new Date(a.date) - new Date(b.date)));
    // خبرة الدعم المتراكمة لكل خلية (ما كنتَ تفعله معها ونتائجه)
    const supportProfiles = buildHiveProfiles(historyByHive, { weak: weakFrames });

    const squeezeOn = on('squeeze');
    const shrunk = new Map();       // خلايا في انكماش موسمي طبيعي (السدر)
    const squeezed = new Set();     // خلايا وُثّق ضغطها مؤخراً
    hives.forEach(h => {
        const recs = historyByHive.get(h.hiveId) || [];
        if (squeezeOn) {
            const s = detectSeasonalShrink(recs, now);
            if (s) shrunk.set(h.hiveId, s);
        }
        if (hasRecentSqueeze(recs, now)) squeezed.add(h.hiveId);
    });

    // 2. خوارزمية التوزيع الذكي للموارد (Resource Balancing)
    // فترة تهدئة: الخلية التي شاركت في موازنة (سحبًا أو دعمًا) قبل أيام قليلة، أو لها مهمة موازنة معلّقة،
    // لا تدخل موازنة جديدة؛ فالحضنة المنقولة تحتاج وقتاً لتظهر نتيجتها، ولا معنى لإعادة التوصية فور التنفيذ.
    const cooldownMs = Math.max(0, Number(cfg.balanceCooldownDays ?? 7)) * 24 * 60 * 60 * 1000;
    const coolingHives = new Set();
    allHistory.forEach(r => {
        if (r.source === 'automation' && r.autoTag === 'balance' && (Date.now() - new Date(r.date)) <= cooldownMs) {
            coolingHives.add(r.hiveId);
        }
    });
    (await manager.loadTasks()).forEach(t => {
        if (t.category === 'موازنة حضنة') (t.hiveIds || []).forEach(id => coolingHives.add(id));
    });

    // أولوية الضغط على الدعم: الخلية الضعيفة تُضغط أولاً (رفع الإطارات الزائدة)، ولا تدخل الدعم إلا بعد توثيق ضغطها.
    // خلايا انكماش السدر تُضغط على قدر نحلها ولا تستقبل دعماً ولا تمنحه، فتراجعها موسمي طبيعي.
    const strongAvailable = strongHives.filter(id => !shrunk.has(id));
    const weakNeedSqueeze = squeezeOn && strongAvailable.length >= 1
        ? weakHives.filter(id => !shrunk.has(id) && !squeezed.has(id))
        : [];
    const shrunkNeedSqueeze = [...shrunk.keys()].filter(id => !squeezed.has(id));

    if (weakNeedSqueeze.length > 0) {
        recommendations.push({
            type: "info", icon: "fa-compress-arrows-alt",
            title: "🗜️ اضغط الخلايا الضعيفة أولاً",
            text: `الخلايا الضعيفة (${weakNeedSqueeze.join(',')}) تُضغط قبل أي دعم: ارفع البراويز الزائدة غير المغطاة بالنحل وأبقِ الفاصل على قدر الطائفة. بعد توثيق الضغط تظهر توصية الدعم من الخلايا القوية (${strongAvailable.join(',')}) إن بقي لها داعٍ.`,
            hiveIds: weakNeedSqueeze,
            autoExec: { label: `✅ تم الضغط (${weakNeedSqueeze.length} خلية)`, tag: "squeeze", framesChange: 0, stockType: "", stockChange: 0, noteText: "⚡ [أتمتة]: تم ضغط الخلية ورفع الإطارات الزائدة قبل أي دعم" },
            autoSchedule: { category: "ضغط خلية", title: "ضغط الخلايا الضعيفة ورفع الإطارات الزائدة", autoNotes: "⚡ تم ضغط الخلية ورفع الإطارات الزائدة", daysOffset: 1 }
        });
    }
    if (shrunkNeedSqueeze.length > 0) {
        const detail = shrunkNeedSqueeze.map(id => `خلية ${id} (${shrunk.get(id).from}←${shrunk.get(id).to})`).join('، ');
        recommendations.push({
            type: "info", icon: "fa-leaf",
            title: "🍂 انكماش موسم السدر (طبيعي)",
            text: `${detail}: تراجع موسمي طبيعي في السدر وليس انهياراً. اضغطها على قدر نحلها، ولا تُسحب إطارات دعم من الخلايا القوية في هذه الفترة.`,
            hiveIds: shrunkNeedSqueeze,
            autoExec: { label: `✅ تم الضغط (${shrunkNeedSqueeze.length} خلية)`, tag: "squeeze", framesChange: 0, stockType: "", stockChange: 0, noteText: "⚡ [أتمتة]: تم ضغط الخلية على قدر نحلها (انكماش السدر)" },
            autoSchedule: { category: "ضغط خلية", title: "ضغط الخلايا على قدر نحلها (انكماش السدر)", autoNotes: "⚡ تم ضغط الخلية على قدر نحلها", daysOffset: 1 }
        });
    }

    const balanceStrong = strongAvailable.filter(id => !coolingHives.has(id));
    const balanceWeak = weakHives.filter(id =>
        !coolingHives.has(id) && !shrunk.has(id) && (!squeezeOn || squeezed.has(id)));

    if (on('balance') && balanceStrong.length >= 1 && balanceWeak.length >= 1) {
         // الأقوى يمنح الأضعف: ترتيب المانحة تنازلياً والمستلمة تصاعدياً ثم الجمع زوجاً بزوج
         const framesOf = new Map(hives.map(h => [h.hiveId, h.frames]));
         // الترتيب بالإطارات أولاً، وعند التساوي تُفضَّل الخلية الأكثر تحمّلاً/استجابة بحسب تاريخك معها
         const donors = rankDonors(balanceStrong, framesOf, supportProfiles);
         const receivers = rankReceivers(balanceWeak, framesOf, supportProfiles);
         const pairCount = Math.min(donors.length, receivers.length, 3);
         const pairs = Array.from({ length: pairCount }, (_, i) => ({ donor: donors[i], receiver: receivers[i] }));
         const activeDonors = pairs.map(p => p.donor);
         const activeReceivers = pairs.map(p => p.receiver);

         recommendations.push({ 
             type: "info", icon: "fa-random", 
             title: "⚖️ خطة توازن (Cross-Balance)", 
             text: `الخلايا الضعيفة (${activeReceivers.join(',')}) مضغوطة الآن وما زالت بحاجة دعم: اسحب إطار حضنة مغلق من الخلايا القوية (${activeDonors.join(',')}) لتقويتها.`,
             hiveIds: [...activeDonors, ...activeReceivers],
             customCrossBalance: { pairs },
             experience: [
                 ...pairs.map(p => describePair(p.donor, p.receiver, supportProfiles)).filter(Boolean),
                 ...activeDonors.filter(id => isDonorRisky(supportProfiles.get(id)))
                     .map(id => `خلية ${id} تراجعت بعد السحب منها في أغلب المرات السابقة: فكّر في تعويضها أو اختيار مانحة أخرى.`)
             ]
         });
    }

    // 2.5 ركود الخلية القوية: لا نُظهر إلا هذا التنبيه للخلايا القوية في موسم التوسعة
    if (on('stall') && (currentSeason?.name || '').includes('بدء التوسعة')) {
        const stalled = findStalledStrongHives({ hives, historyByHive, strongThreshold: swarmThreshold, now });
        if (stalled.length > 0) {
            const detail = stalled.map(s => `خلية ${s.hiveId} (${s.frames} إطار)`).join('، ');
            const avg = Math.max(...stalled.map(s => s.peerAvg));
            recommendations.push({
                type: "warning", icon: "fa-pause-circle",
                title: "⏸️ خلية قوية متوقفة عن النمو",
                text: `${detail}: قوية لكنها لم تنمُ خلال آخر ${GROWTH_WINDOW_DAYS} يوماً بينما نمت بقية خلايا الموقع بمتوسط +${avg} إطار. افحص الملكة (عمرها ووضع البيض) وتأكد أن الحضنة غير محجوزة بالعسل.`,
                hiveIds: stalled.map(s => s.hiveId),
                autoSchedule: { category: "فحص ركود", title: "فحص سبب توقف نمو الخلية القوية (الملكة / حجز الحضنة)", autoNotes: "⚡ تم فحص سبب توقف نمو الخلية القوية", daysOffset: 2 }
            });
        }
    }

    // 3. تحليل الانتشار الوبائي المكاني (Epidemic Radar)
    const recentRecords = allHistory.filter(r => (new Date() - new Date(r.date)) <= 14 * 24 * 60 * 60 * 1000);
    // الرادار يعدّ فقط ملاحظات الفحوص البشرية، ويستثني الخلية التي سُجّل لها علاج بعد آخر رصد
    let varroaInfected = new Set();
    const lastDisease = new Map();
    const lastTreat = new Map();
    recentRecords.forEach(r => {
        const t = new Date(r.date).getTime();
        if (r.source === 'automation') {
            if (r.autoTag === 'treatment') lastTreat.set(r.hiveId, Math.max(lastTreat.get(r.hiveId) || 0, t));
            return;
        }
        if (r.notes && hasKeyword(r.notes, ['فاروا', 'مرض'])) {
            lastDisease.set(r.hiveId, Math.max(lastDisease.get(r.hiveId) || 0, t));
        }
    });
    lastDisease.forEach((t, id) => { if ((lastTreat.get(id) || 0) < t) varroaInfected.add(id); });

    if (on('epidemic') && varroaInfected.size >= epidemicMin) {
        const infectedIds = Array.from(varroaInfected);
        const allSiteHiveIds = hives.map(h => h.hiveId);
        recommendations.push({ 
            type: "danger", icon: "fa-biohazard", 
            title: "🔴 رادار الأوبئة: خطر تفشي", 
            text: `تحذير: تم رصد (أمراض/فاروا) في ${varroaInfected.size} خلايا خلال الأسبوعين الماضيين. هذا مؤشر لانتشار وبائي قادم، ابدأ مكافحة جماعية للمنحل بأكمله الليلة.`,
            hiveIds: allSiteHiveIds,
            autoExec: {
                label: `⚡ توثيق علاج جماعي للمنحل (${allSiteHiveIds.length} خلية)`,
                tag: "treatment",
                framesChange: 0,
                stockType: "",
                stockChange: 0,
                noteText: "⚡ [أتمتة رادار الأوبئة]: تم تطبيق جرعة مكافحة جماعية للفاروا/الأمراض لكامل الموقع"
            },
            autoSchedule: {
                category: "مكافحة وبائية",
                title: `مكافحة جماعية وفحص تساقط الفاروا (البؤرة: ${infectedIds.join(',')})`,
                autoNotes: "⚡ [أتمتة رادار الأوبئة]: تم تنفيذ المكافحة الجماعية وفحص التساقط",
                daysOffset: 1
            }
        });
    }

    // 4. وفرة المرعى (إشارة إيجابية فقط؛ لا يُولَّد أي تنبيه لقلة المخزون أو غيابه)
    if (on('food') && avgHoney !== null && avgHoney > 4) {
         const strongForSuper = hives.filter(h => h.frames >= swarmThreshold || (h.honeyFrames ?? 0) >= 4).map(h => h.hiveId);
         const targetIds = strongForSuper.length > 0 ? strongForSuper : hives.map(h => h.hiveId);
         recommendations.push({ 
             type: "excess", icon: "fa-tint", 
             title: "🍯 فيض رحيقي ممتاز", 
             text: `المرعى حول الموقع غزير جداً (متوسط المخزون ${avgHoney.toFixed(1)}). استغل الفرصة وركب العاسلات (الطوابق) لجمع أكبر قدر من العسل.`,
             hiveIds: targetIds,
             autoSchedule: {
                 category: "استغلال الفيض",
                 title: "تركيب العاسلات على الخلايا القوية",
                 autoNotes: "⚡ [أتمتة الفيض الرحيقي]: تم تركيب العاسلات",
                 daysOffset: 2
             }
         });
    }

    // 5. تقرير صحة الموقع الشامل
    let healthColor = avgHealth > 75 ? "var(--success-color)" : (avgHealth > 50 ? "var(--warning-color)" : "var(--danger-color)");
    let healthIcon = avgHealth > 75 ? "fa-heartbeat" : "fa-heart-broken";
    
    html += `
        <div style="background: rgba(0,0,0,0.03); border: 1px solid var(--border-color); border-radius: 12px; padding: 15px; margin-bottom: 15px; display:flex; align-items:center; justify-content:space-between;">
            <div>
                <h4 style="margin:0 0 5px 0;"><i class="fas fa-satellite"></i> تقييم ذكاء الموقع</h4>
                <p style="margin:0; font-size:0.85rem; color:#5a6667;">مؤشر الحيوية العام</p>
            </div>
            <div style="font-size:2rem; font-weight:bold; color:${healthColor};">
                ${avgHealth}% <i class="fas ${healthIcon}" style="font-size:1.5rem;"></i>
            </div>
        </div>
    `;

    // فلتر نمط العرض للموقع
    const siteFilteredRecs = cfg.mode === 'critical'
        ? recommendations.filter(r => r.type === 'danger' || r.type === 'deficit')
        : recommendations;

    if (siteFilteredRecs.length === 0) {
         siteFilteredRecs.push({ type: "success", icon: "fa-robot", title: (cfg.mode === 'critical' && recommendations.length > 0) ? "لا تنبيهات حرجة" : "منظومة مثالية", text: (cfg.mode === 'critical' && recommendations.length > 0) ? `لا توجد تهديدات حرجة، و${recommendations.length} توصية غير حرجة مخفية (نمط الطوارئ فقط مفعّل).` : "لم يرصد الرادار أي تهديدات وفق معاييرك المخصصة. إدارة الموقع تسير بكفاءة تشغيلية ممتازة." });
    }

    siteFilteredRecs.forEach(rec => {
        let actionsHTML = "";
        if (rec.hiveIds && rec.hiveIds.length > 0) {
            const hivesAttr = rec.hiveIds.join(",");
            actionsHTML = `
                <div class="rec-automation-actions" style="display:flex; flex-wrap:wrap; gap:8px; margin-top:10px;">
                    ${rec.customCrossBalance ? `
                        <button type="button" data-action="start-support-round"
                            data-pairs="${rec.customCrossBalance.pairs.map(p => `${p.donor}-${p.receiver}`).join(',')}"
                            style="width:100%; background:var(--success-color, #10b981); color:#fff; border:none; border-radius:8px; padding:12px; font-size:1rem; cursor:pointer; font-weight:bold;">
                            🚶 جولة الدعم (${rec.customCrossBalance.pairs.length === 1 ? 'زوج واحد' : rec.customCrossBalance.pairs.length + ' أزواج'}): ضغطة لكل زوج
                        </button>
                        <div style="width:100%; display:flex; flex-direction:column; gap:6px;">
                            ${rec.customCrossBalance.pairs.map(p => `
                            <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px; background:var(--bg-color); border-radius:6px; padding:6px 10px;">
                                <span style="font-weight:bold;">خلية ${p.donor} ← خلية ${p.receiver}</span>
                                <span style="display:flex; flex-wrap:wrap; gap:6px;">
                                    <button type="button" data-action="rec-balance-pair" data-donor="${p.donor}" data-receiver="${p.receiver}"
                                        style="background:var(--success-color, #10b981); color:#fff; border:none; border-radius:6px; padding:6px 12px; font-size:0.82rem; cursor:pointer; font-weight:bold;">
                                        ✅ تم الدعم
                                    </button>
                                    <button type="button" data-action="rec-balance-schedule" data-donor="${p.donor}" data-receiver="${p.receiver}"
                                        style="background:var(--info-color, #3b82f6); color:#fff; border:none; border-radius:6px; padding:6px 12px; font-size:0.82rem; cursor:pointer; font-weight:bold;">
                                        📅 جدولة
                                    </button>
                                </span>
                            </div>`).join('')}
                        </div>
                    ` : ''}
                    ${rec.autoExec ? `
                        <button type="button"
                            data-action="rec-exec-now"
                            data-hives="${hivesAttr}"
                            data-frames="${rec.autoExec.framesChange}"
                            data-stock-type="${rec.autoExec.stockType || ''}"
                            data-stock="${rec.autoExec.stockChange}"
                            data-note="${rec.autoExec.noteText}"
                            data-tag="${rec.autoExec.tag || ''}"
                            style="background:var(--success-color, #10b981); color:#fff; border:none; border-radius:6px; padding:6px 12px; font-size:0.82rem; cursor:pointer; font-weight:bold;">
                            ${rec.autoExec.label}
                        </button>
                    ` : ''}
                    ${rec.autoSchedule ? `
                        <button type="button"
                            data-action="rec-schedule-task"
                            data-hives="${hivesAttr}"
                            data-category="${rec.autoSchedule.category}"
                            data-title="${rec.autoSchedule.title}"
                            data-notes="${rec.autoSchedule.autoNotes}"
                            data-days="${rec.autoSchedule.daysOffset}"
                            data-frames-delta="${rec.autoSchedule.framesDelta || 0}"
                            data-honey-delta="${rec.autoSchedule.honeyDelta || 0}"
                            style="background:var(--info-color, #3b82f6); color:#fff; border:none; border-radius:6px; padding:6px 12px; font-size:0.82rem; cursor:pointer; font-weight:bold;">
                            📅 جدولة في المهام (${rec.hiveIds.length})
                        </button>
                    ` : ''}
                </div>
            `;
        }

        html += `
        <div class="recommendation-card ${rec.type}" style="position:relative; padding-right: 45px; overflow:hidden;">
            <div style="position:absolute; right:10px; top:15px; font-size:1.5rem; opacity:0.8;"><i class="fas ${rec.icon}"></i></div>
            <h4 style="margin-bottom:5px;">${rec.title}</h4>
            <p style="font-size:0.9rem; margin:0; line-height:1.5;">${rec.text}</p>
            ${rec.experience && rec.experience.length ? `<ul style="margin:8px 0 0; padding-inline-start:18px; font-size:0.82rem; opacity:.9;">${rec.experience.map(e => `<li>🧠 ${escapeHtml(e)}</li>`).join('')}</ul>` : ''}
            ${actionsHTML}
        </div>`;
    });

    listDiv.innerHTML = html;
}
