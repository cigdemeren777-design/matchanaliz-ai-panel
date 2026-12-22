import assert from "node:assert/strict";
import test from "node:test";
import {validateHermesEvidence} from "../scripts/validate-hermes-evidence.mjs";

const match={id:"tr-example",home:"Ev Sahibi",away:"Deplasman",kickoff:"2026-11-27T17:00:00Z"};
const feed={league:{slug:"TUR_1_super-lig"},fixtures:[{...match,score:null}]};
const evidence={url:"https://www.tff.org/example",observedAt:"2026-11-27T13:00:00Z",value:{field:"kickoff",kickoff:"2026-11-27T18:00:00Z"}};
const now=Date.parse("2026-11-27T14:00:00Z");

test("Hermes evidence is review-only and repeated observations use a stable key",()=>{
  const original=validateHermesEvidence({match,evidence:[evidence]},feed,now);
  const repeated=validateHermesEvidence({match,evidence:[{...evidence,observedAt:"2026-11-27T13:55:00Z"}]},feed,now);
  assert.equal(original.status,"REVIEW_REQUIRED");
  assert.equal(original.idempotencyKey,repeated.idempotencyKey);
  const conflict=validateHermesEvidence({match,evidence:[evidence,{...evidence,value:{...evidence.value,kickoff:"2026-11-27T19:00:00Z"}}]},feed,now);
  assert.equal(conflict.status,"CONFLICT");
  assert.equal(conflict.evidence.length,2);
});

test("wrong match identity and future observations are rejected",()=>{
  assert.throws(()=>validateHermesEvidence({match:{...match,away:"Başka Takım"},evidence:[evidence]},feed,now),/kimliği/);
  assert.throws(()=>validateHermesEvidence({match,evidence:[{...evidence,observedAt:"2026-11-27T15:00:00Z"}]},feed,now),/zamanı/);
  assert.throws(()=>validateHermesEvidence({match,evidence:[{...evidence,url:"https://key@example.test/results"}]},feed,now),/kaynağı/);
});

test("first-half cards require a completed match and an explicit counting definition",()=>{
  const team={yellow:0,secondYellow:0,straightRed:0};
  const cards={match,evidence:[{...evidence,observedAt:"2026-11-27T20:00:00Z",value:{field:"first_half_cards",
    definition:"on-field-player-cards:first-half:separate-second-yellow:v1",home:team,away:team}}]};
  const after=Date.parse("2026-11-27T21:00:00Z");
  assert.throws(()=>validateHermesEvidence(cards,feed,after),/Tamamlanmış/);
  const finished={...feed,fixtures:[{...match,score:[1,0]}]};
  assert.equal(validateHermesEvidence(cards,finished,after).status,"REVIEW_REQUIRED");
});
