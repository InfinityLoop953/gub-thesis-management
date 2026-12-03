import "dotenv/config";

import { emitKeypressEvents, type Key } from "node:readline";
import { createInterface as createPrompt } from "node:readline/promises";
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import bcrypt from "bcryptjs";
import { Prisma, PrismaClient } from "../src/generated/prisma/client";

const { stdin, stdout } = process;
class SetupError extends Error {}

function readPassword(label: string): Promise<string> {
  emitKeypressEvents(stdin);
  const wasRaw = stdin.isRaw;
  const characters: string[] = [];
  stdout.write(label);
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    function finish(cancelled: boolean) {
      stdin.off("keypress", onKeypress);
      stdin.off("end", onEnd);
      stdin.setRawMode(wasRaw);
      stdin.pause();
      stdout.write("\n");
      if (cancelled) reject(new SetupError("Administrator setup cancelled."));
      else resolve(characters.join(""));
    }

    function onEnd() {
      finish(true);
    }

    function onKeypress(value: string | undefined, key: Key) {
      if (key.ctrl && (key.name === "c" || key.name === "d")) return finish(true);
      if (key.name === "return" || key.name === "enter") return finish(false);
      if (key.name === "backspace") {
        if (characters.pop() !== undefined) stdout.write("\b \b");
        return;
      }
      if (value && !key.ctrl && !key.meta && [...value].every((character) => {
        const code = character.codePointAt(0)!;
        return code >= 32 && code !== 127;
      })) {
        characters.push(...value);
        stdout.write("*".repeat([...value].length));
      }
    }

    stdin.on("keypress", onKeypress);
    stdin.once("end", onEnd);
  });
}

async function existingAdministrator(prisma: PrismaClient, email: string) {
  const accounts = await prisma.$queryRaw<{ email: string; role: string }[]>`
    SELECT email, role FROM "User" WHERE lower(trim(email)) = ${email}
  `;
  if (!accounts.length) return false;
  if (accounts.length === 1 && accounts[0].role === "ADMIN" && accounts[0].email === email) {
    console.log("Administrator already exists. Account unchanged.");
    return true;
  }
  throw new SetupError("That email conflicts with an existing account. No changes were made.");
}

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new SetupError("DATABASE_URL is required.");
  if (!stdin.isTTY || !stdout.isTTY) throw new SetupError("Run this command in an interactive terminal.");

  const prisma = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  try {
    const prompt = createPrompt({ input: stdin, output: stdout });
    let email: string;
    let name: string;
    try {
      email = (await prompt.question("Administrator email: ")).trim().toLowerCase();
      if (email.length > 254 || !/^[!-~]+@[a-z0-9.-]+\.[a-z0-9-]+$/i.test(email) || email.split("@").length !== 2) {
        throw new SetupError("Enter a valid email address.");
      }
      if (await existingAdministrator(prisma, email)) return;
      name = (await prompt.question("Administrator name: ")).trim();
      if (!name || name.length > 120) throw new SetupError("Enter a name of up to 120 characters.");
    } finally {
      prompt.close();
    }

    const password = await readPassword("Password: ");
    if ([...password].length < 12 || Buffer.byteLength(password) > 72) {
      throw new SetupError("Use at least 12 characters and no more than 72 UTF-8 bytes.");
    }
    if (password !== await readPassword("Confirm password: ")) {
      throw new SetupError("Passwords do not match.");
    }
    const passwordHash = await bcrypt.hash(password, 12);
    try {
      await prisma.user.create({ data: { email, name, passwordHash, role: "ADMIN" } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        if (await existingAdministrator(prisma, email)) return;
      }
      throw error;
    }
    console.log("Administrator account created.");
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  const message = error instanceof SetupError
    ? error.message
    : "Administrator setup failed. Check the database and migration status.";
  console.error(message);
  process.exitCode = 1;
});
