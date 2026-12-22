// Robust risk-adjusted allocation for 8 hourly symbols.
// Design goals: raise Sharpe net of costs, avoid overfitting.
// - Inverse-volatility base weights (diversification, no return forecast)
// - Slow trend tilt (72h vs 336h EMA ratio), shrunk hard toward 1
// - Short-horizon mean-reversion tilt, small
// - Volatility targeting: scale gross exposure down when portfolio vol is high
// - Turnover control: deadband + max step toward target each bar (cost control)
// - Hard caps per symbol and on gross exposure; long-only, cash remainder.

const CFG = {
  volWindow: 168,        // 1 week of hourly bars
  fastEma: 72,
  slowEma: 336,
  mrWindow: 24,
  trendTilt: 0.6,        // exponent shrink on trend signal
  mrTilt: 0.15,
  targetVolHourly: 0.006, // ~ target portfolio hourly vol
  maxGross: 1.0,
  minGross: 0.25,
  maxWeight: 0.35,
  deadband: 0.01,        // ignore target changes smaller than this
  maxStep: 0.05,         // max weight change per symbol per bar
};

function emaSeries(xs, span) {
  const k = 2 / (span + 1);
  let e = xs[0];
  for (let i = 1; i < xs.length; i++) e = xs[i] * k + e * (1 - k);
  return e;
}
function stdev(xs) {
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, xs.length - 1));
}
const clip = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

// prices: array per symbol of close history (oldest..newest)
// prevWeights: current weights (same length) or null
// returns target weights array (long-only, sum <= maxGross)
export function targetWeights(prices, prevWeights = null, cfg = CFG) {
  const n = prices.length;
  const raw = new Array(n).fill(0);
  const vols = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const p = prices[i].filter((x) => Number.isFinite(x) && x > 0);
    if (p.length < 30) { raw[i] = 0; vols[i] = 0.02; continue; }
    const rets = [];
    for (let t = Math.max(1, p.length - cfg.volWindow); t < p.length; t++)
      rets.push(Math.log(p[t] / p[t - 1]));
    const vol = Math.max(stdev(rets), 1e-4);
    vols[i] = vol;
    const fast = emaSeries(p.slice(-cfg.slowEma * 2), cfg.fastEma);
    const slow = emaSeries(p.slice(-cfg.slowEma * 2), cfg.slowEma);
    const trend = clip(Math.log(fast / slow) / (vol * Math.sqrt(cfg.fastEma)), -2, 2);
    const mrBase = p[p.length - 1 - Math.min(cfg.mrWindow, p.length - 1)];
    const mr = clip(-Math.log(p[p.length - 1] / mrBase) / (vol * Math.sqrt(cfg.mrWindow)), -2, 2);
    // inverse-vol base, modest tilts; zero weight if strong downtrend
    let score = (1 / vol) * Math.exp(cfg.trendTilt * 0.25 * trend + cfg.mrTilt * 0.25 * mr);
    if (trend < -1.2) score *= 0.25;
    raw[i] = score;
  }
  const sum = raw.reduce((a, b) => a + b, 0);
  if (!(sum > 0)) return new Array(n).fill(0);
  let w = raw.map((x) => x / sum);
  // per-symbol cap with redistribution (one pass is enough at these caps)
  w = w.map((x) => Math.min(x, cfg.maxWeight));
  // volatility targeting using weighted-average vol as a conservative proxy
  const portVol = w.reduce((a, wi, i) => a + wi * vols[i], 0);
  const gross = clip(cfg.targetVolHourly / Math.max(portVol, 1e-4), cfg.minGross, cfg.maxGross);
  const wsum = w.reduce((a, b) => a + b, 0);
  w = w.map((x) => (x / wsum) * gross);
  // turnover control vs previous weights
  if (prevWeights && prevWeights.length === n) {
    w = w.map((target, i) => {
      const prev = prevWeights[i] || 0;
      const d = target - prev;
      if (Math.abs(d) < cfg.deadband) return prev;
      return prev + clip(d, -cfg.maxStep, cfg.maxStep);
    });
  }
  return w.map((x) => clip(x, 0, cfg.maxWeight));
}

// Adapter guesses for desk-style engines; harmless if unused.
export function decide(state) {
  const prices = state.prices || state.history || state.closes;
  const prev = state.weights || state.currentWeights || null;
  return targetWeights(prices, prev);
}
export default { targetWeights, decide, CFG };
