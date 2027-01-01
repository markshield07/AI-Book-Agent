CREATE TABLE "StudioCharacter" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "deskId" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "notes" TEXT NOT NULL,
  "portraits" TEXT NOT NULL,
  "thumbnail" TEXT NOT NULL,
  "updatedAt" DATETIME NOT NULL,
  CONSTRAINT "StudioCharacter_deskId_fkey" FOREIGN KEY ("deskId") REFERENCES "SocialDesk" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "StudioCharacter_deskId_name_key" ON "StudioCharacter"("deskId", "name");
