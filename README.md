# Sharpe climb — robust allocation change

Entry file `DESK.json` names campaign `sharpe-climb` per bounty spec.
Submission change lives in `strategy/strategy.js` (+ `docs/changes/` note),
touching only allowed paths.

## Strategy logic (anti-overfit by design)
- Inverse-volatility base weights across the 8 symbols (diversification,
  no return forecast).
- Slow trend tilt: 72h vs 336h EMA, vol-normalised, clipped and shrunk;
  strong downtrend cuts weight to 1/4.
- Small 24h mean-reversion tilt.
- Volatility targeting: gross exposure scaled toward a target hourly
  portfolio vol, floored/capped (cash remainder in high-vol regimes).
- Cost control: 1% deadband and 5%/bar max step toward target weights;
  per-symbol cap 35%, long-only.

Interface: `targetWeights(pricesPerSymbol, prevWeights)` returns target
weights; `decide(state)` adapter accepts `{prices|history|closes, weights}`.
Exact desk engine interface must be confirmed against the campaign repo
after `desk join` (not public on the bounty page) and the adapter adjusted.

## Local test
`node test/backtest.mjs` — seeded synthetic regime-switching paths
(64 paths, 8 symbols, common factor, 10bp turnover cost, 6h rebalance)
vs equal-weight always-invested baseline, plus unit checks (caps, gross,
empty-input safety).

Result (2026-12-22, Node 24): strategy avg annualised Sharpe 1.161 vs
baseline 0.759, win rate 66% of paths. Synthetic only — the desk judges
on its own 256 fresh paths vs current head, paired test, net of fees/
slippage/impact; no guarantee.
