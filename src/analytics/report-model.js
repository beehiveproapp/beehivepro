// محتوى التقرير المصوّر: ملخص، ثم جداول، ثم خلاصة بكلام سهل.
export function reportModel({ latestHives, progress, weak = 3, strong = 7 }) {
    const total = latestHives.length;
    const pct = (n) => (total ? Math.round((n / total) * 100) : 0);
    const nStrong = latestHives.filter((h) => h.frames >= strong).length;
    const nWeak = latestHives.filter((h) => h.frames <= weak && h.frames < strong).length;
    const mid = total - nStrong - nWeak;
    const byFrames = (list) => [...new Set(list.map((h) => h.frames))].sort((a, b) => b - a)
        .map((f) => [String(f), list.filter((h) => h.frames === f).map((h) => h.hiveId).sort((a, b) => a - b).join('، ')]);
    const noQueen = latestHives.filter((h) => h.queenStatus && h.queenStatus !== 'ملكة').map((h) => h.hiveId).sort((a, b) => a - b);
    const tables = [{
        title: 'حال المنحل', note: 'القوة هنا بعدد الإطارات في الخلية.',
        head: ['الحالة', 'العدد', 'النسبة', 'معناها'], widths: [0.24, 0.16, 0.18, 0.42],
        rows: [['🟢 قوية', nStrong, `${pct(nStrong)}%`, `${strong} إطارات فأكثر`],
            ['🟡 متوسطة', mid, `${pct(mid)}%`, 'بين القوية والضعيفة'],
            ['🔴 ضعيفة', nWeak, `${pct(nWeak)}%`, `${weak} إطارات فأقل`]]
    }];
    const hiveTable = (title, note, list) => list.length && tables.push({ title, note, head: ['الإطارات', 'أرقام الخلايا'], widths: [0.2, 0.8], rows: byFrames(list) });
    hiveTable('🏆 الخلايا القوية', 'أفضل خلايا المنحل الآن.', latestHives.filter((h) => h.frames >= strong));
    hiveTable('🔻 الخلايا الضعيفة', 'ابدأ بها في زيارتك القادمة.', latestHives.filter((h) => h.frames <= weak && h.frames < strong));
    if (progress?.queenless?.length) tables.push({ title: '👑 خلايا بلا ملكة', note: 'المدة من تاريخ تسجيل الحالة أو التاريخ الذي حددته.', head: ['الخلية', 'الحالة', 'منذ تاريخ', 'المدة'], widths: [0.14, 0.24, 0.42, 0.2], rows: progress.queenless.map((q) => [q.hiveId, q.status, q.date, q.length]) });
    else if (noQueen.length) tables.push({ title: 'تحتاج متابعة', note: '«الملكة»: تحتاج ملكة أو متابعة.', head: ['السبب', 'أرقام الخلايا'], widths: [0.28, 0.72], rows: [['👑 الملكة', noQueen.join('، ')]] });

    const summary = [];
    const oldest = progress?.ages?.filter((g) => g.days !== null).at(-1);
    if (oldest) summary.push(`أقدم فحص في المنحل: ${oldest.label}.`);
    summary.push(nWeak ? `الخلايا الضعيفة ${nWeak} من ${total} (${pct(nWeak)}%) وتحتاج اهتمامك.` : 'لا توجد خلايا ضعيفة.');
    const avg = total ? Math.round((latestHives.reduce((s, h) => s + h.frames, 0) / total) * 10) / 10 : 0;
    return { total, avg, tables, summary };
}
