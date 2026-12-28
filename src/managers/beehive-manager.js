// ==========================================
// الصنف الرئيسي: BeehiveManager (محدث للمزامنة الفورية + محرك الأتمتة)
// ==========================================

import { populateHiveSelector, updateAnalysisCharts } from '../charts/analysis-tab.js';
import { initializeAnalysisCharts } from '../charts/chart-setup.js';
import { renderDashboardTrends } from '../charts/dashboard-trends.js';
import { showHiveHistory } from '../charts/stats-views.js';
import { DBHelper } from '../core/db-helper.js';
import { state } from '../core/state.js';
import { beehiveManager, debounce, escapeHtml, getElement, isStockRecorded, parseStockInput } from '../core/utils.js';
import { REFILL, netFrameChange, normalizeChoices } from '../analytics/support-learning.js';
import { registerUndo } from '../core/undo.js';
import { openHiveProfile } from '../ui/hive-profile.js';
import { mountNoteChips, syncNoteChips } from '../ui/note-chips.js';
import { renderProgressCard } from '../ui/progress-card.js';
import { AutomationEngine } from '../features/automation-engine.js';
import { generateSiteRecommendations } from '../features/recommendations.js';
import { updateStarCalculator } from '../features/star-seasons.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { updateSelectionUI } from '../ui/floating-actions.js';
import { showHiveStrengthPopup } from '../ui/hive-popup.js';
import { hideModal, showModal, showNotification } from '../ui/notifications.js';

// العتبات المشتركة مع المستشار الذكي والأتمتة (من إعدادات المستخدم)
const getThr = () => {
    const c = state.recsConfig || {};
    return {
        strong: c.swarmFramesThreshold ?? 7,
        weak: c.weakFramesThreshold ?? 3
    };
};

