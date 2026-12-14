import "dotenv/config";

import { realpathSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";
import { MAX_PASSWORD_BYTES, normalizeEmail } from "../src/config/auth";
import { institutionalFields, OrganizationError } from "../src/lib/research-cells/validation";
import { readPassword, SetupError } from "./interactive-password";

async function main() {
  const { stdin, stdout } = process;
  if (!stdin.isTTY || !stdout.isTTY) throw new SetupError("Run this command in an interactive terminal.");
  const url = process.env.DATABASE_URL;
  if (!url?.startsWith("file:") || !url.slice(5) || /[?#%\r\n]/.test(url)) {
    throw new SetupError("DATABASE_URL must identify an existing local SQLite file.");
  }
  const path = realpathSync(resolve(url.slice(5)));
  if (!statSync(path).isFile()) throw new SetupError("The database target must be a file.");
  console.log(`Faculty provisioning target: ${path}`);
  const prompt = createInterface({ input: stdin, output: stdout });
  let email: string;
  let fields: ReturnType<typeof institutionalFields>;
  try {
    if ((await prompt.question("Enter CREATE to authorize this target: ")).trim() !== "CREATE") {
      throw new SetupError("Faculty provisioning cancelled.");
    }
    email = normalizeEmail(await prompt.question("Faculty login email: "));
    if (email.length > 254 || !/^[^\s@]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(email)) {
      throw new SetupError("Enter a valid email address.");
    }
    const form = new FormData();
    form.set("name", await prompt.question("Faculty name: "));
    form.set("employeeCode", await prompt.question("Employee code: "));
    form.set("designation", await prompt.question("Designation: "));
    form.set("department", await prompt.question("Department: "));
    form.set("selectionMethod", (await prompt.question("Legacy selection method (PROPOSAL_REVIEW, INTERVIEW, MINIMUM_CGPA) [PROPOSAL_REVIEW]: ")).trim() || "PROPOSAL_REVIEW");
    form.set("minCgpa", form.get("selectionMethod") === "MINIMUM_CGPA" ? await prompt.question("Legacy minimum CGPA: ") : "0");
    form.set("maxSupervisionCapacity", await prompt.question("Legacy team capacity: "));
    form.set("revisedTeamLimit", "");
    fields = institutionalFields(form);
  } finally {
    prompt.close();
  }
  const password = await readPassword("Password: ");
  if ([...password].length < 12 || Buffer.byteLength(password) > MAX_PASSWORD_BYTES) {
    throw new SetupError("Use at least 12 characters and no more than 72 UTF-8 bytes.");
  }
  if (password !== await readPassword("Confirm password: ")) throw new SetupError("Passwords do not match.");
  const passwordHash = await bcrypt.hash(password, 12);
  const { name, ...profile } = fields;
  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: `file:${path.replaceAll("\\", "/")}` }) });
  try {
    await prisma.$transaction(async tx => {
      const accounts = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "User" WHERE lower(trim(email)) = ${email}`;
      const faculty = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM Faculty WHERE upper(trim(employeeCode)) = ${profile.employeeCode}`;
      if (accounts.length || faculty.length) throw new SetupError("That email or employee code is already in use.");
      await tx.user.create({
        data: { email, name, passwordHash, role: "FACULTY", faculty: { create: { ...profile, researchInterests: [] } } },
      });
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new SetupError("That email or employee code is already in use.");
    }
    throw error;
  } finally {
    await prisma.$disconnect();
  }
  console.log("Faculty account created.");
}

main().catch((error: unknown) => {
  console.error(error instanceof SetupError || error instanceof OrganizationError
    ? error.message : "Faculty setup failed. Check the database and migration status.");
  process.exitCode = 1;
});
