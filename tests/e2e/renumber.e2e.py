from playwright.sync_api import sync_playwright
OK, BAD = [], []
def check(n, c, extra=''):
    (OK if c else BAD).append(n); print(('✅ ' if c else '❌ ') + n, extra)
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar')
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page(); errs=[]
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    check('لا خطأ eruda بعد حذفه', not errs, errs)
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(400)
    def go(t):
        pg.locator('.mobile-nav-item, nav button').filter(has_text=t).first.click(); pg.wait_for_timeout(400)
    def add(h, f):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(500); pg.fill('#frames', str(f))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(500)
    go('الخلايا'); add(1, 9); add(2, 2); add(2, 3)      # للخلية 2 سجلان
    go('الرئيسية'); pg.wait_for_timeout(1200)
    s = pg.locator('[data-action="rec-schedule-task"]').first
    s.scroll_into_view_if_needed(); s.click(); pg.wait_for_timeout(900)
    before = pg.locator('#todo-list').inner_text().replace('\n', ' ')
    check('مهمة مجدولة تذكر الخلية 2', '#2' in before, before[:70])
    go('الخلايا')
    def open_edit(hid):   # ملف الخلية (زر 🧠)
        row = pg.locator('tbody tr').filter(has=pg.locator(f'text="{hid}"')).first
        row.locator('.actions-cell button').nth(3).click(); pg.wait_for_timeout(500)
    def history_count(hid):
        pg.locator('tbody tr').filter(has=pg.locator(f'text="{hid}"')).first.locator('.actions-cell button').nth(2).click(); pg.wait_for_timeout(500)
        t = pg.inner_text('#custom-modal'); pg.locator('#custom-modal button', has_text='إغلاق').first.click() if pg.locator('#custom-modal button', has_text='إغلاق').count() else pg.locator('#modal-cancel-btn').click()
        pg.wait_for_timeout(300); return t
    # 1) رقم مستخدم → رفض
    open_edit(2); pg.fill('#profile-new-id', '1')
    pg.locator('#profile-renumber').click(); pg.wait_for_timeout(600)
    check('رفض رقم مستخدم لخلية أخرى', 'مستخدم لخلية أخرى' in pg.inner_text('#notification-container'))
    pg.screenshot(path='/tmp/shots/10-renumber-conflict.png')
    pg.locator('#modal-cancel-btn').click(); pg.wait_for_timeout(300)
    # 2) تغيير ناجح 2 → 5
    open_edit(2); pg.fill('#profile-new-id', '5')
    pg.screenshot(path='/tmp/shots/14-profile-renumber.png')
    pg.locator('#profile-renumber').click(); pg.wait_for_timeout(1000)
    body = pg.inner_text('body')
    check('الخلية 5 ظهرت في الجدول', pg.locator('tbody tr').filter(has=pg.locator('text="5"')).count() >= 1)
    check('الخلية 2 اختفت', pg.locator('tbody tr').filter(has=pg.locator('text="2"')).count() == 0)
    check('إشعار تغيير الرقم', 'تم تغيير رقم الخلية 2 إلى 5' in pg.inner_text('#notification-container') or 'تغيير رقم الخلية 2 إلى 5' in body)
    pg.screenshot(path='/tmp/shots/11-renumber-done.png')
    # تاريخ الخلية 5: السجلان القديمان فقط (لا يُضاف فحص جديد عند تغيير الرقم)
    n = pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { let out = 0;
        for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
            if (db.objectStoreNames.contains('hives')) { const all = db.transaction('hives').objectStore('hives').getAll(); all.onsuccess = () => { out = all.result.filter(r => r.hiveId === 5).length; db.close(); ok(); }; } else { db.close(); ok(); } }; });
        res(out); }))''')
    check('تاريخ الخلية محفوظ تحت الرقم الجديد ولم يُضف سجل جديد (2)', n == 2, f'(n={n})')
    go('الرئيسية'); pg.wait_for_timeout(900)
    after = pg.locator('#todo-list').inner_text().replace('\n', ' ')
    check('المهمة المجدولة حُدّثت إلى الخلية 5', '#5' in after and '#2' not in after, after[:80])
    # 3) التراجع
    go('الخلايا'); pg.wait_for_timeout(300)
    check('شريط التراجع عن تغيير الرقم', pg.locator('#undo-bar.show').count() == 1 and 'تغيير رقم' in pg.inner_text('#undo-bar'))
    pg.locator('#undo-bar button').click(); pg.wait_for_timeout(1200)
    check('بعد التراجع عادت الخلية 2', pg.locator('tbody tr').filter(has=pg.locator('text="2"')).count() >= 1 and pg.locator('tbody tr').filter(has=pg.locator('text="5"')).count() == 0)
    go('الرئيسية'); pg.wait_for_timeout(800)
    check('وعادت المهمة إلى الخلية 2', '#2' in pg.locator('#todo-list').inner_text())
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
