import {
    findConflicts,
    planTransfer,
    remapRecordsForTransfer,
    collectHiveMoves,
    executeTransfer
} from '../src/analytics/hive-moves.js';

let failures = 0;
function check(label, actual, expected) {
    const pass = JSON.stringify(actual) === JSON.stringify(expected);
    if (!pass) {
        failures++;
        console.error(`❌ ${label}\n   متوقع: ${JSON.stringify(expected)}\n   فعلي:  ${JSON.stringify(actual)}`);
    } else {
        console.log(`✅ ${label}`);
    }
}
async function checkRejects(label, promiseFactory) {
    try {
        await promiseFactory();
        failures++;
        console.error(`❌ ${label} — كان يجب أن يُرفض`);
    } catch {
        console.log(`✅ ${label}`);
    }
}

// قاعدة بيانات وهمية في الذاكرة بنفس واجهة DBHelper المستخدمة في executeTransfer.
// putBatch ذرّية: تُطبَّق كلها على نسخة ثم تُستبدل، أو لا يتغير شيء إن فشلت.
function makeFakeDb(initial, { failPutBatch = false } = {}) {
    const stores = {
        hives: new Map((initial.hives || []).map((r) => [r.recordId, structuredClone(r)]))
    };
    const keyOf = { hives: 'recordId' };
    return {
        stores,
        async getAll(store, indexName, query) {
            const all = Array.from(stores[store].values());
            if (!indexName) return structuredClone(all);
            return structuredClone(all.filter((r) => r[indexName] === query));
        },
        async putBatch(entries) {
            if (failPutBatch) throw new Error('فشل المعاملة');
            const draft = { hives: new Map(stores.hives) };
            for (const { store, value } of entries) draft[store].set(value[keyOf[store]], structuredClone(value));
            stores.hives = draft.hives;
        }
    };
}

let nextRecordId = 1;
const hiveRec = (siteId, hiveId, date, frames = 5) => ({ recordId: nextRecordId++, siteId, hiveId, date, frames, queenStatus: 'ملكة' });
const siteA = { id: 'site_A', name: 'مراعي تهامة' };
const siteB = { id: 'site_B', name: 'وادي دوعن' };
const siteC = { id: 'site_C', name: 'وصاب' };
const NOW = new Date('2026-09-28T10:00:00.000Z');

// --- 1) كشف التعارض ---
check('findConflicts: الأرقام المشتركة فقط، مرتبة وفريدة', findConflicts([7, 1, 3, 3], [3, 7, 20]), [3, 7]);
check('findConflicts: لا تعارض', findConflicts([1, 2], [14, 15]), []);

// --- 2) الخطة ---
const cleanPlan = planTransfer({ selectedIds: [1, 2], sourceIds: [1, 2, 3], targetIds: [14, 15] });
check('خطة بلا تعارض: الأرقام تبقى كما هي', cleanPlan.moves, [{ fromId: 1, toId: 1 }, { fromId: 2, toId: 2 }]);

const skipPlan = planTransfer({ selectedIds: [1, 2], sourceIds: [1, 2, 3], targetIds: [1, 15] });
check('تعارض + skip: المتعارضة تُتخطى ولا تُنقل', [skipPlan.moves, skipPlan.skipped], [[{ fromId: 2, toId: 2 }], [1]]);

const renumberPlan = planTransfer({ selectedIds: [1, 15], sourceIds: [1, 15], targetIds: [1, 2, 14], conflictStrategy: 'renumber' });
check('تعارض + renumber: رقم جديد = أكبر مستخدم + 1 بلا اصطدام بالمنقولة معها',
    renumberPlan.moves, [{ fromId: 1, toId: 16 }, { fromId: 15, toId: 15 }]);
check('renumber: قائمة المُعاد ترقيمها', renumberPlan.renumbered, [{ fromId: 1, toId: 16 }]);

const multi = planTransfer({ selectedIds: [3, 1], sourceIds: [1, 3], targetIds: [1, 3], conflictStrategy: 'renumber' });
check('عدة متعارضات تأخذ أرقاماً متتالية مرتبة', multi.moves, [{ fromId: 1, toId: 4 }, { fromId: 3, toId: 5 }]);

