BEGIN IMMEDIATE;

-- Abort every change if J data does not describe an unambiguous approved roster.
CREATE TEMP TABLE "continuing_backfill_guard" (
    "allocation" INTEGER NOT NULL CONSTRAINT "consistent_approved_allocation" CHECK ("allocation" = 1),
    "roster" INTEGER NOT NULL CONSTRAINT "consistent_original_roster" CHECK ("roster" = 1),
    "participation" INTEGER NOT NULL CONSTRAINT "exclusive_original_participation" CHECK ("participation" = 1),
    "legacy" INTEGER NOT NULL CONSTRAINT "no_conflicting_legacy_participation" CHECK ("legacy" = 1)
);

INSERT OR ROLLBACK INTO "continuing_backfill_guard" SELECT
    NOT EXISTS (
        SELECT 1 FROM "ThesisProposal" p LEFT JOIN "ContinuingThesis" t ON t."proposalId" = p."id"
        WHERE p."status" = 'APPROVED' AND t."id" IS NULL
    ) AND NOT EXISTS (
        SELECT 1 FROM "ContinuingThesis" t
        LEFT JOIN "ThesisProposal" p ON p."id" = t."proposalId"
        LEFT JOIN "ThesisGroup" g ON g."id" = t."teamId"
        LEFT JOIN "Faculty" f ON f."id" = t."supervisorId"
        WHERE t."endedAt" IS NOT NULL OR julianday(t."allocatedAt") IS NULL OR p."id" IS NULL
           OR p."status" <> 'APPROVED' OR p."teamId" <> t."teamId" OR g."id" IS NULL
           OR g."academicPeriodId" IS NOT p."academicPeriodId" OR g."status" = 'DISBANDED'
           OR f."id" IS NULL OR length(trim(t."supervisorName")) = 0
           OR t."title" <> p."title" OR p."reviewStartedById" IS NULL OR p."decidedById" IS NULL
           OR julianday(p."reviewStartedAt") IS NULL OR julianday(p."decidedAt") IS NULL
           OR julianday(p."reviewStartedAt") > julianday(p."decidedAt")
           OR julianday(p."decidedAt") <> julianday(t."allocatedAt") OR p."consultationConfirmed" <> 1
    ),
    NOT EXISTS (
        SELECT 1 FROM "ContinuingThesis" t
        WHERE (SELECT count(*) FROM "ThesisProposalParticipant" p WHERE p."proposalId" = t."proposalId") NOT BETWEEN 1 AND 3
           OR (SELECT count(*) FROM "ThesisProposalParticipant" p WHERE p."proposalId" = t."proposalId" AND p."role" = 'LEADER') <> 1
           OR (SELECT count(*) FROM "GroupMember" m WHERE m."groupId" = t."teamId" AND m."status" = 'ACTIVE')
               <> (SELECT count(*) FROM "ThesisProposalParticipant" p WHERE p."proposalId" = t."proposalId")
           OR EXISTS (
               SELECT 1 FROM "ThesisProposalParticipant" p
               LEFT JOIN "GroupMember" m ON m."id" = p."membershipId"
               LEFT JOIN "Student" s ON s."id" = p."studentId"
               WHERE p."proposalId" = t."proposalId" AND (
                   p."releasedAt" IS NOT NULL OR s."id" IS NULL OR m."id" IS NULL
                   OR m."studentId" <> p."studentId" OR m."groupId" <> t."teamId" OR m."role" <> p."role"
                   OR m."status" <> 'ACTIVE' OR m."leftAt" IS NOT NULL OR julianday(m."joinedAt") IS NULL
                   OR julianday(m."joinedAt") > julianday(t."allocatedAt")
                   OR (SELECT count(*) FROM "GroupMember" x WHERE x."studentId" = p."studentId" AND x."status" = 'ACTIVE') <> 1
               )
           )
    ),
    NOT EXISTS (
        SELECT 1 FROM "ThesisProposalParticipant" p
        JOIN "ContinuingThesis" t ON t."proposalId" = p."proposalId"
        JOIN "ThesisProposalParticipant" x ON x."studentId" = p."studentId" AND x."proposalId" <> p."proposalId"
        WHERE x."releasedAt" IS NULL OR EXISTS (SELECT 1 FROM "ContinuingThesis" other WHERE other."proposalId" = x."proposalId")
    ),
    NOT EXISTS (
        SELECT 1 FROM "ThesisProposalParticipant" p JOIN "ContinuingThesis" t ON t."proposalId" = p."proposalId"
        WHERE EXISTS (
            SELECT 1 FROM "Application" a
            WHERE a."submittedById" = p."studentId" AND a."status" IN ('PENDING', 'UNDER_REVIEW', 'ACCEPTED')
        ) OR EXISTS (
            SELECT 1 FROM "GroupMember" m JOIN "ThesisGroup" g ON g."id" = m."groupId"
            WHERE m."studentId" = p."studentId" AND (
                EXISTS (
                    SELECT 1 FROM "Application" a WHERE a."groupId" = g."id" AND a."status" IN ('PENDING', 'UNDER_REVIEW', 'ACCEPTED')
                    AND (m."status" = 'ACTIVE' OR julianday(m."leftAt") IS NULL OR julianday(m."joinedAt") IS NULL
                         OR julianday(m."leftAt") <= julianday(m."joinedAt") OR julianday(a."submittedAt") IS NULL
                         OR (julianday(m."joinedAt") <= julianday(a."submittedAt") AND julianday(a."submittedAt") < julianday(m."leftAt")))
                ) OR ((g."allocationStatus" = 'ALLOCATED' OR g."allocatedFacultyId" IS NOT NULL
                    OR g."allocatedAt" IS NOT NULL OR g."allocatedTopic" IS NOT NULL)
                    AND (m."status" = 'ACTIVE' OR julianday(g."allocatedAt") IS NULL OR julianday(m."leftAt") IS NULL
                         OR julianday(m."joinedAt") IS NULL OR julianday(m."leftAt") <= julianday(m."joinedAt")
                         OR (julianday(m."joinedAt") <= julianday(g."allocatedAt") AND julianday(g."allocatedAt") < julianday(m."leftAt"))))
            )
        )
    );

