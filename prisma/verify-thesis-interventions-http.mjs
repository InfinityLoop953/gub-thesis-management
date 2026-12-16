import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomUUID, randomBytes } from "node:crypto";
import { createTransferFixture, transferDemoAdmin } from "./transfer-test-fixture.mjs";
import { chromeContext, formAction, freePort, wait } from "./verify-review-http.mjs";

const baseline = process.argv.find((arg, index) => index > 1 && !arg.startsWith("--")) ?? "prisma/k4-fresh.db";
const f = await createTransferFixture(baseline);
const { prisma, api, db, admin, farhana, kamal, sara, rafi } = f;
const processes = [], sockets = [];
const thesis = f.theses.get(2);
const adminThesis = `/admin/theses/${thesis.id}`;
const adminCase = id => `/admin/theses/reassignments/${id}`;
const headCase = id => `/faculty/review/reassignments/${id}`;
const supervision = `/faculty/supervision/${thesis.id}`;
const studentPage = "/student/thesis";
const interventions = "/admin/theses/withdrawal-interventions";
const secretReason = "Fictional confidential reassignment reason.";
const feedback = "Fictional private academic explanation.";
const withdrawalReason = "Fictional individual withdrawal from Demo Proposal Pair.";
const clearanceReason = "Fictional clearance after reviewing the second withdrawal.";
const readCase = () => db.prepare("SELECT * FROM SupervisorReassignmentCase WHERE thesisId=?").get(thesis.id);

async function seedClearanceCase() {
  const mover = await f.student(6);
  const active = await f.participation(6);
  const initial = await prisma.continuingThesis.findUniqueOrThrow({ where: { id: active.thesisId } });
  const fields = { reason: "Fictional previous withdrawal.", consulted: true, confirmed: true, replacementLeaderId: null };
  await api.recordThesisWithdrawal(admin.id, { thesisId: initial.id, participationId: active.id, revision: initial.managementRevision },
    { ...fields, confirmEnding: false });
  const period = await prisma.academicPeriod.findFirstOrThrow({ where: { status: "CURRENT" } });
  assert.ok((await api.teamOperations.createTeam(mover.userId, period.id)).ok);
  const preview = await api.proposalOperations.preview(mover.userId);
  const { researchCellId } = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: thesis.proposalId } });
  const proposal = await api.proposalOperations.submit(mover.userId, preview.revision, {
    title: "Fictional later thesis", problemStatement: "Fictional question.", motivation: "Fictional reason.",
    preferredFacultyId: sara.id, researchCellId,
  });
  const target = { cellId: researchCellId, proposalId: proposal.id, revision: 0 };
  await api.reviewOperations.start(farhana.userId, target);
  await api.reviewOperations.approve(farhana.userId, { ...target, revision: 1 }, {
    supervisorId: sara.id, confirmed: true, consultation: true, archivedAcknowledged: false,
    feedback: "", alternativeReason: "", alternativeAgreed: false, selfConsultation: false,
  });
  const now = await f.participation(6);
  await api.recordThesisWithdrawal(admin.id, { thesisId: now.thesisId, participationId: now.id, revision: 0 },
    { ...fields, confirmEnding: true });
  assert.equal((await api.getOwnWithdrawalHistory(mover.userId)).hold, true);
  return mover;
}

