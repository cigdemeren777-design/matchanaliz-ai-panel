import assert from "node:assert/strict";
import test from "node:test";
import {build} from "esbuild";
const root=new URL("..",import.meta.url).pathname;
const {outputFiles}=await build({stdin:{resolveDir:root,contents:`export {PUT as recordsPut} from './app/api/records/route';export {POST as trackedPost} from './app/api/tracked-coupons/route';export {readLimitedBody} from './lib/request-body';`},bundle:true,platform:"node",format:"esm",write:false,plugins:[{name:"test-runtime",setup(builder){
  builder.onResolve({filter:/^(cloudflare:workers|next\/headers|next\/navigation)$/},({path})=>({path,namespace:"test-runtime"}));
  builder.onLoad({filter:/.*/,namespace:"test-runtime"},({path})=>({contents:{
    "cloudflare:workers":"export const env={}",
    "next/headers":'export async function headers(){return new Headers({"oai-authenticated-user-id":"boundary-test","oai-authenticated-user-email":"test@example.test"})}',
    "next/navigation":"export function redirect() {}",
  }[path]}));
}}]});
const {recordsPut,trackedPost,readLimitedBody}=await import("data:text/javascript;base64,"+Buffer.from(outputFiles[0].text).toString("base64"));
const request=(path,body)=>new Request("https://example.test"+path,{method:"POST",headers:{Origin:"https://example.test","Content-Type":"application/json"},body});

test("tracked coupon input limit counts UTF-8 bytes, not UTF-16 code units",async()=>{
  const body=JSON.stringify({matches:[],note:"İ".repeat(2100)});assert.ok(body.length<4096);assert.ok(new TextEncoder().encode(body).length>4096);
  assert.equal((await trackedPost(request("/api/tracked-coupons",body))).status,413);
});
test("workspace body reading cancels before buffering the rest of an oversized stream",async()=>{
  let chunks=0,cancelled=false;
  const body=new ReadableStream({pull(controller){chunks++;controller.enqueue(new Uint8Array(700_000));if(chunks===10)controller.close();},cancel(){cancelled=true;}},{highWaterMark:0});
  const req=new Request("https://example.test/api/records",{method:"PUT",headers:{Origin:"https://example.test"},body,duplex:"half"});
  const result=await recordsPut(req);assert.equal(result.status,413);assert.equal(cancelled,true);assert.ok(chunks<=2);
});
test("body reader preserves split UTF-8 characters and rejects malformed or interrupted input",async()=>{
  const bytes=new TextEncoder().encode("İa"),pieces=[bytes.slice(0,1),bytes.slice(1)];
  const stream=new ReadableStream({pull(controller){const piece=pieces.shift();if(piece)controller.enqueue(piece);else controller.close();}});
  assert.deepEqual(await readLimitedBody(new Request("https://example.test",{method:"POST",body:stream,duplex:"half"}),3),{kind:"ready",text:"İa"});
  assert.deepEqual(await readLimitedBody(request("/api/records",new Uint8Array([255])),8),{kind:"unreadable"});
  const broken=new ReadableStream({start(controller){controller.error(new Error("disconnected"));}});
  assert.deepEqual(await readLimitedBody(new Request("https://example.test",{method:"POST",body:broken,duplex:"half"}),8),{kind:"unreadable"});
  const declared=new Request("https://example.test",{method:"POST",headers:{"Content-Length":"20"},body:"x"});
  assert.deepEqual(await readLimitedBody(declared,8),{kind:"oversized"});assert.equal(declared.bodyUsed,false);
});
