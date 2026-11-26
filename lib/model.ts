// The token radar's model, radar-2: one snapshot of the protocol universe in, one ranked board out.
//
// The board covers every slug in the snapshot's watchlist (the floor, never a ceiling) and adds
// pre-token protocols below the watchlist floor: the early rows the radar exists to find. A protocol is
// pre-token when its index entry records no token (no market cap, no CoinGecko id, no symbol); the
// snapshot's live-token protocols are kept apart and shown as the market's own values, never mixed into
// the ranked board.
//
// Implied value follows only from the snapshot's own figures, in four factors:
//
//   category multiple  = the mcap/TVL comps multiple for the protocol's category, fitted at run time
//                        from the snapshot's own live-token protocols (see categoryMultiples)
//   growth             = clamp(change_7d, -30, 60) per cent; missing change_7d counts as 0
//   growthMult         = 1 + (growth / 100) x GROWTH_WEIGHT
//   maturity           = 0.6 + min(age_days, 1095) / 1095 x 0.4   (age_days unknown: 365)
//   launch factor      = 0.85 + 0.20 x ageScore + 0.10 x chainScore, a stated heuristic weight,
//                        not a prediction (see launchFactor)
//   implied            = max(1, round(tvl_usd x categoryMultiple x growthMult x maturity x launch))
//
// The constants are the house model's, stated in the dashboard and changeable in the model sandbox. No
// protocol name is ever special-cased: the same function scores every row. The category multiples are
// fitted from the snapshot on every run, so a future snapshot re-fits them; the dashboard's methodology
// page prints the fitted table for the snapshot this board was built on.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The model's constants, as the dashboard states them and the sandbox may change them. */
export interface ModelConstants {
  base_multiple: number;
  growth_weight: number;
  growth_floor: number;
  growth_cap: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  launch_age_peak_days: number;
  launch_weight_age: number;
  launch_weight_chains: number;
  launch_floor: number;
  category_min_sample: number;
  category_shrinkage: number;
  multiple_floor: number;
  multiple_cap: number;
  ratio_winsor: number;
}

export const MODEL: ModelConstants = {
  // The global comps median: mcap/TVL across the snapshot's live-token protocols, winsorized at 5x.
  // Fitted on the sealed snapshot (144 live protocols, median 0.1689); the runtime recomputes it from
  // the snapshot on every run, and this constant is the no-comps prior and the dashboard's display value.
  base_multiple: 0.1689,
  growth_weight: 0.5,
  growth_floor: -30,
  growth_cap: 60,
  maturity_floor: 0.6,
  maturity_range: 0.4,
  maturity_days: 1095,
  unknown_age_days: 365,
  // The launch factor's hump peaks at a protocol two years into its pre-token run.
  launch_age_peak_days: 730,
  launch_weight_age: 0.2,
  launch_weight_chains: 0.1,
  launch_floor: 0.85,
  // Comps: a category needs this many live-token protocols before its own median is trusted at all.
  category_min_sample: 3,
  // Shrinkage strength: a category median's weight is n / (n + category_shrinkage).
  category_shrinkage: 5,
  multiple_floor: 0.02,
  multiple_cap: 1.0,
  // One live protocol's mcap/TVL ratio is winsorized at this value before any median is taken.
  ratio_winsor: 5,
};

/** The model's version label: the dashboard names it and the rules quote it. */
export const MODEL_VERSION = 'radar-2';

/** How many pre-token protocols below the watchlist floor the early radar carries. Set above the
 *  eligible count on this snapshot (138), so the early radar is every eligible protocol, not a TVL cut. */
export const EARLY_ROWS = 1000;

/** How many live-token protocols the Live token view carries, by market cap. */
export const LIVE_ROWS = 24;

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One row of board.json: the ranked board's row. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
    category_multiple: number;
    category_sample: number;
    launch_factor: number;
    launch_age_score: number;
    launch_chain_score: number;
  };
  farm_steps: string[];
}

