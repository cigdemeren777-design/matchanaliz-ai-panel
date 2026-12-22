import assert from "node:assert/strict";
import test from "node:test";
import {fixtureNoMatchMessage, fixtureSourceSummary} from "../app/analysis/fixture-search-status.ts";

test("separates no match from partial and unavailable fixture data", () => {
  const complete={feeds:[{}],missing:[],partial:[]};
  const partial={feeds:[{}],missing:["La Liga"],partial:["Serie A"]};
  const unavailable={feeds:[],missing:["La Liga"],partial:[]};
  assert.match(fixtureNoMatchMessage(complete),/eşleşme bulunamadı/);
  assert.match(fixtureNoMatchMessage(partial),/kesin değil/);
  assert.match(fixtureNoMatchMessage(unavailable),/tamamlanamadı/);
  assert.equal(fixtureSourceSummary(complete),"");
  assert.match(fixtureSourceSummary(partial),/1 organizasyondan veri alınamadı; 1 organizasyonda veri eksik/);
  assert.match(fixtureSourceSummary(unavailable,"La Liga"),/La Liga için fikstür verisi alınamadı/);
});
