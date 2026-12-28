// ==========================================
// ربط أحداث النقر والتغيير (Event Bindings)
// ==========================================

import {
    confirmSignOut,
    showFirebaseAuthModal,
    signInWithEmail,
    signInWithGoogle,
    signUpWithEmail,
    skipLogin,
    forgotPassword,
    checkVerification,
    resendVerification,
    continueLocallyUnverified,
    useDifferentAccount
} from '../auth/auth-ui.js';
import { updateAnalysisCharts } from '../charts/analysis-tab.js';
import { showChart } from '../charts/chart-setup.js';
import { showGlobalStatsView, showSiteComparisonView } from '../charts/stats-views.js';
import { state } from '../core/state.js';
import { beehiveManager, changeValue, getElement, togglePassword } from '../core/utils.js';
import { AutomationEngine } from '../features/automation-engine.js';
import { closeHoneycom, openHoneycom, sendHoneycomMessage } from '../features/honeycom.js';
import { showTransferModal } from '../managers/hive-transfer.js';
import { openSite } from '../managers/sites.js';
import { exportData, importData } from '../services/data-transfer.js';
import { handleSyncButton } from '../ui/connection-box.js';
import { togglePushNotifications } from '../ui/push-notifications-ui.js';
import { startInspectionRound } from '../ui/inspection-round.js';
import { openDayPlan } from '../ui/day-plan-ui.js';
import { shareSiteReport, showSeasonSummary } from '../ui/progress-card.js';
import { startActionRound } from '../ui/action-round.js';
import { enablePersistentStorage } from '../core/storage-safety.js';
import { startSupportRound } from '../ui/support-round.js';
import { addBulkReviewTask, showQuickActionsModal } from '../ui/floating-actions.js';
import {
    addReviewTask,
    performQuickAction,
    showFormTab,
    toggleQuickActionsMenu
} from '../ui/form-quick-actions.js';
import { switchMobileTab, toggleMobileSidebar } from '../ui/mobile-nav.js';
import { showNotification } from '../ui/notifications.js';
import {
    applyRecsPreset,
    resetRecsConfig,
    toggleRecsFeature,
    toggleStarsFeature,
    toggleTheme,
    updateRecsConfig
} from '../ui/theme-features.js';
import { showSettingsSection, toggleHelpTip } from '../ui/settings-page.js';
import { endTutorial, nextTutorialStep } from '../ui/tutorial.js';

const parseIdList = (str) => (str || "").split(",").map(s => parseInt(s.trim(), 10)).filter(n => !isNaN(n));

// ينفّذ إجراءً طويلاً بزر معطّل مؤقتاً، ويعيد الزر دائماً (نجاح أو فشل)
const withBusyButton = async (target, busyText, fn) => {
    const original = target.innerHTML;
    target.disabled = true;
    target.textContent = busyText;
    try {
        await fn();
    } catch (err) {
        console.error(err);
        showNotification("تعذر تنفيذ الإجراء، حاول مرة أخرى.", "error");
    } finally {
        if (target.isConnected) {
            target.disabled = false;
            target.innerHTML = original;
        }
    }
};

// إعادة رسم توصيات الخلية في تبويب التحليل بعد تنفيذ إجراء آلي
const refreshHiveRecsIfVisible = async (manager) => {
    if (!manager || !getElement("analysis-tab")?.classList.contains("active")) return;
    const selector = getElement("hive-analysis-selector");
    if (!selector || !selector.value) return;
    const history = await manager.loadHistoryForHive(parseInt(selector.value, 10));
    const { generateHiveRecommendations } = await import('../features/recommendations.js');
    generateHiveRecommendations(manager, history);
};

