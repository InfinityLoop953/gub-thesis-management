import { randomBytes } from "node:crypto";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import bcrypt from "bcryptjs";
import Database from "better-sqlite3";

const url = process.env.DATABASE_URL;
const password = process.env.SEED_USER_PASSWORD;
if (!url || !/^file:\.\/prisma\/i-owner-[a-f0-9-]{36}\.db$/.test(url)) throw new Error("Use a fresh isolated i-owner database.");
if (!password || [...password].length < 12 || Buffer.byteLength(password) > 72) {
  throw new Error("Supply a disposable demo password through SEED_USER_PASSWORD.");
}
const path = resolve(url.slice(5));
if (realpathSync(path).toLowerCase() !== path.toLowerCase()) throw new Error("The demo database must be a regular local path.");
const db = new Database(path, { fileMustExist: true });
const id = () => randomBytes(12).toString("hex");
const hour = 3600000;
const minute = Math.floor(Date.now() / 60000) * 60000;
const at = hours => new Date(minute + hours * hour).toISOString().replace("Z", "+00:00");
const year = Number(new Intl.DateTimeFormat("en", { timeZone: "Asia/Dhaka", year: "numeric" }).format(minute));
try {
  db.pragma("foreign_keys = ON");
  const hashes = await Promise.all(Array.from({ length: 9 }, () => bcrypt.hash(password, 12)));
  db.transaction(() => {
    const count = tab => db.prepare(`SELECT count(*) FROM "${tab}"`).pluck().get();
    const migration = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    const latest = db.prepare("SELECT count(*) FROM _prisma_migrations WHERE migration_name='20261214130000_thesis_proposals' AND finished_at IS NOT NULL AND rolled_back_at IS NULL").pluck().get();
    if (migration !== 10 || latest !== 1 || count("User") !== 6 || count("ResearchCell") || count("AcademicPeriod") ||
        count("ThesisProposal") || count("Application")) throw new Error("Expected a freshly migrated and seeded proposal demo database.");

    const [facultyA, facultyB] = db.prepare("SELECT id FROM Faculty ORDER BY employeeCode").pluck().all();
    const [activeCell, emptyCell, inactiveCell, formerCell] = Array.from({ length: 4 }, id);
    const cells = db.prepare("INSERT INTO ResearchCell(id,code,name,isActive,updatedAt) VALUES(?,?,?,?,?)");
    cells.run(activeCell, "DEMO-PROPOSALS", "Demo Applied Computing", 1, at(0));
    cells.run(emptyCell, "DEMO-NO-HEAD", "Demo Methods", 1, at(0));
    cells.run(inactiveCell, "DEMO-INACTIVE", "Demo Inactive Cell", 0, at(0));
    cells.run(formerCell, "DEMO-OTHER", "Demo Systems", 1, at(0));
    const affiliate = db.prepare("INSERT INTO ResearchCellFaculty(researchCellId,facultyId,isHead) VALUES(?,?,?)");
    affiliate.run(activeCell, facultyA, 1); affiliate.run(activeCell, facultyB, 0);
    affiliate.run(emptyCell, facultyA, 0); affiliate.run(inactiveCell, facultyA, 0);
    affiliate.run(formerCell, facultyA, 1);
    db.prepare("UPDATE Faculty SET revisedTeamLimit=0 WHERE id=?").run(facultyB);

    const [current, archived] = [id(), id()];
    const periods = db.prepare(`INSERT INTO AcademicPeriod(id,academicYear,semester,status,teamFormationOpensAt,
      teamFormationClosesAt,teamReorganizationDeadlineAt,proposalSubmissionOpensAt,proposalSubmissionClosesAt,updatedAt)
      VALUES(?,?,'SPRING',?,?,?,?,?,?,?)`);
    periods.run(current, year, "CURRENT", at(-4), at(36), at(48), at(-2), at(24), at(0));
    periods.run(archived, year - 1, "ARCHIVED", at(-80), at(-48), at(-24), at(-72), at(-48), at(0));
    const addUser = db.prepare("INSERT INTO User(id,email,passwordHash,name,role,studentApprovedAt,updatedAt) VALUES(?,?,?,?,'STUDENT',?,?)");
    const addStudent = db.prepare(`INSERT INTO Student(id,userId,studentCode,department,completedCredits,cgpa,phone,updatedAt)
      VALUES(?,?,?,'Computer Science and Engineering',?,3.42,?,?)`);
    const students = hashes.map((hash, index) => {
      const student = id(), user = id(), n = index + 1;
      addUser.run(user, `proposal${n}@gub-thesis.test`, hash, `Demo Proposal Student ${n}`, at(-8), at(0));
      addStudent.run(student, user, `PROPOSAL-${n}`, n === 7 ? 80 : 120, n === 1 ? null : `+1202555010${n}`, at(0));
      return student;
    });
    const addTeam = db.prepare("INSERT INTO ThesisGroup(id,name,academicPeriodId,updatedAt) VALUES(?,?,?,?)");
    const addMember = db.prepare("INSERT INTO GroupMember(id,groupId,studentId,role,joinedAt) VALUES(?,?,?,?,?)");
    function makeTeam(name, periodId, indexes) {
      const team = id();
      addTeam.run(team, name, periodId, at(0));
      indexes.forEach((n, index) => addMember.run(id(), team, students[n - 1], index ? "MEMBER" : "LEADER", at(-1)));
      return team;
    }
    const solo = makeTeam("Demo Proposal Solo", current, [1]);
    makeTeam("Demo Proposal Pair", current, [2, 3]);
    makeTeam("Demo Proposal Trio", current, [4, 5, 6]);
    makeTeam("Demo Ineligible Team", current, [7]);
    makeTeam("Demo Archived Team", archived, [9]);
    db.prepare("INSERT INTO TeamInvitation(id,groupId,inviterId,recipientId) VALUES(?,?,?,?)").run(id(), solo, students[0], students[7]);

    const legacy = db.prepare("SELECT id FROM ThesisGroup WHERE academicPeriodId IS NULL").pluck().get();
    const legacyLeader = db.prepare("SELECT studentId FROM GroupMember WHERE groupId=? AND role='LEADER'").pluck().get(legacy);
    db.prepare(`INSERT INTO Application(id,groupId,facultyId,researchInterests,groupSkills,motivation,submittedById,updatedAt)
      VALUES(?,?,?,'Fictional demonstration','Fictional experience','Fictional legacy workflow',?,?)`).run(id(), legacy, facultyA, legacyLeader, at(0));
  })();
  console.log("Created PROPOSAL-1 through PROPOSAL-9, five managed teams, open and archived periods, fictional cells and a legacy application.");
} finally {
  db.close();
}
