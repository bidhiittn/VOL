// trade_engine.js - derives trade entries from EVERY model in the terminal and keeps only the best few.
//
// Candidates: each structural level card (gamma / color / charm / vanna / vomma votes) of every book in scope, both horizons. Entry = the card's entry; stop = an invalidation stop just beyond the entry
// (2% of the horizon's 1-sigma move, at least 2 ticks); targets = the structural levels, flips and expected-move edges beyond the entry in the trade direction.
// Standard: reward to TP1 must be at least MIN_RR x risk (1:10), TP2 / TP3 are the next targets further out.
//
// Models voting on each candidate (+1 agrees, -1 disagrees, 0 neutral / not available): level-card Greek votes, intraday read, swing read, gamma-flip structure, charm flow,
// risk-neutral distribution (median / skew), PCA regime model, cross-book agreement, the structural insight engine's key levels. Agreement A = sum of votes / models available.
//
// Probability: the baseline chance of reaching a target R times the risk before the stop is 1/(1+R) (driftless); model agreement lifts it: P(win) = min(P(touch target), baseline x (1 + EDGE x A)).
// A candidate with A <= 0, or with a non-positive expected R under the 50/30/20 scale-out, is dropped. The best TOP_N by P(win) are returned; if none qualify the chart says so.
(function () {
    'use strict';
    const MIN_RR = 10, TOP_N = 4, EDGE = 1.5, STOP_SIGMA = 0.02, W = [0.5, 0.3, 0.2];
    const T = { MIN_RR, TOP_N, EDGE, STOP_SIGMA };
    const lens = () => window.VT_LENS, scope = () => (window.VT_SCOPE ? VT_SCOPE.scope() : { mode: 'single' });
    const cdf = z => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
    const touch = (d, sig) => Math.min(1, 2 * (1 - cdf(Math.abs(d) / Math.max(sig, 1e-9))));

    // expected R of a ladder under the scale-out rule; p = non-increasing hit probabilities of TP1..TP3
    T.payoff = t => {
        const p = []; t.tps.forEach((x, i) => p.push(Math.min(i ? p[i - 1] : 1, x.p == null ? (i ? p[i - 1] * 0.7 : 0.4) : x.p)));
        const r = t.tps.map(x => x.r), probs = [1 - p[0], p[0] - p[1], p[1] - p[2], p[2]], real = [-1, W[0] * r[0], W[0] * r[0] + W[1] * r[1], W[0] * r[0] + W[1] * r[1] + W[2] * r[2]];
        return { rows: ['Stopped out', 'TP1 only', 'TP2 only', 'TP3 hit'].map((l, i) => ({ l, p: probs[i], r: real[i] })), ev: real.reduce((a, x, i) => a + x * probs[i], 0), p };
    };

    function regimeFit(style, reg) {   // does the PCA regime mix favour this trade type? momentum / breakout vs fade / pin
        if (!reg || !reg.probabilities) return null; const mass = re => reg.probabilities.filter(x => re.test(x.name)).reduce((a, x) => a + x.p, 0), mom = /momentum|break|accept/i.test(style || ''), a = mass(/trend|transition|breakout|high-vol/i), b = mass(/pinn|mean/i);
        const fav = mom ? a : b, opp = mom ? b : a; return fav > 0.5 ? 1 : opp > 0.5 ? -1 : 0;
    }
    const sgn = v => v > 0 ? 1 : v < 0 ? -1 : 0;

    T.compute = function () {
        const L = lens(), PA = window.VT_PA; if (!L || !L.lens || !PA || !PA.read) return null; const sc = scope(), fam = sc.mode === 'family';
        const all = L.lens.books.filter(b => b.insight && (b.insight.intraday.ok || b.insight.swinging.ok));
        const books = fam ? all.filter(b => b.convertible) : all.filter(b => b.id === sc.ticker || (L.picked && L.picked.has(b.id))).slice(0, 1);
        const ref = books[0]; if (!ref) return null; const ax = (b, v) => L.axisPx(b.id, v), reg = window.__regimeLive || null, ins = window.__lastInsight ? window.__lastInsight[0] : null;
        const out = { id: ref.id, spot: ax(ref, ref.insight.spot), tick: fam ? L.lens.tick : 0.01, trades: [], considered: 0, passRR: 0, minRR: T.MIN_RR, models: [] }; if (out.spot == null) return null;
        const sameSign = b => { const g = b.insight.intraday.net_gamma; return sgn(g); };
        let cand = [];
        for (const b of books) {
            const I = b.insight, spot = I.spot, own = spot >= 1000 ? 0.25 : 0.01, rd = { intraday: PA.read(b, 'intraday'), swinging: PA.read(b, 'swinging') };
            const peers = all.filter(o => o !== b), agreeBooks = peers.length ? peers.filter(o => sameSign(o) === sameSign(b)).length / peers.length : null;
            for (const hz of ['intraday', 'swinging']) { const H = I[hz], R = rd[hz]; if (!H || !H.ok || !R || !R.ok) continue; const sig = Math.max(H.em_pct * spot, own * 4);
                const pool = [].concat(I.intraday.ok ? I.intraday.cards : [], I.swinging.ok ? I.swinging.cards : []).filter(c => c.verdict !== 'Weak');
                H.cards.filter(c => c.verdict !== 'Weak' && c.pb && c.pb.entry_px != null).forEach(c => {
                    out.considered++; const e = c.pb.entry_px, dir = c.pb.target_px >= e ? 1 : -1, buf = Math.max(2 * own, STOP_SIGMA * sig), stop = e - dir * buf, risk = buf, minD = T.MIN_RR * risk;
                    const tg = pool.map(o => ({ px: o.strike, p: o.p_touch, card: o })).concat(H.flip != null && isFinite(H.flip) ? [{ px: H.flip, p: null }] : [], [1, 1.5, 2].map(k => ({ px: spot + dir * k * sig, p: null })))
                        .filter(x => dir * (x.px - e) >= minD).sort((x, y) => dir * (x.px - y.px));
                    const uniq = []; tg.forEach(x => { if (!uniq.length || Math.abs(x.px - uniq[uniq.length - 1].px) > 0.15 * sig) uniq.push(x); });
                    if (!uniq.length) return; out.passRR++; const t1 = uniq[0], d1 = Math.abs(t1.px - e), pt = x => x.p != null ? x.p : touch(x.px - spot, sig);
                    // ---- model votes
                    const gv = c.votes || [], gn = gv.filter(v => v.v !== 0).length, byId = (RR, id) => { const v = RR.votes.find(q => q[0] === id); return v ? sgn(v[1]) * dir : 0; };
                    const sx = ins && (ins.key_levels_structured || []).find(l => Math.abs(l.price - e) <= 0.1 * sig);
                    const V = [['Level Greeks', gn ? sgn(gv.reduce((a, v) => a + v.v, 0)) : 0], ['Intraday read', rd.intraday.ok ? rd.intraday.lean * dir : 0], ['Swing read', rd.swinging.ok ? rd.swinging.lean * dir : 0],
                        ['Gamma flip', byId(R, 'flip')], ['Charm flow', byId(R, 'charm')], ['Distribution', rd.swinging.ok ? byId(rd.swinging, 'median') : 0], ['PCA regime', regimeFit(c.pb.style, reg)], ['Cross-book', agreeBooks == null ? null : agreeBooks >= 0.6 ? 1 : agreeBooks <= 0.3 ? -1 : 0],
                        ['Structural engine', sx ? (sx.direction === 'long' ? 1 : -1) * dir : null]].map(v => [v[0], v[1] == null ? null : sgn(v[1])]);
                    const avail = V.filter(v => v[1] != null), A = avail.length ? avail.reduce((a, v) => a + v[1], 0) / avail.length : 0; if (A <= 0) return;
                    const Rr = d1 / risk, base = 1 / (1 + Rr), pTouch1 = pt(t1), pwin = Math.min(pTouch1, base * (1 + EDGE * A));
                    const nxt = uniq.slice(1, 3), mk = (x, ext) => ({ px: x.px, r: Math.abs(x.px - e) / risk, p: pwin * Math.min(1, pt(x) / Math.max(pTouch1, 1e-9)), ext });
                    const tps = [{ px: t1.px, r: Rr, p: pwin, ext: false }].concat(nxt.map(x => mk(x, false)));
                    while (tps.length < 3) { const k = tps.length === 1 ? 1.5 : 2; tps.push({ px: e + dir * k * d1 * (tps.length === 1 ? 1 : 1.33), r: 0, p: tps[tps.length - 1].p * 0.7, ext: true }); }
                    tps.forEach((x, i) => { x.r = Math.abs(x.px - e) / risk; x.take = Math.round(W[i] * 100) + '%'; if (i) x.p = Math.min(x.p, tps[i - 1].p); });
                    const nx = pool.filter(o => o !== c && (c.strike > spot ? o.strike > c.strike : o.strike < c.strike)).sort((p, q) => Math.abs(p.strike - c.strike) - Math.abs(q.strike - c.strike))[0], ap = L.approach(c, hz, H.net_gamma, spot, nx && nx.strike);
                    const tr = { hz, book: b.id, dir, side: dir > 0 ? 'L' : 'S', pwin, agree: A, models: V, rr: Rr, entry: e, stop, tps, strikePx: c.strike, strikeLabel: L.strikeLabel(b.id, c.strike), verdict: c.verdict, contested: !!c.contested, p_touch: c.p_touch, dist_pct: c.dist_pct, gamma_share: c.gamma_share, valid_until: c.valid_until, invalidation: c.invalidation || [],
                        votes: gv, hold: String(c.pb.hold || '').replace(/^hold\s+/i, ''), approach: ap.name, trig: ap.trig, why: ap.why, netG: H.net_gamma, em_pct: H.em_pct, spot, ref: b };
                    tr.ev = T.payoff(tr).ev; if (tr.ev > 0) cand.push(tr);
                });
            }
        }
        // map into the chart's axis space, de-duplicate identical entries, rank by P(win), keep the best TOP_N
        cand.forEach(t => { const b = t.ref, m = v => ax(b, v); t.entry = m(t.entry); t.stop = m(t.stop); t.tps.forEach(x => { x.px = m(x.px); }); t.strike = m(t.strikePx); t.pts = t.strike - out.spot; const risk = Math.abs(t.entry - t.stop); t.tps.forEach(x => { x.r = Math.abs(x.px - t.entry) / risk; }); t.risk = risk; delete t.ref; });
        cand = cand.filter(t => t.entry != null).sort((a, b) => b.pwin - a.pwin || b.agree - a.agree); const seen = [];
        for (const t of cand) { if (seen.some(s => s.dir === t.dir && Math.abs(s.entry - t.entry) < 3 * out.tick)) continue; seen.push(t); if (seen.length >= TOP_N) break; }
        seen.forEach((t, i) => { t.rank = i + 1; t.key = 'T' + (i + 1); t.i = i; }); out.trades = seen; out.models = ['Level Greeks', 'Intraday read', 'Swing read', 'Gamma flip', 'Charm flow', 'Distribution', 'PCA regime', 'Cross-book', 'Structural engine'];
        return out;
    };
    window.VT_TRADES = T;
})();
