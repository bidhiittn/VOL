import os as _os; VT_ROOT = _os.path.abspath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", ".."))
# Structural regime engine: two 2D models + 3-column deck, no 3D/PCA remnants, all locked to one bar index, no runtime errors.
import sys; sys.path.insert(0, VT_ROOT + "/tests/ui")
from playwright.sync_api import sync_playwright
import shots
F = []
def chk(c, m):
    if not c: F.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=_os.environ.get("PW_CHROME", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"), headless=True, args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1500, "height": 1000}).new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); shots.load(pg); pg.wait_for_timeout(500); pg.evaluate("VT_REGIME.state.paused = true")
    chk(pg.locator("#vt-section-pca-regime canvas").count() == 3 and pg.locator("#vt-rg-d1, #vt-rg-d3").count() == 2 and pg.locator("#vt-rg-d2, .vt-rg-t").count() == 0, "three canvases (matrix, manifold, drift) + two deck columns, no variable shift table")
    chk(pg.evaluate("typeof window.__pca === 'undefined' && typeof PcaBiplotPanel === 'undefined'") and pg.locator(".vt-pca-biplot, .vt-pca-insights").count() == 0, "no 3D PCA / GMM remnants")
    a, c = [pg.locator(f"#vt-rg-w{i}").bounding_box() for i in (1, 2)]; chk(abs(a["width"] - c["width"]) < 4 and a["x"] > c["x"] and abs(a["y"] - c["y"]) < 40, f"50/50 side by side, Model 02 left of Model 01 ({a['width']:.0f} / {c['width']:.0f})")
    chk(pg.evaluate("getComputedStyle(document.querySelector('.vt-rg-model')).borderRadius") in ("0px", ""), "square borders")
    chk(pg.locator("#vt-rg-d1 .vt-rg-pbars > div").count() == 4 and pg.locator("#vt-rg-d3 .vt-rg-pers i").count() == 15, "deck contents (4 bars, 15-bar persistence)")
    def bar(): return pg.evaluate("[VT_REGIME.state.idx, document.getElementById('vt-rg-d1').textContent.match(/BAR (\\d+)/)[1] * 1 - 1, +document.getElementById('vt-rg-scrub').value - 1]")
    chk(pg.locator("#vt-rg-inst, #vt-rg-scen, #vt-rg-play").count() == 0, "no instrument / scenario / play controls (the terminal's own ticker + scope drive the engine)")
    sigs = {}
    for tk, mode, fam in (("NQ", "family", "NQ"), ("NDX", "multi_book", "NQ"), ("SPX", "single", None), ("QQQ", "single", None)):
        pg.evaluate("([t,m,f])=>window.VT_SCOPE.apply(t,m,f)", [tk, mode, fam]); pg.wait_for_timeout(200)
        sigs[tk] = pg.evaluate("VT_REGIME.state.D.val.netGex.slice(-5).join()"); chk(tk in pg.inner_text("#vt-rg-scope") and pg.evaluate("VT_REGIME.state.sc.mode") == mode, f"{tk}: follows the terminal scope ({mode})")
        pg.fill("#vt-rg-scrub", "120"); pg.dispatch_event("#vt-rg-scrub", "input"); x = bar(); chk(x[0] == x[1] == x[2] == 119, f"{tk}: models, deck and scrubber on the same bar {x}")
    chk(len(set(sigs.values())) == 4, "each scope gets its own series")
    pg.evaluate("VT_SCOPE.apply('NQ','family','NQ')"); pg.wait_for_timeout(200); pg.click("#vt-rg-last"); v0 = pg.evaluate("VT_REGIME.state.D.val.netGex.slice(-3).join()"); pg.evaluate("VT_REGIME.tick(true)"); v1 = pg.evaluate("VT_REGIME.state.D.val.netGex.slice(-3).join()"); chk(v0 != v1 and bar()[0] == 239, "synthetic series keeps running and follows the latest bar")
    pg.fill("#vt-rg-scrub", "100"); pg.dispatch_event("#vt-rg-scrub", "input"); pg.evaluate("VT_REGIME.tick(true)"); chk(bar()[0] == 98, "scrubbed bar stays on the same bar while the series runs")
    chk(pg.locator("#vt-rg-bk").count() == 0, "drift bias lives on Model 02 as one multi-line plot")
    chk(pg.evaluate("(()=>{const b=VT_REGIME.biasAt(100);return ['net','itmc','atmc','otmc','itmp','atmp','otmp'].every(k=>isFinite(b[k])) && !('ON' in b)})()"), "bias = net + ITM / ATM / OTM calls and puts (no session split)")
    chk(pg.evaluate("['CONFIRMS','CONTRADICTS','MIXED','LEANS BULLISH','LEANS BEARISH','NEUTRAL'].includes(VT_REGIME.confirm(100).l)") and "REGIME CONFIRMATION" in pg.inner_text("#vt-rg-d1"), "regime confirmation add-on shown in the deck")
    chk(pg.locator("#vt-rg-flt [data-f]").count() == 6 and pg.locator("#vt-rg-flt .on").count() == 6, "six drift filters (ITM / ATM / OTM calls and puts), all on by default")
    for k in ("itmc", "atmc", "itmp", "atmp", "otmp"): pg.click(f'#vt-rg-flt [data-f="{k}"]')
    chk(pg.evaluate("VT_REGIME.state.D.bias.every(q=>Math.abs(q.net-q.otmc)<1e-9)"), "net drift = only the selected filter (OTM calls)")
    c1 = pg.evaluate("Array.from({length:240},(_,t)=>VT_REGIME.confirm(t).d).join('|')"); chk("1 selected" in c1 or "/ 1 " in c1 or "calls" in c1, "confirmation uses only the selected buckets")
    pg.click('#vt-rg-flt [data-f="otmc"]'); chk(pg.evaluate("VT_REGIME.confirm(100).l") == "NO FILTER", "no filter selected is reported")
    for k in ("itmc", "atmc", "otmc", "itmp", "atmp", "otmp"): pg.click(f'#vt-rg-flt [data-f="{k}"]')
    seen = set(pg.evaluate("Array.from({length:240},(_,t)=>VT_REGIME.confirm(t).l)")); chk(len(seen) >= 2, f"confirmation varies with the data ({seen})")
    pg.locator("#vt-rg-c2").scroll_into_view_if_needed(); box = pg.locator("#vt-rg-c2").bounding_box(); pg.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + 100); x = bar(); chk(x[0] == x[1] and 80 < x[0] < 140, f"click-scrub on Model 02 ({x})")
    pg.mouse.move(box["x"] + 60, box["y"] + 100); pg.mouse.down(); pg.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + 110, steps=6); pg.mouse.up(); x = bar(); chk(x[0] == x[1] and x[0] > 150, f"drag-scrub ({x})")
    pg.locator("#vt-rg-c1").scroll_into_view_if_needed(); c1 = pg.locator("#vt-rg-c1").bounding_box(); pt = pg.evaluate("(()=>{const D=VT_REGIME.state.D,G=VT_REGIME.state.g1,t=30;return [G.tx(D.X[t]),G.ty(D.Y[t])]})()"); pg.mouse.move(c1["x"] + pt[0], c1["y"] + pt[1]); pg.wait_for_timeout(80)
    chk(pg.evaluate("VT_REGIME.state.hover") == 30 and pg.is_visible("#vt-rg-tip"), "hover inspection"); pg.mouse.click(c1["x"] + pt[0], c1["y"] + pt[1]); chk(bar()[0] == 30, "click-to-scrub on Model 01")
    for k in ("vec", "trail", "spark"): pg.click(f"#vt-rg-{k}"); pg.click(f"#vt-rg-{k}")
    pg.click("#vt-rg-next"); pg.click("#vt-rg-prev"); chk(bar()[0] == 30, "+1 / -1 stepping")
    pg.fill("#vt-rg-scrub", "200"); pg.dispatch_event("#vt-rg-scrub", "input"); res = {}
    for s in ("0.70", "1.40"): pg.evaluate("v=>{const e=document.getElementById('vt-rg-str');e.value=v;e.dispatchEvent(new Event('input'))}", s); res[s] = pg.evaluate("[VT_REGIME.state.D.P.map(p=>p.map(v=>v.toFixed(3)).join()).join('|'), document.getElementById('vt-rg-strv').textContent, document.getElementById('vt-rg-d3').textContent.match(/vs trigger (\\d+)/)[1]]")
    chk(res["0.70"][0] != res["1.40"][0] and res["0.70"][1] == "0.70x" and res["1.40"][1] == "1.40x" and res["0.70"][2] != res["1.40"][2], "STRICTNESS changes posteriors, label and thresholds")
    chk(abs(pg.evaluate("VT_REGIME.post(0,0,1,50,1).reduce((a,b)=>a+b,0)") - 1) < 1e-9, "posterior sums to 1")
    pg.set_viewport_size({"width": 820, "height": 900}); pg.wait_for_timeout(400); chk(pg.evaluate("document.documentElement.scrollWidth") <= 830, "no horizontal scroll at narrow width")
    shots.shot(pg, 8, "regime_engine", {"width": 1500, "height": 1000}, locator="#vt-section-pca-regime") if hasattr(shots, "shot") else None
    chk(not errs and pg.evaluate("VT_REGIME.state.errs") == 0, f"no runtime errors {errs[:3]}")
    b.close()
print("FAILURES:", "none" if not F else F)