export function BeehiveManager(siteId) {
    this.siteId = siteId;
    this.sortState = { column: 2, direction: "desc" };

    this.loadHives = async () => {
        const allRecords = await DBHelper.getAll("hives", "siteId", this.siteId);
        const latestMap = new Map();
        allRecords.forEach(record => {
            if (!latestMap.has(record.hiveId) || new Date(record.date) > new Date(latestMap.get(record.hiveId).date)) {
                latestMap.set(record.hiveId, record);
            }
        });
        return Array.from(latestMap.values());
    };

    this.loadHistory = () => DBHelper.getAll("hives", "siteId", this.siteId);
    
    this.loadHistoryForHive = async (hiveId) => {
        const records = await DBHelper.getAll("hives", "siteAndHive", IDBKeyRange.only([this.siteId, parseInt(hiveId, 10)]));
        return records.sort((a, b) => new Date(a.date) - new Date(b.date));
    };

    this.getUniqueHiveIds = async () => {
        const hives = await this.loadHives();
        const ids = new Set(hives.map(h => h.hiveId));
        return Array.from(ids).sort((a, b) => a - b);
    };

    this.loadTasks = () => DBHelper.getAll("tasks", "siteId", this.siteId);

    // ---- مساعدات التراجع ----
    this.removeRecords = async (ids = []) => {
        for (const id of ids) {
            await DBHelper.delete("hives", id).catch(() => {});
            if (FirebaseHelper.currentUser) FirebaseHelper.deleteItem("hives", id).catch(() => {});
        }
    };
    this.removeTasks = async (ids = []) => {
        for (const id of ids) {
            await DBHelper.delete("tasks", id).catch(() => {});
            if (FirebaseHelper.currentUser) FirebaseHelper.deleteItem("tasks", id).catch(() => {});
        }
    };
    // يشغّل fn ويُرجع أرقام المهام التي ظهرت أثناءه (لحذفها عند التراجع)
    this.trackNewTasks = async (fn) => {
        const before = new Set((await this.loadTasks()).map(t => t.id));
        await fn();
        return (await this.loadTasks()).filter(t => !before.has(t.id)).map(t => t.id);
    };

    // تعبئة الاستمارة من آخر فحص للخلية عند كتابة رقمها (الإطارات وبيانات الملكة فقط؛ لا الملاحظات ولا المخزون)
    // اقتراح رقم الخلية الجديدة (أكبر رقم موجود + 1) تحت الحقل، ويختفي عند الكتابة
    this.refreshNextIdChip = async () => {
        const box = document.getElementById("next-id-chip");
        const input = document.getElementById("hive-id");
        if (!box || !input) return;
        if (input.value !== "") { box.innerHTML = ""; return; }
        const ids = (await this.loadHives()).map(h => h.hiveId).filter(Number.isFinite);
        if (ids.length === 0) { box.innerHTML = ""; return; }
        const next = Math.max(...ids) + 1;
        box.innerHTML = `<button type="button" class="next-id-btn" data-action="use-next-id" data-id="${next}" aria-label="خلية جديدة: ${next}">+ <bdi>${next}</bdi></button>`;
    };

    this.prefillFromLast = async (rawId) => {
        const hint = document.getElementById("prefill-hint");
        const id = parseInt(rawId, 10);
        if (hint) hint.textContent = "";
        const calloutReset = document.getElementById("next-note-callout"); if (calloutReset) calloutReset.innerHTML = "";
        if (!id || id < 1) return;
        const last = (await this.loadHives()).find(h => h.hiveId === id);
        if (!last) { if (hint) hint.textContent = "🆕 خلية جديدة: لا سجلات سابقة"; return; }
        const set = (elId, v) => { const el = document.getElementById(elId); if (el && v !== undefined && v !== null && v !== "") el.value = v; };
        set("frames", last.frames);
        set("queen-status", last.queenStatus);
        set("queen-year", last.queenYear);
        set("queen-marked", last.queenMarked);
        const callout = document.getElementById("next-note-callout");
        if (callout) callout.innerHTML = last.nextNote ? `<div>📌 <strong>رسالتك لنفسك:</strong> ${escapeHtml(last.nextNote)}</div>` : "";
        if (hint) hint.textContent = `📋 عُبّئت من آخر فحص (${new Date(last.date).toLocaleDateString("ar-EG")}) — عدّل ما تغيّر فقط`;
    };

    this.saveHive = async () => {
        const id = parseInt(getElement("hive-id").value, 10);
        const frames = parseInt(getElement("frames").value, 10);
        if (isNaN(id) || isNaN(frames) || frames < 1 || id < 1) return showNotification("الرقم وعدد الإطارات مطلوبان.", "error");

        const record = {
            hiveId: id,
            siteId: this.siteId,
            date: new Date().toISOString(),
            frames: frames,
            queenStatus: getElement("queen-status").value,
            queenYear: getElement("queen-year").value.trim(),
            queenLostDate: getElement("queen-status").value === "ملكة" ? "" : (document.getElementById("queen-lost-date")?.value || ""),
            queenMarked: getElement("queen-marked").value,
            notes: getElement("notes").value.trim(),
            nextNote: (document.getElementById("next-note")?.value || "").trim(),   // رسالة لنفسك تظهر في الفحص القادم
            honeyFrames: parseStockInput(getElement("honey-frames").value),
            pollenFrames: parseStockInput(getElement("pollen-frames").value)
        };

        const newRecordId = await DBHelper.add("hives", record);
        record.recordId = newRecordId;
        
        // تشغيل محرك الأتمتة لتوليد مهام المتابعة التلقائية
        const newTaskIds = await this.trackNewTasks(() => AutomationEngine.processInspection(record, this));

        this.refreshUI();
        this.clearInputs();
        showNotification(`تم حفظ فحص الخلية رقم ${id} بنجاح.`, "success");
        registerUndo({
            label: `فحص الخلية ${id}`,
            undo: async () => { await this.removeRecords([newRecordId]); await this.removeTasks(newTaskIds); this.refreshUI(); }
        });
        
        if (FirebaseHelper.currentUser) {
            FirebaseHelper.saveItem("hives", newRecordId, record).catch(() => console.log("سيتم الرفع لاحقاً"));
        }
    };

    // options.source === 'automation' يعني أن الإجراء منفّذ من المستشار/الأتمتة (وليس فحصاً بشرياً)،
    // فيُوسَم السجل ولا يُعاد تحليل ملاحظته نصياً (منعاً لحلقة التغذية الراجعة).
    this.applyBulkAction = async (hiveIds, framesChange, noteText, stockType, stockChange, options = {}) => {
        const isAuto = options.source === 'automation';
        const allHives = await this.loadHives();
        const targets = allHives.filter(h => hiveIds.includes(h.hiveId));
        const itemsToSync = [];
        const newTaskIds = [];

        for (const hive of targets) {
            const newRecord = { ...hive };
            delete newRecord.recordId;
            delete newRecord.source;
            delete newRecord.autoTag;
            delete newRecord.transferDelta;
            delete newRecord.transferPartner;
            delete newRecord.transferRole;
            delete newRecord.transferRefill;
            delete newRecord.transferPulled;
            delete newRecord.transferIgnore;
            if (isAuto) {
                newRecord.source = 'automation';
                if (options.tag) newRecord.autoTag = options.tag;
            }
            newRecord.date = new Date().toISOString();
            
            // عدد الإطارات الفعلي بعد الرفع اليدوي (الضغط) يتقدّم على التغيير الموحّد
            if (options.framesTarget && options.framesTarget[hive.hiveId] != null) newRecord.frames = Math.max(1, options.framesTarget[hive.hiveId]);
            else if (framesChange !== 0) newRecord.frames = Math.max(1, newRecord.frames + framesChange);
            
            if (stockChange !== 0) {
                if (stockType === 'honey') newRecord.honeyFrames = Math.max(0, (newRecord.honeyFrames || 0) + stockChange);
                else if (stockType === 'pollen') newRecord.pollenFrames = Math.max(0, (newRecord.pollenFrames || 0) + stockChange);
            }

            newRecord.notes = noteText;
            
            const newId = await DBHelper.add("hives", newRecord);
            newRecord.recordId = newId;
            itemsToSync.push(newRecord);

            if (!isAuto) newTaskIds.push(...await this.trackNewTasks(() => AutomationEngine.processInspection(newRecord, this)));
        }
        
        const scrollContainer = document.querySelector('.content-area');
        const currentScroll = scrollContainer ? scrollContainer.scrollTop : 0;
        const bodyScroll = document.documentElement.scrollTop || document.body.scrollTop;

        this.refreshUI();

        setTimeout(() => {
            if (scrollContainer) scrollContainer.scrollTop = currentScroll;
            window.scrollTo(0, bodyScroll);
            updateSelectionUI();
        }, 10);

        if (FirebaseHelper.currentUser) {
            itemsToSync.forEach(item => {
                FirebaseHelper.saveItem("hives", item.recordId, item).catch(() => console.log("sync pending"));
            });
        }
        if (itemsToSync.length > 0) {
            const keys = itemsToSync.map(i => i.recordId);
            registerUndo({
                label: `إجراء على ${keys.length} خلية`,
                undo: async () => { await this.removeRecords(keys); await this.removeTasks(newTaskIds); this.refreshUI(); }
            });
        }
    };

    // نقل إطار حضنة مغلق من خلية قوية (مانحة) إلى خلية ضعيفة (مستلمة).
    // يُسجَّل لكل خلية سجل واحد يحمل transferDelta (-1 / +1) وtransferPartner (رقم الخلية الأخرى)،
    // حتى يميّز المستشار بين تغيّر الإطارات الناتج عن النقل المقصود والتغيّر الطبيعي (نمو أو تراجع).
    // الملاحظات السابقة للخلية تبقى كما هي (لا تُستبدل)، ويُضاف إليها سطر الأتمتة فقط.
    this.applyBroodTransfer = async (donorId, receiverId, choices = {}) => {
        const { refill, pulled } = normalizeChoices(choices);
        const net = netFrameChange({ refill, pulled });
        const all = await this.loadHives();
        const donor = all.find(h => h.hiveId === donorId);
        const receiver = all.find(h => h.hiveId === receiverId);
        if (!donor || !receiver) throw new Error("hive not found");

        const stamp = new Date().toISOString();
        const AUTO_LINE = "⚡ [أتمتة Cross-Balance]";
        const stripAuto = (t = "") => String(t).split("\n").filter(l => !l.startsWith(AUTO_LINE)).join("\n").trim();
        const build = (hive, delta, partnerId, role, line) => {
            const rec = { ...hive };
            delete rec.recordId;
            delete rec.transferIgnore;
            rec.date = stamp;
            rec.source = 'automation';
            rec.autoTag = 'balance';
            rec.frames = Math.max(1, hive.frames + delta);
            rec.transferDelta = rec.frames - hive.frames;
            rec.transferPartner = partnerId;
            rec.transferRole = role;          // لتعلّم عاداتك مع كل خلية (support-learning.js)
            rec.transferRefill = refill;
            rec.transferPulled = pulled;
            rec.notes = [stripAuto(hive.notes), `${AUTO_LINE}: ${line}`].filter(Boolean).join("\n");
            return rec;
        };
        const donorLine = `تم سحب إطار حضنة مغلق لدعم الخلية ${receiverId}` + ({
            [REFILL.FOUNDATION]: " (وُضع برواز أساس بدله)",
            [REFILL.FROM_RECEIVER]: ` (وُضع بدله إطار مسحوب من الخلية ${receiverId})`
        }[refill] || "");
        const receiverLine = `تم تعزيز الخلية بإطار حضنة مغلق من الخلية ${donorId}` + (pulled
            ? (refill === REFILL.FROM_RECEIVER ? ` وسُحب منها إطار وُضع في الخلية ${donorId}` : " وسُحب منها إطار")
            : " (دون سحب شيء منها: تغطي كل براويزها)");
        const donorRec = build(donor, net.donor, receiverId, 'donor', donorLine);
        const receiverRec = build(receiver, net.receiver, donorId, 'receiver', receiverLine);

        let donorKey;
        try {
            donorKey = await DBHelper.add("hives", donorRec);
            donorRec.recordId = donorKey;
            receiverRec.recordId = await DBHelper.add("hives", receiverRec);
        } catch (err) {
            // لا نترك نصف عملية: إن فشل تسجيل المستلمة نتراجع عن تسجيل المانحة
            if (donorKey !== undefined) await DBHelper.delete("hives", donorKey).catch(() => {});
            throw err;
        }

        this.refreshUI();
        registerUndo({
            label: `دعم خلية ${donorId} ← خلية ${receiverId}`,
            undo: async () => { await this.removeRecords([donorRec.recordId, receiverRec.recordId]); this.refreshUI(); }
        });

        if (FirebaseHelper.currentUser) {
            [donorRec, receiverRec].forEach(item => {
                FirebaseHelper.saveItem("hives", item.recordId, item).catch(() => console.log("sync pending"));
            });
        }
    };

    this.deleteHive = (id) => {
        showModal({
            title: "تأكيد الحذف",
            message: `هل أنت متأكد من حذف الخلية رقم ${id} وجميع سجلاتها؟`,
            onConfirm: async () => {
                const hivesToDelete = await DBHelper.getAll("hives", "siteAndHive", IDBKeyRange.only([this.siteId, id]));
                await DBHelper.deleteByIndex("hives", "siteAndHive", IDBKeyRange.only([this.siteId, id]));
                
                this.refreshUI();
                showNotification(`تم حذف الخلية رقم ${id}.`, "info");
                hideModal();
                // حذف الخلية يمحو كل سجلاتها: نتيح التراجع (إعادة السجلات نفسها بمعرّفاتها)
                registerUndo({
                    label: `حذف الخلية ${id}`,
                    duration: 25000,
                    undo: async () => {
                        for (const r of hivesToDelete) {
                            await DBHelper.put("hives", r);
                            if (FirebaseHelper.currentUser && r.recordId) FirebaseHelper.saveItem("hives", r.recordId, r).catch(() => {});
                        }
                        this.refreshUI();
                    }
                });

                if (FirebaseHelper.currentUser) {
                    (async () => {
                        try {
                            for (const h of hivesToDelete) {
                                if (h.recordId) await FirebaseHelper.deleteItem("hives", h.recordId);
                            }
                        } catch (e) {
                            console.log("سيتم الحذف السحابي عند توفر الاتصال");
                        }
                    })();
                }
            }
        });
    };

    // ⚠️ فصل المخزون عن الصحة: لا تدخل honeyFrames/pollenFrames في هذه المعادلة إطلاقاً.
    // (يحرسها اختبار tests/stock-isolation.test.mjs)
    this.calculateHealthScore = (hive) => {
        let score = 50 + Math.min(5 * (hive.frames - 1), 40);
        if (hive.queenStatus === "ملكة") score += 30;
        else if (hive.queenStatus === "مكذبة") score -= 50;
        
        if (hive.notes && ["فاروا", "مرض", "ضعيفة", "مشكلة"].some(w => hive.notes.includes(w))) {
            score -= 20;
        }
        return Math.max(0, Math.min(100, Math.round(score)));
    };

    // عرض المخزون كمعلومة عادية فقط: بلا تحذير ولا ألوان تنبيه ولا أحكام (نقص/فائض).
    // الحقل الفارغ (غير مسجّل) يعني وضعاً طبيعياً ويُعرض بهدوء.
    this.getStockStatus = (hive) => {
        // صفر (أو فارغ) في الحقلين معاً = لا مخزون مسجّل = وضع طبيعي. تُعرض الأرقام فقط إن سُجّل شيء فعلاً.
        const meaningful = (v) => isStockRecorded(v) && v > 0;
        if (!meaningful(hive.honeyFrames) && !meaningful(hive.pollenFrames)) return `<span style="color: var(--text-muted);">طبيعي</span>`;
        const show = (v) => (isStockRecorded(v) ? v : "—");
        return `عسل ${show(hive.honeyFrames)} · كرس ${show(hive.pollenFrames)}`;
    };

    this.displayHives = async () => {
        const tbody = getElement("hives-table-body");
        let hives = await this.loadHives();
        const totalHivesInSite = hives.length;
        const thr = getThr();
        const filterText = getElement("hive-filter-input").value.toLowerCase();
        
        if (filterText) {
            hives = hives.filter(h => String(h.hiveId).includes(filterText) || (h.notes && h.notes.toLowerCase().includes(filterText)));
        }

        if (state.currentQuickFilter !== 'all') {
            hives = hives.filter(h => {
                switch (state.currentQuickFilter) {
                    case 'strong': return h.frames >= thr.strong;
                    case 'medium': return h.frames > thr.weak && h.frames < thr.strong;
                    case 'weak': return h.frames <= thr.weak;
                    case 'queen-issue': return h.queenStatus !== "ملكة";
                    // للعثور على خلايا مانحة لدعم خلية أخرى: فقط ما فيه إطارات مسجّلة (>0)
                    case 'has-honey': return (h.honeyFrames ?? 0) > 0;
                    case 'has-pollen': return (h.pollenFrames ?? 0) > 0;
                    default: return true;
                }
            });
        }

        this.sortHives(hives, this.sortState.column, this.sortState.direction);

        // عند فلتر العسل/الكرس: الأكثر إطارات أولاً (الأنسب للأخذ منه)، والأرقام تظهر في عمود المخزون
        const stockKey = { 'has-honey': 'honeyFrames', 'has-pollen': 'pollenFrames' }[state.currentQuickFilter];
        if (stockKey) hives.sort((a, b) => (b[stockKey] ?? 0) - (a[stockKey] ?? 0));
        document.querySelectorAll('.filter-btn[data-filter]').forEach(btn => {
            const on = btn.dataset.filter === state.currentQuickFilter;
            btn.classList.toggle('active', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        });

        const fragment = document.createDocumentFragment();
        hives.forEach(hive => {
            const score = this.calculateHealthScore(hive);
            const hue = score * 0.01 * 120;
            
            let strengthClass = "";
            if (hive.frames >= thr.strong) strengthClass = "hive-strong";
            else if (hive.frames > thr.weak) strengthClass = "hive-medium";
            else strengthClass = "hive-weak";

            const row = document.createElement("tr");
            row.className = strengthClass;
            
            row.innerHTML = `
                <td>
                    <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;margin:0;">
                        <input type="checkbox" class="hive-select-checkbox" data-hive-id="${hive.hiveId}">
                        <span style="font-size:0.85em;opacity:.9;font-weight:600;">تحديد</span>
                    </label>
                    <span class="mobile-only-id" style="display:none; margin-right:8px;"><span class="mobile-id-label">خلية</span> <span class="mobile-id-number">${hive.hiveId}</span></span>
                </td>
                <td data-label="الرقم">${hive.hiveId}</td>
                <td data-label="الإطارات">${hive.frames}</td>
                <td data-label="صحة الخلية"><div class="health-score" style="background-color: hsl(${hue}, 80%, 25%);">${score}%</div></td>
                <td data-label="حالة الملكة">${escapeHtml(hive.queenStatus)} <span style="font-size:0.8em; opacity:0.8;">(سنة ${escapeHtml(hive.queenYear || "?")})</span></td>
                <td data-label="المخزون">${this.getStockStatus(hive)}</td>
                <td data-label="ملاحظات" class="notes-cell" data-hive-number="${hive.hiveId}">
                    <pre style="white-space: pre-wrap; max-height: 60px; overflow-y: auto; font-size: 0.9em; margin:0;">${escapeHtml(hive.notes || "لا يوجد")}</pre>
                    ${hive.nextNote ? `<div class="next-note-badge">📌 ${escapeHtml(hive.nextNote)}</div>` : ""}
                </td>
                <td data-label="إجراءات" class="actions-cell">
                    <button style="background-color: var(--success-color, #10b981);" title="مخطط قوة الخلية" aria-label="عرض مخطط قوة الخلية رقم ${hive.hiveId}"><i class="fas fa-chart-line"></i></button>
                    <button title="تعديل" aria-label="تعديل الخلية رقم ${hive.hiveId}"><i class="fas fa-pencil-alt"></i></button>
                    <button style="background-color: var(--info-color);" title="عرض السجل" aria-label="عرض سجل الخلية رقم ${hive.hiveId}"><i class="fas fa-history"></i></button>
                    <button style="background-color: var(--accent-color, #b45309);" title="ملف الخلية وخبرتها" aria-label="ملف الخلية رقم ${hive.hiveId}"><i class="fas fa-brain"></i></button>
                    <button style="background-color: var(--danger-color);" title="حذف" aria-label="حذف الخلية رقم ${hive.hiveId}"><i class="fas fa-trash-alt"></i></button>
                </td>`;

            const [chartBtn, editBtn, historyBtn, profileBtn, deleteBtn] = row.querySelectorAll(".actions-cell button");
            profileBtn.addEventListener("click", () => openHiveProfile(hive.hiveId, this));
            chartBtn.addEventListener("click", () => showHiveStrengthPopup(hive.hiveId));
            editBtn.addEventListener("click", () => beehiveManager.getActive().loadHiveForEdit(hive.hiveId));
            historyBtn.addEventListener("click", () => showHiveHistory(hive.hiveId));
            deleteBtn.addEventListener("click", () => beehiveManager.getActive().deleteHive(hive.hiveId));
            
            if (window.innerWidth <= 768) {
                row.querySelector('.mobile-only-id').style.display = 'inline';
                row.children[1].style.display = 'none';
            }
            
            fragment.appendChild(row);
        });
        
        tbody.innerHTML = "";
        if (hives.length === 0) {
            const isFiltered = totalHivesInSite > 0;
            const row = document.createElement("tr");
            row.className = "empty-state-row";
            row.innerHTML = `<td colspan="8"><div class="empty-state">
                <i class="fas ${isFiltered ? "fa-magnifying-glass" : "fa-inbox"}" aria-hidden="true"></i>
                <p>${isFiltered ? "لا توجد خلايا مطابقة لبحثك الحالي." : "لا توجد أي خلية مسجّلة في هذا الموقع بعد."}</p>
                <button type="button">${isFiltered ? '<i class="fas fa-times"></i> مسح البحث' : '<i class="fas fa-plus"></i> إضافة أول خلية'}</button>
            </div></td>`;
            row.querySelector("button").addEventListener("click", () => {
                if (isFiltered) {
                    getElement("hive-filter-input").value = "";
                    this.displayHives();
                } else {
                    const idInput = getElement("hive-id");
                    idInput.scrollIntoView({ behavior: "smooth", block: "center" });
                    idInput.focus();
                }
            });
            tbody.appendChild(row);
        } else {
            tbody.appendChild(fragment);
        }
        getElement("select-all-hives").checked = false;

        const headers = document.querySelectorAll("th.sortable");
        headers.forEach((th, index) => {
            const target = th.querySelector(".th-sort-btn") || th;
            const oldIcon = target.querySelector('i');
            if (oldIcon) oldIcon.remove();
            const icon = document.createElement('i');
            icon.style.marginRight = "8px";
            if (this.sortState.column === index) {
                icon.className = this.sortState.direction === "asc" ? "fas fa-sort-up" : "fas fa-sort-down";
                icon.style.color = "var(--header-alt-color)";
            } else {
                icon.className = "fas fa-sort";
                icon.style.opacity = "0.3";
            }
            target.appendChild(icon);
        });
    };

    this.calculateDashboardStats = async function () {
        const hives = await this.loadHives();
        const total = hives.length;
        if (total === 0) return { total: 0, avgFrames: 0, strongPct: 0, weakPct: 0, queenIssuePct: 0, queenStatus: { "ملكة": 0, "بدون ملكة": 0, "مكذبة": 0 } };

        const thr = getThr();
        const stats = { totalFrames: 0, strongCount: 0, weakCount: 0, queenStatus: { "ملكة": 0, "بدون ملكة": 0, "مكذبة": 0 } };
        hives.forEach(h => {
            stats.totalFrames += h.frames;
            if (h.frames >= thr.strong) stats.strongCount++;
            if (h.frames <= thr.weak) stats.weakCount++;
            stats.queenStatus[h.queenStatus] = (stats.queenStatus[h.queenStatus] || 0) + 1;
        });

        const queenIssueCount = total - (stats.queenStatus["ملكة"] || 0);

        return {
            total: total,
            avgFrames: (stats.totalFrames / total).toFixed(1),
            strongPct: (stats.strongCount / total * 100).toFixed(0),
            weakPct: (stats.weakCount / total * 100).toFixed(0),
            queenIssuePct: (queenIssueCount / total * 100).toFixed(0),
            queenStatus: stats.queenStatus
        };
    };

    this.displayDashboard = async function () {
        renderProgressCard(this);
        const stats = await this.calculateDashboardStats();
        getElement("db-total-hives").textContent = stats.total;
        getElement("db-avg-frames").textContent = stats.avgFrames;
        getElement("db-strong-hives").textContent = stats.strongPct + "%";
        getElement("db-weak-hives").textContent = stats.weakPct + "%";

        // عناوين البطاقتين تعكس حدود إعدادات المستشار الحالية (بكلمات لا برموز < > التي تنعكس في الاتجاه من اليمين لليسار)
        const thr = getThr();
        const framesWord = (n) => n === 1 ? "إطار واحد" : (n === 2 ? "إطارين" : `${n} إطارات`);
        const strongLabel = getElement("db-strong-label");
        const weakLabel = getElement("db-weak-label");
        if (strongLabel) strongLabel.textContent = `خلايا قوية (${framesWord(thr.strong)} فأكثر)`;
        if (weakLabel) weakLabel.textContent = `خلايا ضعيفة (${framesWord(thr.weak)} فأقل)`;
        getElement("db-queen-issues").textContent = stats.queenIssuePct + "%";

        const totalQueens = Object.values(stats.queenStatus).reduce((a, b) => a + b, 0);
        if (totalQueens > 0) {
            const getPct = k => (stats.queenStatus[k] || 0) / totalQueens * 100;
            const p1 = getPct("ملكة");
            const p2 = p1 + getPct("بدون ملكة");
            getElement("queen-pie-chart").style.background = `conic-gradient(var(--success-color) 0% ${p1}%, var(--warning-color) ${p1}% ${p2}%, var(--danger-color) ${p2}% 100%)`;
        } else {
            getElement("queen-pie-chart").style.background = "#ccc";
        }

        renderDashboardTrends(this);
    };

    // عرض المهام مع دعم زر التنفيذ والتوثيق الذكي عبر data-action="execute-auto-task"
    this.displayTasks = async function () {
        const tasks = await this.loadTasks();
        const list = getElement("todo-list");
        list.innerHTML = tasks.length ? "" : '<li style="text-align: center; color: var(--text-color);">لا توجد مهام.</li>';
        
        const today = AutomationEngine.todayStr();

        tasks.forEach(task => {
            const isAutoTask = task.isAuto || (task.text && task.text.startsWith("🤖"));
            const dateMatch = task.text && task.text.match(/\[(\d{4}-\d{2}-\d{2})\]/);
            const dueDate = task.dueDate || (dateMatch ? dateMatch[1] : null);
            const isDueOrOverdue = dueDate && dueDate <= today;
            const borderStyle = isAutoTask
                ? `border-right: 4px solid ${isDueOrOverdue ? 'var(--danger-color, #ef4444)' : 'var(--info-color, #3b82f6)'}; padding-right: 8px;`
                : '';

            list.innerHTML += `
                <li style="${borderStyle}">
                    <span style="flex: 1;">${escapeHtml(task.text)} ${isDueOrOverdue ? '<strong style="color:var(--danger-color, #ef4444); font-size:0.8em;">(مستحقة الآن!)</strong>' : ''}</span>
                    <div style="display: flex; gap: 6px; align-items: center;">
                        ${isAutoTask ? `<button type="button" data-action="execute-auto-task" data-id="${task.id}" title="تنفيذ المهمة وتوثيق الفحص تلقائياً" style="background: var(--success-color, #10b981); color: #fff; border: none; border-radius: 6px; padding: 4px 10px; font-size: 0.8em; cursor: pointer; font-weight: bold;">⚡ تم + توثيق</button>` : ''}
                        <button class="delete-task" data-action="delete-task" data-id="${task.id}"><i class="fas fa-times-circle"></i></button>
                    </div>
                </li>`;
        });
    };

    this.addTask = async function () {
        const input = getElement("todo-input");
        const text = input.value.trim();
        if (text) {
            const taskData = { siteId: this.siteId, text: text };
            
            const newTaskId = await DBHelper.add("tasks", taskData);
            taskData.id = newTaskId;

            input.value = "";
            this.displayTasks();

            if (FirebaseHelper.currentUser) {
                FirebaseHelper.saveItem("tasks", newTaskId, taskData).catch(() => console.log("sync pending"));
            }
        }
    };

    this.deleteTask = async function (id) {
        await DBHelper.delete("tasks", id);
        this.displayTasks();
        
        if (FirebaseHelper.currentUser) {
            FirebaseHelper.deleteItem("tasks", id).catch(() => console.log("تأجل الحذف السحابي"));
        }
    };

    this.clearInputs = () => {
        ["hive-id", "queen-year", "notes", "queen-lost-date"].forEach(id => getElement(id).value = "");
        ["queen-status", "queen-marked"].forEach(id => getElement(id).selectedIndex = 0);
        getElement("frames").value = "5";
        getElement("honey-frames").value = "";
        getElement("pollen-frames").value = "";
        syncNoteChips("note-chips");
        this.refreshNextIdChip();
        const nn = document.getElementById("next-note"); if (nn) nn.value = "";
        const nc = document.getElementById("next-note-callout"); if (nc) nc.innerHTML = "";
    };

    /**
     * تغيير رقم خلية (إذا تغيّر رقمها في المنحل) مع الحفاظ على كل تاريخها:
     * سجلات الفحص، والمهام المجدولة (النص وقائمة الخلايا وزوج الموازنة)، وإشارات الدعم في سجلات الخلايا الأخرى.
     */
    this.renumberHive = async (oldId, newId) => {
        if (!Number.isInteger(newId) || newId < 1) return { ok: false, reason: "رقم الخلية غير صالح." };
        if (oldId === newId) return { ok: true, changed: false };

        const records = await this.loadHistory();
        if (records.some(r => r.hiveId === newId)) {
            return { ok: false, reason: `الرقم ${newId} مستخدم لخلية أخرى في هذا الموقع. غيّر رقم تلك الخلية أولاً.` };
        }

        const cloud = !!FirebaseHelper.currentUser;
        for (const rec of records) {
            let changed = false;
            if (rec.hiveId === oldId) { rec.hiveId = newId; changed = true; }
            if (rec.transferPartner === oldId) { rec.transferPartner = newId; changed = true; }
            if (!changed) continue;
            await DBHelper.put("hives", rec);
            if (cloud) FirebaseHelper.saveItem("hives", rec.recordId, rec).catch(() => {});
        }

        // المهام: النص (الوسوم والقوائم) + hiveIds + balancePair
        const swap = (n) => (Number(n) === oldId ? newId : Number(n));
        const mapText = (text) => (text || "")
            .replace(/خلية\s*#?(\d+)/g, (m, n) => `خلية ${/#/.test(m) ? "#" : ""}${swap(n)}`)
            .replace(/\[خلايا: ([\d,\s]+)\]/g, (m, list) => `[خلايا: ${list.split(",").map(x => swap(x.trim())).join(",")}]`)
            .replace(/\(([\d،\s]+)\)\s*$/, (m, list) => `(${list.split("،").map(x => swap(x.trim())).join("، ")})`);
        for (const task of await this.loadTasks()) {
            const involved = (task.hiveIds || []).includes(oldId)
                || task.balancePair?.donor === oldId || task.balancePair?.receiver === oldId
                || /خلية\s*#?\d+|\[خلايا:|\([\d،\s]+\)\s*$/.test(task.text || "");
            if (!involved) continue;
            const updated = { ...task, text: mapText(task.text) };
            if (Array.isArray(task.hiveIds)) updated.hiveIds = task.hiveIds.map(swap);
            if (task.balancePair) updated.balancePair = { ...task.balancePair, donor: swap(task.balancePair.donor), receiver: swap(task.balancePair.receiver) };
            if (JSON.stringify(updated) === JSON.stringify(task)) continue;
            await DBHelper.put("tasks", updated);
            if (cloud) FirebaseHelper.saveItem("tasks", updated.id, updated).catch(() => {});
        }

        this.refreshUI();
        registerUndo({
            label: `تغيير رقم الخلية ${oldId} إلى ${newId}`,
            undo: async () => { await this.renumberHive(newId, oldId); }
        });
        return { ok: true, changed: true };
    };

    this.loadHiveForEdit = async (id) => {
        const hives = await this.loadHives();
        const hive = hives.find(h => h.hiveId === id);
        if (!hive) return;

        const html = `
            <div class="form-grid" style="text-align: right; margin-top: 15px;">
                <div>
                    <label>عدد الإطارات:</label>
                    <div class="input-group">
                        <button type="button" data-action="change-value" data-target="edit-frames" data-delta="-1">-</button>
                        <input type="number" id="edit-frames" min="1" max="10" value="${hive.frames}">
                        <button type="button" data-action="change-value" data-target="edit-frames" data-delta="1">+</button>
                    </div>
                </div>
                <div>
                    <label>حالة الملكة:</label>
                    <select id="edit-queen-status">
                        <option value="ملكة" ${hive.queenStatus === 'ملكة' ? 'selected' : ''}>بها ملكة</option>
                        <option value="بدون ملكة" ${hive.queenStatus === 'بدون ملكة' ? 'selected' : ''}>بدون ملكة</option>
                        <option value="مكذبة" ${hive.queenStatus === 'مكذبة' ? 'selected' : ''}>مكذبة</option>
                    </select>
                </div>
                <div>
                    <label for="edit-queen-lost-date">تاريخ فقدان الملكة (اختياري):</label>
                    <input type="date" id="edit-queen-lost-date" value="${escapeHtml(hive.queenLostDate || '')}">
                </div>
                <div>
                    <label>إطارات عسل مختوم:</label>
                    <div class="input-group">
                        <button type="button" data-action="change-value" data-target="edit-honey" data-delta="-1">-</button>
                        <input type="number" id="edit-honey" min="0" placeholder="فارغ = طبيعي" value="${isStockRecorded(hive.honeyFrames) ? hive.honeyFrames : ''}">
                        <button type="button" data-action="change-value" data-target="edit-honey" data-delta="1">+</button>
                    </div>
                </div>
                <div>
                    <label>إطارات كرس (خبز النحل):</label>
                    <div class="input-group">
                        <button type="button" data-action="change-value" data-target="edit-pollen" data-delta="-1">-</button>
                        <input type="number" id="edit-pollen" min="0" placeholder="فارغ = طبيعي" value="${isStockRecorded(hive.pollenFrames) ? hive.pollenFrames : ''}">
                        <button type="button" data-action="change-value" data-target="edit-pollen" data-delta="1">+</button>
                    </div>
                </div>
                ${hive.nextNote ? `<div style="grid-column: 1 / -1;" class="next-note-callout">📌 <strong>رسالتك لنفسك:</strong> ${escapeHtml(hive.nextNote)}</div>` : ""}
                <div style="grid-column: 1 / -1;">
                    <label>📌 رسالة لنفسك في الفحص القادم (اختياري):</label>
                    <input type="text" id="edit-next-note" maxlength="140" placeholder="مثال: افحص الملكة">
                </div>
                <div style="grid-column: 1 / -1;">
                    <label>إضافة ملاحظة جديدة (اختياري):</label>
                    <textarea id="edit-notes" rows="2" placeholder="تم فحص الخلية..."></textarea>
                    <div id="edit-note-chips" class="note-chips" aria-label="ملاحظات سريعة"></div>
                </div>
            </div>
        `;

        showModal({
            title: `✏️ تعديل سريع: خلية رقم ${hive.hiveId}`,
            message: "",
            customHTML: html,
            confirmText: "حفظ السجل",
            onConfirm: async () => {
                const frames = parseInt(getElement("edit-frames").value, 10);
                if (isNaN(frames) || frames < 1) return showNotification("عدد الإطارات غير صالح.", "error");

                const record = {
                    hiveId: hive.hiveId,
                    siteId: this.siteId,
                    date: new Date().toISOString(),
                    frames: frames,
                    queenStatus: getElement("edit-queen-status").value,
                    queenLostDate: getElement("edit-queen-status").value === "ملكة" ? "" : (document.getElementById("edit-queen-lost-date")?.value || ""),
                    queenYear: hive.queenYear,
                    queenMarked: hive.queenMarked,
                    notes: getElement("edit-notes").value.trim(),
                    nextNote: (document.getElementById("edit-next-note")?.value || "").trim(),
                    honeyFrames: parseStockInput(getElement("edit-honey").value),
                    pollenFrames: parseStockInput(getElement("edit-pollen").value)
                };

                const newRecordId = await DBHelper.add("hives", record);
                record.recordId = newRecordId;
                
                await AutomationEngine.processInspection(record, this);

                hideModal();
                
                const scrollContainer = document.querySelector('.content-area');
                const currentScroll = scrollContainer ? scrollContainer.scrollTop : 0;
                const bodyScroll = document.documentElement.scrollTop || document.body.scrollTop;
                
                this.refreshUI();
                
                setTimeout(() => {
                    if (scrollContainer) scrollContainer.scrollTop = currentScroll;
                    window.scrollTo(0, bodyScroll);
                }, 10);

                showNotification(`تم حفظ الفحص الجديد للخلية ${hive.hiveId}`, "success");

                if (typeof FirebaseHelper !== 'undefined' && FirebaseHelper.currentUser) {
                    FirebaseHelper.saveItem("hives", newRecordId, record).catch(() => console.log("sync pending"));
                }
            }
        });
        mountNoteChips({ containerId: "edit-note-chips", textareaId: "edit-notes", manager: this, limit: 10 });
    };

    this.refreshUI = debounce(async () => {
        this.refreshNextIdChip();
        mountNoteChips({ containerId: "note-chips", textareaId: "notes", manager: this, grouped: true });
        this.displayDashboard();
        this.displayHives();
        this.displayTasks();
        
        const recsCheckbox = getElement("recs-feature-checkbox");
        const recsEnabled = recsCheckbox ? recsCheckbox.checked : true;
        
        if (recsEnabled) {
            generateSiteRecommendations(this);
        } else {
            getElement("site-recommendations-list").innerHTML = "";
        }
    }, 150);

    this.showMainTab = async (tabId) => {
        getElement("global-stats-view").style.display = "none";
        getElement("site-comparison-view").style.display = "none";
        getElement("standard-view-wrapper").style.display = "block";

        document.querySelectorAll(".tab-content").forEach(el => el.classList.remove("active"));
        document.querySelectorAll(".main-tabs .tab-button").forEach(el => el.classList.remove("active"));
        
        getElement(tabId).classList.add("active");
        document.querySelector(`.tab-button[data-tab="${tabId}"]`).classList.add("active");

        if (tabId === "analysis-tab") {
            await initializeAnalysisCharts();
            await populateHiveSelector();
            updateAnalysisCharts();
        } else if (tabId === "stars-tab") {
            updateStarCalculator();
        }
    };

    this.sortHives = (hives, colIndex, direction) => {
        const key = ["hiveId", "frames", "health", "queenStatus", "stock"][colIndex];
        if (!key) return;

        hives.sort((a, b) => {
            let valA, valB;
            if (key === "health") {
                valA = this.calculateHealthScore(a);
                valB = this.calculateHealthScore(b);
            } else if (key === "stock") {
                valA = (a.honeyFrames ?? 0) + (a.pollenFrames ?? 0);
                valB = (b.honeyFrames ?? 0) + (b.pollenFrames ?? 0);
            } else {
                valA = a[key];
                valB = b[key];
            }

            if (typeof valA === "number") {
                return direction === "asc" ? valA - valB : valB - valA;
            } else {
                return direction === "asc" ? String(valA).localeCompare(String(valB)) : String(valB).localeCompare(String(valA));
            }
        });
    };

    this.toggleStockFilter = (filter) => {
        state.currentQuickFilter = state.currentQuickFilter === filter ? 'all' : filter;
        this.displayHives();
    };

    this.sortTable = async (colIndex) => {
        this.sortState.direction = (this.sortState.column === colIndex && this.sortState.direction === "asc") ? "desc" : "asc";
        this.sortState.column = colIndex;
        
        const siteData = await DBHelper.get("sites", this.siteId);
        siteData.sortState = this.sortState;
        await DBHelper.put("sites", siteData);
        
        this.displayHives();
    };
}
