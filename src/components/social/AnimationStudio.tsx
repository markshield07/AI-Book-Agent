"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { planAnimation, renderCharacter } from "@/app/(app)/social/studio/actions";
import { boundaries, chooseMode, deliveryCopy, findCover, frameType, isHearts, screenCredit, stories, trailerCopy, type Draft, type Look, type Mode, type SoundDesign } from "@/lib/social/animation";
import { drawCut, playCut, recordingType, still } from "./teaser";
import { asMedia, MediaField, useMedia, type Media } from "./StudioMedia";
import { CompanionPanel } from "./CompanionPanel";
import { StudioCast } from "./StudioCast";
import { finalizeMovie } from "./finalizeMovie";
import type { CastMember, Effort } from "@/lib/social/animation";
import { CopyButton } from "./CopyButton";
import type { StyleImageView } from "./types";

const looks: Look[] = ["ember","noir","paper"];
const storageKey = "studio.pending.clip";
const action = "Preserve the pictured faces and wardrobe. 0–3s: the lead takes one measured step. 3–6s: turn toward a familiar face as the camera moves in a gentle arc. 6–8s: their eyes meet. Hold through 10s. Natural breathing and realistic weight shifts, continuous shot.";
const labels=["Hook","Turn","Payoff","Cover"];
const positions=[.15,.45,.70,.91];

