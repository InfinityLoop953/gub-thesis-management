BEGIN;

-- CreateTable
CREATE TABLE "ThesisTopicRevision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "thesisId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL CHECK ("revision" > 0),
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "supervisorName" TEXT NOT NULL,
    "revisedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (length(trim("title")) BETWEEN 5 AND 160 AND length(trim("description")) BETWEEN 1 AND 5000 AND length(trim("reason")) BETWEEN 1 AND 2000),
    CONSTRAINT "ThesisTopicRevision_thesisId_fkey" FOREIGN KEY ("thesisId") REFERENCES "ContinuingThesis" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisTopicRevision_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ContinuingMembershipChange" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "sourceThesisId" TEXT NOT NULL,
    "destinationThesisId" TEXT NOT NULL,
    "sourceMembershipId" TEXT NOT NULL,
    "sourceParticipationId" TEXT NOT NULL,
    "replacementLeaderId" TEXT,
    "reason" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "initiatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sourceRevision" INTEGER NOT NULL CHECK ("sourceRevision" >= 0),
    "destinationRevision" INTEGER NOT NULL CHECK ("destinationRevision" >= 0),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "resolvedById" TEXT,
    "resolvedAt" DATETIME,
    "cancellationReason" TEXT,
    CHECK ("sourceThesisId" <> "destinationThesisId" AND length(trim("reason")) BETWEEN 1 AND 2000),
    CHECK ("status" IN ('PENDING', 'REJECTED', 'CANCELLED', 'EXECUTED')),
    CHECK (("status" = 'PENDING' AND "resolvedById" IS NULL AND "resolvedAt" IS NULL)
        OR ("status" <> 'PENDING' AND "resolvedById" IS NOT NULL AND "resolvedAt" IS NOT NULL)),
    CHECK (("status" = 'CANCELLED' AND "cancellationReason" IS NOT NULL AND length(trim("cancellationReason")) BETWEEN 1 AND 2000)
        OR ("status" <> 'CANCELLED' AND "cancellationReason" IS NULL)),
    CONSTRAINT "ContinuingMembershipChange_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_sourceThesisId_fkey" FOREIGN KEY ("sourceThesisId") REFERENCES "ContinuingThesis" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_destinationThesisId_fkey" FOREIGN KEY ("destinationThesisId") REFERENCES "ContinuingThesis" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_sourceMembershipId_fkey" FOREIGN KEY ("sourceMembershipId") REFERENCES "GroupMember" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_sourceParticipationId_fkey" FOREIGN KEY ("sourceParticipationId") REFERENCES "ContinuingThesisParticipant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_replacementLeaderId_fkey" FOREIGN KEY ("replacementLeaderId") REFERENCES "GroupMember" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingMembershipChange_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ContinuingTransferDecision" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "changeId" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "side" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "decidedAt" DATETIME,
    "feedback" TEXT,
    CHECK ("side" IN ('SOURCE', 'DESTINATION', 'BOTH')),
    CHECK (("status" = 'PENDING' AND "decidedAt" IS NULL AND "feedback" IS NULL)
        OR ("status" = 'APPROVED' AND "decidedAt" IS NOT NULL AND "feedback" IS NULL)
        OR ("status" = 'REJECTED' AND "decidedAt" IS NOT NULL AND "feedback" IS NOT NULL AND length(trim("feedback")) BETWEEN 1 AND 2000)),
    CONSTRAINT "ContinuingTransferDecision_changeId_fkey" FOREIGN KEY ("changeId") REFERENCES "ContinuingMembershipChange" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingTransferDecision_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "ThesisTopicRevision_thesisId_revision_key" ON "ThesisTopicRevision"("thesisId", "revision");

-- CreateIndex
CREATE INDEX "ContinuingMembershipChange_studentId_resolvedAt_idx" ON "ContinuingMembershipChange"("studentId", "resolvedAt");

-- CreateIndex
CREATE INDEX "ContinuingMembershipChange_sourceThesisId_status_idx" ON "ContinuingMembershipChange"("sourceThesisId", "status");

-- CreateIndex
CREATE INDEX "ContinuingMembershipChange_destinationThesisId_status_idx" ON "ContinuingMembershipChange"("destinationThesisId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingMembershipChange_one_open" ON "ContinuingMembershipChange"("studentId") WHERE "status" = 'PENDING';

-- CreateIndex
CREATE INDEX "ContinuingTransferDecision_supervisorId_status_idx" ON "ContinuingTransferDecision"("supervisorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingTransferDecision_changeId_supervisorId_key" ON "ContinuingTransferDecision"("changeId", "supervisorId");

-- CreateIndex
CREATE UNIQUE INDEX "ContinuingTransferDecision_changeId_side_key" ON "ContinuingTransferDecision"("changeId", "side");

COMMIT;