/** The dashboard's compact view of one row, with farm plans generated in the page. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  age_days: number | null;
  implied_value_usd: number;
  growth_multiplier: number;
  maturity_multiplier: number;
}

/** A live-token protocol: it already trades, so the board shows the market's own value, not a model's. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
}

/** Everything the dashboard needs: the board, the live set, and the model it runs. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

/** A finite number, else `fallback`. */
function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The median of a non-empty list of numbers. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid]!;
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** One category's fitted comps multiple: its median mcap/TVL, how many live protocols back it, and the
 *  shrunk multiple the model actually applies. */
export interface CategoryMultiple {
  multiple: number;
  sample: number;
  median: number;
}

/** The comps table fitted from one snapshot: the global median and one entry per live-token category. */
export interface CategoryMultiples {
  globalMultiple: number;
  byCategory: Map<string, CategoryMultiple>;
}

/**
 * The category comps table, fitted at run time from the snapshot's own live-token protocols.
 *
 * Each live-token protocol contributes one ratio, mcap_usd / tvl_usd, winsorized at `ratio_winsor`
 * (a single 400x ratio must not move a median). The global multiple is the median of all 144 ratios
 * on this snapshot (0.1689). A category with at least `category_min_sample` live protocols gets a
 * shrunk blend of its own median and the global median, weight n / (n + category_shrinkage); a
 * category with fewer comps, or none at all, falls back to the global median outright, so a lone
 * outlier protocol can never set a whole category's multiple. Every multiple is clamped to
 * [multiple_floor, multiple_cap]. A snapshot with no live-token protocol at all falls back to
 * `model.base_multiple` for the global multiple.
 */
export function categoryMultiples(snapshot: Snapshot, model: ModelConstants = MODEL): CategoryMultiples {
  const byCategory = new Map<string, number[]>();
  const all: number[] = [];
  for (const p of snapshot.protocols) {
    if (p.mcap_usd === null || p.tvl_usd <= 0) continue;
    const ratio = Math.min(p.mcap_usd / p.tvl_usd, model.ratio_winsor);
    all.push(ratio);
    const key = p.category ?? 'Other';
    const list = byCategory.get(key);
    if (list === undefined) byCategory.set(key, [ratio]);
    else list.push(ratio);
  }
  const globalMultiple = all.length > 0 ? median(all) : model.base_multiple;
  const fitted = new Map<string, CategoryMultiple>();
  for (const [category, ratios] of byCategory) {
    const catMedian = median(ratios);
    const n = ratios.length;
    let multiple: number;
    if (n >= model.category_min_sample) {
      const w = n / (n + model.category_shrinkage);
      multiple = w * catMedian + (1 - w) * globalMultiple;
    } else {
      multiple = globalMultiple;
    }
    multiple = Math.min(model.multiple_cap, Math.max(model.multiple_floor, multiple));
    fitted.set(category, { multiple: round4(multiple), sample: n, median: round4(catMedian) });
  }
  return { globalMultiple: round4(globalMultiple), byCategory: fitted };
}

/** The multiple (and backing sample) one category scores with under a fitted comps table. The table
 *  already encodes the small-sample rule, so a category with too few comps carries the global
 *  multiple in the table itself; a category with no comps at all falls back here. */
export function categoryMultipleFor(category: string | null, multiples: CategoryMultiples): CategoryMultiple {
  const hit = category === null ? undefined : multiples.byCategory.get(category);
  if (hit !== undefined) return hit;
  return { multiple: multiples.globalMultiple, sample: 0, median: multiples.globalMultiple };
}

/**
 * The launch factor: a stated heuristic weight on how close a pre-token protocol looks to issuing a
 * token, built only from how long it has run with no token and how many chains it runs on. It is NOT
 * a probability and NOT a prediction — nothing in the snapshot says whether a token will ever launch.
 * The age score humps at `launch_age_peak_days` (two years): a protocol younger than that is still
 * proving itself, and one far older has had years to launch and has not, so both score below a
 * two-year-old. The chain score is min(chains, 5) / 5: a multi-chain footprint is a wider distribution
 * surface a token would serve. Unknown age scores 0.5, neutral. The factor ranges
 * [launch_floor, launch_floor + launch_weight_age + launch_weight_chains] = [0.85, 1.15].
 */