const missingPlan = planTransfer({ selectedIds: [1, 99], sourceIds: [1], targetIds: [] });
check('رقم مختار بلا سجلات في المصدر → missing ولا يُنقل', [missingPlan.moves.length, missingPlan.missing], [1, [99]]);
check('استراتيجية غير معروفة تعود إلى skip الآمنة',
    planTransfer({ selectedIds: [1], sourceIds: [1], targetIds: [1], conflictStrategy: 'overwrite' }).strategy, 'skip');

// --- 3) إعادة ربط السجلات ---
const originals = [
    hiveRec('site_A', 1, '2026-01-01'),
    hiveRec('site_A', 1, '2026-02-01'),
    hiveRec('site_A', 3, '2026-02-01'),
    hiveRec('site_X', 1, '2026-02-01')
];
const frozen = JSON.stringify(originals);
const remapped = remapRecordsForTransfer(originals, { fromSite: siteA, toSite: siteB, moves: [{ fromId: 1, toId: 1 }], at: NOW.toISOString() });
check('يُنقل فقط سجلات الخلية المختارة من موقعها الأصلي', remapped.length, 2);
check('siteId الجديد وبقاء recordId', [remapped[0].siteId, remapped[0].recordId === originals[0].recordId], ['site_B', true]);
check('المدخلات الأصلية لا تتغير (immutability)', JSON.stringify(originals), frozen);
check('يُختم كل سجل منقول بنقلة واحدة', remapped.map((r) => r.moves.length), [1, 1]);

// --- 4) سجل التنقلات ---
const m1 = { at: '2026-03-01T00:00:00.000Z', fromSiteId: 'a', toSiteId: 'b', fromHiveId: 1, toHiveId: 1 };
const m2 = { at: '2026-06-01T00:00:00.000Z', fromSiteId: 'b', toSiteId: 'c', fromHiveId: 1, toHiveId: 1 };
check('collectHiveMoves: اتحاد + إزالة تكرار + ترتيب زمني',
    collectHiveMoves([{ moves: [m2] }, { moves: [m1, m2] }, {}, { moves: [m1] }]).map((m) => m.at),
    [m1.at, m2.at]);

// --- 5) التنفيذ الكامل على قاعدة وهمية ---
function scenario() {
    nextRecordId = 1;
    return {
        hives: [
            hiveRec('site_A', 1, '2026-01-05'), hiveRec('site_A', 1, '2026-03-05'),
            hiveRec('site_A', 2, '2026-01-06'), hiveRec('site_A', 2, '2026-03-06'),
            hiveRec('site_A', 3, '2026-03-07'),
            hiveRec('site_B', 14, '2026-02-01'), hiveRec('site_B', 15, '2026-02-01')
        ]
    };
}
const recordsOf = (db, siteId, hiveId) => Array.from(db.stores.hives.values()).filter((r) => r.siteId === siteId && r.hiveId === hiveId);

{
    const db = makeFakeDb(scenario());
    const totalBefore = db.stores.hives.size;
    const res = await executeTransfer({ db, fromSite: siteA, toSite: siteB, selectedIds: [1, 2], now: NOW });
    check('نقل ناجح: خليتان', res.plan.moves.length, 2);
    check('لا سجلات مكررة ولا مفقودة (العدد الكلي ثابت)', db.stores.hives.size, totalBefore);
    check('التاريخ الكامل انتقل مع الخلية 1 (سجلان)', recordsOf(db, 'site_B', 1).length, 2);
    check('الموقع القديم لم يعد يحتوي الخليتين، وبقيت الخلية 3', 
        [recordsOf(db, 'site_A', 1).length, recordsOf(db, 'site_A', 2).length, recordsOf(db, 'site_A', 3).length], [0, 0, 1]);
    check('خلايا الموقع الهدف الأصلية لم تُمس', [recordsOf(db, 'site_B', 14).length, recordsOf(db, 'site_B', 15).length], [1, 1]);
    check('النقلة مسجلة بالأسماء والوقت',
        collectHiveMoves(recordsOf(db, 'site_B', 1)).map((m) => [m.fromSiteName, m.toSiteName, m.at]),
        [['مراعي تهامة', 'وادي دوعن', NOW.toISOString()]]);

    // نقلة ثانية (B → C) بعد أن أُضيف فحص جديد للخلية 1 لا يحمل سجل التنقلات
    const later = new Date('2026-10-05T08:00:00.000Z');
    db.stores.hives.set(100, { recordId: 100, siteId: 'site_B', hiveId: 1, date: '2026-09-30', frames: 6, queenStatus: 'ملكة' });
    await executeTransfer({ db, fromSite: siteB, toSite: siteC, selectedIds: [1], now: later });
    const trail = collectHiveMoves(recordsOf(db, 'site_C', 1));
    check('نقلتان متراكمتان حتى مع سجل جديد لا يحمل النقلة الأولى', trail.map((m) => m.toSiteName), ['وادي دوعن', 'وصاب']);
    check('كل سجلات الخلية 1 (3 سجلات) وصلت إلى الموقع الثالث', recordsOf(db, 'site_C', 1).length, 3);
}

