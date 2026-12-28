import { queenDueDate, daysSince, QUEEN_STAGES } from './queen-due.js';
import { queenLoss } from '../analytics/progress.js';
// ==========================================
// محرك الأتمتة والجدولة الذكية: AutomationEngine
// متوافق مع DBHelper و FirebaseHelper و state.recsConfig
// ==========================================

import { DBHelper } from '../core/db-helper.js';
import { managers, state } from '../core/state.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { showModal, hideModal, showNotification } from '../ui/notifications.js';
import { escapeHtml } from '../core/utils.js';
import { registerUndo } from '../core/undo.js';
import { hasKeyword } from '../analytics/note-keywords.js';
import { getCurrentStarSeason } from './star-seasons.js';
import { REFILL, REFILL_LABELS, buildHiveProfiles, describePair, netFrameChange, normalizeChoices, suggestChoices } from '../analytics/support-learning.js';

// تاريخ محلي بصيغة YYYY-MM-DD (بدلاً من UTC الذي قد يزيح اليوم قرب منتصف الليل)
const localISODate = (d = new Date()) =>
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const AutomationEngine = {
    todayStr: () => localISODate(),

    /**
     * تحليل سجل الفحص الجديد وتوليد مهام مجدولة تلقائياً في قاعدة البيانات والسحابة
     */
    async processInspection(record, manager) {
        // احترام إعداد إيقاف الأتمتة التلقائية من لوحة إعدادات المستشار الذكي
        if (state.recsConfig && state.recsConfig.autoTasks === false) return;
        if (!record || !record.hiveId || !manager) return;
        // السجلات الناتجة عن الأتمتة لا تُحلَّل نصياً (تمنع توليد مهام من نصوص صنعها النظام نفسه)
        if (record.source === 'automation') return;

        const existingTasks = await manager.loadTasks();
        const newTasks = [];
        const notes = (record.notes || "").toLowerCase();
        const hiveId = record.hiveId;
        const cfg = state.recsConfig || {};
        const swarmThreshold = cfg.swarmFramesThreshold ?? 7;
        const on = (k) => cfg.rules?.[k] !== false;
        const dayOf = (k, def) => Math.max(1, parseInt(cfg.followUpDays?.[k], 10) || def);
        const swarmSeasonOk = cfg.swarmSeasonOnly === false ||
            (getCurrentStarSeason()?.name || "").includes("بدء التوسعة");

        const getFutureDate = (days) => {
            const d = new Date();
            d.setDate(d.getDate() + days);
            return localISODate(d);
        };

        // يوم الفقدان: التاريخ اليدوي، وإلا أول فحص في سلسلة الفحوص الحالية بلا ملكة
        const loss = record.queenStatus && record.queenStatus !== "ملكة"
            ? queenLoss((await manager.loadHives()).filter(h => h.hiveId === hiveId)) : null;
        const lostDate = record.queenLostDate || (loss ? localISODate(new Date(loss.since)) : "");
        const queenDue = (k, def) => queenDueDate(lostDate, dayOf(k, def));
        const moved = [];   // مهام ملكة قائمة يتغيّر موعدها بعد كتابة تاريخ يدوي
        const addUniqueTask = (dueDate, category, text, autoNotes) => {
            const tag = `[خلية #${hiveId}]`;
            const same = existingTasks.find(t => t.text && t.text.includes(tag) && t.text.includes(category));
            const fromLoss = record.queenLostDate && ["هدم البيوت", "خروج ملكات", "تلقيح الملكة", "معالجة تكذيب"].includes(category);
            if (same && fromLoss && !same.completed && same.dueDate && same.dueDate !== dueDate) {
                moved.push({ ...same, dueDate, text: same.text.replace(`[${same.dueDate}]`, `[${dueDate}]`) });
            }
            if (!same) {
                newTasks.push({
                    siteId: manager.siteId,
                    text: `🤖 [${dueDate}] ${tag} (${category})${text ? `: ${text}` : ''}`,
                    isAuto: true,
                    hiveId: hiveId,
                    dueDate: dueDate,
                    category: category,
                    autoNotes: autoNotes
                });
            }
        };

        // 1. أتمتة متابعة الملكة (بدون ملكة / مكذبة)
        if (on('queen')) {
            if (record.queenStatus === "بدون ملكة") {
                const elapsed = daysSince(lostDate);
                for (const stage of QUEEN_STAGES) {
                    // المرحلة التي فات وقتها لا تُنشأ؛ المهلة تتبع الموعد إن غيّرته في الإعدادات
                    const last = stage.last + dayOf(stage.key, stage.days) - stage.days;
                    if (elapsed <= last) {
                        // وضع البيض يُحسب من يوم خروج الملكات
                        const base = stage.after ? dayOf(stage.after, 16) : 0;
                        addUniqueTask(queenDueDate(lostDate, base + dayOf(stage.key, stage.days)), stage.category, stage.text, stage.note);
                    }
                }
            } else if (record.queenStatus === "مكذبة") {
                addUniqueTask(queenDue('falseQueen', 2), "معالجة تكذيب",
                    "نفض الخلية المكذبة أو ضمها لخلية قوية",
                    "تم إجراء معالجة للخلية المكذبة (توثيق آلي ⚡)");
            }
        }

        // 2. أتمتة متابعة علاج الفاروا
        if (on('varroa') && hasKeyword(notes, ["فاروا", "شرائط", "علاج", "فورميك", "أوكساليك"])) {
            addUniqueTask(getFutureDate(dayOf('varroaCheck', 4)), "فحص فاروا",
                "مراقبة تساقط الفاروا بعد الجرعة العلاجية",
                "تم فحص قاعدة الخلية ومراقبة تساقط الفاروا بعد العلاج (توثيق آلي ⚡)");
            addUniqueTask(getFutureDate(dayOf('varroaRemoval', 21)), "إزالة علاج",
                "إزالة شرائط الفاروا أو تكرار الدورة العلاجية",
                "تمت إزالة شرائط العلاج وإنهاء الدورة العلاجية للفاروا (توثيق آلي ⚡)");
        }

        // 3. أتمتة التغذية: فقط عند ذكرها في الملاحظات (المخزون لا يولّد مهام ولا تنبيهات)
        if (on('feeding') && hasKeyword(notes, ["تغذية", "محلول", "عجينة"])) {
            addUniqueTask(getFutureDate(dayOf('feeding', 4)), "تغذية",
                "تقديم دفعة تغذية",
                "تم تقديم دفعة التغذية المجدولة لدعم الخلية (توثيق آلي ⚡)");
        }

        // 4. أتمتة منع التطريد (نفس عتبة وموسم إنذار المستشار)
        if (on('swarm') && ((record.frames >= swarmThreshold && swarmSeasonOk) || hasKeyword(notes, ["بيوت ملكية", "تطريد"]))) {
            addUniqueTask(getFutureDate(dayOf('swarm', 5)), "منع تطريد",
                "فحص التطريد (رفع عاسلة / تقسيم)",
                "تم فحص الخلية القوية وتوسيعها لمنع التطريد (توثيق آلي ⚡)");
        }

        for (const task of moved) {
            await DBHelper.put("tasks", task);
            if (FirebaseHelper.currentUser) FirebaseHelper.saveItem("tasks", task.id, task).catch(() => {});
        }
        if (moved.length > 0) {
            manager.displayTasks();
            showNotification(`تم تحديث موعد ${moved.length} من مهام الملكة للخلية ${hiveId}`, "info", 4000);
        }
        if (newTasks.length > 0) {
            for (const taskData of newTasks) {
                const newTaskId = await DBHelper.add("tasks", taskData);
                taskData.id = newTaskId;
                if (FirebaseHelper.currentUser) {
                    FirebaseHelper.saveItem("tasks", newTaskId, taskData).catch(() => {});
                }
            }
            manager.displayTasks();
            showNotification(`🤖 تم جدولة ${newTasks.length} مهمة متابعة ذكية للخلية ${hiveId}`, "info", 4000);
        }
    },

    /**
     * تنفيذ المهمة (الفردية أو الجماعية) بضغطة زر واحدة وتوثيقها في سجلات الخلايا
     */
    /**
     * نافذة موحّدة قبل أي إجراء جماعي: اختيار الخلايا، ومع askFrames (الضغط) تُكتب أيضاً
     * "عدد الإطارات الآن" لكل خلية بعد أن ترفع الزائد يدوياً. تُرجع { ids, frames } أو null عند الإلغاء.
     */
    async pickHives(hiveIds, { title = "اختر الخلايا", message = "", confirmText = "متابعة", manager = null, askFrames = false } = {}) {
        const ids = Array.isArray(hiveIds) ? hiveIds : [];
        if (ids.length === 0) return null;
        if (ids.length === 1 && !askFrames) return { ids, frames: {} };

        let current = {};
        if (askFrames && manager) {
            const all = await manager.loadHives();
            ids.forEach(id => { const h = all.find(x => x.hiveId === id); if (h) current[id] = h.frames; });
        }
        const btn = "padding:2px 12px;min-height:auto;font-size:1.1em;line-height:1.4;";
        const rows = ids.map(id => {
            const cur = current[id];
            const stepper = askFrames && cur !== undefined ? `
                <span style="margin-inline-start:auto;display:flex;align-items:center;gap:4px;">
                    <button type="button" class="auto-frames-step" data-id="${id}" data-step="-1" style="${btn}">−</button>
                    <input type="number" class="auto-frames-input" data-id="${id}" min="1" value="${cur}" style="width:58px;text-align:center;padding:4px;min-height:auto;">
                    <button type="button" class="auto-frames-step" data-id="${id}" data-step="1" style="${btn}">+</button>
                </span>` : "";
            return `<label style="display:flex;align-items:center;gap:10px;padding:4px;margin:0;min-height:40px;border-bottom:1px solid var(--border-color);">
                    <input type="checkbox" class="auto-task-pick" value="${escapeHtml(String(id))}" checked style="width:20px;height:20px;min-height:0;margin:0;padding:0;flex-shrink:0;">
                    <span>خلية ${escapeHtml(String(id))}${askFrames && cur !== undefined ? ` <small style="opacity:.7">(كانت ${cur})</small>` : ""}</span>
                    ${stepper}
                </label>`;
        }).join("");

        return new Promise((resolve) => {
            showModal({
                title, message, confirmText,
                customHTML: `<div style="display:flex;gap:8px;margin-bottom:8px;">
                        <button type="button" id="auto-pick-all" style="padding:4px 10px;min-height:auto;font-size:0.85em;">تحديد الكل</button>
                        <button type="button" id="auto-pick-none" style="padding:4px 10px;min-height:auto;font-size:0.85em;">إلغاء التحديد</button>
                    </div>
                    <div id="auto-pick-list" style="max-height:260px;overflow-y:auto;text-align:right;">${rows}</div>`,
                onConfirm: () => {
                    const picked = [...document.querySelectorAll('.auto-task-pick:checked')].map(c => parseInt(c.value, 10));
                    if (picked.length === 0) return showNotification("حدد خلية واحدة على الأقل.", "warning");
                    const frames = {};
                    document.querySelectorAll('.auto-frames-input').forEach(inp => {
                        const id = parseInt(inp.dataset.id, 10);
                        const v = parseInt(inp.value, 10);
                        if (picked.includes(id) && !Number.isNaN(v)) frames[id] = Math.max(1, v);
                    });
                    hideModal();
                    resolve({ ids: picked, frames });
                }
            });
            const setAll = (v) => document.querySelectorAll('.auto-task-pick').forEach(c => { c.checked = v; });
            document.getElementById('auto-pick-all')?.addEventListener('click', () => setAll(true));
            document.getElementById('auto-pick-none')?.addEventListener('click', () => setAll(false));
            document.getElementById('auto-pick-list')?.addEventListener('click', (e) => {
                const b = e.target.closest('.auto-frames-step');
                if (!b) return;
                e.preventDefault();
                const inp = document.querySelector(`.auto-frames-input[data-id="${b.dataset.id}"]`);
                if (inp) inp.value = Math.max(1, (parseInt(inp.value, 10) || 1) + parseInt(b.dataset.step, 10));
            });
        });
    },

    async executeAutoTask(taskId, manager, selection = null) {
        if (!manager) return;
        const tasks = await manager.loadTasks();
        const task = tasks.find(t => String(t.id) === String(taskId));
        if (!task) return;

        // مهمة موازنة حضنة: تُنفَّذ كنقل فعلي (-1/+1) بدل تسجيل بلا تغيير في الإطارات
        if (task.balancePair) {
            const done = await this.executeBalancePair(task.balancePair.donor, task.balancePair.receiver, manager);
            if (!done) return;
            await manager.deleteTask(task.id);
            manager.refreshUI();
            return;
        }

        let targetHiveIds = [];
        if (Array.isArray(task.hiveIds) && task.hiveIds.length > 0) {
            targetHiveIds = task.hiveIds.map(id => parseInt(id, 10));
        } else if (task.hiveId) {
            targetHiveIds = [parseInt(task.hiveId, 10)];
        } else if (task.text) {
            const singleMatch = task.text.match(/\[خلية #(\d+)\]/);
            const multiMatch = task.text.match(/\[خلايا: ([\d,\s]+)\]/);
            if (singleMatch) targetHiveIds = [parseInt(singleMatch[1], 10)];
            else if (multiMatch) {
                targetHiveIds = multiMatch[1].split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
            }
        }

        // اسأل أولاً عن الخلايا (مهمة جماعية)، وفي "ضغط خلية" عن عدد الإطارات بعد أن ترفع الزائد يدوياً
        // تشمل المهام المجدولة سابقاً (حتى القديمة بلا حقل category): أي مهمة ضغط/تضييق أو بتخفيض إطارات
        const isSqueeze = task.category === 'ضغط خلية' || (task.framesDelta || 0) < 0 || /ضغط خلية|ضغط الخلاي|ضغط الخلية|تضييق/.test(task.text || '');
        let remainingIds = [];
        let framesTarget = {};
        if (selection === null && targetHiveIds.length > 0 && (targetHiveIds.length > 1 || isSqueeze)) {
            selection = await this.pickHives(targetHiveIds, {
                title: isSqueeze ? "تم الضغط: اكتب عدد الإطارات الآن" : "اختر الخلايا المراد تنفيذ المهمة عليها",
                message: isSqueeze
                    ? "ارفع الإطارات الزائدة يدوياً أولاً، ثم اكتب عدد الإطارات المتبقية في كل خلية. غير المحددة تبقى في المهمة."
                    : "الخلايا غير المحددة تبقى في المهمة لتنفذها لاحقاً.",
                confirmText: "تم وتوثيق المحدد",
                manager,
                askFrames: isSqueeze
            });
            if (!selection) return;
        }
        if (selection) {
            remainingIds = targetHiveIds.filter(id => !selection.ids.includes(id));
            targetHiveIds = targetHiveIds.filter(id => selection.ids.includes(id));
            framesTarget = selection.frames || {};
        }

        const createdRecordIds = [];
        if (targetHiveIds.length > 0) {
            const allHives = await manager.loadHives();
            for (const hId of targetHiveIds) {
                const currentHive = allHives.find(h => h.hiveId === hId);
                if (currentHive) {
                    const autoRecord = {
                        hiveId: currentHive.hiveId,
                        siteId: manager.siteId,
                        date: new Date().toISOString(),
                        frames: framesTarget[hId] ?? Math.max(1, currentHive.frames + (task.framesDelta || 0)),
                        queenStatus: currentHive.queenStatus,
                        queenYear: currentHive.queenYear,
                        queenMarked: currentHive.queenMarked,
                        // لا نزيد المخزون تلقائياً: التغذية السكرية لا تضيف إطار عسل مختوماً
                        honeyFrames: task.honeyDelta ? Math.max(0, (currentHive.honeyFrames ?? 0) + task.honeyDelta) : (currentHive.honeyFrames ?? null),
                        pollenFrames: task.pollenDelta ? Math.max(0, (currentHive.pollenFrames ?? 0) + task.pollenDelta) : (currentHive.pollenFrames ?? null),
                        notes: task.autoNotes || `تم إنجاز المهمة المجدولة: ${task.text}`,
                        source: 'automation'
                    };
                    if (['مكافحة وبائية', 'إزالة علاج'].includes(task.category)) autoRecord.autoTag = 'treatment';
                    if (task.category === 'ضغط خلية') autoRecord.autoTag = 'squeeze';

                    const newRecordId = await DBHelper.add("hives", autoRecord);
                    autoRecord.recordId = newRecordId;
                    createdRecordIds.push(newRecordId);

                    if (FirebaseHelper.currentUser) {
                        FirebaseHelper.saveItem("hives", newRecordId, autoRecord).catch(() => {});
                    }
                }
            }
        }


        // التراجع: حذف السجلات المنشأة وإرجاع المهمة كما كانت
        const undoTask = async () => {
            await manager.removeRecords(createdRecordIds);
            await DBHelper.put("tasks", task);
            if (FirebaseHelper.currentUser) FirebaseHelper.saveItem("tasks", task.id, task).catch(() => {});
            manager.refreshUI();
        };
        if (remainingIds.length > 0) {
            // تبقى الخلايا غير المنفّذة في المهمة نفسها
            const tagOld = /\[(?:خلية #\d+|خلايا: [\d,\s]+)\]/;
            const tagNew = remainingIds.length === 1 ? `[خلية #${remainingIds[0]}]` : `[خلايا: ${remainingIds.join(",")}]`;
            const updated = {
                ...task,
                hiveIds: remainingIds,
                text: (task.text || "").replace(tagOld, tagNew).replace(/\(([\d،\s]+)\)\s*$/, `(${remainingIds.join("، ")})`)
            };
            await DBHelper.put("tasks", updated);
            if (FirebaseHelper.currentUser) FirebaseHelper.saveItem("tasks", updated.id, updated).catch(() => {});
            manager.refreshUI();
            showNotification(`⚡ تم توثيق الإجراء في (${targetHiveIds.length}) خلية، وبقيت (${remainingIds.length}) في المهمة.`, "success");
            if (createdRecordIds.length > 0) registerUndo({ label: `إنجاز مهمة على ${createdRecordIds.length} خلية`, undo: undoTask });
            return;
        }

        await manager.deleteTask(task.id);
        manager.refreshUI();
        showNotification(`⚡ تم توثيق الإجراء في سجلات (${targetHiveIds.length || 1}) خلية وإتمام المهمة!`, "success");
        if (createdRecordIds.length > 0) registerUndo({ label: `إنجاز مهمة على ${createdRecordIds.length} خلية`, undo: undoTask });
    },

    /**
     * تحويل توصية المستشار الذكي إلى مهمة مجدولة في قائمة المهام
     */
    async scheduleBulkRecommendation({ manager, hiveIds, category, title, autoNotes, daysOffset = 1, framesDelta = 0, honeyDelta = 0, pollenDelta = 0, balancePair = null }) {
        if (!manager || !hiveIds || hiveIds.length === 0) return;

        const d = new Date();
        d.setDate(d.getDate() + daysOffset);
        const dueDate = localISODate(d);
        const idsStr = hiveIds.join("، ");

        const existingTasks = await manager.loadTasks();
        const tag = hiveIds.length === 1 ? `[خلية #${hiveIds[0]}]` : `[خلايا: ${hiveIds.join(",")}]`;
        const isDuplicate = existingTasks.some(t => t.text && t.text.includes(`(${category})`) && t.text.includes(tag));
        if (isDuplicate) {
            return showNotification("هذه التوصية مجدولة بالفعل في قائمة المهام!", "warning");
        }

        const taskData = {
            siteId: manager.siteId,
            text: `🤖 [${dueDate}] ${tag} (${category}): ${title} (${idsStr})`,
            isAuto: true,
            hiveIds: hiveIds,
            dueDate: dueDate,
            category: category,
            autoNotes: autoNotes,
            framesDelta,
            honeyDelta,
            pollenDelta
        };
        if (balancePair) taskData.balancePair = balancePair;

        const newTaskId = await DBHelper.add("tasks", taskData);
        taskData.id = newTaskId;

        if (FirebaseHelper.currentUser) {
            FirebaseHelper.saveItem("tasks", newTaskId, taskData).catch(() => {});
        }

        manager.displayTasks();
        showNotification(`📅 تمت جدولة مهمة "${category}" لعدد (${hiveIds.length}) خلايا!`, "success");
    },

    /**
     * تنفيذ توصية المستشار الذكي فوراً كإجراء جماعي
     */
    async executeBulkRecommendationNow({ manager, hiveIds, framesChange = 0, framesTarget = null, noteText, stockType = null, stockChange = 0, tag = null }) {
        if (!manager || !hiveIds || hiveIds.length === 0) return;
        await manager.applyBulkAction(hiveIds, framesChange, noteText, stockType, stockChange, { source: 'automation', tag, framesTarget });
        showNotification(`⚡ تم تنفيذ وتوثيق الإجراء على (${hiveIds.length}) خلايا بنجاح!`, "success");
    },

    /**
     * توثيق نقل إطار حضنة مغلق بين خليتين (مانحة ← مستلمة) بعد أن ينفّذه النحال فعلياً.
     * يعيد التحقق من حالة الخليتين وقت التنفيذ، فلا يُسجَّل شيء إن تغيّرت الأرقام منذ ظهور التوصية.
     */
    /**
     * نافذة "تم الدعم": تسألك ماذا فعلتَ فعلاً في المنحل (سحب من المستلمة؟ وماذا وُضع في المانحة؟)
     * وتقترح الافتراضي من عاداتك السابقة مع هاتين الخليتين. تُرجع { refill, pulled } أو null عند الإلغاء.
     */
    askBalanceChoices(donor, receiver, suggestion, hintText) {
        const radio = (name, value, label, checked) => `
            <label style="display:flex;align-items:center;gap:10px;padding:2px 4px;margin:0;min-height:34px;cursor:pointer;">
                <input type="radio" name="${name}" value="${value}" ${checked ? "checked" : ""} style="width:20px;height:20px;min-height:0;margin:0;padding:0;flex-shrink:0;">
                <span style="font-weight:normal;">${label}</span>
            </label>`;
        const html = `
            <div style="text-align:right;">
                ${hintText ? `<p style="margin:0 0 10px;font-size:0.85em;opacity:.85;">🧠 ${escapeHtml(hintText)}</p>` : ""}
                <div style="font-weight:bold;margin-bottom:2px;">هل سحبتَ إطاراً من الخلية ${escapeHtml(String(receiver.hiveId))} (المستلمة)؟</div>
                ${radio("bal-pulled", "0", "لا — تغطي كل براويزها", suggestion.pulled === 0)}
                ${radio("bal-pulled", "1", "نعم — سحبتُ إطاراً منها", suggestion.pulled === 1)}
                <div style="font-weight:bold;margin:8px 0 0;">ماذا وضعتَ في الخلية ${escapeHtml(String(donor.hiveId))} (المانحة) بدل إطار الحضنة؟</div>
                ${radio("bal-refill", REFILL.NONE, REFILL_LABELS[REFILL.NONE] + " (تبقى بإطار أقل)", suggestion.refill === REFILL.NONE)}
                ${radio("bal-refill", REFILL.FOUNDATION, "برواز أساس", suggestion.refill === REFILL.FOUNDATION)}
                ${radio("bal-refill", REFILL.FROM_RECEIVER, "الإطار الذي سحبته من المستلمة", suggestion.refill === REFILL.FROM_RECEIVER)}
                <div id="bal-result" style="margin-top:10px;padding:8px;border-radius:6px;background:var(--bg-color);font-size:0.9em;"></div>
            </div>`;
        return new Promise((resolve) => {
            const read = () => normalizeChoices({
                refill: document.querySelector('input[name="bal-refill"]:checked')?.value,
                pulled: parseInt(document.querySelector('input[name="bal-pulled"]:checked')?.value, 10)
            });
            const paint = () => {
                const c = read();
                const net = netFrameChange(c);
                const r = document.getElementById('bal-result');
                if (r) r.textContent = `النتيجة: خلية ${donor.hiveId} ← ${Math.max(1, donor.frames + net.donor)} إطار (كانت ${donor.frames}) | خلية ${receiver.hiveId} ← ${Math.max(1, receiver.frames + net.receiver)} إطار (كانت ${receiver.frames})`;
            };
            showModal({
                title: `تم الدعم: خلية ${donor.hiveId} ← خلية ${receiver.hiveId}`,
                message: "سجّل ما فعلتَه فعلاً؛ يتذكّر التطبيق عادتك مع كل خلية.",
                customHTML: html,
                confirmText: "تم وتوثيق",
                onConfirm: () => { const c = read(); hideModal(); resolve(c); }
            });
            // إلغاء النافذة = لا تنفيذ (يمنع بقاء زر "جاري التوثيق" معلقاً)
            const onCancel = () => resolve(null);
            document.getElementById('modal-cancel-btn')?.addEventListener('click', onCancel, { once: true });
            document.querySelector('#custom-modal .modal-close-btn')?.addEventListener('click', onCancel, { once: true });
            const box = document.getElementById('modal-custom-content');
            box?.addEventListener('change', (e) => {
                // اختيار "الإطار المسحوب من المستلمة" يعني أنه سُحب إطار منها بالضرورة
                if (e.target.name === 'bal-refill' && e.target.value === REFILL.FROM_RECEIVER) {
                    const yes = document.querySelector('input[name="bal-pulled"][value="1"]'); if (yes) yes.checked = true;
                }
                if (e.target.name === 'bal-pulled' && e.target.value === '0') {
                    const fr = document.querySelector(`input[name="bal-refill"][value="${REFILL.FROM_RECEIVER}"]`);
                    if (fr?.checked) { const none = document.querySelector(`input[name="bal-refill"][value="${REFILL.NONE}"]`); if (none) none.checked = true; }
                }
                paint();
            });
            paint();
        });
    },

    /**
     * سياق زوج الدعم: الخليتان بحالتهما الآن + اقتراح الاختيارات من عاداتك السابقة + وصف الخبرة.
     * تستعمله نافذة «تم الدعم» وجولة الدعم معاً.
     */
    async getBalanceContext(donorId, receiverId, manager) {
        if (!manager || !Number.isFinite(donorId) || !Number.isFinite(receiverId) || donorId === receiverId) return { ok: false, reason: "زوج غير صالح." };
        const cfg = state.recsConfig || {};
        const strong = cfg.swarmFramesThreshold ?? 7;
        const weak = cfg.weakFramesThreshold ?? 3;

        const hives = await manager.loadHives();
        const donor = hives.find(h => h.hiveId === donorId);
        const receiver = hives.find(h => h.hiveId === receiverId);
        if (!donor || !receiver) return { ok: false, reason: "إحدى الخليتين غير موجودة في هذا الموقع." };
        if (donor.frames < strong || receiver.frames > weak) {
            return { ok: false, stale: true, reason: "تغيّرت حالة إحدى الخليتين منذ ظهور التوصية، لم يُسجَّل النقل. راجع التوصيات بعد التحديث." };
        }

        // الخبرة المتراكمة: عاداتك السابقة مع هاتين الخليتين تصبح الاقتراح الافتراضي
        const history = await manager.loadHistory();
        const byHive = new Map();
        history.forEach(r => { if (!byHive.has(r.hiveId)) byHive.set(r.hiveId, []); byHive.get(r.hiveId).push(r); });
        byHive.forEach(list => list.sort((a, b) => new Date(a.date) - new Date(b.date)));
        const profiles = buildHiveProfiles(byHive, { weak });
        return { ok: true, donor, receiver, suggestion: suggestChoices(donorId, receiverId, profiles), hint: describePair(donorId, receiverId, profiles) };
    },

    /**
     * options.choices: اختيارات جاهزة ({ refill, pulled }) فتُنفَّذ مباشرة بلا نافذة (تستعملها جولة الدعم).
     * options.quiet: لا إشعارات (الجولة تعرض نتيجتها بنفسها).
     */
    async executeBalancePair(donorId, receiverId, manager, options = {}) {
        const ctx = await this.getBalanceContext(donorId, receiverId, manager);
        if (!ctx.ok) {
            showNotification(ctx.reason, "warning", ctx.stale ? 5000 : undefined);
            if (ctx.stale) manager.refreshUI();
            return false;
        }
        const { donor, receiver, suggestion, hint } = ctx;

        const choices = options.choices ? normalizeChoices(options.choices) : await this.askBalanceChoices(donor, receiver, suggestion, hint);
        if (!choices) return false;

        await manager.applyBroodTransfer(donorId, receiverId, choices);
        if (!options.quiet) {
            const net = netFrameChange(choices);
            const fmt = (n) => (n > 0 ? `+${n}` : `${n}`);
            showNotification(`⚖️ تم توثيق الدعم: خلية ${donorId} (${fmt(net.donor)}) ← خلية ${receiverId} (${fmt(net.receiver)})`, "success", 4500);
        }
        return true;
    },

    // ---------- تنبيهات المهام المستحقة ----------
    _isDue(task, today) {
        if (task.dueDate) return task.dueDate <= today;
        const m = task.text && task.text.match(/\[(\d{4}-\d{2}-\d{2})\]/);
        return m ? m[1] <= today : false;
    },

    /** هل الوقت الحالي ضمن ساعات الهدوء؟ (يدعم الفترة العابرة لمنتصف الليل) */
    isQuietNow(cfg = state.recsConfig) {
        const n = cfg?.notifications || {};
        if (!n.quietEnabled) return false;
        const toMin = (str) => { const [h, m] = String(str || "").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
        const now = new Date();
        const cur = now.getHours() * 60 + now.getMinutes();
        const start = toMin(n.quietStart), end = toMin(n.quietEnd);
        if (start === end) return false;
        return start < end ? (cur >= start && cur < end) : (cur >= start || cur < end);
    },

    /** فحص المهام المستحقة في كل المواقع (أو النشط فقط) وإظهار تنبيه واحد مجمّع */
    async checkDueTasks() {
        const n = state.recsConfig?.notifications || {};
        if (n.dueAlerts === false || this.isQuietNow()) return;

        const targets = n.allSites === false
            ? [managers.get(state.activeSiteId)].filter(Boolean)
            : Array.from(managers.values());
        const today = localISODate();
        const parts = [];
        let total = 0;

        for (const m of targets) {
            const tasks = await m.loadTasks();
            const count = tasks.filter(t => this._isDue(t, today)).length;
            if (count > 0) {
                total += count;
                const site = state.sites.find(s => s.id === m.siteId);
                parts.push(`${site?.name || "موقع"}: ${count}`);
            }
        }

        if (total === 0) { this._lastDueKey = null; return; }
        const key = `${today}|${total}|${parts.join(",")}`;
        if (this._lastDueKey === key) return; // لا نكرر نفس التنبيه
        this._lastDueKey = key;

        const detail = parts.length > 1 ? ` (${parts.join(" • ")})` : "";
        showNotification(`🤖 لديك ${total} مهام مجدولة مستحقة${detail}`, "warning", 6000);
    },

    /** تشغيل الفحص عند الفتح ثم كل 30 دقيقة طالما التطبيق مفتوح */
    startDueTasksWatcher() {
        if (this._dueTimer) clearInterval(this._dueTimer);
        setTimeout(() => this.checkDueTasks().catch(() => {}), 1200);
        this._dueTimer = setInterval(() => this.checkDueTasks().catch(() => {}), 30 * 60 * 1000);
    },

    // للتوافق مع الاستدعاءات القديمة
    async checkDueTasksOnStartup() { return this.checkDueTasks(); }
};
