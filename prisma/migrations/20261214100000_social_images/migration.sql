-- Style image descriptions (what Claude sees) and the image picked for each post idea.
ALTER TABLE "SocialImage" ADD COLUMN "description" TEXT NOT NULL DEFAULT '';
ALTER TABLE "SocialPost" ADD COLUMN "imageId" TEXT NOT NULL DEFAULT '';
