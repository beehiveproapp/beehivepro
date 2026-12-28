from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar', has_touch=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h, f in ((1, 8), (2, 5), (3, 2), (4, 9), (5, 4)):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(f))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    pg.wait_for_timeout(2500)
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar .menu-group-header', has_text='التحليلات').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar').get_by_text('إحصائيات شاملة').first.click(); pg.wait_for_timeout(2200)
    pg.wait_for_timeout(3000)   # تنتهي إشعارات البدء
    ids = lambda: pg.evaluate("""async () => { const Chart = await import('/src/charts/chart-loader.js').then(m => m.loadChart());
        return ['globalStrengthCanvas', 'globalQueenAgeCanvas', 'globalWeeklyAvgCanvas'].map(id => { const c = Chart.getChart(document.getElementById(id)); return c ? c.id : null; }); }""")
    base = ids()
    check('الرسوم الثلاثة منشأة', all(x is not None for x in base), str(base))
    # 1) استدعاءان متداخلان لا يفشلان ولا يتركان رسوماً مكررة
    res = pg.evaluate("""async () => { const m = await import('/src/charts/stats-views.js'); const r = await Promise.allSettled([m.renderGlobalCharts(), m.renderGlobalCharts(), m.renderGlobalCharts()]); return r.map(x => x.status); }""")
    check('ثلاثة استدعاءات متداخلة: كلها تنجح بلا خطأ «Canvas is already in use»', res == ['fulfilled'] * 3, str(res))
    after = ids()
    check('وتبقى رسوم واحدة سليمة لكل لوحة', all(x is not None for x in after))
    # 2) المفتاح (legend) لا يعود بعد تحديث الألوان
    legend = pg.evaluate("""async () => { const Chart = await import('/src/charts/chart-loader.js').then(m => m.loadChart()); const c = Chart.getChart(document.getElementById('globalStrengthCanvas')); const cs = await import('/src/charts/chart-setup.js'); cs.updateChartColors(); c.update(); return { display: c.options.plugins.legend.display, label: c.data.datasets[0].label }; }""")
    check('مخطط القوة بلا مفتاح بعد تحديث الألوان وبعنوان بيانات لا «undefined»', legend['display'] is False and legend['label'] == 'عدد الخلايا', str(legend))
    pg.screenshot(path='/tmp/shots/99-global-stats.png')
    # 3) تغيّر الارتفاع فقط (شريط العنوان) لا يعيد الرسم؛ تغيّر العرض يعيده
    before = ids()
    pg.set_viewport_size({'width': 360, 'height': 660}); pg.wait_for_timeout(900)
    same = ids()
    check('تغيّر الارتفاع فقط: لا إعادة رسم (نفس معرّفات الرسوم)', same == before, f'{before} → {same}')
    pg.set_viewport_size({'width': 400, 'height': 660}); pg.wait_for_timeout(1500)
    changed = ids()
    check('تغيّر العرض: تُعاد الرسوم (معرّفات جديدة)', all(x is not None for x in changed) and changed != same, f'{same} → {changed}')
    # 4) لا إشعار خطأ أثناء كل ذلك
    toast = pg.inner_text('#notification-container')
    check('لا رسالة «خطأ غير متوقع» على الشاشة', 'غير متوقع' not in toast and 'نسخة احتياطية' not in toast.replace('لم تصدّر نسخة احتياطية بعد', ''), toast.replace('\n', ' ')[:80])
    # 5) خطأ رسم يُبتلع بصمت، وخطأ بيانات يُنبّه بهدوء
    pg.evaluate("setTimeout(() => Promise.reject(new Error(\"Canvas is already in use. Chart with ID '9' must be destroyed\")), 0)"); pg.wait_for_timeout(600)
    check('خطأ رسم لا يُظهر إشعاراً', 'Canvas' not in pg.inner_text('#notification-container') and 'لم يكتمل' not in pg.inner_text('#notification-container'))
    pg.evaluate("setTimeout(() => Promise.reject(new Error('Cannot read properties of undefined')), 0)"); pg.wait_for_timeout(600)
    t2 = pg.inner_text('#notification-container')
    check('خطأ عادي: «لم يكتمل الإجراء. حاول مرة أخرى.» دون ذكر نسخ احتياطي', 'لم يكتمل الإجراء' in t2 and 'غير متوقع' not in t2)
    pg.wait_for_timeout(6500)   # فترة منع تكرار الإشعار
    pg.evaluate("setTimeout(() => Promise.reject(Object.assign(new Error('x'), {name: 'QuotaExceededError'})), 0)"); pg.wait_for_timeout(600)
    check('خطأ تخزين: تنبيه بالنسخ الاحتياطي', 'تعذّر حفظ البيانات' in pg.inner_text('#notification-container'))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
