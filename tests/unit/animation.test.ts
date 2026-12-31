import { it } from "vitest";
import assert from "node:assert/strict";
import { chooseMode, dailyCap, deliveryCopy, splitCopy, outputChoice, frameType } from "../../src/lib/social/animation";

it("auto uses available footage, follows visual direction and respects explicit overrides",()=>{
  assert.equal(chooseMode("auto","none","Character"),"motion");
  assert.equal(chooseMode("auto","image","Character intro"),"character");
  assert.equal(chooseMode("auto","image","Teaser","character"),"character");
  assert.equal(chooseMode("auto","video","Quote"),"character");
  assert.equal(chooseMode("motion","video","POV","character"),"motion");
});
it("keeps inline hashtags and extracts only the trailing tag block",()=>{
  const copy = splitCopy("Hello #BookTok readers.\n#LAmour #Nia_1   ");
  assert.equal(copy.description,"Hello #BookTok readers.");
  assert.equal(copy.hashtags,"#LAmour #Nia_1");
  assert.equal(deliveryCopy(copy.description,copy.hashtags),"Hello #BookTok readers.\n\n#LAmour #Nia_1");
  assert.equal(splitCopy("Just words.").description,"Just words.");
});
it("daily budgets default off and reject invalid inputs",()=>{
  for(const input of [undefined,"","-1","0.1","5usd"]) assert.equal(dailyCap(input),0);
  assert.equal(dailyCap("3"),3);
  assert.equal(dailyCap("200"),100);
});
it("targets MP4 first, falls back explicitly, and preserves all three beats",()=>{
  assert.ok(outputChoice(()=>true)?.includes("mp4"));
  assert.ok(outputChoice(x=>x.includes("webm"))?.includes("webm"));
  assert.equal(outputChoice(()=>false),undefined);
  assert.deepEqual([0,.37,.38,.73,.74,1].map(frameType),[0,0,1,1,2,2]);
});
