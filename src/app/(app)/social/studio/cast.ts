"use server";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import sharp from "sharp";
import { sniffImage } from "@/lib/social/images";

export async function saveMember(data:FormData) {
  const desk=await getOrCreateDesk((await requireUser()).id);
  const id=String(data.get("id")||"");
  const name=String(data.get("name")||"").trim();
  const notes=String(data.get("notes")||"").trim();
  const files=data.getAll("photos").filter((f):f is File=>f instanceof File && f.size>0);
  if(!name || name.length>40 || notes.length>400 || files.length>3 || files.some(f=>f.size>8_000_000))
    return {error:"Use a name and up to three portraits under 8 MB each."} as const;
  const current=id?await db.studioCharacter.findFirst({where:{deskId:desk.id,id}}):null;
  if(id&&!current) return {error:"That character is no longer available."} as const;
  if(!current&&!files.length)return {error:"Add at least one reference photo."} as const;
  try {
    const refs:string[]=[];
    for(const f of files) {
      const bytes=Buffer.from(await f.arrayBuffer());
      if(!sniffImage(bytes)) return {error:"Use a JPEG, PNG or WebP reference."} as const;
      const photo=await sharp(bytes,{limitInputPixels:50_000_000}).rotate()
        .resize(1024,1024,{fit:"inside",withoutEnlargement:true}).jpeg({quality:88}).toBuffer();
      refs.push("data:image/jpeg;base64,"+photo.toString("base64"));
    }
    const thumbnail=refs.length ? "data:image/jpeg;base64,"+(await sharp(Buffer.from(refs[0].split(",")[1],"base64")).resize(120,120).jpeg().toBuffer()).toString("base64") : current!.thumbnail;
    const values={name,notes,thumbnail,portraits:refs.length?JSON.stringify(refs):current!.portraits};
    const select={id:true,name:true,notes:true,thumbnail:true};
    const member=current ? await db.studioCharacter.update({where:{id,deskId:desk.id},data:values,select})
      :await db.studioCharacter.create({data:{...values,deskId:desk.id},select});
    return {member} as const;
  } catch {return {error:"Check the photos and use a unique character name."} as const;}
}

export async function deleteMember(id:string){
  const desk=await getOrCreateDesk((await requireUser()).id);
  await db.studioCharacter.deleteMany({where:{deskId:desk.id,id}});
}
