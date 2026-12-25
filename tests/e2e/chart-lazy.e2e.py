from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar')
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []; reqs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('request', lambda r: reqs.append(r.url))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(600)
    chart_loaded = lambda: any('chart__js' in u or 'chart.js' in u for u in reqs)   # الحزمة المسبقة لـ chart.js في Vite
    print('طلبات مطابقة عند الفتح:', [u.split('/')[-1] for u in reqs if 'chart__js' in u or 'chart.js' in u])
    check('عند فتح التطبيق لا يُطلب Chart.js', not chart_loaded())
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h, f in ((1, 6), (1, 7), (2, 5)):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(f))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(450)
    check('ولا بعد تسجيل فحوص وعرض الخلايا', not chart_loaded())
    # تبويب التحليل
    pg.locator('.mobile-nav-item, nav button').filter(has_text='التحليل').first.click(); pg.wait_for_timeout(1500)
    print('طلبات مطابقة بعد فتح التحليل:', [u.split('/')[-1] for u in reqs if 'chart__js' in u or 'chart.js' in u])
    check('عند فتح التحليل يُحمَّل Chart.js', chart_loaded())
    pg.select_option('#hive-analysis-selector', '1'); pg.wait_for_timeout(900)
    painted = pg.evaluate('''() => { const c = document.getElementById('framesTrendCanvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; }''')
    check('رسم «اتجاه الإطارات» مرسوم فعلاً (بكسلات غير شفافة)', painted)
    # الإحصائيات الشاملة
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar .menu-group-header', has_text='التحليلات').click(); pg.wait_for_timeout(500)
    pg.locator('#main-sidebar').get_by_text('إحصائيات شاملة').first.click(); pg.wait_for_timeout(1800)
    painted2 = pg.evaluate('''() => ['globalStrengthCanvas','globalQueenAgeCanvas','globalWeeklyAvgCanvas'].map(id => { const c = document.getElementById(id); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; })''')
    check('الإحصائيات الشاملة: الرسوم الثلاثة مرسومة', all(painted2), str(painted2))
    # نافذة قوة الخلية
    pg.locator('.bottom-nav-btn', has_text='الخلايا').click(); pg.wait_for_timeout(500)
    pg.locator('tbody tr').first.locator('.actions-cell button').first.click(); pg.wait_for_timeout(1200)
    painted3 = pg.evaluate('''() => { const c = document.querySelector('#hive-strength-popup canvas, .hive-popup canvas, canvas#strength-chart-canvas') || [...document.querySelectorAll('canvas')].find(x => x.offsetParent && x.id.toLowerCase().includes('strength') && !x.id.startsWith('global')); if (!c) return null; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; }''')
    check('مخطط قوة الخلية (النافذة) مرسوم', painted3 is True, str(painted3))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
