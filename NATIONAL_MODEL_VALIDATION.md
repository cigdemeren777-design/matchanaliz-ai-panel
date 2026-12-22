# Experimental national-team model diagnostic

`nationalRates` is a separate fixed-parameter national-team Poisson scoring engine. It does not use club priors, bookmaker prices or future scores. Its online attack/defence updates account for the observed opponent strength; neutral venues have no directional home advantage. Four years of outcome-independent, verified 90-minute training scopes are used. Individual verified form records outside those scopes are displayed as evidence but do not silently enter the rate fit.

Training eligibility is supplied by the source normalizer, not inferred from a zero score. Date-only history becomes usable only after a conservative 48-hour delay; exact timestamps require two hours for completion. The engine abstains without 30 training records, five training records for each team, five verified form records for each team or recent form within 180 days. These safeguards do not establish calibrated confidence.

The chronological diagnostic uses eligible 2024–2026 matches, recalculating from history available before each target, with fixed parameters and no selection based on held-out metrics. It compares against an expanding goal-rate baseline using the corresponding neutral/non-neutral pool.

| Scope | Matches | Model Brier | Baseline Brier | Model log loss | Baseline log loss |
|---|---:|---:|---:|---:|---:|
| 2024–2026 combined | 482 | 0.595364 | 0.662389 | 0.995899 | 1.093883 |
| 2024 | 302 | 0.593402 | 0.664603 | 0.995122 | 1.097388 |
| 2025 | 66 | 0.621693 | 0.656801 | 1.024091 | 1.085021 |
| 2026 | 114 | 0.585316 | 0.659759 | 0.981638 | 1.089728 |

Combined top-1 1X2 hit rate was 51.66% versus 41.91% for that baseline. This is a retrospective coverage-restricted diagnostic, not a prospective test or evidence that Canada–Guatemala has a measured 51.66% success chance. Historical competition coverage was determined retrospectively, data gaps remain and no actual bookmaker prices/ROI were evaluated. No comparison with the previous club model is implied.

At 16 November 2026 12:00 UTC, Canada–Guatemala uses 970 eligible training records (Canada 22, Guatemala 13), with five separately verified recent evidence records per team. The resulting goal rates are approximately 1.4066 and 1.0528. Raw independent Poisson 1/X/2 probabilities are approximately 45.07% / 26.74% / 28.18%. These are model outputs, not bookmaker-derived, calibrated or guaranteed outcomes. The match is at Canada's BMO home venue, so the verified non-neutral flag is used.

Reproduce with:

```sh
node scripts/evaluate-national-model.mjs app/data/national-history.json public/national-model-validation.json
node --test tests/national-model.test.mjs
```

The report stores normalized source SHA-256, per-year sample counts, metrics, method and limitations. The six helper regression tests cover cutoff/venue integrity, duplicate/conflicting identities, sparse/stale abstention, date precision and separation of form-only data from the training pool.
