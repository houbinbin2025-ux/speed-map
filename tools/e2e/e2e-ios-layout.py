# iOS 真机横屏专项回归（12-07 深度审查硬防线）：
# 覆盖 956×440 (iPhone 16 Pro Max)、932×430、844×390、667×375 英文满载顶栏 + 底部导航条：
#   1. 岛首页 theme-color 与 body 底色同步为天空色 #79bdf9（防止 iOS Safari 顶部栏被染成 #1b1d22 黑条）；
#   2. 底部 .w-mini 两行不超过 112px、不与 .w-lead 重叠，且在 956/932/844 宽下 scrollWidth <= clientWidth（禁止盒内切半字）；
#   3. 品牌标题在 956/932/844 宽下不截断，备份提醒不挤顶栏，设置齿轮贴右上角、0 重叠、0 出屏、0 报错；
#   4. 预览标带屏显版本号且英文日无漏翻。
# 用法：python3 tools/e2e/e2e-ios-layout.py <项目根> [截图目录]
import sys, os, http.server, socketserver, threading, pathlib
from playwright.sync_api import sync_playwright

root = pathlib.Path(sys.argv[1]).resolve()
out = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path('/tmp/e2e-ios-layout')
out.mkdir(parents=True, exist_ok=True)

os.chdir(root)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = socketserver.TCPServer(('127.0.0.1', 0), Q)
port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()

CASES = [
    ('956x440-16pm', 956, 440, 62, 62, True, True, 280),
    ('932x430-15pm', 932, 430, 59, 59, True, True, 280),
    ('844x390-14',   844, 390, 47, 47, True, True, 264),
    ('812x375-mini', 812, 375, 44, 44, True, True, 264),
    ('667x375-se',   667, 375, 16, 16, False, False, 206),
]

fails = []
def check(ok, msg):
    print(('ok  ' if ok else 'FAIL'), msg)
    if not ok: fails.append(msg)

with sync_playwright() as p:
    b = __import__('quiet').launch(p)
    for name, w, h, padL, padR, must_full_brand, must_no_mini_scroll, expect_lead_w in CASES:
        pg = b.new_page(viewport={'width': w, 'height': h}, has_touch=True)
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pg.add_init_script("""
            const _D = Date;
            window.Date = class extends _D {
                constructor(...a){ super(...(a.length ? a : ['2026-12-07T12:00:00'])); }
                static now(){ return new _D('2026-12-07T12:00:00').getTime(); }
            };
            localStorage.setItem('speedmap.v2.preview', JSON.stringify({
                v: 2, placedAt: 1, cards: {}, skills: {},
                mistakes: {a: {key:'a', uid:'3+4', a:3, op:'+', b:4, ans:7, L:0, passes:0, due:'2020-01-01', added:'2020-01-01'}},
                settings: {bilingual: true},
                lastBackup: new Date('2026-11-06T12:00:00').getTime()
            }));
            localStorage.setItem('speedmap.gems.preview', JSON.stringify({bag: {s: 5}, day: {}, claimed: {}}));
        """)
        pg.goto(f'http://127.0.0.1:{port}/v2/index.html', wait_until='networkidle')
        pg.add_style_tag(content=f':root{{--padL:{padL}px;--padR:{padR}px}}')
        pg.wait_for_timeout(350)
        pg.screenshot(path=str(out / f'{name}.png'))
        r = pg.evaluate("""() => {
            const meta = document.getElementById('themeMeta');
            const bg = getComputedStyle(document.body).backgroundColor;
            const brandB = document.querySelector('.isl-top .brand b');
            const pre = document.getElementById('preBadge');
            const ver = document.getElementById('preVer');
            const bk = document.getElementById('backupHint');
            const fg = document.getElementById('btnForge');
            const ms = document.getElementById('btnMist');
            const gr = document.getElementById('gear');
            const mini = document.querySelector('.w-mini');
            const lead = document.getElementById('lead');
            const tops = ['.brand', '#preBadge', '#btnForge', '#btnMist', '#gear']
                .map(s => document.querySelector(s))
                .filter(el => el && !el.hidden && el.getBoundingClientRect().width > 0)
                .map(el => { const b = el.getBoundingClientRect(); return {id: el.id || el.className, l: b.left, r: b.right, t: b.top, b: b.bottom}; });
            let overlaps = [];
            for (let i = 0; i < tops.length; i++) for (let j = i + 1; j < tops.length; j++) {
                const a = tops[i], b = tops[j];
                if (a.r > b.l + 0.5 && b.r > a.l + 0.5 && a.b > b.t + 0.5 && b.b > a.t + 0.5) overlaps.push([a.id, b.id]);
            }
            const mr = mini.getBoundingClientRect(), lr = lead.getBoundingClientRect(), grr = gr.getBoundingClientRect();
            return {
                lang: document.documentElement.lang,
                theme: meta ? meta.content : '',
                bg,
                preText: pre ? pre.textContent.trim() : '',
                verText: ver ? ver.textContent.trim() : '',
                bkText: bk ? bk.textContent.trim() : '',
                brandTrunc: brandB && getComputedStyle(brandB).display !== 'none' ? brandB.scrollWidth > brandB.clientWidth + 1 : false,
                brandSW: brandB ? Math.round(brandB.scrollWidth) : 0,
                brandCW: brandB ? Math.round(brandB.clientWidth) : 0,
                miniSW: Math.round(mini.scrollWidth),
                miniCW: Math.round(mini.clientWidth),
                miniH: Math.round(mr.height),
                miniR: Math.round(mr.right),
                leadL: Math.round(lr.left),
                leadW: Math.round(lr.width),
                gearR: Math.round(grr.right),
                vw: innerWidth,
                overlaps
            };
        }""")
        check(not errs, f'{name} 控制台无报错: {errs}')
        check(r['lang'] == 'en', f'{name} 英文日生效: {r["lang"]}')
        check(r['theme'] == '#79bdf9' and r['bg'] == 'rgb(121, 189, 249)', f'{name} 岛首页天空主题色同步: theme={r["theme"]} bg={r["bg"]}')
        check('Preview' in r['preText'] and (w <= 820 or 'v' in r['verText']) and not any('\u4e00' <= c <= '\u9fff' for c in r['preText']), f'{name} 预览标含版本号且无中文: {r["preText"]}')
        check(not r['overlaps'], f'{name} 顶栏无重叠: {r["overlaps"]}')
        check(r['gearR'] <= r['vw'] - padR + 1, f'{name} 齿轮贴右安全区内: gearR={r["gearR"]} lim={r["vw"]-padR}')
        if must_full_brand:
            check(not r['brandTrunc'], f'{name} 品牌标题完整不截断: sw={r["brandSW"]} cw={r["brandCW"]}')
        check(r['leadW'] == expect_lead_w, f'{name} .w-lead 宽命中预期档位: {r["leadW"]} == {expect_lead_w}')
        check(r['miniH'] < 112, f'{name} .w-mini 不超两行: h={r["miniH"]}')
        check(r['miniR'] <= r['leadL'] - 10, f'{name} .w-mini 不压右下卡片(留白>=10px): miniR={r["miniR"]} leadL={r["leadL"]}')
        if must_no_mini_scroll:
            check(r['miniSW'] <= r['miniCW'] + 1, f'{name} .w-mini 14 按钮全可见零裁半字: sw={r["miniSW"]} cw={r["miniCW"]}')
        pg.close()
    b.close()
srv.shutdown()
print('失败数:', len(fails))
sys.exit(1 if fails else 0)
