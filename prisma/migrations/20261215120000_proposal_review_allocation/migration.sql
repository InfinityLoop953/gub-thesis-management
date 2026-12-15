BEGIN;

ALTER TABLE "ThesisProposal" ADD COLUMN "reviewRevision" INTEGER NOT NULL DEFAULT 0 CHECK ("reviewRevision" >= 0);
ALTER TABLE "ThesisProposal" ADD COLUMN "reviewStartedById" TEXT
    CONSTRAINT "ThesisProposal_reviewStartedById_fkey" REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ThesisProposal" ADD COLUMN "reviewStartedByName" TEXT;
ALTER TABLE "ThesisProposal" ADD COLUMN "reviewStartedAt" DATETIME;
ALTER TABLE "ThesisProposal" ADD COLUMN "decidedById" TEXT
    CONSTRAINT "ThesisProposal_decidedById_fkey" REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ThesisProposal" ADD COLUMN "decidedByName" TEXT;
ALTER TABLE "ThesisProposal" ADD COLUMN "decidedAt" DATETIME;
ALTER TABLE "ThesisProposal" ADD COLUMN "decisionFeedback" TEXT;
ALTER TABLE "ThesisProposal" ADD COLUMN "consultationConfirmed" BOOLEAN NOT NULL DEFAULT false CHECK ("consultationConfirmed" IN (0, 1));
ALTER TABLE "ThesisProposal" ADD COLUMN "alternativeReason" TEXT;
ALTER TABLE "ThesisProposal" ADD COLUMN "alternativeAgreed" BOOLEAN NOT NULL DEFAULT false CHECK ("alternativeAgreed" IN (0, 1));
ALTER TABLE "ThesisProposal" ADD COLUMN "selfConsultationConfirmed" BOOLEAN NOT NULL DEFAULT false CHECK ("selfConsultationConfirmed" IN (0, 1));
CREATE INDEX "ThesisProposal_researchCellId_status_submittedAt_idx" ON "ThesisProposal"("researchCellId", "status", "submittedAt");

CREATE TABLE "ContinuingThesis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "proposalId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "supervisorName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "allocatedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    CONSTRAINT "ContinuingThesis_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ThesisProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesis_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "ThesisGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesis_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ContinuingThesis_proposalId_key" ON "ContinuingThesis"("proposalId");
CREATE UNIQUE INDEX "ContinuingThesis_teamId_key" ON "ContinuingThesis"("teamId");
CREATE INDEX "ContinuingThesis_supervisorId_endedAt_idx" ON "ContinuingThesis"("supervisorId", "endedAt");

COMMIT;
