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
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(500)
    chip = pg.locator('#next-id-chip button')
    check('لا اقتراح قبل وجود أي خلية', chip.count() == 0)
    for h in (1, 2, 7):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(500)
    pg.wait_for_timeout(500)
    check('بعد الحفظ يقترح أكبر رقم + 1 (8)', chip.count() == 1 and '8' in chip.inner_text(), chip.inner_text() if chip.count() else '')
    box = chip.bounding_box()
    check('الزر بارتفاع ≥ 44px', box['height'] >= 44, f"(h={round(box['height'])})")
    chip.click(); pg.wait_for_timeout(700)
    check('الضغط يملأ الرقم 8 ويُظهر «خلية جديدة»', pg.input_value('#hive-id') == '8' and 'خلية جديدة' in pg.inner_text('#prefill-hint'))
    check('ويختفي الاقتراح بعد الاستعمال', pg.locator('#next-id-chip button').count() == 0)
    pg.fill('#frames', '5'); pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(900)
    check('بعد حفظ الخلية 8 يصير الاقتراح 9', pg.locator('#next-id-chip button').count() == 1 and '9' in pg.locator('#next-id-chip button').inner_text())
    pg.fill('#hive-id', '3'); pg.wait_for_timeout(300)
    check('الكتابة اليدوية تُخفي الاقتراح', pg.locator('#next-id-chip button').count() == 0)
    check('لا اتساع أفقي', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