{
    const data = scenario();
    data.hives.push(hiveRec('site_B', 1, '2026-02-01')); // خلية مختلفة تحمل الرقم 1 في الموقع الهدف
    const db = makeFakeDb(data);
    const res = await executeTransfer({ db, fromSite: siteA, toSite: siteB, selectedIds: [1, 2], now: NOW });
    check('تعارض (skip افتراضي): تُنقل الخلية 2 فقط وتبقى الخلية 1 مكانها',
        [res.plan.moves.length, res.plan.skipped, recordsOf(db, 'site_A', 1).length], [1, [1], 2]);
    check('خلية الهدف رقم 1 لم يُدمج معها تاريخ غريب', recordsOf(db, 'site_B', 1).length, 1);
}

{
    const data = scenario();
    data.hives.push(hiveRec('site_B', 1, '2026-02-01'));
    const db = makeFakeDb(data);
    const res = await executeTransfer({ db, fromSite: siteA, toSite: siteB, selectedIds: [1], conflictStrategy: 'renumber', now: NOW });
    check('تعارض + renumber: الخلية 1 صارت 16 في الموقع الهدف', res.plan.renumbered, [{ fromId: 1, toId: 16 }]);
    check('تاريخها الكامل (سجلان) تحت الرقم الجديد', recordsOf(db, 'site_B', 16).length, 2);
    check('الخلية الأصلية رقم 1 في الهدف بقيت بسجل واحد', recordsOf(db, 'site_B', 1).length, 1);
    check('النقلة تسجّل الرقم القديم والجديد', 
        collectHiveMoves(recordsOf(db, 'site_B', 16)).map((m) => [m.fromHiveId, m.toHiveId]), [[1, 16]]);
}

{
    const db = makeFakeDb(scenario());
    const res = await executeTransfer({ db, fromSite: siteA, toSite: siteB, selectedIds: [99], now: NOW });
    check('لا خلايا صالحة → لا كتابة', [res.hives.length, res.plan.missing], [0, [99]]);
}

{
    const db = makeFakeDb(scenario());
    const before = JSON.stringify(Array.from(db.stores.hives.values()));
    await checkRejects('الموقع المصدر = الهدف يُرفض', () => executeTransfer({ db, fromSite: siteA, toSite: siteA, selectedIds: [1], now: NOW }));
    check('الرفض لا يغيّر شيئاً', JSON.stringify(Array.from(db.stores.hives.values())), before);
}

{
    const db = makeFakeDb(scenario(), { failPutBatch: true });
    const before = JSON.stringify(Array.from(db.stores.hives.values()));
    await checkRejects('فشل الكتابة يرفض العملية', () => executeTransfer({ db, fromSite: siteA, toSite: siteB, selectedIds: [1, 2], now: NOW }));
    check('فشل المعاملة → لا نقل نصفي (البيانات كما هي)', JSON.stringify(Array.from(db.stores.hives.values())), before);
}

console.log(failures === 0 ? '\n🎉 كل الاختبارات نجحت' : `\n💥 عدد الاختبارات الفاشلة: ${failures}`);
process.exit(failures === 0 ? 0 : 1);