export function launchFactor(
  age: number | null,
  chainCount: number,
  model: ModelConstants = MODEL,
): { factor: number; ageScore: number; chainScore: number } {
  const ageScore =
    age === null ? 0.5 : Math.min(1, Math.max(0, 1 - Math.abs(age - model.launch_age_peak_days) / model.launch_age_peak_days));
  const chainScore = Math.min(Math.max(chainCount, 0), 5) / 5;
  const factor = model.launch_floor + model.launch_weight_age * ageScore + model.launch_weight_chains * chainScore;
  return { factor: round4(factor), ageScore: round4(ageScore), chainScore: round4(chainScore) };
}

/** The multipliers and the implied value one protocol gets under `model`. Pass the snapshot's fitted
 *  comps table as `multiples` (buildBoard always does); without it the protocol scores at the model's
 *  global multiple, `model.base_multiple`, with a sample of zero. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  multiples?: CategoryMultiples,
): {
  implied: number;
  growthPct: number;
  growthMult: number;
  maturityMult: number;
  age: number | null;
  categoryMultiple: number;
  categorySample: number;
  launchFactor: number;
  ageScore: number;
  chainScore: number;
} {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const growthMult = 1 + (growthPct / 100) * model.growth_weight;
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const comp =
    multiples === undefined
      ? { multiple: model.base_multiple, sample: 0 }
      : categoryMultipleFor(protocol.category, multiples);
  const launch = launchFactor(age, protocol.chains.length, model);
  const implied = Math.max(
    1,
    Math.round(protocol.tvl_usd * comp.multiple * growthMult * maturityMult * launch.factor),
  );
  return {
    implied,
    growthPct,
    growthMult,
    maturityMult,
    age,
    categoryMultiple: comp.multiple,
    categorySample: comp.sample,
    launchFactor: launch.factor,
    ageScore: launch.ageScore,
    chainScore: launch.chainScore,
  };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol records no token at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the board may rank: pre-token, not an exchange, not a versioned pool. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

/**
 * Whether a protocol is a wrapped, staked or bridged product of a token that already trades, by the
 * house watchlist rule itself (input/README.md): its category is a bridge or liquid-staking one, its
 * name carries a whole word `wrapped`, `staked` or `staking`, or it begins with an exchange's name.
 * The snapshot carries no parentProtocol field, so this is the rule as far as its ten fields can
 * express it. The watchlist applies it above the floor; the early radar applies the same rule below
 * the floor, so no board row is a wrapped product of a token that already trades.
 */
const EXCLUDED_CATEGORIES = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC', 'CEX']);
const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
const EXCHANGE_PREFIXES = ['Binance', 'Coinbase', 'Bybit', 'Kraken', 'Bitget', 'OKX', 'Bitfinex', 'Gemini'];

export function isExcludedProduct(p: SnapshotProtocol): boolean {
  if (p.category !== null && EXCLUDED_CATEGORIES.has(p.category)) return true;
  if (WRAPPED_WORD.test(p.name)) return true;
  return EXCHANGE_PREFIXES.some((prefix) => p.name.startsWith(prefix));
}

