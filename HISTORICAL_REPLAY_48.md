# Chronological historical audit — v48

This is a chronological **replay**, not evidence that historical bets were placed or prospectively locked. The original frozen forecasts are untouched.

The runnable script is `scripts/evaluate-audit-calibration.mjs`; the full sanitized report is `public/audit-calibration-v48.json`. It snapshots baseline `ed7997196dc3618049d673eaa72a004bec287f69` directly from Git and separately bundles the current engine. Each report records both engine digests, data file hashes, eligible and excluded counts, market metrics and calibration bins.

## Method and candidate decision

The coherent candidate scales total goal intensity and shrinks the home/away goal share toward the expanding league home-goal share, then rebuilds the production joint goal process. A fixed 15-point grid was fitted using only 2024/25. The selected parameters were **intensity=1, imbalance=1**, i.e. no change. Selection was locked before opening 2025/26 and 2026/27 in this run. No empirical coefficient improvement is claimed or deployed.

Calibration used **1,726 eligible matches from 2,094 source records** across six leagues. The cold diagnostic contains **1,698 eligible matches** from 2025/26. That season has already been examined in earlier project audits, so it is a reused diagnostic holdout, not a pristine unseen external test.

The post-prior production-path diagnostic contains **240 eligible matches** through 8 November 2026: **239 prior-backed warm forecasts and one venue-Poisson fallback**. The frozen prior becomes available on 1 June 2026; no earlier fixture is allowed to use it. This short partial season cannot validate every production league or future calibration behavior.

All same-day results are excluded because source kickoff timezone conventions are not independently verified. The model sees only previous dates; the target score, half score, shots and counts are stripped before prediction. The synthetic kickoff is noon UTC. The corrected same-day count cutoff therefore has no effect on this intentionally conservative replay.

## 1X2 results on identical fixture sets

Brier is the standard three-class sum of squared probability errors. Lower Brier/log loss is better. The frequency comparator uses only previous completed matches with Laplace smoothing; it is not a bookmaker benchmark.

| Population | Variant | Matches | Brier | Log loss | Top-class hit rate |
| --- | --- | ---: | ---: | ---: | ---: |
| 2025/26 cold diagnostic | baseline | 1698 | 0.600955 | 1.005522 | 52.53% |
| 2025/26 cold diagnostic | current | 1698 | 0.600955 | 1.005522 | 52.53% |
| 2025/26 cold diagnostic | candidate | 1698 | 0.600955 | 1.005522 | 52.53% |
| 2025/26 cold diagnostic | leagueFrequency | 1698 | 0.653892 | 1.080614 | 43.52% |
| 2026/27 warm-path diagnostic | baseline | 240 | 0.546082 | 0.929113 | 58.33% |
| 2026/27 warm-path diagnostic | current | 240 | 0.546082 | 0.929113 | 58.33% |
| 2026/27 warm-path diagnostic | candidate | 240 | 0.546082 | 0.929113 | 58.33% |
| 2026/27 warm-path diagnostic | leagueFrequency | 240 | 0.633855 | 1.045124 | 46.25% |

The cold and warm rows are different populations. Their different hit rates must **not** be presented as a before/after accuracy improvement. Baseline and current scores are unchanged on this replay. The candidate also stays identical because its selected transform is the identity.

## Calibration limitations that remain

On the cold 2025/26 replay, among selections with model probability at least 60%:

- 2.5 under: **223 matches**, mean model probability **63.98%**, observed event rate **56.95%**, Brier **0.2508**.
- 2.5 over: **341 matches**, mean model probability **66.18%**, observed event rate **59.82%**, Brier **0.2432**.

On the warm diagnostic:

- 2.5 under: **11 matches**, mean probability **63.76%**, observed event rate **45.45%**. This sample is too small for a strong conclusion.
- 2.5 over: **68 matches**, mean probability **67.17%**, observed event rate **66.18%**.

The report supplies per-market counts, Brier/log loss, mean probability, observed frequency, 0.5-threshold classification accuracy, Wilson intervals and calibration buckets. Correlated alternative selections are not counted as independent fixtures. Paired candidate-versus-baseline confidence intervals resample at fixture level, retaining each match's market bundle.

Full-time goal lines, BTTS/result/double-chance, first-half score markets, full-time corners and full-time card-count markets are reported where actual data exist. First-half card events, first-half corners and individual player shots are unavailable in these CSVs. Cards are card counts, not Iddaa card points.

No verified historical Iddaa prices or bet-time market availability were available. Actual low/high Iddaa price groups, executable coupons and ROI are therefore not evaluated. Fair odds or hypothetical prices are never substituted for observed prices. The frozen production daily cohort is not used as a historical outcome test.

## Reproduction

```sh
node scripts/evaluate-audit-calibration.mjs /path/to/football-data-mirror public/audit-calibration-v48.json ed7997196dc3618049d673eaa72a004bec287f69
```

The mirror must contain the E0, D1, I1, SP1, F1 and T1 CSVs for 2425, 2526 and 2627 under `data/fd/`. The script makes no network requests. Engine/data hashes in the report delimit the actual evidence; newer source files can change the eligible diagnostic period. Live provider matching, signed-in browser flows and actual bookmaker payouts require separate checks.
