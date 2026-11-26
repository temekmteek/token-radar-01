# Token Radar — Model Methodology (radar-2)

This document states exactly how the radar-2 model scores every protocol, so the dashboard can
show the same arithmetic the board was built with, and a reader can reproduce any row by hand.
Everything below is derived from the sealed snapshot alone
(`input/snapshot.json`, DefiLlama protocols fetched 2026-11-14, `as_of` 2026-11-14, 758 protocols,
40 on the watchlist). No protocol name is special-cased, no outside price or ranking is used, and
the same function scores every row.

## 1. The formula

For one pre-token protocol:

```
implied_value_usd = max(1, round(
  tvl_usd
  × category_multiple
  × growth_multiplier
  × maturity_multiplier
  × launch_factor
))
```

| Factor | Definition | Range on this snapshot |
| --- | --- | --- |
| `category_multiple` | Median mcap/TVL of the protocol's category among live-token protocols, shrunk toward the global median (§2) | 0.0764 – 0.6363 |
| `growth_multiplier` | `1 + clamp(change_7d, −30, 60) / 100 × 0.5`; missing `change_7d` counts as 0 | 0.85 – 1.30 |
| `maturity_multiplier` | `0.6 + min(age_days, 1095) / 1095 × 0.4`; unknown age uses 365 days | 0.60 – 1.00 |
| `launch_factor` | `0.85 + 0.20 × age_score + 0.10 × chain_score`, a stated heuristic (§4), not a prediction | 0.85 – 1.15 |

`age_days` is whole days from `listed_at` to `as_of`. Every row in `board.json` carries its full
breakdown in `row.model`: `base_multiple` (the global median, §2), `growth_pct`,
`growth_multiplier`, `maturity_multiplier`, `age_days`, `category_multiple`, `category_sample`
(how many live-token protocols back the category multiple), `launch_factor`, `launch_age_score`
and `launch_chain_score`.

## 2. Category multiples: a comps valuation

This is the model's core and its main difference from the starter (which used one flat 0.25× TVL
for every protocol). It is a standard comparable-companies valuation: what is the market paying
per dollar of TVL for protocols like this one?

**Fitted at run time.** `categoryMultiples(snapshot)` in `lib/model.ts` builds the table from the
snapshot's own 144 live-token protocols on every run — a future snapshot re-fits the table, so the
board never replays a stale multiple.

**Construction.**

1. Each live-token protocol contributes one ratio, `mcap_usd / tvl_usd`, winsorized at 5×
   (`ratio_winsor`). Winsorizing matters: the raw ratios run from 0.0× to 400.2× (one prediction
   market) with a mean of 4.48×, so a mean would be meaningless; the median is the robust centre.
2. The **global multiple** is the median of all 144 ratios: **0.1689**.
3. A category with at least 3 live-token protocols (`category_min_sample`) gets a shrunk blend of
   its own median and the global median, weight `n / (n + 5)` on its own median
   (`category_shrinkage` = 5). A category with fewer than 3 comps — or none at all — falls back to
   the global median outright, so a single outlier protocol can never set a whole category's
   multiple (e.g. Risk Curators has one live comp at 2.97× and still scores at 0.1689×).
4. Every multiple is clamped to [0.02, 1.00].

**Fitted table on the sealed snapshot** (median = winsorized median mcap/TVL; multiple = what the
model applies; `—` means the category falls back to the global median):

| Category | Live comps (n) | Median mcap/TVL | Applied multiple |
| --- | --- | --- | --- |
| Cross Chain Bridge | 4 | 1.2205 | 0.6363 |
| Canonical Bridge | 8 | 0.7464 | 0.5243 |
| Privacy | 3 | 0.9691 | 0.4690 |
| Basis Trading | 8 | 0.4822 | 0.3617 |
| Dexs | 11 | 0.3424 | 0.2882 |
| RWA | 9 | 0.2748 | 0.2370 |
| CDP | 3 | 0.1687 | 0.1688 |
| Indexes | 3 | 0.1477 | 0.1609 |
| Lending | 15 | 0.1324 | 0.1415 |
| Yield | 13 | 0.1206 | 0.1340 |
| Bridge | 8 | 0.0884 | 0.1194 |
| Yield Aggregator | 5 | 0.0504 | 0.1096 |
| Onchain Capital Allocator | 3 | 0.0059 | 0.1078 |
| Liquid Staking | 11 | 0.0343 | 0.0764 |
| All other categories (n < 3 or no live comps) | 0–2 | — | **0.1689** (global median) |

The spread is the point: a DEX dollar of TVL is worth 0.2882× in implied value while a liquid
staking dollar is worth 0.0764×, because that is what the market actually pays for those
businesses. A flat multiple cannot see that; this table can, and it is computed, not asserted.

