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
    for h, f in ((1, 9), (2, 2), (3, 8), (4, 3)):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(f))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(350)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الرئيسية').first.click(); pg.wait_for_timeout(1300)
    def latest(hid):
        return pg.evaluate('''(hid) => new Promise(res => indexedDB.databases().then(async dbs => { let out = null;
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { const l = all.result.filter(r => r.hiveId === hid).sort((a,b)=>a.recordId-b.recordId); out = l[l.length-1] || null; db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''', hid)
    # الضغط أولاً (تشترطه التوصية قبل ظهور خطة الدعم)
    sq = pg.locator('[data-action="rec-exec-now"][data-tag="squeeze"]').first
    sq.scroll_into_view_if_needed(); sq.click(); pg.wait_for_timeout(700)
    pg.locator('#custom-modal button', has_text='تم وتوثيق').click(); pg.wait_for_timeout(1500)
    btn = pg.locator('[data-action="start-support-round"]').first
    check('زر «جولة الدعم» ظاهر في بطاقة التوازن', btn.count() == 1 and 'جولة الدعم' in btn.inner_text(), btn.inner_text().replace('\n', ' ') if btn.count() else '')
    btn.scroll_into_view_if_needed(); pg.screenshot(path='/tmp/shots/40-support-entry.png')
    btn.click(); pg.wait_for_timeout(700)
    ov = pg.inner_text('#round-overlay')
    check('تفتح على «الزوج 1 من 2»', 'الزوج 1 من 2' in ov, ov.replace('\n', ' ')[:70])
    nums = pg.locator('.round-pair span').all_inner_texts()
    check('الزوج الأول: مانحة 1 ← مستلمة 2', nums == ['1', '2'], str(nums))
    check('تعرض عادتك (لا خبرة بعد → الافتراضي بلا تعويض)', 'لا خبرة سابقة' in ov and 'بلا تعويض' in ov)
    ok_box = pg.locator('.round-ok').bounding_box()
    check('الزر الرئيسي داخل الشاشة وارتفاعه ≥ 56px', ok_box['y'] + ok_box['height'] <= 740 and ok_box['height'] >= 56, f"(h={round(ok_box['height'])})")
    check('لا اتساع أفقي', pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"))
    pg.screenshot(path='/tmp/shots/41-support-card.png')

    # ضغطة واحدة: الزوج 1
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1200)
    check('ضغطة واحدة وثّقت الزوج 1 وانتقلت للزوج 2', 'الزوج 2 من 2' in pg.inner_text('#round-overlay'))
    d1, r2 = latest(1), latest(2)
    check('الخلية 1: 9→8 (مانحة بلا تعويض)', d1['frames'] == 8 and d1.get('transferRole') == 'donor' and d1.get('transferRefill') == 'none', f"(frames={d1['frames']}, role={d1.get('transferRole')})")
    check('الخلية 2: 2→3 (مستلمة بلا سحب)', r2['frames'] == 3 and r2.get('transferRole') == 'receiver' and r2.get('transferPulled') == 0, f"(frames={r2['frames']})")
    # التراجع داخل الجولة
    check('زر «تراجع» ظاهر داخل الجولة', pg.locator('[data-r="undo"]').count() == 1)
    pg.locator('[data-r="undo"]').click(); pg.wait_for_timeout(1500)
    check('التراجع يعيدك للزوج 1 ويعيد الإطارات (9 و2)', 'الزوج 1 من 2' in pg.inner_text('#round-overlay') and latest(1)['frames'] == 9 and latest(2)['frames'] == 2, f"({latest(1)['frames']}, {latest(2)['frames']})")
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1200)

    # الزوج 2: تعديل (الإطار المسحوب من المستلمة)
    check('الزوج الثاني: 3 ← 4', pg.locator('.round-pair span').all_inner_texts() == ['3', '4'])
    pg.locator('[data-r="edit"]').click(); pg.wait_for_timeout(300)
    pg.locator('input[name="rr"][value="from-receiver"]').check(); pg.wait_for_timeout(300)
    check('اختيار «الإطار المسحوب من المستلمة» يحدّد «نعم سحبتُ» تلقائياً', pg.locator('input[name="rp"][value="1"]').is_checked())
    res = pg.inner_text('.round-result')
    check('النتيجة الحية: كل خلية تبقى بعددها (3←8، 4←3)', 'خلية 3 ← 8' in res and 'خلية 4 ← 3' in res, res)
    check('نص الزر يتغير عند التعديل', 'تم بالتعديل' in pg.locator('.round-ok').inner_text())
    pg.screenshot(path='/tmp/shots/42-support-edit.png')
    pg.locator('[data-r="save"]').click(); pg.wait_for_timeout(1300)
    d3, r4 = latest(3), latest(4)
    check('الخلية 3 سُجّلت بتعويض من المستلمة (8 إطارات)', d3['frames'] == 8 and d3.get('transferRefill') == 'from-receiver' and d3.get('transferPulled') == 1, f"(frames={d3['frames']}, refill={d3.get('transferRefill')})")
    check('الخلية 4 بقيت 3 (+1 −1)', r4['frames'] == 3, f"(frames={r4['frames']})")
    txt = pg.inner_text('#round-overlay'); pg.screenshot(path='/tmp/shots/43-support-summary.png')
    check('الملخص: وثّقتَ 2 من 2 مع الزمن', 'وثّقتَ 2 من 2' in txt and 'الزمن' in txt, txt.replace('\n', ' ')[:70])
    pg.locator('[data-r="close"]').click(); pg.wait_for_timeout(500)
    check('الإغلاق يعيد التطبيق', pg.locator('#round-overlay').count() == 0)
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