export function AnimationStudio({initialCast,title,author:byline,images,posts,limits,terms,selectedPost}:{
  initialCast:CastMember[]; title:string; author:string; images:StyleImageView[]; posts:Draft[]; limits:{astra:number;runway:number}; terms:string[]; selectedPost?:string;
}) {
  const hearts=isHearts(title);
  const first=selectedPost ? posts.find(p=>p.id===selectedPost) : hearts ? undefined : posts[0];
  const [idea,setIdea]=useState(first);
  const [story,setStory]=useState(0);
  const [author,setAuthor]=useState(()=>screenCredit(title,byline));
  const [cta,setCta]=useState(hearts?"Read on Amazon":"Start reading today");
  const [copy,setCopy]=useState(()=>trailerCopy(title,first));
  const [members,setMembers]=useState(initialCast);
  const [effort,setEffort]=useState<Effort>("high");
  const [receipt,setReceipt]=useState<{id:string;opening?:string;effort:Effort;direction:string}>();
  const matchCast=(draft?:Draft,index=0)=>{
    const text=draft?draft.headline+" "+draft.caption:hearts?stories[index].direction:"";
    const names=new Set(text.toLowerCase().split(/[^\p{L}]+/u));
    return members.filter(m=>names.has(m.name.toLowerCase())).slice(0,3).map(m=>m.id);
  };
  const [cast,setCast]=useState<string[]>(()=>matchCast(first));
  const coverImage=findCover(images);
  function mediaFor(draft?:Draft) {
    const scenes=images.filter(i=>i!==coverImage);
    return asMedia(scenes.find(i=>i.id===draft?.imageId) || scenes[0]);
  }
  const main=useMedia(mediaFor(first));
  const middle=useMedia(), closeup=useMedia(), cover=useMedia(asMedia(coverImage));
  const media=main.item, source=main.source;
  const [mode,setMode]=useState<Mode>("auto");
  const [advice,setAdvice]=useState<Mode>();
  const [look,setLook]=useState<Look>("ember");
  const [sound,setSound]=useState<SoundDesign>("pulse");
  const [track,setTrack]=useState<File>();
  const [fit,setFit]=useState(false);
  const [direction,setDirection]=useState<string>(hearts&&!first?stories[0].direction:action);
  const [busy,setBusy]=useState("");
  const [progress,setProgress]=useState(.15);
  const [message,setMessage]=useState("");
  const [task,setTask]=useState("");
  const [movie,setMovie]=useState<{url:string;ext:string}>();
  const [format,setFormat]=useState("");
  const canvas=useRef<HTMLCanvasElement>(null);
  const controller=useRef<AbortController|null>(null);
  const loading=[main,middle,closeup,cover].some(s=>s.loading||s.error);
  const selected=mode==="auto" && (cast.length>0 || (hearts && !idea && !advice)) ? "character" :
    chooseMode(mode,media?.clip?"video":media?"image":"none",idea?.kind || "",advice);
  const needsClip=selected==="character"&&!media?.clip;
  const mid=middle.source, end=closeup.source, art=cover.source as HTMLImageElement|undefined;
  const cut=useMemo(()=>({title,author,cta,hook:copy.hook,turn:copy.turn,payoff:copy.payoff,look,fit,
    shots:[source,mid||source,end||source],cover:art,sound,track}),
    [title,author,cta,copy,look,fit,source,mid,end,art,sound,track]);
  const caption=deliveryCopy(copy.description,copy.hashtags);
  const all=[copy.hook,copy.turn,copy.payoff,cta,caption].join(" ").normalize("NFKC").toLowerCase();
  const problem=!copy.hook.trim()||!copy.turn.trim()||!copy.payoff.trim()||!cta.trim()?"Complete the three story lines and closing invitation." :
    all.includes("{{") || terms.some(t=>all.includes(t.normalize("NFKC").toLowerCase())) ? "Remove blanks and spoiler terms." :
    copy.hook.length>75 || copy.turn.length>75 || copy.payoff.length>55 ? "Shorten the hook and turn to 75 characters each and the payoff to 55." :
    caption.length>2200 ? "Shorten your TikTok caption to 2,200 characters." : "";

  useEffect(()=>{setFormat(recordingType(!!track || sound!=="silent") || "");},[sound,track]);
  useEffect(()=>{
    try {setTask(localStorage.getItem(storageKey)||"");} catch {}
    return ()=>controller.current?.abort();
  },[]);
  useEffect(()=>()=>{if(movie)URL.revokeObjectURL(movie.url);},[movie]);
  useEffect(()=>{
    if(busy || !canvas.current) return;
    const draw=()=>{if(canvas.current)drawCut(canvas.current,cut,progress);};
    const index=frameType(progress);
    const shot=cut.shots[index];
    if(shot instanceof HTMLVideoElement) {
      const offset=shot===cut.shots[0]?0:boundaries[index];
      shot.addEventListener("seeked",draw);
      shot.currentTime=Math.min(Math.max(0,shot.duration-.04),(progress-offset)*10);
      draw();
      return ()=>shot.removeEventListener("seeked",draw);
    }
    draw();
  },[cut,busy,progress]);
  useEffect(()=>{setMovie(undefined);},[cut,selected]);
  useEffect(()=>setReceipt(undefined),[media,fit,cast,effort]);
  function swap(next:Media|undefined) {
    main.setItem(next);setProgress(.15);setMovie(undefined);setAdvice(undefined);setMessage("");
  }
  function selectStory(next:Draft|undefined, index:number) {
    const preset=hearts&&!next?stories[index]:undefined;
    setCast(matchCast(next,index));setStory(index);setIdea(next);setCopy(trailerCopy(title,next,index));
    if(idea!==next) {
      swap(mediaFor(next));middle.setItem(undefined);closeup.setItem(undefined);
    }
    setMode("auto"); setAdvice(undefined);setDirection(preset?.direction||action);
    setLook(preset?.look||"ember");setSound(preset?.sound||"pulse");setProgress(.15);setMessage("");
  }
  function remember(id:string) {
    setTask(id);
    try {if(id)localStorage.setItem(storageKey,id);else localStorage.removeItem(storageKey);} catch {}
  }
  async function plan() {
    const names=members.filter(m=>cast.includes(m.id)).map(m=>m.name).join(", ");
    if(!window.confirm("Use GPT-6.3 Astra ("+effort+")? Send the copy, shot direction and main frame if present to OpenAI. "+(names?"Include all saved portraits and notes for "+names+". Two paid requests for direction and a generated opening image.":"One paid direction request.")+" This replaces Studio copy. Video rendering is separate."))return;
    setBusy("Directing with Astra…");setMessage("");
    try {
      const result=await planAnimation({text:JSON.stringify({title,author,...copy,mode,direction}),cast,effort,frame:source?still(source,fit):undefined});
      if(!result.plan){setMessage(result.error);return;}
      const {mode:pick,look:style,direction:shot,sound:design,...words}=result.plan;
      setReceipt({id:result.id,opening:result.opening,effort:result.effort,direction:shot});
      setCopy(words);if(sound!=="silent")setSound(design);setAdvice(pick);setLook(style);setDirection(shot);setProgress(.18);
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
    if(!resume && (!receipt?.opening || receipt.direction!==direction || !window.confirm("Send this frame and shot direction to Runway for one paid 10-second generation? Only use authorized fictional characters. Confirm that you have permission to animate this image.")))return;
    const ctl=new AbortController();controller.current=ctl;
    setBusy("Requesting a scene…");setMessage("");
    try {
      let id=task;
      if(!resume) {
        const result=await renderCharacter(receipt!.opening!,direction,receipt!.id);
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
      const blob=await playCut(canvas.current,cut,save?format:undefined,ctl.signal,setProgress);
      if(blob){
        setBusy("Checking timing and sound…");
        try {
          const finished=await finalizeMovie(blob,!!track||sound!=="silent");
          if(!ctl.signal.aborted)setMovie({url:URL.createObjectURL(finished),ext:finished.type.includes("mp4")?"mp4":"webm"});
        } catch {setMessage("The recording could not be finalized with valid timing and tracks. Try another browser or Silent.");}
      }
    } catch {setMessage(ctl.signal.aborted?"Stopped. Keep the tab visible during export.":"Playback or recording failed. Try Silent, a short H.264 clip or a different browser.");}
    finally {document.removeEventListener("visibilitychange",hidden);setBusy("");controller.current=null;}
  }
  const disabled=!!busy||loading||!!problem||needsClip;
  const ext=format.includes("mp4")?"MP4":"WebM";
  return <main className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
    <p className="text-xs font-semibold uppercase tracking-widest text-[var(--color-social)]">TikTok & Facebook · 9:16 · 10 seconds</p>
    <h1 className="mt-1 font-serif text-3xl">Animation Studio</h1>
    <p className="mt-2 text-sm muted">Build a four-part trailer for {title}. Changes stay in this tab. Download before leaving.</p>
    <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
      <strong>{media?.name==="Animated character scene"?"Runway footage":receipt?"GPT-6.3 Astra · "+receipt.effort+" · directed":"Local preview · no AI used"}</strong>
      <a href="#companion" className="underline">Use my ChatGPT plan</a>
      <a href="#director" className="underline">Paid API direction</a>
      <a href="#cast" className="underline">My characters</a>
    </div>
    <div className="mt-5 grid items-start gap-6 lg:grid-cols-[minmax(280px,360px)_1fr]">
      <section className="card min-w-0 p-4 lg:sticky lg:top-4">
        <div className="mx-auto max-w-[288px] overflow-hidden rounded-xl bg-stone-950">
          <canvas aria-label="Vertical teaser" ref={canvas} width={1080} height={1920} className={movie?"hidden":"block aspect-[9/16] w-full"}/>
          {movie&&<video aria-label="Finished video" className="block aspect-[9/16] w-full" src={movie.url} playsInline controls/>}
        </div>
        <div className="mt-3 flex justify-between text-xs muted"><span>{selected==="motion"?"Motion graphics":"Character scene"}</span><span>1080 × 1920</span></div>
        {!movie&&<div className="mt-2 flex gap-1">{labels.map((name,i)=><button key={name} disabled={!!busy} onClick={()=>setProgress(positions[i])} className={frameClass(i,progress)}>{name}</button>)}</div>}
        {busy?<div className="mt-4 text-center text-sm" role="status">{busy} {controller.current&&<button className="btn-ghost" onClick={()=>controller.current?.abort()}>Stop{busy.includes("Waiting")?" waiting":""}</button>}</div>:
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button className="btn-ghost" disabled={disabled} onClick={()=>play(false)}>Play cut</button>
            {movie?<a className="btn-social" href={movie.url} download={"book-teaser."+movie.ext}>Download {movie.ext.toUpperCase()}</a>:
              <button className="btn-social" disabled={disabled||!format} onClick={()=>play(true)}>Export {format?ext:"video"}</button>}
          </div>}
        {movie&&<button className="btn-ghost mt-2 w-full" onClick={()=>setMovie(undefined)}>Return to editing</button>}
        {needsClip&&<p className="mt-2 text-sm">Use a character clip for local playback, or send a draft to your companion below. Motion makes a photo-only cut.</p>}
        {!art&&<p className="mt-2 text-xs muted">Title-only ending · Add artwork under Book reveal.</p>}
        {format&&!format.includes("mp4")&&<p className="mt-2 text-xs muted">This browser records WebM. For MP4, try current Safari or Chrome with H.264.</p>}
        {!format&&<p className="mt-2 text-xs muted">Recording requires a browser with canvas video capture.</p>}
        {(message||problem)&&<p role="status" className="mt-3 text-sm text-amber-800">{problem||message}</p>}
      </section>
      <fieldset disabled={!!busy} className="min-w-0 space-y-4">
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Story</h2>
          <label className="label">Social draft<select value={idea?.id||""} className="input mt-1" onChange={e=>selectStory(posts.find(p=>p.id===e.target.value),0)}>
            <option value="">{hearts?"Collateral Hearts trailers":"Start with my own copy"}</option>{posts.map(p=><option key={p.id} value={p.id}>{p.date} · {p.platform} · {p.headline.slice(0,50)}</option>)}
          </select></label>
          {hearts&&<div className="flex flex-wrap gap-2">{stories.map((s,i)=><button key={s.name} className={!idea&&story===i?"btn-social":"btn-ghost"} aria-pressed={!idea&&story===i} onClick={()=>selectStory(undefined,i)}>{s.name}</button>)}</div>}
          {(["hook","turn","payoff"] as const).map((k,i)=><label className="label block" key={k}>{["0–3s · Hook","3–6s · Turn","6–8s · Payoff"][i]}
            <input aria-label={k} className="input mt-1" value={copy[k]} onFocus={()=>setProgress(positions[i])}
              onChange={e=>setCopy({...copy,[k]:e.target.value})}/>
          </label>)}
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Scene footage</h2>
          <MediaField slot={main} label="Choose a photo or video" images={images} onChange={()=>{setProgress(.15);setAdvice(undefined);setMessage("");}}/>
          <label className="block text-sm"><input type="checkbox" checked={fit} onChange={e=>setFit(e.target.checked)}/> Fit full frame</label>
          <p className="text-xs muted">Use an 8-second performance or a reference photo. Local clips play once, muted. Short clips hold on their last frame. Local files stay here unless you request AI.</p>
          <details>
            <summary className="cursor-pointer text-sm font-semibold">Add separate shots for the turn and payoff</summary>
            <div className="mt-3 space-y-3">
              <p className="text-xs muted">These replace the main shot at the indicated times. Each starts at the beginning of its file.</p>
              <MediaField slot={middle} label="3–6s · Second shot" images={images} onChange={()=>setProgress(.45)}/>
              <MediaField slot={closeup} label="6–8s · Final shot" images={images} onChange={()=>setProgress(.70)}/>
            </div>
          </details>
        </section>
        <div id="cast"><StudioCast members={members} selected={cast} hearts={hearts} onChange={(list,ids)=>{setMembers(list);setCast(ids);setAdvice(undefined);}}/></div>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Shot direction</h2>
          <label className="label block">Astra reasoning<select className="input" value={effort} onChange={e=>setEffort(e.target.value as Effort)}>
            <option value="high">High · default</option><option value="medium">Medium</option>
          </select></label>
          <div className="flex flex-wrap gap-2">{(["auto","motion","character"] as const).map(m=><button key={m} aria-pressed={mode===m} className={mode===m?"btn-social capitalize":"btn-ghost capitalize"} onClick={()=>setMode(m)}>{m}</button>)}</div>
          <div className="flex flex-wrap gap-2">{looks.map(l=><button key={l} className={"btn-ghost capitalize "+(l===look?"ring-2 ring-stone-600":"")} aria-pressed={look===l} onClick={()=>setLook(l)}>{l}</button>)}</div>
            <label className="label">Character action<textarea className="input mt-1" rows={4} value={direction} maxLength={500} onChange={e=>setDirection(e.target.value)}/></label>
            <CopyButton label="Copy direction" text={direction}/>
        </section>
        <CompanionPanel key={idea?.id||"empty"} postId={idea?.id||""} blocked={loading||!!problem||!direction.trim()}
          brief={()=>({title,author,cta,hook:copy.hook,turn:copy.turn,payoff:copy.payoff,direction,cast,look,sound,effort,
            setting:source?still(source,fit):undefined,cover:art?still(art,true):undefined})}/>
        <details id="director" className="card space-y-3 p-4" open={task?true:undefined}>
          <summary className="cursor-pointer font-serif text-xl">Optional paid API workflow</summary>
          <p className="text-sm muted">Separate from your companion. Direct with the OpenAI API, then render movement with Runway.</p>
          {limits.astra>0?<button className="btn-accent" disabled={loading||!!problem||!!task||limits.astra<(cast.length?2:1)} onClick={plan}>Direct with Astra 6.3 · {effort} · paid</button>:<p className="text-sm muted">Direct API access is off. Set OPENAI_API_KEY and STUDIO_ASTRA_DAILY on your host. You can still edit and export locally.</p>}
          {cast.length>0&&<p className="text-xs muted">Uses two Astra requests including a GPT Image opening frame. {limits.astra<2?"Set the daily limit to at least 2.":""}</p>}
          {receipt&&<p role="status" className="text-sm">Directed with GPT-6.3 Astra · {receipt.effort}</p>}
          {receipt?.opening&&<figure><img className="mx-auto max-h-72 rounded-lg" alt="Opening frame for Runway" src={receipt.opening}/><figcaption className="mt-1 text-center text-xs muted">Check faces and wardrobe before rendering. The preview changes when the clip arrives.</figcaption></figure>}
          {(selected==="character"||task||receipt)&&<div className="space-y-2 border-t pt-3">
            {task?<><button className="btn-social" onClick={()=>character(true)}>Resume existing job</button><button className="btn-ghost" onClick={()=>{if(confirm("Forget the local job reference? This will not cancel or refund a render."))remember("");}}>Forget job</button></>:
              limits.runway>0?<button className="btn-social" disabled={!receipt?.opening||receipt.direction!==direction||!!problem||direction.trim().length<5} onClick={()=>character()}>Render with Runway · paid</button>:<p className="text-sm muted">Generation is off. Import your own character footage above.</p>}
            <p className="text-xs muted">Run Astra with a cast or source image first. Changing the shot direction requires a new Astra pass. Runway receives the reviewed frame and direction. The first 8 seconds play before the reveal. Extra shots override the generated footage at their selected times. Only use authorized fictional characters. Stopping a wait does not stop provider charges. <a href="https://runwayml.com" target="_blank" rel="noreferrer" className="underline">Powered by Runway</a></p>
          </div>}
          <details className="text-xs muted"><summary className="cursor-pointer">AI settings and usage limits</summary><p className="mt-2">Hosting environment requires APP_PASSWORD. Set OPENAI_API_KEY and STUDIO_ASTRA_DAILY for planning, RUNWAYML_API_SECRET and STUDIO_RUNWAY_DAILY for character generation. Daily attempts per UTC day including failures. Astra {limits.astra}, Runway {limits.runway}. These are request limits, not spending caps.</p></details>
        </details>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">8–10s · Book reveal</h2>
          <MediaField slot={cover} label="Front cover" images={images} cover onChange={()=>setProgress(.91)}/>
          <p className="text-xs muted">{art?"Check the cover and author before posting.":"No cover selected. The ending will show the title, credit and invitation only. Choose a cover here or label a Library image “front cover” for future cuts."}</p>
          <label className="label block">Author or pen name<input className="input mt-1" value={author} maxLength={90} onFocus={()=>setProgress(.91)} onChange={e=>setAuthor(e.target.value)}/></label>
          <label className="label block">Closing invitation<input className="input mt-1" value={cta} maxLength={40} onFocus={()=>setProgress(.91)} onChange={e=>setCta(e.target.value)}/></label>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Sound design</h2>
          <div className="flex flex-wrap gap-2">{(["pulse","wind","silent"] as const).map((s,i)=><button key={s} className={!track&&sound===s?"btn-social":"btn-ghost"} aria-pressed={!track&&sound===s} onClick={()=>{setTrack(undefined);setSound(s);}}>{["Heartbeat","Night air","Silent"][i]}</button>)}</div>
          <label className="label block">Or use your own audio<input key={track?.name||"none"} className="input mt-1" type="file" accept="audio/*" onChange={e=>{
            const file=e.target.files?.[0]; e.target.value="";if(!file)return;
            if(!file.type.startsWith("audio/") || file.size>10*1024*1024){setMessage("Choose an audio file under 10 MB.");return;}
            setTrack(file);setMessage("");
          }}/></label>
          {track&&<p className="break-all text-sm">{track.name} <button className="underline" onClick={()=>setTrack(undefined)}>Remove</button></p>}
          <p className="text-xs muted">Preview with Play cut. A local track replaces the effects. Use a short licensed clip or your own voiceover. Only the first 10 seconds play.</p>
        </section>
        <section className="card space-y-3 p-4">
          <h2 className="font-serif text-xl">Posting copy</h2>
          {(["description","hashtags"] as const).map(k=><label className="label capitalize" key={k}>{k}
            <textarea aria-label={k} className="input mt-1" rows={k==="description"?4:2} value={copy[k]} maxLength={2200}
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
  const active=frameType(t);
  return "flex-1 rounded py-2 text-xs " + (active===i?"bg-stone-800 text-white":"bg-stone-100 text-stone-700");
}
