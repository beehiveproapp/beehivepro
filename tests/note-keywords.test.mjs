import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hasKeyword } from '../src/analytics/note-keywords.js';
import { PRESET_NOTES } from '../src/analytics/note-habits.js';

const V = ['فاروا', 'شرائط', 'علاج'];

test('الذكر الإيجابي يُشغّل القاعدة', () => {
    assert.ok(hasKeyword('رُصدت فاروا.', V));
    assert.ok(hasKeyword('تم العلاج بالشرائط.', V));
    assert.ok(hasKeyword('الخلية فيها فاروا كثيرة', V));
    assert.ok(hasKeyword('الفاروا واضحة على الحضنة', V));
});

test('النفي لا يُشغّلها', () => {
    for (const t of ['لا توجد فاروا', 'لا يوجد فاروا.', 'لم أرصد فاروا', 'بدون فاروا', 'الخلية خالية من الفاروا', 'ليس فيها فاروا', 'عدم وجود فاروا', 'ولا فاروا']) {
        assert.equal(hasKeyword(t, V), false, t);
    }
});

test('الجمل مستقلة: النفي في جملة لا يلغي إثباتاً في أخرى', () => {
    assert.ok(hasKeyword('لا توجد فاروا. ثم تم العلاج بالشرائط.', V));
    assert.equal(hasKeyword('لا توجد فاروا، الطائفة قوية.', V), false);
    assert.ok(hasKeyword('الطائفة قوية ولا مشكلة. رُصدت فاروا', V));
});

test('النافي البعيد (أكثر من ثلاث كلمات) لا يؤثر', () => {
    assert.ok(hasKeyword('لا شيء مهم أبداً هنا لكن فاروا ظاهرة', V));
});

test('كلمات متعددة المقاطع والتشكيل', () => {
    assert.ok(hasKeyword('ظهرت بيوت ملكية', ['بيوت ملكية']));
    assert.equal(hasKeyword('لا توجد بيوت ملكية', ['بيوت ملكية']), false);
    assert.ok(hasKeyword('رُصِدَتْ فَارْوَا', ['فاروا']));            // التشكيل لا يكسر المطابقة
    assert.ok(hasKeyword('تَغْذِيَة', ['تغذية']));
});

test('كل صياغات الأزرار الجاهزة التي يُراد بها تشغيل قاعدة ما زالت تُشغّلها', () => {
    const by = (k) => PRESET_NOTES.find((p) => p.label.includes(k)).text;
    assert.ok(hasKeyword(by('تغذية'), ['تغذية', 'محلول', 'عجينة']));
    assert.ok(hasKeyword(by('عجينة'), ['تغذية', 'محلول', 'عجينة']));
    assert.ok(hasKeyword(by('فاروا'), ['فاروا']));
    assert.ok(hasKeyword(by('العلاج'), ['فاروا', 'شرائط', 'علاج']));
    assert.ok(hasKeyword(by('بيوت'), ['بيوت ملكية', 'تطريد']));
    assert.ok(hasKeyword(by('شرسة'), ['شرس', 'هجوم']));
    for (const k of ['سليمة', 'ملكة نشيطة']) assert.equal(hasKeyword(by(k), ['فاروا', 'شرائط', 'علاج', 'تغذية', 'محلول', 'عجينة', 'شرس', 'هجوم', 'مرض', 'تكلس']), false);
});