-- SQLite requires a replacement table to add a required foreign key to existing rows.
CREATE TABLE "new_ContinuingThesis" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "proposalId" TEXT NOT NULL,
    "teamId" TEXT NOT NULL,
    "supervisorId" TEXT NOT NULL,
    "supervisorName" TEXT NOT NULL,
    "initialSupervisorId" TEXT NOT NULL,
    "initialSupervisorName" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "allocatedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "endReason" TEXT CHECK ("endReason" IN ('NO_PARTICIPANTS_AFTER_WITHDRAWAL', 'COMPLETED')),
    "managementRevision" INTEGER NOT NULL DEFAULT 0 CHECK ("managementRevision" >= 0),
    CHECK (("endedAt" IS NULL) = ("endReason" IS NULL)),
    CONSTRAINT "ContinuingThesis_proposalId_fkey" FOREIGN KEY ("proposalId") REFERENCES "ThesisProposal" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesis_teamId_fkey" FOREIGN KEY ("teamId") REFERENCES "ThesisGroup" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesis_supervisorId_fkey" FOREIGN KEY ("supervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesis_initialSupervisorId_fkey" FOREIGN KEY ("initialSupervisorId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
INSERT INTO "new_ContinuingThesis" ("id", "proposalId", "teamId", "supervisorId", "supervisorName", "initialSupervisorId", "initialSupervisorName", "title", "allocatedAt", "endedAt")
SELECT "id", "proposalId", "teamId", "supervisorId", "supervisorName", "supervisorId", "supervisorName", "title", "allocatedAt", "endedAt" FROM "ContinuingThesis";
DROP TABLE "ContinuingThesis";
ALTER TABLE "new_ContinuingThesis" RENAME TO "ContinuingThesis";
CREATE UNIQUE INDEX "ContinuingThesis_proposalId_key" ON "ContinuingThesis"("proposalId");
CREATE UNIQUE INDEX "ContinuingThesis_teamId_key" ON "ContinuingThesis"("teamId");
CREATE INDEX "ContinuingThesis_supervisorId_endedAt_idx" ON "ContinuingThesis"("supervisorId", "endedAt");

CREATE TABLE "ContinuingThesisParticipant" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "thesisId" TEXT NOT NULL,
    "studentId" TEXT NOT NULL,
    "membershipId" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL,
    "endedAt" DATETIME,
    "endReason" TEXT CHECK ("endReason" IN ('TRANSFERRED', 'WITHDRAWN', 'COMPLETED')),
    CHECK (("endedAt" IS NULL) = ("endReason" IS NULL)),
    CONSTRAINT "ContinuingThesisParticipant_thesisId_fkey" FOREIGN KEY ("thesisId") REFERENCES "ContinuingThesis" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesisParticipant_studentId_fkey" FOREIGN KEY ("studentId") REFERENCES "Student" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ContinuingThesisParticipant_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "GroupMember" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "ContinuingThesisParticipant_membershipId_key" ON "ContinuingThesisParticipant"("membershipId");
CREATE UNIQUE INDEX "ContinuingThesisParticipant_one_active" ON "ContinuingThesisParticipant"("studentId") WHERE "endedAt" IS NULL;
CREATE INDEX "ContinuingThesisParticipant_thesisId_endedAt_idx" ON "ContinuingThesisParticipant"("thesisId", "endedAt");
CREATE INDEX "ContinuingThesisParticipant_studentId_startedAt_idx" ON "ContinuingThesisParticipant"("studentId", "startedAt");

INSERT INTO "ContinuingThesisParticipant" ("id", "thesisId", "studentId", "membershipId", "startedAt")
SELECT lower(hex(randomblob(16))), t."id", p."studentId", p."membershipId", t."allocatedAt"
FROM "ContinuingThesis" t JOIN "ThesisProposalParticipant" p ON p."proposalId" = t."proposalId";

UPDATE "ThesisProposalParticipant" AS p SET "releasedAt" = (
    SELECT t."allocatedAt" FROM "ContinuingThesis" t WHERE t."proposalId" = p."proposalId"
)
WHERE EXISTS (
    SELECT 1 FROM "ContinuingThesis" t JOIN "ContinuingThesisParticipant" c ON c."thesisId" = t."id"
    WHERE t."proposalId" = p."proposalId" AND c."studentId" = p."studentId" AND c."membershipId" = p."membershipId"
);
DROP TABLE "continuing_backfill_guard";
COMMIT;