/** The snapshot's protocol by slug. */
function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The headline sentence's figures: how many watchlist slugs, how many rows, how many live protocols. */
export interface BoardSummary {
  watchlist_size: number;
  board_size: number;
  early_size: number;
  live_size: number;
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const multiples = categoryMultiples(snapshot, model);
  const chosen = new Map<string, SnapshotProtocol>();
  // The watchlist is the floor: every slug, even one the snapshot no longer carries (it cannot, but the
  // board's coverage is the gate's row and is never gambled on a missing record).
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined) chosen.set(slug, p);
  }
  // The early radar: pre-token protocols below the watchlist floor that pass the same
  // wrapped/staked/bridged test the watchlist applies, capped only by EARLY_ROWS. Above the floor, a
  // non-watchlist pre-token protocol is a wrapped, staked or bridged product by the house rule (WBTC,
  // staked ETH, canonical bridges), so the floor filter is what keeps those off the board; below the
  // floor the category-and-name test does the same work. Never a replacement for a watchlist row: a
  // chosen protocol stays chosen.
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && !isExcludedProduct(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const s = impliedValue(p, snapshot.as_of, model, multiples);
    return { p, ...s };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: model.base_multiple,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
      category_multiple: s.categoryMultiple,
      category_sample: s.categorySample,
      launch_factor: s.launchFactor,
      launch_age_score: s.ageScore,
      launch_chain_score: s.chainScore,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string: its action, then its cost and time, within the gate's 20..600 characters. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Hold the position and check the protocol's own page.`;
  return s;
}

/** The first chain a protocol names, or a neutral phrase. */
function chainOf(p: SnapshotProtocol): string {
  return p.chains.length > 0 ? p.chains[0]! : 'its main chain';
}

/** The second chain a protocol names, or null when it runs on one chain only. */
function secondChainOf(p: SnapshotProtocol): string | null {
  return p.chains.length > 1 ? p.chains[1]! : null;
}

/** How much capital one farm position needs, from the protocol's own TVL. */
function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

/** How long to hold, from the protocol's age: younger protocols get a longer qualifying window. */
function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

/**
 * What one transaction costs on a chain, by the chain's name alone: Ethereum mainnet is the dear
 * one, the big L2s and fast L1s are cents, Solana is fractions of a cent. These are the usual
 * mainnet levels at the snapshot's date, stated as a range in the step text, never a live quote.
 */
function gasPerTx(chain: string): { usd: number; label: string } {
  const c = chain.toLowerCase();
  if (c.includes('ethereum')) return { usd: 4, label: 'about $4 of gas per transaction on Ethereum mainnet' };
  if (c.includes('solana')) return { usd: 0.05, label: 'under $0.05 of gas per transaction on Solana' };
  if (c.includes('bitcoin')) return { usd: 2, label: 'about $2 of network fees per transaction on Bitcoin' };
  if (c.includes('tron')) return { usd: 1, label: 'about $1 of energy fees per transaction on Tron' };
  if (
    c.includes('arbitrum') || c.includes('optimism') || c.includes('base') || c.includes('polygon') ||
    c.includes('avalanche') || c.includes('binance') || c.includes('bnb') || c.includes('linea') ||
    c.includes('scroll') || c.includes('zksync') || c.includes('starknet') || c.includes('mantle') ||
    c.includes('blast') || c.includes('mode') || c.includes('ink') || c.includes('unichain') ||
    c.includes('sonic') || c.includes('berachain') || c.includes('monad') || c.includes('hyperliquid') ||
    c.includes('sui') || c.includes('aptos') || c.includes('plume') || c.includes('katana') ||
    c.includes('arc') || c.includes('tempo') || c.includes('stable')
  ) {
    return { usd: 0.5, label: 'under $0.50 of gas per transaction on this low-fee chain' };
  }
  return { usd: 1, label: 'about $1 of gas per transaction' };
}

/** A readable gas figure for a week of repeated actions on a chain (two transactions). */
function weeklyGas(chain: string): string {
  const g = gasPerTx(chain);
  const weekly = g.usd * 2;
  if (weekly < 0.2) return 'under $0.10 of gas a week';
  if (weekly < 1) return 'under $1 of gas a week';
  return `about $${Math.round(weekly)} of gas a week`;
}

/** The category's main action, in the words a farmer can follow. */
function actionFor(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Supply $${capital} of USDC to ${name} on ${chain} and keep the position open.`;
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) return `Provide $${capital} of liquidity to ${name}'s main pool on ${chain} and keep the position open.`;
  if (c.includes('bridge')) return `Bridge $${capital} of USDC to ${chain} through ${name} and use the bridged funds in its app.`;
  if (c.includes('staking') || c.includes('restak')) return `Stake $${capital} of the chain's staking asset through ${name} and keep the receipt.`;
  if (c.includes('perpetual') || c.includes('derivative')) return `Deposit $${capital} of USDC as margin on ${name} and open one small hedge.`;
  if (c.includes('prediction')) return `Fund $${capital} and place one market position on ${name}.`;
  if (c.includes('curator') || c.includes('allocator')) return `Deposit $${capital} into a ${name} vault on ${chain} and keep the shares.`;
  if (c.includes('basis')) return `Deposit $${capital} into a ${name} basis vault on ${chain} and keep the position open.`;
  if (c.includes('stable')) return `Mint or deposit $${capital} of the stable asset through ${name} on ${chain}.`;
  if (c.includes('rwa')) return `Mint $${capital} of the protocol's yield asset on ${chain} and hold it.`;
  if (c.includes('insurance')) return `Buy $${capital} of cover from ${name} on ${chain} and keep the policy.`;
  if (c.includes('index')) return `Buy $${capital} of the ${name} index token on ${chain} and hold it.`;
  if (c.includes('chain')) return `Bridge $${capital} of USDC to ${name} and use it in the chain's own apps.`;
  if (c.includes('payment')) return `Route $${capital} of payments through ${name} on ${chain}.`;
  if (c.includes('governance')) return `Deposit $${capital} into ${name} on ${chain} and vote in its next round.`;
  if (c.includes('farm')) return `Deposit $${capital} of USDC into a ${name} farm on ${chain} and keep the position open.`;
  return `Deposit $${capital} of USDC into ${name} on ${chain} and keep the position open.`;
}

