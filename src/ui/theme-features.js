// ==========================================
// إدارة الثيمات والميزات الإضافية وإعدادات المستشار الذكي
// ==========================================

import { updateChartColors } from '../charts/chart-setup.js';
import { DBHelper } from '../core/db-helper.js';
import { analysisCharts, DEFAULT_RECS_CONFIG, mergeRecsConfig, RECS_PRESETS, state } from '../core/state.js';
import { beehiveManager, getElement } from '../core/utils.js';
import { FirebaseHelper } from '../services/firebase-helper.js';
import { showNotification } from './notifications.js';

export async function applyTheme(theme) {
    document.body.classList.toggle("dark-mode", theme === "dark");
    getElement("theme-checkbox").checked = (theme === "dark");
    updateChartColors();

    if (state.chartsInitialized) Object.values(analysisCharts).forEach(chart => chart.update());
    if (Object.keys(state.globalCharts).length > 0) Object.values(state.globalCharts).forEach(chart => chart.update());
    if (Object.keys(state.comparisonCharts).length > 0) Object.values(state.comparisonCharts).forEach(chart => chart.update());
}

export function applyStarsFeature(enabled) {
    document.querySelectorAll(".star-feature").forEach(el => {
        if (enabled) {
            el.classList.remove("feature-hidden");
        } else {
            el.classList.add("feature-hidden");
        }
    });
}

export function applyRecsFeature(enabled) {
    document.querySelectorAll(".recommendation-feature").forEach(el => {
        if (enabled) {
            el.classList.remove("feature-hidden");
        } else {
            el.classList.add("feature-hidden");
        }
    });
}

export async function toggleTheme() {
    const theme = document.body.classList.contains("dark-mode") ? "light" : "dark";
    await DBHelper.put("settings", { key: "theme", value: theme });
    applyTheme(theme);
    
    // رفع الإعداد فقط بدلاً من المزامنة الشاملة
    if (FirebaseHelper.currentUser) {
        FirebaseHelper.saveItem("settings", "theme", { key: "theme", value: theme });
    }
}

export async function toggleStarsFeature() {
    const enabled = getElement("stars-feature-checkbox").checked;
    await DBHelper.put("settings", { key: "starsFeature", value: enabled });
    applyStarsFeature(enabled);
    
    // رفع الإعداد فقط
    if (FirebaseHelper.currentUser) {
        FirebaseHelper.saveItem("settings", "starsFeature", { key: "starsFeature", value: enabled });
    }
}

export async function toggleRecsFeature() {
    const enabled = getElement("recs-feature-checkbox").checked;
    await DBHelper.put("settings", { key: "recsFeature", value: enabled });
    applyRecsFeature(enabled);
    if (beehiveManager.getActive()) beehiveManager.getActive().refreshUI();
    
    // رفع الإعداد فقط
    if (FirebaseHelper.currentUser) {
        FirebaseHelper.saveItem("settings", "recsFeature", { key: "recsFeature", value: enabled });
    }
}

const RULE_KEYS = ['queen', 'varroa', 'feeding', 'swarm', 'collapse', 'replacement', 'epidemic', 'food', 'balance', 'economic', 'behavior', 'squeeze', 'stall'];
const DAY_KEYS = Object.keys(DEFAULT_RECS_CONFIG.followUpDays);

const readNum = (id, { min, max, fallback, int = true }) => {
    const raw = getElement(id)?.value;
    const n = int ? parseInt(raw, 10) : parseFloat(raw);
    return Math.min(max, Math.max(min, isNaN(n) ? fallback : n));
};
const readChecked = (id, fallback) => getElement(id)?.checked ?? fallback;
const setValue = (id, v) => { const el = getElement(id); if (el) el.value = v; };
const setChecked = (id, v) => { const el = getElement(id); if (el) el.checked = !!v; };

export function applyRecsConfigToUI(config = {}) {
    state.recsConfig = mergeRecsConfig(state.recsConfig, config);
    const c = state.recsConfig;

    setValue("recs-mode-select", c.mode);
    setValue("recs-swarm-threshold", c.swarmFramesThreshold);
    setValue("recs-weak-frames", c.weakFramesThreshold);
    setValue("recs-inspect-days", c.inspectIntervalDays);
    setValue("recs-queen-age", c.maxQueenAge);
    setValue("recs-epidemic-min", c.epidemicMinHives);
    setChecked("recs-swarm-season-checkbox", c.swarmSeasonOnly !== false);
    setChecked("recs-auto-tasks-checkbox", c.autoTasks !== false);

    RULE_KEYS.forEach(k => setChecked(`recs-rule-${k}`, c.rules[k] !== false));
    DAY_KEYS.forEach(k => setValue(`recs-days-${k}`, c.followUpDays[k]));

    renderRecsSummary();

    setChecked("recs-due-alerts-checkbox", c.notifications.dueAlerts !== false);
    setChecked("recs-due-all-sites-checkbox", c.notifications.allSites !== false);
    setChecked("recs-quiet-enabled-checkbox", c.notifications.quietEnabled === true);
    setValue("recs-quiet-start", c.notifications.quietStart);
    setValue("recs-quiet-end", c.notifications.quietEnd);
}

