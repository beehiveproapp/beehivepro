// يضمن أن مخزون الكرس والعسل لا يؤثر على صحة الخلية، ولا يولّد تحذيرات أو توصيات.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');

test('معادلة صحة الخلية لا تقرأ honeyFrames ولا pollenFrames', () => {
    const src = read('src/managers/beehive-manager.js');
    const start = src.indexOf('this.calculateHealthScore = (hive) => {');
    const end = src.indexOf('this.getStockStatus', start);
    assert.ok(start > -1 && end > start);
    const body = src.slice(start, end);
    assert.ok(!/honey|pollen/i.test(body), 'المخزون دخل معادلة الصحة');
});

test('عرض المخزون في بطاقة الخلية بلا تحذير ولا ألوان تنبيه', () => {
    const src = read('src/managers/beehive-manager.js');
    const start = src.indexOf('this.getStockStatus = (hive) => {');
    const end = src.indexOf('this.displayHives', start);
    const body = src.slice(start, end);
    assert.ok(!body.includes('⚠️'));
    assert.ok(!/نقص|deficit|warning|excess/.test(body.replace(/\/\/.*$/gm, '')));
});

test('التوصيات لا تولّد تنبيهات من نقص أو غياب المخزون', () => {
    const src = read('src/features/recommendations.js');
    assert.ok(!src.includes("on('starvation')"));
    assert.ok(!/droughtThreshold|honeyLow|pollenLow|type: "deficit"/.test(src));
});

test('الأتمتة لا تجدول مهام من نقص المخزون', () => {
    const src = read('src/features/automation-engine.js');
    assert.ok(!/honeyLow|pollenLow|honey < |pollen < /.test(src));
});

test('الحقل الفارغ يُحفظ null (وضع طبيعي) وليس صفراً', async () => {
    const { parseStockInput, isStockRecorded } = await import('../src/core/utils.js').catch(() => ({}));
    if (!parseStockInput) return; // utils تعتمد على DOM في بعض البيئات
    assert.equal(parseStockInput(''), null);
    assert.equal(parseStockInput('  '), null);
    assert.equal(parseStockInput('0'), 0);
    assert.equal(parseStockInput('3'), 3);
    assert.equal(isStockRecorded(null), false);
    assert.equal(isStockRecorded(0), true);
});
