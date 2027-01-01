import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { getOrCreateDesk } from "@/lib/social/desk";
import { toImageView } from "@/lib/social/view";
import { limits } from "@/lib/social/animation-api";
import { spoilerTerms, findSpoilerTerm } from "@/lib/social/book";
import { todayKey } from "@/lib/social/dates";
import { AnimationStudio } from "@/components/social/AnimationStudio";

export default async function StudioPage({ searchParams }: { searchParams: Promise<{post?: string}> }) {
  const user = await requireUser();
  const desk = await getOrCreateDesk(user.id);
  const { post } = await searchParams;
  const where = { deskId: desk.id, platform: {in:["facebook","tiktok"]}, status: {in:["draft","approved"]} };
  const select = { id: true, platform:true, headline: true, caption: true, imageId: true, kind: true, date: true, goal: true };
  const [picked, fresh, media, spoilers] = await Promise.all([
    typeof post === "string" ? db.socialPost.findFirst({ where: { ...where, id: post }, select }) : null,
    db.socialPost.findMany({ where: { ...where, date: { gte: todayKey() } }, select, orderBy: [{date:"asc"},{time:"asc"}], take: 30 }),
    db.socialImage.findMany({ where: { deskId: desk.id }, orderBy: {createdAt:"asc"} }),
    db.socialSpoiler.findMany({where:{deskId:desk.id}}),
  ]);
  const cast=await db.studioCharacter.findMany({where:{deskId:desk.id},select:{id:true,name:true,notes:true,thumbnail:true},orderBy:{name:"asc"}});
  const terms = spoilerTerms(spoilers);
  const posts = (picked ? [picked, ...fresh.filter(p=>p.id!==picked.id)] : fresh)
    .filter(p=>!p.headline.includes("{{") && !p.caption.includes("{{") && !findSpoilerTerm(p.headline+" "+p.caption,terms));
  return <AnimationStudio initialCast={cast} key={post || "studio"} selectedPost={picked?.id} title={desk.bookTitle || "My book"} author={desk.authorName}
    images={media.map(toImageView)} posts={posts} limits={limits()} terms={terms} />;
}