/** The second qualifying action: a different move from the first, so the wallet shows real use. */
function secondActionFor(p: SnapshotProtocol, chain: string, secondChain: string | null): string {
  const c = (p.category ?? '').toLowerCase();
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) {
    return `Borrow $20 against the deposit, hold the loan for a week, then repay it in full.`;
  }
  if (c.includes('dex') || c.includes('yield') || c.includes('leveraged farm')) {
    return `Swap $25 through ${p.name}'s main pool on ${chain} once a week, in addition to the liquidity position.`;
  }
  if (secondChain !== null) {
    return `Repeat a $25 position once on ${secondChain}, the protocol's second chain, so the wallet is active on two chains.`;
  }
  if (c.includes('curator') || c.includes('allocator') || c.includes('basis')) {
    return `Vote in the vault's next allocation round, or deposit a further $25, once a week.`;
  }
  return `Make one further qualifying action each week, such as a swap, a deposit or a vote in the protocol's app.`;
}

/**
 * A protocol's farm plan: six steps, each an action with a cost and a time. The plan is derived from
 * the protocol's own record (category, chains, TVL, age), never from a hand-written list of names:
 * the capital follows its TVL, the gas follows its main chain, the hold follows its age, and a
 * multi-chain protocol gets a second-chain step.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainOf(p);
  const secondChain = secondChainOf(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const action = actionFor(p, capital, chain);
  const gas = gasPerTx(chain);
  const setupGas = gas.usd >= 4 ? 8 : gas.usd >= 1 ? 4 : 1;
  return [
    {
      text: `Use a fresh wallet that holds only the funds you plan to farm, and keep its seed phrase offline.`,
      cost: 'no cost to create the wallet',
      time: '5 minutes',
    },
    {
      text: action,
      cost: `$${capital} of capital and ${gas.label}`,
      time: '15 minutes to set up',
    },
    {
      text: secondActionFor(p, chain, secondChain),
      cost: secondChain !== null ? `$25 of capital and ${gasPerTx(secondChain).label}` : weeklyGas(chain),
      time: '10 minutes a week',
    },
    {
      text: `Hold the position for at least ${hold} days so the activity is counted in more than one snapshot.`,
      cost: `the $${capital} stays in the position`,
      time: `${hold} days`,
    },
    {
      text: `Before you withdraw, open the protocol's own points or rewards page and claim only from the link it publishes.`,
      cost: 'no fee to check, and never pay to claim',
      time: '10 minutes',
    },
    {
      text: `Write the wallet, the dates and every transaction in a farm log, then unwind in reverse order and keep the receipts.`,
      cost: `about $${setupGas} of gas to unwind`,
      time: '10 minutes to unwind',
    },
  ];
}

/** The live-token protocols, by market cap, for the dashboard's Live token view. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
    }));
}

/** A board row's compact form for data.js, with the farm plan generated in the page. */
export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const board = buildBoard(snapshot, model);
  const live = liveRows(snapshot);
  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    watchlist_size: snapshot.watchlist.length,
    board_size: board.length,
    early_size: early,
    live_size: live.length,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null: coverage, ranks, order, one shared implied value, and farm steps. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set(board.map((r) => r.slug));
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    const steps = r.farm_steps;
    if (steps.length < 3 || steps.length > 12) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
