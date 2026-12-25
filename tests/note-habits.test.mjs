import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PRESET_NOTES, toggleNote, hasNote, topNotes, buildNoteChips } from '../src/analytics/note-habits.js';

test('الضغط يضيف الصياغة والضغط الثاني يلغيها', () => {
    const a = toggleNote('', 'تمت التغذية بمحلول.');
    assert.equal(a, 'تمت التغذية بمحلول.');
    const b = toggleNote(a, 'الخلية سليمة.');
    assert.equal(b, 'تمت التغذية بمحلول. الخلية سليمة.');
    assert.ok(hasNote(b, 'الخلية سليمة.'));
    assert.equal(toggleNote(b, 'تمت التغذية بمحلول.'), 'الخلية سليمة.');
    assert.equal(toggleNote(toggleNote(b, 'الخلية سليمة.'), 'تمت التغذية بمحلول.'), '');
});

test('لا يضرّ ما كتبتَه بيدك حول الصياغة الجاهزة', () => {
    const t = toggleNote('مررتُ على الخلية بسرعة.', 'ظهرت بيوت ملكية.');
    assert.equal(t, 'مررتُ على الخلية بسرعة. ظهرت بيوت ملكية.');
    assert.equal(toggleNote(t, 'ظهرت بيوت ملكية.'), 'مررتُ على الخلية بسرعة.');
});

test('الصياغات الجاهزة تحوي الكلمات التي تقرؤها الأتمتة', () => {
    const byLabel = (k) => PRESET_NOTES.find((p) => p.label.includes(k)).text;
    assert.ok(byLabel('تغذية').includes('تغذية') && byLabel('تغذية').includes('محلول'));
    assert.ok(byLabel('عجينة').includes('تغذية') && byLabel('عجينة').includes('عجينة'));
    assert.ok(byLabel('فاروا').includes('فاروا'));
    assert.ok(byLabel('العلاج').includes('علاج'));
    assert.ok(byLabel('بيوت').includes('بيوت ملكية'));
    assert.ok(byLabel('شرسة').includes('شرس'));
    // «سليمة» و«ملكة نشيطة» لا تحوي أي كلمة تُشغّل قاعدة بالخطأ
    for (const k of ['سليمة', 'ملكة نشيطة', 'عاسلة', 'عسل ناضج']) {
        const t = byLabel(k);
        for (const w of ['فاروا', 'علاج', 'شرائط', 'تغذية', 'محلول', 'عجينة', 'تطريد', 'بيوت ملكية', 'شرس', 'مرض', 'تكلس', 'هجوم']) assert.ok(!t.includes(w), `${k} تحوي ${w}`);
    }
});

test('يتعلم أكثر ملاحظاتك تكراراً ويتجاهل الأتمتة والطويل والجاهز', () => {
    const rec = (notes, date, source) => ({ notes, date, source });
    const records = [
        rec('طائفة هادئة جداً', '2026-10-01'), rec('طائفة هادئة جداً', '2026-10-08'), rec('طائفة   هادئة جداً', '2026-10-15'),
        rec('أضفت عاسلة ثانية', '2026-10-02'), rec('أضفت عاسلة ثانية', '2026-10-09'),
        rec('مرة واحدة فقط', '2026-10-03'),
        rec('الخلية سليمة.', '2026-10-04'), rec('الخلية سليمة.', '2026-10-05'),            // مطابقة لجاهز
        rec('x'.repeat(90), '2026-10-06'), rec('x'.repeat(90), '2026-10-07'),              // طويلة
        rec('تم إضافة إطار', '2026-10-06', 'automation'), rec('تم إضافة إطار', '2026-10-07', 'automation')
    ];
    const top = topNotes(records);
    assert.deepEqual(top.map((t) => t.text), ['طائفة هادئة جداً', 'أضفت عاسلة ثانية']);
    assert.equal(top[0].count, 3);
    assert.ok(top[0].label.startsWith('⭐'));
    const all = buildNoteChips(records, { limit: 5 });
    assert.equal(all.length, 5);
    assert.equal(all[0].text, 'طائفة هادئة جداً');           // المتعلَّم أولاً
});
