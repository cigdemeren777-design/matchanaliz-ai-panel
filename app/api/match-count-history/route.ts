import {espnReadSession} from "../../../lib/espn-soccer";
import {sourceStorageUsage} from "../../../lib/source-context";
import {completedMatchSummary,saveVerifiedSummary} from "../../../lib/source-match-records";
import {readClubCountHistory} from "../../../lib/club-count-history";
import {readSavedFinalCountReport,selectedFinalReport} from "../../../lib/selected-count-source";
import {refereeProfile} from "../../../lib/referee-history";
import type {RefereeRecord} from "../../../lib/referee-history";
import {championsLeagueSlug,isChampionsLeaguePhaseDay} from "../../analysis/champions-league";
import {europeanLeaguePhaseFor} from "../../analysis/european-league-phase";
import {readLeague,seasonStart} from "../../analysis/feed-source";
import {leagues,sameTeam} from "../../analysis/fixtures";
import {isWomensLeague} from "../../analysis/womens-catalog";
import {completedCountEvents, countKinds, countMatchTotal, readCountMatch, recentCornerMatches, targetCountMatches, validEspnId} from "../../analysis/count-history";
import type {CountHistory, CountHistoryMatch, RecentCountMatch, ShotFormMatch} from "../../analysis/count-history";
import {espnFixtureDates,espnHistoryIdentity,espnLeagues,historyCompetitionCodes,isNationalEspnCompetition,matchEspnEvent,reconcileEspnHistory,summaryMatchesEspnEvent} from "../../analysis/match-insights";
import type {EspnEvent, EspnSummary} from "../../analysis/match-insights";
import {matchReferee} from "../../analysis/referee-profile";

export const dynamic = "force-dynamic";

const nationalCompetitions: Record<string, string> = {
  "uefa.nations": "UEFA Uluslar Ligi",
  "concacaf.nations.league":"CONCACAF Uluslar Ligi",
  "concacaf.gold":"CONCACAF Gold Cup",
  "fifa.worldq.concacaf":"Dünya Kupası CONCACAF Elemeleri",
  "fifa.world": "Dünya Kupası",
  "fifa.worldq.uefa": "Dünya Kupası Avrupa Elemeleri",
  "uefa.euro": "Avrupa Şampiyonası",
  "uefa.euroq": "Avrupa Şampiyonası Elemeleri",
  "fifa.friendly": "Hazırlık maçı",
};
const result = (data: CountHistory, status = 200) => Response.json({...data,sourceStorage:sourceStorageUsage()}, {status, headers: {"Cache-Control": "no-store"}});
const hour = 3_600_000;

