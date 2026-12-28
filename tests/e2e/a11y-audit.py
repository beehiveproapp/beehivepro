from playwright.sync_api import sync_playwright
import json, collections
AXE = '/tmp/node_modules/axe-core/axe.min.js'
def run_axe(pg, label):
    pg.add_script_tag(path=AXE)
    res = pg.evaluate("""() => axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'best-practice'] } }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, n: v.nodes.length, ex: v.nodes.slice(0,2).map(n => n.target.join(' ')) })))""")
    return res
with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={'width':360,'height':740}, locale='ar')
    ctx.add_init_script("localStorage.setItem('hasSeenTutorial','true')")
    pg = ctx.new_page()
    pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
    pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(300)
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    for h, f in ((1, 9), (2, 2), (3, 8)):
        pg.fill('#hive-id', str(h)); pg.wait_for_timeout(350); pg.fill('#frames', str(f))
        pg.locator('[data-action="save-hive"]').first.click(); pg.wait_for_timeout(400)
    pg.wait_for_timeout(2500)
    screens = {}
    screens['تبويب الخلايا'] = run_axe(pg, 'hives')
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الرئيسية').first.click(); pg.wait_for_timeout(1200)
    screens['الرئيسية'] = run_axe(pg, 'home')
    pg.locator('.bottom-nav-btn', has_text='المزيد').click(); pg.wait_for_timeout(400)
    pg.locator('#main-sidebar').get_by_text('الإعدادات').first.click(); pg.wait_for_timeout(600)
    screens['الإعدادات'] = run_axe(pg, 'settings')
    pg.locator('.mobile-nav-item, nav button').filter(has_text='الخلايا').first.click(); pg.wait_for_timeout(400)
    pg.locator('[data-action="start-round"]').click(); pg.wait_for_timeout(600)
    screens['جولة الفحص'] = run_axe(pg, 'round')
    allv = collections.defaultdict(lambda: {'n': 0, 'impact': '', 'help': '', 'screens': set(), 'ex': ''})
    for scr, vs in screens.items():
        print(f'\n== {scr}: {sum(v["n"] for v in vs)} عنصراً مخالفاً في {len(vs)} قاعدة')
        for v in sorted(vs, key=lambda v: {'critical':0,'serious':1,'moderate':2,'minor':3}.get(v['impact'], 4)):
            print(f"  [{v['impact']}] {v['id']} ×{v['n']} — {v['help']}  مثال: {v['ex'][0] if v['ex'] else ''}")
    b.close()
