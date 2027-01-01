// Run against a local, offline Studio with a disposable database.
import {chromium} from "playwright";
import {PrismaClient} from "@prisma/client";
import sharp from "sharp";
import assert from "node:assert/strict";
const db=new PrismaClient();
const base="http://127.0.0.1:3100";
const api=base+"/api/social/companion";
const browser=await chromium.launch(process.env.TEST_CHROME?{executablePath:process.env.TEST_CHROME}:{});
const page=await browser.newPage();
page.on("pageerror",e=>console.error(e.message));
page.on("dialog",d=>d.accept());
let post;
try{
  await page.goto(base+"/social/studio");
  const desk=await db.socialDesk.findFirstOrThrow();
  post=await db.socialPost.create({data:{deskId:desk.id,date:"2027-01-02",time:"10:00",headline:"Nia watched the lights come on across the city.",caption:"Test",kind:"scene",platform:"tiktok",goal:"sales"}});
  await page.goto(base+"/social/studio?post="+post.id);
  await page.getByRole("button",{name:"Send to companion"}).click({timeout:12000});
  await page.getByText(/Waiting for your computer/).waitFor({timeout:8000});
  const send=async data=>(await page.request.post(api,{data})).json();
  const claims=await Promise.all([send({op:"claim"}),send({op:"claim"})]);
  assert.equal(claims.filter(c=>c.job).length,1);
  const {job}=claims.find(c=>c.job);
  assert.match(job.brief.hook,/Nia/);
  if(await db.studioCharacter.findFirst({where:{deskId:desk.id,name:"Nia"}}))assert.ok(job.characters.some(c=>c.name==="Nia"&&c.photos.length));
  console.log("Claim and references OK");
  const panel=await sharp({create:{width:300,height:500,channels:3,background:"#924153"}}).png().toBuffer();
  const buffer=await sharp({create:{width:900,height:1500,channels:3,background:"#000"}})
    .composite(Array.from({length:9},(_,i)=>({input:panel,left:i%3*300,top:Math.floor(i/3)*500}))).png().toBuffer();
  await page.goto(base+"/social/companion");
  await page.locator("#frames").setInputFiles([
    {name:"sheet.png",mimeType:"image/png",buffer},
    {name:"job.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({id:job.id,brief:job.brief}))}
  ]);
  const result=page.locator('[data-stage="done"],[data-stage$="-failed"]');
  await result.waitFor({timeout:45000});
  assert.equal(await result.getAttribute("data-stage"),"done");
  const url=api+"?postId="+post.id;
  const video=await (await page.request.get(url+"&asset=video")).body();
  const poster=await (await page.request.get(url+"&asset=poster")).body();
  assert.equal(video.toString("ascii",4,8),"ftyp");
  assert.equal((await sharp(poster).metadata()).width,1080);
  assert.equal((await db.socialPost.findUnique({where:{id:post.id}})).status,"draft");
  await page.goto(base+"/social/studio?post="+post.id);
  await page.getByText("Download MP4",{exact:true}).waitFor({timeout:7000});
  console.log("Returned",video.length,poster.length,"bytes to the right draft with no approval");
  await send({op:"remove",id:job.id});
  assert.equal((await page.request.get(url+"&asset=poster")).status(),404);
}finally{
  if(post)await db.socialPost.delete({where:{id:post.id}});
  await db.$disconnect();
  await browser.close();
}
