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
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(500)
    for h in range(1, 5):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(4 + h))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    pg.wait_for_timeout(2500)
    def latest(hid):
        return pg.evaluate('''(hid) => new Promise(res => indexedDB.databases().then(async dbs => { let out = null, n = 0;
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { const l = all.result.filter(r => r.hiveId === hid).sort((a,b)=>a.recordId-b.recordId); out = l[l.length-1] || null; n = l.length; db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res({rec: out, n}); }))''', hid)
    # فتح الجولة من القائمة
    pg.locator('#quick-actions-btn').scroll_into_view_if_needed(); pg.locator('#quick-actions-btn').click(); pg.wait_for_timeout(300)
    entry = pg.locator('[data-action="start-action-round"]')
    check('عنصر «جولة بإجراء» في أول القائمة', entry.count() == 1 and entry.is_visible())
    entry.click(); pg.wait_for_timeout(500)
    acts = pg.locator('.round-action-btn').count()
    check('شاشة الاختيار تعرض الإجراءات العشرة من القائمة نفسها', acts == 10, f'(n={acts})')
    check('نطاق الجولة: كل الخلايا (4)', 'على كل الخلايا (4)' in pg.inner_text('#round-overlay'))
    check('لا اتساع أفقي في شاشة الاختيار', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    pg.screenshot(path='/tmp/shots/80-action-chooser.png')
    pg.locator('.round-action-btn', has_text='+شمع اساس').click(); pg.wait_for_timeout(400)
    ov = pg.inner_text('#round-overlay')
    check('الخلية 1 من 4 وتعرض «5 ← 6»', 'الخلية 1 من 4' in ov and '5 ← 6' in ov.replace('\n', ' '), ov.replace('\n', ' ')[:70])
    box = pg.locator('.round-ok').bounding_box()
    check('الزر الرئيسي داخل الشاشة وارتفاعه ≥ 56px', box['y'] + box['height'] <= 740 and box['height'] >= 56)
    pg.screenshot(path='/tmp/shots/81-action-card.png')
    # الخلية 1: ✓
    pg.locator('[data-r="apply"]').click(); pg.wait_for_timeout(1000)
    r1 = latest(1)
    check('ضغطة واحدة: الخلية 1 صارت 6 إطارات مع الملاحظة', r1['rec']['frames'] == 6 and 'شمع اساس' in (r1['rec']['notes'] or ''), f"(frames={r1['rec']['frames']}, notes={r1['rec']['notes']})")
    check('انتقلت للخلية 2', 'الخلية 2 من 4' in pg.inner_text('#round-overlay'))
    # الخلية 2: تخطي بلا تسجيل
    n2 = latest(2)['n']
    pg.locator('[data-r="skip"]').click(); pg.wait_for_timeout(300)
    check('التخطي لا يسجّل شيئاً للخلية 2', latest(2)['n'] == n2 and 'الخلية 3 من 4' in pg.inner_text('#round-overlay'))
    # الخلية 3: ✓ ثم تراجع
    pg.locator('[data-r="apply"]').click(); pg.wait_for_timeout(1000)
    check('الخلية 3 صارت 8 إطارات', latest(3)['rec']['frames'] == 8)
    pg.locator('[data-r="undo"]').click(); pg.wait_for_timeout(1300)
    check('التراجع يعيد الخلية 3 (7 إطارات) ويرجع لها في الجولة', latest(3)['rec']['frames'] == 7 and 'الخلية 3 من 4' in pg.inner_text('#round-overlay'), f"(frames={latest(3)['rec']['frames']})")
    pg.locator('[data-r="apply"]').click(); pg.wait_for_timeout(1000)
    pg.locator('[data-r="apply"]').click(); pg.wait_for_timeout(1000)
    txt = pg.inner_text('#round-overlay'); pg.screenshot(path='/tmp/shots/82-action-summary.png')
    check('الملخص: على 3 من 4 (تخطي 1) مع الزمن', 'على 3 من 4' in txt and 'تخطيتَ 1' in txt and 'الزمن' in txt, txt.replace('\n', ' ')[:80])
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(400)
    check('الإغلاق يعيد التطبيق', pg.locator('#round-overlay').count() == 0)
    # نطاق المحدد
    pg.locator('.hive-select-checkbox').nth(1).check(); pg.locator('.hive-select-checkbox').nth(2).check(); pg.wait_for_timeout(300)
    pg.locator('#quick-actions-btn').scroll_into_view_if_needed(); pg.locator('#quick-actions-btn').click(); pg.wait_for_timeout(300)
    pg.locator('[data-action="start-action-round"]').click(); pg.wait_for_timeout(500)
    check('إن عُلّمت خلايا: الجولة على المحدد فقط (2)', 'على المحدد (2)' in pg.inner_text('#round-overlay'))
    pg.locator('.round-action-btn', has_text='-شمع اساس').click(); pg.wait_for_timeout(400)
    check('وتبدأ بالخلية 2 من 2 (رقم الخلية 2)', 'الخلية 1 من 2' in pg.inner_text('#round-overlay') and pg.locator('.round-id').inner_text() == '2')
    pg.keyboard.press('Escape'); pg.wait_for_timeout(300)
    check('Escape يغلق', pg.locator('#round-overlay').count() == 0)
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
