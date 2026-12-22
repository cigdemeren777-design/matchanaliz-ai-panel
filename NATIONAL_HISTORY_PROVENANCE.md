# National-team normal-time history, 16 November 2026

This artifact supports the experimental national-team model. It does not establish calibration, betting availability or profitability. It contains men's full internationals only. Club priors, bookmaker prices, personal bets and future fixture results are not used.

## Rebuild

```
python3 scripts/build-national-history.py /workspace/work/national-history-51
```

The input directory contains the downloaded `results.csv`, `goalscorers.csv`, `shootouts.csv`, `README.md` and `sources.json` from [martj42/international_results](https://github.com/martj42/international_results). `sources.json` stores their fetch times and SHA-256 hashes. The builder verifies every recorded input hash and copies source metadata without local paths into `app/data/national-history.json`.

Current normalized output: **4,308** records, of which **2,646** train the rate model and **1,662** are form evidence only. The compiled result CSV ends on **6 October 2026**; goal events end on **19 July 2026**. A separately documented official first-leg result extends form evidence through 14 November UTC. No missing result has been invented.

## The 90-minute distinction

The upstream README explicitly states that its result scores include extra time and exclude penalty shoot-outs. Consequently, final scores cannot simply become model targets.

For a match with goals, the builder requires all goal events to reconcile to the final score **for each team**, a known scoring team, and a valid minute for every goal. It then counts goals at minutes at or below 90. A 0–0 final with no goal events has a known 0–0 normal-time score. Missing nonzero goal events never become zero goals. A team score or venue flag that fails validation is excluded.

Source minute conventions were spot-checked: South Korea–Germany (27 June 2018) represents both stoppage-time goals as minute 90; Croatia–Brazil (9 December 2022) records extra-time goals at 105 and 117; Argentina–France (18 December 2022) records extra-time goals at 109 and 118. This normalization removes extra-time goals from **41** admitted records. These checks support the source convention; they are not independent verification of every historical event.

`regularTimeVerified: true` means this transformation can establish the normal-time score from the stated evidence. It does **not** mean two independent official providers verified each score. The bulk history is one secondary compiled dataset with its associated goal-event file.

## Preventing score-dependent training selection

Admitting every independently reconstructible result as training would select many 0–0 matches while excluding nonzero matches whose scorers are absent. That would bias goal rates downward.

Instead, historical training admission requires a complete **competition × calendar year** source cohort with at least ten matches: every source result in that cohort must have a reconcilable normal-time score. The output lists all **30** qualifying cohorts and their counts, totaling **2,573** matches. No individual result from an incomplete historical cohort enters training merely because its score was zero or its goals happened to be documented. Such verified individual results can remain form evidence, marked `nationalTrainingEligible: false`.

The cohort condition establishes completeness relative to the downloaded result CSV, not a claim that the CSV contains every real-world fixture. Cohort selection is retrospective. Chronological diagnostic results therefore describe the admitted coverage and must not be sold as a prospective independent test.

## Additional 2026 CONCACAF group-stage cohort

CONCACAF's [September/October schedule announcement](https://www.concacaf.com/competitions/nations-league/news/2026-27-concacaf-nations-league-september-october-schedule-confirmed) describes **74 scheduled group-stage matches** across three leagues. Its [groups announcement](https://www.concacaf.com/competitions/nations-league/news/2026-27-concacaf-nations-league-groups-confirmed) places the September/October window in the group stage, before November quarter-finals.

Group-stage scores have no extra-time component. The builder therefore admits **all 73 result rows** in the source with competition `CONCACAF Nations League` and dates from 1 September through 31 October 2026, regardless of outcome or availability of goal events. This is an explicitly bounded stage source cohort, not a selection of completed-goal matches. These 73 rows are training eligible and make Guatemala's recent group-stage history available.

The 74 scheduled / 73 source-result discrepancy remains unresolved. The missing scheduled match may have another status; its identity and reason for absence were not established. The output records this limitation. This is **partial real-world coverage**, and the official schedule verifies the stage scope rather than independently confirming all 73 scores. The score source remains the compiled CSV.

## Recent Canada and Guatemala evidence

Three Canada friendlies whose nonzero goal events are absent from the scorer CSV were separately checked against federation completed-match reports and normal-time timelines. Their scores also agree with the result CSV. They are **form only**, not extra selected training results:

| Date in source | Fixture | Normal-time score | Primary report |
|---|---|---|---|
| 26 September 2026 | Canada–Chile | 1–0 | [Canada Soccer 6620](https://canadasoccer.com/match/6620/) |
| 3 October 2026 | Canada–Peru | 2–0 | [Canada Soccer 6619](https://canadasoccer.com/match/6619/) |
| 6 October 2026 | United States–Canada | 1–0 | [Canada Soccer 6630](https://canadasoccer.com/match/6630/) |

[Canada Soccer match 6753](https://www.canadasoccer.com/match/6753/) reports Guatemala **2–3** Canada on 13 November local time, kickoff 21:00 EST (**14 November 02:00 UTC**), and a completed normal-time timeline ending at 90+5. This source is outside the CSV cutoff, so the builder adds one explicitly identified record, **form only**. It does not silently fill or train on an incomplete new November cohort.

As of 16 November, the actual five recent records carried for Canada are Guatemala 2–3 Canada, USA 1–0 Canada, Canada 2–0 Peru, Canada 1–0 Chile, and Canada 0–3 Morocco. Morocco's goals at 50, 82 and 90 reconcile to the 4 July World Cup result.

Guatemala's five are Guatemala 2–3 Canada, Guatemala 1–0 Suriname (5 October), Suriname 0–0 Guatemala (2 October), Guatemala 6–0 El Salvador (28 September), and Jamaica 3–2 Guatemala (25 September). The four group-stage scores come from the complete source stage cohort described above.

At a 17 November cutoff, Canada has **22** training-eligible records and Guatemala **13** in the preceding four years. Form-only supplements remain separated from model fitting. Individual evidence is sparse for other teams: the artifact cannot promise the true last five real-world matches for every national side.

## Time and reproducibility

CSV dates do not provide exact kickoff times. Their `kickoff` midnight values are placeholders paired with `dateOnly: true`, and the runtime/model delays availability by **48 hours**. This avoids same-day future result leakage caused by assuming midnight was the real kickoff. It also deliberately excludes some genuinely completed recent matches until the conservative delay has passed. The primary first-leg supplement has an independently stated exact kickoff and `dateOnly: false`.

The builder fails on duplicate source date/team identities or source-hash changes, preserves venue flags, generates stable match IDs, and records training eligibility and normalization method per match. The artifact contains no odds, model percentages or personal financial details. Input provenance does not imply a license grant; consult the upstream repository's applicable terms before redistributing raw datasets.
