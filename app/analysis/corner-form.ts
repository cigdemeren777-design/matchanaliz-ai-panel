import {recentCornerMatches} from "./count-history";
import type {RecentCountMatch} from "./count-history";

type Pair = [number, number];

export function cornerForm(rows: RecentCountMatch[], firstHalf: boolean) {
  const corners: Pair[] = [], crosses: Pair[] = [], blocks: Pair[] = [];
  const players = new Map<string, {name: string; wide: boolean; chances: number; games: Set<string>}>();
  let directCrossCorners = 0;

  for (const {id, side, stats, conflict} of rows) {
    if (!stats || conflict) continue;
    const orient = (values: Pair | null) => values ? [values[side], values[1 - side]] as Pair : null;
    const matchCorners = orient(firstHalf ? stats.firstHalfByTeam : stats.corners);
    const matchCrosses = orient(firstHalf ? null : stats.crosses);
    const matchBlocks = orient(firstHalf ? stats.firstHalfBlocks : stats.blocks);
    if (matchCorners) corners.push(matchCorners);
    if (matchCrosses) crosses.push(matchCrosses);
    if (matchBlocks) blocks.push(matchBlocks);
    directCrossCorners += stats.directCrossCorners.filter(event => event.team === side && (!firstHalf || event.period === 1)).length;
    for (const event of stats.crossChances) {
      if (event.team !== side || (firstHalf && event.period !== 1)) continue;
      const player = players.get(event.player) ?? {name: event.player, wide: false, chances: 0, games: new Set<string>()};
      player.chances++;
      player.wide ||= event.wide;
      player.games.add(id);
      players.set(event.player, player);
    }
  }

  const leaders = [...players.values()].sort((a, b) => b.chances - a.chances || a.name.localeCompare(b.name)).slice(0, 4);
  return {corners, crosses, blocks, leaders, directCrossCorners};
}

type Form = ReturnType<typeof cornerForm>;
const mean = (rows: Pair[], side: number) => rows.reduce((sum, row) => sum + row[side], 0) / rows.length;

export function recentCornerEstimate(home: Form, away: Form, leagueMean?: number) {
  if ([home, away].some(form => form.corners.length < recentCornerMatches)) return null;
  const estimateTeam = (attack: Form, defense: Form) => {
    const base = (mean(attack.corners, 0) + mean(defense.corners, 1)) / 2;
    // Compare the attack's usual matchups with the upcoming opponent. Sparse features have zero weight.
    const matchup = (a: Pair[], b: Pair[], side: 0 | 1) => a.length >= 3 && b.length >= 3
      ? (mean(b, side) - mean(a, 1 - side)) / (mean(a, 1 - side) + mean(b, side) + 1)
      : 0;
    const adjustment = 0.08 * (matchup(attack.crosses, defense.crosses, 1) + matchup(attack.blocks, defense.blocks, 0)) / 2;
    return {base, adjusted: base * (1 + adjustment)};
  };
  const teams = [estimateTeam(home, away), estimateTeam(away, home)];
  const blend = (recent: number) => leagueMean === undefined ? recent : (recent + leagueMean) / 2;
  return {lambda: blend(teams[0].adjusted + teams[1].adjusted), base: blend(teams[0].base + teams[1].base)};
}