export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const refresh=query.get("refresh")==="1";
  const collectShots = query.get("shots") === "1";
  const {read, issues,observedAt} = espnReadSession(refresh);
  const slug = query.get("league") ?? "";
  const league = Object.hasOwn(espnLeagues, slug) ? espnLeagues[slug] : "";
  const kickoff = Date.parse(query.get("kickoff") ?? "");
  const home = query.get("home")?.trim() ?? "", away = query.get("away")?.trim() ?? "";
  const now = Date.now(), day = 24 * hour;
  if (!league || !home || !away || home===away || home.length > 100 || away.length > 100 || !Number.isFinite(kickoff)
      || kickoff < now - 180 * day || kickoff > now + 40 * day) return result({status: "unmatched"});

  const date = new Date(kickoff);
  if (query.get("domestic")==="1") {
    const matchDay = date.toISOString().slice(0,10);
    if (slug===championsLeagueSlug && isChampionsLeaguePhaseDay(matchDay)) {
      return result(await readClubCountHistory(home,away,kickoff,now));
    }
    const phase=europeanLeaguePhaseFor(slug);
    const competition=leagues.find(item=>item.slug===slug);
    const season=seasonStart(date);
    if (season!==2026 || !competition || !phase?.matchdays.some(days=>days.includes(matchDay))) return result({status:"unmatched"});
    const feed=await readLeague(competition,season).catch(()=>null);
    if (!feed) return result({status:"unavailable"},503);
    const targets=feed.fixtures.filter(fixture=>fixture.europeanLeaguePhase && !fixture.dateOnly &&
      Date.parse(fixture.kickoff)===kickoff && sameTeam(fixture.home,home) && sameTeam(fixture.away,away));
    if (targets.length!==1) return result({status:"unmatched"});
    return result(await readClubCountHistory(targets[0].home,targets[0].away,kickoff,now));
  }
  const season = date.getUTCFullYear();
  const currentDay = espnFixtureDates(kickoff);
  const national = isNationalEspnCompetition(league);
  const edition = season - season % 2;
  const searches: [string, number][] = national
    ? historyCompetitionCodes(league).flatMap(code=>[season,season-1].map(year=>[code,year] as [string,number]))
    : [["all", season], ["all", season - 1], [league, season], [league, season - 1]];
  if(league==="uefa.nations"&&!searches.some(([code,year])=>code===league&&year===edition-2))searches.push([league,edition-2]);

  try {
    const board = await read<{events?: EspnEvent[]}>(league + "/scoreboard?dates=" + currentDay, 300_000, "fixture");
    const match = matchEspnEvent(board.events ?? [], home, away, kickoff,isWomensLeague(slug));
    if (!match || !match.teams.every(validEspnId)) return result({status: "unmatched"});

    const cutoff = Math.min(now,kickoff,Date.parse(match.event.date));
    const summaryPath=league+"/summary?event="+match.event.id;
    const finished=Math.max(kickoff,Date.parse(match.event.date))+2*hour<=now&&
      match.event.competitions?.[0]?.status?.type?.name==="STATUS_FULL_TIME";
    const selected=validEspnId(match.event.id)
      ? finished
        ? completedMatchSummary(match.event,()=>read<EspnSummary>(summaryPath,6*hour,"summary"))
          .then(value=>value?.data).catch(()=>undefined)
        : query.get("referee")==="1"&&kickoff>now&&kickoff-now<=3*24*hour
          ? read<EspnSummary>(summaryPath,300_000,"summary").then(data=>summaryMatchesEspnEvent(match.event,data)?data:undefined).catch(()=>undefined)
          : undefined
      : undefined;
    const summaries = new Map<string, Promise<CountHistoryMatch | null>>();
    const refereeMatches:RefereeRecord[]=[];
    let partial = false;
    const histories = await Promise.all(match.teams.map(async team => {
      const schedules = await Promise.allSettled(searches.map(async ([competition, year]) => {
        const data = await read<{events?: EspnEvent[]}>(competition + "/teams/" + team + "/schedule?season=" + year, 30 * 60_000, "history");
        return completedCountEvents(data.events ?? [], team, cutoff).flatMap(event => {
          const code = competition === "all" ? event.league?.slug : competition;
          return code && /^[a-z0-9.]+$/.test(code) ? [{event, competition: code}] : [];
        });
      }));
      if (schedules.some(item => item.status === "rejected")) partial = true;
      const unique = reconcileEspnHistory(schedules.flatMap(item=>item.status==="fulfilled"?item.value:[]),16);
      const rows: CountHistoryMatch[] = [];
      const recent: RecentCountMatch[] = [];
      const shotForm: ShotFormMatch[] = [];
      for (let i = 0; i < unique.length; i += 6) {
        const group = await Promise.all(unique.slice(i, i + 6).map(({event, competition, conflict}) => {
          if(conflict){partial=true;return null;}
          const identity=espnHistoryIdentity(event);
          let pending = summaries.get(identity);
          if (!pending) {
            const path=competition+"/summary?event="+event.id;
            pending = completedMatchSummary(event,()=>read<EspnSummary>(path,6*hour,"summary"))
              .then(async resolved => {
                if(!resolved){partial=true;return null;}
                if(!resolved.stored)await saveVerifiedSummary(event,resolved.data,competition,observedAt(path)??Date.now());
                return readCountMatch(event,resolved.data,nationalCompetitions[competition]??"Lig / kupa");
              })
              .catch(() => { partial = true; return null; });
            summaries.set(identity, pending);
          }
          return pending;
        }));
        rows.push(...group.filter((row): row is CountHistoryMatch => row !== null));
        for (const [offset, stats] of group.entries()) {
          const {event, competition, conflict} = unique[i + offset];
          const sides = event.competitions?.[0]?.competitors ?? [];
          const home = sides.find(side => side.homeAway === "home")?.team;
          const away = sides.find(side => side.homeAway === "away")?.team;
          if (collectShots && stats?.shotsOnTarget && (home?.id === team || away?.id === team)) {
            const side = home?.id === team ? 0 : 1;
            shotForm.push({id:event.id,kickoff:event.date,side,count:stats.shotsOnTarget[side],home:stats.home,away:stats.away});
          }
          if(competition===league&&stats?.referee&&event.competitions?.[0]?.status?.type?.name==="STATUS_FULL_TIME"){
            const cards=countMatchTotal(stats,"cards");
            if(cards!==null)refereeMatches.push({id:event.id,kickoff:event.date,key:stats.referee.key,cards});
          }
          if (i + offset >= recentCornerMatches) continue;
          recent.push({id: event.id, kickoff: event.date, competition: nationalCompetitions[competition] ?? event.league?.name ?? "Lig / kupa",
            home: home?.displayName ?? home?.name ?? "Ev sahibi", away: away?.displayName ?? away?.name ?? "Deplasman",
            side: home?.id === team ? 0 : 1, stats,...(conflict?{conflict:true}:{})});
        }
        if ((!collectShots || shotForm.length >= 5) &&
          countKinds.every(kind => rows.filter(row => countMatchTotal(row, kind) !== null).length >= targetCountMatches)) break;
      }
      return {rows, recent, shotForm};
    }));
    const [homeHistory, awayHistory] = histories;
    const selectedSummary=await selected;
    const final=finished?(selectedSummary?selectedFinalReport(match.event,selectedSummary,league):
      await readSavedFinalCountReport(slug,home,away,kickoff,now,match.event.id)):undefined;
    const assigned=matchReferee(selectedSummary?.gameInfo?.officials);
    const referee=assigned?await refereeProfile(assigned,match.event.id,league,cutoff,refereeMatches):undefined;
    console.info("match-card-verification",JSON.stringify({home,away,kickoff,
      recent:histories.map(item=>({matches:item.recent.length,verified:item.recent.filter(row=>row.stats?.cardsFirstHalf!==null&&row.stats?.cardsFirstHalf!==undefined).length,
        missingReasons:item.recent.flatMap(row=>row.stats?.cardsFirstHalfDetails?.reason?[row.stats.cardsFirstHalfDetails.reason]:row.stats?[]:["summary-unavailable"])}))}));
    return result({status: "ready", teams: [homeHistory.rows, awayHistory.rows], recent: [homeHistory.recent, awayHistory.recent],
      ...(collectShots ? {shotForm: [homeHistory.shotForm, awayHistory.shotForm], finalShots:final?.finalShots} : {}),
      finalCounts:final?.finalCounts,finalScore:final?.finalScore,
      referee,
      partial, sourceIssues: issues});
  } catch {
    const saved=await readSavedFinalCountReport(slug,home,away,kickoff,now);
    if(saved&&(saved.finalCounts||saved.finalShots))return result({...saved,sourceIssues:issues});
    return result({status: "unavailable", sourceIssues: issues}, 503);
  }
}
