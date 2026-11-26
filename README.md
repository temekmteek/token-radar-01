# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/temekmteek/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/temekmteek/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A token launch radar: it reads a sealed snapshot of every protocol DefiLlama tracks (758 protocols, 2026-11-14), finds the ones that record no token and are not a wrapped or staked product of one that trades, ranks them by what their launch would be worth, and shows a reader how to farm each one. An AI judge compares the dashboards two at a time; the 10 best share $1,325.

## Run it

```sh
node main.ts
```

In the grader, the snapshot is mounted at `/input/snapshot.json` and the output goes to `$MAKEFUN_OUTPUT_DIR`. Locally:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input /path/to/snapshot.json
```

The program writes `board.json` (the ranked board), `data.js` (the dashboard's data), copies `dashboard/` and `screenshots/` to the output directory, and writes `dossier.json` with `buildDossier` from `vendor/makefun-board.ts`. Node 22.18 or later, standard library only, nothing to install.

## The board

178 rows: the whole 40-protocol watchlist (every protocol with at least $50M TVL and no token on record) plus 138 early rows below the floor. The top of the board:

| Rank | Protocol | TVL | Implied value |
|---|---|---|---|
| 1 | Steakhouse Financial | $2.75B | $403.6M |
| 2 | Gauntlet | $1.58B | $240.4M |
| 3 | USDD | $1.06B | $155.8M |
| 4 | Veda | $1.56B | $150.8M |
| 5 | Bittensor dTAO | $376.0M | $57.6M |

## The model (radar-2)

```
implied = TVL × category multiple × growth multiplier × maturity × launch factor
```

- **Category multiple**: comparables from the snapshot itself. The 144 protocols that already have a market cap give a median `mcap / TVL` per category (winsorized at 5×, shrunk toward the all-market median of 0.1689 when a category has few samples, clamped to [0.02, 1.00]). Bridges price near 0.64× TVL; liquid staking near 0.08×.
- **Growth multiplier**: `1 + clamp(change_7d, −30, +60) / 100 × 0.5`.
- **Maturity**: `0.6 + min(age_days, 1095) / 1095 × 0.4`.
- **Launch factor**: `0.85 + 0.20 × age_score + 0.10 × chain_score`, a heuristic weight peaking at 730 days without a token — stated as a heuristic on the dashboard, never as a probability.

No protocol name is ever special-cased: the same function scores every row. The full derivation, the per-category multiples and the limitations are in [docs/methodology.md](docs/methodology.md); the dashboard recomputes every row from the same formula and self-checks against `board.json`.

Each row carries a six-step farm plan derived from its category, chains, TVL and age, with concrete costs and times. A protocol "records no token" in the snapshot's sense only — the snapshot is DefiLlama's record, not proof a token does not exist.

## Layout

- `main.ts` — the entrypoint: reads the snapshot, scores the board, writes the outputs.
- `lib/model.ts` — the radar-2 model, the farm plans and the gate checks.
- `dashboard/` — the static page (no network): the ranked board, filters, a detail view per protocol and the live-token view.
- `screenshots/` — the board, a protocol's detail view and a filtered view.
- `vendor/makefun-board.ts` — make.fun's dossier library, copied from the kit.
- `docs/methodology.md` — the model's derivation and limits.

## License

MIT. See [LICENSE](LICENSE).

---

<sub>Entered on [make.fun](https://make.fun/?ref=w5yff7rh&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
