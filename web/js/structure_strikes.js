// structure_strikes.js - the compact Intraday + Weekly structure tables of the Structure Strikes page.
// Each table answers three questions only: PRICE TARGETS (T1 / T2 / invalidation), IMPORTANT STRIKES (what they are and their details), ENTRY TARGETS (entry, stop, target, hold).
// Everything is read from the same per-horizon read the Thesis & Risk table uses (VT_PA.read), so the two pages can never disagree.
(function () {
    'use strict';
    const S = { id: null }, disp = id => (window.VT_REGISTRY && VT_REGISTRY.display[id]) || id;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const nf = (v, d) => v == null || !isFinite(v) ? '–' : (+v).toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d });
    const sg = (v, d) => (v >= 0 ? '+' : '−') + nf(Math.abs(v), d), L = () => window.VT_LENS, scope = () => (window.VT_SCOPE ? VT_SCOPE.scope() : { mode: 'single', ticker: 'SPX' });
    const ax = (b, v) => { const l = L(); return l && l.axisPx ? l.axisPx(b.id, v) : v; };
    const chip = R => '<span class="vt-ss-lean ' + (!R.ok ? 'na' : R.lean > 0 ? 'up' : R.lean < 0 ? 'dn' : 'neu') + '">' + (!R.ok ? 'n/a' : R.lean > 0 ? '▲ UP' : R.lean < 0 ? '▼ DOWN' : '◆ NEUTRAL') + '</span>';

    function card(b, hz, R, title, sub) {
        if (!R.ok) return '<section class="vt-ss-card"><header><h4>' + title + '</h4><span>' + sub + '</span></header><div class="vt-ss-na">Unavailable &mdash; ' + esc(R.reason) + '.</div></section>';
        const sp = ax(b, R.spot), px = v => ax(b, v), rel = v => { const d = px(v) - sp; return '<small class="n mut">' + sg(d) + ' · ' + sg(d / sp * 100) + '%</small>'; };
        const touch = v => { const c = R.cs.slice().sort((p, q) => Math.abs(p.strike - v) - Math.abs(q.strike - v))[0]; return c && Math.abs(c.strike - v) < 0.002 * R.spot ? Math.round(c.p_touch * 100) + '%' : '–'; };
        const tgt = (lab, v, cls) => '<div class="' + cls + '"><i>' + lab + '</i><b>' + nf(px(v)) + '</b><small>' + sg(px(v) - sp) + ' · ' + sg((px(v) - sp) / sp * 100) + '% · P' + touch(v) + '</small></div>';
        const inv = R.inv.length === 2 ? [['Invalid ▲', R.inv[1]], ['Invalid ▼', R.inv[0]]] : [['Invalid', R.inv[0]]];
        const key = R.cs.filter(c => c.verdict !== 'Weak').sort((p, q) => q.p_touch * Math.abs(q.gamma) - p.p_touch * Math.abs(p.gamma)).slice(0, 5).sort((p, q) => q.strike - p.strike);
        const srow = c => '<tr class="' + (c.strike > R.spot ? 'up' : 'dn') + '"><th class="n">' + nf(px(c.strike)) + '</th><td>' + esc(c.verdict) + (c.contested ? ' <small class="mut">contested</small>' : '') + '</td><td class="n">' + sg(px(c.strike) - sp) + '</td><td class="n">' + Math.round(c.p_touch * 100) + '%</td><td class="n">' + Math.round((c.gamma_share || 0) * 100) + '%γ</td><td class="mut">' + esc(c.valid_until) + '</td></tr>';
        const ents = R.cs.filter(c => c.pb && c.pb.entry_px != null && c.verdict !== 'Weak').sort((p, q) => Math.abs(p.pb.entry_px - R.spot) - Math.abs(q.pb.entry_px - R.spot)).slice(0, 3);
        const erow = c => { const long = c.pb.target_px >= c.pb.entry_px; return '<tr><th><b class="' + (long ? 'pos' : 'neg') + '">' + (long ? 'L' : 'S') + '</b> <span class="n">' + nf(px(c.pb.entry_px)) + '</span></th><td class="clip" title="' + esc(c.pb.style || '') + '">' + esc(c.pb.style || '') + '</td><td class="n">→ ' + nf(px(c.pb.target_px)) + '</td><td class="mut clip" title="' + esc(c.pb.hold || '') + '">' + esc(String(c.pb.hold || '').replace(/^hold\s+/i, '')) + '</td></tr>'; };
        const ap = R.ap ? '<div class="vt-ss-ap"><b>' + esc(R.ap.name) + '</b><span>' + esc(R.ap.trig) + '</span></div>' : '';
        const rk = window.VT_PA && VT_PA.riskOf ? VT_PA.riskOf(R, null) : null;
        return '<section class="vt-ss-card"><header><h4>' + title + '</h4><span>' + sub + '</span>' + chip(R) + '</header><div class="vt-ss-body">' +
            '<div class="vt-ss-g">Price targets</div><div class="vt-ss-pt">' + tgt('Target 1', R.p1, R.p1 >= R.spot ? 'up' : 'dn') + tgt('Target 2', R.p2, R.p2 >= R.spot ? 'up' : 'dn') + inv.map(i => tgt(i[0], i[1], 'iv')).join('') + '</div>' +
            '<div class="vt-ss-g">Important strikes <small>strike · role · Δ spot · P(touch) · γ share · valid until</small></div><table class="vt-ss-t"><tbody>' + (key.map(srow).join('') || '<tr><td class="mut">no qualifying strikes</td></tr>') + '</tbody></table>' +
            '<div class="vt-ss-g">Entry targets <small>side · entry · style · target · hold</small></div>' + ap + '<table class="vt-ss-t"><tbody>' + (ents.map(erow).join('') || '<tr><td class="mut">no entry qualifies</td></tr>') + '</tbody></table>' +
            (rk ? '<div class="vt-ss-foot"><span>' + esc(rk.stops) + '</span><span>' + esc(R.regime) + '</span><b class="' + (rk.posture === 'Full' ? 'pos' : rk.posture === 'Stand aside' ? 'neg' : 'warn') + '">' + esc(rk.posture) + '</b></div>' : '') + '</div></section>';
    }
    function render() {
        const el = document.getElementById('vt-ss-struct'), l = L(), PA = window.VT_PA; if (!el) return; if (!l || !l.lens || !PA || !PA.read) { el.innerHTML = '<div class="vt-ss-na">Waiting for the strike payloads.</div>'; return; }
        const sc = scope(), all = l.lens.books.filter(b => b.insight && b.an && (b.insight.intraday.ok || b.insight.swinging.ok));
        if (!all.length) { el.innerHTML = '<div class="vt-ss-na">No book in scope has a strike read yet.</div>'; return; }
        const books = sc.mode === 'single' ? all.filter(b => b.id === sc.ticker) : all; if (!books.length) { el.innerHTML = '<div class="vt-ss-na">No strike read for ' + esc(disp(sc.ticker)) + '.</div>'; return; }
        if (!books.some(b => b.id === S.id)) S.id = books.some(b => b.id === sc.ticker) ? sc.ticker : books[0].id;
        const b = books.find(x => x.id === S.id), RI = PA.read(b, 'intraday'), RS = PA.read(b, 'swinging');
        el.innerHTML = '<div class="vt-ss-h"><b>Intraday &amp; Weekly Structure</b><span class="vt-ss-sub">price targets · important strikes · entry targets</span>' + (books.length > 1 ? '<span class="vt-ss-books">' + books.map(x => '<button type="button" data-id="' + x.id + '" class="' + (x.id === S.id ? 'on' : '') + '">' + esc(disp(x.id)) + '</button>').join('') + '</span>' : '<span class="vt-ss-books"><button class="on" type="button">' + esc(disp(b.id)) + '</button></span>') + '</div>' +
            '<div class="vt-ss-grid">' + card(b, 'intraday', RI, 'Intraday structure', 'session · 0–1 DTE') + card(b, 'swinging', RS, 'Weekly structure', 'multi-day · ' + (b.ref_dte || 7) + 'D') + '</div>';
        el.querySelectorAll('.vt-ss-books button[data-id]').forEach(x => x.addEventListener('click', () => { S.id = x.dataset.id; render(); }));
    }
    const prev = () => window.onStrikeLens;
    window.addEventListener('DOMContentLoaded', () => { const p = prev(); window.onStrikeLens = pl => { if (p) p(pl); render(); }; if (window.VT_SCOPE) VT_SCOPE.onChange(() => render()); if (window.VT_LENS) VT_LENS.listeners.push(render); render(); });
    window.VT_SS = { render, state: S };
})();
