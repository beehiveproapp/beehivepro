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
    check('بلا خلايا: البطاقة مخفية', not pg.locator('#progress-card').is_visible())
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h, f, q in ((1, 7, '2025'), (2, 6, '2025'), (3, 5, '2023'), (4, 4, '2023')):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(f))
        pg.locator('[data-tab="queen-info"]').first.click(); pg.fill('#queen-year', q)
        pg.locator('[data-tab="storage-info"]').first.click(); pg.fill('#honey-frames', '3'); pg.fill('#pollen-frames', '2')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(450); pg.locator('[data-tab="main-info"]').first.click()
    # نضيف سجلات أقدم (قبل 35 يوماً) كي تتوفر مقارنة: 1 كان 5 (نمت)، 2 كان 8 (تراجعت)، 3 كان 5 (ثبتت)، 4 بلا قديم
    pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => {
        for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
            if (!db.objectStoreNames.contains('hives')) { db.close(); return ok(); }
            const tx = db.transaction('hives', 'readwrite'); const st = tx.objectStore('hives'); const g = st.getAll();
            g.onsuccess = () => { const base = g.result[0]; const old = {1: 5, 2: 8, 3: 5};
                for (const [h, f] of Object.entries(old)) { const r = {...base}; delete r.recordId; r.hiveId = Number(h); r.frames = f; r.date = new Date(Date.now() - 35 * 86400000).toISOString(); r.notes = ''; r.queenYear = 2025; st.add(r); } };
            tx.oncomplete = () => { db.close(); ok(); }; }; });
        res(true); }))''')
    pg.reload(wait_until='networkidle')      # السجلات أُدخلت من خارج التطبيق: نعيد التحميل ليقرأها
    sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
    if sk.count() and sk.first.is_visible(): sk.first.click()
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الرئيسية').first.click(); pg.wait_for_timeout(1800)
    card = pg.inner_text('#progress-card')
    check('البطاقة ظاهرة بعد وجود خلايا', pg.locator('#progress-card').is_visible())
    check('آخر فحص ظاهر بالأيام', 'اليوم' in card, card.replace('\n', ' ')[:90])
    check('الحركة: ازدادت 1 · ثبتت 1 · تراجعت 1 (من 3 قابلة للمقارنة)', 'ازدادت 1' in card and 'ثبتت 1' in card and 'تراجعت 1' in card and 'من 3 خلايا' in card, card.replace('\n', ' ')[90:240])
    check('لا اتساع أفقي', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    pg.locator('#progress-card').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/shots/90-progress-card.png')
    # ملخص الموسم
    pg.locator('[data-action="show-season-summary"]').click(); pg.wait_for_timeout(700)
    mt = pg.inner_text('#custom-modal'); pg.screenshot(path='/tmp/shots/91-season.png')
    check('ملخص الموسم: الفحوص والأقوى والأكثر نمواً (خلية 1)', 'عدد الفحوص' in mt and 'الأقوى الآن' in mt and 'خلية 1 (+2)' in mt, mt.replace('\n', ' ')[:140])
    check('ملخص الموسم: متوسط الإطارات بحسب سنة الملكة', 'سنة الملكة' in mt)
    check('وفيه تنبيه أنها أرقام وصفية لا أحكام', 'وليست حكماً' in mt)
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(300)
    # المشاركة (نلتقط النص بدل فتح نافذة النظام)
    pg.evaluate("window.__shared = null; navigator.share = (d) => { window.__shared = d; return Promise.resolve(); }")
    pg.locator('[data-action="share-site-report"]').click(); pg.wait_for_timeout(600)
    pg.locator('[data-r="text"]').click(); pg.wait_for_timeout(300); pg.locator('[data-r="close"]').click()
    shared = pg.evaluate("window.__shared")
    txt = shared['text'] if shared else ''
    check('المشاركة تُرسل تقريراً نصياً', 'تقرير المنحل' in txt and 'الخلايا: 4' in txt, txt.replace('\n', ' | ')[:120])
    check('التقرير بلا ذكر للعسل والكرس رغم تسجيلهما', 'عسل' not in txt and 'كرس' not in txt)
    # بلا share: نسخ للحافظة
    ctx.grant_permissions(['clipboard-read', 'clipboard-write'])
    pg.evaluate("navigator.share = undefined")
    pg.locator('[data-action="share-site-report"]').click(); pg.wait_for_timeout(700)
    pg.locator('[data-r="text"]').click(); pg.wait_for_timeout(500)
    clip = pg.evaluate("navigator.clipboard.readText()")
    check('بدون مشاركة النظام: يُنسخ للحافظة مع إشعار', 'تقرير المنحل' in clip and 'تم نسخ التقرير' in pg.inner_text('#notification-container'))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
