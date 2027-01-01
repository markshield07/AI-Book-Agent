"use client";
import {useEffect,useState} from "react";
import {assetLink,endpoint,type CompanionBrief} from "@/lib/social/companion";

type Job={id:string;state:string;error:string};
export function MediaLinks({postId}:{postId:string}){
  return <div className="flex flex-wrap gap-2">
    <a className="btn-social" download href={assetLink(postId,"video")}>Download MP4</a>
    <a className="btn-ghost" download href={assetLink(postId,"poster")}>Download JPG</a>
  </div>;
}

export function CompanionPanel({postId,brief,blocked}:{postId:string;brief:()=>CompanionBrief;blocked:boolean}){
  const [job,setJob]=useState<Job|null>();
  const [error,setError]=useState("");
  const [pending,setPending]=useState(false);
  const [version,setVersion]=useState(0);
  useEffect(()=>{
    if(!postId)return;
    let active=true, timer:ReturnType<typeof setTimeout>;
    async function refresh(){
      try{
        const r=await fetch(endpoint+"?postId="+encodeURIComponent(postId),{cache:"no-store"});
        if(!r.ok)throw Error();
        const {job}=await r.json();
        if(!active)return;
        setJob(job);
        if(job?.state==="queued"||job?.state==="working")timer=setTimeout(refresh,6000);
      }catch{if(active)setError("Could not refresh the queue. Try again.");}
    }
    void refresh();
    return ()=>{active=false;clearTimeout(timer);};
  },[postId,version]);
  async function send(){
    if(!confirm(job?"Remove this job and any returned media? Work already started may still use plan allowance.":"Send this story, direction, main frame and selected character references to your computer for Codex to illustrate using your ChatGPT plan? Your cover stays out of the AI prompt. No posting."))return;
    setPending(true);setError("");
    try{
      const r=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify(job?{op:"remove",id:job.id}:{op:"queue",postId,brief:brief()})});
      if(!r.ok)throw Error((await r.json()).error);
      setJob(undefined);setVersion(v=>v+1);
    }catch(e){setError(e instanceof Error?e.message:"Unable to queue.");}
    finally{setPending(false);}
  }
  return <section className="card space-y-3 p-4" id="companion">
    <h2 className="font-serif text-xl">Creative companion</h2>
    <p className="text-sm">ChatGPT plan · illustrated motion comic · 10 seconds</p>
    {!postId?<p className="text-sm muted">Select a social draft above to receive the poster and video.</p>:<>
      {!job&&<p className="text-xs muted">Uses the three story lines, main reference, checked cast, cover and built-in sound. Extra shots and uploaded audio stay in this tab. Review the result before posting.</p>}
      <p role="status" className="text-sm">{job?.state==="ready"?"Poster and trailer attached to your draft.":job?.state==="queued"?"Waiting for your computer. You may leave Studio.":job?.state==="working"?"Creating artwork and video on your computer…":job?.error}</p>
      {job?.state==="ready"&&<><img src={assetLink(postId,"poster")} alt="Returned poster" className="mx-auto w-36 rounded"/><MediaLinks postId={postId}/></>}
      <button className={job?"btn-ghost":"btn-social"} disabled={pending||job===undefined||(!job&&blocked)} onClick={send}>{job?job.state==="ready"?"Remove media":job.state==="failed"?"Clear failed job":"Cancel request":"Send to companion"}</button>
      {error&&<p role="alert">{error} <button className="underline" onClick={()=>{setVersion(v=>v+1);setError("");}}>Refresh</button></p>}
    </>}
    <a className="block text-sm underline" href="/social/companion" target="_blank" rel="noreferrer">Set up the computer that makes your videos</a>
  </section>;
}
