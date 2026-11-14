# Chart Factors (current design)

A single-canvas candlestick chart (`web/js/chartfactors/cf_chart.js`) that carries the Strike Lens trade playbooks. There is no heat field, palette, L2 layer or replay any more.

- **Data:** `VT_TRADES.compute()` (trade_engine.js) derives entries from every model, keeps those with TP1 at 1:10 or better, positive model agreement and positive expected R, and returns the top 4 by P(win), mapped into the axis space. Each is marked L (long) or S (short).
- **Candles:** example data from `cf_mock.js`, anchored to the live spot and scaled to ~0.9 of the expected move; labelled "example candles".
- **Views:** Trade (selected playbook with shaded risk / reward zones), Payoff (outcome probabilities and expected R, assuming a 50/30/20 scale-out with stop to entry after TP1 and each card's P(hit)), All levels (Entry / Stop / TP1 of every playbook).
- **Verification:** `tests/ui/verify_cf_chart.py`.
- The C++ chart-factors payload (`onChartFactors`) is still produced but ignored by the UI.
