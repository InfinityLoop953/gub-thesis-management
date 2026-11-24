/*
  Warnings:

  - You are about to drop the column `message` on the `Application` table. All the data in the column will be lost.
  - Added the required column `groupSkills` to the `Application` table without a default value. This is not possible if the table is not empty.
  - Added the required column `motivation` to the `Application` table without a default value. This is not possible if the table is not empty.
  - Added the required column `researchInterests` to the `Application` table without a default value. This is not possible if the table is not empty.

*/
-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Application" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "researchInterests" TEXT NOT NULL,
    "groupSkills" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "proposedTopic" TEXT,
    "submittedById" TEXT,
    "decisionNote" TEXT,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Application_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ThesisGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Application_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Application_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
-- Legacy rows: SUBMITTED becomes PENDING, and the old message becomes motivation.
INSERT INTO "new_Application" ("decidedAt", "decisionNote", "facultyId", "groupId", "id", "proposedTopic", "status", "researchInterests", "groupSkills", "motivation", "submittedAt", "updatedAt") SELECT "decidedAt", "decisionNote", "facultyId", "groupId", "id", "proposedTopic", CASE "status" WHEN 'SUBMITTED' THEN 'PENDING' ELSE "status" END, '', '', COALESCE("message", ''), "submittedAt", "updatedAt" FROM "Application";
DROP TABLE "Application";
ALTER TABLE "new_Application" RENAME TO "Application";
CREATE INDEX "Application_groupId_status_idx" ON "Application"("groupId", "status");
CREATE INDEX "Application_facultyId_status_idx" ON "Application"("facultyId", "status");
CREATE INDEX "Application_submittedById_idx" ON "Application"("submittedById");
CREATE UNIQUE INDEX "Application_one_active_per_group" ON "Application"("groupId") WHERE status IN ('PENDING', 'UNDER_REVIEW', 'ACCEPTED');
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
