import json, tempfile, os
from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar', accept_downloads=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page()
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h in (1, 2, 3):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    def count():
        return pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { let out = 0;
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('hives')) { const r = db.transaction('hives').objectStore('hives').count(); r.onsuccess = () => { out = r.result; db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''')
    n0 = count()
    # 1) رسالة خطأ غير متوقع بدل الفشل الصامت
    pg.evaluate("setTimeout(() => { Promise.reject(new Error('اختبار')); }, 0)"); pg.wait_for_timeout(800)
    toasts = pg.inner_text('#notification-container')
    check('خطأ غير متوقع يظهر برسالة هادئة وواضحة (لا فشل صامت ولا تخويف)', 'لم يكتمل الإجراء' in toasts and 'احتياطية' not in toasts.replace('لم تصدّر نسخة احتياطية بعد', ''), toasts.replace('\n', ' ')[:70])
    # 2) تصدير ثم استيراد نفس الملف مرتين: لا مضاعفة
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar').get_by_text('الإعدادات').first.click(); pg.wait_for_timeout(500)
    pg.locator('[data-action="show-settings-section"][data-section="account"]').click(); pg.wait_for_timeout(400)
    pg.locator('.settings-card [data-action="export-data"]').click(); pg.wait_for_timeout(600)
    with pg.expect_download() as dl:
        pg.locator('#export-actions button', has_text='حفظ كملف').click()
    path = dl.value.path()
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(300)
    pg.wait_for_timeout(5500)   # تختفي الإشعارات أولاً
    pg.screenshot(path='/tmp/shots/70-before-import.png')
    print('state:', pg.evaluate("({tab: [...document.querySelectorAll('.tab-content.active')].map(e => e.id), acc: getComputedStyle(document.querySelector('section.settings-section[data-section=account]')).display, modal: getComputedStyle(document.getElementById('custom-modal')).display})"))
    def go_settings():
        for _ in range(30):                       # بعد الدمج يعيد التطبيق تحميل نفسه: ننتظر ظهور نافذة المزامنة أو الواجهة
            sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
            if sk.count() and sk.first.is_visible(): sk.first.click(); pg.wait_for_timeout(400); break
            if pg.locator('.bottom-nav-btn', has_text='المزيد').count() and pg.evaluate("getComputedStyle(document.getElementById('firebase-modal')).display") == 'none': break
            pg.wait_for_timeout(300)
        pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
        pg.locator('#main-sidebar').get_by_text('الإعدادات').first.click(); pg.wait_for_timeout(500)
        pg.locator('[data-action="show-settings-section"][data-section="account"]').click(); pg.wait_for_timeout(400)
    for i in (1, 2):
        imp = pg.locator('section.settings-section[data-section="account"] [data-action="import-data"]'); imp.scroll_into_view_if_needed(); imp.click(); pg.wait_for_timeout(400)
        with pg.expect_file_chooser(timeout=6000) as fc:
            pg.locator('#modal-confirm-btn').click()
        with pg.expect_navigation(timeout=20000):                    # بعد الدمج يعيد التطبيق تحميل نفسه: ننتظر الإعادة فعلاً
            fc.value.set_files(path)
        pg.wait_for_load_state('networkidle'); pg.wait_for_timeout(800)
        if i == 1: go_settings()
    n1 = count()
    check('استيراد نسخة احتياطية مرتين لا يضاعف السجلات', n1 == n0, f'(قبل={n0}, بعد={n1})')
    print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
