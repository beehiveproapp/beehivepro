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
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(600)
    def db(store):
        return pg.evaluate('''(store) => new Promise(res => indexedDB.databases().then(async dbs => { let out = [];
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains(store)) { const all = db.transaction(store).objectStore(store).getAll(); all.onsuccess = () => { out = all.result; db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''', store)
    chip = lambda t: pg.locator('#note-chips .note-chip', has_text=t)
    def open_panel():
        if not pg.locator('#note-chips .note-panel').count(): pg.locator('#note-chips .note-toggle').click(); pg.wait_for_timeout(200)
    check('القائمة مخفية قبل الضغط', pg.locator('#note-chips .note-chip').count() == 0)
    open_panel()
    n = pg.locator('#note-chips .note-chip').count()
    check('أزرار الملاحظات تظهر تحت حقل الملاحظة في الاستمارة', n >= 10, f'(n={n})')
    chip('تغذية').first.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/shots/50-form-chips.png')
    check('لا اتساع أفقي مع الأزرار', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    # تبديل
    chip('تغذية').click(); pg.wait_for_timeout(150)
    check('ضغطة تكتب الصياغة الجاهزة وتفعّل الزر', pg.input_value('#notes') == 'تمت التغذية بمحلول.' and 'active' in (chip('تغذية').get_attribute('class') or ''))
    chip('سليمة').click(); pg.wait_for_timeout(150)
    check('ضغطتان تجمعان صياغتين', pg.input_value('#notes') == 'تمت التغذية بمحلول. الخلية سليمة.')
    chip('سليمة').click(); pg.wait_for_timeout(150)
    check('الضغط الثاني على نفس الزر يلغي صياغته فقط', pg.input_value('#notes') == 'تمت التغذية بمحلول.')
    # كتابة يدوية تُحدّث حالة الأزرار
    pg.fill('#notes', 'الطائفة شرسة.'); pg.wait_for_timeout(150)
    check('الكتابة اليدوية بالصياغة نفسها تُفعّل الزر', 'active' in (chip('شرسة').get_attribute('class') or ''))
    pg.fill('#notes', ''); pg.wait_for_timeout(150)
    # حفظ فحص بزر التغذية → الأتمتة تُنشئ مهمة تغذية
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(400); pg.fill('#frames', '6')
    open_panel(); chip('تغذية').click()
    pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(1500)
    tasks = [t['text'] for t in db('tasks')]
    check('زر «تغذية» شغّل أتمتة التغذية (مهمة جديدة)', any('تغذية' in t for t in tasks), str([t[:40] for t in tasks][:2]))
    check('بعد الحفظ تفرّغ الحقل وتعود الأزرار غير مفعّلة', pg.input_value('#notes') == '' and pg.locator('#note-chips .note-chip.active').count() == 0)
    # التعلّم: ملاحظة تتكرر مرتين تصير زراً
    for i in range(2):
        pg.fill('#hive-id', '2'); pg.wait_for_timeout(400); pg.fill('#frames', '6'); pg.fill('#notes', 'طائفة هادئة جداً')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(900)
    pg.wait_for_timeout(500)
    open_panel()
    first = pg.locator('#note-chips .note-chip').first.inner_text()
    check('ما كتبتَه مرتين صار أول زر', 'طائفة هادئة' in first, first)
    pg.locator('#note-chips .note-panel').screenshot(path='/tmp/shots/panel.png')
    pg.screenshot(path='/tmp/shots/51-learned-chip.png')
    # نافذة التعديل
    pg.locator('tbody tr').first.locator('.actions-cell button').nth(1).click(); pg.wait_for_timeout(600)
    check('أزرار الملاحظات في نافذة التعديل السريع', pg.locator('#edit-note-chips .note-chip').count() >= 8)
    pg.locator('#edit-note-chips .note-chip', has_text='سليمة').click(); pg.wait_for_timeout(150)
    check('الضغط في نافذة التعديل يكتب في حقلها', pg.input_value('#edit-notes') == 'الخلية سليمة.')
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(300)
    # جولة الفحص
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(700)
    rc = pg.locator('#round-overlay .note-chip').count()
    check('أزرار الملاحظات على بطاقة الجولة مباشرة (دون فتح حقل)', 0 < rc <= 8 and pg.locator('#round-note').count() == 0, f'(n={rc})')
    box = pg.locator('.round-ok').bounding_box()
    check('الزر الرئيسي ما زال داخل الشاشة مع الأزرار', box['y'] + box['height'] <= 740, f"(bottom={round(box['y'] + box['height'])})")
    pg.screenshot(path='/tmp/shots/52-round-chips.png')
    check('لا اتساع أفقي في الجولة', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    pg.locator('#round-overlay .note-chip', has_text='سليمة').click(); pg.wait_for_timeout(200)
    check('الزر يُفعَّل ويتغير شكله', pg.locator('#round-overlay .note-chip.active').count() == 1)
    n0 = len(db('hives'))
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1200)
    recs = [r for r in db('hives') if r['hiveId'] == 1]
    check('الجولة حفظت الخلية 1 بالملاحظة «الخلية سليمة.»', recs[-1]['notes'] == 'الخلية سليمة.' and len(db('hives')) == n0 + 1, repr(recs[-1]['notes']))
    check('الخلية التالية تبدأ بلا ملاحظة مفعّلة', pg.locator('#round-overlay .note-chip.active').count() == 0 and 'الخلية 2 من 2' in pg.inner_text('#round-overlay'))
    # كتابة + زر معاً
    pg.locator('[data-r="note"]').click(); pg.wait_for_timeout(200)
    pg.fill('#round-note', 'ملاحظتي'); pg.wait_for_timeout(100)
    pg.locator('#round-overlay .note-chip', has_text='سليمة').click(); pg.wait_for_timeout(200)
    check('الكتابة والأزرار تتشاركان الحقل نفسه', pg.input_value('#round-note') == 'ملاحظتي الخلية سليمة.', pg.input_value('#round-note'))
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1200)
    recs2 = [r for r in db('hives') if r['hiveId'] == 2]
    check('حُفظت الملاحظة المركبة', recs2[-1]['notes'] == 'ملاحظتي الخلية سليمة.', repr(recs2[-1]['notes']))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
