import json, time
from playwright.sync_api import sync_playwright
AXE = open('/tmp/axe/node_modules/axe-core/axe.min.js', encoding='utf-8').read()
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, device_scale_factor=2, locale='ar', has_touch=True)
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page()
    t0 = time.time()
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    print(f'تحميل أولي (محلي، dev): {time.time()-t0:.1f}s')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    pg.fill('#hive-id', '1'); pg.wait_for_timeout(300); pg.fill('#frames', '7')
    pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(600)
    # ---- ضغط: 150 خلية × 5 سجلات ----
    n = pg.evaluate('''() => new Promise(res => indexedDB.databases().then(async dbs => { let count = 0;
        for (const d of dbs) await new Promise(ok => { const q = indexedDB.open(d.name); q.onsuccess = () => { const db = q.result;
            if (!db.objectStoreNames.contains('hives')) { db.close(); return ok(); }
            const tx = db.transaction('hives', 'readwrite'); const st = tx.objectStore('hives'); const g = st.getAll();
            g.onsuccess = () => { const base = g.result[0]; delete base.recordId;
                for (let h = 2; h <= 150; h++) for (let k = 0; k < 5; k++) { const r = {...base, hiveId: h, frames: 3 + ((h + k) % 8), date: new Date(Date.now() - (5 - k) * 86400000 * 7).toISOString(), notes: k === 4 ? 'فحص روتيني' : ''}; st.add(r); count++; } };
            tx.oncomplete = () => { db.close(); ok(); }; }; });
        res(count); }))''')
    print('سجلات أُضيفت للاختبار:', n)
    t0 = time.time(); pg.reload(wait_until='networkidle'); 
    sk = pg.get_by_text('تخطي الآن واستخدام محلياً')
    if sk.count() and sk.first.is_visible(): sk.first.click()
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click()
    pg.wait_for_function("document.querySelectorAll('tbody tr').length >= 150", timeout=20000)
    print(f'عرض 150 خلية بعد إعادة التحميل: {time.time()-t0:.1f}s')
    stats = pg.evaluate('''() => ({ rows: document.querySelectorAll('tbody tr').length, dom: document.getElementsByTagName('*').length, mem: performance.memory ? Math.round(performance.memory.usedJSHeapSize/1048576) : null })''')
    print('عقد DOM:', stats['dom'], '| ذاكرة JS (MB):', stats['mem'])
    # زمن رسم لوحة الرئيسية + التوصيات
    t0 = time.time(); pg.locator('.mobile-nav-item, nav button').filter(has_text='الرئيسية').first.click()
    pg.wait_for_selector('#site-recommendations-list > *', timeout=20000); print(f'ظهور التوصيات (150 خلية): {time.time()-t0:.1f}s')
    # زمن البحث في الجدول
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(500)
    t0 = time.time(); pg.click('#hive-filter-input'); pg.keyboard.type('77'); pg.wait_for_function("document.querySelectorAll('tbody tr').length < 30", timeout=10000)
    print(f'زمن تصفية البحث: {time.time()-t0:.2f}s')
    # ---- أهداف اللمس ----
    pg.fill('#hive-filter-input', '')
    small = pg.evaluate('''() => { const vis = e => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
        const out = [...document.querySelectorAll('button, a, input:not([type=hidden]), select, [role=button]')].filter(vis).map(e => { const r = e.getBoundingClientRect(); return {w: Math.round(r.width), h: Math.round(r.height), t: (e.innerText || e.getAttribute('aria-label') || e.id || e.className || e.tagName).toString().trim().slice(0, 24)}; })
        .filter(x => x.w < 44 || x.h < 44); return {total: document.querySelectorAll('button, a, input, select').length, small: out.length, sample: out.slice(0, 10)}; }''')
    print('أهداف لمس أصغر من 44px:', small['small'], 'من', small['total'], '|', small['sample'][:6])
    # ---- axe على 4 شاشات ----
    def scan(label):
        pg.evaluate(AXE)
        r = pg.evaluate("axe.run(document, {runOnly: ['wcag2a','wcag2aa'], resultTypes: ['violations']}).then(r => r.violations.map(v => ({id: v.id, impact: v.impact, n: v.nodes.length, help: v.help})))")
        print(f'-- axe [{label}]: {len(r)} نوع مخالفة')
        for v in sorted(r, key=lambda v: -v['n'])[:6]: print('   ', v['impact'], v['id'], '×', v['n'], '-', v['help'][:70])
    scan('الخلايا')
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الرئيسية').first.click(); pg.wait_for_timeout(1200); scan('الرئيسية')
    pg.locator('.mobile-nav-item, nav button').filter(has_text='التحليل').first.click(); pg.wait_for_timeout(1200); scan('التحليل')
    b.close()
