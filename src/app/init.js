// ==========================================
// تهيئة التطبيق (Initialization)
// ==========================================

import { updateAnalysisCharts } from '../charts/analysis-tab.js';
import { renderGlobalCharts } from '../charts/stats-views.js';
import { DBHelper } from '../core/db-helper.js';
import { maybeRemindBackup, refreshBackupStatus } from '../core/storage-safety.js';
import { managers, state } from '../core/state.js';
import { beehiveManager, debounce, getElement } from '../core/utils.js';
import { AutomationEngine } from '../features/automation-engine.js';
import { BeehiveManager } from '../managers/beehive-manager.js';
import { addSite, createSiteButtons, openSite } from '../managers/sites.js';
import { initPushUI } from '../ui/push-notifications-ui.js';
import { initConnectionBox } from '../ui/connection-box.js';
import { applyRecsConfigToUI, applyRecsFeature, applyStarsFeature, applyTheme } from '../ui/theme-features.js';

export async function initializeApp() {
    const theme = (await DBHelper.get("settings", "theme"))?.value || "light";
    applyTheme(theme);

    const starsEnabled = (await DBHelper.get("settings", "starsFeature"))?.value ?? false;
    getElement("stars-feature-checkbox").checked = starsEnabled;
    applyStarsFeature(starsEnabled);

    const recsEnabled = (await DBHelper.get("settings", "recsFeature"))?.value ?? true;
    getElement("recs-feature-checkbox").checked = recsEnabled;
    applyRecsFeature(recsEnabled);

    initPushUI();
    initConnectionBox();

    const savedRecsConfig = (await DBHelper.get("settings", "recsConfig"))?.value;
    if (savedRecsConfig) {
        applyRecsConfigToUI(savedRecsConfig);
    } else {
        applyRecsConfigToUI();
    }

    state.sites = await DBHelper.getAll("sites");
    if (state.sites.length === 0) return addSite();

    state.sites.forEach(s => managers.set(s.id, new BeehiveManager(s.id)));
    await createSiteButtons();

    const lastActive = (await DBHelper.get("settings", "activeSiteId"))?.value;
    const targetSite = state.sites.find(s => s.id === lastActive) ? lastActive : state.sites[0].id;
    openSite(targetSite);

    // تشغيل رادار المهام المستحقة (كل المواقع، مع مراعاة ساعات الهدوء) عند الفتح ثم دورياً
    AutomationEngine.startDueTasksWatcher();

    getElement("hive-filter-input").addEventListener("input", debounce(() => beehiveManager.getActive().displayHives(), 300));   // input لا keyup: لوحات مفاتيح الجوال لا تطلق keyup دائماً
    
    getElement("select-all-hives").addEventListener("change", (e) => {
        document.querySelectorAll(".hive-select-checkbox").forEach(cb => cb.checked = e.target.checked);
    });

    let lastWidth = window.innerWidth;
    window.addEventListener("resize", debounce(() => {
        // شريط عنوان المتصفح في الجوال يظهر ويختفي أثناء التمرير فيُطلق resize بتغيّر الارتفاع فقط: لا حاجة لإعادة الرسم
        if (window.innerWidth === lastWidth) return;
        lastWidth = window.innerWidth;
        if (getElement("analysis-tab").classList.contains("active")) updateAnalysisCharts();
        if (getElement("global-stats-view").style.display === "block") renderGlobalCharts();
    }, 250));

    // سلامة البيانات: عرض حالة آخر نسخة احتياطية، وتذكير هادئ إن طالت المدة
    refreshBackupStatus();
    setTimeout(maybeRemindBackup, 8000);
}
