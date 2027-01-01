"use client";
import { useState } from "react";
import { saveMember, deleteMember } from "@/app/(app)/social/studio/cast";
import type { CastMember } from "@/lib/social/animation";

export function StudioCast({members,selected,onChange,hearts}:{
  members:CastMember[];selected:string[];onChange:(members:CastMember[],ids:string[])=>void;hearts:boolean
}){
  const [edit,setEdit]=useState<Partial<CastMember>>();
  const [pending,setPending]=useState(false);
  const [error,setError]=useState("");
  const open=(m?:Partial<CastMember>)=>{setEdit(m);setError("");};
  async function save(data:FormData){
    setPending(true);setError("");
    try {
      const result=await saveMember(data);
      if(!result.member){setError(result.error);return;}
      const m=result.member;
      onChange([...members.filter(x=>x.id!==m.id),m],Array.from(new Set([...selected,m.id])).slice(0,3));
      open();
    }catch{setError("Could not save. Check the file size and try again.");}
    finally{setPending(false);}
  }
  async function remove(id:string){
    if(!confirm("Delete this saved character and their references from this workspace?"))return;
    setPending(true);
    try{await deleteMember(id);onChange(members.filter(m=>m.id!==id),selected.filter(x=>x!==id));open();}
    catch{setError("Could not remove this profile.");}
    finally{setPending(false);}
  }
  return <section className="card space-y-3 p-4">
    <h2 className="font-serif text-xl">My characters</h2>
    <p className="text-sm muted">Pick up to three for this scene. A check means Astra will use their saved portraits and style notes.</p>
    <fieldset disabled={pending} className="space-y-2">
      {members.map(m=><div className="flex items-center gap-2" key={m.id}>
        <button className="flex min-w-0 flex-1 items-center gap-3 rounded-lg border p-2 text-left aria-pressed:border-[var(--color-social)]" aria-pressed={selected.includes(m.id)}
          disabled={!selected.includes(m.id)&&selected.length>=3} onClick={()=>onChange(members,selected.includes(m.id)?selected.filter(id=>id!==m.id):[...selected,m.id])}>
          <img alt="" className="h-12 w-12 rounded-full" src={m.thumbnail}/>
          <span className="truncate">{selected.includes(m.id)?"✓ ":""}{m.name}</span>
        </button>
        <button className="btn-ghost" onClick={()=>open(m)}>Edit</button>
      </div>)}
      {!edit&&<div className="flex flex-wrap gap-2">{hearts&&["Nia","Tate"].filter(name=>!members.some(m=>m.name===name)).map(name=><button className="btn-ghost" key={name} onClick={()=>open({name})}>+ {name}</button>)}
        <button className="btn-ghost" onClick={()=>open({})}>+ Add character</button></div>}
      {edit&&<form key={edit.id||"new"} action={save} className="space-y-3">
        <input type="hidden" name="id" value={edit.id||""}/>
        <label className="label block">Character name<input className="input" name="name" required maxLength={40} defaultValue={edit.name}/></label>
        <label className="label block">Signature details<textarea className="input" name="notes" maxLength={400} placeholder="Hair, wardrobe, jewelry and visual style" defaultValue={edit.notes}/></label>
        <label className="label block">{edit.id?"Replace portraits (leave empty to keep)":"Reference portraits"}<input className="input" type="file" accept="image/jpeg,image/png,image/webp" multiple required={!edit.id} name="photos"/></label>
        <p className="text-xs muted">Save 1–3 authorized images of the same fictional character, up to 8 MB each. Everyone with workspace access can use these references.</p>
        <button className="btn-social" type="submit">{pending?"Saving…":"Save character"}</button>
        <button className="btn-ghost" type="button" onClick={()=>open()}>Cancel</button>
        {edit.id&&<button className="btn-ghost" type="button" onClick={()=>remove(edit.id!)}>Delete</button>}
      </form>}
    </fieldset>
    {error&&<p role="alert">{error}</p>}
  </section>;
}
