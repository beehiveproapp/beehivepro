from playwright.sync_api import sync_playwright
import time
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar')
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(5500)   # تنتهي إشعارات البدء
    # قياس الزمن حتى الإزالة
    def life(type_, text, dur=None):
        pg.evaluate("([t, ty, d]) => import('/src/ui/notifications.js').then(m => m.showNotification(t, ty, d))", [text, type_, dur])
        t0 = time.time()
        while pg.locator('#notification-container .notification').count() and time.time() - t0 < 9: pg.wait_for_timeout(100)
        return time.time() - t0
    s = life('success', 'تم حفظ فحص الخلية رقم 3 بنجاح.')
    check('نجاح قصير يختفي خلال ~3 ثوانٍ أو أقل (كان 3.5 ثانية)', s < 3.3, f'({s:.1f}s)')
    e = life('error', 'تعذر حفظ البيانات، حاول مرة أخرى.')
    check('الخطأ يبقى أطول من النجاح ليُقرأ', e > s, f'({e:.1f}s)')
    long_ = life('success', 'x', 6000)
    check('المدد الصريحة 6000 خُفّفت (كانت 6.5 ثوانٍ)', long_ < 4.0, f'({long_:.1f}s)')
    # حد ثلاثة إشعارات
    pg.evaluate("() => import('/src/ui/notifications.js').then(m => { for (let i = 1; i <= 6; i++) m.showNotification('إشعار ' + i, 'success'); })")
    pg.wait_for_timeout(150)
    n = pg.locator('#notification-container .notification').count()
    check('لا يتجاوز عدد الإشعارات الظاهرة ثلاثة', n == 3, f'(n={n})')
    check('الأحدث هو الظاهر', 'إشعار 6' in pg.inner_text('#notification-container'))
    # النقر يخفي فوراً
    pg.locator('#notification-container .notification').last.click(); pg.wait_for_timeout(500)
    n2 = pg.locator('#notification-container .notification').count()
    check('النقر على الإشعار يخفيه', n2 == 2, f'(n={n2})')
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
