BEGIN;

ALTER TABLE "Faculty" ADD COLUMN "revisedTeamLimit" INTEGER CHECK (
    "revisedTeamLimit" IS NULL OR
    (typeof("revisedTeamLimit") = 'integer' AND "revisedTeamLimit" BETWEEN 0 AND 2147483647)
);

CREATE TABLE "ResearchCell" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL CHECK (length("code") BETWEEN 2 AND 24 AND
        "code" NOT GLOB '*[^A-Z0-9-]*' AND "code" GLOB '[A-Z0-9]*' AND "code" NOT GLOB '*-'),
    "name" TEXT NOT NULL,
    "description" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true CHECK ("isActive" IN (0, 1)),
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "ResearchCellFaculty" (
    "researchCellId" TEXT NOT NULL,
    "facultyId" TEXT NOT NULL,
    "isHead" BOOLEAN NOT NULL DEFAULT false CHECK ("isHead" IN (0, 1)),
    PRIMARY KEY ("researchCellId", "facultyId"),
    CONSTRAINT "ResearchCellFaculty_researchCellId_fkey" FOREIGN KEY ("researchCellId") REFERENCES "ResearchCell" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ResearchCellFaculty_facultyId_fkey" FOREIGN KEY ("facultyId") REFERENCES "Faculty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ResearchCell_code_key" ON "ResearchCell"("code");
CREATE INDEX "ResearchCellFaculty_facultyId_idx" ON "ResearchCellFaculty"("facultyId");
CREATE UNIQUE INDEX "ResearchCellFaculty_one_head" ON "ResearchCellFaculty"("researchCellId") WHERE "isHead" = 1;

COMMIT;
