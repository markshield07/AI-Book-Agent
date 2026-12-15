-- How a post was handed to Buffer: scheduled (publishes itself), reminder or draft.
ALTER TABLE "SocialPost" ADD COLUMN "bufferMode" TEXT NOT NULL DEFAULT '';
