from playwright.sync_api import sync_playwright
import json, copy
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
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h in (1, 2, 3):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', '6')
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    pg.wait_for_timeout(2000)
    def dump():
        return pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { const out = {};
            await new Promise(ok => { const q = indexedDB.open(dbs[0].name); q.onsuccess = () => { const db = q.result; const names = [...db.objectStoreNames]; let left = names.length;
                names.forEach(n => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => { out[n] = r.result; if (--left === 0) { db.close(); ok(); } }; }); }; });
            res(out); }))''')
    def hive_count(): return len(dump()['hives'])
    def do_import(path):
        pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
        pg.locator('#main-sidebar').get_by_text('الإعدادات').first.click(); pg.wait_for_timeout(500)
        pg.locator('[data-action="show-settings-section"][data-section="account"]').click(); pg.wait_for_timeout(300)
        btn = pg.locator('section.settings-section[data-section="account"] [data-action="import-data"]')
        btn.scroll_into_view_if_needed(); btn.click(); pg.wait_for_timeout(500)
        with pg.expect_file_chooser() as fc:
            pg.locator('#modal-confirm-btn').click()
        fc.value.set_files(path)
        pg.wait_for_timeout(900)
        msg = pg.inner_text('#notification-container')
        pg.wait_for_timeout(4500); pg.wait_for_load_state('networkidle')
        sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
        if sk.count() and sk.first.is_visible(): sk.first.click(); pg.wait_for_timeout(300)
        return msg
    # ===== الاستيراد بلا تكرار =====
    d = dump(); open('/tmp/backup1.json', 'w', encoding='utf-8').write(json.dumps(d, ensure_ascii=False))
    before = hive_count()
    msg = do_import('/tmp/backup1.json')
    check('استيراد نفس النسخة لا يضاعف السجلات', hive_count() == before, f'({before} → {hive_count()})')
    check('الرسالة تذكر التخطي', 'تخطي' in msg and '3' in msg, msg.replace('\n', ' ')[:80])
    d2 = copy.deepcopy(d); r = copy.deepcopy(d2['hives'][0]); r.pop('recordId', None); r['date'] = '2026-12-01T08:00:00.000Z'; r['frames'] = 9
    d2['hives'].append(r); open('/tmp/backup2.json', 'w', encoding='utf-8').write(json.dumps(d2, ensure_ascii=False))
    msg2 = do_import('/tmp/backup2.json')
    check('نسخة فيها سجل جديد واحد: يُضاف الجديد فقط', hive_count() == before + 1, f'({hive_count()} من {before + 1})')
    check('الرسالة تذكر سجلاً جديداً واحداً', '1 سجلاً جديداً' in msg2, msg2.replace('\n', ' ')[:80])
    msg3 = do_import('/tmp/backup2.json')
    check('إعادة استيراد نفس الملف مرة ثالثة: لا شيء يتغير', hive_count() == before + 1, f'({hive_count()})')

    # ===== أخطاء غير ملتقطة =====
    pg.evaluate("() => { Promise.reject(new Error('اختبار')); }"); pg.wait_for_timeout(500)
    check('خطأ غير ملتقط يعرض رسالة بدل الصمت', 'حدث خطأ غير متوقع' in pg.inner_text('#notification-container'))
    n1 = pg.locator('#notification-container .notification').count()
    pg.evaluate("() => { Promise.reject(new Error('ثانٍ')); }"); pg.wait_for_timeout(400)
    check('لا تتكرر الرسالة خلال 6 ثوانٍ', pg.locator('#notification-container .notification').count() <= n1)
    pg.wait_for_timeout(7500)   # تنتهي رسالة الخطأ السابقة قبل اختبار الصورة
    pg.evaluate("() => { const i = document.createElement('img'); i.src = '/لا-يوجد.png'; document.body.appendChild(i); }"); pg.wait_for_timeout(600)
    check('فشل تحميل صورة لا يعرض رسالة خطأ', pg.locator('#notification-container .notification.error').count() == 0)

    # ===== عزل الخلفية في الجولة =====
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(600)
    st = pg.evaluate("({ inert: document.getElementById('main-app-content').hasAttribute('inert'), modal: document.getElementById('round-overlay').getAttribute('aria-modal'), focused: document.getElementById('round-overlay').contains(document.activeElement) })")
    check('الخلفية معزولة (inert) وaria-modal مضبوط والتركيز داخل الجولة', st['inert'] and st['modal'] == 'true' and st['focused'], str(st))
    pg.keyboard.press('Escape'); pg.wait_for_timeout(400)
    check('بعد الإغلاق تعود الخلفية تفاعلية', not pg.evaluate("document.getElementById('main-app-content').hasAttribute('inert')"))

    # ===== أزرار المواقع =====
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(500)
    nested = pg.evaluate("document.querySelectorAll('button button').length")
    check('لا زر داخل زر في القائمة الجانبية', nested == 0, f'(n={nested})')
    pg.screenshot(path='/tmp/shots/60-sidebar-sites.png')
    open_btn = pg.locator('.site-button .site-open').first
    check('زر فتح الموقع يعمل بلوحة المفاتيح', open_btn.count() == 1)
    open_btn.focus(); pg.keyboard.press('Enter'); pg.wait_for_timeout(600)
    check('Enter على اسم الموقع يفتحه (الصف يأخذ active)', pg.locator('.site-button.active').count() == 1)
    print('JS errors:', [e for e in errs if 'اختبار' not in e and 'ثانٍ' not in e][:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
