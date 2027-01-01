import {requireUser} from "@/lib/auth";
import {db,writeTransaction} from "@/lib/db";
import {getOrCreateDesk} from "@/lib/social/desk";
import {findSpoilerTerm,spoilerTerms} from "@/lib/social/book";
import {command,briefSchema} from "@/lib/social/companion";
import {json,handleError,readJson,fileResponse} from "@/lib/api";

export const dynamic="force-dynamic";
const eligible={in:["draft","approved"]};
const conflict=()=>json({error:"This request changed or ended. Refresh Studio."},409);
const errors={
  art:"No new artwork returned. Check Codex sign-in, Astra access, image generation and plan limits.",
  render:"Rendering failed. Keep the companion window visible and use a browser with MP4 support.",
  upload:"Upload failed. Check your connection and available storage."
};

export async function GET(req:Request) {
  const desk=await getOrCreateDesk((await requireUser()).id);
  const q=new URL(req.url).searchParams;
  const where={postId:q.get("postId")||"",post:{deskId:desk.id}};
  const asset=q.get("asset");
  if(!asset){
    const job=await db.companionJob.findFirst({where,select:{id:true,state:true,error:true,updatedAt:true}});
    return json({job});
  }
  const poster=asset==="poster";
  const result=await db.companionResult.findFirst({where:{job:{...where,state:"ready"}},select:{poster,video:!poster}});
  if(!result)return json({error:"Media unavailable"},404);
  return poster?fileResponse(Buffer.from(result.poster),"book-poster.jpg","image/jpeg"):
    fileResponse(Buffer.from(result.video),"book-trailer.mp4","video/mp4");
}

async function finish(req:Request,deskId:string){
  const form=await req.formData();
  const id=String(form.get("id")||"");
  const poster=form.get("poster"),video=form.get("video");
  if(!(poster instanceof File && video instanceof File) || poster.size>2e6 || video.size>20e6)
    return json({error:"Expected JPEG and MP4 under 2 and 20 MB."},400);
  const jpg=Buffer.from(await poster.arrayBuffer()),mp4=Buffer.from(await video.arrayBuffer());
  if(jpg[0]!==255||jpg[1]!==216||mp4.toString("ascii",4,8)!=="ftyp"||mp4.indexOf("moov")<0)
    return json({error:"Invalid media."},400);
  const ok=await writeTransaction(async tx=>{
    const changed=await tx.companionJob.updateMany({where:{id,state:"working",post:{deskId,status:eligible}},data:{state:"ready",brief:""}});
    if(!changed.count)return false;
    await tx.companionResult.create({data:{jobId:id,poster:jpg,video:mp4}});
    return true;
  });
  return ok?json({ok}):conflict();
}

export async function POST(req:Request){
  try{
    const deskId=(await getOrCreateDesk((await requireUser()).id)).id;
    if(req.headers.get("content-type")?.startsWith("multipart/form-data"))return await finish(req,deskId);
    const input=await readJson(req,command);
    if(input.op==="remove"){
      await db.companionJob.deleteMany({where:{id:input.id,post:{deskId}}});
      return json({ok:true});
    }
    if(input.op==="fail"){
      await db.companionJob.updateMany({where:{id:input.id,post:{deskId},state:"working"},
        data:{state:"failed",brief:"",error:errors[input.reason]}});
      return json({ok:true});
    }
    if(input.op==="queue"){
      const post=await db.socialPost.findFirst({where:{deskId,id:input.postId,status:eligible}});
      if(!post)return json({error:"Choose an active social draft."},400);
      const {cover,setting,...text}=input.brief;
      const terms=spoilerTerms(await db.socialSpoiler.findMany({where:{deskId}}));
      const copy=Object.values(text).join(" ");
      if(copy.includes("{{")||findSpoilerTerm(copy,terms))return json({error:"Remove blanks and spoilers."},400);
      const created=await writeTransaction(async tx=>{
        if(await tx.companionJob.findUnique({where:{postId:post.id},select:{id:true}}))return false;
        await tx.companionJob.create({data:{postId:post.id,brief:JSON.stringify({...text,cover,setting})}});
        return true;
      });
      return created?json({ok:true}):conflict();
    }
    // A new claim never automatically repeats a generation that may have consumed plan usage.
    const job=await writeTransaction(async tx=>{
      const next=await tx.companionJob.findFirst({where:{state:"queued",post:{deskId,status:eligible}},orderBy:{createdAt:"asc"}});
      if(!next)return null;
      const claimed=await tx.companionJob.updateMany({where:{id:next.id,state:"queued"},data:{state:"working"}});
      return claimed.count?next:null;
    });
    if(!job)return json({job:null});
    const brief=briefSchema.parse(JSON.parse(job.brief));
    const cast=await db.studioCharacter.findMany({where:{deskId,id:{in:brief.cast}}});
    if(cast.length!==brief.cast.length){
      await db.companionJob.updateMany({where:{id:job.id},data:{state:"failed",brief:"",error:"A character was removed. Pick your cast again."}});
      return json({job:null});
    }
    return json({job:{id:job.id,brief,characters:cast.map(c=>({name:c.name,notes:c.notes,photos:JSON.parse(c.portraits)}))}});
  }catch(error){return handleError(error);}
}
