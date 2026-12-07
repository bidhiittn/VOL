import os as _os; VT_ROOT = _os.path.abspath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", ".."))
# Structure Strikes page: Vol Structure tables + compact Intraday/Weekly cards (price targets / important strikes / entry targets) + sidebar; moved/renamed pages.
import sys, json; sys.path.insert(0, (VT_ROOT + "/tests/ui"))
from playwright.sync_api import sync_playwright
import shots
LP = json.load(open((VT_ROOT + "/preview/synthetic_lens_payloads.json"))); F = []
def chk(c, m):
    if not c: F.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=_os.environ.get("PW_CHROME", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"), headless=True, args=["--no-sandbox"])
    for (W, H, vp, dpr) in [(1700, 1000, "desktop", 1), (390, 844, "mobile", 2)]:
        pg = b.new_context(viewport={"width": W, "height": H}, device_scale_factor=dpr).new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); shots.load(pg)
        nav = pg.eval_on_selector_all(".vt-nav-link", "e=>e.map(x=>x.textContent.trim().toLowerCase())"); chk(nav == ["volatility analysis", "structure strikes", "strikedemand", "greeks", "chart factors"], f"nav {nav}")
        chk(pg.locator("#vt-page-main #vt-sidebar, #vt-page-main #vt-insight-current").count() == 0, "sidebar + vol structure left Volatility Analysis")
        d = LP["ES_multi_SPX"]; pg.evaluate("([s])=>window.VT_SCOPE.apply(s.ticker,'multi_book',s.family)", [d["scope"]]); pg.evaluate("(j)=>window.onMultibook(j)", json.dumps(d["multibook"])); pg.evaluate("(j)=>window.onStrikeLens(j)", json.dumps(d["lens"]))
        pg.click('[data-page="vt-page-ss"]'); pg.wait_for_timeout(400)
        chk(pg.locator("#vt-page-ss #vt-insight-current").count() == 1 and pg.locator("#vt-page-ss #vt-insight-log").count() == 1, "the two vol-structure tables are on Structure Strikes")
        chk(pg.locator("#vt-ss-struct .vt-ss-card").count() == 2, "intraday + weekly cards")
        g = pg.eval_on_selector_all("#vt-ss-struct .vt-ss-card:first-child .vt-ss-g", "e=>e.map(x=>x.childNodes[0].textContent.trim().toLowerCase())"); chk(g == ["price targets", "important strikes", "entry targets"], f"card groups {g}")
        chk(pg.locator("#vt-page-ss #vt-sidebar .vt-ssb-s").count() == 4, "dealer strike board: 4 sections")
        chk(pg.evaluate("document.documentElement.scrollWidth") <= W + 2, "no horizontal scroll")
        pg.click('[data-page="vt-page-pricing"]'); pg.wait_for_timeout(300); t = pg.inner_text("#vt-page-pricing"); chk("Thesis & Risk" in t and "Distribution model" not in t and pg.locator("#vt-page-pricing #vt-sidebar").count() == 0, "StrikeDemand = thesis & risk only")
        pg.click('[data-page="vt-page-greeks"]'); pg.wait_for_timeout(300); chk(pg.locator("#vt-page-greeks .vt-page-side").count() == 0, "Greeks has no sidebar")
        shots.shot(pg, 13, "structure_strikes", vp) if (pg.click('[data-page="vt-page-ss"]') or True) else None
        chk(not errs, f"page errors {errs}")
    b.close()
print("FAILURES:", F or "none")
