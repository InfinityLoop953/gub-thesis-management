import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

const url = process.env.DATABASE_URL;
const password = process.env.SEED_USER_PASSWORD;
if (!url || !/^file:\.\/prisma\/h-owner-[a-f0-9-]{36}\.db$/.test(url)) {
  throw new Error("Use a fresh isolated h-owner database.");
}
if (!password || [...password].length < 12 || Buffer.byteLength(password) > 72) {
  throw new Error("Supply the disposable student and faculty password through SEED_USER_PASSWORD.");
}
const path = resolve(url.slice(5));
if (realpathSync(path).toLowerCase() !== path.toLowerCase()) throw new Error("The demo database must be a regular local path.");
const db = new Database(path, { fileMustExist: true });
try {
  db.pragma("foreign_keys = ON");
  const people = [
    { name: "Dr. Rafi Qadir", code: "TEST-H103", email: "rafi.qadir@gub-thesis.test", interests: ["Human-computer interaction"] },
    { name: "Dr. Sara Noor", code: "TEST-H104", email: "sara.noor@gub-thesis.test", interests: ["Data visualization"] },
  ];
  const hashes = await Promise.all(people.map(() => bcrypt.hash(password, 12)));
  const id = () => randomBytes(12).toString("hex");
  const now = new Date().toISOString().replace("Z", "+00:00");
  db.transaction(() => {
    const migration = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    const latest = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE migration_name='20261214120000_research_cells' AND finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    const users = db.prepare("SELECT count(*) FROM User").pluck().get();
    const cells = db.prepare("SELECT count(*) FROM ResearchCell").pluck().get();
    const farhana = db.prepare("SELECT id FROM Faculty WHERE employeeCode='TEST-F101'").pluck().get();
    const kamal = db.prepare("SELECT id FROM Faculty WHERE employeeCode='TEST-F102'").pluck().get();
    if (migration !== 9 || latest !== 1 || users !== 6 || cells !== 0 || !farhana || !kamal) {
      throw new Error("Expected an empty research cell catalogue on a freshly migrated and seeded demo database.");
    }
    const addUser = db.prepare("INSERT INTO User(id,email,passwordHash,name,role,updatedAt) VALUES(?,?,?,?,'FACULTY',?)");
    const addFaculty = db.prepare(`INSERT INTO Faculty(id,userId,employeeCode,designation,department,researchInterests,
      selectionMethod,minCgpa,maxSupervisionCapacity,revisedTeamLimit,updatedAt) VALUES(?,?,?,'Lecturer',
      'Computer Science and Engineering',?,'PROPOSAL_REVIEW',0,2,?,?)`);
    const [rafi] = people.map((person, index) => {
      const userId = id();
      const facultyId = id();
      addUser.run(userId, person.email, hashes[index], person.name, now);
      addFaculty.run(facultyId, userId, person.code, JSON.stringify(person.interests), index === 0 ? 3 : null, now);
      return facultyId;
    });
    const addCell = db.prepare("INSERT INTO ResearchCell(id,code,name,description,updatedAt) VALUES(?,?,?,?,?)");
    const first = id();
    const second = id();
    addCell.run(first, "DEMO-COMPUTING", "Demo Applied Computing", "Fictional acceptance fixture", now);
    addCell.run(second, "DEMO-INTERACTION", "Demo Interactive Systems", "Fictional acceptance fixture", now);
    const affiliate = db.prepare("INSERT INTO ResearchCellFaculty(researchCellId,facultyId,isHead) VALUES(?,?,?)");
    affiliate.run(first, farhana, 1);
    affiliate.run(first, rafi, 0);
    affiliate.run(second, rafi, 1);
    affiliate.run(second, kamal, 0);
  })();
  console.log("Created two fictional cells and two faculty accounts. The standard demo seed password applies.");
} finally {
  db.close();
}
