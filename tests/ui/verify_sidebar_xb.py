import os as _os; VT_ROOT = _os.path.abspath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", ".."))
# Structure Strikes sidebar = the Dealer Strike Board: high-exposure strikes, key control strikes, dealer Greeks through the session, ranked RIGHT NOW + per-book Greek confirmation; alert bar on every page.
import sys, json, re; sys.path.insert(0, (VT_ROOT + "/tests/ui"))
from playwright.sync_api import sync_playwright
import shots
LP = json.load(open((VT_ROOT + "/preview/synthetic_lens_payloads.json"))); SP = json.load(open((VT_ROOT + "/preview/synthetic_scoped_payload.json"))); CARD = json.load(open((VT_ROOT + "/preview/synthetic_mbmodel_payload.json")))
F = []
def chk(c, m):
    if not c: F.append(m)
def push(pg, key, mode):
    d = LP[key]; pg.evaluate("([s,m])=>window.VT_SCOPE.apply(s.ticker,m,s.family)", [d["scope"], mode]); pg.evaluate("(j)=>window.onMultibook(j)", json.dumps(d["multibook"])); pg.evaluate("(j)=>window.onStrikeLens(j)", json.dumps(d["lens"]))
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=__import__("os").environ.get("PW_CHROME", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"), headless=True, args=["--no-sandbox"])
    for (W, H, vp, dpr) in [(1700, 1000, "desktop", 1), (390, 844, "mobile", 2)]:
        pg = b.new_context(viewport={"width": W, "height": H}, device_scale_factor=dpr).new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); shots.load(pg)
        pg.click('[data-page="vt-page-ss"]'); pg.wait_for_timeout(300)
        heads = lambda: [x.replace("\n", " ").lower() for x in pg.eval_on_selector_all("#vt-sidebar-xb .vt-ssb-s h5", "e=>e.map(x=>x.innerText)")]
        h = heads(); chk(len(h) == 4 and "high exposure" in h[0] and "key control" in h[1] and "dealer greeks through the session" in h[2] and "right now" in h[3], f"{vp}: four sections in order {h}")
        t = pg.inner_text("#vt-sidebar-xb"); chk("Session Greek tracking is a Multi-Book" in t, "single: session tracking stated unavailable"); chk(pg.locator(".vt-ssb-rk li").count() >= 1, "single: ranked alerts"); chk("NQ" not in t and "ES " not in t, "no futures content in Single-Book")
        chk(pg.locator("#vt-sidebar").evaluate("e=>e.getBoundingClientRect().width") > 200 or vp == "mobile", "sidebar visible on Structure Strikes")
        # ---- family
        pg.evaluate("(j)=>window.onMultibookModel(j)", json.dumps(CARD)); push(pg, "NQ_family", "family"); pg.evaluate("(j)=>window.onScopedInsight(j)", json.dumps(SP["family"])); pg.wait_for_timeout(300)
        t = pg.inner_text("#vt-sidebar-xb"); su = t.lower(); chk("multibook_v1" not in t and "primary book detail" not in su and "scoped read" not in su, "no scope line / scoped read / primary book detail")
        tags = pg.evaluate("VT_SIDEBAR.alerts().map(a=>a.tag)"); chk({"GAMMA", "ZERO-GAMMA", "HEDGE FLOW"} <= set(tags), f"alerts {tags}")
        chk("charm is" in su and "vanna × charm" in su and "into the close" in su and "tracking 09:30 et" in su, "session charm tracking + interaction + window")
        chk(pg.locator(".vt-xb-sp .l").count() == 1 and pg.locator(".vt-xb-gr").count() >= 3, "charm series line + per-Greek strengthening/fading")
        n = pg.locator("#vt-sidebar-xb .vt-ssb-s").first.locator("tbody tr").count(); chk(n >= 3, f"high-exposure strikes listed ({n})")
        sev = pg.eval_on_selector_all(".vt-ssb-rk li", "e=>e.map(x=>+x.className.match(/s(\\d)/)[1])"); chk(sev == sorted(sev, reverse=True), f"alerts ranked by severity {sev}")
        lv = pg.eval_on_selector_all("#vt-sidebar-xb .vt-ssb-s:nth-of-type(2) tbody tr td.n:nth-child(2)", "e=>e.map(x=>x.textContent)"); chk(len(lv) >= 3 and all(re.match(r"^NQ \$[\d,]+(\.\d+)?$", x) or re.match(r"^[A-Z/_]+ \$[\d,.]+ / NQ \$[\d,.]+$", x) for x in lv), f"levels {lv}")
        chk(any(" / NQ $" in x for x in lv), "strike / futures format")
        rows = pg.locator(".vt-ssb-cf tbody tr:not(.all)").count(); chk(rows == pg.evaluate("VT_LENS.lens.books.filter(b=>b.convertible&&b.insight&&(b.insight.intraday.ok||b.insight.swinging.ok)).length") and rows >= 2, f"Greek confirmation: one row per book ({rows})"); chk(pg.locator(".vt-ssb-cf tr.all").count() == 1, "ALL BOOKS row")
        chk(pg.locator(".vt-ssb-cf tbody tr:not(.all)").first.locator("td").count() == 6, "5 Greeks + confirms per book")
        shots.shot(pg, 8, "NQ_family_sidebar_xbook", vp, locator="#vt-sidebar")
        # ---- the alert bar is on EVERY page
        for page in ["vt-page-main", "vt-page-ss", "vt-page-pricing", "vt-page-greeks"]:
            pg.click(f'[data-page="{page}"]'); pg.wait_for_timeout(250); chk(pg.is_visible("#vt-alertbar") and "RIGHT NOW" in pg.inner_text("#vt-alertbar"), f"alert bar visible on {page}")
        pg.click('[data-page="vt-page-main"]'); pg.wait_for_timeout(200); shots.shot(pg, 8, "NQ_family_alertbar_main", vp)
        # ---- single again: the family-only content disappears
        pg.click('[data-page="vt-page-ss"]'); pg.evaluate("window.VT_SCOPE.apply('QQQ','single')"); pg.wait_for_timeout(250); t = pg.inner_text("#vt-sidebar-xb"); chk(pg.locator(".vt-ssb-cf tr.all").count() == 0 and "NQ" not in t, "back to Single-Book: no cross-book / futures content")
        chk(not errs, f"errors {errs}")
    b.close()
print("FAILURES:", F or "none")
