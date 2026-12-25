from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar', has_touch=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h in range(1, 5):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(5 + h))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(350)
    pg.wait_for_timeout(2500)
    def records(hid=None):
        return pg.evaluate('''(hid) => new Promise(res => indexedDB.databases().then(async dbs => { let out = [];
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { out = all.result.filter(r => hid === null || r.hiveId === hid).sort((a,b)=>a.recordId-b.recordId); db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''', hid)
    base = len(records(None))
    check('زر «جولة الفحص» ظاهر في تبويب الخلايا', pg.locator('[data-action="start-round"]').is_visible())
    pg.screenshot(path='/tmp/shots/30-round-entry.png')
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(500)
    check('شاشة الجولة تفتح على الخلية 1 من 4', pg.locator('#round-overlay').is_visible() and 'الخلية 1 من 4' in pg.inner_text('#round-overlay') and pg.locator('.round-id').inner_text() == '1')
    pg.screenshot(path='/tmp/shots/31-round-card.png')
    # قياس التخطيط على الجوال
    ok_box = pg.locator('.round-ok').bounding_box()
    check('الزر الرئيسي داخل الشاشة وبارتفاع ≥ 56px (في متناول الإبهام)', ok_box['y'] + ok_box['height'] <= 740 and ok_box['height'] >= 56, f"(y={round(ok_box['y'])}, h={round(ok_box['height'])})")
    pm = pg.locator('[data-r="plus"]').bounding_box()
    check('أزرار + و− كبيرة (≥ 56px)', pm['width'] >= 56 and pm['height'] >= 56, f"({round(pm['width'])}x{round(pm['height'])})")
    check('لا اتساع أفقي', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))

    # الخلية 1: نفس الحال = ضغطة واحدة
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(900)
    check('ضغطة واحدة حفظت الخلية 1 وانتقلت للخلية 2', 'الخلية 2 من 4' in pg.inner_text('#round-overlay'))
    r1 = records(1)
    check('سجل جديد للخلية 1 بنفس الإطارات (6)', len(r1) == 2 and r1[-1]['frames'] == 6, f"(n={len(r1)}, frames={r1[-1]['frames']})")
    # الخلية 2: تعديل الإطارات
    pg.locator('[data-r="plus"]').click(); pg.wait_for_timeout(200)
    check('تغيّر نص الزر عند التعديل', 'حفظ بالتعديل' in pg.locator('.round-ok').inner_text())
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(900)
    r2 = records(2)
    check('الخلية 2 حُفظت بعدد إطارات معدّل (8 بدل 7)', r2[-1]['frames'] == 8, f"(frames={r2[-1]['frames']})")
    # الخلية 3: تخطي
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(300)
    check('التخطي ينقل للخلية 4 دون حفظ', 'الخلية 4 من 4' in pg.inner_text('#round-overlay') and len(records(3)) == 1)
    # الخلية 4: ملاحظة
    pg.locator('[data-r="note"]').click(); pg.wait_for_timeout(200)
    pg.fill('#round-note', 'طائفة نشيطة')
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(900)
    r4 = records(4)
    check('ملاحظة الخلية 4 حُفظت', r4[-1]['notes'] == 'طائفة نشيطة', f"({r4[-1]['notes']})")
    txt = pg.inner_text('#round-overlay')
    pg.screenshot(path='/tmp/shots/32-round-summary.png')
    check('ملخص الجولة: حفظ 3 وتخطي 1 مع الزمن والمتوسط', 'حفظتَ 3 من 4' in txt and 'تخطيتَ 1' in txt and 'المتوسط' in txt, txt.replace('\n', ' ')[:90])
    check('إجمالي السجلات زاد 3 فقط', len(records(None)) == base + 3, f'({len(records(None))} من {base})')
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(400)
    check('إغلاق الملخص يعيد التطبيق', pg.locator('#round-overlay').count() == 0)
    check('لا تحذيرات مخزون ولا خطأ في الاستمارة بعد الجولة', pg.input_value('#hive-id') == '')

    # التراجع داخل الجولة
    n0 = len(records(None))
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(400)
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(900)
    check('بعد حفظ خلية يظهر زر «تراجع» داخل الجولة', pg.locator('[data-r="undo"]').count() == 1)
    pg.locator('[data-r="undo"]').click(); pg.wait_for_timeout(1000)
    check('التراجع يعيدك لنفس الخلية ويحذف السجل', 'الخلية 1 من 4' in pg.inner_text('#round-overlay') and len(records(None)) == n0, f'({len(records(None))} من {n0})')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Escape يغلق الجولة', pg.locator('#round-overlay').count() == 0)
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
