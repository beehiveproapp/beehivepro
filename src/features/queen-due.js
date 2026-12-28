// موعد مهمة الملكة: من تاريخ الفقدان اليدوي، وما فات موعده يصبح مستحقاً اليوم.
const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function queenDueDate(lostDate, days, now = new Date()) {
    const due = lostDate ? new Date(`${lostDate}T00:00:00`) : new Date(now);
    due.setDate(due.getDate() + days);
    return iso(due < now ? new Date(now) : due);
}

// مراحل ما بعد فقدان الملكة. last: آخر يوم تبقى فيه المرحلة مفيدة، وبعده لا تُنشأ
// (هدم البيوت متأخراً قد يترك الخلية بلا ملكة).
export const QUEEN_STAGES = [
    { key: 'queenCells', days: 4, last: 5, category: 'هدم البيوت', text: 'هدم البيوت الملكية المختومة',
      note: 'تم هدم البيوت الملكية المختومة (توثيق آلي ⚡)' },
    { key: 'queenEmergeDay', days: 16, last: 16, category: 'خروج ملكات', text: '',
      note: 'تمت متابعة خروج الملكات (توثيق آلي ⚡)' },
    { key: 'queenLayingAfter', days: 8, after: 'queenEmergeDay', last: Infinity, category: 'تلقيح الملكة', text: 'التأكد من وضع البيض',
      note: 'تم التأكد من وضع الملكة للبيض (توثيق آلي ⚡)' }
];

export function daysSince(lostDate, now = new Date()) {
    return lostDate ? Math.round((new Date(now).setHours(0, 0, 0, 0) - new Date(`${lostDate}T00:00:00`)) / 86400000) : 0;
}