## 3. Growth and maturity

- **Growth.** `change_7d` is clamped to [−30, +60] and weighted 0.5. Seven days is a noisy window —
  the snapshot's pre-token changes run from −72.7% to +4,448.5% — so the clamp stops one hot week
  (or one manipulated week) from deciding a rank, while genuine momentum still moves the value
  by up to ±30%. Missing `change_7d` (2 pre-token protocols) counts as 0% growth.
- **Maturity.** Unchanged from the starter: a protocol that has run longer with no token has a
  larger, stickier user base to tokenize, so value rises from 0.6× at listing to 1.0× at three
  years. Unknown age (24 pre-token protocols) uses 365 days (0.7333×).

## 4. Launch factor: a heuristic weight, not a prediction

```
age_score   = 1 − |age_days − 730| / 730, clamped to [0, 1]; unknown age scores 0.5
chain_score = min(number of chains, 5) / 5
launch_factor = 0.85 + 0.20 × age_score + 0.10 × chain_score        ∈ [0.85, 1.15]
```

Nothing in the snapshot says whether or when a token will launch, and this factor does not pretend
otherwise. It is a stated prior, and the dashboard must label it as such:

- The **age score humps at two years (730 days)**. A protocol younger than that is still proving
  itself; one far older has had years to launch and has not. Both score below a two-year-old.
  This is a judgement call, stated here so it can be argued with — the honest alternative (older
  always means likelier) is equally unproven by this data.
- The **chain score** rewards footprint: a protocol live on five or more chains has a wider
  distribution surface a token would serve.
- The factor is deliberately small (±15%): it can break ties between similar protocols, but it
  cannot outvote TVL or the category multiple.

## 5. Which protocols the board ranks

- **Watchlist (40):** every slug in the snapshot's `watchlist`, always. The watchlist is the
  floor, never the ceiling.
- **Early rows (138):** pre-token protocols below the $50M floor that pass the *same*
  wrapped/staked/bridged test the watchlist applies (input/README.md): category not in {Bridge,
  Canonical Bridge, Liquid Staking, Liquid Restaking, Restaked BTC, CEX}, name carrying no whole
  word `wrapped` / `staked` / `staking`, and name not beginning with an exchange's name. The
  snapshot carries no `parentProtocol` field, so this is the rule as far as its ten fields can
  express it.
- **Deliberately not ranked:** pre-token protocols at or above the floor that are *not* on the
  watchlist (63 of them, e.g. the largest bridges and staked-ETH products). By the house rule
  those are wrapped, staked or bridged products of tokens that already trade — ranking them
  would put a wrapped Bitcoin at the top of a "tokens that do not exist yet" board. The floor
  filter is what keeps them off; below the floor the category-and-name test does the same work.
- **Live-token protocols (24 shown separately):** the largest by market cap, excluding CEX. They
  are never mixed into the ranking: their market cap is a fact, not a model.

Board total: **178 rows** (40 watchlist + 138 early). Ranks 1–178, implied value strictly
non-increasing, 178 distinct values.

## 6. Worked examples (reproducible from `board.json`)

**Rank 1 — Steakhouse Financial (Risk Curators, TVL $2,753,981,495, 7d −2.19%, age 543d,
11 chains):** category multiple 0.1689 (1 live comp → global fallback) × growth 0.9890 ×
maturity 0.7984 × launch 1.0988 (age score 0.7438, chain score 1.0):
$2,753,981,495 × 0.1689 = $465,147,475; × 0.9890 × 0.7984 × 1.0988 = **$403,567,853**.

**Rank 5 — Bittensor dTAO (Dexs, TVL $376,026,255, 7d −6.56%, age 56d, 1 chain):** category
multiple 0.2882 (11 live comps) × growth 0.9672 × maturity 0.6205 × launch 0.8853 (age score
0.0767, chain score 0.2): $376,026,255 × 0.2882 = $108,370,767; × 0.9672 × 0.6205 × 0.8853 =
**$57,574,757**. The Dexs multiple lifts it above larger-TVL protocols in cheaper categories —
the comps table doing its job.

## 7. Farm plans

Every row carries 6 steps, each a single string with action, cost and time. All six are derived
from the protocol's own record — category, chains, TVL, age — never from its name:

1. **Wallet setup** — a fresh wallet holding only farm funds; no cost; 5 minutes.
2. **Main action by category** — supply (Lending/CDP), provide liquidity (Dexs/Yield), vault
   deposit (Risk Curators / Onchain Capital Allocator / Basis Trading), mint (RWA / Stablecoin),
   stake, hedge (Derivatives), buy cover (Insurance), and so on. Capital follows TVL: $250
   (TVL ≥ $5B), $150 (≥ $1B), $100 (≥ $100M), $50 (below). Gas follows the main chain by name:
   about $4/tx on Ethereum mainnet, under $0.50 on low-fee chains (Arbitrum, Optimism, Base,
   Solana is under $0.05, Bitcoin about $2, Tron about $1, otherwise about $1).
