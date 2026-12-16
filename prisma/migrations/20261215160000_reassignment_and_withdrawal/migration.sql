BEGIN;

-- CreateTable
CREATE TABLE "SupervisorReassignmentCase" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "thesisId" TEXT NOT NULL,
    "outgoingSupervisorId" TEXT NOT NULL,
    "outgoingSupervisorName" TEXT NOT NULL,
    "initiatedById" TEXT NOT NULL,
    "initiatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reason" TEXT NOT NULL,
    "expectedRevision" INTEGER NOT NULL CHECK ("expectedRevision" >= 0),
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "replacementSupervisorId" TEXT,
    "replacementSupervisorName" TEXT,
    "decidedById" TEXT,
    "decidedByName" TEXT,
    "decidedAt" DATETIME,
    "explanation" TEXT,
    "consultationConfirmed" BOOLEAN NOT NULL DEFAULT false,
    "cancelledById" TEXT,
    "cancelledAt" DATETIME,
    "cancellationReason" TEXT,
    CHECK (length(trim("reason")) BETWEEN 1 AND 2000),
    CHECK ("status" IN ('PENDING', 'REJECTED', 'CANCELLED', 'EXECUTED')),
    CHECK (("status" IN ('REJECTED', 'EXECUTED') AND "decidedById" IS NOT NULL AND "decidedByName" IS NOT NULL
        AND "decidedAt" IS NOT NULL AND "explanation" IS NOT NULL AND length(trim("explanation")) BETWEEN 1 AND 2000 AND "consultationConfirmed" = 1)
        OR ("status" IN ('PENDING', 'CANCELLED') AND "decidedById" IS NULL AND "decidedByName" IS NULL AND "decidedAt" IS NULL
            AND "explanation" IS NULL AND "consultationConfirmed" = 0)),
    CHECK (("status" = 'EXECUTED' AND "replacementSupervisorId" IS NOT NULL AND "replacementSupervisorName" IS NOT NULL
        AND "replacementSupervisorId" <> "outgoingSupervisorId" AND "replacementSupervisorId" <> "decidedById")
        OR ("status" <> 'EXECUTED' AND "replacementSupervisorId" IS NULL AND "replacementSupervisorName" IS NULL)),
    CHECK (("status" = 'CANCELLED' AND "cancelledById" IS NOT NULL AND "cancelledAt" IS NOT NULL
        AND "cancellationReason" IS NOT NULL AND length(trim("cancellationReason")) BETWEEN 1 AND 2000)
        OR ("status" <> 'CANCELLED' AND "cancelledById" IS NULL AND "cancelledAt" IS NULL AND "cancellationReason" IS NULL)),
    CONSTRAINT "SupervisorReassignmentCase_thesisId_fkey" FOREIGN KEY ("thesisId") REFERENCES "ContinuingThesis" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupervisorReassignmentCase_outgoingSupervisorId_fkey" FOREIGN KEY ("outgoingSupervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupervisorReassignmentCase_replacementSupervisorId_fkey" FOREIGN KEY ("replacementSupervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupervisorReassignmentCase_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupervisorReassignmentCase_initiatedById_fkey" FOREIGN KEY ("initiatedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "SupervisorReassignmentCase_cancelledById_fkey" FOREIGN KEY ("cancelledById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ContinuingThesisWithdrawal" (
    "participationId" TEXT NOT NULL PRIMARY KEY,
    "administratorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "consultationConfirmed" BOOLEAN NOT NULL,
    "recordedAt" DATETIME NOT NULL,
    "replacementLeaderId" TEXT,
    CHECK (length(trim("reason")) BETWEEN 1 AND 2000 AND "consultationConfirmed" = 1),
    CONSTRAINT "ContinuingThesisWithdrawal_participationId_fkey" FOREIGN KEY ("participationId") REFERENCES "ContinuingThesisParticipant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesisWithdrawal_administratorId_fkey" FOREIGN KEY ("administratorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesisWithdrawal_replacementLeaderId_fkey" FOREIGN KEY ("replacementLeaderId") REFERENCES "GroupMember" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "WithdrawalClearance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "studentId" TEXT NOT NULL,
    "qualifyingParticipationId" TEXT NOT NULL,
    "administratorId" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "clearedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (length(trim("reason")) BETWEEN 1 AND 2000),
    CONSTRAINT "WithdrawalClearance_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WithdrawalClearance_qualifyingParticipationId_fkey" FOREIGN KEY ("qualifyingParticipationId") REFERENCES "ContinuingThesisParticipant" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "WithdrawalClearance_administratorId_fkey" FOREIGN KEY ("administratorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "SupervisorReassignmentCase_thesisId_decidedAt_idx" ON "SupervisorReassignmentCase"("thesisId", "decidedAt");

-- CreateIndex
CREATE INDEX "SupervisorReassignmentCase_status_initiatedAt_idx" ON "SupervisorReassignmentCase"("status", "initiatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "SupervisorReassignmentCase_one_open" ON "SupervisorReassignmentCase"("thesisId") WHERE "status" = 'PENDING';

-- CreateIndex
CREATE UNIQUE INDEX "WithdrawalClearance_qualifyingParticipationId_key" ON "WithdrawalClearance"("qualifyingParticipationId");

-- CreateIndex
CREATE INDEX "WithdrawalClearance_studentId_clearedAt_idx" ON "WithdrawalClearance"("studentId", "clearedAt");

COMMIT;
