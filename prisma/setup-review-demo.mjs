import { randomBytes, randomUUID } from "node:crypto";
import { realpathSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { build } from "esbuild";

const url = process.env.DATABASE_URL;
const password = process.env.SEED_USER_PASSWORD;
if (!url || !/^file:\.\/prisma\/i-owner-[a-f0-9-]{36}\.db$/.test(url) ||
    !password || [...password].length < 12 || Buffer.byteLength(password, "utf8") > 72) {
  throw new Error("Use a fresh isolated i-owner proposal demo database and a disposable seed password.");
}
const path = resolve(url.slice(5));
if (realpathSync(path).toLowerCase() !== path.toLowerCase()) throw new Error("Expected a regular local database path.");
const db = new Database(path, { fileMustExist: true });
const ids = new Map();
const id = () => randomBytes(12).toString("hex");
const time = new Date().toISOString().replace("Z", "+00:00");
let facultyA, facultyB, rafi, main, methods;
try {
  db.pragma("foreign_keys = ON");
  const hashes = await Promise.all(Array.from({ length: 7 }, () => bcrypt.hash(password, 12)));
  db.transaction(() => {
    if (!db.prepare("SELECT id FROM _prisma_migrations WHERE migration_name='20261215120000_proposal_review_allocation' AND finished_at IS NOT NULL AND rolled_back_at IS NULL").get() ||
        db.prepare("SELECT count(*) FROM ThesisProposal").pluck().get() ||
        db.prepare("SELECT count(*) FROM User").pluck().get() !== 15) {
      throw new Error("Expected the isolated base proposal fixture before any submissions or extra accounts.");
    }
    [facultyA, facultyB] = db.prepare("SELECT id FROM Faculty ORDER BY employeeCode").pluck().all();
    const cell = code => db.prepare("SELECT id FROM ResearchCell WHERE code=?").pluck().get(code);
    main = cell("DEMO-PROPOSALS");
    methods = cell("DEMO-NO-HEAD");
    const period = db.prepare("SELECT id FROM AcademicPeriod WHERE status='CURRENT'").pluck().get();
    const addUser = db.prepare("INSERT INTO User(id,email,passwordHash,name,role,studentApprovedAt,updatedAt) VALUES(?,?,?,?,?,?,?)");
    const addFaculty = db.prepare(`INSERT INTO Faculty(id,userId,employeeCode,designation,department,researchInterests,minCgpa,
      maxSupervisionCapacity,updatedAt) VALUES(?,?,?,'Lecturer','Computer Science and Engineering','[]',0,4,?)`);
    const affiliation = db.prepare("INSERT INTO ResearchCellFaculty(researchCellId,facultyId,isHead) VALUES(?,?,?)");
    rafi = id();
    for (const [index, name, email, facultyId, code] of [
      [0, "Dr. Rafi Qadir", "rafi.qadir@gub-thesis.test", rafi, "TEST-J103"],
      [1, "Dr. Sara Noor", "sara.noor@gub-thesis.test", id(), "TEST-J104"],
    ]) {
      const userId = id();
      addUser.run(userId, email, hashes[index], name, "FACULTY", null, time);
      addFaculty.run(facultyId, userId, code, time);
      affiliation.run(main, facultyId, 0);
      if (!index) affiliation.run(methods, facultyId, 1);
    }
    db.prepare("UPDATE Faculty SET revisedTeamLimit=1 WHERE id=?").run(facultyB);
    const addStudent = db.prepare(`INSERT INTO Student(id,userId,studentCode,department,completedCredits,cgpa,phone,updatedAt)
      VALUES(?,?,?,'Computer Science and Engineering',120,3.5,?,?)`);
    const addTeam = db.prepare("INSERT INTO ThesisGroup(id,name,academicPeriodId,updatedAt) VALUES(?,?,?,?)");
    const addMember = db.prepare("INSERT INTO GroupMember(id,groupId,studentId,role) VALUES(?,?,?,'LEADER')");
    for (let n = 12; n <= 16; n++) {
      const userId = id(), studentId = id(), teamId = id();
      addUser.run(userId, `proposal${n}@gub-thesis.test`, hashes[n - 10], `Demo Review Student ${n}`, "STUDENT", time, time);
      addStudent.run(studentId, userId, `REVIEW-${n}`, `+120255502${n}`, time);
      addTeam.run(teamId, `Demo Review Team ${n}`, period, time);
      addMember.run(id(), teamId, studentId);
      ids.set(n, userId);
    }
    for (const n of [1, 2, 4]) ids.set(n, db.prepare("SELECT id FROM User WHERE email=?").pluck().get(`proposal${n}@gub-thesis.test`));
  })();
} finally {
  db.close();
}

mkdirSync("out", { recursive: true });
const bundle = resolve(`out/j2-demo-${randomUUID()}.mjs`);
await build({
  stdin: { contents: "export { prisma } from './src/lib/prisma'; export { proposalOperations } from './src/lib/proposals/operations';", resolveDir: process.cwd() },
  outfile: bundle, format: "esm", platform: "node", packages: "external", bundle: true,
  plugins: [{ name: "local-script-boundary", setup(builder) {
    builder.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "stub" }));
    builder.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "" }));
  } }],
});
const { prisma, proposalOperations } = await import(pathToFileURL(bundle).href);
try {
  for (const [n, userId] of ids) {
    const preview = await proposalOperations.preview(userId);
    if (!preview.revision || preview.code) throw new Error(`Fixture ${n} is not ready: ${preview.code}`);
    await proposalOperations.submit(userId, preview.revision, {
      title: `Demo review proposal ${n}`, problemStatement: "A fictional problem for academic review.",
      motivation: "A fictional motivation for academic review.", researchCellId: n === 15 ? methods : main,
      preferredFacultyId: n === 15 ? rafi : [2, 4, 12, 13].includes(n) ? facultyB : facultyA,
    });
  }
} finally {
  await prisma.$disconnect();
}
console.log("Created eight submitted proposals, multiple Head appointments, and one configured place for Dr. Kamal Uddin.");