const actions = {
    'sign-in-google': () => signInWithGoogle(),
    'sign-in-email': () => signInWithEmail(),
    'sign-up-email': () => signUpWithEmail(),
    'skip-login': () => skipLogin(),
    'forgot-password': (target, event) => { event.preventDefault(); forgotPassword(); },
    'check-verification': () => checkVerification(),
    'resend-verification': () => resendVerification(),
    'continue-locally-unverified': () => continueLocallyUnverified(),
    'use-different-account': () => useDifferentAccount(),

    'toggle-sidebar': () => getElement("main-sidebar").classList.toggle("collapsed"),
    'toggle-menu': (target) => target.nextElementSibling.classList.toggle("open"),
    'toggle-mobile-sidebar': () => toggleMobileSidebar(),
    'toggle-password': (target) => togglePassword(target.dataset.target, target),
    'toggle-quick-actions-menu': () => toggleQuickActionsMenu(),

    'show-main-tab': (target) => beehiveManager.getActive().showMainTab(target.dataset.tab),
    'switch-mobile-tab': (target) => switchMobileTab(target.dataset.tab, target),
    'show-form-tab': (target) => showFormTab(target.dataset.tab, target),
    'show-chart': (target) => showChart(target.dataset.chart, target),
    'show-global-stats': () => showGlobalStatsView(),
    'show-site-comparison': () => showSiteComparisonView(),
    'go-back-to-dashboard': () => openSite(state.activeSiteId),

    'import-data': () => importData(),
    'export-data': () => exportData(),
    'start-round': () => startInspectionRound(beehiveManager.getActive()),
    'open-day-plan': () => openDayPlan(beehiveManager.getActive()),
    'show-season-summary': () => showSeasonSummary(beehiveManager.getActive()),
    'share-site-report': () => shareSiteReport(beehiveManager.getActive()),
    'use-next-id': (target) => {
        const input = document.getElementById('hive-id');
        input.value = target.dataset.id;
        input.dispatchEvent(new Event('input', { bubbles: true }));   // يُظهر تلميح «خلية جديدة» ويُخفي الاقتراح
        document.getElementById('frames')?.focus();
    },
    'start-action-round': () => startActionRound(beehiveManager.getActive()),
    'protect-storage': () => enablePersistentStorage(),
    'start-support-round': (target) => startSupportRound(
        String(target.dataset.pairs || '').split(',').map(p => p.split('-').map(Number)).filter(([d, r]) => Number.isFinite(d) && Number.isFinite(r)).map(([donor, receiver]) => ({ donor, receiver })),
        beehiveManager.getActive()
    ),
    'show-firebase-auth': () => showFirebaseAuthModal(),
    'sync-now': () => handleSyncButton(),
    'confirm-sign-out': () => confirmSignOut(),

    'open-honeycom': () => openHoneycom(),
    'close-honeycom': () => closeHoneycom(),
    'send-honeycom-message': () => sendHoneycomMessage(),

    'add-task': () => beehiveManager.getActive().addTask(),
    'save-hive': () => beehiveManager.getActive().saveHive(),
    'stock-filter': (target) => beehiveManager.getActive().toggleStockFilter(target.dataset.filter),
    'sort-table': (target) => beehiveManager.getActive().sortTable(parseInt(target.dataset.col, 10)),
    'delete-task': (target) => beehiveManager.getActive().deleteTask(parseInt(target.dataset.id, 10)),
    'change-value': (target) => changeValue(target.dataset.target, parseInt(target.dataset.delta, 10)),

    'quick-action': (target) => performQuickAction(
        parseInt(target.dataset.frames, 10),
        target.dataset.message,
        target.dataset.stockType,
        parseInt(target.dataset.stock, 10)
    ),
    'add-review-task': (target) => addReviewTask(target.dataset.label, parseInt(target.dataset.frames, 10)),
    'add-bulk-review-task': (target) => addBulkReviewTask(target.dataset.label),
    'show-quick-actions-modal': () => showQuickActionsModal(),
    'show-transfer-modal': () => showTransferModal(),

    'end-tutorial': () => endTutorial(),
    'next-tutorial-step': () => nextTutorialStep(),

    // --- إجراءات محرك الأتمتة والمستشار الذكي ---
    'reset-recs-config': () => resetRecsConfig(),
    'apply-recs-preset': (target) => applyRecsPreset(target.dataset.preset),
    'show-settings-section': (target) => showSettingsSection(target.dataset.section),
    'toggle-help': (target, event) => toggleHelpTip(target, event),
    'execute-auto-task': (target) => AutomationEngine.executeAutoTask(parseInt(target.dataset.id, 10), beehiveManager.getActive()),
    'rec-exec-now': async (target) => {
        const isSqueeze = target.dataset.tag === 'squeeze';
        const picked = await AutomationEngine.pickHives(parseIdList(target.dataset.hives), {
            title: isSqueeze ? "تم الضغط: اكتب عدد الإطارات الآن" : "تنفيذ الآن: اختر الخلايا",
            message: isSqueeze
                ? "ارفع الإطارات الزائدة يدوياً أولاً، ثم اكتب عدد الإطارات المتبقية في كل خلية واضغط تم."
                : "سيُنفَّذ الإجراء ويُوثَّق على الخلايا المحددة فقط.",
            confirmText: isSqueeze ? "تم وتوثيق المحدد" : "تنفيذ وتوثيق المحدد",
            manager: beehiveManager.getActive(),
            askFrames: isSqueeze
        });
        if (!picked) return;
        return withBusyButton(target, "⏳ جاري التنفيذ...", async () => {
            const manager = beehiveManager.getActive();
            await AutomationEngine.executeBulkRecommendationNow({
                manager,
                hiveIds: picked.ids,
                framesTarget: picked.frames,
                framesChange: parseInt(target.dataset.frames, 10) || 0,
                noteText: target.dataset.note || "",
                stockType: target.dataset.stockType || null,
                stockChange: parseInt(target.dataset.stock, 10) || 0,
                tag: target.dataset.tag || null
            });
            await refreshHiveRecsIfVisible(manager);
        });
    },
    'rec-schedule-task': async (target) => {
        const picked = await AutomationEngine.pickHives(parseIdList(target.dataset.hives), {
            title: "جدولة في المهام: اختر الخلايا",
            message: "ستُجدول المهمة للخلايا المحددة فقط.",
            confirmText: "جدولة المحدد"
        });
        if (!picked) return;
        return AutomationEngine.scheduleBulkRecommendation({
            manager: beehiveManager.getActive(),
            hiveIds: picked.ids,
            category: target.dataset.category || "متابعة",
            title: target.dataset.title || "",
            autoNotes: target.dataset.notes || "",
            daysOffset: parseInt(target.dataset.days, 10) || 1,
            framesDelta: parseInt(target.dataset.framesDelta, 10) || 0,
            honeyDelta: parseInt(target.dataset.honeyDelta, 10) || 0
        });
    },
    'rec-balance-pair': (target) => withBusyButton(target, "⏳ جاري التوثيق...", async () => {
        await AutomationEngine.executeBalancePair(
            parseInt(target.dataset.donor, 10),
            parseInt(target.dataset.receiver, 10),
            beehiveManager.getActive()
        );
    }),
    'rec-balance-schedule': (target) => {
        const donor = parseInt(target.dataset.donor, 10);
        const receiver = parseInt(target.dataset.receiver, 10);
        return AutomationEngine.scheduleBulkRecommendation({
            manager: beehiveManager.getActive(),
            hiveIds: [donor, receiver],
            category: "موازنة حضنة",
            title: `نقل إطار حضنة مغلق من خلية ${donor} إلى خلية ${receiver}`,
            autoNotes: "",
            daysOffset: 1,
            balancePair: { donor, receiver }
        });
    }
};

document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    const handler = actions[target.dataset.action];
    if (handler) handler(target, event);
});

const changeActions = {
    'update-analysis-charts': () => updateAnalysisCharts(),
    'toggle-theme': () => toggleTheme(),
    'toggle-stars-feature': () => toggleStarsFeature(),
    'toggle-recs-feature': () => toggleRecsFeature(),
    'toggle-push': () => togglePushNotifications(),
    'update-recs-config': () => updateRecsConfig()
};

document.addEventListener("change", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    const handler = changeActions[target.dataset.action];
    if (handler) handler(target, event);
});

// تعبئة الاستمارة من آخر فحص عند كتابة رقم الخلية
let prefillTimer;
document.addEventListener("input", (event) => {
    if (event.target?.id !== "hive-id") return;
    clearTimeout(prefillTimer);
    const value = event.target.value;
    beehiveManager.getActive()?.refreshNextIdChip();
    prefillTimer = setTimeout(() => beehiveManager.getActive()?.prefillFromLast(value), 350);
});
