// ==========================================
// تجهيز بيانات التصدير: تصفية موقع واحد
// ==========================================

/** بيانات موقع واحد بنفس صيغة النسخة الكاملة (بلا إعدادات حتى لا يغيّر استيرادها إعدادات الجهاز) */
export function filterBySite(data, siteId) {
    if (!siteId) return data;
    const mine = (r) => String(r.siteId) === String(siteId);
    return {
        settings: [],
        sites: data.sites.filter(s => String(s.id) === String(siteId)),
        tasks: data.tasks.filter(mine),
        hives: data.hives.filter(mine),
    };
}
