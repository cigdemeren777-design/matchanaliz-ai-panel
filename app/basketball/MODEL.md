# NBA form + season v1

This is a pregame-only NBA regular-season model. It uses the last ten completed games and earlier games from each team's season. The feature order and exact coefficients are in `validated-form-model.json`. Rows must be final and at least four hours past their scheduled tip-off. Neutral-site games and the NBA Cup championship are not evaluated by this model. The existing formula is the neutral-site fallback.

- Winner: regularized logistic regression.
- Margin: difference between two ridge score estimates. Expected team points split the *existing* total projection using the learned margin, because total improvements did not reproduce reliably across seasons.
- The supplied residual vectors were obtained from the 2021–22 calibration season. The panel shows only total thresholds 210.5, 220.5 and 230.5, and an at-least-six-point home win. The separately measured 80% intervals were approximately 79% on the recent sample. They include overtime.

Training uses the public [NBA 2010–2024 score archive](https://github.com/NocturneBear/NBA-Data-2010-2024), spot matched against [FiveThirtyEight's archived NBA results](https://github.com/fivethirtyeight/data/tree/master/nba-elo). Reproduce the training using `scripts/train-nba-form.py` (install pandas, numpy, scipy and scikit-learn; the file documents input names). The more recent evaluation used [ESPN team schedules](https://site.api.espn.com/apis/site/v2/sports/basketball/nba/teams/1/schedule?season=2025&seasontype=2). It required matching score/teams/time in both team records; 2,294 games qualified after neutral-site and early-season eligibility checks.

| Same recent sample, 2024/25–2025/26 | Updated | Previous |
| --- | ---: | ---: |
| Winner correct | 1563/2294 | 1473/2294 |
| Winner Brier | .20620 | .21842 |
| Margin mean absolute error | 11.28 | 11.82 |
| Home points mean absolute error | 9.55 | 9.69 |
| Away points mean absolute error | 9.43 | 9.61 |
| Total mean absolute error | 15.17 | 15.17 |

These are historical evaluations, not guaranteed accuracy. The output does not incorporate injuries, starting lineups or individual player stats.

## v310 follow-up: short rest and bounded margin blend

The original logit gets 75% weight. The remaining 25% uses venue-adjusted margins clipped before adjustment at ±20 points over the season and last 20 games, with eight games of shrinkage. A short turnaround (16–32 hours) adjusts win logit and projected spread only when both previous results are recent and tipoff is within 24 hours. The total model and existing residual intervals are unchanged. Interval coverage has not been revalidated.

Replay from sportsdataverse ESPN schedules (download nba_schedule_YEAR.csv from the espn_nba_schedules GitHub release into /tmp/bYEAR). Run python scripts/nba-rest.py 2024 2025 2026 2027 then python scripts/nba-winner.py 2024 2025 2026 2027 for exploratory fitting, and node scripts/nba-rest.mjs 2024 2025 2026 2027 for definitive production comparisons against 0d223ea. The exploratory fit uses short rest directly. Deployment adds recency guards. Only final standard games are included. Replay uses final archives in chronological order one hour before tipoff, not timestamped feed snapshots. It cannot exclude later corrections. Season ending 2027 includes finals through 2026-12-21 UTC.

Fit 2024–25 (end years), select 2026, test 2027. Selection season 797 to 802 correct /1146, held-out 221 to 222 /345. Small differences may be due to chance.

Input SHA256
ae89a6e51dec1817b41e457d02ffc4cfc26d25b411d318906c1ec5f39a6c5527  /tmp/b2024
a7a5b6607a256c84a324f819e4461248bdff90a78b1ddb675a5a117a9a94e74f  /tmp/b2025
5a4a7473fce1c49d56382211c5955ad405f421d59869143b1d501e997e79223e  /tmp/b2026
1fca00c4587296d91619334801e43f2bca40b38ab00e4a402af70362c4aa69dd  /tmp/b2027

## Opponent strength, early regular season

Run scripts/nba-rest.py with years 2022 through 2027 as individual arguments, then scripts/nba-ratings.py and node scripts/nba-ratings.mjs with 2023 through 2027. ESPN IDs 1–30 only. The generated weekly ratings are fixed offline snapshots. Rebuild when adding new games. There is no live ratings fetch. At 14 days from the last snapshot, or when either team has played 30 eligible games, the panel falls back to v311.

Each Monday UTC, fit ridge on non-neutral standard games with a 24-hour publication buffer from tipoff. Subtract two for home court and cap adjusted margins at 22. Shrink toward 55% of the preceding season rating with ten pseudo-games. Blend the projection into v311 on log-odds and spread scales with weight 0.5 × (1 − max team games / 30), bounded below by zero. Require three distinct opponents per team. No change to total projection.

Full-season fixed weight 40% worsened 2025–26 Brier. Taper chosen on 2022–23 through 2025–26; latest 345 games were previously used to evaluate v311, not a fresh prospective test. Historical corrected archives may differ from original game-day feeds. In 2022–23 margin MAE and six-point home win Brier slightly worsened. Overall winner accuracy gain is small and uncertain.

Additional ESPN schedule inputs SHA256
8cd13a11b16aa49f26e766e7af1d674aecb96ef427bfe1655740b7fd252b24ed  /tmp/b2022
71aad62f4c082455ba7659b5cc900745a72b113b85bc22727ac04a603a9b5dca  /tmp/b2023

## Total points and 230.5, after v312

For at least ten qualifying games on both sides, average the original shrunk ten-game total with the equally weighted mean of each team's latest twenty game totals (use all available up to twenty). Use the combined estimate for projected team scores, the center of the estimated total interval and P(total > 230.5). Approximate the latter with a normal tail with standard deviation 19 points and cap at P(total > 220.5). Lower lines keep their original calibration because standalone hit gains did not transfer. Small histories retain the original method. See scripts/nba/README.md for reproduction and limitations.

## Conditional NBA regular-season forecasts

The additional models apply to eligible non-neutral games starting Oct 2022. No live repricing. The 220.5 update needs ten prior eligible games per side. Average the two teams' recent combined scores (ten and up to twenty games) and add half their mean season-total deviation from the league. The reference uses archived season observations on the 1st and 15th, at least 80 games, with a 24h delay and a 42-day expiry. With no valid reference, use 228, the original prior. These are bundled snapshots, not an automatic job. Blend the resulting normal tail (SD 19) equally with the original 220.5 estimate and constrain it to the neighboring lines. The displayed expected total is unchanged.

Each branch conditions on a possible winner. A signed strength feature combines pregame recent and seasonal scoring margins, home court and eligible short rest. A three-class logistic fit estimates whether the eventual winner led, tied or trailed at half-time. Another estimates margin groups 1–5, 6–10 and 11+, reported as 1–10 and 11+. The home 11+ cell cannot exceed the existing home six-point probability. The total/winner joint table fits the odds ratio from a win-by-score interaction; 1.65 approximates the gap between standardized mean totals on opposite sides of the line. Bisection preserves both marginals. The shared marginals do not imply independence across groups, and the probabilities from separate tables should not be multiplied. See scripts/nba/README.md for checks.
