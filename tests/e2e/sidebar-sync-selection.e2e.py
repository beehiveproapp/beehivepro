from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar', has_touch=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(500)
    sb = pg.locator('#main-sidebar')
    def opened(): return 'open' in (sb.get_attribute('class') or '')
    # القائمة الجانبية
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(500)
    check('القائمة تفتح', opened())
    check('زر «إغلاق» ظاهر', pg.locator('.sidebar-close-btn').is_visible())
    pg.screenshot(path='/tmp/shots/15-sidebar-close-btn.png')
    pg.locator('.sidebar-close-btn').click(); pg.wait_for_timeout(500)
    check('زر «إغلاق» يغلق القائمة', not opened())
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(500)
    pg.mouse.click(30, 300); pg.wait_for_timeout(500)
    check('النقر على الخلفية يغلق القائمة', not opened())
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(500)
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    check('Escape يغلق القائمة', not opened())
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(500)
    pg.evaluate("""() => { const el = document.getElementById('main-sidebar');
        const mk = (type, x) => new TouchEvent(type, { bubbles: true, cancelable: true, touches: type==='touchend'?[]:[new Touch({identifier:1,target:el,clientX:x,clientY:300})], changedTouches:[new Touch({identifier:1,target:el,clientX:x,clientY:300})] });
        el.dispatchEvent(mk('touchstart', 120)); el.dispatchEvent(mk('touchend', 260)); }""")
    pg.wait_for_timeout(500)
    check('السحب لليمين يغلق القائمة', not opened())
    # الخلايا: تحديد/عدد/مخزون
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    def add(h, f, honey='', pollen=''):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(450); pg.fill('#frames', str(f))
        pg.locator('[data-tab="storage-info"]').first.click(); pg.fill('#honey-frames', str(honey)); pg.fill('#pollen-frames', str(pollen))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(450); pg.locator('[data-tab="main-info"]').first.click()
    add(1, 6, 0, 0); add(2, 6, 3, 0); add(3, 6)
    body = pg.inner_text('tbody')
    check('0 و0 تُعرض «طبيعي» لا «عسل 0 · كرس 0»', 'عسل 0 · كرس 0' not in body)
    check('خلية بعسل 3 وكرس 0 تعرض «عسل 3 · كرس 0»', 'عسل 3 · كرس 0' in body)
    check('كلمة «تحديد» بجانب المربع', pg.locator('tbody tr').first.inner_text().count('تحديد') >= 1)
    boxes = pg.locator('.hive-select-checkbox')
    boxes.nth(0).check(); pg.wait_for_timeout(300)
    check('عدد التحديد: «خلية واحدة»', 'خلية واحدة' in pg.inner_text('#selection-count-text'), pg.inner_text('#selection-count-text'))
    boxes.nth(1).check(); pg.wait_for_timeout(300)
    check('عدد التحديد: «خليتان»', 'خليتان' in pg.inner_text('#selection-count-text'))
    boxes.nth(2).check(); pg.wait_for_timeout(300)
    check('عدد التحديد: «3 خلايا»', '3 خلايا' in pg.inner_text('#selection-count-text'))
    pg.screenshot(path='/tmp/shots/17-selection.png')
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