try {
  const restricted = await seedClearanceCase();
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  processes.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env: f.env, stdio: "ignore", windowsHide: true }));
  await wait(async () => (await fetch(base + "/login")).ok, "production login");
  const leader = await f.student(2);
  const originalProposal = `/student/proposals/${thesis.proposalId}`;
  const membership = await f.participation(2);
  const replacement = (await f.participation(3)).membershipId;

  if (process.argv.includes("--browser")) {
    const administrator = await chromeContext(base, "k4-admin", processes, sockets);
    const head = await chromeContext(base, "k4-head", processes, sockets);
    const newSupervisor = await chromeContext(base, "k4-supervisor", processes, sockets);
    const student = await chromeContext(base, "k4-student", processes, sockets);
    const login = async (browser, email, path) => {
      await browser.go("/login"); await browser.fields({ email, password: f.password });
      await browser.click("Sign in"); await browser.at(path);
    };
    await login(administrator, transferDemoAdmin, "/admin/dashboard");
    await login(head, "farhana.islam@gub-thesis.test", "/faculty/dashboard");
    await login(newSupervisor, "sara.noor@gub-thesis.test", "/faculty/dashboard");
    await login(student, "proposal2@gub-thesis.test", "/student/dashboard");
    await administrator.go(adminThesis);
    await administrator.viewport(1280);
    await administrator.fields({ reason: secretReason }, "Open reassignment case");
    await administrator.click("Open reassignment case");
    const id = (await wait(readCase, "reassignment persisted")).id;
    await administrator.at(adminCase(id));
    await head.go(headCase(id));
    await head.viewport(390);
    await head.fields({ replacement: sara.id, explanation: feedback, consultation: true, confirm: true }, "Approve and reassign");
    await head.click("Approve and reassign");
    await head.see("Executed");
    await newSupervisor.go(supervision);
    await newSupervisor.viewport(1280);
    await newSupervisor.see("Demo Proposal Student 2");
    await student.go(studentPage);
    await student.viewport(390);
    await student.see("Dr. Sara Noor");
    await administrator.go(adminThesis);
    await administrator.fields({ participant: membership.id }, "Record individual withdrawal");
    await administrator.fields({ replacement, reason: withdrawalReason, consultation: true, confirm: true }, "Record individual withdrawal");
    await administrator.click("Record individual withdrawal");
    await wait(() => db.prepare("SELECT 1 FROM ContinuingThesisWithdrawal WHERE participationId=?").get(membership.id), "withdrawal persisted");
    await student.go(studentPage);
    await student.see("No current continuing thesis");
    await student.see(withdrawalReason);
    await student.go(originalProposal);
    await student.see("Initially allocated supervisor");
    await administrator.go(interventions);
    await administrator.see("PROPOSAL-6");
    await administrator.fields({ reason: clearanceReason }, "Record clearance");
    await administrator.click("Record clearance");
    await wait(() => db.prepare("SELECT id FROM WithdrawalClearance WHERE studentId=?").get(restricted.id), "clearance persisted");
    console.log("PASS Chrome at 390px and 1280px: Head reassignment, new supervision access, leader withdrawal, original proposal and Administrator clearance.");
  } else {
    const mint = userId => {
      const token = randomBytes(32).toString("base64url");
      db.prepare("INSERT INTO Session(id,tokenHash,userId,expiresAt) VALUES(?,?,?,?)")
        .run(randomUUID(), createHash("sha256").update(token).digest("hex"), userId, new Date(Date.now() + 3600000).toISOString());
      return "__Host-gub_session=" + token;
    };
    const administrator = mint(admin.id), head = mint(farhana.userId), former = mint(kamal.userId),
      current = mint(sara.userId), cross = mint(rafi.userId), participant = mint(leader.userId), held = mint(restricted.userId);
    const request = (route, cookie, body) => fetch(base + route, {
      method: body ? "POST" : "GET", headers: cookie ? { cookie } : {}, redirect: "manual", body,
    });
    const page = async (route, cookie) => (await request(route, cookie)).text();
    const post = async (route, cookie, metadata, fields) => {
      const form = new FormData();
      for (const [name, value] of [...metadata, ...Object.entries(fields)]) form.append(name, value);
      const result = await request(route, cookie, form);
      assert.ok(result.status < 500);
      return result.text();
    };
    const metadata = formAction(await page(adminThesis, administrator), "Open reassignment case");
    for (const cookie of [undefined, cross, former, participant]) await post(adminThesis, cookie, metadata, { reason: secretReason });
    assert.equal(readCase(), undefined);
    await post(adminThesis, administrator, metadata, { reason: secretReason });
    const { id } = readCase();
    const decide = formAction(await page(headCase(id), head), 'value="APPROVE"');
    const approval = { decision: "APPROVE", replacement: sara.id, explanation: feedback, consultation: "yes", confirm: "yes" };
    for (const cookie of [undefined, administrator, former, cross, participant]) {
      assert.doesNotMatch(await page(headCase(id), cookie), /Fictional confidential reassignment reason/);
      await post(headCase(id), cookie, decide, approval);
      assert.equal(readCase().status, "PENDING");
    }
    assert.match(await page(supervision, former), /Demo Proposal Student 2/);
    await post(headCase(id), head, decide, approval);
    assert.equal(readCase().status, "EXECUTED");
    assert.doesNotMatch(await page(supervision, former), /Demo Proposal Student 2|A fictional problem for academic review/);
    assert.match(await page(supervision, current), /Demo Proposal Student 2/);
    const student = await page(studentPage, participant);
    assert.match(student, /Dr. Sara Noor/);
    assert.doesNotMatch(student, /Fictional private academic explanation|Fictional confidential reassignment reason|proposal3@gub-thesis.test/);
    assert.match(await page(originalProposal, participant), /Dr. Kamal Uddin/);
    console.log("PASS protected reassignment reads and direct actions, current-session access revocation and student response privacy.");

    const withdraw = formAction(await page(adminThesis, administrator), "Record individual withdrawal");
    const fields = { participant: membership.id, reason: withdrawalReason, replacement, consultation: "yes", confirm: "yes" };
    for (const cookie of [undefined, head, current, participant]) await post(adminThesis, cookie, withdraw, fields);
    assert.equal(db.prepare("SELECT 1 FROM ContinuingThesisWithdrawal WHERE participationId=?").get(membership.id), undefined);
    await post(adminThesis, administrator, withdraw, fields);
    assert.ok(db.prepare("SELECT 1 FROM ContinuingThesisWithdrawal WHERE participationId=?").get(membership.id));
    const after = await page(studentPage, participant);
    assert.match(after, /No current continuing thesis/);
    assert.match(after, /Fictional individual withdrawal/);
    assert.doesNotMatch(after, /A fictional problem for academic review/);
    const hold = await page(studentPage, held);
    assert.match(hold, /Administrator clearance required/);
    assert.doesNotMatch(hold, /Fictional individual withdrawal from Demo Proposal Pair/);
    const clearance = formAction(await page(interventions, administrator), "Record clearance");
    for (const cookie of [undefined, current, held]) await post(interventions, cookie, clearance, { reason: clearanceReason });
    assert.equal(db.prepare("SELECT count(*) FROM WithdrawalClearance").pluck().get(), 0);
    await post(interventions, administrator, clearance, { reason: clearanceReason });
    await post(interventions, administrator, clearance, { reason: clearanceReason });
    assert.equal(db.prepare("SELECT count(*) FROM WithdrawalClearance").pluck().get(), 1);
    assert.doesNotMatch(await page(studentPage, held), /Administrator clearance required/);
    assert.match(await page(studentPage, held), /Fictional clearance after reviewing the second withdrawal/);
    console.log("PASS direct withdrawal and clearance authorization, duplicate clearance rejection and personal history privacy.");
  }
} finally {
  sockets.forEach(socket => socket.close());
  processes.forEach(child => child.kill());
  await prisma.$disconnect();
  db.close();
}
