import {chromium} from "playwright-core";
import {createInterface} from "node:readline/promises";
import {join} from "node:path";
import {setTimeout as wait} from "node:timers/promises";
import {illustrate,login,root} from "./agent.mjs";

const terminal=createInterface({input:process.stdin,output:process.stdout});
const address=process.argv[2]||await terminal.question("Your trusted Studio URL (https://…): ");
terminal.close();
const site=new URL(address.trim());
if(site.protocol!=="https:"||site.username||site.password)throw Error("Use your own HTTPS Studio address.");
await login();
const browser=await chromium.launchPersistentContext(join(root,"studio"),{channel:"chrome",headless:false});
const page=browser.pages()[0]||await browser.newPage();
const screen=site.origin+"/social/companion";
const api=site.origin+"/api/social/companion";
await page.goto(screen);
console.log("Sign in to Studio if needed. Leave this window visible. Close it to stop.");
async function send(data){
  const response=await browser.request.post(api,{data,maxRedirects:0,timeout:60000});
  try {
    if(!response.ok())throw Error("Studio unavailable");
    return await response.json();
  } finally {await response.dispose();}
}
async function report(message){
  console.log(message);
  if(page.url()===screen)await page.locator("#progress").evaluate((el,text)=>el.textContent=text,message).catch(()=>{});
}
while(!page.isClosed()){
  try{
    if(page.url()!==screen||!await page.locator("#frames").count()){await wait(3000);continue;}
    const {job}=await send({op:"claim"});
    if(!job){
      await report("Connected. Checking the queue every 20 seconds.");
      await wait(20000);continue;
    }
    let reason="art";
    try{
      await report("Astra is illustrating the next draft…");
      const buffer=await illustrate(job);
      reason="render";
      if(page.url()!==screen)throw Error();
      await page.bringToFront();
      await page.reload();
      await page.locator("#frames").setInputFiles([
        {name:"sheet.png",mimeType:"image/png",buffer},
        {name:"job.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({id:job.id,brief:job.brief}))},
      ]);
      const result=page.locator('[data-stage="done"],[data-stage$="-failed"]');
      await result.waitFor({timeout:120000});
      const state=await result.getAttribute("data-stage");
      if(state==="upload-failed")reason="upload";
      if(state!=="done")throw Error();
      await report("Attached the finished poster and trailer.");
    }catch{
      await send({op:"fail",id:job.id,reason});
      await report("Stopped during "+reason+". Check Studio. No automatic retries.");
      break;
    }
  }catch{console.log("Check the Studio connection and sign in again if needed.");await wait(20000);}
}
await browser.close();