3. **Second qualifying action** — a different move from the first, so the wallet shows real use:
   borrow $20 and repay it (Lending), a $25 weekly swap (Dexs), or a $25 repeat position on the
   protocol's second chain when it runs on two or more chains.
4. **Hold** — at least 60 days if the protocol is under 180 days old, 45 days if under a year,
   otherwise 30 days; the capital stays in the position.
5. **Points check** — open the protocol's own points/rewards page; claim only from the link it
   publishes; never pay to claim.
6. **Log and unwind** — record wallet, dates and transactions; unwind in reverse order and keep
   the receipts.

Across the 178 rows (1,068 steps) step lengths run 135–221 characters, mean 166 — inside the
gate's 20–600 characters.

## 8. Limitations — read before trusting the board

1. **Implied value is a comps estimate, not a price.** It assumes a future token would trade at
   the median mcap/TVL of its category's live tokens. Categories differ for real reasons (a
   liquid-staking token captures less value per TVL dollar than a DEX token), but a median is
   still a blunt instrument: within Dexs, live multiples range from 0.07× to 1.75×.
2. **Small samples.** Only 15 categories have ≥ 3 live comps; the rest — including Risk Curators,
   which holds the board's top two rows — fall back to the global median. That is honest, but it
   means the top of the board is ranked mostly by TVL, not by category economics.
3. **Seven-day growth is noise.** The clamp limits the damage, but a single week's TVL move is a
   weak signal; a 30-day window would be steadier and is not in the snapshot.
4. **The launch factor is a prior, not evidence.** No field in the snapshot records fundraising,
   points programs, governance votes or team statements — the things that actually precede a
   launch. The factor can only tilt, never predict.
5. **"No token on record" is not "no token".** The snapshot records what DefiLlama records; a
   protocol may have a token its record does not carry. The board says "records no token", never
   "has none".
6. **The early-rows filter is approximate.** Without `parentProtocol` in the snapshot, a small
   wrapped or staked product below the floor can only be caught by its category or name, not by
   its parentage.

## 9. For the dashboard: recomputing a row in the page

`data.js` (`window.RADAR`) carries `model` (all constants above), `model_version` (`radar-2`),
and one compact row per protocol — but the compact row does **not** carry the category multiple,
so the page must embed the fitted table from §2 as a constant (it is snapshot-derived data, like
the board itself) and recompute:

```
multiple = CATEGORY_TABLE[row.category] ?? model.base_multiple   // base_multiple = 0.1689, the global median
growth   = clamp(row.change_7d ?? 0, model.growth_floor, model.growth_cap)
growthMult = 1 + growth / 100 * model.growth_weight
age      = row.age_days ?? model.unknown_age_days
maturity = model.maturity_floor + min(age, model.maturity_days) / model.maturity_days * model.maturity_range
ageScore = age_days == null ? 0.5 : clamp(1 - |age_days - model.launch_age_peak_days| / model.launch_age_peak_days, 0, 1)
chainScore = min(row.chains.length, 5) / 5
launch   = model.launch_floor + model.launch_weight_age * ageScore + model.launch_weight_chains * chainScore
implied  = max(1, round(row.tvl_usd * multiple * growthMult * maturity * launch))
```

The recomputed value must equal `row.implied_value_usd` exactly; the detail view should say so
("the page recomputes this row as $X, the same number board.json carries") and show the §2
table, the launch-factor caveat from §4, and the limitations from §8 in a visible "Model" section.
The farm plan in the detail view is generated in the page from the same derivation as §7
(category, chains, TVL, age) — or read from `board.json`, which carries the identical strings.

## 10. Reproducing the board

```sh
mkdir -p /tmp/radar-out
MAKEFUN_OUTPUT_DIR=/tmp/radar-out node main.ts --input <kit>/input/snapshot.json
# 758 protocols, 40 on the watchlist, 178 rows scored (138 early, 24 live set aside)
```

Verification on this snapshot: `boardIssue(board, snapshot)` returns `null`; board 178 rows;
watchlist coverage 40/40; ranks 1–178 continuous; implied value non-increasing with 178 distinct
values ($403,567,853 down to $402,363); all 1,068 farm steps 135–221 characters; `dossier.json`
byte-identical to a fresh `buildDossier` rebuild; a second run is byte-identical across
`board.json`, `data.js` and `dossier.json`. The `screenshots/` shipped with this model run are
the kit starter's placeholders until the new dashboard is rendered and re-screenshotted.
