# NBA totals and challenger audit

Run from the checkout with Git history through e3d3b362a460b518528066c1ebd602da6e448a5c, Node 24, the app dependencies, Python 3.11+, pandas and numpy. Source is the sportsdataverse ESPN NBA schedule release. Do not merge the older and recent eras. Results reflect today's archive rather than preserved pregame payloads. Pre-match rows are reconstructed at one hour before the scheduled tip; final scores include overtime. Archived corrections or changes to start times cannot be independently dated.

    years="2023 2024 2025 2026 2027 2009 2010 2011"
    for y in $years; do
      curl -fLsS https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_schedules/nba_schedule_$y.csv -o /tmp/b$y
    done
    sha256sum -c scripts/nba/schedules.sha256
    python scripts/nba-rest.py $years
    node scripts/nba/replay.mjs /tmp $years > /tmp/nba-replay.csv
    python scripts/nba/summary.py /tmp/nba-replay.csv

For a changing current-year file, retain the old checksum and date any new replay separately. The 2027 rows in this report end on 2026-12-21 UTC. The replay checks the actual two TypeScript implementations, all matched projections, and invariance of lower lines, winner, spread and six-point probabilities. The bootstrap resamples New York match days and measures uncertainty within this archive. Its interval does not account for candidate selection.

For 2022–23 through 2026–27, 230.5 hit count increased from 2,953 to 3,074 on 4,934 matches, versus 2,689 from always predicting under. The 95% paired resampling interval for change was +1.37 to +3.53 percentage points. The newest 345-game sample had 220 to 226 correct vs 224 for always under. Its Brier score worsened from 0.225905 to 0.226526. The three earlier seasons reserved for an additional stress test had no change in calls, all under. All 3,450 of those projections were below the line. No independent future gain is established.

Player strength, schedule, box-score and winner variants were exploratory. The rotation model selected using 2022–23 to 2024–25 went from +87 correct there to -35 on the following 1,491 games. No winner model change. Later total experiments reused these years, so they are retrospective. No same-game player information was used. For roster forecasts, only earlier games provide minutes. Player injuries and announced lineups are unavailable.

## Extended 35,000-game replay

Use the same environment, with Bash, and the following snapshot inputs.

    mkdir -p /tmp/35k
    (
      cd /tmp/35k
      for y in {1994..2027}; do
        curl -fsSL https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_schedules/nba_schedule_$y.csv -o schedule$y
      done
      for y in {2025..2027}; do
        curl -fsSL https://github.com/sportsdataverse/sportsdataverse-data/releases/download/espn_nba_team_boxscores/team_box_$y.csv -o team$y
      done
      curl -fsSL https://raw.githubusercontent.com/fivethirtyeight/data/master/nba-elo/nbaallelo.csv -o elo.csv
      curl -fsSL https://raw.githubusercontent.com/NocturneBear/NBA-Data-2010-2024/main/regular_season_totals_2010_2024.csv -o modern.csv
    )
    (cd /tmp/35k && sha256sum -c -) < scripts/nba/long-sources.sha256
    python scripts/nba/long_history.py /tmp/35k
    node scripts/nba/replay.mjs /tmp/35k {1994..2027} > /tmp/35k/full.csv
    python scripts/nba/long_report.py /tmp/35k

Keep ESPN ID, home/away order and scores. For 538 and NBA results use Eastern date with unique one-day fallback. ESPN box scores for 2025–27 are another feed from the same provider, not independent confirmation. Drop neutral games including 2020 bubble. Check all 39,202 retained finals, with 36,518 model-eligible, then select the most recent 35,000 by timestamp and ID. Teams and histories reset each season. The panel's frozen coefficients and calibration overlap with parts of this historical dataset. No prospective accuracy claim. Year is the season-ending year. The last 4,934 games reproduce the earlier cohort exactly.

## Current-era experiment and conditional markets

Start with the 34 checked season files described above. Keep the repository history through 870dc66fc4d11d6d7ddc683b6014315bf0a232bb (v314) and install scikit-learn. The earlier replay.mjs intentionally pins v312 and v314 so the 35k archive stays reproducible after the 220.5 update. Its 230.5 line is unchanged.

    export OPENBLAS_NUM_THREADS=1
    python scripts/nba/scenarios.py /tmp/35k
    node scripts/nba/replay_scenarios.mjs /tmp/35k > /tmp/35k/scenarios.jsonl
    python scripts/nba/evaluate_scenarios.py /tmp/35k

The first command fits conditional logistic distributions on 2019–20 through 2021–22 (3,043 matches). One incomplete quarter record is excluded only from the half-time fit. Through 2023–24 ESPN lists positional periods. Later files include period numbers. Require a complete period vector for each team, the expected sequence when present and an exact sum to final score including overtime. First-half margin is the difference after two periods. Outcomes never enter pregame features. Historical archives can include later corrections and are not time-stamped pregame captures.

The second command uses the deployed TypeScript paths with one-hour lead time, without the target result or subsequent history. It checks unchanged home winner, score, margin, home-by-six, 210.5 and 230.5 forecasts, monotone thresholds and matching marginals for every scenario. The final command uses the top cell for each game without selecting by confidence. Ties in predicted probability use the first cell. Binary Brier uses one component and multiclass Brier sums across classes. gain_low/high are 95% paired percentile intervals for the change in hit fraction, resampling Eastern game days with 2,000 replicates. These intervals do not include uncertainty from model selection.

Selection (2022–23 through 2024–25) used 3,443 games. Later retrospective check (2025–26 plus part of 2026–27) used 1,491 games. 345 of these are in 2026–27 through Dec 21 UTC. These seasons have been examined in earlier experiments. They do not establish prospective lift. Prior model inputs and calibration can overlap this history. Winner recalibration and the alternative 230.5 and six-point methods regressed in the latest sample, so these markets are unchanged. The historical 220.5 comparison is to v314. The other markets did not have legacy forecasts: reference distributions assume independence between the two marginal predictions or use the historical pre-2023 wide-win frequency with the existing winner probabilities. See comparison.csv for the additional galip_toplam_kontrol reference using updated 220.5 probabilities. No market odds or economic return is inferred.
