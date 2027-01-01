"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { createHash } from "node:crypto";
import { composeScene, direct, reserve, shot, taskId, runway } from "@/lib/social/animation-api";
import { findSpoilerTerm, spoilerTerms } from "@/lib/social/book";

function fingerprint(frame:string,direction:string) {
  return createHash("sha256").update(JSON.stringify([frame,direction])).digest("hex");
}

export async function planAnimation(input: { text:string; frame?:string; effort:"high"|"medium"; cast:string[] }) {
  const user = await requireUser();
  const parsed = z.object({ text: z.string().min(1).max(4500), effort:z.enum(["medium","high"]),cast:z.array(z.string().max(60)).max(3), frame: shot.optional() }).safeParse(input);
  if (!parsed.success) return { error: "Shorten the brief or choose a smaller image." } as const;
  const desk = await getOrCreateDesk(user.id);
  const terms = spoilerTerms(await db.socialSpoiler.findMany({ where: { deskId: desk.id } }));
  if (findSpoilerTerm(input.text, terms)) return { error: "Remove the flagged spoiler from your text." } as const;
  const {effort,frame}=parsed.data;
  const profiles=await db.studioCharacter.findMany({where:{id:{in:parsed.data.cast},deskId:desk.id}});
  if(profiles.length!==parsed.data.cast.length)return {error:"Refresh the page and select your cast again."} as const;
  const cast=profiles.map(p=>({name:p.name,notes:p.notes,photos:JSON.parse(p.portraits) as string[]}));
  if(findSpoilerTerm(profiles.map(p=>p.name+" "+p.notes).join(" "),terms))return {error:"Remove spoiler terms from character notes."} as const;
  if (!await reserve(user.id, "astra",cast.length?2:1)) return { error: "Astra is off or its daily limit has been reached." } as const;
  try {
    const plan = await direct(parsed.data.text,frame,effort,cast);
    if (findSpoilerTerm(Object.values(plan).join(" "), terms) || /https?:\/\/|\{\{/.test(JSON.stringify(plan)))
      return { error: "The plan failed the link, placeholder or spoiler check. Your copy is unchanged." } as const;
    const opening=cast.length?await composeScene(plan.direction,frame,effort,cast):frame;
    if(cast.length)plan.mode="character";
    const receipt=await db.auditEvent.create({data:{userId:user.id,action:"studio.directed",details:{
      model:"gpt-6.3-astra",effort,signature:opening?fingerprint(opening,plan.direction):null
    }}});
    return { plan, id:receipt.id, opening, effort } as const;
  } catch {
    return { error: "No usable plan returned. Check OpenAI access and quota. You can still edit locally." } as const;
  }
}

export async function renderCharacter(frame:string,direction:string,receiptId:string) {
  const user = await requireUser();
  if (!shot.safeParse(frame).success || !z.string().trim().min(5).max(500).safeParse(direction).success)
    return { error: "Check the source frame and enter a shot direction." } as const;
  const receipt=typeof receiptId==="string" && await db.auditEvent.findFirst({where:{id:receiptId,userId:user.id,action:"studio.directed"}});
  if(!receipt || (receipt.details as {signature?:string})?.signature!==fingerprint(frame,direction))
    return {error:"Direct this frame with Astra before rendering."} as const;
  if (!await reserve(user.id, "runway")) return { error: "Character generation is off or at its daily limit." } as const;
  try {
    const task = await runway("image_to_video", {
      model: "gen4_turbo", promptImage: frame, promptText: direction, ratio: "720:1280", duration: 10,
    });
    const id = taskId.parse(task.id);
    await db.auditEvent.create({ data: { userId: user.id, action: "studio.render." + id, details: {} } });
    return { id } as const;
  } catch {
    return { error: "Could not confirm the render. Check Runway before requesting another paid clip." } as const;
  }
}
