"use client";

import { useEffect, useRef, useState } from "react";
import { planAnimation, renderCharacter } from "@/app/(app)/social/studio/actions";
import { chooseMode, deliveryCopy, splitCopy, type Look, type Mode } from "@/lib/social/animation";
import { drawCut, loadSource, playCut, recordingType, still, type Source } from "./teaser";
import { CopyButton } from "./CopyButton";
import type { StyleImageView } from "./types";

type Idea = { id:string; headline:string; caption:string; imageId:string; kind:string; date:string; goal:string };
type Media = { url:string; clip:boolean; name:string };
const looks: Look[] = ["ember","noir","paper"];
const storageKey = "studio.pending.clip";
const action = "Hold the original composition. The lead takes one measured step, pauses and looks back with a flicker of recognition. A second character, if present, meets their gaze. Preserve faces and wardrobe. Natural breathing, subtle camera push, continuous shot.";
function copyFor(p: Idea | undefined, title: string) {
  return {
    hook: p?.headline || "What would you risk for love?",
    turn: p?.goal === "reviews" ? "Describe it in three words. No spoilers." : p?.goal === "followers" ? "Which side would you take?" : "Read the opening pages on Amazon.",
    ...splitCopy(p?.caption || title + " • What would you do?\n#BookTok #BookRecommendations"),
  };
}
function mediaFor(images:StyleImageView[], id?:string):Media|undefined {
  const item = images.find(i=>i.id===id) || images[0];
  if(item) return { url:item.url, name:item.filename, clip:false };
}

