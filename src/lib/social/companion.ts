import {z} from "zod";

const line=(max:number)=>z.string().trim().min(1).max(max);
const jpeg=z.string().max(2_000_000).regex(/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+=*$/);
export const briefSchema=z.object({
  title:line(300),author:z.string().max(200),cta:line(40),hook:line(75),turn:line(75),payoff:line(55),
  direction:line(500),cast:z.array(line(64)).max(3),look:z.enum(["ember","noir","paper"]),
  sound:z.enum(["pulse","wind","silent"]), effort:z.enum(["medium","high"]),
  setting:jpeg.optional(),cover:jpeg.optional()
});
export type CompanionBrief=z.infer<typeof briefSchema>;
export const command=z.discriminatedUnion("op",[
  z.object({op:z.literal("queue"),postId:line(64),brief:briefSchema}),
  z.object({op:z.literal("claim")}),
  z.object({op:z.literal("remove"),id:line(64)}),
  z.object({op:z.literal("fail"),id:line(64),reason:z.enum(["art","render","upload"])}),
]);
export const endpoint="/api/social/companion";
export function assetLink(postId:string,asset:"poster"|"video"){
  return endpoint+"?postId="+encodeURIComponent(postId)+"&asset="+asset;
}
