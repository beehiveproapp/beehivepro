// ==========================================
// المتغيرات العامة (حالة التطبيق المشتركة)
// ==========================================
// ملاحظة: في وحدات ES لا يستطيع ملف أن يعدّل متغيراً مستورداً من ملف آخر،
// لذلك المتغيرات التي تتغير قيمتها موضوعة داخل الكائن state (مثال: state.sites).
export const managers = new Map();
export const analysisCharts = {};

// الإعدادات الافتراضية الكاملة للمستشار الذكي والأتمتة
export const DEFAULT_RECS_CONFIG = {
    mode: 'all',                    // 'all' | 'critical'
    autoTasks: true,                // جدولة مهام المتابعة تلقائياً بعد الفحص

    // --- العتبات الموحّدة (تستعملها التوصيات والأتمتة وجدول الخلايا معاً) ---
    swarmFramesThreshold: 7,        // الخلية "قوية" وتدخل إنذار التطريد عند هذا العدد فأكثر
    inspectIntervalDays: 14,        // خطة اليوم تعدّ الخلية متأخرة الفحص بعد هذه المدة
    weakFramesThreshold: 3,         // الخلية "ضعيفة" عند هذا العدد فأقل
    swarmSeasonOnly: true,          // حصر إنذار التطريد بموسم التوسعة الربيعية
    maxQueenAge: 2,                 // عمر الملكة بالسنوات لبدء خصم الكفاءة
    epidemicMinHives: 3,            // أقل عدد خلايا مصابة لإطلاق رادار الأوبئة

    // --- تشغيل/إيقاف كل قاعدة ---
    rules: {
        queen: true, varroa: true, feeding: true, swarm: true,
        collapse: true, replacement: true,
        epidemic: true, food: true, balance: true,
        economic: true, behavior: true,
        squeeze: true, stall: true
    },

    // --- مواعيد مهام المتابعة (بالأيام) ---
    followUpDays: {
        queenCells: 4, queenEmergeDay: 16, queenLayingAfter: 8, falseQueen: 2,
        varroaCheck: 4, varroaRemoval: 21, feeding: 4, swarm: 5
    },

    // --- تنبيهات المهام المستحقة ---
    notifications: {
        dueAlerts: true,            // تفعيل التنبيهات
        allSites: true,             // كل المواقع (وليس الموقع النشط فقط)
        quietEnabled: false,        // تفعيل ساعات الهدوء
        quietStart: '22:00',
        quietEnd: '07:00'
    }
};

// دمج إعدادات محفوظة/جزئية فوق الأساس مع دمج الكائنات المتداخلة (يتوافق مع الإعدادات القديمة)
export function mergeRecsConfig(base = DEFAULT_RECS_CONFIG, patch = {}) {
    return {
        ...base,
        ...patch,
        rules: { ...DEFAULT_RECS_CONFIG.rules, ...(base.rules || {}), ...(patch.rules || {}) },
        followUpDays: { ...DEFAULT_RECS_CONFIG.followUpDays, ...(base.followUpDays || {}), ...(patch.followUpDays || {}) },
        notifications: { ...DEFAULT_RECS_CONFIG.notifications, ...(base.notifications || {}), ...(patch.notifications || {}) }
    };
}

// أنماط جاهزة بنقرة واحدة (تغيّر العرض والقواعد والعتبات فقط، ولا تمس المواعيد والتنبيهات)
const allRules = (v) => Object.fromEntries(Object.keys(DEFAULT_RECS_CONFIG.rules).map(k => [k, v]));
export const RECS_PRESETS = {
    simple: {
        label: 'مبسّط', icon: '🌱',
        desc: 'تنبيهات الطوارئ فقط، بدون مهام تلقائية. مناسب للمبتدئ.',
        patch: {
            mode: 'critical', autoTasks: false,
            rules: { ...allRules(false), queen: true, varroa: true, swarm: true, epidemic: true },
            swarmFramesThreshold: 7, weakFramesThreshold: 3, 
            maxQueenAge: 3, epidemicMinHives: 3
        }
    },
    balanced: {
        label: 'متوازن', icon: '⚖️', badge: 'موصى به',
        desc: 'كل التوصيات مع مهام متابعة تلقائية بحدود معتدلة.',
        patch: {
            mode: 'all', autoTasks: true, rules: allRules(true),
            swarmFramesThreshold: 7, weakFramesThreshold: 3, 
            maxQueenAge: 2, epidemicMinHives: 3
        }
    },
    expert: {
        label: 'متقدّم', icon: '🔬',
        desc: 'حساسية أعلى: ينبّهك مبكراً للضعف وبداية الأوبئة.',
        patch: {
            mode: 'all', autoTasks: true, rules: allRules(true),
            swarmFramesThreshold: 6, weakFramesThreshold: 4, 
            maxQueenAge: 2, epidemicMinHives: 2
        }
    }
};

export const state = {
    sites: [],
    activeSiteId: null,
    chartsInitialized: false,
    globalCharts: {},
    comparisonCharts: {},
    currentQuickFilter: 'all',
    // إعدادات المستشار الذكي المتقدمة والأتمتة
    recsConfig: mergeRecsConfig(DEFAULT_RECS_CONFIG)
};
