import { it } from "vitest";
import assert from "node:assert/strict";
import { chooseMode, dailyCap, deliveryCopy, splitCopy, outputChoice, frameType, screenCredit, findCover, trailerCopy, stories } from "../../src/lib/social/animation";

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
it("targets MP4 first, falls back explicitly, and preserves all four beats",()=>{
  assert.ok(outputChoice(()=>true)?.includes("mp4"));
  assert.ok(outputChoice(x=>x.includes("webm"))?.includes("webm"));
  assert.equal(outputChoice(()=>false),undefined);
  assert.deepEqual([0,.299,.3,.59,.6,.799,.8,1].map(frameType),[0,0,1,1,2,2,3,3]);
});

it("repairs the default owner credit only for Collateral Hearts and preserves custom pen names",()=>{
  assert.equal(screenCredit("Collateral Hearts","Mark"),"Ashlei Moore");
  assert.equal(screenCredit(" collateral   hearts ",""),"Ashlei Moore");
  assert.equal(screenCredit("Collateral Hearts","Other Author"),"Other Author");
  assert.equal(screenCredit("Another book","Mark"),"Mark");
});
it("detects a labeled front cover without treating other photos as book artwork",()=>{
  const shots=["discover.jpg","back-cover.png","couple.jpg"].map(filename=>({filename,description:""}));
  assert.equal(findCover(shots),undefined);
  const cover={filename:"book.jpg",description:"Front cover"};
  assert.equal(findCover([...shots,cover]),cover);
});
it("uses connected beats for the NYE draft and the three standalone trailers",()=>{
  const draft={headline:"NYE, but it's a 2000s house party. Which fit are you wearing?",caption:"Pick a look. #2000s",goal:"followers",imageId:"",id:"1",date:"",kind:""};
  const c=trailerCopy("Collateral Hearts",draft);
  assert.deepEqual([c.hook,c.turn,c.payoff],["New Year’s Eve. Early 2000s.","You’re headed to a house party.","What are you wearing?"]);
  assert.equal(c.hashtags,"#2000s");
  for(const [index,story] of stories.entries()) {
    const cut=trailerCopy("Collateral Hearts",undefined,index);
    assert.equal(cut.payoff,story.payoff);
    assert.ok(story.direction.length<=500 && cut.payoff.length<=55);
  }
  assert.doesNotMatch(JSON.stringify(trailerCopy("Unrelated book")),/Tate|Ashlei Moore/);
});
it("prefers an audio-capable recording format for the effects mix",()=>{
  assert.match(outputChoice(()=>true,true)!,/mp4a/);
  assert.match(outputChoice(m=>m.startsWith("video/webm"),true)!,/opus/);
  assert.doesNotMatch(outputChoice(()=>true,false)!,/mp4a/);
});

it("breaks the excerpt at phrases without leaving a dangling preposition",()=>{
  const headline='"Tonight, Nia had lied to her brother for the first time."';
  const c=trailerCopy("Collateral Hearts",{headline,caption:"",goal:"sales",id:"p",imageId:"",kind:"quote",date:""});
  assert.deepEqual([c.hook,c.turn,c.payoff],['"Tonight, Nia had lied',"to her brother",'for the first time."']);
});
