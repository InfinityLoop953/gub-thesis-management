PRAGMA foreign_keys=OFF;
BEGIN;

-- AlterTable
ALTER TABLE "User" ADD COLUMN "studentApprovedAt" DATETIME;

-- Grandfather legacy student accounts while keeping activation independent.
UPDATE "User" SET "studentApprovedAt" = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE "role" = 'STUDENT';

-- RedefineTables
CREATE TABLE "new_Student" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "studentCode" TEXT NOT NULL,
    "department" TEXT,
    "completedCredits" INTEGER,
    "cgpa" REAL,
    "phone" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Student_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Student" ("cgpa", "completedCredits", "createdAt", "department", "id", "studentCode", "updatedAt", "userId") SELECT "cgpa", "completedCredits", "createdAt", "department", "id", "studentCode", "updatedAt", "userId" FROM "Student";
DROP TABLE "Student";
ALTER TABLE "new_Student" RENAME TO "Student";
CREATE UNIQUE INDEX "Student_userId_key" ON "Student"("userId");
CREATE UNIQUE INDEX "Student_studentCode_key" ON "Student"("studentCode");
COMMIT;
PRAGMA foreign_keys=ON;
