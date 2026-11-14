# Chart Factors (current design)

A single-canvas candlestick chart (`web/js/chartfactors/cf_chart.js`) that carries the Strike Lens trade playbooks. There is no heat field, palette, L2 layer or replay any more.

- **Data:** `VT_LENS.playbooks()` returns the selected book's top two level cards per horizon as Entry / Stop / TP1-TP3 ladders, mapped into the axis space (futures for a family, the book's own prices for an index / ETF). TP1 is the core's target; TP2 / TP3 are the next structural strikes of that horizon, else extended (marked `ext`).
- **Candles:** example data from `cf_mock.js`, anchored to the live spot and scaled to ~0.9 of the expected move; labelled "example candles".
- **Views:** Trade (selected playbook with shaded risk / reward zones), Payoff (outcome probabilities and expected R, assuming a 50/30/20 scale-out with stop to entry after TP1 and each card's P(hit)), All levels (Entry / Stop / TP1 of every playbook).
- **Verification:** `tests/ui/verify_cf_chart.py`.
- The C++ chart-factors payload (`onChartFactors`) is still produced but ignored by the UI.
