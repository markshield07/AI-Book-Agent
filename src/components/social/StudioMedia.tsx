"use client";
import { useEffect, useState } from "react";
import { loadSource, type Source } from "./teaser";
import type { StyleImageView } from "./types";

export type Media = { url:string; clip:boolean; name:string };
export function asMedia(item?:StyleImageView):Media|undefined {
  if(item) return { url:item.url, name:item.filename, clip:false };
}

export function useMedia(initial?:Media) {
  const [item, setItem]=useState(initial);
  const [loaded, setLoaded]=useState<{item:Media; source?:Source}>();
  useEffect(()=>{
    if(!item) return;
    let active=true;
    loadSource(item.url,item.clip).then(source=>{
      if(active) setLoaded({item,source});
    }).catch(()=>{if(active) setLoaded({item});});
    return ()=>{
      active=false;
      if(item.url.startsWith("blob:")) URL.revokeObjectURL(item.url);
    };
  },[item]);
  const ready=!!item && loaded?.item===item;
  return { item, setItem, source:ready?loaded?.source:undefined, loading:!!item&&!ready, error:ready&&!loaded?.source };
}

export function MediaField({slot,label,images,cover=false,onChange}:{
  slot:ReturnType<typeof useMedia>; label:string; images:StyleImageView[]; cover?:boolean; onChange:()=>void
}) {
  const [warning,setWarning]=useState("");
  function change(next?:Media) {
    slot.setItem(next); setWarning(""); onChange();
  }
  return <div className="min-w-0 space-y-2">
    <label className="label">{label}
      <input className="input mt-1" type="file" accept={"image/jpeg,image/png,image/webp"+(cover?"":",video/mp4,video/webm,video/quicktime")} onChange={e=>{
        const file=e.target.files?.[0]; e.target.value=""; if(!file)return;
        const clip=!cover && /^video\/(mp4|webm|quicktime)$/.test(file.type);
        if(file.size>100*1024*1024||(!clip&&!/^image\/(jpeg|png|webp)$/.test(file.type))){
          setWarning("Choose a supported "+(cover?"cover image":"photo or video")+" up to 100 MB.");return;
        }
        change({url:URL.createObjectURL(file),clip,name:file.name});
      }}/>
    </label>
    {images.length>0&&<select aria-label={label+" from Library"} className="input" value={images.find(i=>i.url===slot.item?.url)?.id||""} onChange={e=>change(asMedia(images.find(i=>i.id===e.target.value)))}>
      <option value="">Choose from Library…</option>
      {images.map(i=><option key={i.id} value={i.id}>{i.filename}</option>)}
    </select>}
    {slot.item&&<div className="flex items-center gap-2 text-sm">
      <span className="min-w-0 truncate">{slot.loading?"Loading…":slot.item.name}</span>
      <button className="underline" onClick={()=>change()}>Remove</button>
    </div>}
    {(slot.error||warning)&&<p role="alert" className="text-sm text-amber-800">{warning||"Could not read this file. Replace or remove it."}</p>}
  </div>;
}
