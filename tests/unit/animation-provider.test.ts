import {it,vi} from "vitest";
import assert from "node:assert/strict";
import { direct, composeScene, verifyAstra } from "../../src/lib/social/animation-api";
import sharp from "sharp";

it("requests Astra at the selected effort with every labeled reference for both plan and image",async()=>{
  const photo=(await sharp({create:{width:40,height:60,channels:3,background:"red"}}).jpeg().toBuffer()).toString("base64");
  const plan={mode:"character",look:"ember",hook:"one",turn:"two",payoff:"three",sound:"pulse",direction:"Nia turns.",description:"text",hashtags:"#test"};
  const cast=[{name:"Nia",notes:"silver earrings",photos:["one","two"]},{name:"Tate",notes:"blue shirt",photos:["three"]}];
  const mock=vi.fn(async (_url:string,options:RequestInit)=>{
    const body=JSON.parse(String(options.body));
    assert.equal(body.model,"gpt-6.3-astra");
    assert.equal(body.reasoning.effort,body.tools?"medium":"high");
    assert.deepEqual(body.input[0].content.filter((x:{type:string})=>x.type==="input_image").map((x:{image_url:string})=>x.image_url),["background","one","two","three"]);
    assert.match(JSON.stringify(body.input),/silver earrings/);
    return Response.json({status:"completed",model:body.model,reasoning:body.reasoning,output:body.tools?
      [{type:"image_generation_call",result:photo}]:[{content:[{type:"output_text",text:JSON.stringify(plan)}]}]});
  });
  vi.stubGlobal("fetch",mock);
  try {
    assert.deepEqual(await direct("story","background","high",cast),plan);
    assert.match(await composeScene(plan.direction,"background","medium",cast),/^data:image\/jpeg;base64,/);
    assert.equal(mock.mock.calls.length,2);
  } finally {vi.unstubAllGlobals();}
  assert.throws(()=>verifyAstra({model:"other",status:"completed"},"medium"));
  assert.throws(()=>verifyAstra({model:"gpt-6.3-astra",status:"completed",reasoning:{effort:"low"}},"high"));
});
