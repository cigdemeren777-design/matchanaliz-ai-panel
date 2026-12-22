// Run from any directory: node scripts/audit-daily-calibration.mjs
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {createHash} from "node:crypto";
import {build} from "esbuild";

const read = path => readFileSync(new URL(path, import.meta.url));
const archiveBytes = read("../public/daily-series-20261116.json");
const meta = JSON.parse(read("../app/data/daily-series-meta.json"));
if (createHash("sha256").update(archiveBytes).digest("hex") !== meta.sha256) {
  throw new Error("Kilitli günlük seri değişmiş.");
}
const {outputFiles} = await build({
  entryPoints: [fileURLToPath(new URL("../app/analysis/daily-audit.ts", import.meta.url))],
  bundle: true, platform: "node", format: "esm", write: false,
});
const {buildDailyAudit, dailyAuditAt, dailyAuditThroughDay} = await import(
  "data:text/javascript;base64," + Buffer.from(outputFiles[0].text).toString("base64")
);
const asOf=process.argv[2]??dailyAuditAt,throughDay=process.argv[3]??dailyAuditThroughDay;
if(!Number.isFinite(Date.parse(asOf))||!/^\d{4}-\d{2}-\d{2}$/.test(throughDay)) throw Error("Geçerli denetim zamanı ve bitiş günü gerekli.");
const {rows, ...summary} = buildDailyAudit(JSON.parse(archiveBytes), Date.parse(asOf), throughDay);
const examples = rows.flatMap(({match, evidence, selections}) => selections
  .filter(row => row.status === "correct" || row.status === "incorrect")
  .map(({label, market, p, status}) => ({id: match.id, home: match.home, away: match.away, market, label, p, status,
    score: evidence.outcome.score, halfScore: evidence.outcome.halfScore})));
const highest = status => examples.filter(row => row.status === status).sort((a, b) => b.p - a.p).slice(0, 8);
console.log(JSON.stringify({asOf, throughDay, ...summary,
  byDay: Object.fromEntries([...new Set(rows.map(row => row.match.day))].map(day => {
    const daily = rows.filter(row => row.match.day === day);
    return [day, {scheduled: daily.length, verified: daily.filter(row => row.status === "verified").length}];
  })),
  highProbabilityHits: highest("correct"), highProbabilityMisses: highest("incorrect")}, null, 2));