export function AnimationStudio({title,author,images,posts,limits,terms}:{
  title:string; author:string; images:StyleImageView[]; posts:Idea[]; limits:{astra:number;runway:number}; terms:string[];
}) {
  const [idea,setIdea]=useState<Idea|undefined>(posts[0]);
  const [copy,setCopy]=useState(()=>copyFor(posts[0],title));
  const [media,setMedia]=useState(()=>mediaFor(images,posts[0]?.imageId));
  const [source,setSource]=useState<Source>();
  const [mode,setMode]=useState<Mode>("auto");
  const [advice,setAdvice]=useState<Mode>();
  const [look,setLook]=useState<Look>("ember");
  const [fit,setFit]=useState(false);
  const [direction,setDirection]=useState(action);
  const [busy,setBusy]=useState("");
  const [progress,setProgress]=useState(.18);
  const [message,setMessage]=useState("");
  const [task,setTask]=useState("");
  const [movie,setMovie]=useState<{url:string;ext:string}>();
  const [format,setFormat]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  const controller=useRef<AbortController|null>(null);
  const loading=!!media&&!source;
  const selected=chooseMode(mode,media?.clip?"video":media?"image":"none",idea?.kind || "",advice);
  const needsClip=selected==="character"&&!media?.clip;
  const cut={title,author,hook:copy.hook,turn:copy.turn,look,fit,character:selected==="character"};
  const caption=deliveryCopy(copy.description,copy.hashtags);
  const all=[copy.hook,copy.turn,caption].join(" ").normalize("NFKC").toLowerCase();
  const problem=!copy.hook.trim() || !copy.turn.trim() ? "Complete both lines." :
    all.includes("{{") || terms.some(t=>all.includes(t.normalize("NFKC").toLowerCase())) ? "Remove blanks and spoiler terms." :
    copy.hook.length>125 || copy.turn.length>125 ? "Shorten each on-screen line to 125 characters." :
    caption.length>2200 ? "Shorten your TikTok caption to 2,200 characters." : "";

  useEffect(()=>{
    setFormat(recordingType() || "");
    try {setTask(localStorage.getItem(storageKey)||"");} catch {}
    return ()=>controller.current?.abort();
  },[]);
  useEffect(()=>{
    if(!media) return;
    let active=true;
    loadSource(media.url,media.clip).then(src=>{if(active)setSource(src);}).catch(()=>{
      if(active) {setMessage("Could not open this file. Try a JPEG, PNG or H.264 MP4.");setMedia(undefined);}
    });
    return ()=>{active=false;if(media.url.startsWith("blob:"))URL.revokeObjectURL(media.url);};
  },[media]);
  useEffect(()=>()=>{if(movie)URL.revokeObjectURL(movie.url);},[movie]);
  useEffect(()=>{
    if(!busy && canvas.current) drawCut(canvas.current,{title,author,look,fit,character:selected==="character",hook:copy.hook,turn:copy.turn},source,progress);
  },[title,author,look,fit,selected,copy,source,busy,progress]);
  useEffect(()=>{setMovie(undefined);},[copy,source,look,fit,selected]);
  function swap(next:Media|undefined) {
    setSource(undefined);setMedia(next);setProgress(.18);setMovie(undefined);setAdvice(undefined);setMessage("");
  }
  function remember(id:string) {
    setTask(id);
    try {if(id)localStorage.setItem(storageKey,id);else localStorage.removeItem(storageKey);} catch {}
  }
  async function plan() {
    if(!window.confirm("Send these lines, the book title, author, caption and one selected media frame to OpenAI? This uses paid API credits and replaces the Studio copy."))return;
    setBusy("Directing with Astra…");setMessage("");
    try {
      const result=await planAnimation({text:JSON.stringify({title,author,...copy,mode}),frame:source?still(source,fit):undefined});
      if(!result.plan){setMessage(result.error);return;}
      const {mode:pick,look:style,direction:shot,...words}=result.plan;
      setCopy(words);setAdvice(pick);setLook(style);setDirection(shot);setProgress(.18);
      setMessage("Astra prepared a cut. Check the copy and shot before recording.");
    } catch {setMessage("Astra did not return a plan. Your draft is unchanged.");}
    finally {setBusy("");}
  }
  async function getClip(id:string, signal:AbortSignal) {
    for(let i=0;i<90;i++){
      if(signal.aborted)return;
      setBusy("Waiting for character footage…");
      const res=await fetch("/api/social/studio/"+encodeURIComponent(id),{cache:"no-store",signal});
      if(res.status===202){await new Promise(r=>setTimeout(r,6000));continue;}
      if(res.status===422){remember("");setMessage("Runway could not generate that scene. Check the job in Runway.");return;}
      if(!res.ok)throw new Error();
      const blob=await res.blob();
      swap({url:URL.createObjectURL(blob),clip:true,name:"Animated character scene"});
      setMode("character");setFit(false);remember("");setMessage("Character footage ready. Preview the full cut, then export.");
      return;
    }
    setMessage("Still rendering. Resume the same job later.");
  }
  async function character(resume=false) {
    if(!resume && (!source || !window.confirm("Send this frame and shot direction to Runway for one paid 10-second generation? Only use authorized fictional characters. Confirm that you have permission to animate this image.")))return;
    const ctl=new AbortController();controller.current=ctl;
    setBusy("Requesting a scene…");setMessage("");
    try {
      let id=task;
      if(!resume) {
        const result=await renderCharacter(still(source!,fit),direction);
        if(!result.id){setMessage(result.error || "Could not start generation.");return;}
        id=result.id;remember(id);
      }
      await getClip(id,ctl.signal);
    }catch {setMessage("Check the existing job in Runway before paying for another render.");}
    finally{setBusy("");controller.current=null;}
  }
  async function play(save:boolean) {
    if(!canvas.current||busy||loading||problem||needsClip)return;
    const ctl=new AbortController();controller.current=ctl;
    setBusy(save?"Rendering…":"Playing…");setMessage("");setMovie(undefined);
    const hidden=()=>{if(document.hidden)ctl.abort();};
    document.addEventListener("visibilitychange",hidden);
    try {
      const blob=await playCut(canvas.current,cut,source,save?format:undefined,ctl.signal,setProgress);
      if(blob)setMovie({url:URL.createObjectURL(blob),ext:blob.type.includes("mp4")?"mp4":"webm"});
    } catch {setMessage(ctl.signal.aborted?"Stopped. Keep the tab visible during export.":"Playback or recording failed. Try a shorter H.264 clip or another browser.");}
    finally {document.removeEventListener("visibilitychange",hidden);setBusy("");controller.current=null;}
  }
  const disabled=!!busy||loading||!!problem||needsClip;
  const ext=format.includes("mp4")?"MP4":"WebM";
  return <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
    <p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-social)]">TikTok · 9:16 · 10 seconds</p>
    <h1 className="mt-1 font-serif text-3xl">Animation Studio</h1>
    <p className="mt-2 text-sm muted">Build a silent teaser for {title}. Changes stay in this tab. Download before leaving.</p>
    <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <section className="card min-w-0 p-4 lg:sticky lg:top-4">
        <div className="mx-auto max-w-[288px] overflow-hidden rounded-xl bg-stone-950">
          <canvas aria-label="Vertical teaser" ref={canvas} width={1080} height={1920} className={movie?"hidden":"block aspect-[9/16] w-full"}/>
          {movie&&<video aria-label="Finished video" className="block aspect-[9/16] w-full" src={movie.url} playsInline controls/>}
        </div>
        <div className="mt-3 flex justify-between text-xs muted"><span>{selected==="motion"?"Motion graphics":"Character scene"}</span><span>1080 × 1920</span></div>
        {!movie&&<div className="mt-2 flex gap-1">{["Hook","Turn","Book"].map((name,i)=><button key={name} disabled={!!busy} onClick={()=>setProgress([.18,.55,.91][i])} className={frameClass(i,progress)}>{name}</button>)}</div>}
        {busy?<div className="mt-4 text-center text-sm" role="status">{busy} {controller.current&&<button className="btn-ghost" onClick={()=>controller.current?.abort()}>Stop{busy.includes("Waiting")?" waiting":""}</button>}</div>:
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button className="btn-ghost" disabled={disabled} onClick={()=>play(false)}>Play cut</button>
            {movie?<a className="btn-social" href={movie.url} download={"book-teaser."+movie.ext}>Download {movie.ext.toUpperCase()}</a>:
              <button className="btn-social" disabled={disabled||!format} onClick={()=>play(true)}>Export {format?ext:"video"}</button>}
          </div>}
        {movie&&<button className="btn-ghost mt-2 w-full" onClick={()=>setMovie(undefined)}>Return to editing</button>}
        {needsClip&&<p className="mt-2 text-sm">Use a character clip or generate footage below. Choose Motion for a photo-only cut.</p>}
        {format&&!format.includes("mp4")&&<p className="mt-2 text-xs muted">This browser records WebM. For MP4, try current Safari or Chrome with H.264.</p>}
        {!format&&<p className="mt-2 text-xs muted">Recording requires a browser with canvas video capture.</p>}
        {(message||problem)&&<p role="status" className="mt-3 text-sm text-amber-800">{problem||message}</p>}
      </section>
      <fieldset disabled={!!busy} className="min-w-0 space-y-4">
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Source</h2>
          <label className="label">TikTok draft<select value={idea?.id||""} className="input mt-1" onChange={e=>{
            const next=posts.find(p=>p.id===e.target.value);setIdea(next);setCopy(copyFor(next,title));swap(mediaFor(images,next?.imageId));setMode("auto");setDirection(action);
          }}><option value="">Start with my own copy</option>{posts.map(p=><option key={p.id} value={p.id}>{p.date} · {p.headline.slice(0,50)}</option>)}</select></label>
          {images.length>0&&<div className="flex gap-2 overflow-x-auto py-1">{images.map(i=><button key={i.id} aria-label={i.filename} aria-pressed={i.url===media?.url} className="shrink-0 overflow-hidden rounded-lg border-2 border-transparent aria-pressed:border-[var(--color-social)]" onClick={()=>swap(mediaFor(images,i.id))}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img alt="" src={i.url} className="h-20 w-14 object-cover"/>
          </button>)}</div>}
          <label className="label">Choose a photo or video<input className="input mt-1" type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/webm,video/quicktime" onChange={e=>{
            const file=e.target.files?.[0];e.target.value="";if(!file)return;
            if(file.size>100*1024*1024||!/^((image\/(jpeg|png|webp))|(video\/(mp4|webm|quicktime)))$/.test(file.type)){setMessage("Choose a supported photo or video up to 100 MB.");return;}
            swap({url:URL.createObjectURL(file),clip:file.type.startsWith("video/"),name:file.name});
          }}/></label>
          {media&&<div className="flex flex-wrap items-center gap-3 text-sm"><span className="max-w-44 truncate">{loading?"Loading…":media.name}</span><label><input type="checkbox" checked={fit} onChange={e=>setFit(e.target.checked)}/> Fit full frame</label><button className="underline" onClick={()=>swap(undefined)}>Remove</button></div>}
          <p className="text-xs muted">Local files stay in this browser unless you request AI. Clips start at the beginning and loop if shorter than 10 seconds. Source audio is muted.</p>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Direction</h2>
          <div className="flex flex-wrap gap-2">{(["auto","motion","character"] as const).map(m=><button key={m} aria-pressed={mode===m} className={mode===m?"btn-social capitalize":"btn-ghost capitalize"} onClick={()=>setMode(m)}>{m}</button>)}</div>
          <div className="flex flex-wrap gap-2">{looks.map(l=><button key={l} className={"btn-ghost capitalize "+(l===look?"ring-2 ring-stone-600":"")} aria-pressed={look===l} onClick={()=>setLook(l)}>{l}</button>)}</div>
          {limits.astra>0?<button className="btn-accent" disabled={loading||!!problem} onClick={plan}>Direct with Astra 6.3 · paid</button>:<p className="text-sm muted">Local direction active. Astra planning is off.</p>}
          {(selected==="character"||task)&&<div className="space-y-2 border-t pt-3">
            <label className="label">Character action<textarea className="input mt-1" rows={4} value={direction} maxLength={500} onChange={e=>setDirection(e.target.value)}/></label>
            <CopyButton label="Copy direction" text={direction}/>
            {task?<><button className="btn-social" onClick={()=>character(true)}>Resume existing job</button><button className="btn-ghost" onClick={()=>{if(confirm("Forget the local job reference? This will not cancel or refund a render."))remember("");}}>Forget job</button></>:
              limits.runway>0?<button className="btn-social" disabled={!source||!!problem||direction.trim().length<5} onClick={()=>character()}>Generate character clip · paid</button>:<p className="text-sm muted">Generation is off. Import your own character footage above.</p>}
            <p className="text-xs muted">Generation uses one cropped frame and the direction. Only use authorized fictional characters. Stopping a wait does not stop provider charges. <a href="https://runwayml.com" target="_blank" rel="noreferrer" className="underline">Powered by Runway</a></p>
          </div>}
          <details className="text-xs muted"><summary className="cursor-pointer">AI settings and usage limits</summary><p className="mt-2">Hosting environment requires APP_PASSWORD. Set OPENAI_API_KEY and STUDIO_ASTRA_DAILY for planning, RUNWAYML_API_SECRET and STUDIO_RUNWAY_DAILY for character generation. Daily attempts per UTC day including failures. Astra {limits.astra}, Runway {limits.runway}. These are request limits, not spending caps.</p></details>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Story &amp; posting copy</h2>
          {(["hook","turn","description","hashtags"] as const).map(k=><label className="label capitalize" key={k}>{k}
            <textarea aria-label={k} className="input mt-1" rows={k==="description"?4:2} value={copy[k]} maxLength={k==="hook"||k==="turn"?125:2200}
              onChange={e=>setCopy({...copy,[k]:e.target.value})}/>
          </label>)}
          <div className="flex flex-wrap gap-2"><CopyButton text={copy.description} label="Copy caption"/><CopyButton text={copy.hashtags} label="Copy hashtags"/><CopyButton text={caption} className="btn-social" label="Copy full post"/></div>
          <p className="text-xs muted">Check quotes against your book and confirm the bio link. Upload the download in TikTok and apply any required AI and promotional labels. Studio never publishes.</p>
        </section>
      </fieldset>
    </div>
  </main>;
}

function frameClass(i:number,t:number) {
  const active=t<.38?0:t<.74?1:2;
  return "flex-1 rounded py-2 text-xs " + (active===i?"bg-stone-800 text-white":"bg-stone-100 text-stone-700");
}
