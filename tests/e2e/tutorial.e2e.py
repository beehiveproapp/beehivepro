from playwright.sync_api import sync_playwright
def run(w, h, tag):
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={'width':w,'height':h}, device_scale_factor=2, locale='ar')
        pg = ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.goto('http://127.0.0.1:5173/', wait_until='networkidle')
        pg.wait_for_timeout(800)
        print(f'--- {tag} {w}x{h}: نافذة المزامنة ظاهرة؟', pg.evaluate("getComputedStyle(document.getElementById('firebase-modal')).display"),
              '| الجولة نشطة؟', pg.evaluate("document.getElementById('tutorial-dialog').classList.contains('active')"))
        pg.get_by_text('تخطي الآن واستخدام محلياً').click(); pg.wait_for_timeout(1500)
        active = pg.evaluate("document.getElementById('tutorial-dialog').classList.contains('active')")
        print('بعد تخطي المزامنة: الجولة نشطة؟', active)
        step = 0
        while pg.evaluate("document.getElementById('tutorial-dialog').classList.contains('active')") and step < 8:
            step += 1
            pg.wait_for_timeout(900)
            info = pg.evaluate("""() => { const d = document.getElementById('tutorial-dialog').getBoundingClientRect();
                const t = document.getElementById('tutorial-spotlight'); const on = t && getComputedStyle(t).display !== 'none'; const r = on ? t.getBoundingClientRect() : null;
                const cs = t ? getComputedStyle(t) : null;
                const vw = innerWidth, vh = innerHeight;
                return { title: document.getElementById('tutorial-title').textContent,
                  dialog: [d.left, d.top, d.right, d.bottom].map(Math.round), dialogOverflow: d.top < 0 || d.bottom > vh || d.left < 0 || d.right > vw,
                  target: r ? [r.left, r.top, r.right, r.bottom].map(Math.round) : null,
                  targetVisible: r ? (r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < vh && cs.visibility !== 'hidden') : null,
                  overlap: r ? !(r.bottom <= d.top || r.top >= d.bottom || r.right <= d.left || r.left >= d.right) : null,
                  sw: document.documentElement.scrollWidth, atTop: document.getElementById('tutorial-dialog').classList.contains('at-top'), tab: (document.querySelector('.bottom-nav-btn.active, .tab-button.active')||{dataset:{}}).dataset.tab }; }""")
            print(step, info)
            pg.screenshot(path=f'/tmp/shots/tut-{tag}-{step}.png')
            pg.locator('#tutorial-next').click()
        pg.wait_for_timeout(600)
        print('بعد الانتهاء: التبويب', pg.evaluate("(document.querySelector('.bottom-nav-btn.active, .tab-button.active')||{dataset:{}}).dataset.tab"), '| الجولة نشطة؟', pg.evaluate("document.getElementById('tutorial-dialog').classList.contains('active')"), '| localStorage', pg.evaluate("localStorage.getItem('hasSeenTutorial')"))
        print('JS errors:', errs[:3])
        b.close()
run(360, 740, 'm'); run(320, 640, 's'); run(1280, 800, 'd')
