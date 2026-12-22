import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {pathToFileURL} from "node:url";
import {z} from "zod";

const time=z.string().datetime({offset:true});
const text=z.string().trim().min(1).max(160);
const count=z.number().int().min(0).max(99);
const cardCounts=z.object({yellow:count,secondYellow:count,straightRed:count}).strict();
const dateValue=z.object({field:z.literal("kickoff"),kickoff:time}).strict();
const cardValue=z.object({field:z.literal("first_half_cards"),definition:z.literal("on-field-player-cards:first-half:separate-second-yellow:v1"),
  home:cardCounts,away:cardCounts}).strict();
const schema=z.object({
  match:z.object({id:text,home:text,away:text,kickoff:time}).strict(),
  evidence:z.array(z.object({url:z.string().url().max(1200),observedAt:time,value:z.discriminatedUnion("field",[dateValue,cardValue])}).strict()).min(1).max(8),
}).strict();

export function validateHermesEvidence(input,feed,now=Date.now()){
  const candidate=schema.parse(input);
  if(feed?.league?.slug!=="TUR_1_super-lig"||!Array.isArray(feed.fixtures))throw Error("Süper Lig fikstürü gerekli.");
  const matches=feed.fixtures.filter(row=>row.id===candidate.match.id);
  const key=name=>typeof name==="string"?name.normalize("NFC").trim().toLocaleLowerCase("tr-TR"):null;
  const [fixture]=matches;
  const kickoff=Date.parse(candidate.match.kickoff);
  if(matches.length!==1||fixture.dateOnly||Date.parse(fixture.kickoff)!==kickoff||
      key(fixture.home)!==key(candidate.match.home)||key(fixture.away)!==key(candidate.match.away))throw Error("Kilitli fikstür kimliği eşleşmedi.");
  const field=candidate.evidence[0].value.field;
  const evidence=candidate.evidence.map(({url,observedAt,value})=>{
    const source=new URL(url),observed=Date.parse(observedAt);
    if(source.protocol!=="https:"||source.username||source.password||observed>now||value.field!==field)throw Error("Kanıt kaynağı, zamanı veya alanı geçersiz.");
    if(value.field==="first_half_cards"&&(!fixture.score||fixture.regularTimeVerified===false||fixture.promotionPlayoff||fixture.knockoutStage||observed<kickoff+120*60_000))throw Error("Tamamlanmış maç kanıtı gerekli.");
    if(value.field==="kickoff"&&(fixture.score||observed>=Math.min(kickoff,Date.parse(value.kickoff))))throw Error("Başlama saati değişikliği maç öncesinde gözlenmeli.");
    return {url:source.href,observedAt:new Date(observed).toISOString(),value:value.field==="kickoff"?{...value,kickoff:new Date(value.kickoff).toISOString()}:value};
  });
  const values=[...new Set(evidence.map(row=>JSON.stringify(row.value)))].sort();
  // The fingerprint identifies the finding across repeated runs; observations remain separate.
  const keyInput=JSON.stringify([fixture.id,fixture.kickoff,field,values]);
  return {idempotencyKey:createHash("sha256").update(keyInput).digest("hex"),fixtureId:fixture.id,field,
    status:values.length>1?"CONFLICT":"REVIEW_REQUIRED",evidence};
}

if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [candidateFile,fixturesFile]=process.argv.slice(2);
  if(!candidateFile||!fixturesFile)throw Error("Kullanım: node scripts/validate-hermes-evidence.mjs aday.json fikstur.json");
  const read=file=>JSON.parse(readFileSync(file,"utf8"));
  console.log(JSON.stringify(validateHermesEvidence(read(candidateFile),read(fixturesFile)),null,2));
}
