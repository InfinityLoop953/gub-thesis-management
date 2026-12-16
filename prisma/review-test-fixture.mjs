import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { build } from "esbuild";

export async function createReviewFixture(baseline, password = randomBytes(24).toString("hex")) {
  const tag = randomUUID();
  const target = `prisma/i-owner-${tag}.db`;
  assert.ok([...password].length >= 12 && Buffer.byteLength(password, "utf8") <= 72, "Use a disposable password between 12 characters and 72 UTF-8 bytes.");
  assert.ok(!existsSync(target));
  const source = new Database(baseline, { readonly: true, fileMustExist: true });
  try { await source.backup(target); } finally { source.close(); }
  const db = new Database(target, { fileMustExist: true });
  try {
    assert.equal(db.prepare("SELECT count(*) FROM User").pluck().get(), 6);
    db.prepare("UPDATE User SET passwordHash=?").run(await bcrypt.hash(password, 12));
    const env = { ...process.env, DATABASE_URL: `file:./${target}`, SEED_USER_PASSWORD: password };
    for (const script of ["setup-proposal-demo", "setup-review-demo"]) {
      const result = spawnSync(process.execPath, [`prisma/${script}.mjs`], { env, encoding: "utf8" });
      assert.equal(result.status, 0, result.stderr);
    }
    db.pragma("foreign_keys = ON");
    return { db, target, tag, password, env: { ...process.env, DATABASE_URL: env.DATABASE_URL } };
  } catch (error) { db.close(); throw error; }
}

export async function buildReviewTest(tag) {
  mkdirSync("out", { recursive: true });
  const outfile = resolve(`out/j2-test-${tag}.mjs`);
  await build({
    stdin: { resolveDir: process.cwd(), contents: `
      export { prisma } from './src/lib/prisma';
      export { reviewOperations } from './src/lib/review/operations';
      export { listReviewCells, getReviewDetail, listSupervision } from './src/lib/review/queries';
      export { supervisionWorkloads } from './src/lib/review/workload';
      export { proposalOperations } from './src/lib/proposals/operations';
      export { getProposal } from './src/lib/proposals/queries';
      export { getCurrentStudentThesis, getSupervisedThesis } from './src/lib/continuing-theses/queries';
      export { submitSupervisorApplication } from './src/lib/applications/submit';
      export { teamOperations } from './src/lib/student-teams/operations';
      export { reviseTopic } from './src/lib/continuing-theses/topics';
      export { transferOperations } from './src/lib/continuing-theses/transfers';
      export { reassignmentOperations } from './src/lib/continuing-theses/reassignment';
      export { recordThesisWithdrawal, clearWithdrawalRestriction } from './src/lib/continuing-theses/withdrawal';
      export { getOwnWithdrawalHistory, getReassignment } from './src/lib/continuing-theses/intervention-queries';
      export { hasWithdrawalRestriction } from './src/lib/withdrawal-restrictions';
      export { getTransferCase } from './src/lib/continuing-theses/transfer-queries';
      export { facultyRulesSelect, toFacultyRules } from './src/lib/applications/applicant';
    ` }, outfile, format: "esm", platform: "node", bundle: true, packages: "external",
    plugins: [{ name: "test-server-boundary", setup(builder) {
      builder.onResolve({ filter: /^(server-only|next\/(navigation|headers|server))$/ }, args => ({ path: args.path, namespace: "stub" }));
      builder.onLoad({ filter: /.*/, namespace: "stub" }, args => ({
        contents: {
          "server-only": "",
          "next/navigation": "export function redirect() { throw Error('Unexpected route redirect in backend verifier') }",
          "next/headers": "export function cookies() { throw Error('Use HTTP verification for session checks') }",
          "next/server": "export async function connection() {}",
        }[args.path],
      }));
    } }],
  });
  return outfile;
}
