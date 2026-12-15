import "dotenv/config";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import { PrismaClient } from "../src/generated/prisma/client";
import {
  GroupMemberRole,
  GroupStatus,
  UserRole,
} from "../src/generated/prisma/enums";
import { ACADEMIC_RULES } from "../src/config/academic";
import { evaluateAcademicEligibility } from "../src/lib/eligibility";
import { readEligibilityPolicy } from "../src/lib/eligibility-policy";

const BCRYPT_COST = 12;

// All people and accounts below are fictional. The .test domain is reserved.
const STUDENTS = [
  { name: "Arif Hasan", email: "arif.hasan@gub-thesis.test", studentCode: "TEST-2201", completedCredits: 118, cgpa: 3.72 },
  { name: "Nadia Karim", email: "nadia.karim@gub-thesis.test", studentCode: "TEST-2202", completedCredits: 112, cgpa: 3.58 },
  { name: "Tanvir Ahmed", email: "tanvir.ahmed@gub-thesis.test", studentCode: "TEST-2203", completedCredits: 108, cgpa: 3.41 },
  { name: "Mitu Sultana", email: "mitu.sultana@gub-thesis.test", studentCode: "TEST-2204", completedCredits: 88, cgpa: 3.65 },
];

const FACULTY = [
  {
    name: "Dr. Farhana Islam",
    email: "farhana.islam@gub-thesis.test",
    employeeCode: "TEST-F101",
    designation: "Associate Professor",
    researchInterests: ["Machine Learning", "Natural Language Processing"],
    minCgpa: 3.25,
    maxSupervisionCapacity: 4,
  },
  {
    name: "Dr. Kamal Uddin",
    email: "kamal.uddin@gub-thesis.test",
    employeeCode: "TEST-F102",
    designation: "Assistant Professor",
    researchInterests: ["Cybersecurity", "Distributed Systems"],
    minCgpa: 3.5,
    maxSupervisionCapacity: 3,
  },
];

const DEPARTMENT = "Computer Science and Engineering";
const GROUP_MEMBER_CODES = ["TEST-2201", "TEST-2202", "TEST-2203"];

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Refusing to seed: this script resets data.");
  }
  const url = process.env.DATABASE_URL;
  const password = process.env.SEED_USER_PASSWORD;
  if (!url) throw new Error("DATABASE_URL is not set.");
  if (!password) throw new Error("SEED_USER_PASSWORD is not set.");

  const groupStudents = STUDENTS.filter((s) => GROUP_MEMBER_CODES.includes(s.studentCode));

  const people = [...STUDENTS, ...FACULTY];
  const hashes = new Map(
    await Promise.all(
      people.map(async (p) => [p.email, await bcrypt.hash(password, BCRYPT_COST)] as const),
    ),
  );
  const hashFor = (email: string) => hashes.get(email)!;

  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    await prisma.$transaction(async (tx) => {
      const policy = await readEligibilityPolicy(tx);
      if (!policy || groupStudents.length !== ACADEMIC_RULES.requiredGroupSize ||
          !groupStudents.every((student) => evaluateAcademicEligibility({ ...student, department: DEPARTMENT }, policy).status === "eligible")) {
        throw new Error("The current eligibility policy does not allow the demo group. Use a fresh demo database.");
      }
      await tx.application.deleteMany();
      await tx.teamInvitation.deleteMany();
      await tx.groupMember.deleteMany();
      await tx.thesisGroup.deleteMany();
      await tx.student.deleteMany();
      await tx.faculty.deleteMany();
      await tx.user.deleteMany();

      const studentIds = new Map<string, string>();
      for (const s of STUDENTS) {
        const user = await tx.user.create({
          data: {
            name: s.name,
            email: s.email,
            passwordHash: hashFor(s.email),
            role: UserRole.STUDENT,
            studentApprovedAt: new Date(),
            student: {
              create: {
                studentCode: s.studentCode,
                department: DEPARTMENT,
                completedCredits: s.completedCredits,
                cgpa: s.cgpa,
              },
            },
          },
          include: { student: true },
        });
        studentIds.set(s.studentCode, user.student!.id);
      }

      for (const f of FACULTY) {
        await tx.user.create({
          data: {
            name: f.name,
            email: f.email,
            passwordHash: hashFor(f.email),
            role: UserRole.FACULTY,
            faculty: {
              create: {
                employeeCode: f.employeeCode,
                designation: f.designation,
                department: DEPARTMENT,
                researchInterests: f.researchInterests,
                minCgpa: f.minCgpa,
                maxSupervisionCapacity: f.maxSupervisionCapacity,
              },
            },
          },
        });
      }

      await tx.thesisGroup.create({
        data: {
          name: "Team Meghna",
          status: GroupStatus.COMPLETE,
          members: {
            create: GROUP_MEMBER_CODES.map((code, index) => ({
              studentId: studentIds.get(code)!,
              role: index === 0 ? GroupMemberRole.LEADER : GroupMemberRole.MEMBER,
            })),
          },
        },
      });
    });
    console.log(`Seeded ${STUDENTS.length} students, ${FACULTY.length} faculty, 1 complete group.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
