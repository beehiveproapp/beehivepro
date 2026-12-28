from playwright.sync_api import sync_playwright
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
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(500)
    def tasks():
        return pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { let out = [];
            for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
                if (db.objectStoreNames.contains('tasks')) { const all = db.transaction('tasks').objectStore('tasks').getAll(); all.onsuccess = () => { out = all.result.map(t => t.text); db.close(); ok(); }; } else { db.close(); ok(); } }; });
            res(out); }))''')
    def save(h, note):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', '6'); pg.fill('#notes', note)
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(1000)
    save(1, 'لا توجد فاروا والطائفة قوية')
    t1 = tasks()
    check('«لا توجد فاروا» لا تُنشئ مهمة متابعة علاج', not any('فاروا' in t or 'علاج' in t for t in t1), str([t[:30] for t in t1]))
    save(2, 'الخلية خالية من الفاروا، تمت التغذية بمحلول.')
    t2 = tasks()
    check('النفي لا يمنع قاعدة أخرى في جملة مستقلة (التغذية)', any('تغذية' in t for t in t2), str([t[:30] for t in t2]))
    check('ولا تظهر مهمة علاج للخلية 2', not any(('فاروا' in t or 'علاج' in t) and '#2' in t for t in t2))
    save(3, 'رُصدت فاروا.')
    t3 = tasks()
    check('«رُصدت فاروا» (إثبات) تُنشئ مهمة المتابعة', any(('فاروا' in t or 'علاج' in t) for t in t3 if '#3' in t) or len(t3) > len(t2), str([t[:30] for t in t3]))
    print('JS errors:', errs[:3]); print('PASS', len(OK), 'FAIL', len(BAD), BAD)
    b.close()
