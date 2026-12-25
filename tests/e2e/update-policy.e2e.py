# اختبار سياسة التحديث الاختياري. يحتاج نسختين مبنيتين: /tmp/siteA (الحالية) و/tmp/siteB (عنوان V2-TEST وملاحظات إصدار 9.9.9-test)
import subprocess, shutil, time, os, glob
from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
def swap_site(src):
    for e in glob.glob('/tmp/site/*'):
        shutil.rmtree(e) if os.path.isdir(e) else os.remove(e)
    shutil.copytree(src, '/tmp/site', dirs_exist_ok=True)
os.makedirs('/tmp/site', exist_ok=True); swap_site('/tmp/siteA')
srv = subprocess.Popen(['python3', '-m', 'http.server', '8099', '-d', '/tmp/site'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1); URL = 'http://127.0.0.1:8099/'; V1 = 'إدارة المناحل'
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar')
        ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        def skip_auth():
            sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
            if sk.count() and sk.first.is_visible(): sk.first.click(); pg.wait_for_timeout(300)
        def load():
            pg.reload(wait_until='networkidle'); skip_auth()
        def modal_text():
            return pg.inner_text('#custom-modal') if pg.evaluate("getComputedStyle(document.getElementById('custom-modal')).display") != 'none' else ''
        def hive_count():
            return pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { let out = 0;
                for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                    if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { out = all.result.length; db.close(); ok(); }; } else { db.close(); ok(); } }; });
                res(out); }))''')
        pg.goto(URL, wait_until='networkidle'); skip_auth(); pg.wait_for_timeout(1000)
        load(); pg.wait_for_timeout(800)
        check('عامل الخدمة يتحكم بالصفحة', pg.evaluate("!!navigator.serviceWorker.controller"))
        pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
        pg.fill('#hive-id', '1'); pg.wait_for_timeout(400); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
        check('رقم الإصدار يظهر في القائمة', '4.2.0' in pg.locator('#app-version').inner_text(), pg.locator('#app-version').inner_text())
        check('بطاقة «تحديث التطبيق» أُزيلت من الإعدادات', pg.locator('[data-action="check-app-update"]').count() == 0)
        check('لا نافذة تحديث والنسخة الحالية هي الأحدث', modal_text() == '')

        swap_site('/tmp/siteB')
        load(); pg.wait_for_timeout(6000)
        t = modal_text()
        check('عند فتح التطبيق تظهر نافذة التحديث تلقائياً (اختيارية)', 'يوجد تحديث جديد' in t, t[:60].replace('\n', ' '))
        check('تذكر رقم الإصدار الجديد وأنه اختياري', '9.9.9-test' in t and 'اختياري' in t)
        check('التطبيق ما زال على النسخة 1 رغم ظهور النافذة', V1 in pg.title())
        check('«ما الجديد» مطوية في البداية', not pg.locator('#whats-new-list').is_visible())
        pg.screenshot(path='/tmp/shots/20-update-popup-closed.png')
        pg.locator('summary', has_text='ما الجديد').click(); pg.wait_for_timeout(400)
        check('الضغط على «ما الجديد» يعرض ملاحظات الإصدار الجديد', pg.locator('#whats-new-list').is_visible() and 'ملاحظة اختبار الإصدار الجديد' in pg.inner_text('#whats-new-list'))
        pg.screenshot(path='/tmp/shots/21-update-popup-open.png')

        pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(500)
        check('«لاحقاً» لا يغيّر شيئاً', V1 in pg.title())
        pg.wait_for_timeout(3000)
        check('لا تتكرر النافذة في نفس الفتحة', modal_text() == '')
        load(); pg.wait_for_timeout(4000)
        check('تظهر النافذة مجدداً عند فتح التطبيق مرة أخرى', 'يوجد تحديث جديد' in modal_text())
        check('ما زال على النسخة 1 بعد «لاحقاً» مرتين', V1 in pg.title())

        # التصدير من داخل النافذة ثم العودة
        pg.locator('#update-export-btn').click(); pg.wait_for_timeout(800)
        check('زر التصدير يفتح نافذة النسخ الاحتياطي', 'نسخ إلى الحافظة' in modal_text())
        pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(700)
        check('بعد إغلاق التصدير تعود نافذة التحديث', 'يوجد تحديث جديد' in modal_text())

        pg.locator('#modal-confirm-btn').click(); pg.wait_for_timeout(3500); skip_auth()
        check('بعد «تحديث الآن»: صارت النسخة 2', 'V2-TEST' in pg.title(), pg.title())
        check('رقم الإصدار صار الجديد', '9.9.9-test' in pg.locator('#app-version').inner_text())
        check('إشعار «تم التحديث إلى الإصدار»', 'تم التحديث إلى الإصدار 9.9.9-test' in pg.inner_text('#notification-container'))
        check('البيانات بقيت بعد التحديث', hive_count() >= 1, f'(hives={hive_count()})')
        pg.wait_for_timeout(3000)
        check('لا نافذة تحديث بعد التحديث', modal_text() == '')
        print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
        b.close()
finally:
    srv.terminate()
