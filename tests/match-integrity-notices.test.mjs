import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";

const {outputFiles} = await build({
  stdin:{
    resolveDir:new URL("..",import.meta.url).pathname,
    contents:`export * from "./app/analysis/match-integrity-notices";
      export * from "./app/data/match-integrity-cases";
      export * from "./app/analysis/match-integrity";`,
  },
  bundle:true, platform:"node", format:"esm", write:false,
});
const {integrityNotices, searchIntegrityArchive, integrityCases, matchIntegrityHistory} =
  await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));

const now = Date.parse("2026-11-23T12:00:00Z");

test("published cases are reachable by date and their records do not leak into pre-match replay", ()=>{
  const stages = {
    "south-africa-senegal-2016": "upheld",
    "west-ham-leicester-2022": "not-proven",
    "west-ham-villa-2023": "not-proven",
    "west-ham-leeds-2023": "not-proven",
    "bournemouth-west-ham-2023": "not-proven",
    "stallion-khovd-2025": "attempt",
    "elitspor-turgutlu-2010": "revoked",
  };
  const seen = new Set();
  for (const entry of integrityCases) {
    for (const match of entry.fixtures) {
      const query = match.home+" – "+match.away+" "+match.day;
      const candidate = searchIntegrityArchive(query, now, entry.slug);
      assert.equal(candidate?.fixture.id, "integrity-archive:"+match.id);
      assert.deepEqual(candidate.fixture.score, match.score);
      assert.equal(candidate.fixture.dateOnly, true);
      assert.deepEqual(integrityNotices(candidate, Date.parse(candidate.fixture.kickoff)-1), []);
      assert.equal(integrityNotices(candidate, now)[0]?.stage, stages[match.id]);
      seen.add(match.id);
    }
  }
  assert.deepEqual([...seen].sort(), Object.keys(stages).sort());
});

test("the four FA allegations remain allegations until the independent commission decision", ()=>{
  const candidate = searchIntegrityArchive("West Ham Aston Villa 12.03.2023", now);
  assert.ok(candidate);
  assert.deepEqual(integrityNotices(candidate, Date.parse("2024-05-23T12:00:00Z")), []);
  assert.equal(integrityNotices(candidate, Date.parse("2024-05-24T00:00:00Z"))[0]?.stage,"alleged");
  assert.equal(integrityNotices(candidate, Date.parse("2025-08-01T00:00:00Z"))[0]?.stage,"not-proven");
  assert.deepEqual(integrityNotices(candidate, now).map(notice=>notice.stage),
    ["not-proven","not-proven","alleged"]);
});

test("the original FIFA fixture and the repeat do not share a notice", ()=>{
  const original = searchIntegrityArchive("Güney Afrika Senegal 12.11.2016", now);
  assert.ok(original);
  assert.equal(integrityNotices(original, Date.parse("2017-03-22T00:00:00Z"))[0]?.stage, "sanction");
  assert.equal(integrityNotices(original, now)[0]?.stage, "upheld");
  assert.deepEqual(integrityNotices({...original,fixture:{...original.fixture,kickoff:"2017-11-10T17:00:00Z",score:[0,2]}},now),[]);
  assert.deepEqual(integrityNotices({...original,fixture:{...original.fixture,home:"Senegal",away:"South Africa"}},now),[]);
  assert.deepEqual(integrityNotices({...original,feed:{...original.feed,league:{...original.feed.league,slug:"INTL_friendlies"}}},now),[]);
  assert.equal(searchIntegrityArchive("Güney Afrika Senegal", now), null);
  assert.equal(searchIntegrityArchive("Güney Afrika Senegal 31.02.2016", now), null);
  assert.equal(searchIntegrityArchive("Güney Afrika Senegal 12.11.2016", now, "ENG_1_premier-league"), null);
});

test("an attempt finding stays scoped to the women's fixture", ()=>{
  const candidate = searchIntegrityArchive("Stallion Laguna Khovd Western 25.08.2025", now);
  assert.ok(candidate);
  assert.equal(integrityNotices(candidate, now)[0]?.stage,"attempt");
  const fixture={...candidate.fixture,home:"Stallion Laguna",away:"Khovd Western"};
  assert.deepEqual(integrityNotices({...candidate,fixture},now),[]);
  const youth={...candidate.fixture,home:"Stallion Laguna U19 (Kadın)"};
  assert.deepEqual(integrityNotices({...candidate,fixture:youth},now),[]);
});

test("historical score patterns do not manufacture an integrity finding for an upcoming match", ()=>{
  // FIFA published this 6–0 score and reported no suspicious activity across the tournament.
  const highScore = {id:"canada-qatar-worldcup-2026",home:"Canada",away:"Qatar",
    kickoff:"2026-06-18T22:00:00Z",score:[6,0],regularTimeVerified:true};
  const candidate = {
    fixture:{id:"future",home:"Canada",away:"Qatar",kickoff:"2026-11-24T20:00:00Z",score:null},
    feed:{league:{slug:"INTL_world",cup:true},fixtures:[highScore]},
  };
  assert.equal(matchIntegrityHistory(candidate, now).league.highScoring,1);
  assert.deepEqual(integrityNotices(candidate, now),[]);
  assert.deepEqual(integrityNotices({...candidate,fixture:highScore},now),[]);
});

test("large scores and recorded interventions do not reliably track one another", ()=>{
  const sa = searchIntegrityArchive("Güney Afrika Senegal 12.11.2016", now);
  const tff = searchIntegrityArchive("Elitspor Turgutlu Belediyespor 02.05.2010", now);
  assert.deepEqual(sa.fixture.score,[2,1]);
  assert.deepEqual(tff.fixture.score,[1,30]);
  assert.equal(integrityNotices(sa, now)[0].stage,"upheld");
  assert.equal(integrityNotices(tff, now)[0].stage,"revoked");
  assert.deepEqual(integrityNotices({...tff,fixture:{...tff.fixture,home:tff.fixture.away,
    away:tff.fixture.home,kickoff:"2010-01-17T12:00:00Z",score:[7,1]}},now),[]);
});
