BEGIN;

-- A nullable column with a null default can be added without rebuilding legacy teams.
ALTER TABLE "ThesisGroup" ADD COLUMN "academicPeriodId" TEXT
    CONSTRAINT "ThesisGroup_academicPeriodId_fkey" REFERENCES "AcademicPeriod" ("id")
    ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "ThesisGroup_academicPeriodId_idx" ON "ThesisGroup"("academicPeriodId");

-- Each rejoin creates a new interval. The active membership and leader indexes stay in place.
DROP INDEX "GroupMember_groupId_studentId_key";
CREATE INDEX "GroupMember_studentId_groupId_idx" ON "GroupMember"("studentId", "groupId");

CREATE TABLE "TeamInvitation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "groupId" TEXT NOT NULL,
    "inviterId" TEXT NOT NULL,
    "recipientId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING' CHECK ("status" IN ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" DATETIME,
    CHECK ("inviterId" <> "recipientId"),
    CHECK (("status" = 'PENDING') = ("resolvedAt" IS NULL)),
    CONSTRAINT "TeamInvitation_groupId_fkey" FOREIGN KEY ("groupId") REFERENCES "ThesisGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TeamInvitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "TeamInvitation_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "TeamInvitation_groupId_status_idx" ON "TeamInvitation"("groupId", "status");
CREATE INDEX "TeamInvitation_recipientId_status_idx" ON "TeamInvitation"("recipientId", "status");
CREATE INDEX "TeamInvitation_inviterId_idx" ON "TeamInvitation"("inviterId");
CREATE UNIQUE INDEX "TeamInvitation_one_pending_per_recipient" ON "TeamInvitation"("groupId", "recipientId") WHERE "status" = 'PENDING';

COMMIT;
