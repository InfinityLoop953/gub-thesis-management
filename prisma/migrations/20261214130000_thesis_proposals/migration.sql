BEGIN;

-- CreateTable
CREATE TABLE "ThesisProposal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "teamId" TEXT NOT NULL,
    "academicPeriodId" TEXT NOT NULL,
    "submittedById" TEXT NOT NULL,
    "researchCellId" TEXT NOT NULL,
    "preferredFacultyId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "problemStatement" TEXT NOT NULL,
    "motivation" TEXT NOT NULL,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK ("status" IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'WITHDRAWN')),
    "withdrawnById" TEXT,
    "withdrawnAt" DATETIME,
    "teamName" TEXT NOT NULL,
    "semester" TEXT NOT NULL,
    "academicYear" INTEGER NOT NULL,
    "courseCode" TEXT NOT NULL,
    "courseType" TEXT NOT NULL,
    "researchCellName" TEXT NOT NULL,
    "researchCellCode" TEXT NOT NULL,
    "preferredFacultyName" TEXT NOT NULL,
    CHECK (("status" = 'WITHDRAWN' AND "withdrawnById" IS NOT NULL AND "withdrawnAt" IS NOT NULL)
        OR ("status" <> 'WITHDRAWN' AND "withdrawnById" IS NULL AND "withdrawnAt" IS NULL)),
    CONSTRAINT "ThesisProposal_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "ThesisGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposal_academicPeriodId_fkey" FOREIGN KEY ("academicPeriodId") REFERENCES "AcademicPeriod" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposal_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposal_researchCellId_fkey" FOREIGN KEY ("researchCellId") REFERENCES "ResearchCell" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposal_preferredFacultyId_fkey" FOREIGN KEY ("preferredFacultyId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposal_withdrawnById_fkey" FOREIGN KEY ("withdrawnById") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ThesisProposalParticipant" (
    "proposalId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "role" TEXT NOT NULL CHECK ("role" IN ('LEADER', 'MEMBER')),
    "name" TEXT NOT NULL,
    "studentCode" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "releasedAt" DATETIME,

    PRIMARY KEY ("proposalId", "studentId"),
    CONSTRAINT "ThesisProposalParticipant_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ThesisProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposalParticipant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ThesisProposalParticipant_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "GroupMember" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ThesisProposal_teamId_submittedAt_idx" ON "ThesisProposal"("teamId", "submittedAt");

-- CreateIndex
CREATE INDEX "ThesisProposal_academicPeriodId_researchCellId_status_idx" ON "ThesisProposal"("academicPeriodId", "researchCellId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ThesisProposal_one_active_per_team" ON "ThesisProposal"("teamId") WHERE "status" IN ('SUBMITTED', 'UNDER_REVIEW', 'APPROVED');

-- CreateIndex
CREATE INDEX "ThesisProposalParticipant_studentId_idx" ON "ThesisProposalParticipant"("studentId");

-- CreateIndex
CREATE UNIQUE INDEX "ThesisProposalParticipant_one_unreleased" ON "ThesisProposalParticipant"("studentId") WHERE "releasedAt" IS NULL;

COMMIT;
