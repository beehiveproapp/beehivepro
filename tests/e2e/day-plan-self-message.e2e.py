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
    nav = lambda t: (pg.locator('.mobile-nav-item, nav button').filter(has_text=t).first.click(), pg.wait_for_timeout(500))
    def latest(hid):
        return pg.evaluate('''(hid) => new Promise(res => indexedDB.databases().then(async dbs => { let out = null;
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { const l = all.result.filter(r => r.hiveId === hid).sort((a,b)=>a.recordId-b.recordId); out = l[l.length-1] || null; db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''', hid)
    def save(h, frames, msg='', notes=''):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(500); pg.fill('#frames', str(frames))
        if notes: pg.fill('#notes', notes)
        if msg: pg.fill('#next-note', msg)
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
    nav('الخلايا')
    # ===== رسالة لنفسي =====
    save(1, 6, msg='افحص الملكة وعدّ الحضنة')
    check('الرسالة حُفظت مع الفحص', latest(1)['nextNote'] == 'افحص الملكة وعدّ الحضنة')
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(800)
    check('كتابة رقم الخلية تُظهر رسالتك لنفسك', 'افحص الملكة' in pg.inner_text('#next-note-callout'))
    pg.screenshot(path='/tmp/shots/95-next-note-callout.png')
    check('وحقل الرسالة الجديد فارغ (الرسالة القديمة لا تنتقل)', pg.input_value('#next-note') == '')
    pg.fill('#frames', '6'); pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
    check('بعد فحص جديد بلا رسالة: تُستهلك الرسالة', not latest(1).get('nextNote'))
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(800)
    check('ولا تظهر مجدداً', pg.inner_text('#next-note-callout').strip() == '')
    pg.fill('#hive-id', '')
    save(2, 6, msg='ضع إطار شمع أساس')
    check('شارة 📌 في بطاقة الخلية', 'ضع إطار شمع أساس' in pg.inner_text('.next-note-badge'))
    # الإجراء السريع (جولة بإجراء) لا يستهلك الرسالة
    pg.locator('#quick-actions-btn').scroll_into_view_if_needed(); pg.locator('#quick-actions-btn').click(); pg.wait_for_timeout(300)
    pg.locator('[data-action="start-action-round"]').click(); pg.wait_for_timeout(400)
    pg.locator('.round-action-btn', has_text='+شمع اساس').click(); pg.wait_for_timeout(300)
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(200)      # الخلية 1 تخطي
    pg.locator('[data-r="apply"]').click(); pg.wait_for_timeout(1000)     # الخلية 2
    check('إجراء سريع على الخلية 2 لا يستهلك رسالتها', latest(2).get('nextNote') == 'ضع إطار شمع أساس' and latest(2)['frames'] == 7)
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(400)
    # جولة الفحص: لافتة + كتابة رسالة جديدة
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(500)
    check('جولة الفحص: الخلية 1 بلا لافتة', pg.locator('.round-msg').count() == 0)
    pg.locator('[data-r="next"]').click(); pg.wait_for_timeout(200); pg.fill('#round-next', 'راجع التغذية'); pg.wait_for_timeout(150)
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1000)
    check('رسالة كُتبت داخل الجولة وحُفظت', latest(1).get('nextNote') == 'راجع التغذية')
    check('الخلية 2: لافتة رسالتها ظاهرة على البطاقة', 'ضع إطار شمع أساس' in pg.inner_text('.round-msg'))
    pg.screenshot(path='/tmp/shots/96-round-msg.png')
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(400)
    # نافذة التعديل تُظهر الرسالة السابقة
    pg.locator('tbody tr').filter(has=pg.locator('text="2"')).first.locator('.actions-cell button').nth(1).click(); pg.wait_for_timeout(500)
    check('نافذة التعديل تعرض الرسالة السابقة وحقلاً جديداً', 'ضع إطار شمع أساس' in pg.inner_text('#custom-modal') and pg.locator('#edit-next-note').count() == 1)
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(300)

    # ===== خطة اليوم =====
    for h, f in ((3, 6), (4, 6), (5, 6), (6, 6)):
        save(h, f, notes='ظهرت بيوت ملكية.' if h == 6 else '')
    # نصنع أوضاعاً: 1 غائبة 60 يوماً بلا رسالة، 2 قبل 20 يوماً (رسالتها باقية)، 3 بلا ملكة قبل 8 أيام، 4 أمس، 5 قبل 9 أيام، 6 قبل 10 أيام (بيوت ملكية)
    pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => {
        for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
            if (!db.objectStoreNames.contains('hives')) { db.close(); return ok(); }
            const tx = db.transaction('hives', 'readwrite'); const st = tx.objectStore('hives'); const g = st.getAll();
            g.onsuccess = () => { const days = {1: 60, 2: 20, 3: 8, 4: 1, 5: 9, 6: 10};
                for (const r of g.result) { const d = days[r.hiveId]; if (d === undefined) continue; r.date = new Date(Date.now() - d * 86400000).toISOString();
                    if (r.hiveId === 1) r.nextNote = ''; if (r.hiveId === 3) r.queenStatus = 'بدون ملكة'; st.put(r); } };
            tx.oncomplete = () => { db.close(); ok(); }; }; });
        res(true); }))''')
    pg.reload(wait_until='networkidle')
    sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
    if sk.count() and sk.first.is_visible(): sk.first.click()
    nav('الرئيسية'); pg.wait_for_timeout(1500)
    check('زر «خطة اليوم» في الرئيسية', pg.locator('[data-action="open-day-plan"]').is_visible())
    pg.locator('[data-action="open-day-plan"]').click(); pg.wait_for_timeout(700)
    pg.locator('.plan-count', has_text='5').first.click() if False else None
    pg.locator('.plan-count', has_text='5').click(); pg.wait_for_timeout(300)
    pg.locator('.plan-count', has_text='3').count()
    # الخيارات المتاحة: 5 والكل(6). نختار 5 ثم نتحقق، ثم نقلّل عبر الكل؟ نستعمل 5.
    ids5 = pg.locator('.plan-id').all_inner_texts()
    check('خطة 5 خلايا مرتبة بأرقام الخلايا (المشي)', ids5 == sorted(ids5, key=int) and len(ids5) == 5, str(ids5))
    check('الخلية الحديثة (4، فُحصت أمس) خارج الخطة', '4' not in ids5)
    txt = pg.inner_text('.plan-list')
    check('أسباب: الغياب 60 يوماً، رسالتك، بلا ملكة، بيوت ملكية', 'لم تُفحص منذ 60 يوماً' in txt and '📌 ضع إطار شمع أساس' in txt and 'الملكة: بدون ملكة' in txt and 'ظهرت بيوت ملكية' in txt)
    check('ملخص الباقي: خلية واحدة فُحصت قبل أيام قليلة', 'الباقي' in txt and 'فُحصت قبل أيام قليلة' in txt, txt.replace('\n', ' ')[-90:])
    check('لا اتساع أفقي والزر الرئيسي داخل الشاشة', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1") and pg.locator('.round-ok').bounding_box()['y'] + pg.locator('.round-ok').bounding_box()['height'] <= 740)
    pg.screenshot(path='/tmp/shots/97-day-plan.png')
    # مشاركة الخطة
    pg.evaluate("window.__s = null; navigator.share = (d) => { window.__s = d; return Promise.resolve(); }")
    pg.locator('[data-p="share"]').click(); pg.wait_for_timeout(500)
    sh = pg.evaluate("window.__s"); st = sh['text'] if sh else ''
    check('مشاركة الخطة: نص مرتّب بالأرقام مع الأسباب', 'خطة اليوم' in st and '1) خلية 1' in st and 'لم تُفحص منذ 60 يوماً' in st, st.replace('\n', ' | ')[:100])
    # ابدأ الجولة
    pg.locator('[data-p="start"]').click(); pg.wait_for_timeout(800)
    ov = pg.inner_text('#round-overlay')
    check('الجولة على الخلايا الخمس بترتيب الأرقام وتبدأ بالخلية 1', 'الخلية 1 من 5' in ov and pg.locator('.round-id').inner_text() == '1', ov.replace('\n', ' ')[:60])
    check('بطاقة الجولة تشرح «لماذا اليوم»', 'لماذا اليوم' in ov and '60 يوماً' in ov)
    pg.screenshot(path='/tmp/shots/98-plan-round.png')
    check('لا اتساع أفقي في الجولة', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(300)
    check('الخلية 2 تعرض رسالتها ولا تكرر 📌 ضمن «لماذا»', 'ضع إطار شمع أساس' in pg.inner_text('.round-msg') and '📌' not in pg.inner_text('.round-why'))
    # التراجع داخل جولة الخطة يُبقيها على خلاياها الخمس فقط
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(300)           # الخلية 3
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1000)          # حفظ 3 → الخلية 5
    pg.locator('[data-r="undo"]').click(); pg.wait_for_timeout(1300)
    ov2 = pg.inner_text('#round-overlay')
    check('بعد التراجع تبقى الجولة على خلايا الخطة (3 من 5) لا على كل الخلايا', 'الخلية 3 من 5' in ov2, ov2.replace('\n', ' ')[:50])
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
