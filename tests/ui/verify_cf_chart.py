import os as _os; VT_ROOT = _os.path.abspath(_os.path.join(_os.path.dirname(_os.path.abspath(__file__)), "..", ".."))
# Chart Factors = pure candlestick chart + trade playbooks (Entry / Stop / TP1-3). No heat, no order-book layers, three views only.
import sys, json; sys.path.insert(0, VT_ROOT + "/tests/ui")
from playwright.sync_api import sync_playwright
import shots
LP = json.load(open(VT_ROOT + "/preview/synthetic_lens_payloads.json")); F = []
def chk(c, m):
    if not c: F.append(m)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path=_os.environ.get("PW_CHROME", "/opt/pw-browsers/chromium-1194/chrome-linux/chrome"), headless=True, args=["--no-sandbox"])
    pg = b.new_context(viewport={"width": 1500, "height": 1000}).new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); shots.load(pg)
    d = LP["NQ_family"]; pg.evaluate("([s])=>window.VT_SCOPE.apply(s.ticker,s.mode==='family'?'family':'multi_book',s.family)", [d["scope"]])
    pg.evaluate("(j)=>window.onMultibook(j)", json.dumps(d["multibook"])); pg.evaluate("(j)=>window.onStrikeLens(j)", json.dumps(d["lens"]))
    pg.click('[data-page="vt-page-cf"]'); pg.wait_for_timeout(600)
    chk(pg.locator("#vt-cf canvas").count() == 1, "one canvas (no heat / overlay canvases)")
    chk(pg.evaluate("typeof window.CFGL === 'undefined'") and pg.locator("#vt-cf [data-lay], #vt-cf .vt-cf-set, #vt-cf #vt-cf-metrics").count() == 0, "no heatmap controls or renderer")
    chk(pg.locator("#vt-cfx-tabs button").count() == 3, "three views only")
    T = pg.evaluate("VT_CF.trades()"); chk(len(T) == 4 and {t["hz"] for t in T} == {"intraday", "swinging"}, f"2 playbooks per horizon ({len(T)})")
    for t in T:
        e, s, tp = t["entry"], t["stop"], [x["px"] for x in t["tps"]]; long = t["dir"] > 0
        chk(len(tp) == 3 and all(((x - e) > 0) == long for x in tp) and ((s - e) < 0) == long, f"{t['key']}: stop opposite, 3 take-profits in trade direction")
        chk(all((tp[i + 1] - tp[i]) * (1 if long else -1) > 0 for i in range(2)), f"{t['key']}: TPs ascending in distance")
    pb = pg.evaluate("VT_CF.state.pb"); chk(abs(pb["spot"] - d["chart"]["axis"]["spot"]) < 400, "levels are in the family's futures prices")
    side = pg.inner_text("#vt-cfx-side"); chk(all(w.lower() in side.lower() for w in ("Entry", "Stop", "TP1", "TP2", "TP3", "Expected R", "P(touch", "Invalidated by")), "insights panel shows the ladder and its data")
    pg.click('[data-tab="payoff"]'); pg.wait_for_timeout(200); chk(pg.evaluate("VT_CF.state.tab") == "payoff", "payoff view"); po = pg.evaluate("VT_CF.payoff(VT_CF.active())"); chk(abs(sum(r["p"] for r in po["rows"]) - 1) < 1e-6, "outcome probabilities sum to 1")
    pg.click('[data-tab="all"]'); pg.wait_for_timeout(200); chk(pg.evaluate("VT_CF.state.g.lines") >= 12, "all-levels view draws every playbook"); chk(pg.is_hidden("#vt-cfx-tr"), "trade selector hidden in all-levels")
    pg.click('[data-tab="trade"]'); pg.click('[data-hz="swinging"]'); pg.wait_for_timeout(200); chk(pg.evaluate("VT_CF.active().hz") == "swinging", "horizon switch")
    pg.click('#vt-cfx-tr button:nth-child(2)'); pg.wait_for_timeout(200); chk(pg.evaluate("VT_CF.active().i") == 1, "second playbook selectable")
    pg.mouse.move(400, 500); pg.wait_for_timeout(300)
    chk(pg.evaluate("document.documentElement.scrollWidth") <= 1502, "no horizontal scroll")
    for W in (1100, 1366):
        pg.set_viewport_size({"width": W, "height": 900}); pg.wait_for_timeout(500); chk(pg.evaluate("(()=>{const c=document.getElementById('vt-cfx-cv').getBoundingClientRect(),m=document.querySelector('.vt-cfx-cw').getBoundingClientRect();return c.right<=m.right+1&&c.width>300})()"), f"{W}px: canvas fits")
    pg.evaluate("window.VT_SCOPE.apply('NDX','multi_book','NQ')"); pg.evaluate("(j)=>window.onStrikeLens(j)", json.dumps(d["lens"])); pg.wait_for_timeout(300)
    chk(pg.evaluate("VT_CF.state.pb.id") == "NDX", "an index selection draws that index's own playbooks")
    chk(not errs, f"errors {errs}"); b.close()
print("FAILURES:", F or "none")