// يحدد الأسلوب الجاهز المطابق للإعدادات الحالية (أو null = مخصص)
function detectPreset(c) {
    const scalar = ['mode', 'autoTasks', 'swarmFramesThreshold', 'weakFramesThreshold', 'maxQueenAge', 'epidemicMinHives'];
    return Object.keys(RECS_PRESETS).find(key => {
        const p = RECS_PRESETS[key].patch;
        return scalar.every(k => c[k] === p[k]) && RULE_KEYS.every(r => (c.rules[r] !== false) === p.rules[r]);
    }) || null;
}

// ملخص مقروء + تمييز الأسلوب النشط
function renderRecsSummary() {
    const c = state.recsConfig;
    const active = detectPreset(c);
    document.querySelectorAll('.recs-preset-btn').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.preset === active);
        btn.setAttribute('aria-pressed', btn.dataset.preset === active ? 'true' : 'false');
    });
    const el = getElement('recs-summary');
    if (!el) return;
    const onCount = RULE_KEYS.filter(k => c.rules[k] !== false).length;
    const name = active ? RECS_PRESETS[active].label : 'مخصص';
    el.innerHTML =
        `<span><b>الأسلوب:</b> ${name}</span>` +
        `<span><b>القواعد:</b> ${onCount} من ${RULE_KEYS.length}</span>` +
        `<span><b>العرض:</b> ${c.mode === 'critical' ? 'الطوارئ فقط' : 'شامل'}</span>` +
        `<span><b>المهام التلقائية:</b> ${c.autoTasks !== false ? 'مفعّلة' : 'متوقفة'}</span>`;
}

export async function applyRecsPreset(key) {
    const preset = RECS_PRESETS[key];
    if (!preset) return;
    applyRecsConfigToUI(preset.patch);
    await persistRecsConfig();
    await refreshAfterRecsConfigChange();
    showNotification(`تم تطبيق أسلوب «${preset.label}».`, "success", 2000);
}

function readRecsConfigFromUI() {
    const d = DEFAULT_RECS_CONFIG;
    const rules = {};
    RULE_KEYS.forEach(k => { rules[k] = readChecked(`recs-rule-${k}`, true); });
    const followUpDays = {};
    DAY_KEYS.forEach(k => {
        followUpDays[k] = readNum(`recs-days-${k}`, { min: 1, max: 90, fallback: d.followUpDays[k] });
    });

    return {
        mode: getElement("recs-mode-select")?.value || "all",
        swarmFramesThreshold: readNum("recs-swarm-threshold", { min: 5, max: 10, fallback: d.swarmFramesThreshold }),
        inspectIntervalDays: readNum("recs-inspect-days", { min: 1, max: 90, fallback: d.inspectIntervalDays }),
        weakFramesThreshold: readNum("recs-weak-frames", { min: 1, max: 5, fallback: d.weakFramesThreshold }),
        maxQueenAge: readNum("recs-queen-age", { min: 1, max: 5, fallback: d.maxQueenAge }),
        epidemicMinHives: readNum("recs-epidemic-min", { min: 1, max: 20, fallback: d.epidemicMinHives }),
        swarmSeasonOnly: readChecked("recs-swarm-season-checkbox", true),
        autoTasks: readChecked("recs-auto-tasks-checkbox", true),
        rules,
        followUpDays,
        notifications: {
            dueAlerts: readChecked("recs-due-alerts-checkbox", true),
            allSites: readChecked("recs-due-all-sites-checkbox", true),
            quietEnabled: readChecked("recs-quiet-enabled-checkbox", false),
            quietStart: getElement("recs-quiet-start")?.value || d.notifications.quietStart,
            quietEnd: getElement("recs-quiet-end")?.value || d.notifications.quietEnd
        }
    };
}

async function persistRecsConfig() {
    await DBHelper.put("settings", { key: "recsConfig", value: state.recsConfig });
    if (FirebaseHelper.currentUser) {
        FirebaseHelper.saveItem("settings", "recsConfig", { key: "recsConfig", value: state.recsConfig }).catch(() => {});
    }
}

async function refreshAfterRecsConfigChange() {
    const manager = beehiveManager.getActive();
    if (!manager) return;
    manager.refreshUI();
    if (getElement("analysis-tab")?.classList.contains("active")) {
        const hiveSelector = getElement("hive-analysis-selector");
        if (hiveSelector && hiveSelector.value) {
            const history = await manager.loadHistoryForHive(parseInt(hiveSelector.value, 10));
            const { generateHiveRecommendations } = await import('../features/recommendations.js');
            generateHiveRecommendations(manager, history);
        }
    }
}

export async function updateRecsConfig() {
    applyRecsConfigToUI(readRecsConfigFromUI());
    await persistRecsConfig();
    await refreshAfterRecsConfigChange();
    showNotification("تم تحديث خوارزميات المستشار الذكي بنجاح.", "success", 2000);
}

export async function resetRecsConfig() {
    state.recsConfig = mergeRecsConfig(DEFAULT_RECS_CONFIG);
    applyRecsConfigToUI(state.recsConfig);
    await persistRecsConfig();
    await refreshAfterRecsConfigChange();
    showNotification("تمت استعادة الإعدادات الافتراضية للمستشار الذكي.", "info", 2500);
}
