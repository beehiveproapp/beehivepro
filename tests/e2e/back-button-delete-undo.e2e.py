from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar', has_touch=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h in (1, 2, 3):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(5 + h))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(450)
    pg.wait_for_timeout(2500)
    url0 = pg.url; hist0 = pg.evaluate("history.length")
    on_page = lambda: pg.url == url0
    # ---- جولة الفحص ----
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(500)
    check('فتح الجولة يضيف خطوة واحدة في السجل', pg.evaluate("history.length") == hist0 + 1)
    pg.go_back(); pg.wait_for_timeout(700)
    check('زر الرجوع يغلق الجولة ويبقى في التطبيق', pg.locator('#round-overlay').count() == 0 and on_page())
    # ---- إغلاق الجولة بزرها لا يترك «رجوعاً وهمياً» ----
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(400)
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(700)
    check('بعد إغلاق الجولة بزرها يعود طول السجل كما كان', pg.evaluate("history.length") <= hist0 + 1 and pg.locator('#round-overlay').count() == 0)
    # ---- نافذة عادية فوق جولة: الرجوع يغلق الأحدث أولاً ----
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(400)
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(200)
    pg.go_back(); pg.wait_for_timeout(600)
    check('رجوع واحد = إغلاق الجولة فقط (الصفحة نفسها)', pg.locator('#round-overlay').count() == 0 and on_page())
    # ---- نافذة التعديل ----
    pg.locator('tbody tr').first.locator('.actions-cell button').nth(1).click(); pg.wait_for_timeout(500)
    check('نافذة التعديل مفتوحة', pg.evaluate("getComputedStyle(document.getElementById('custom-modal')).display") != 'none')
    pg.go_back(); pg.wait_for_timeout(600)
    check('الرجوع يغلق نافذة التعديل ويبقى في التطبيق', pg.evaluate("getComputedStyle(document.getElementById('custom-modal')).display") == 'none' and on_page())
    # ---- القائمة الجانبية ----
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    check('القائمة مفتوحة', 'open' in (pg.locator('#main-sidebar').get_attribute('class') or ''))
    pg.go_back(); pg.wait_for_timeout(600)
    check('الرجوع يغلق القائمة الجانبية', 'open' not in (pg.locator('#main-sidebar').get_attribute('class') or '') and on_page())
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('.sidebar-close-btn').click(); pg.wait_for_timeout(600)
    check('إغلاق القائمة بزرها لا يترك خطوة وهمية', pg.evaluate("history.length") <= hist0 + 1)
    # ---- نافذة فوق نافذة (التصدير فوق التحديث غير ممكن هنا): نافذتان متتاليتان ----
    pg.locator('tbody tr').first.locator('.actions-cell button').nth(4).click(); pg.wait_for_timeout(400)
    pg.go_back(); pg.wait_for_timeout(500)
    check('الرجوع يلغي نافذة تأكيد الحذف دون حذف', pg.locator('tbody tr').count() == 3 and on_page())
    # ---- التراجع عن الحذف ----
    pg.locator('tbody tr').first.locator('.actions-cell button').nth(4).click(); pg.wait_for_timeout(400)
    pg.locator('#modal-confirm-btn').click(); pg.wait_for_timeout(1000)
    check('الحذف نفّذ (صفّان)', pg.locator('tbody tr').count() == 2)
    check('شريط التراجع ظاهر بعد الحذف', pg.locator('#undo-bar.show').count() == 1 and 'حذف الخلية' in pg.inner_text('#undo-bar'))
    pg.locator('#undo-bar button').click(); pg.wait_for_timeout(1200)
    check('التراجع أعاد الخلية بكل سجلاتها (3 صفوف)', pg.locator('tbody tr').count() == 3)
    # ---- عند عدم وجود شيء مفتوح: الرجوع يعمل عادياً (يغادر) ----
    pg.go_back(); pg.wait_for_timeout(700)
    check('بلا نوافذ مفتوحة يعمل الرجوع عادياً (مغادرة الصفحة)', not on_page())
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
