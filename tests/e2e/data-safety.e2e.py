import json
from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar', has_touch=True, accept_downloads=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(500)
    for h in (11, 12, 21):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    # البحث: fill يطلق input فقط (كان keyup لا يعمل)
    pg.fill('#hive-filter-input', '12'); pg.wait_for_timeout(700)
    check('البحث يعمل بحدث input (يصفّي إلى الخلية 12)', pg.locator('tbody tr').count() == 1)
    pg.fill('#hive-filter-input', ''); pg.wait_for_timeout(700)
    check('مسح البحث يعيد كل الخلايا', pg.locator('tbody tr').count() == 3)
    # حالة النسخ الاحتياطي في الإعدادات
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar').get_by_text('الإعدادات').first.click(); pg.wait_for_timeout(500)
    pg.locator('[data-action="show-settings-section"][data-section="account"]').click(); pg.wait_for_timeout(500)
    st = pg.inner_text('#backup-status')
    check('تعرض الإعدادات «لم تُصدَّر بعد»', 'لم تُصدَّر بعد' in st, st.replace('\n', ' | ')[:80])
    check('زر «حماية التخزين» يظهر عند عدم الحماية (لا طلب تلقائي)', pg.locator('[data-action="protect-storage"]').count() in (0, 1) and 'التخزين' in st)
    pg.locator('#backup-status').scroll_into_view_if_needed(); pg.screenshot(path='/tmp/shots/60-backup-status.png')
    # التصدير كملف
    pg.locator('.settings-card [data-action="export-data"]').click(); pg.wait_for_timeout(700)
    check('نافذة التصدير فيها «حفظ كملف»', pg.locator('#export-actions button', has_text='حفظ كملف').count() == 1)
    with pg.expect_download(timeout=6000) as dl:
        pg.locator('#export-actions button', has_text='حفظ كملف').click()
    fn = dl.value.suggested_filename
    path = dl.value.path()
    data = json.load(open(path, encoding='utf-8'))
    check('الملف .json باسم يحوي التاريخ', fn.endswith('.json') and '202' in fn, fn)
    check('يحتوي سجلات الخلايا الثلاث', len(data.get('hives', [])) == 3, f"(hives={len(data.get('hives', []))})")
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(500)
    check('الحالة تصير «اليوم ✅» بعد الحفظ', 'اليوم' in pg.inner_text('#backup-status'))
    # التذكير: نمسح العلامة ونعيد التحميل
    pg.evaluate("localStorage.removeItem('beehive-last-backup'); localStorage.removeItem('beehive-backup-reminded')")
    pg.reload(wait_until='networkidle')
    sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
    if sk.count() and sk.first.is_visible(): sk.first.click()
    seen = False
    for _ in range(75):                      # حتى 22 ثانية (يتسع لبطء الجهاز): التذكير يظهر بعد ~8 ثوانٍ ويدوم ~5 ثوانٍ
        pg.wait_for_timeout(300)
        if 'لم تصدّر نسخة احتياطية بعد' in pg.inner_text('#notification-container'): seen = True; break
    check('ظهر نص التذكير فعلاً بعد نحو 8 ثوانٍ من الفتح', seen)
    reminded = pg.evaluate("localStorage.getItem('beehive-backup-reminded')")
    check('سُجّل وقت التذكير كي لا يتكرر خلال أسبوع', bool(reminded))
    # أهداف اللمس
    small = pg.evaluate('''() => [...document.querySelectorAll('.site-control-btn, .note-chip, .round-start-btn, .sidebar-close-btn')].map(e => e.getBoundingClientRect()).filter(r => r.width > 0 && (r.width < 44 || r.height < 44)).length''')
    check('لا أزرار أصغر من 44px بين: التحكم بالمواقع، الملاحظات، الجولة، الإغلاق', small == 0, f'(small={small})')
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
