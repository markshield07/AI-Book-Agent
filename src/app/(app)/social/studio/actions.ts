"use server";
import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { direct, reserve, shot, taskId, runway } from "@/lib/social/animation-api";
import { findSpoilerTerm, spoilerTerms } from "@/lib/social/book";

export async function planAnimation(input: { text: string; frame?: string }) {
  const user = await requireUser();
  const parsed = z.object({ text: z.string().min(1).max(3500), frame: shot.optional() }).safeParse(input);
  if (!parsed.success) return { error: "Shorten the brief or choose a smaller image." } as const;
  const desk = await getOrCreateDesk(user.id);
  const terms = spoilerTerms(await db.socialSpoiler.findMany({ where: { deskId: desk.id } }));
  if (findSpoilerTerm(input.text, terms)) return { error: "Remove the flagged spoiler from your text." } as const;
  if (!await reserve(user.id, "astra")) return { error: "Astra is off or its daily limit has been reached." } as const;
  try {
    const plan = await direct(parsed.data.text, parsed.data.frame);
    if (findSpoilerTerm(Object.values(plan).join(" "), terms) || /https?:\/\/|\{\{/.test(JSON.stringify(plan)))
      return { error: "The plan failed the link, placeholder or spoiler check. Your copy is unchanged." } as const;
    return { plan } as const;
  } catch {
    return { error: "No usable plan returned. Check OpenAI access and quota. You can still edit locally." } as const;
  }
}

export async function renderCharacter(frame: string, direction: string) {
  const user = await requireUser();
  if (!shot.safeParse(frame).success || !z.string().trim().min(5).max(500).safeParse(direction).success)
    return { error: "Check the source frame and enter a shot direction." } as const;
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
