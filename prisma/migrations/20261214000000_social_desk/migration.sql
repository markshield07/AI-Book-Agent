-- Social Media workspace (social desk): desks, posts, style images, spoiler zones, results.
-- CreateTable
CREATE TABLE "SocialDesk" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "projectId" TEXT,
    "bookTitle" TEXT NOT NULL DEFAULT '',
    "authorName" TEXT NOT NULL DEFAULT '',
    "amazonUrl" TEXT NOT NULL DEFAULT '',
    "pitch" TEXT NOT NULL DEFAULT '',
    "audience" TEXT NOT NULL DEFAULT '',
    "voice" TEXT NOT NULL DEFAULT '',
    "lookNotes" TEXT NOT NULL DEFAULT '',
    "postsPerDay" INTEGER NOT NULL DEFAULT 5,
    "mixReviews" INTEGER NOT NULL DEFAULT 30,
    "mixSales" INTEGER NOT NULL DEFAULT 40,
    "mixFollowers" INTEGER NOT NULL DEFAULT 30,
    "weeklyAdCap" INTEGER NOT NULL DEFAULT 20,
    "autoDaily" BOOLEAN NOT NULL DEFAULT true,
    "bufferFacebookChannel" TEXT NOT NULL DEFAULT '',
    "bufferTiktokChannel" TEXT NOT NULL DEFAULT '',
    "genRequested" TEXT NOT NULL DEFAULT '',
    "genStatus" TEXT NOT NULL DEFAULT 'idle',
    "genError" TEXT NOT NULL DEFAULT '',
    "genLockedAt" DATETIME,
    "genFinishedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SocialDesk_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "SocialDesk_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SocialPost" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deskId" TEXT NOT NULL,
    "ideaId" TEXT NOT NULL DEFAULT '',
    "date" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "goal" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "headline" TEXT NOT NULL,
    "caption" TEXT NOT NULL,
    "beats" TEXT NOT NULL DEFAULT '[]',
    "quote" TEXT NOT NULL DEFAULT '',
    "quoteChapter" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "edited" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT NOT NULL DEFAULT 'claude',
    "boostIdea" INTEGER NOT NULL DEFAULT 0,
    "boostAmount" INTEGER NOT NULL DEFAULT 0,
    "boostStatus" TEXT NOT NULL DEFAULT '',
    "boostWeek" TEXT NOT NULL DEFAULT '',
    "bufferPostId" TEXT NOT NULL DEFAULT '',
    "bufferError" TEXT NOT NULL DEFAULT '',
    "postedAt" DATETIME,
    "postUrl" TEXT NOT NULL DEFAULT '',
    "views" INTEGER,
    "likes" INTEGER,
    "comments" INTEGER,
    "shares" INTEGER,
    "clicks" INTEGER,
    "reviewedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "SocialPost_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "SocialDesk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SocialImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deskId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialImage_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "SocialDesk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SocialSpoiler" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deskId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "fromChapter" INTEGER,
    "toChapter" INTEGER,
    "terms" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialSpoiler_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "SocialDesk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "SocialSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "deskId" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "kuPagesPerDay" INTEGER,
    "royaltiesPerDay" REAL,
    "sales" INTEGER,
    "reviews" INTEGER,
    "followersTiktok" INTEGER,
    "followersFacebook" INTEGER,
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "SocialSnapshot_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "SocialDesk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SocialDesk_userId_idx" ON "SocialDesk"("userId");

-- CreateIndex
CREATE INDEX "SocialPost_deskId_date_idx" ON "SocialPost"("deskId", "date");

-- CreateIndex
CREATE INDEX "SocialPost_deskId_status_idx" ON "SocialPost"("deskId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "SocialImage_storageKey_key" ON "SocialImage"("storageKey");

-- CreateIndex
CREATE INDEX "SocialSnapshot_deskId_date_idx" ON "SocialSnapshot"("deskId", "date");

