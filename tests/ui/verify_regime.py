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
    pg = b.new_context(viewport={"width": 1500, "height": 1000}).new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None); shots.load(pg); pg.wait_for_timeout(500)
    chk(pg.locator("#vt-section-pca-regime canvas").count() == 2 and pg.locator("#vt-rg-d1, #vt-rg-d2, #vt-rg-d3").count() == 3, "two canvases + three deck columns")
    chk(pg.evaluate("typeof window.__pca === 'undefined' && typeof PcaBiplotPanel === 'undefined'") and pg.locator(".vt-pca-biplot, .vt-pca-insights").count() == 0, "no 3D PCA / GMM remnants")
    a, c = [pg.locator(f"#vt-rg-w{i}").bounding_box() for i in (1, 2)]; chk(abs(a["width"] - c["width"]) < 4 and a["x"] < c["x"], f"50/50 side by side ({a['width']:.0f} / {c['width']:.0f})")
    chk(pg.evaluate("getComputedStyle(document.querySelector('.vt-rg-model')).borderRadius") in ("0px", ""), "square borders")
    chk(pg.locator("#vt-rg-d2 tbody tr").count() == 8 and pg.locator("#vt-rg-d1 .vt-rg-pbars > div").count() == 4 and pg.locator("#vt-rg-d3 .vt-rg-pers i").count() == 15, "deck contents (8 rows, 4 bars, 15-bar persistence)")
    def bar(): return pg.evaluate("[VT_REGIME.state.idx, document.getElementById('vt-rg-d1').textContent.match(/BAR (\\d+)/)[1] * 1 - 1, +document.getElementById('vt-rg-scrub').value - 1]")
    for ins in ("NQ", "ES", "SPX", "QQQ"):
        pg.select_option("#vt-rg-inst", ins)
        for sc in ("live", "cascade", "pin", "squeeze"):
            pg.select_option("#vt-rg-scen", sc); pg.fill("#vt-rg-scrub", "120"); pg.dispatch_event("#vt-rg-scrub", "input"); x = bar(); chk(x[0] == x[1] == x[2] == 119, f"{ins}/{sc}: models, deck and scrubber on the same bar {x}")
    box = pg.locator("#vt-rg-c2").bounding_box(); pg.mouse.click(box["x"] + box["width"] * 0.5, box["y"] + 100); x = bar(); chk(x[0] == x[1] and 100 < x[0] < 140, f"click-scrub on Model 02 ({x})")
    pg.mouse.move(box["x"] + 60, box["y"] + 100); pg.mouse.down(); pg.mouse.move(box["x"] + box["width"] * 0.8, box["y"] + 110, steps=6); pg.mouse.up(); x = bar(); chk(x[0] == x[1] and x[0] > 150, f"drag-scrub ({x})")
    c1 = pg.locator("#vt-rg-c1").bounding_box(); pt = pg.evaluate("(()=>{const D=VT_REGIME.state.D,G=VT_REGIME.state.g1,t=30;return [G.tx(D.X[t]),G.ty(D.Y[t])]})()"); pg.mouse.move(c1["x"] + pt[0], c1["y"] + pt[1]); pg.wait_for_timeout(80)
    chk(pg.evaluate("VT_REGIME.state.hover") == 30 and pg.is_visible("#vt-rg-tip"), "hover inspection"); pg.mouse.click(c1["x"] + pt[0], c1["y"] + pt[1]); chk(bar()[0] == 30, "click-to-scrub on Model 01")
    for k in ("vec", "trail", "spark"): pg.click(f"#vt-rg-{k}"); pg.click(f"#vt-rg-{k}")
    pg.click("#vt-rg-next"); pg.click("#vt-rg-prev"); chk(bar()[0] == 30, "+1 / -1 stepping")
    pg.fill("#vt-rg-scrub", "200"); pg.dispatch_event("#vt-rg-scrub", "input"); res = {}
    for s in ("0.70", "1.40"): pg.evaluate("v=>{const e=document.getElementById('vt-rg-str');e.value=v;e.dispatchEvent(new Event('input'))}", s); res[s] = pg.evaluate("[VT_REGIME.state.D.P.map(p=>p.map(v=>v.toFixed(3)).join()).join('|'), document.getElementById('vt-rg-strv').textContent, document.getElementById('vt-rg-d3').textContent.match(/vs trigger (\\d+)/)[1]]")
    chk(res["0.70"][0] != res["1.40"][0] and res["0.70"][1] == "0.70x" and res["1.40"][1] == "1.40x" and res["0.70"][2] != res["1.40"][2], "STRICTNESS changes posteriors, label and thresholds")
    pg.click("#vt-rg-play"); pg.wait_for_timeout(600); chk(pg.evaluate("VT_REGIME.state.play") is not None, "play advances"); pg.click("#vt-rg-play")
    roles = pg.eval_on_selector_all("#vt-rg-d2 .vt-rg-role", "e=>e.map(x=>x.textContent)"); chk(all(r in ("LEADING SHIFT", "CASCADE LOCK", "CONFIRMING", "NEUTRAL") for r in roles), "shift roles valid")
    chk(abs(pg.evaluate("VT_REGIME.post(0,0,1,50,1).reduce((a,b)=>a+b,0)") - 1) < 1e-9, "posterior sums to 1")
    pg.set_viewport_size({"width": 820, "height": 900}); pg.wait_for_timeout(400); chk(pg.evaluate("document.documentElement.scrollWidth") <= 830, "no horizontal scroll at narrow width")
    shots.shot(pg, 8, "regime_engine", {"width": 1500, "height": 1000}, locator="#vt-section-pca-regime") if hasattr(shots, "shot") else None
    chk(not errs and pg.evaluate("VT_REGIME.state.errs") == 0, f"no runtime errors {errs[:3]}")
    b.close()
print("FAILURES:", "none" if not F else F)
