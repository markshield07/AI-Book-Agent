-- Connect Facebook: the chosen Page and (encrypted) Page tokens; the scheduled Facebook post per social post.
ALTER TABLE "SocialDesk" ADD COLUMN "fbPageId" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SocialDesk" ADD COLUMN "fbPageName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SocialDesk" ADD COLUMN "fbPages" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SocialDesk" ADD COLUMN "fbConnectedAt" DATETIME;
ALTER TABLE "SocialPost" ADD COLUMN "fbPostId" TEXT NOT NULL DEFAULT '';
