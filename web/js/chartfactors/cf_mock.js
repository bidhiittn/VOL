// cf_mock.js - EXAMPLE-ONLY 1-minute candles + volume for the Chart Factors chart (no bar feed is connected yet). Deterministic (seeded) and anchored so the last
// candle closes at the real axis price. Everything drawn from it is stamped "example". Replace with the real bar API; no model number reads this.
(function () {
    function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
    // anchors: [{t (minute), spot}] model-epoch prices; the example candle path is bridged through them so candles and levels agree in time
    function make(spot, nowMin, tick, emPts, anchors) {
        const R = rng(20261021), NB = 200, first = Math.max(0, Math.round(nowMin) - NB + 1), n = Math.round(nowMin) - first + 1;
        const vol = Math.max(emPts || spot * 0.01, spot * 0.004) * 0.03; let p = spot; const w = [];
        for (let i = 0; i < n; i++) { p = p + (R() - 0.5) * vol * 1.2 - (p - spot) * 0.012; w.push(p); }
        const an = (anchors || []).filter(a => a.t >= first && a.t <= first + n - 1).sort((x, y) => x.t - y.t); if (!an.length || an[an.length - 1].t < nowMin) an.push({ t: Math.round(nowMin), spot });
        const cl = w.slice(); let prevT = null, prevAdj = null;   // piecewise bridge: walk + linear correction so close(t_anchor) == anchor spot
        an.forEach((a, k) => { const i1 = Math.round(a.t) - first, adj1 = a.spot - w[i1]; if (k === 0) { for (let i = 0; i <= i1; i++) cl[i] = w[i] + adj1; } else { const i0 = Math.round(prevT) - first; for (let i = i0; i <= i1; i++) cl[i] = w[i] + prevAdj + (adj1 - prevAdj) * ((i - i0) / Math.max(1, i1 - i0)); } prevT = a.t; prevAdj = adj1; });
        const lastI = Math.round(prevT) - first; for (let i = lastI + 1; i < n; i++) cl[i] = w[i] + prevAdj;
        const raw = cl.map((c, i) => { const o = i ? cl[i - 1] : c - (R() - 0.5) * vol; return { o, c, h: Math.max(o, c) + R() * vol * 0.45, l: Math.min(o, c) - R() * vol * 0.45 }; });
        const shift = 0; const bars = [];
        raw.forEach((b, i) => { const o = b.o + shift, c = b.c + shift, v = Math.round(300 + R() * 900 + Math.abs(c - o) / vol * 600); bars.push({ t: first + i, o, h: b.h + shift, l: b.l + shift, c, v }); });
        return { bars, first, nowMin };
    }
    window.CFMock = { make };
})();
