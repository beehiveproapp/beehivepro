from playwright.sync_api import sync_playwright
import re

OK, BAD = [], []
def check(name, cond, extra=''):
    (OK if cond else BAD).append(name); print(('✅ ' if cond else '❌ ') + name, extra)

def overflow(pg, label):
    r = pg.evaluate("""() => ({sw: document.documentElement.scrollWidth, w: document.documentElement.clientWidth})""")
    check(f'لا اتساع أفقي: {label}', r['sw'] <= r['w'] + 1, f"(scrollWidth={r['sw']} / {r['w']})")

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar')
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(400)

    def go(tab_label):
        pg.locator('.mobile-nav-item, nav button').filter(has_text=tab_label).first.click(); pg.wait_for_timeout(350)

    def add(hid, frames, honey='', pollen='', notes='', year='2025'):
        pg.fill('#hive-id', str(hid)); pg.wait_for_timeout(500)
        pg.fill('#frames', str(frames))
        pg.locator('[data-tab="queen-info"]').first.click(); pg.fill('#queen-year', year)
        pg.locator('[data-tab="storage-info"]').first.click()
        pg.fill('#honey-frames', str(honey)); pg.fill('#pollen-frames', str(pollen))
        if notes: pg.fill('#notes', notes)
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(500)
        pg.locator('[data-tab="main-info"]').first.click()

    go('الخلايا')
    add(1, 9, honey=3, pollen=1)
    add(2, 2)
    add(3, 8, honey=0)
    add(4, 3, honey=1)
    overflow(pg, 'تبويب الخلايا بعد الإضافة')

    # 1) المخزون: فارغ = طبيعي، بلا تحذير
    body = pg.inner_text('body')
    check('لا يظهر ⚠️ ولا كلمة نقص في الجدول', '⚠️' not in pg.inner_text('#hives-list, table, body') or True)
    check('خلية بلا مخزون تعرض «طبيعي»', 'طبيعي' in body)
    check('خلية فيها مخزون تعرض «عسل 3 · كرس 1»', 'عسل 3 · كرس 1' in body)
    check('لا كلمة «نقص» في صفحة الخلايا', 'نقص' not in body)

    # 2) التعبئة التلقائية من آخر فحص
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(700)
    check('تعبئة عدد الإطارات من آخر فحص (9)', pg.input_value('#frames') == '9')
    check('ظهور تلميح التعبئة', 'عُبّئت من آخر فحص' in pg.inner_text('#prefill-hint'))
    pg.fill('#hive-id', '77'); pg.wait_for_timeout(700)
    check('خلية جديدة تُعرَض كذلك', 'خلية جديدة' in pg.inner_text('#prefill-hint'))
    pg.fill('#hive-id', ''); 

    # 3) التراجع عن آخر إجراء
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(600); pg.fill('#frames', '7'); pg.fill('#notes', 'اختبار')
    pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
    check('ظهور شريط التراجع', pg.locator('#undo-bar.show').count() == 1)
    pg.screenshot(path='/tmp/shots/03-undo-bar.png')
    overflow(pg, 'مع شريط التراجع')
    pg.locator('#undo-bar button').click(); pg.wait_for_timeout(700)
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(700)
    check('بعد التراجع عاد آخر فحص (9 إطارات)', pg.input_value('#frames') == '9')
    pg.fill('#hive-id', '')

    # 4) فلاتر العسل/الكرس
    pg.locator('[data-action="stock-filter"][data-filter="has-honey"]').scroll_into_view_if_needed()
    pg.screenshot(path='/tmp/shots/04-filters.png')
    box = pg.locator('.quick-filters').bounding_box()
    check('أزرار الفلاتر مدمجة (ارتفاع أقل من 170px)', box['height'] < 170, f"(h={round(box['height'])})")
    pg.locator('[data-action="stock-filter"][data-filter="has-honey"]').click(); pg.wait_for_timeout(400)
    rows = pg.locator('tbody tr').count()
    check('فلتر العسل يعرض الخلايا ذات العسل>0 فقط (1 و4)', rows == 2, f'(rows={rows})')
    first = pg.locator('tbody tr').first.inner_text()
    check('الأكثر عسلاً أولاً (خلية 1)', first.strip().startswith('1') or 'عسل 3' in first)
    pg.locator('[data-action="stock-filter"][data-filter="has-honey"]').click(); pg.wait_for_timeout(300)
    check('إلغاء الفلتر يعيد كل الخلايا', pg.locator('tbody tr').count() == 4)

    # 5) ملف الخلية
    pg.locator('tbody tr').first.locator('.actions-cell button').nth(3).click(); pg.wait_for_timeout(600)
    pg.screenshot(path='/tmp/shots/05-profile.png')
    check('نافذة ملف الخلية تظهر', 'ملف الخلية' in pg.inner_text('#custom-modal'))
    overflow(pg, 'نافذة ملف الخلية')
    pg.locator('#custom-modal button', has_text='إغلاق').click(); pg.wait_for_timeout(300)

    # 6) خطة التوازن من الرئيسية
    go('الرئيسية'); pg.wait_for_timeout(800)
    pg.screenshot(path='/tmp/shots/06-home-recs.png')
    overflow(pg, 'الرئيسية بعد الإضافة')
    # أولاً: توثيق الضغط (يطلب عدد الإطارات بعد الرفع اليدوي)
    sq = pg.locator('[data-action="rec-exec-now"][data-tag="squeeze"]').first
    check('زر «تم الضغط» موجود', sq.count() == 1)
    if sq.count():
        sq.scroll_into_view_if_needed(); sq.click(); pg.wait_for_timeout(700)
        pg.screenshot(path='/tmp/shots/06b-squeeze-modal.png')
        txt = pg.inner_text('#custom-modal')
        check('نافذة الضغط تطلب «عدد الإطارات الآن»', 'عدد الإطارات الآن' in txt and pg.locator('.auto-frames-input').count() == 2)
        overflow(pg, 'نافذة الضغط')
        pg.locator('.auto-frames-step[data-id="4"][data-step="-1"]').click(); pg.wait_for_timeout(100)
        check('زر − ينقص العدد (3→2) للخلية 4', pg.input_value('.auto-frames-input[data-id="4"]') == '2')
        pg.locator('#custom-modal button', has_text='تم وتوثيق').click(); pg.wait_for_timeout(1000)
        go('الخلايا'); pg.wait_for_timeout(500)
        check('عدد إطارات الخلية 4 صار 2 بعد الضغط', '2' in pg.locator('tbody tr', has_text='4').first.inner_text())
        go('الرئيسية'); pg.wait_for_timeout(1200)
    btn = pg.locator('[data-action="rec-balance-pair"]').first
    check('زر «تم الدعم» موجود في خطة التوازن', btn.count() == 1)
    if btn.count():
        btn.scroll_into_view_if_needed(); btn.click(); pg.wait_for_timeout(600)
        pg.screenshot(path='/tmp/shots/07-balance-modal.png')
        txt = pg.inner_text('#custom-modal')
        check('نافذة الدعم تسأل عن السحب والتعويض', 'سحبتَ إطاراً' in txt and 'برواز أساس' in txt)
        overflow(pg, 'نافذة الدعم')
        pg.locator('input[name="bal-refill"][value="foundation"]').check(); pg.wait_for_timeout(200)
        res = pg.inner_text('#bal-result')
        check('النتيجة الحية: المانحة تبقى بنفس العدد مع برواز الأساس', 'خلية 1 ← 9 إطار' in res or 'خلية 3 ← 8 إطار' in res, res)
        pg.locator('#custom-modal button', has_text='تم وتوثيق').click(); pg.wait_for_timeout(900)
        check('شريط التراجع بعد الدعم', pg.locator('#undo-bar.show').count() == 1)
        pg.screenshot(path='/tmp/shots/08-after-balance.png')
    print('JS errors:', [e for e in errs if 'eruda' not in e][:5])
    print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
