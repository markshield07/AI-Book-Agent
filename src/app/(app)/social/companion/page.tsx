"use client";
import {useRef,useState} from "react";
import {briefSchema,endpoint} from "@/lib/social/companion";
import {drawCut,playCut,recordingType} from "@/components/social/teaser";
import {finalizeMovie} from "@/components/social/finalizeMovie";

async function picture(url:string){
  const image=new Image();
  image.src=url;
  await image.decode();
  return image;
}
async function panels(sheet:HTMLImageElement){
  const w=sheet.naturalWidth/3,h=sheet.naturalHeight/3;
  if(w<200 || h<300 || w/h>.86 || w/h<.42)throw Error("Expected a portrait sheet");
  const c=document.createElement("canvas");
  c.width=Math.round(w);c.height=Math.round(h);
  const shots=[];
  for(let i=0;i<9;i++){
    c.getContext("2d")!.drawImage(sheet,(i%3+.022)*w,(Math.floor(i/3)+.022)*h,w*.956,h*.956,0,0,c.width,c.height);
    shots.push(await picture(c.toDataURL("image/jpeg",.97)));
  }
  return shots;
}

export default function Companion(){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [status,setStatus]=useState("setup");
  async function render(files:FileList|null){
    if(!files?.length||!canvas.current)return;
    setStatus("render");
    const url=URL.createObjectURL(files[0]);
    let stage="render";
    try{
      const {id,brief}=JSON.parse(await files[1].text());
      const b=briefSchema.parse(brief);
      const frames=await panels(await picture(url));
      const cut={...b,shots:[],panels:frames,fit:false,cover:b.cover?await picture(b.cover):undefined};
      const c=canvas.current;
      drawCut(c,cut,.15);
      const poster=await new Promise<Blob>((ok,fail)=>c.toBlob(blob=>blob?ok(blob):fail(),"image/jpeg",.93));
      const mime=recordingType(b.sound!=="silent");
      if(!mime?.includes("mp4"))throw Error();
      const ctl=new AbortController();
      const interrupt=()=>{if(document.hidden)ctl.abort();};
      document.addEventListener("visibilitychange",interrupt);
      try{
        if(document.hidden)throw Error();
        const raw=await playCut(c,cut,mime,ctl.signal,()=>{});
        if(!raw)throw Error();
        const mp4=await finalizeMovie(raw,b.sound!=="silent");
        const data=new FormData();
        data.set("id",id);data.set("poster",poster,"poster.jpg");data.set("video",mp4,"trailer.mp4");
        stage="upload";
        const response=await fetch(endpoint,{method:"POST",body:data});
        if(!response.ok)throw Error();
        setStatus("done");
      }finally{document.removeEventListener("visibilitychange",interrupt);}
    }catch{setStatus(stage+"-failed");}
    finally{URL.revokeObjectURL(url);}
  }
  return <main className="mx-auto max-w-xl space-y-4 p-6">
    <h1 className="font-serif text-3xl">Creative companion</h1>
    <p>One computer can make posters and illustrated trailers for the whole workspace. Your family can send requests from Studio on their phones.</p>
    <div className="card space-y-3 p-4">
      <h2 className="font-serif text-xl">Set up once on your computer</h2>
      <p>Install <a className="underline" href="https://nodejs.org/">Node.js 22 or newer</a> and Chrome. <a className="underline" href="https://github.com/markshield07/AI-Book-Agent/archive/refs/heads/main.zip">Download the app source</a>, unzip it, and open the companion folder. On Windows, double-click Start-Windows.cmd. Otherwise run these commands in that folder.</p>
      <pre className="overflow-auto rounded bg-stone-900 p-3 text-sm text-white">npm ci{"\n"}npm start</pre>
      <p>Enter this site’s address when prompted. Sign in with ChatGPT in Codex and sign into Studio in the Chrome window it opens. Keep the computer awake and this window visible. Run npm start again after restarting.</p>
      <p className="text-sm muted">Each request uses your plan allowance. Requires GPT-6.3 Astra and built-in Codex image generation. No API key, Runway or automatic posting.</p>
    </div>
    <div className="card p-4" role="status" data-stage={status}>
      {status==="setup"?"Waiting for the companion to start.":status==="done"?"Sent back to the draft.":status==="render"?"Rendering the trailer…":"Failed. Check the companion terminal."}
      <p id="progress" className="text-sm muted"/>
    </div>
    <canvas className={status==="setup"?"hidden":"mx-auto w-56 rounded-xl"} width={1080} height={1920} ref={canvas}/>
    <input hidden id="frames" multiple type="file" onChange={e=>{void render(e.currentTarget.files);}}/>
  </main>;
}
