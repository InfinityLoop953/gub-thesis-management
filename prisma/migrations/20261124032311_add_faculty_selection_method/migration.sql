-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Faculty" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "employeeCode" TEXT NOT NULL,
    "designation" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "researchInterests" JSONB NOT NULL,
    "selectionMethod" TEXT NOT NULL DEFAULT 'MINIMUM_CGPA',
    "minCgpa" REAL NOT NULL,
    "maxSupervisionCapacity" INTEGER NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Faculty_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Faculty" ("createdAt", "department", "designation", "employeeCode", "id", "maxSupervisionCapacity", "minCgpa", "researchInterests", "updatedAt", "userId") SELECT "createdAt", "department", "designation", "employeeCode", "id", "maxSupervisionCapacity", "minCgpa", "researchInterests", "updatedAt", "userId" FROM "Faculty";
DROP TABLE "Faculty";
ALTER TABLE "new_Faculty" RENAME TO "Faculty";
CREATE UNIQUE INDEX "Faculty_userId_key" ON "Faculty"("userId");
CREATE UNIQUE INDEX "Faculty_employeeCode_key" ON "Faculty"("employeeCode");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
