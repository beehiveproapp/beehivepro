import subprocess, time, os, shutil, glob
from playwright.sync_api import sync_playwright
os.makedirs('/tmp/site', exist_ok=True)
for e in glob.glob('/tmp/site/*'): shutil.rmtree(e) if os.path.isdir(e) else os.remove(e)
shutil.copytree('/tmp/siteA', '/tmp/site', dirs_exist_ok=True)
srv = subprocess.Popen(['python3', '-m', 'http.server', '8099', '-d', '/tmp/site'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar')
        ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
        pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        def skip():
            sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
            if sk.count() and sk.first.is_visible(): sk.first.click(); pg.wait_for_timeout(300)
        pg.goto('http://127.0.0.1:8099/', wait_until='networkidle'); skip(); pg.wait_for_timeout(1500)
        pg.reload(wait_until='networkidle'); skip(); pg.wait_for_timeout(800)
        print('عامل الخدمة يتحكم:', pg.evaluate("!!navigator.serviceWorker.controller"))
        pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
        pg.fill('#hive-id', '1'); pg.wait_for_timeout(300); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
        ctx.set_offline(True)                                   # لا إنترنت
        pg.locator('.mobile-nav-item, nav button').filter(has_text='التحليل').first.click(); pg.wait_for_timeout(2000)
        pg.select_option('#hive-analysis-selector', '1'); pg.wait_for_timeout(900)
        painted = pg.evaluate('''() => { const c = document.getElementById('framesTrendCanvas'); if (!c) return false; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true; return false; }''')
        print('✅' if painted else '❌', 'الرسم يعمل بلا إنترنت (الحزمة من الكاش المسبق):', painted)
        print('JS errors:', errs[:3])
        b.close()
finally:
    srv.terminate()
