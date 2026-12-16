import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chromeContext, formAction, freePort, wait } from "./verify-review-http.mjs";
import { createTransferFixture, transferDemoAdmin } from "./transfer-test-fixture.mjs";

const baseline = process.argv.find((arg, index) => index > 1 && !arg.startsWith("--"));
const f = await createTransferFixture(baseline);
const processes = [], sockets = [];
const adminCase = id => `/admin/theses/membership-changes/${id}`;
const facultyCase = id => `/faculty/supervision/transfers/${id}`;
const supervisorPage = id => `/faculty/supervision/${id}`;
const studentRoute = "/student/thesis";
const source = f.theses.get(2), destination = f.theses.get(14);
const plan = await f.plan(2, 14, 2, 3);
const forms = { participant: plan.sourceParticipationId, destination: destination.id, replacement: plan.replacementLeaderId,
  reason: "Private fictional transfer discussion." };
const topic = { title: "A new fictional research subject", description: "The team revised its research description.",
  reason: "Private fictional topic discussion.", confirm: "yes" };
const readCase = () => f.db.prepare("SELECT * FROM ContinuingMembershipChange").get();
const count = table => f.db.prepare(`SELECT count(*) FROM "${table}"`).pluck().get();

try {
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  processes.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
    { env: f.env, stdio: "ignore", windowsHide: true }));
  await wait(async () => (await fetch(base + "/login")).ok, "production login");
  const movingStudent = await f.student(2);
  const originalProposal = `/student/proposals/${source.proposalId}`;
  const receivingProposal = `/student/proposals/${destination.proposalId}`;
  const prepare = `/admin/theses/${source.id}`;

  if (process.argv.includes("--browser")) {
    const admin = await chromeContext(base, "k3-admin", processes, sockets);
    const sourceSupervisor = await chromeContext(base, "k3-source", processes, sockets);
    const destinationSupervisor = await chromeContext(base, "k3-receiving", processes, sockets);
    const student = await chromeContext(base, "k3-student", processes, sockets);
    const login = async (browser, email, path) => {
      await browser.go("/login");
      await browser.fields({ email, password: f.password });
      await browser.click("Sign in");
      await browser.at(path);
    };
    await login(admin, transferDemoAdmin, "/admin/dashboard");
    await login(sourceSupervisor, "kamal.uddin@gub-thesis.test", "/faculty/dashboard");
    await login(destinationSupervisor, "sara.noor@gub-thesis.test", "/faculty/dashboard");
    await login(student, "proposal2@gub-thesis.test", "/student/dashboard");
    await sourceSupervisor.go(supervisorPage(source.id));
    await sourceSupervisor.viewport(390);
    await sourceSupervisor.fields({ ...topic, confirm: true });
    await sourceSupervisor.click("Save topic revision");
    await sourceSupervisor.see(topic.title);
    await student.go(studentRoute);
    await student.viewport(390);
    await student.see(topic.title);
    await admin.go(prepare);
    await admin.viewport(1280);
    await admin.fields({ participant: forms.participant, destination: forms.destination });
    await admin.fields({ replacement: forms.replacement, reason: forms.reason });
    await admin.click("Submit for supervisor approval");
    const id = (await wait(readCase, "transfer case persisted")).id;
    await admin.at(adminCase(id));
    await sourceSupervisor.go(facultyCase(id));
    await sourceSupervisor.clickFormWithCheckbox("Record approval");
    await wait(() => f.db.prepare("SELECT count(*) FROM ContinuingTransferDecision WHERE status='APPROVED'").pluck().get() === 1, "source approval");
    await destinationSupervisor.go(facultyCase(id));
    await destinationSupervisor.viewport(1280);
    await destinationSupervisor.clickFormWithCheckbox("Record approval");
    await wait(() => f.db.prepare("SELECT count(*) FROM ContinuingTransferDecision WHERE status='APPROVED'").pluck().get() === 2, "both approvals");
    assert.equal(readCase().status, "PENDING");
    await admin.go(adminCase(id));
    await admin.clickFormWithCheckbox("Execute transfer");
    await admin.see("Executed");
    await student.go(studentRoute);
    await student.see("Demo Review Team 14");
    await student.see("Dr. Sara Noor");
    await student.go(originalProposal);
    await student.see("Approved");
    await student.go(receivingProposal);
    await student.see("404");
    console.log("PASS Chrome at 390px and 1280px: topic revision, leader transfer submission, two approvals, Administrator execution and student history.");
  } else {
    const mint = userId => {
      const token = randomBytes(32).toString("base64url");
      f.db.prepare("INSERT INTO Session(id,tokenHash,userId,expiresAt) VALUES(?,?,?,?)")
        .run(randomUUID(), createHash("sha256").update(token).digest("hex"), userId, new Date(Date.now() + 3600000).toISOString());
      return "__Host-gub_session=" + token;
    };
    const admin = mint(f.admin.id), kamal = mint(f.kamal.userId), sara = mint(f.sara.userId),
      unrelatedHead = mint(f.rafi.userId), learner = mint(movingStudent.userId);
    const request = (path, cookie, body) => fetch(base + path, {
      method: body ? "POST" : "GET", body, redirect: "manual", headers: cookie ? { cookie } : {},
    });
    const page = async (path, cookie) => (await request(path, cookie)).text();
    const post = async (path, cookie, action, data) => {
      const form = new FormData();
      for (const [key, value] of [...action, ...Object.entries(data)]) form.append(key, value);
      const response = await request(path, cookie, form);
      assert.ok(response.status < 500);
      return response.text();
    };
    const supervised = supervisorPage(source.id);
    const edit = formAction(await page(supervised, kamal), 'name="title"');
    for (const cookie of [undefined, learner, unrelatedHead, admin]) await post(supervised, cookie, edit, topic);
    assert.equal(count("ThesisTopicRevision"), 0);
    await post(supervised, kamal, edit, topic);
    assert.equal(count("ThesisTopicRevision"), 1);
    assert.match(await page(studentRoute, learner), /A new fictional research subject/);
    assert.doesNotMatch(await page(studentRoute, learner), /Private fictional topic discussion|proposal3@gub-thesis.test|12025550103/);
    console.log("PASS direct topic action authorization and student response privacy.");

    const create = formAction(await page(prepare, admin), 'name="participant"');
    for (const cookie of [undefined, learner, kamal, unrelatedHead]) await post(prepare, cookie, create, forms);
    assert.equal(count("ContinuingMembershipChange"), 0);
    await post(prepare, admin, create, forms);
    const { id } = readCase();
    const faculty = facultyCase(id), forAdmin = adminCase(id);
    const decision = formAction(await page(faculty, kamal), 'value="APPROVED"');
    for (const cookie of [undefined, learner, unrelatedHead, admin]) {
      assert.doesNotMatch(await page(faculty, cookie), /Private fictional transfer discussion/);
      await post(faculty, cookie, decision, { decision: "APPROVED", confirm: "yes" });
    }
    assert.equal(f.db.prepare("SELECT count(*) FROM ContinuingTransferDecision WHERE status='APPROVED'").pluck().get(), 0);
    for (const cookie of [undefined, learner, unrelatedHead, kamal, sara]) {
      assert.doesNotMatch(await page(forAdmin, cookie), /Private fictional transfer discussion/);
    }
    assert.doesNotMatch(await page(faculty, kamal), /proposal[23]@gub-thesis.test|1202555010[23]|"cgpa"|"completedCredits"/);
    await post(faculty, kamal, decision, { decision: "APPROVED", confirm: "yes" });
    assert.doesNotMatch(await page(forAdmin, admin), /Execute approved transfer/);
    await post(faculty, sara, formAction(await page(faculty, sara), 'value="APPROVED"'), { decision: "APPROVED", confirm: "yes" });
    assert.equal(readCase().status, "PENDING");
    const execute = formAction(await page(forAdmin, admin), 'value="execute"');
    for (const cookie of [undefined, learner, kamal, sara]) {
      await post(forAdmin, cookie, execute, { intent: "execute", confirm: "yes" });
    }
    assert.equal(readCase().status, "PENDING");
    await post(forAdmin, admin, execute, { intent: "execute", confirm: "yes" });
    assert.equal(readCase().status, "EXECUTED");
    const current = await page(studentRoute, learner);
    assert.match(current, /Demo Review Team 14/);
    assert.match(current, /Your completed transfers/);
    assert.doesNotMatch(current, /A new fictional research subject|Private fictional transfer discussion|proposal14@gub-thesis.test/);
    assert.match(await page(originalProposal, learner), /Demo review proposal 2/);
    assert.doesNotMatch(await page(receivingProposal, learner), /A fictional problem for academic review/);
    const sharedPlan = await f.plan(4, 14, 5);
    const sharedPath = `/admin/theses/${sharedPlan.sourceThesisId}`;
    await post(sharedPath, admin, formAction(await page(sharedPath, admin), 'name="participant"'), {
      participant: sharedPlan.sourceParticipationId, destination: destination.id, reason: "Fictional same-supervisor transfer.",
    });
    assert.equal(count("ContinuingMembershipChange"), 2);
    const sharedCase = f.db.prepare("SELECT id FROM ContinuingMembershipChange WHERE sourceParticipationId=?").pluck().get(sharedPlan.sourceParticipationId);
    assert.deepEqual(f.db.prepare("SELECT side FROM ContinuingTransferDecision WHERE changeId=?").pluck().all(sharedCase), ["BOTH"]);
    await f.api.transferOperations.cancel(f.admin.id, sharedCase, "Fictional cancellation before leadership changed.");
    const departingLeader = await f.participation(4);
    const replacementLeader = await f.participation(5);
    await f.api.recordThesisWithdrawal(f.admin.id, {
      thesisId: departingLeader.thesisId, participationId: departingLeader.id, revision: 0,
    }, { reason: "Fictional withdrawal with an approved replacement.", consulted: true, confirmed: true,
      confirmEnding: false, replacementLeaderId: replacementLeader.membershipId });
    assert.equal((await f.participation(5)).membership.role, "LEADER");
    const historical = await page(adminCase(sharedCase), admin);
    assert.match(historical, /Fictional cancellation before leadership changed/);
    assert.doesNotMatch(historical, /Source role/);
    console.log("PASS protected case reads and direct actions, explicit Administrator execution and transferred-student privacy.");
    console.log("PASS a later leadership change leaves the historical transfer plan accurate.");
  }
} finally {
  sockets.forEach(socket => socket.close());
  processes.forEach(child => child.kill());
  await f.prisma.$disconnect();
  f.db.close();
}
