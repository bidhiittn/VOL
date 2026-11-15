// cf_chart.js - Chart Factors: a pure candlestick chart carrying the best trade entries (Entry / Stop / TP1-TP3, each marked L = long or S = short) from the trade engine (trade_engine.js),
// which derives them from every model in the terminal and keeps only the top few that meet the 1:10 minimum reward-to-risk.
// No heatmap, no exposure colouring, no order-book layers. Candles are EXAMPLE data (cf_mock.js, anchored to the live spot); every price level
// comes from the model's level cards via VT_LENS.playbooks(), already mapped into the chart's axis space (futures for a family, the book's own prices for an index / ETF).
// Three views: Trade (candles + the selected playbook, shaded risk / reward zones), Payoff (outcome probabilities and expected R), All levels (every playbook on the candles).
(function () {
    'use strict';
    const S = { tab: 'trade', sel: 0, vol: true, bars: null, barsKey: '', mouse: null, hit: [], n: 0, off: 0, yz: 1, yo: 0, drag: null, dirty: true, pb: null, axis: null };
    const C = { bg: '#0a0e13', grid: '#161d26', txt: '#8a93a0', up: '#35d07f', dn: '#ff6b5e', entry: '#5aa9ff', longc: '#35d07f', shortc: '#ff6b5e', stop: '#ff6b5e', tp: '#35d07f', intra: '#5ad1e6', swing: '#b79cff', spot: '#e6edf3' };
    const root = () => document.getElementById('vt-cf'), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), nf = (v, tick) => v == null ? 'n/a' : v.toLocaleString('en-US', { minimumFractionDigits: tick && tick < 1 ? 2 : 0, maximumFractionDigits: tick && tick < 1 ? 2 : 0 });
    const hhmm = m => { m = Math.round(m); return String(Math.floor(m / 60) % 24).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'); };
    const trades = () => (S.pb ? S.pb.trades : []), active = () => trades()[S.sel] || trades()[0] || null, tag = t => t.side + t.rank, sideWord = t => t.dir > 0 ? 'LONG' : 'SHORT';
    const pc = v => v == null ? '–' : Math.round(v * 100) + '%', sg = (v, tick) => (v >= 0 ? '+' : '−') + nf(Math.abs(v), tick);

    const payoff = t => VT_TRADES.payoff(t);

    // ---- DOM
    function build() {
        const r = root(); if (!r || r.dataset.built) return; r.dataset.built = '1';
        r.innerHTML = '<div class="vt-cfx-bar"><span class="vt-cfx-seg" id="vt-cfx-tabs" role="tablist"></span><span class="vt-cfx-seg" id="vt-cfx-tr"></span>' +
            '<span id="vt-cfx-note" class="vt-cfx-nt"></span><label class="vt-cfx-vol"><input type="checkbox" id="vt-cfx-vol" checked> Volume</label><span class="vt-cfx-ex" title="Candles and volume are generated example data anchored to the live spot; every level is a real model output">example candles</span></div>' +
            '<div class="vt-cfx-main"><div class="vt-cfx-cw"><canvas id="vt-cfx-cv" role="img" aria-label="Candlestick chart with trade playbook levels"></canvas></div><aside class="vt-cfx-side" id="vt-cfx-side"></aside></div>' +
            '<div id="vt-cfx-empty" class="vt-lens-empty" hidden></div>';
        r.querySelector('#vt-cfx-vol').addEventListener('change', e => { S.vol = e.target.checked; S.dirty = true; });
        r.querySelector('#vt-cfx-tabs').addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) { S.tab = b.dataset.tab; ui(); } });
        r.querySelector('#vt-cfx-tr').addEventListener('click', e => { const b = e.target.closest('[data-sel]'); if (b) { S.sel = +b.dataset.sel; ui(); } });
        const cv = r.querySelector('#vt-cfx-cv');
        cv.addEventListener('mousemove', e => { const b = cv.getBoundingClientRect(); S.mouse = { x: e.clientX - b.left, y: e.clientY - b.top }; S.dirty = true; });
        cv.addEventListener('mouseleave', () => { S.mouse = null; S.drag = null; S.dirty = true; });
        // interaction: wheel = zoom time (Shift/Ctrl = zoom price), drag = pan time and price, double-click = reset
        const tot = () => (S.bars ? S.bars.length : 110);
        cv.addEventListener('wheel', e => { e.preventDefault(); const f = e.deltaY > 0 ? 1.15 : 1 / 1.15; if (e.shiftKey || e.ctrlKey) S.yz = clamp(S.yz * f, 0.25, 6); else { const n0 = S.n || tot(); S.n = clamp(Math.round(n0 * f), 15, tot()); S.off = clamp(S.off, 0, tot() - S.n); } S.dirty = true; }, { passive: false });
        cv.addEventListener('mousedown', e => { S.drag = { x: e.clientX, y: e.clientY, off: S.off, yo: S.yo }; cv.style.cursor = 'grabbing'; });
        window.addEventListener('mouseup', () => { S.drag = null; cv.style.cursor = 'crosshair'; });
        window.addEventListener('mousemove', e => { const d = S.drag, g = S.g; if (!d || !g) return; const n = S.n || tot(), stp = (g.x1 - g.x0) * g.fx / n; S.off = clamp(Math.round(d.off + (e.clientX - d.x) / stp), 0, tot() - n); S.yo = d.yo + (e.clientY - d.y) / (g.plotB - g.y0) * (g.hi - g.lo); S.dirty = true; });
        cv.addEventListener('dblclick', () => { S.n = 0; S.off = 0; S.yz = 1; S.yo = 0; S.dirty = true; });
        cv.style.cursor = 'crosshair';
        window.addEventListener('resize', () => { S.dirty = true; });
        if (window.ResizeObserver) new ResizeObserver(() => { S.dirty = true; }).observe(r.querySelector('.vt-cfx-cw'));
    }
    const seg = (items, cur, attr) => items.map(i => '<button type="button" class="' + (i.k === cur ? 'on' : '') + '" data-' + attr + '="' + i.k + '">' + i.l + '</button>').join('');
    function ui() {
        const r = root(); if (!r) return; build(); const pb = S.pb, T = trades(), has = T.length;
        r.querySelector('.vt-cfx-main').hidden = !has; const em = r.querySelector('#vt-cfx-empty'); em.hidden = !!has;
        if (!has) em.innerHTML = pb ? '<b>No entry qualifies.</b> ' + pb.considered + ' candidate entries were scored across ' + pb.models.length + ' models; ' + pb.passRR + ' have a target at 1:' + pb.minRR + ' or better, and none of those has positive model agreement and positive expected R. Nothing is drawn rather than a low-quality trade.' : 'Select an index, ETF or futures family with a Strike Lens to see trade entries.';
        r.querySelector('#vt-cfx-tabs').innerHTML = seg([{ k: 'trade', l: 'Trade' }, { k: 'payoff', l: 'Payoff' }, { k: 'all', l: 'All levels' }], S.tab, 'tab');
        const trs = r.querySelector('#vt-cfx-tr'); trs.hidden = S.tab === 'all'; trs.innerHTML = T.map((t, i) => ({ k: i, l: '<b class="' + (t.dir > 0 ? 'l' : 's') + '">' + t.side + '</b> #' + t.rank + ' <span>' + nf(t.entry, pb.tick) + '</span> <em>' + pc(t.pwin) + '</em>' })).map(x => '<button type="button" class="' + (x.k === S.sel ? 'on' : '') + '" data-sel="' + x.k + '">' + x.l + '</button>').join('');
        const note = r.querySelector('#vt-cfx-note'); note.textContent = pb ? 'Top ' + T.length + ' of ' + pb.passRR + ' entries at 1:' + pb.minRR + '+ (' + pb.considered + ' scored) · ranked by P(win)' : ''; side(); S.dirty = true;
    }
    function side() {
        const el = document.getElementById('vt-cfx-side'), t = active(), tk = S.pb && S.pb.tick; if (!el) return;
        if (S.tab === 'all') { el.innerHTML = '<div class="vt-cfx-h2">Selected entries</div>' + trades().map(x => '<div class="vt-cfx-card ' + (x.dir > 0 ? 'l' : 's') + '"><div class="r1"><span class="vt-sd ' + (x.dir > 0 ? 'l' : 's') + '">' + x.side + '</span><b>' + sideWord(x) + ' #' + x.rank + '</b><em>' + pc(x.pwin) + ' P(win)</em></div>' +
            '<div class="r2"><span><i>Entry</i>' + nf(x.entry, tk) + '</span><span><i>Stop</i><u class="neg">' + nf(x.stop, tk) + '</u></span><span><i>TP1</i><u class="pos">' + nf(x.tps[0].px, tk) + '</u></span><span><i>R</i>' + x.rr.toFixed(0) + 'R</span></div></div>').join('') +
            '<div class="vt-cfx-note">L = long, S = short. Every entry has TP1 at 1:' + S.pb.minRR + ' or better and positive expected R.</div>'; return; }
        if (!t) { el.innerHTML = ''; return; }
        const po = payoff(t), row = (lab, cls, px, r, p, take) => '<tr class="' + cls + '"><th>' + lab + '</th><td class="n">' + nf(px, tk) + '</td><td class="n ' + (cls === 'stop' ? 'neg' : cls === 'tp' ? 'pos' : '') + '">' + (cls === 'ent' ? '–' : sg(px - t.entry, tk)) + '</td><td class="n">' + r + '</td><td class="n">' + pc(p) + '</td><td class="tk">' + take + '</td></tr>';
        const side = t.dir > 0 ? 'l' : 's', ag = t.models.filter(m => m[1] === 1).length, tot = t.models.filter(m => m[1] != null).length;
        el.innerHTML = '<div class="vt-cfx-hd ' + side + '"><span class="vt-sd big ' + side + '">' + t.side + '</span><div><b>' + sideWord(t) + ' #' + t.rank + '</b><span class="vd">' + esc(t.approach) + '</span></div><em>' + esc(t.strikeLabel) + ' · ' + esc(t.verdict) + '</em></div>' +
            '<div class="vt-cfx-kv"><span><i>P(win)</i><b class="n">' + pc(t.pwin) + '</b></span><span><i>Expected R</i><b class="n ' + (po.ev >= 0 ? 'pos' : 'neg') + '">' + sg(po.ev, 0.01) + 'R</b></span><span><i>Risk : reward</i><b class="n">1 : ' + t.rr.toFixed(0) + '</b></span></div>' +
            '<div class="vt-cfx-trig">' + esc(t.trig) + '</div>' +
            '<table class="vt-cfx-t"><thead><tr><th></th><th class="n">Level</th><th class="n">Δ pts</th><th class="n">R</th><th class="n">P(hit)</th><th>Take</th></tr></thead><tbody>' + row('Entry', 'ent', t.entry, '–', null, 'at trigger') + row('Stop', 'stop', t.stop, '−1.0R', null, 'exit all') +
            t.tps.map((x, i) => row('TP' + (i + 1) + (x.ext ? ' <i title="no further structural level; extended from the entry-to-TP1 distance">ext</i>' : ''), 'tp', x.px, x.r.toFixed(1) + 'R', x.p, x.take + (i === 0 ? ' · stop → entry' : ''))).join('') + '</tbody></table>' +
            '<div class="vt-cfx-h2">Models agree <b>' + ag + ' / ' + tot + '</b></div><div class="vt-cfx-mods">' + t.models.map(m => '<span class="' + (m[1] == null ? 'na' : m[1] > 0 ? 'y' : m[1] < 0 ? 'n' : 'z') + '" title="' + (m[1] == null ? 'not available' : m[1] > 0 ? 'agrees' : m[1] < 0 ? 'disagrees' : 'neutral') + '">' + (m[1] == null ? '–' : m[1] > 0 ? '✓' : m[1] < 0 ? '✗' : '·') + ' ' + esc(m[0]) + '</span>').join('') + '</div>' +
            '<div class="vt-cfx-sub">Risk <b>' + nf(t.risk, tk) + ' pts</b> · valid until <b>' + esc(t.valid_until) + '</b> · hold <b>' + esc(t.hold) + '</b></div>' +
            '<details class="vt-cfx-dt"><summary>Invalidated by</summary><ul>' + t.invalidation.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul></details><details class="vt-cfx-dt"><summary>Why this entry</summary><div class="vt-cfx-why">' + esc(t.why) + '</div></details>';
    }

    // ---- data: example candles anchored to the live axis spot; re-generated only when the spot / scope changes
    function ensureBars() {
        const pb = S.pb; if (!pb || !window.CFMock) { S.bars = null; return; } const em = pb.trades[0] ? Math.abs(pb.trades[0].em_pct) * pb.spot : pb.spot * 0.01, key = pb.id + '|' + pb.spot.toFixed(2);
        if (S.barsKey === key && S.bars) return; S.barsKey = key; const raw = CFMock.make(pb.spot, 870, pb.tick, em, [{ t: 870, spot: pb.spot }]).bars.slice(-110), rng = Math.max(...raw.map(b => b.h)) - Math.min(...raw.map(b => b.l)), k = 0.9 * em / Math.max(rng, 1e-9);
        S.bars = raw.map(b => ({ t: b.t, v: b.v, o: pb.spot + (b.o - pb.spot) * k, h: pb.spot + (b.h - pb.spot) * k, l: pb.spot + (b.l - pb.spot) * k, c: pb.spot + (b.c - pb.spot) * k }));   // example candles scaled so the session range is ~0.9 of the expected move
    }

    // ---- draw
    function draw() {
        const r = root(), cv = r && r.querySelector('#vt-cfx-cv'); if (!cv || !S.pb || !S.pb.trades.length) return; ensureBars(); if (!S.bars) return; const nAll = S.bars.length, nv = clamp(S.n || nAll, 15, nAll), off = clamp(S.off, 0, nAll - nv), bars = S.bars.slice(nAll - nv - off, nAll - off);
        const cw = cv.parentElement, W = Math.max(320, cw.clientWidth), H = clamp(Math.round(W * 0.5), 360, 560), dpr = window.devicePixelRatio || 1, tk = S.pb.tick;
        if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
        const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.fillStyle = C.bg; g.fillRect(0, 0, W, H);
        const AX = 68, TH = 20, VH = S.vol ? 46 : 0, x0 = 6, x1 = W - AX, plotB = H - TH - VH - (VH ? 6 : 0), y0 = 8, ph = plotB - y0;
        const all = S.tab === 'all', shown = all ? trades() : [active()].filter(Boolean);
        const px = []; shown.forEach(t => { px.push(t.entry, t.stop, t.tps[0].px, t.tps[all ? 0 : 1].px); }); bars.forEach(b => px.push(b.h, b.l));
        let lo = Math.min(...px), hi = Math.max(...px), pad = (hi - lo) * 0.06; lo -= pad; hi += pad; { const mid = (lo + hi) / 2 + S.yo, half = (hi - lo) / 2 * S.yz; lo = mid - half; hi = mid + half; } const ty = v => y0 + (hi - v) / (hi - lo) * ph;
        const nB = bars.length, barsW = (x1 - x0) * (all ? 0.5 : 0.66), step = barsW / nB, tx = i => x0 + (i + 0.5) * step;
        // grid + price axis
        const rawStep = (hi - lo) / 7, e = Math.pow(10, Math.floor(Math.log10(rawStep))), m = rawStep / e, gs = (m < 1.5 ? 1 : m < 3.5 ? 2 : m < 7.5 ? 5 : 10) * e;
        g.font = '10px ui-monospace, monospace'; g.textBaseline = 'middle'; g.lineWidth = 1;
        for (let v = Math.ceil(lo / gs) * gs; v < hi; v += gs) { const y = Math.round(ty(v)) + 0.5; g.strokeStyle = C.grid; g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke(); g.fillStyle = C.txt; g.textAlign = 'left'; g.fillText(nf(v, gs < 1 ? 0.01 : 1), x1 + 6, y); }
        // risk / reward zones for the selected entry (Trade / Payoff): soft gradient bands behind the candles, spanning the projection area
        const zx = tx(nB - 1) + step, zw = x1 - zx; const lines = [];
        const band = (ya, yb, rgb, a) => { const gr = g.createLinearGradient(zx, 0, x1, 0); gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',' + a * 0.25 + ')'); g.fillStyle = gr; g.fillRect(zx, Math.min(ya, yb), zw, Math.abs(yb - ya)); };
        if (!all && shown[0]) { const t = shown[0], ye = ty(t.entry), ys = ty(t.stop), cy = v => clamp(v, y0, plotB); band(ye, ys, '255,107,94', 0.28); [0, 1, 2].forEach(i => band(cy(i ? ty(t.tps[i - 1].px) : ye), cy(ty(t.tps[i].px)), '53,208,127', 0.18 - 0.04 * i)); }
        if (all) { for (let k = 1; k < shown.length; k++) { const bx = zx + zw * k / shown.length; g.strokeStyle = 'rgba(138,147,160,.12)'; g.beginPath(); g.moveTo(bx + 0.5, y0); g.lineTo(bx + 0.5, plotB); g.stroke(); } }
        // candles
        bars.forEach((b, i) => { const up = b.c >= b.o, col = up ? C.up : C.dn, x = tx(i), yo = ty(b.o), yc = ty(b.c); g.strokeStyle = col; g.fillStyle = col; g.beginPath(); g.moveTo(Math.round(x) + 0.5, ty(b.h)); g.lineTo(Math.round(x) + 0.5, ty(b.l)); g.stroke(); const bh = Math.max(1, Math.abs(yc - yo)); g.fillRect(x - step * 0.34, Math.min(yo, yc), step * 0.68, bh); });
        // spot line
        const ysp = ty(S.pb.spot); g.strokeStyle = C.spot; g.globalAlpha = 0.55; g.setLineDash([2, 3]); g.beginPath(); g.moveTo(x0, ysp); g.lineTo(x1, ysp); g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        g.fillStyle = C.spot; g.fillRect(x1, ysp - 8, AX - 2, 16); g.fillStyle = '#0a0e13'; g.textAlign = 'left'; g.font = '700 10px ui-monospace, monospace'; g.fillText(nf(S.pb.spot, tk), x1 + 5, ysp);
        // entry ladder: thin guide lines + ONE pill per level (colour bar, tag, price, R / probability); the price axis carries no duplicate tags
        const add = (t, lab, v, col, kind, extra) => lines.push({ t, lab, v, y: ty(v), col, kind, extra });
        shown.forEach(t => { const tg = tag(t), ent = t.dir > 0 ? C.longc : C.shortc;
            add(t, tg + ' ' + sideWord(t), t.entry, ent, 'ent', ''); add(t, tg + ' STOP', t.stop, C.stop, 'stop', '−1R'); t.tps.forEach((x, i) => { if ((!all || i === 0) && x.px > lo && x.px < hi) add(t, tg + ' TP' + (i + 1), x.px, C.tp, 'tp', x.r.toFixed(0) + 'R · ' + pc(x.p)); }); });
        const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
        const badge = (bx, by, t, rad) => { const col = t.dir > 0 ? C.longc : C.shortc; g.fillStyle = col; g.beginPath(); g.arc(bx, by, rad, 0, 6.2832); g.fill(); g.strokeStyle = '#0a0e13'; g.lineWidth = 2; g.stroke(); g.lineWidth = 1; g.fillStyle = '#0a0e13'; g.font = '800 ' + (rad + 2) + 'px ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t.side, bx, by + 0.5); };
        // pill: segments [[text, colour, font]], anchored by its right edge
        const pill = (xr, y, segs, col, solid, ctr) => { const ws = segs.map(s => { g.font = s[2]; return g.measureText(s[0]).width; }), w = ws.reduce((a, b) => a + b, 0) + 10 + 6 * segs.length; const x = ctr ? xr - w / 2 : xr - w; rr(x, y - 9, w, 18, 9); g.fillStyle = solid ? col : 'rgba(13,19,26,.94)'; g.fill(); g.strokeStyle = solid ? col : col + '99'; g.stroke(); let cx = x + 9; g.textAlign = 'left'; g.textBaseline = 'middle'; segs.forEach((s, i) => { g.font = s[2]; g.fillStyle = s[1]; g.fillText(s[0], cx, y + 0.5); cx += ws[i] + 6; }); };
        const mono = '600 10px ui-monospace, monospace', bold = '800 10px ui-monospace, monospace', mut = '#8a93a0', wht = '#e6edf3', dk = '#0a0e13';
        if (!all) {
            lines.forEach(l => { g.strokeStyle = l.col; g.globalAlpha = l.kind === 'ent' ? 0.9 : 0.6; g.lineWidth = l.kind === 'ent' ? 1.5 : 1; g.setLineDash(l.kind === 'ent' ? [] : [2, 4]); g.beginPath(); g.moveTo(zx - step * 2, l.y); g.lineTo(x1, l.y); g.stroke(); }); g.setLineDash([]); g.lineWidth = 1; g.globalAlpha = 1;
            shown.forEach(t => badge(zx - 16, ty(t.entry), t, 10));
            const lab = lines.slice().sort((a, b) => a.y - b.y); let prev = -1e9; lab.forEach(l => { l.ly = Math.max(l.y, prev + 21); prev = l.ly; });
            const lastY = plotB - 10; for (let i = lab.length - 1; i >= 0; i--) { if (lab[i].ly > lastY) lab[i].ly = lastY; if (i < lab.length - 1 && lab[i].ly > lab[i + 1].ly - 21) lab[i].ly = lab[i + 1].ly - 21; }
            S.hit = lab.map(l => ({ y: l.ly, l }));
            lab.forEach(l => { if (Math.abs(l.ly - l.y) > 1) { g.strokeStyle = l.col; g.globalAlpha = 0.45; g.beginPath(); g.moveTo(x1 - 6, l.ly); g.lineTo(x1, l.y); g.stroke(); g.globalAlpha = 1; }
                if (l.kind === 'ent') pill(x1 - 6, l.ly, [[l.lab.replace(/^\w\d /, ''), dk, bold], [nf(l.v, tk), dk, bold]], l.col, true);
                else pill(x1 - 6, l.ly, [[l.lab.replace(/^\w\d /, ''), l.col, bold], [nf(l.v, tk), wht, mono]].concat(l.extra ? [[l.extra, mut, mono]] : []), l.col, false); });
        } else {   // trade map: one column per entry (badge on the entry, red tick at the stop, green arrow to TP1), nothing overlaps
            const n = shown.length, cwid = zw / n; S.hit = [];
            shown.forEach((t, k) => { const cx = zx + cwid * (k + 0.5), ye = ty(t.entry), ys = ty(t.stop), y1 = clamp(ty(t.tps[0].px), y0 + 28, plotB - 4), col = t.dir > 0 ? C.longc : C.shortc;
                g.fillStyle = 'rgba(255,107,94,.22)'; g.fillRect(cx - 14, Math.min(ye, ys), 28, Math.max(2, Math.abs(ys - ye))); const gr = g.createLinearGradient(0, ye, 0, y1); gr.addColorStop(0, 'rgba(53,208,127,.28)'); gr.addColorStop(1, 'rgba(53,208,127,.04)'); g.fillStyle = gr; g.fillRect(cx - 14, Math.min(ye, y1), 28, Math.abs(y1 - ye));
                g.strokeStyle = col; g.globalAlpha = 0.8; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, ye); g.lineTo(cx, y1); g.stroke(); g.globalAlpha = 1; g.lineWidth = 1;
                const up = y1 < ye, ah = up ? 1 : -1; g.fillStyle = C.tp; g.beginPath(); g.moveTo(cx, y1); g.lineTo(cx - 6, y1 + 9 * ah); g.lineTo(cx + 6, y1 + 9 * ah); g.closePath(); g.fill();
                g.strokeStyle = C.stop; g.lineWidth = 2; g.beginPath(); g.moveTo(cx - 14, ys); g.lineTo(cx + 14, ys); g.stroke(); g.lineWidth = 1;
                badge(cx, ye, t, 10);
                const ty1 = y1 + (up ? -17 : 17), tyE = ye + (up ? -22 : 22);
                pill(cx, ty1, [['TP1', C.tp, bold], [nf(t.tps[0].px, tk), wht, mono]], C.tp, false, true); g.font = mono; g.fillStyle = mut; g.textAlign = 'center'; g.fillText(t.rr.toFixed(0) + 'R · ' + pc(t.pwin), cx, ty1 + (up ? -16 : 16));
                pill(cx, tyE, [[tag(t), col, bold], [nf(t.entry, tk), wht, mono]], col, false, true); });
        }
        // bottom strip (volume + time axis) is painted last so panned / zoomed candles never run into it
        g.fillStyle = C.bg; g.fillRect(0, plotB, W, H - plotB); g.font = '10px ui-monospace, monospace';
        // volume strip
        if (VH) { const mv = Math.max(...bars.map(b => b.v)); bars.forEach((b, i) => { const h = b.v / mv * VH; g.fillStyle = b.c >= b.o ? 'rgba(53,208,127,.35)' : 'rgba(255,107,94,.35)'; g.fillRect(tx(i) - step * 0.35, H - TH - h, step * 0.7, h); }); }
        // time axis
        g.textAlign = 'center'; g.fillStyle = C.txt; for (let i = 0; i < nB; i += Math.ceil(nB / 7)) g.fillText(hhmm(bars[i].t), tx(i), H - TH / 2 + 2);
        // payoff tab: outcome panel over the projection area
        if (S.tab === 'payoff' && shown[0]) payoffPanel(g, shown[0], x0 + 8, y0 + 8, Math.min(300, barsW * 0.5));
        // crosshair
        if (S.mouse && S.mouse.x >= x0 && S.mouse.x <= x1 && S.mouse.y >= y0 && S.mouse.y <= plotB) { const m = S.mouse, price = hi - (m.y - y0) / ph * (hi - lo), bi = clamp(Math.floor((m.x - x0) / step), 0, nB - 1), b = m.x < x0 + barsW ? bars[bi] : null;
            g.strokeStyle = 'rgba(230,237,243,.35)'; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(x0, m.y); g.lineTo(x1, m.y); g.moveTo(m.x, y0); g.lineTo(m.x, plotB); g.stroke(); g.setLineDash([]);
            g.fillStyle = '#2a323d'; g.fillRect(x1, m.y - 8, AX - 2, 16); g.fillStyle = '#e6edf3'; g.textAlign = 'left'; g.fillText(nf(price, tk), x1 + 5, m.y);
            if (b) { const txt = hhmm(b.t) + '  O ' + nf(b.o, tk) + '  H ' + nf(b.h, tk) + '  L ' + nf(b.l, tk) + '  C ' + nf(b.c, tk) + '  (example)'; g.font = '10px ui-monospace, monospace'; g.fillStyle = 'rgba(10,14,19,.9)'; const w = g.measureText(txt).width + 12; g.fillRect(x0 + 4, plotB - 22, w, 16); g.fillStyle = C.txt; g.textAlign = 'left'; g.fillText(txt, x0 + 10, plotB - 14); } }
        S.g = { x0, x1, y0, plotB, lo, hi, fx: all ? 0.5 : 0.66, lines: lines.length };
    }
    function payoffPanel(g, t, x, y, w) {
        const po = payoff(t), rowH = 30, h = 34 + rowH * 4 + 26; g.fillStyle = '#0a0e13'; g.fillRect(x, y, w, h); g.strokeStyle = '#26303c'; g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
        g.font = '700 10px sans-serif'; g.fillStyle = C.txt; g.textAlign = 'left'; g.textBaseline = 'middle'; g.fillText('OUTCOMES  ·  probability and realised R', x + 10, y + 14);
        const maxR = Math.max(1, ...po.rows.map(o => Math.abs(o.r))), mid = x + w * 0.52, bw = w * 0.4;
        po.rows.forEach((o, i) => { const yy = y + 34 + i * rowH; g.font = '10px sans-serif'; g.fillStyle = '#cfd6df'; g.textAlign = 'left'; g.fillText(o.l, x + 10, yy + 6);
            g.fillStyle = o.r < 0 ? 'rgba(255,107,94,.8)' : 'rgba(53,208,127,.8)'; const bl = Math.abs(o.r) / maxR * bw; g.fillRect(o.r < 0 ? mid - bl : mid, yy - 2, Math.max(1, bl), 10);
            g.font = '10px ui-monospace, monospace'; g.fillStyle = '#e6edf3'; g.textAlign = 'right'; g.fillText(sg(o.r, 0.01) + 'R · ' + pc(o.p), x + w - 8, yy + 14); });
        g.strokeStyle = '#3a4552'; g.beginPath(); g.moveTo(mid + 0.5, y + 28); g.lineTo(mid + 0.5, y + 34 + rowH * 4 - 8); g.stroke();
        g.font = '700 11px ui-monospace, monospace'; g.fillStyle = po.ev >= 0 ? C.up : C.dn; g.textAlign = 'left'; g.fillText('Expected R  ' + sg(po.ev, 0.01) + 'R', x + 10, y + h - 12);
    }
    function loop() { if (S.dirty) { S.dirty = false; try { draw(); } catch (e) { console.error(e); } } requestAnimationFrame(loop); }

    // ---- data intake
    function refresh() { S.pb = window.VT_TRADES ? VT_TRADES.compute() : null; if (S.sel >= trades().length) S.sel = 0; ui(); }
    window.onChartFactors = () => { /* the model's heat-field payload is no longer drawn; the chart reads the playbooks from the Strike Lens */ };
    window.VT_CF = { state: S, draw: () => { S.dirty = true; draw(); }, trades, payoff, active, refresh };
    window.addEventListener('DOMContentLoaded', () => { build(); const L = window.VT_LENS; if (L) L.listeners.push(refresh); if (window.VT_SCOPE) VT_SCOPE.onChange(() => { S.barsKey = ''; S.sel = 0; }); refresh(); requestAnimationFrame(loop); });
})();
