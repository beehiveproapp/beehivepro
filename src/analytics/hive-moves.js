// ==========================================
// منطق نقل الخلايا بين المواقع (Hive Transfer)
// ==========================================
// وحدة نقية: لا تستورد شيئاً (لا DOM ولا Firebase ولا IndexedDB)، فتعمل مباشرة
// في اختبارات Node. التنفيذ الفعلي على قاعدة البيانات يمرّ عبر كائن `db` يُحقن
// من الخارج (DBHelper في التطبيق، ونسخة وهمية في الاختبارات).
//
// النموذج: "الخلية" ليست كياناً مستقلاً؛ هي مجموعة سجلات المخزن hives التي
// تشترك في (siteId, hiveId). لذلك النقل = تغيير siteId (وأحياناً hiveId عند
// تعارض الأرقام) في كل سجلات تلك الخلية دفعة واحدة، فيبقى تاريخها كاملاً.
//
// سجل التنقلات: يُختم كل سجل منقول بمصفوفة `moves` تسافر معه تلقائياً عبر
// المزامنة السحابية والتصدير/الاستيراد، بدون أي تغيير في بنية قاعدة البيانات.
// نقرأ سجل الخلية بجمع (union) مصفوفات moves من كل سجلاتها ثم إزالة التكرار،
// لأن السجلات التي أُنشئت بعد نقلة معيّنة لا تحمل تلك النقلة.

export const CONFLICT_STRATEGIES = ['skip', 'renumber'];

function sortedUniqueInts(values) {
    const ints = Array.from(values, (v) => Number(v)).filter((n) => Number.isInteger(n));
    return Array.from(new Set(ints)).sort((a, b) => a - b);
}

// أرقام الخلايا المختارة التي يستخدمها الموقع الهدف بالفعل (خلايا مختلفة بنفس الرقم).
export function findConflicts(selectedIds, targetIds) {
    const target = new Set(sortedUniqueInts(targetIds));
    return sortedUniqueInts(selectedIds).filter((id) => target.has(id));
}

// يحدد لكل خلية مختارة رقمها في الموقع الهدف.
//  - skip     : الخلايا المتعارضة لا تُنقل (الافتراضي، الأكثر أماناً).
//  - renumber : الخلايا المتعارضة تُنقل برقم جديد = أكبر رقم مستخدم + 1، فلا
//               يمكن أن تصطدم بأي خلية موجودة ولا بخلية أخرى منقولة معها.
export function planTransfer({ selectedIds, sourceIds, targetIds, conflictStrategy = 'skip' }) {
    const strategy = CONFLICT_STRATEGIES.includes(conflictStrategy) ? conflictStrategy : 'skip';
    const source = new Set(sortedUniqueInts(sourceIds));
    const target = new Set(sortedUniqueInts(targetIds));
    const selected = sortedUniqueInts(selectedIds);

    const missing = selected.filter((id) => !source.has(id)); // مختارة لكن لا سجلات لها في المصدر
    const present = selected.filter((id) => source.has(id));
    const conflicts = present.filter((id) => target.has(id));
    const clean = present.filter((id) => !target.has(id));

    const moves = clean.map((id) => ({ fromId: id, toId: id }));
    const skipped = [];

    if (strategy === 'renumber') {
        let next = Math.max(0, ...target, ...clean) + 1;
        conflicts.forEach((id) => moves.push({ fromId: id, toId: next++ }));
    } else {
        skipped.push(...conflicts);
    }

    moves.sort((a, b) => a.fromId - b.fromId);
    return {
        strategy,
        moves,
        skipped,
        missing,
        conflicts,
        renumbered: moves.filter((m) => m.fromId !== m.toId)
    };
}

// يُرجع نسخاً معدّلة (لا يغيّر المدخلات) من السجلات التي تخص الخلايا المنقولة فقط.
// stamp=true يضيف نقلة جديدة إلى moves؛ stamp=false يحدّث siteId/hiveId فقط.
export function remapRecordsForTransfer(records, { fromSite, toSite, moves, at, stamp = true }) {
    const idMap = new Map(moves.map((m) => [m.fromId, m.toId]));
    const out = [];
    for (const rec of records) {
        if (rec.siteId !== fromSite.id) continue;
        if (rec.hiveId === null || rec.hiveId === undefined) continue; // سجل عام للموقع كله يبقى مكانه
        const oldId = Number(rec.hiveId);
        if (!idMap.has(oldId)) continue;

        const toId = idMap.get(oldId);
        const next = { ...rec, siteId: toSite.id, hiveId: toId };
        if (stamp) {
            const previous = Array.isArray(rec.moves) ? rec.moves : [];
            next.moves = [
                ...previous,
                {
                    at,
                    fromSiteId: fromSite.id,
                    fromSiteName: fromSite.name,
                    toSiteId: toSite.id,
                    toSiteName: toSite.name,
                    fromHiveId: oldId,
                    toHiveId: toId
                }
            ];
        }
        out.push(next);
    }
    return out;
}

// سجل تنقلات خلية واحدة: يستقبل كل سجلاتها ويُرجع النقلات الفريدة مرتبة زمنياً.
export function collectHiveMoves(records) {
    const seen = new Map();
    for (const rec of records) {
        if (!Array.isArray(rec.moves)) continue;
        for (const m of rec.moves) {
            const key = `${m.at}|${m.fromSiteId}|${m.toSiteId}|${m.fromHiveId}|${m.toHiveId}`;
            if (!seen.has(key)) seen.set(key, m);
        }
    }
    return Array.from(seen.values()).sort((a, b) => new Date(a.at) - new Date(b.at));
}

// ينفّذ النقل: يقرأ، يخطّط، ثم يكتب كل التعديلات (سجلات hives) في معاملة
// واحدة عبر db.putBatch، فإما تنجح كلها أو لا يتغير شيء (لا نقل نصفي عند إغلاق
// التطبيق أو انقطاع البطارية في منتصف العملية).
// fromSite / toSite: { id, name }.
export async function executeTransfer({ db, fromSite, toSite, selectedIds, conflictStrategy = 'skip', now = new Date() }) {
    if (!fromSite?.id || !toSite?.id) throw new Error('الموقع المصدر أو الهدف غير محدد.');
    if (fromSite.id === toSite.id) throw new Error('الموقع المصدر والهدف متطابقان.');

    const [fromHives, toHives] = await Promise.all([
        db.getAll('hives', 'siteId', fromSite.id),
        db.getAll('hives', 'siteId', toSite.id)
    ]);

    const plan = planTransfer({
        selectedIds,
        sourceIds: fromHives.map((r) => r.hiveId),
        targetIds: toHives.map((r) => r.hiveId),
        conflictStrategy
    });
    if (plan.moves.length === 0) return { plan, hives: [] };

    const context = { fromSite, toSite, moves: plan.moves, at: now.toISOString() };
    const hives = remapRecordsForTransfer(fromHives, { ...context, stamp: true });

    await db.putBatch(hives.map((value) => ({ store: 'hives', value })));

    return { plan, hives };
}
