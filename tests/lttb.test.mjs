import { lttbDownsample } from '../src/analytics/lttb.js';

const small = [{x:0,y:1},{x:1,y:2},{x:2,y:1}];
console.assert(lttbDownsample(small, 10).length === 3, 'يجب إرجاع كل النقاط عند عتبة أكبر من العدد');

const n = 1000;
const big = Array.from({length: n}, (_, i) => ({x: i, y: Math.sin(i / 30)}));
big[500] = {x: 500, y: 50};
const reduced = lttbDownsample(big, 40);
console.assert(reduced.length === 40, `توقعت 40 نقطة، حصلت على ${reduced.length}`);
console.assert(reduced[0].x === 0, 'يجب حفظ النقطة الأولى');
console.assert(reduced[reduced.length - 1].x === 999, 'يجب حفظ النقطة الأخيرة');
const hasSpike = reduced.some(p => p.y === 50);
console.assert(hasSpike, 'يجب أن تلتقط الخوارزمية القمة الشاذة عند x=500');

let sorted = true;
for (let i = 1; i < reduced.length; i++) {
    if (reduced[i].x <= reduced[i - 1].x) sorted = false;
}
console.assert(sorted, 'يجب أن تبقى النقاط مرتبة تصاعدياً بلا تكرار');

console.log('LTTB: كل الاختبارات نجحت ✅', { reducedLength: reduced.length, hasSpike, sorted });
