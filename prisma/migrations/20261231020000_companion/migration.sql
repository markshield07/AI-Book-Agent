CREATE TABLE "CompanionJob" (
 "id" TEXT NOT NULL PRIMARY KEY, "postId" TEXT NOT NULL, "state" TEXT NOT NULL DEFAULT 'queued',
 "brief" TEXT NOT NULL, "error" TEXT NOT NULL DEFAULT '', "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" DATETIME NOT NULL,
 FOREIGN KEY ("postId") REFERENCES "SocialPost"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CompanionJob_postId_key" ON "CompanionJob"("postId");
CREATE INDEX "CompanionJob_state_createdAt_idx" ON "CompanionJob"("state","createdAt");
CREATE TABLE "CompanionResult" (
 "jobId" TEXT NOT NULL PRIMARY KEY, "poster" BLOB NOT NULL, "video" BLOB NOT NULL,
 FOREIGN KEY ("jobId") REFERENCES "CompanionJob"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
