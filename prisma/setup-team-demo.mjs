import { randomUUID } from "node:crypto";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";

const url = process.env.DATABASE_URL;
const password = process.env.SEED_USER_PASSWORD;

if (!url || !/^file:\.\/prisma\/team-owner-[a-f0-9-]{36}\.db$/.test(url)) {
  throw new Error("This command requires a fresh, isolated team-owner database.");
}
if (!password || [...password].length < 12 || Buffer.byteLength(password, "utf8") > 72) {
  throw new Error("Supply a disposable seed password of at least 12 characters and at most 72 UTF-8 bytes.");
}

const db = new Database(url.slice(5), { fileMustExist: true });
try {
  db.pragma("foreign_keys = ON");
  const hashes = await Promise.all(Array.from({ length: 8 }, () => bcrypt.hash(password, 12)));
  const populate = db.transaction(() => {
    const migrations = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    const migration = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE migration_name=? AND finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get("20261211120000_student_teams");
    const users = db.prepare("SELECT count(*) FROM User").pluck().get();
    const periods = db.prepare("SELECT count(*) FROM AcademicPeriod").pluck().get();
    const policy = db.prepare("SELECT minCredits, minCreditsEnabled, minCgpaEnabled FROM EligibilityPolicy WHERE id=1").get();
    if (migrations !== 8 || migration !== 1 || users !== 6 || periods !== 0 ||
        policy?.minCredits !== 105 || policy.minCreditsEnabled !== 1 || policy.minCgpaEnabled !== 0) {
      throw new Error("Expected a freshly migrated and seeded team-owner database with the default eligibility policy.");
    }
    const addUser = db.prepare("INSERT INTO User(id,email,passwordHash,name,role,isActive,studentApprovedAt,updatedAt) VALUES(?,?,?,?,'STUDENT',1,?,?)");
    const addStudent = db.prepare("INSERT INTO Student(id,userId,studentCode,department,completedCredits,cgpa,updatedAt) VALUES(?,?,?,?,?,?,?)");
    const now = new Date().toISOString();
    for (let index = 1; index <= 8; index++) {
      const id = randomUUID();
      addUser.run(id, `team${index}@gub-thesis.test`, hashes[index - 1], `Demo Team Student ${index}`, now, now);
      addStudent.run(randomUUID(), id, `TEAM-${index}`, index === 8 ? null : "Computer Science",
        index === 8 ? null : index === 7 ? 80 : 120, index === 8 ? null : 3.6, now);
    }
  });
  populate();
  console.log("Created TEAM-1 through TEAM-8 in the isolated database. Use the disposable student demo password.");
} finally {
  db.close();
}
