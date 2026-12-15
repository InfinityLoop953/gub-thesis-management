BEGIN;

CREATE TABLE "AcademicPeriod" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "academicYear" INTEGER NOT NULL CHECK (typeof("academicYear") = 'integer' AND "academicYear" BETWEEN 1000 AND 9999),
    "semester" TEXT NOT NULL CHECK ("semester" IN ('SPRING', 'SUMMER', 'FALL')),
    "status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT', 'CURRENT', 'ARCHIVED')),
    "teamFormationOpensAt" DATETIME CHECK ("teamFormationOpensAt" IS NULL OR "teamFormationOpensAt" IS strftime('%Y-%m-%dT%H:%M:%f+00:00', "teamFormationOpensAt", '+0 seconds')),
    "teamFormationClosesAt" DATETIME CHECK ("teamFormationClosesAt" IS NULL OR "teamFormationClosesAt" IS strftime('%Y-%m-%dT%H:%M:%f+00:00', "teamFormationClosesAt", '+0 seconds')),
    "teamReorganizationDeadlineAt" DATETIME CHECK ("teamReorganizationDeadlineAt" IS NULL OR "teamReorganizationDeadlineAt" IS strftime('%Y-%m-%dT%H:%M:%f+00:00', "teamReorganizationDeadlineAt", '+0 seconds')),
    "proposalSubmissionOpensAt" DATETIME CHECK ("proposalSubmissionOpensAt" IS NULL OR "proposalSubmissionOpensAt" IS strftime('%Y-%m-%dT%H:%M:%f+00:00', "proposalSubmissionOpensAt", '+0 seconds')),
    "proposalSubmissionClosesAt" DATETIME CHECK ("proposalSubmissionClosesAt" IS NULL OR "proposalSubmissionClosesAt" IS strftime('%Y-%m-%dT%H:%M:%f+00:00', "proposalSubmissionClosesAt", '+0 seconds')),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,

    -- The adapter stores scheduling DateTimes as canonical ISO UTC text.
    CHECK ("teamFormationOpensAt" < "teamFormationClosesAt"),
    CHECK ("proposalSubmissionOpensAt" < "proposalSubmissionClosesAt"),
    CHECK ("status" != 'CURRENT' OR (
        "teamFormationOpensAt" IS NOT NULL
        AND "teamFormationClosesAt" IS NOT NULL
        AND "teamReorganizationDeadlineAt" IS NOT NULL
        AND "proposalSubmissionOpensAt" IS NOT NULL
        AND "proposalSubmissionClosesAt" IS NOT NULL
    ))
);

CREATE UNIQUE INDEX "AcademicPeriod_academicYear_semester_key" ON "AcademicPeriod"("academicYear", "semester");
CREATE UNIQUE INDEX "AcademicPeriod_one_current" ON "AcademicPeriod"("status") WHERE "status" = 'CURRENT';

COMMIT;
