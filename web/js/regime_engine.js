// regime_engine.js - Structural Market Regime Engine: two side-by-side 2D models + a 3-column shift telemetry deck, all locked to ONE active bar index.
//   Model 01  2D Dealer Convexity & Volatility Phase Manifold  (X = structural dealer convexity, Y = vol surface / higher-order instability)
//   Model 02  Multi-Variable Regime Shift Matrix & Gamma-Flip Ribbon  (Track A regime strip + posteriors, Track B 8-row z matrix, Track C spot vs gamma flip)
// 8 variables per bar: netGex, gFlipPct, speedPct, vanna, rvIvZ, atmIvZ, rr25Z, oiFlow. Series are deterministic SYNTHETIC data (seeded per instrument + scenario);
// the "Live anchored" scenario pins the last bar's G-FLIP DIST to the terminal's live regime feed when present. Strictness s scales every threshold.
(function () {
    'use strict';
    const N = 240, KEYS = ['netGex', 'gFlipPct', 'speedPct', 'vanna', 'rvIvZ', 'atmIvZ', 'rr25Z', 'oiFlow'];
    const LAB = { netGex: 'NET GEX (z)', gFlipPct: 'G-FLIP DIST', speedPct: 'SPEED PCTL', vanna: 'VANNA / COLOR', rvIvZ: 'RV / IV RATIO', atmIvZ: 'ATM IV (z)', rr25Z: 'RR25 SKEW (z)', oiFlow: 'OI FLOW MOM' };
    const REG = [{ k: 'BULLISH', c: '#00E676', d: 'Positive gamma drift' }, { k: 'ACCUMULATING', c: '#00B0FF', d: 'Vol compression & pinning' }, { k: 'TRANSITIONAL', c: '#FFAB00', d: 'Gamma flip destabilizing' }, { k: 'BEARISH', c: '#FF1744', d: 'Negative gamma cascade' }];
    const CEN = [[1.5, 0.2], [0.5, -1.3], [0, 1.2], [-1.5, 1.6]];
    const INST = { NQ: { spot: 21850, dec: 2 }, ES: { spot: 6100, dec: 2 }, SPX: { spot: 6085, dec: 2 }, QQQ: { spot: 514, dec: 2 } };
    const MEAN = [[1.2, 1.1, 35, 0.4, -0.3, -0.5, 0.6, 0.8], [0.7, 0.5, 25, 0, -1.0, -0.9, 0, 0.2], [0, 0, 82, 0.6, 0.3, 0.2, -0.4, -0.2], [-1.4, -1.2, 72, -0.8, 1.3, 1.4, -1.3, -1.0]];
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), root = () => document.getElementById('vt-section-pca-regime');
    const S = { idx: N - 1, s: 1, vec: true, trail: true, spark: true, hover: -1, D: null, drag: false, errs: 0, key: '', follow: true, f: { itmc: 1, atmc: 1, otmc: 1, itmp: 1, atmp: 1, otmp: 1 } };
    const rng = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
    const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
    const gauss = r => { let u = 0; for (let i = 0; i < 6; i++) u += r(); return (u - 3) * 1.4142; };
    const fx = (v, d) => (v >= 0 ? '+' : '−') + Math.abs(v).toFixed(d == null ? 2 : d), fv = (k, v) => k === 'gFlipPct' ? fx(v, 2) + '%' : k === 'speedPct' ? v.toFixed(0) + '%' : fx(v, 2);

    // ---- thresholds under STRICTNESS s
    const tauSpeed = s => clamp(78 * (0.85 + 0.15 * s), 62, 92), wTrans = s => clamp(0.72 / s, 0.42, 0.95), zThr = s => 1.15 * s;

    // ---- the terminal's own scope (ticker + single / multi-book / family) drives the engine exactly like every other page
    function scopeNow() { const sc = window.VT_SCOPE && VT_SCOPE.scope ? VT_SCOPE.scope() : { mode: 'single', ticker: 'NQ' }, t = sc.ticker || 'NQ'; return { ticker: t, mode: sc.mode || 'single', family: sc.family || '', key: t + '|' + (sc.mode || 'single') + '|' + (sc.family || '') }; }
    function baseSpot(t) { const L = window.VT_LENS, bk = L && L.lens && L.lens.books ? L.lens.books.find(b => b.id === t && b.insight) : null; if (bk && isFinite(bk.insight.spot)) return bk.insight.spot; return INST[t] ? INST[t].spot : 100 + hash(t) % 500; }

    // ---- continuously running SYNTHETIC generator (8 raw variables + spot), seeded per scope; one new bar every few seconds
    const G = { r: null, cur: null, sp: 0, left: 0, k: 1, raw: null, spot: [], n: 0, noise: [0.35, 0.3, 7, 0.3, 0.3, 0.3, 0.3, 0.35], drift: [0.0004, 0, 0, -0.0007], vol: [0.0004, 0.0002, 0.0007, 0.0012] };
    const NEXT = [[2, 1, 2], [2, 0, 1], [3, 1, 0, 1], [2, 1, 2]];
    function gstep() {
        const r = G.r; if (G.left <= 0) { const o = NEXT[G.k]; G.k = o[Math.floor(r() * o.length)]; G.left = 25 + Math.floor(r() * 45); } G.left--; const m = MEAN[G.k], cur = G.cur;
        for (let j = 0; j < 8; j++) cur[j] += (m[j] - cur[j]) * 0.18 + gauss(r) * G.noise[j] * 0.6; const v = cur, R = G.raw;
        R.netGex.push(2.2 * v[0] + 0.3); R.gFlipPct.push(v[1]); R.speedPct.push(clamp(v[2], 2, 99)); R.vanna.push(0.8 * v[3]); R.rvIv.push(1 + 0.18 * v[4]); R.atmIv.push(18 + 3.2 * v[5]); R.rr25.push(-2 + 1.1 * v[6]); R.oiFlow.push(14 * v[7]);
        G.sp *= 1 + G.drift[G.k] + G.vol[G.k] * gauss(r) * 0.8; G.spot.push(G.sp); G.n++;
        if (R.netGex.length > 700) { Object.keys(R).forEach(q => R[q].shift()); G.spot.shift(); }
    }
    function reset(sc) { G.r = rng(hash(sc.key)); G.k = 1; G.left = 0; G.cur = MEAN[1].slice(); G.raw = { netGex: [], gFlipPct: [], speedPct: [], vanna: [], rvIv: [], atmIv: [], rr25: [], oiFlow: [] }; G.spot = []; G.n = 0; G.sp = baseSpot(sc.ticker) * (0.985 + 0.03 * G.r()); for (let i = 0; i < 360; i++) gstep(); S.key = sc.key; S.sc = sc; }
    function rollZ(a) { return a.map((v, i) => { const lo = Math.max(0, i - 59), n = i - lo + 1; if (n < 12) { const m0 = a.slice(0, 12).reduce((x, y) => x + y, 0) / 12, s0 = Math.sqrt(a.slice(0, 12).reduce((x, y) => x + (y - m0) * (y - m0), 0) / 12) || 1; return clamp((v - m0) / s0, -4, 4); } let m = 0; for (let j = lo; j <= i; j++) m += a[j]; m /= n; let q = 0; for (let j = lo; j <= i; j++) q += (a[j] - m) * (a[j] - m); return clamp((v - m) / (Math.sqrt(q / n) || 1), -4, 4); }); }

    // ---- classification: posterior over the 4 regimes at a point of the phase plane (shared by the zone map and the series)
    function post(X, Y, gFlip, speed, s) {
        const tau = tauSpeed(s), w = wTrans(s), lg = CEN.map((c, i) => -((X - c[0]) ** 2 + (Y - c[1]) ** 2) / 2);
        if (Math.abs(X) < w && (speed >= tau || Y > 1.0)) lg[2] += 1.0;
        if (gFlip < 0 && X < -w * 0.5) lg[3] += 0.8; if (gFlip > 0 && X > w * 0.5 && Y < 0.8) lg[0] += 0.4;
        const m = Math.max(...lg), e = lg.map(v => Math.exp(v - m)), z = e.reduce((a, b) => a + b, 0); return e.map(v => v / z);
    }
    function derive() {   // the last N bars of the running series -> z-scores, G-flip level, X / Y
        const R = G.raw, last = a => a.slice(-N), raw = { netGex: last(R.netGex), gFlipPct: last(R.gFlipPct), speedPct: last(R.speedPct), vanna: last(R.vanna), rvIv: last(R.rvIv), atmIv: last(R.atmIv), rr25: last(R.rr25), oiFlow: last(R.oiFlow) }, spot = last(G.spot);
        S.liveFlip = false; const rl = window.__regimeLive; if (rl && rl.triggers && isFinite(rl.triggers.flip_distance_pct)) { raw.gFlipPct[N - 1] = clamp(rl.triggers.flip_distance_pct, -6, 6); S.liveFlip = true; }
        const zf = a => rollZ(a).slice(-N), z = { netGex: zf(R.netGex), vanna: zf(R.vanna), rvIvZ: zf(R.rvIv), atmIvZ: zf(R.atmIv), rr25Z: zf(R.rr25), oiFlow: zf(R.oiFlow) };
        z.gFlipPct = raw.gFlipPct.map(v => clamp(1.65 * v, -3.2, 3.2)); z.speedPct = raw.speedPct.map(v => clamp((v - 50) / 16.5, -2.6, 3.0));
        const val = { netGex: raw.netGex, gFlipPct: raw.gFlipPct, speedPct: raw.speedPct, vanna: raw.vanna, rvIvZ: raw.rvIv, atmIvZ: raw.atmIv, rr25Z: raw.rr25, oiFlow: raw.oiFlow };
        S.D = { raw, val, z, spot, flip: spot.map((sp, t) => sp / (1 + raw.gFlipPct[t] / 100)), dec: 2, abs0: G.n - N }; recompute(); S.D.bias = Array.from({ length: N }, (_, t) => biasCalc(t));
    }
    // ---- option-chain drift bias: net drift (bp) read from ITM / ATM / OTM calls and puts, from the 8 structural variables; an ADD-ON that confirms (or contradicts) the regime
    const BUCK = [['net', 'NET DRIFT'], ['itmc', 'ITM CALLS'], ['atmc', 'ATM CALLS'], ['otmc', 'OTM CALLS'], ['itmp', 'ITM PUTS'], ['atmp', 'ATM PUTS'], ['otmp', 'OTM PUTS']];
    const FK = ['itmc', 'atmc', 'otmc', 'itmp', 'atmp', 'otmp'], selK = () => FK.filter(k => S.f[k]), netOf = q => { const k = selK(); return k.length ? k.reduce((a, x) => a + q[x], 0) / k.length : 0; };
    const biasAt = t => (S.D.bias && S.D.bias[t]) || biasCalc(t);
    function biasCalc(t) {
        const D = S.D, z = k => D.z[k][t], ab = D.abs0 + t, nz = j => 0.45 * (0.9 * Math.sin(ab / (9 + 3 * j) + j * 1.7) + 0.6 * Math.sin(ab / (4 + j) + j * 0.9)), o = {};
        o.itmc = 0.5 * z('oiFlow') + 0.3 * z('netGex') + 0.2 * z('gFlipPct') + nz(1);                 // deep ITM: delta-dominated, follows positioning and dealer gamma sign
        o.atmc = 0.4 * z('netGex') + 0.3 * z('gFlipPct') + 0.2 * z('oiFlow') + 0.1 * z('vanna') + nz(2);   // ATM: gamma-dominated
        o.otmc = 0.4 * z('rr25Z') + 0.3 * z('oiFlow') + 0.2 * z('vanna') + 0.1 * z('speedPct') + nz(3);    // OTM calls: skew / convexity demand
        o.itmp = 0.5 * z('oiFlow') + 0.3 * z('netGex') + 0.2 * z('gFlipPct') - 0.2 * z('rvIvZ') + nz(4);
        o.atmp = 0.4 * z('netGex') + 0.3 * z('gFlipPct') + 0.1 * z('oiFlow') - 0.2 * z('rvIvZ') + nz(5);
        o.otmp = 0.4 * z('rr25Z') - 0.3 * z('rvIvZ') - 0.2 * z('atmIvZ') + 0.1 * z('netGex') + nz(6);     // OTM puts: downside protection bid
        Object.keys(o).forEach(k => { o[k] *= 4; }); o.net = netOf(o); return o;
    }
    function confirm(t) {   // does the SELECTED option-chain drift agree with the active regime?
        const B = biasAt(t), k = S.D.act[t], ks = selK(), m = ks.length, thr = 1.0 * S.s, e = k === 0 ? 1 : k === 3 ? -1 : 0; if (!m) return { l: 'NO FILTER', c: 'off', n: 0, d: 'select at least one drift filter (ITM / ATM / OTM calls or puts)' };
        const ag = ks.filter(q => e && Math.sign(B[q]) === e && Math.abs(B[q]) >= thr * 0.5).length, cs = ks.filter(q => q.endsWith('c')), ps = ks.filter(q => q.endsWith('p')), av = a => a.length ? a.reduce((x, q) => x + B[q], 0) / a.length : null, ts = av(cs) == null ? '' : 'calls ' + fx(av(cs), 1), tp = av(ps) == null ? '' : 'puts ' + fx(av(ps), 1);
        if (e) return ag / m >= 0.67 ? { l: 'CONFIRMS', c: 'ok', n: ag, d: ag + ' / ' + m + ' selected buckets drift ' + (e > 0 ? 'up' : 'down') + ' with the regime' } : ag / m <= 0.17 ? { l: 'CONTRADICTS', c: 'hard', n: ag, d: 'only ' + ag + ' / ' + m + ' selected buckets agree with the regime direction' } : { l: 'MIXED', c: 'soft', n: ag, d: ag + ' / ' + m + ' selected buckets agree' };
        return B.net > thr * 2 ? { l: 'LEANS BULLISH', c: 'ok', n: 0, d: 'net drift ' + fx(B.net, 1) + ' bp: early upside confirmation' } : B.net < -thr * 2 ? { l: 'LEANS BEARISH', c: 'hard', n: 0, d: 'net drift ' + fx(B.net, 1) + ' bp: early downside confirmation' } : { l: 'NEUTRAL', c: 'off', n: 0, d: 'net drift ' + fx(B.net, 1) + ' bp: no directional lean (' + [ts, tp].filter(Boolean).join(' / ') + ')' };
    }
        function recompute() {   // everything that depends on STRICTNESS
        const D = S.D, s = S.s; D.X = []; D.Y = []; D.P = []; D.act = []; let prev = [0.25, 0.25, 0.25, 0.25];
        for (let t = 0; t < N; t++) { const X = clamp(0.46 * D.z.netGex[t] + 0.34 * D.z.gFlipPct[t] + 0.20 * D.z.oiFlow[t], -3.4, 3.4), Y = clamp(0.34 * D.z.speedPct[t] + 0.26 * D.z.vanna[t] + 0.22 * D.z.rvIvZ[t] + 0.18 * D.z.atmIvZ[t], -2.4, 3.4);
            const raw = post(X, Y, D.raw.gFlipPct[t], D.raw.speedPct[t], s), p = t ? raw.map((v, i) => 0.6 * v + 0.4 * prev[i]) : raw, sum = p.reduce((a, b) => a + b, 0), pn = p.map(v => v / sum); prev = pn; D.X.push(X); D.Y.push(Y); D.P.push(pn); const am = pn.indexOf(Math.max(...pn)), pa = t ? D.act[t - 1] : am; D.act.push(am !== pa && pn[am] - pn[pa] < 0.12 ? pa : am); /* hysteresis: a regime change needs a clear posterior lead */ }
        D.chg = D.act.map((a, t) => t > 0 && a !== D.act[t - 1]);
    }
    function role(k, t) {   // LEADING SHIFT / CASCADE LOCK / CONFIRMING / NEUTRAL
        const D = S.D, s = S.s, z = D.z[k][t], z5 = D.z[k][Math.max(0, t - 5)], dz = z - z5, conf = k === 'speedPct' ? D.raw.speedPct[t] >= tauSpeed(s) : Math.abs(z) >= zThr(s);
        if (Math.abs(dz) >= 0.65 && Math.abs(z) < 1.35) return 'LEADING SHIFT';
        if (conf && D.act[t] === 3 && ['rvIvZ', 'atmIvZ', 'rr25Z', 'vanna', 'speedPct'].includes(k) && Math.abs(z) >= 1.6 * s) return 'CASCADE LOCK';
        return conf ? 'CONFIRMING' : 'NEUTRAL';
    }

    // ---- DOM
    function dom() {
        const r = root(); if (!r || r.dataset.built) return; r.dataset.built = '1';
const CHIPS = '<span class="vt-rg-flt" id="vt-rg-flt"><i>DRIFT FILTER</i>' + BUCK.slice(1).map(b => '<button type="button" class="on" data-f="' + b[0] + '">' + b[1].replace(' CALLS', ' C').replace(' PUTS', ' P') + '</button>').join('') + '</span>';
        r.innerHTML = '<div class="vt-section-header"><h2>Structural Market Regime Engine</h2><span class="vt-section-sub">8-variable regime model + option-chain drift bias · <span id="vt-rg-scope"></span> · <b class="vt-rg-syn">synthetic series, running live</b></span></div>' +
            '<div class="vt-rg-top"><div class="vt-rg-col vt-rg-info" id="vt-rg-d1"></div><div class="vt-rg-col" id="vt-rg-d3"></div></div>' +
            '<div class="vt-rg-bar"><span class="vt-rg-btns"><button type="button" id="vt-rg-prev">-1</button><button type="button" id="vt-rg-next">+1</button><button type="button" id="vt-rg-last">LATEST</button></span>' +
            '<label class="vt-rg-grow">Bar <input type="range" id="vt-rg-scrub" min="1" max="' + N + '" value="' + N + '"><b id="vt-rg-barn">240 / 240</b></label>' +
            '<label>Strictness <input type="range" id="vt-rg-str" min="0.70" max="1.40" step="0.05" value="1.00"><b id="vt-rg-strv">1.00x</b></label>' +
            '<label class="vt-rg-chk"><input type="checkbox" id="vt-rg-vec" checked> Vectors</label><label class="vt-rg-chk"><input type="checkbox" id="vt-rg-trail" checked> Trail</label><label class="vt-rg-chk"><input type="checkbox" id="vt-rg-spark" checked> Sparklines</label></div>' +
            '<div class="vt-rg-model vt-rg-drift"><div class="vt-rg-mh"><b>DRIFT BIAS</b> Cumulative drift bias · ITM / ATM / OTM calls &amp; puts ' + CHIPS + '</div><div class="vt-rg-cw" id="vt-rg-w3"><canvas id="vt-rg-c3"></canvas></div></div>' +
            '<div class="vt-rg-models"><div class="vt-rg-model"><div class="vt-rg-mh"><b>MODEL 02</b> Multi-Variable Regime Shift Matrix &amp; Gamma-Flip Ribbon</div><div class="vt-rg-cw" id="vt-rg-w2"><canvas id="vt-rg-c2"></canvas></div></div>' +
            '<div class="vt-rg-model"><div class="vt-rg-mh"><b>MODEL 01</b> 2D Dealer Convexity &amp; Volatility Phase Manifold</div><div class="vt-rg-cw" id="vt-rg-w1"><canvas id="vt-rg-c1"></canvas><div class="vt-rg-tip" id="vt-rg-tip" hidden></div></div></div></div>';
        const $ = id => r.querySelector('#' + id), set = i => { S.idx = clamp(i, 0, N - 1); S.follow = S.idx === N - 1; render(); };
        $('vt-rg-prev').addEventListener('click', () => set(S.idx - 1)); $('vt-rg-next').addEventListener('click', () => set(S.idx + 1)); $('vt-rg-last').addEventListener('click', () => set(N - 1)); $('vt-rg-scrub').addEventListener('input', e => set(+e.target.value - 1));
        $('vt-rg-flt').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; S.f[b.dataset.f] = S.f[b.dataset.f] ? 0 : 1; b.classList.toggle('on', !!S.f[b.dataset.f]); S.D.bias.forEach(q => { q.net = netOf(q); }); render(); });
        $('vt-rg-str').addEventListener('input', e => { S.s = +e.target.value; recompute(); render(); });
        [['vt-rg-vec', 'vec'], ['vt-rg-trail', 'trail'], ['vt-rg-spark', 'spark']].forEach(([id, k]) => $(id).addEventListener('change', e => { S[k] = e.target.checked; render(); }));
        const c1 = $('vt-rg-c1'), c2 = $('vt-rg-c2');
        c1.addEventListener('mousemove', e => { const b = c1.getBoundingClientRect(); S.m1 = { x: e.clientX - b.left, y: e.clientY - b.top }; draw1(); });
        c1.addEventListener('mouseleave', () => { S.m1 = null; S.hover = -1; $('vt-rg-tip').hidden = true; draw1(); });
        c1.addEventListener('click', () => { if (S.hover >= 0) set(S.hover); });
        const c3 = $('vt-rg-c3'); let dc = c2;
        const px2 = e => { const b = dc.getBoundingClientRect(), g = dc === c3 ? S.g3 : S.g2; if (!g) return; set(Math.round((e.clientX - b.left - g.x0) / (g.x1 - g.x0) * (N - 1))); };
        c2.addEventListener('mousedown', e => { dc = c2; S.drag = true; px2(e); }); c3.addEventListener('mousedown', e => { dc = c3; S.drag = true; px2(e); }); window.addEventListener('mouseup', () => { S.drag = false; }); window.addEventListener('mousemove', e => { if (S.drag) px2(e); });
        window.addEventListener('resize', () => render()); if (window.ResizeObserver) new ResizeObserver(() => render()).observe($('vt-rg-w1'));
    }
    const cvs = (id, hh) => { const c = document.getElementById(id), w = c.parentElement.clientWidth || 400, h = hh || clamp(Math.round(w * 1.3), 700, 800), dpr = window.devicePixelRatio || 1; if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); c.style.width = w + 'px'; c.style.height = h + 'px'; } const g = c.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { c, g, w, h }; };
    const MONO = '10px "JetBrains Mono", ui-monospace, monospace', MONOB = '700 10px "JetBrains Mono", ui-monospace, monospace', BG = '#05070A', PN = '#080B10', LN = '#1b222c', TX = '#8a93a0';

    // ---- Model 01
    const XR = [-3.5, 3.5], YR = [-2.5, 3.5];
    function geo1(w, h) { const L = 34, R = 10, T = 12, B = 38; return { L, R, T, B, tx: x => L + (x - XR[0]) / (XR[1] - XR[0]) * (w - L - R), ty: y => T + (YR[1] - y) / (YR[1] - YR[0]) * (h - T - B), w, h }; }
    function draw1() {
        if (!S.D) return; const { g, w, h } = cvs('vt-rg-c1'), G = geo1(w, h), D = S.D, a = S.idx; g.fillStyle = PN; g.fillRect(0, 0, w, h);
        for (let x = XR[0]; x < XR[1] - 1e-9; x += 0.25) for (let y = YR[0]; y < YR[1] - 1e-9; y += 0.25) { const p = post(x + 0.125, y + 0.125, x < 0 ? -1 : 1, y > 1.2 ? 90 : 40, S.s), k = p.indexOf(Math.max(...p)); g.fillStyle = REG[k].c + '1f'; g.fillRect(G.tx(x), G.ty(y + 0.25), G.tx(x + 0.25) - G.tx(x) + 0.6, G.ty(y) - G.ty(y + 0.25) + 0.6); }
        g.lineWidth = 1; g.font = MONO; g.fillStyle = TX; g.textBaseline = 'middle';
        for (let x = Math.ceil(XR[0] * 2) / 2; x <= XR[1]; x += 0.5) { const px = Math.round(G.tx(x)) + 0.5; g.strokeStyle = x === 0 ? '#c9d1db' : LN; g.beginPath(); g.moveTo(px, G.T); g.lineTo(px, h - G.B); g.stroke(); if (x % 1 === 0) { g.textAlign = 'center'; g.fillText(x.toFixed(0), px, h - G.B + 10); } }
        for (let y = Math.ceil(YR[0] * 2) / 2; y <= YR[1]; y += 0.5) { const py = Math.round(G.ty(y)) + 0.5; g.strokeStyle = y === 0 ? '#c9d1db' : LN; g.beginPath(); g.moveTo(G.L, py); g.lineTo(w - G.R, py); g.stroke(); if (y % 1 === 0) { g.textAlign = 'right'; g.fillText(y.toFixed(0), G.L - 5, py); } }
        g.textAlign = 'center'; g.fillStyle = TX; g.fillText('X  structural dealer convexity  (negative gamma  ←  →  positive gamma)', G.L + (w - G.L - G.R) / 2, h - 9);
        g.save(); g.translate(9, G.T + (h - G.T - G.B) / 2); g.rotate(-Math.PI / 2); g.fillText('Y  vol / instability', 0, 0); g.restore();
        // zone captions
        g.font = MONOB; [[2.0, -2.15, 0], [1.0, -2.15, 1], [0, 3.15, 2], [-2.2, 3.15, 3]].forEach(([x, y, k]) => { g.fillStyle = REG[k].c; g.textAlign = 'center'; g.fillText(REG[k].k, G.tx(x), G.ty(y)); });
        // all bars as tiny dots, regime coloured
        for (let t = 0; t < N; t++) { g.fillStyle = REG[D.act[t]].c + (t <= a ? 'aa' : '33'); g.fillRect(G.tx(D.X[t]) - 1, G.ty(D.Y[t]) - 1, 2, 2); }
        if (S.trail) { const t0 = Math.max(0, a - 25); g.lineWidth = 1.2; for (let t = t0 + 1; t <= a; t++) { g.strokeStyle = REG[D.act[t]].c; g.globalAlpha = 0.25 + 0.75 * (t - t0) / 25; g.beginPath(); g.moveTo(G.tx(D.X[t - 1]), G.ty(D.Y[t - 1])); g.lineTo(G.tx(D.X[t]), G.ty(D.Y[t])); g.stroke(); if ((a - t) % 5 === 0) { const ang = Math.atan2(G.ty(D.Y[t]) - G.ty(D.Y[t - 1]), G.tx(D.X[t]) - G.tx(D.X[t - 1])), x = G.tx(D.X[t]), y = G.ty(D.Y[t]); g.beginPath(); g.moveTo(x, y); g.lineTo(x - 6 * Math.cos(ang - 0.45), y - 6 * Math.sin(ang - 0.45)); g.moveTo(x, y); g.lineTo(x - 6 * Math.cos(ang + 0.45), y - 6 * Math.sin(ang + 0.45)); g.stroke(); } } g.globalAlpha = 1; }
        if (S.vec) { const wx = { netGex: 0.46, gFlipPct: 0.34, oiFlow: 0.20 }, wy = { speedPct: 0.34, vanna: 0.26, rvIvZ: 0.22, atmIvZ: 0.18 }, ox = G.tx(0), oy = G.ty(0), used = []; g.font = '9px "JetBrains Mono", monospace';
            KEYS.forEach(k => { const zz = D.z[k][a], vx = (wx[k] || 0) * zz * 2.2, vy = (wy[k] || 0) * zz * 2.2, ex = G.tx(vx), ey = G.ty(vy); g.strokeStyle = '#e6edf3'; g.globalAlpha = 0.7; g.beginPath(); g.moveTo(ox, oy); g.lineTo(ex, ey); g.stroke(); g.globalAlpha = 1;
                let ly = ey - 6; used.forEach(u => { if (Math.abs(u[0] - ex) < 70 && Math.abs(u[1] - ly) < 11) ly = u[1] + 11; }); used.push([ex, ly]); g.fillStyle = '#c9d1db'; g.textAlign = ex > ox ? 'left' : 'right'; g.fillText(k, ex + (ex > ox ? 4 : -4), ly); }); }
        // active bar reticle
        const ax = G.tx(D.X[a]), ay = G.ty(D.Y[a]), ac = REG[D.act[a]].c; g.strokeStyle = '#fff'; g.lineWidth = 1; g.strokeRect(ax - 7.5, ay - 7.5, 15, 15); g.fillStyle = ac; g.fillRect(ax - 3, ay - 3, 6, 6);
        g.font = MONOB; g.textAlign = ax > w - 130 ? 'right' : 'left'; g.fillStyle = '#e6edf3'; g.fillText('#' + (a + 1) + '  X ' + fx(D.X[a]) + '  Y ' + fx(D.Y[a]), ax + (ax > w - 130 ? -12 : 12), ay - 12);
        // hover: nearest bar
        S.hover = -1; const tip = document.getElementById('vt-rg-tip');
        if (S.m1) { let best = 1e9, bi = -1; for (let t = 0; t < N; t++) { const d = (G.tx(D.X[t]) - S.m1.x) ** 2 + (G.ty(D.Y[t]) - S.m1.y) ** 2; if (d < best) { best = d; bi = t; } }
            if (best < 14 * 14) { S.hover = bi; g.strokeStyle = '#fff'; g.strokeRect(G.tx(D.X[bi]) - 4.5, G.ty(D.Y[bi]) - 4.5, 9, 9); tip.hidden = false; tip.style.left = Math.min(w - 170, S.m1.x + 12) + 'px'; tip.style.top = Math.max(4, S.m1.y - 40) + 'px'; tip.innerHTML = '<b style="color:' + REG[D.act[bi]].c + '">' + REG[D.act[bi]].k + '</b> bar ' + (bi + 1) + '<br>X ' + fx(D.X[bi]) + ' · Y ' + fx(D.Y[bi]) + '<br>click to scrub'; } else tip.hidden = true; }
        S.g1 = G;
    }

    // ---- Model 02
    function draw2() {
        if (!S.D) return; const { g, w, h } = cvs('vt-rg-c2'), D = S.D, a = S.idx, x0 = 120, x1 = w - 12, px = t => x0 + t / (N - 1) * (x1 - x0), cw = (x1 - x0) / N + 0.4; g.fillStyle = PN; g.fillRect(0, 0, w, h);
        const aY = 12, aH = 44, pY = aY + aH + 6, pH = 72, bY = pY + pH + 46, rh = 40, bH = 8 * rh, cY = bY + bH + 44, cH = Math.max(120, h - 30 - cY); g.font = '11px "JetBrains Mono", ui-monospace, monospace'; g.textBaseline = 'middle';
        // Track A
        g.fillStyle = TX; g.textAlign = 'left'; g.fillText('REGIME', 6, aY + aH / 2); g.fillText('POSTERIOR', 6, pY + pH / 2);
        for (let t = 0; t < N; t++) { g.fillStyle = REG[D.act[t]].c; g.fillRect(px(t) - 0.2, aY, cw, aH); let yy = pY + pH; D.P[t].forEach((p, k) => { const hh = p * pH; yy -= hh; g.fillStyle = REG[k].c; g.globalAlpha = 0.85; g.fillRect(px(t) - 0.2, yy, cw, hh); }); g.globalAlpha = 1; }
        for (let t = 1; t < N; t++) if (D.chg[t]) { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(px(t), aY + aH + 1); g.lineTo(px(t) - 3, aY + aH + 5); g.lineTo(px(t) + 3, aY + aH + 5); g.closePath(); g.fill(); }
        // Track B
        g.fillStyle = TX; g.textAlign = 'left'; KEYS.forEach((k, i) => { g.fillText(LAB[k].replace(' (z)', ''), 6, bY + (i + 0.5) * rh); });
        KEYS.forEach((k, i) => { for (let t = 0; t < N; t++) { const z = D.z[k][t], al = clamp(Math.abs(z) / 3, 0, 1) * 0.9 + 0.05; g.fillStyle = z >= 0 ? 'rgba(0,230,118,' + al + ')' : 'rgba(255,23,68,' + al + ')'; g.fillRect(px(t) - 0.2, bY + i * rh + 1, cw, rh - 2); }
            if (S.spark) { g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.beginPath(); for (let t = 0; t < N; t++) { const y = bY + (i + 0.5) * rh - clamp(D.z[k][t], -3, 3) / 3 * (rh / 2 - 2); if (!t) g.moveTo(px(t), y); else { g.lineTo(px(t), g.__ly); g.lineTo(px(t), y); } g.__ly = y; } g.stroke(); } });
        g.strokeStyle = 'rgba(255,255,255,.9)'; g.lineWidth = 1; for (let t = 1; t < N; t++) if (D.chg[t]) { const x = Math.round(px(t)) + 0.5; g.beginPath(); g.moveTo(x, bY); g.lineTo(x, bY + bH); g.stroke(); }
        g.textAlign = 'right'; g.fillStyle = '#fff'; KEYS.forEach((k, i) => { /* active z readout lives in the deck; keep matrix clean */ });
        // Track C
        g.fillStyle = TX; g.textAlign = 'left'; g.fillText('SPOT', 6, cY + 8); g.fillText('G-FLIP', 6, cY + 22); const all = D.spot.concat(D.flip), lo = Math.min(...all), hi = Math.max(...all), py = v => cY + 4 + (hi - v) / (hi - lo || 1) * (cH - 8);
        g.strokeStyle = LN; g.strokeRect(x0 + 0.5, cY + 0.5, x1 - x0, cH);
        g.setLineDash([4, 3]); g.strokeStyle = '#c9d1db'; g.beginPath(); D.flip.forEach((v, t) => { t ? g.lineTo(px(t), py(v)) : g.moveTo(px(t), py(v)); }); g.stroke(); g.setLineDash([]);
        g.lineWidth = 1.6; for (let t = 1; t < N; t++) { g.strokeStyle = REG[D.act[t]].c; g.beginPath(); g.moveTo(px(t - 1), py(D.spot[t - 1])); g.lineTo(px(t), py(D.spot[t])); g.stroke(); } g.lineWidth = 1;
        // time axis + scrub cursor across all tracks
        g.fillStyle = TX; g.textAlign = 'center'; for (let t = 0; t < N; t += 40) g.fillText(String(t + 1), px(t), h - 8); g.fillText(String(N), px(N - 1) - 6, h - 8);
        const cx = Math.round(px(a)) + 0.5; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(cx, aY); g.lineTo(cx, cY + cH); g.stroke(); g.fillStyle = '#fff'; g.fillRect(cx - 14, h - 17, 28, 12); g.fillStyle = '#05070A'; g.font = MONOB; g.textAlign = 'center'; g.fillText(String(a + 1), cx, h - 10);
        S.g2 = { x0, x1 };
    }

    // ---- Cumulative drift bias (own full-width panel): selected ITM / ATM / OTM call and put drift lines + net + the ticker's price action
    function drawD() {
        if (!S.D) return; const { g, w, h } = cvs('vt-rg-c3', 400), D = S.D, a = S.idx, x0 = 120, x1 = w - 12, px = t => x0 + t / (N - 1) * (x1 - x0), cw = (x1 - x0) / N + 0.4, dY = 24; g.fillStyle = PN; g.fillRect(0, 0, w, h); g.font = '11px "JetBrains Mono", ui-monospace, monospace'; g.textBaseline = 'middle';
        // Track D: option-chain drift bias (add-on confirmation): net drift (bp) of ITM / ATM / OTM calls and puts as diverging strips; labels carry the active-bar value
        const cf = confirm(a); g.fillStyle = TX; g.textAlign = 'left'; g.fillText('NET DRIFT (bp, cumulative) vs PRICE (rescaled)', 6, 14); g.textAlign = 'right'; g.fillStyle = { ok: '#00E676', hard: '#FF1744', soft: '#FFAB00', off: TX }[cf.c]; g.font = MONOB; g.fillText(cf.l, x1, 14); g.font = MONO;
        const LC = { net: '#3D7BFF', itmc: '#00E676', atmc: '#1DE9B6', otmc: '#C6FF00', itmp: '#FF1744', atmp: '#FF6E40', otmp: '#FF80AB', px: '#FFFFFF' };
        // cumulative net drift per bucket (bp) from the window start, plus the ticker's own price action (% change, rescaled onto the same axis); one smooth line each
        const AK = ['net'].concat(selK()), cum = {}; AK.forEach(bk => { let c = 0; cum[bk] = D.bias.map(q => (c += q[bk])); }); const pe = D.spot.map(v => (v / D.spot[0] - 1) * 1e4), dm = Math.max(1, ...AK.map(bk => Math.max(...cum[bk].map(Math.abs)))), pm = Math.max(1, ...pe.map(Math.abs)), pk = dm / pm; cum.px = pe.map(v => v * pk);
        const allv = [0].concat(...AK.map(bk => cum[bk]), cum.px), dlo = Math.min(...allv), dhi = Math.max(...allv), dpad = (dhi - dlo) * 0.06 || 1, py0 = dY + 22, ph = h - dY - 22 - 28, byy = v => py0 + (dhi + dpad - v) / (dhi - dlo + 2 * dpad) * ph;
        g.strokeStyle = LN; g.strokeRect(x0 + 0.5, py0 + 0.5, x1 - x0, ph); for (let q = 0; q <= 4; q++) { const gv = dlo + (dhi - dlo) * q / 4; g.strokeStyle = '#10151c'; g.beginPath(); g.moveTo(x0, Math.round(byy(gv)) + 0.5); g.lineTo(x1, Math.round(byy(gv)) + 0.5); g.stroke(); } g.strokeStyle = '#3a4552'; g.beginPath(); g.moveTo(x0, Math.round(byy(0)) + 0.5); g.lineTo(x1, Math.round(byy(0)) + 0.5); g.stroke();
        g.font = '10px "JetBrains Mono", monospace'; g.fillStyle = TX; g.textAlign = 'left'; g.fillText(fx(dhi, 0), 6, clamp(byy(dhi), py0 + 6, py0 + ph - 6)); g.fillText('0', 6, byy(0)); g.fillText(fx(dlo, 0), 6, clamp(byy(dlo), py0 + 6, py0 + ph - 5));
        g.lineJoin = 'round'; ['otmp', 'atmp', 'itmp', 'otmc', 'atmc', 'itmc', 'net', 'px'].filter(k => k === 'px' || AK.includes(k)).forEach(bk => { g.strokeStyle = LC[bk]; g.lineWidth = bk === 'net' || bk === 'px' ? 2.2 : 1.6; g.globalAlpha = bk === 'net' || bk === 'px' ? 1 : 0.9; g.beginPath(); cum[bk].forEach((v, t) => { t ? g.lineTo(px(t), byy(v)) : g.moveTo(px(t), byy(v)); }); g.stroke(); g.globalAlpha = 1; g.fillStyle = LC[bk]; g.beginPath(); g.arc(px(a), byy(cum[bk][a]), 2.6, 0, 6.2832); g.fill(); }); g.lineWidth = 1;
        g.font = '10px "JetBrains Mono", monospace'; let lx = x0, ly = dY + 6; BUCK.filter(q => AK.includes(q[0])).concat([['px', 'PRICE']]).forEach(([bk, bl]) => { const val = bk === 'px' ? fx(pe[a] / 100, 2) + '%' : fx(cum[bk][a], 0), t = bl.replace(' CALLS', ' C').replace(' PUTS', ' P').replace('NET DRIFT', 'NET') + ' ' + val, w = g.measureText(t).width + 18; if (lx + w > x1 + 6) { lx = x0; ly += 15; } g.strokeStyle = LC[bk]; g.lineWidth = 2; g.beginPath(); g.moveTo(lx, ly); g.lineTo(lx + 11, ly); g.stroke(); g.lineWidth = 1; g.fillStyle = '#c9d1db'; g.textAlign = 'left'; g.fillText(t, lx + 15, ly); lx += w + 4; });
        g.fillStyle = TX; g.textAlign = 'center'; g.font = '10px "JetBrains Mono", ui-monospace, monospace'; for (let t = 0; t < N; t += 40) g.fillText(String(t + 1), px(t), h - 12); g.fillText(String(N), px(N - 1) - 6, h - 12);
        const cx = Math.round(px(a)) + 0.5; g.strokeStyle = '#fff'; g.beginPath(); g.moveTo(cx, py0); g.lineTo(cx, py0 + ph); g.stroke(); g.fillStyle = '#fff'; g.fillRect(cx - 14, h - 21, 28, 12); g.fillStyle = '#05070A'; g.font = MONOB; g.fillText(String(a + 1), cx, h - 14);
        S.g3 = { x0, x1 };
    }

    // ---- regime card: active regime + persistence, same active bar
    function deck() {
        const D = S.D, a = S.idx, k = D.act[a], R = REG[k], P = D.P[a], s = S.s, d1 = document.getElementById('vt-rg-d1'), d3 = document.getElementById('vt-rg-d3'), dec = D.dec;
        const lead = KEYS.filter(q => role(q, a) === 'LEADING SHIFT').map(q => LAB[q]), above = D.raw.gFlipPct[a] >= 0, since = (() => { let n = 1; while (a - n >= 0 && D.act[a - n] === k) n++; return n; })();
        const CF = confirm(a), synth = { 0: 'Dealers are net long gamma and spot sits ' + Math.abs(D.raw.gFlipPct[a]).toFixed(2) + '% above the flip: moves are damped and dips are bought.', 1: 'Vol is compressed and gamma is positive: spot is pinned near the flip with realised vol under implied.', 2: 'Spot is ' + (above ? 'above' : 'below') + ' the flip by ' + Math.abs(D.raw.gFlipPct[a]).toFixed(2) + '% with speed destabilising: the gamma sign can change on a small move.', 3: 'Dealers are net short gamma below the flip with vol and skew bid: hedging amplifies moves (cascade risk).' }[k];
        d1.innerHTML = '<div class="vt-rg-ch">ACTIVE REGIME · BAR ' + (a + 1) + '</div><div class="vt-rg-banner" style="border-color:' + R.c + ';color:' + R.c + '"><b>' + R.k + '</b><span>' + R.d + '</span></div><div class="vt-rg-conf">POSTERIOR <b>' + (P[k] * 100).toFixed(0) + '%</b> · held ' + since + ' bar' + (since > 1 ? 's' : '') + '</div>' +
            '<div class="vt-rg-pbars">' + REG.map((r, i) => '<div><span style="color:' + r.c + '">' + r.k + '</span><i><u style="width:' + (P[i] * 100).toFixed(0) + '%;background:' + r.c + '"></u></i><em>' + (P[i] * 100).toFixed(0) + '%</em></div>').join('') + '</div>' +
            '<div class="vt-rg-trg ' + CF.c + '"><i>OPTION-CHAIN BIAS · REGIME CONFIRMATION</i><b>' + CF.l + '</b><span>' + CF.d + '</span></div>';
        const synH = '<div class="vt-rg-syn"><i>SHIFT SYNTHESIS</i>' + synth + (lead.length ? ' Leading shift: ' + lead.join(', ') + '.' : ' No variable is leading a shift.') + ' <span>(strictness ' + s.toFixed(2) + 'x)</span></div>';
        const win = D.act.slice(Math.max(0, a - 14), a + 1), cnt = win.filter(x => x === k).length, soft = D.raw.speedPct[a] >= tauSpeed(s), crossed = (() => { for (let j = 0; j < 3; j++) { const t = a - j; if (t > 0 && Math.sign(D.raw.gFlipPct[t]) !== Math.sign(D.raw.gFlipPct[t - 1])) return { t, up: D.raw.gFlipPct[t] > 0 }; } return null; })();
        const vz = D.z.vanna[a], rz = D.z.rr25Z[a], th = zThr(s), vs = vz <= -th && rz <= -th ? ['STRESS', 'vanna short and put skew bid', 'hard'] : vz >= th && rz >= th ? ['SUPPORTIVE', 'vanna long and call skew bid', 'ok'] : ['NEUTRAL', 'no joint vanna / skew signal', 'off'];
        d3.innerHTML = '<div class="vt-rg-ch">PERSISTENCE · LAST 15 BARS</div><div class="vt-rg-pers">' + win.map(x => '<i style="background:' + REG[x].c + '"></i>').join('') + '</div><div class="vt-rg-conf"><b style="color:' + R.c + '">' + R.k + '</b> in ' + cnt + ' / ' + win.length + ' bars</div>' +
            '<div class="vt-rg-trgs"><div class="vt-rg-trg ' + (soft ? 'soft' : 'off') + '"><i>SOFT WARNING · SPEED PCTL</i><b>' + (soft ? '● ACTIVE' : '○ off') + '</b><span>' + D.raw.speedPct[a].toFixed(0) + '% vs trigger ' + tauSpeed(s).toFixed(0) + '%</span></div>' +
            '<div class="vt-rg-trg ' + (crossed ? 'hard' : 'off') + '"><i>HARD TRIGGER · ZERO-GAMMA FLIP CROSS</i><b>' + (crossed ? '● ACTIVE' : '○ off') + '</b><span>' + (crossed ? 'crossed ' + (crossed.up ? 'above' : 'below') + ' the flip at bar ' + (crossed.t + 1) : 'no cross in the last 3 bars') + '</span></div>' +
            '<div class="vt-rg-trg ' + vs[2] + '"><i>VANNA / SKEW</i><b>' + vs[0] + '</b><span>' + vs[1] + '</span></div></div>' + synH;
        const br = document.getElementById('vt-rg-barn'), sc = document.getElementById('vt-rg-scrub'), sv = document.getElementById('vt-rg-strv'), so = document.getElementById('vt-rg-scope'); if (so && S.sc) so.textContent = S.sc.ticker + ' · ' + ({ single: 'single book', multi_book: 'multi-book', family: 'family' }[S.sc.mode] || S.sc.mode); if (br) br.textContent = (a + 1) + ' / ' + N; if (sc) sc.value = a + 1; if (sv) sv.textContent = s.toFixed(2) + 'x';
    }
    function render() { try { if (!S.D) return; draw1(); draw2(); drawD(); deck(); } catch (e) { S.errs++; console.error(e); } }
    function sync(force) { const sc = scopeNow(); if (force || sc.key !== S.key) { reset(sc); derive(); render(); } }
    function tick(force) { if (S.paused && !force) return; gstep(); derive(); S.idx = S.follow ? N - 1 : Math.max(0, S.idx - 1); render(); }
    function init() { if (!root()) return; dom(); reset(scopeNow()); derive(); render(); setInterval(() => { if (!document.hidden) tick(); }, 2500); }
    window.VT_REGIME = { state: S, render, tick, sync, post, role, biasAt, confirm, BUCK, KEYS, REG, N };
    window.addEventListener('DOMContentLoaded', () => { init(); if (window.VT_SCOPE && VT_SCOPE.onChange) VT_SCOPE.onChange(() => sync()); });
})();
