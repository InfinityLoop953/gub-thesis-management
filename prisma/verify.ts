import "dotenv/config";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import { ACADEMIC_RULES } from "../src/config/academic";
import { canAccessPortal } from "../src/config/auth";
import { evaluateAcademicEligibility } from "../src/lib/eligibility";
import { readEligibilityPolicy } from "../src/lib/eligibility-policy";

// Constraint tests run inside a transaction that is always rolled back.
class Rollback extends Error {}

const ROLLBACK_APPLICATION = {
  researchInterests: "Rollback test",
  groupSkills: "Rollback test",
  motivation: "Rollback test",
};

let failures = 0;
function check(label: string, passed: boolean) {
  if (!passed) failures += 1;
  console.log(`${passed ? "PASS" : "FAIL"}  ${label}`);
}

async function rejectsAsUnique(action: () => Promise<unknown>) {
  try {
    await action();
    return false;
  } catch (error) {
    return (error as { code?: string }).code === "P2002";
  }
}

async function main() {
  const url = process.env.DATABASE_URL;
  const password = process.env.SEED_USER_PASSWORD;
  if (!url || !password) throw new Error("DATABASE_URL and SEED_USER_PASSWORD are required.");

  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    const [users, students, faculty, groups, members, applications, policy] = await Promise.all([
      prisma.user.findMany(),
      prisma.student.findMany({ include: { user: true } }),
      prisma.faculty.findMany(),
      prisma.thesisGroup.findMany({
        include: { members: { where: { status: "ACTIVE" }, include: { student: true } } },
      }),
      prisma.groupMember.count(),
      prisma.application.count(),
      readEligibilityPolicy(prisma),
    ]);
    if (!policy) throw new Error("A valid thesis eligibility policy is required.");
    console.log(
      `Counts: users=${users.length} students=${students.length} faculty=${faculty.length} groups=${groups.length} members=${members} applications=${applications}`,
    );

    check("At least four students", students.length >= 4);
    check("At least two faculty", faculty.length >= 2);
    check(
      "Demo students are approved and can access the portal",
      students.every(({ user }) => user.role === "STUDENT" && canAccessPortal(user)),
    );
    check(
      "Demo faculty can access the portal without student approval",
      users.filter((user) => user.role === "FACULTY").every(
        (user) => user.studentApprovedAt === null && canAccessPortal(user),
      ),
    );
    check("Faculty have different minimum CGPAs", new Set(faculty.map((f) => f.minCgpa)).size >= 2);
    check(
      "Faculty have different research interests",
      new Set(faculty.map((f) => JSON.stringify(f.researchInterests))).size >= 2,
    );

    const group = groups[0];
    check("Exactly one seeded group", groups.length === 1);
    check(
      "Group has exactly three active members",
      group.members.length === ACADEMIC_RULES.requiredGroupSize,
    );
    check(
      "All group members meet the persisted eligibility policy",
      group.members.every((m) => evaluateAcademicEligibility(m.student, policy).status === "eligible"),
    );

    const memberIds = new Set(group.members.map((m) => m.studentId));
    const outsideGroup = students.filter((student) => !memberIds.has(student.id));
    check("Exactly one seeded student is outside the group", outsideGroup.length === 1);

    check("Passwords are bcrypt hashes", users.every((u) => /^\$2[aby]\$12\$/.test(u.passwordHash)));
    check("Password hashes are unique", new Set(users.map((u) => u.passwordHash)).size === users.length);
    check("Seed password matches a hash", await bcrypt.compare(password, users[0].passwordHash));
    check("Wrong password is rejected", !(await bcrypt.compare(`${password}x`, users[0].passwordHash)));

    const [first, second] = faculty;
    const outsider = outsideGroup[0];
    const memberId = group.members[0].studentId;

    await prisma
      .$transaction(async (tx) => {
        const otherGroup = await tx.thesisGroup.create({ data: { name: "Rollback Test Group" } });
        check(
          "DB blocks a second active leader for a group",
          await rejectsAsUnique(() =>
            tx.groupMember.create({ data: { groupId: group.id, studentId: outsider.id, role: "LEADER" } }),
          ),
        );
        check(
          "DB blocks a second active group for a student",
          await rejectsAsUnique(() =>
            tx.groupMember.create({ data: { groupId: otherGroup.id, studentId: memberId } }),
          ),
        );
        await tx.groupMember.updateMany({
          where: { groupId: group.id, studentId: memberId },
          data: { status: "LEFT", leftAt: new Date() },
        });
        const rejoined = await tx.groupMember.create({
          data: { groupId: otherGroup.id, studentId: memberId },
        });
        check("Student can join a new group after leaving", Boolean(rejoined.id));
        await tx.groupMember.delete({ where: { id: rejoined.id } });
        await tx.groupMember.updateMany({
          where: { groupId: group.id, studentId: memberId },
          data: { status: "ACTIVE", leftAt: null },
        });

        const app = await tx.application.create({
          data: { groupId: group.id, facultyId: first.id, ...ROLLBACK_APPLICATION },
        });
        check(
          "DB blocks a second active application",
          await rejectsAsUnique(() =>
            tx.application.create({
              data: { groupId: group.id, facultyId: second.id, ...ROLLBACK_APPLICATION },
            }),
          ),
        );

        await tx.application.update({ where: { id: app.id }, data: { status: "ACCEPTED" } });
        check(
          "DB blocks a second accepted supervisor",
          await rejectsAsUnique(() =>
            tx.application.create({
              data: {
                groupId: group.id,
                facultyId: second.id,
                ...ROLLBACK_APPLICATION,
                status: "ACCEPTED",
              },
            }),
          ),
        );
        const afterAccept = await tx.thesisGroup.findUniqueOrThrow({ where: { id: group.id } });
        check(
          "Faculty acceptance does not set final allocation",
          afterAccept.allocationStatus === "NOT_ALLOCATED" && afterAccept.allocatedFacultyId === null,
        );

        await tx.application.update({ where: { id: app.id }, data: { status: "REJECTED" } });
        const retry = await tx.application.create({
          data: { groupId: group.id, facultyId: second.id, ...ROLLBACK_APPLICATION },
        });
        check("Group can reapply after rejection", Boolean(retry.id));
        check("Student outside the group is available", Boolean(outsider));

        throw new Rollback();
      }, { timeout: 15000 })
      .catch((error) => {
        if (!(error instanceof Rollback)) throw error;
      });

    const [appsAfter, groupsAfter, membersAfter] = await Promise.all([
      prisma.application.count(),
      prisma.thesisGroup.count(),
      prisma.groupMember.count({ where: { status: "ACTIVE" } }),
    ]);
    check(
      "Constraint tests left seeded data unchanged",
      appsAfter === applications && groupsAfter === groups.length && membersAfter === group.members.length,
    );
  } finally {
    await prisma.$disconnect();
  }

  console.log(failures === 0 ? "All checks passed." : `${failures} check(s) failed.`);
  if (failures > 0) process.exit(1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
