BEGIN;

CREATE TABLE "EligibilityPolicy" (
    "id" INTEGER NOT NULL PRIMARY KEY AUTOINCREMENT CHECK ("id" = 1),
    "minCredits" INTEGER NOT NULL CHECK (typeof("minCredits") = 'integer' AND "minCredits" BETWEEN 0 AND 2147483647),
    "minCreditsEnabled" BOOLEAN NOT NULL CHECK ("minCreditsEnabled" IN (0, 1)),
    "minCgpa" REAL NOT NULL CHECK ("minCgpa" BETWEEN 0 AND 4 AND "minCgpa" = round("minCgpa", 2)),
    "minCgpaEnabled" BOOLEAN NOT NULL CHECK ("minCgpaEnabled" IN (0, 1))
);

-- Preserve the original 105-credit rule. There was no general CGPA threshold.
INSERT INTO "EligibilityPolicy" ("id", "minCredits", "minCreditsEnabled", "minCgpa", "minCgpaEnabled")
VALUES (1, 105, 1, 0.00, 0);

COMMIT;
