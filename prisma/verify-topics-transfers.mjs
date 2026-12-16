import assert from "node:assert/strict";
import { fork } from "node:child_process";
import { once } from "node:events";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createTransferFixture } from "./transfer-test-fixture.mjs";

const script = fileURLToPath(import.meta.url);
const exampleTopic = { title: "Revised fictional research topic", description: "A fictional description of the revised study.",
  reason: "The fictional team agreed to narrow its scope.", confirmed: true };

async function worker(bundle, serialized) {
  const args = JSON.parse(serialized);
  const { prisma, reviseTopic, transferOperations } = await import(pathToFileURL(bundle).href);
  try {
    const go = once(process, "message"); process.send("ready"); await go;
    if (args.topic) await reviseTopic(...args.topic);
    else await transferOperations.execute(...args.execute);
    process.send({ ok: true });
  } catch (error) {
    process.send({ ok: false, code: error.code, message: error.message });
  } finally { await prisma.$disconnect(); process.disconnect(); }
}

async function compete(bundle, jobs) {
  const children = jobs.map(job => fork(script, ["--worker", bundle, JSON.stringify(job)], { stdio: ["ignore", "inherit", "inherit", "ipc"] }));
  const receive = child => Promise.race([
    once(child, "message").then(([value]) => value),
    once(child, "exit").then(([code]) => { throw new Error(`Worker exited before sending a result (${code}).`); }),
  ]);
  try {
    assert.deepEqual(await Promise.all(children.map(receive)), jobs.map(() => "ready"));
    const pending = Promise.all(children.map(receive));
    children.forEach(child => child.send("go"));
    const result = await pending;
    assert.equal(result.filter(row => row.ok).length, 1, JSON.stringify(result));
    assert.match(result.find(row => !row.ok).message, /changed|already resolved|locked|busy|timed out/i);
    return result;
  } finally { children.forEach(child => { if (child.connected) child.disconnect(); }); }
}

async function verify(baseline) {
  const f = await createTransferFixture(baseline);
  const { db, bundle, api, prisma, admin, farhana, kamal, rafi, sara, theses, student, participation, plan } = f;
  const { reviseTopic, transferOperations: operations } = api;
  const approved = (actor, change) => operations.decide(actor.userId, change.id, "APPROVED", "", true);
  const execute = change => operations.execute(admin.id, change.id, true);
  const create = (from, to, student, replacement) => plan(from, to, student, replacement)
    .then(body => operations.create(admin.id, body, "Fictional transfer for a better research fit."));
  const find = change => prisma.continuingMembershipChange.findUniqueOrThrow({ where: { id: change.id }, include: { decisions: true } });
  const rows = table => db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).all();
  const roster = thesisId => prisma.continuingThesisParticipant.findMany({ where: { thesisId, endedAt: null }, include: { membership: true } });
  const history = () => ({ proposals: rows("ThesisProposal"), snapshots: rows("ThesisProposalParticipant") });
  const original = history();
  try {
    const topicThesis = theses.get(2);
    for (const userId of [sara.userId, (await student(2)).userId]) {
      await assert.rejects(() => reviseTopic(userId, topicThesis.id, 0, exampleTopic), /current supervisor|unavailable/);
    }
    for (const change of [{ reason: " " }, { title: "abc" }, { description: "x".repeat(5001) }, { confirmed: false }]) {
      await assert.rejects(() => reviseTopic(kamal.userId, topicThesis.id, 0, { ...exampleTopic, ...change }));
    }
    await reviseTopic(kamal.userId, topicThesis.id, 0, exampleTopic);
    await assert.rejects(() => reviseTopic(kamal.userId, topicThesis.id, 0, exampleTopic), /topic changed/i);
    await compete(bundle, ["Fictional title version A", "Fictional title version B"].map(title => ({
      topic: [kamal.userId, topicThesis.id, 1, { ...exampleTopic, title }],
    })));
    assert.deepEqual((await prisma.thesisTopicRevision.findMany({ where: { thesisId: topicThesis.id }, orderBy: { revision: "asc" } }))
      .map(row => [row.revision, row.supervisorId]), [[1, kamal.id], [2, kamal.id]]);
    const ended = theses.get(16);
    await prisma.continuingThesis.update({ where: { id: ended.id }, data: { endedAt: new Date(), endReason: "COMPLETED" } });
    await assert.rejects(() => reviseTopic(farhana.userId, ended.id, 0, exampleTopic), /ongoing/);
    await prisma.continuingThesis.update({ where: { id: ended.id }, data: { endedAt: null, endReason: null } });
    assert.deepEqual(history(), original);
    console.log("PASS topic authorization, validation, ended thesis, append-only history and independent-process stale edits.");

    await assert.rejects(() => create(2, 4, 3), /no open member place/);
    await assert.rejects(() => create(2, 15, 3), /original academic period and research cell/);
    await assert.rejects(() => create(16, 14, 16), /retain at least one/);
    await assert.rejects(() => create(2, 14, 2), /replacement leader/);
    await assert.rejects(() => create(2, 14, 2, 14), /replacement leader/);
    const originalPeriod = await prisma.thesisProposal.findUniqueOrThrow({ where: { id: ended.proposalId }, select: { academicPeriodId: true } });
    const archived = await prisma.academicPeriod.findFirstOrThrow({ where: { status: "ARCHIVED" } });
    await prisma.$transaction([
      prisma.thesisProposal.update({ where: { id: ended.proposalId }, data: { academicPeriodId: archived.id } }),
      prisma.thesisGroup.update({ where: { id: ended.teamId }, data: { academicPeriodId: archived.id } }),
    ]);
    await assert.rejects(() => create(2, 16, 3), /original academic period and research cell/);
    await prisma.$transaction([
      prisma.thesisProposal.update({ where: { id: ended.proposalId }, data: { academicPeriodId: originalPeriod.academicPeriodId } }),
      prisma.thesisGroup.update({ where: { id: ended.teamId }, data: { academicPeriodId: originalPeriod.academicPeriodId } }),
      prisma.academicPeriod.update({ where: { id: originalPeriod.academicPeriodId }, data: { status: "ARCHIVED" } }),
    ]);
    const rejected = await create(2, 16, 3);
    await assert.rejects(() => create(2, 14, 3), /already has an open/);
    await assert.rejects(() => execute(rejected), /all required/i);
    await assert.rejects(() => approved(rafi, rejected), /required supervisor/);
    await assert.rejects(() => operations.decide(kamal.userId, rejected.id, "REJECTED", " ", true), /feedback/);
    await operations.decide(kamal.userId, rejected.id, "REJECTED", "Review the scope first.", true);
    assert.equal((await find(rejected)).status, "REJECTED");
    await assert.rejects(() => execute(rejected), /already resolved/);
    const cancelled = await create(2, 16, 3);
    await operations.cancel(admin.id, cancelled.id, "The team withdrew the request.");
    assert.equal((await find(cancelled)).cancellationReason, "The team withdrew the request.");
    await assert.rejects(() => approved(kamal, cancelled), /already resolved/);
    const changedSupervisor = await create(2, 16, 3);
    await prisma.continuingThesis.update({ where: { id: ended.id }, data: { supervisorId: rafi.id } });
    await assert.rejects(() => approved(kamal, changedSupervisor), /supervisor assignments changed/i);
    await operations.cancel(admin.id, changedSupervisor.id, "The destination supervisor changed.");
    await prisma.continuingThesis.update({ where: { id: ended.id }, data: { supervisorId: farhana.id } });
    console.log("PASS full, cross-period, cross-cell, solo and leadership boundaries; archived-period case, rejection and cancellation.");

    const leader = await create(2, 14, 2, 3);
    await approved(kamal, leader);
    await assert.rejects(() => approved(kamal, leader), /pending decision/);
    await assert.rejects(() => execute(leader), /all required/i);
    await reviseTopic(kamal.userId, topicThesis.id, 2, { ...exampleTopic, title: "Revised after the transfer proposal" });
    await approved(sara, leader);
    await assert.rejects(() => operations.execute(kamal.userId, leader.id, true), /unavailable/);
    // Fill both places through a test-only import that does not bump the managed revision.
    const receiving = theses.get(14);
    const extraStudent = await prisma.student.findUniqueOrThrow({ where: { studentCode: "TEST-2204" } });
    const fillerIds = [];
    await prisma.$transaction(async tx => {
      for (const person of [await student(8), extraStudent]) {
        const membership = await tx.groupMember.create({ data: { groupId: receiving.teamId, studentId: person.id } });
        await tx.continuingThesisParticipant.create({ data: {
          thesisId: receiving.id, studentId: person.id, membershipId: membership.id, startedAt: membership.joinedAt,
        } });
        fillerIds.push(membership.id);
      }
    });
    await assert.rejects(() => execute(leader), /no open member place/);
    assert.equal((await find(leader)).status, "PENDING");
    await prisma.$transaction([
      prisma.continuingThesisParticipant.deleteMany({ where: { membershipId: { in: fillerIds } } }),
      prisma.groupMember.deleteMany({ where: { id: { in: fillerIds } } }),
    ]);
    const invite = await prisma.teamInvitation.create({ data: {
      groupId: theses.get(14).teamId, inviterId: (await student(14)).id, recipientId: (await student(8)).id,
    } });
    const beforeTransfer = await participation(2);
    const capacityBefore = await api.supervisionWorkloads(prisma, [kamal.id, sara.id]);
    const exact = () => ["GroupMember", "ContinuingThesis", "ContinuingThesisParticipant", "ContinuingMembershipChange", "TeamInvitation"].map(rows);
    const beforeFault = exact();
    db.exec("CREATE TRIGGER k3_fail_destination BEFORE INSERT ON ContinuingThesisParticipant BEGIN SELECT RAISE(ABORT,'forced destination failure'); END");
    await assert.rejects(() => execute(leader));
    assert.deepEqual(exact(), beforeFault);
    db.exec("DROP TRIGGER k3_fail_destination");
    await compete(bundle, [1, 2].map(() => ({ execute: [admin.id, leader.id, true] })));
    const after = await participation(2);
    const left = await prisma.continuingThesisParticipant.findUniqueOrThrow({ where: { id: beforeTransfer.id }, include: { membership: true } });
    assert.equal(left.endReason, "TRANSFERRED");
    assert.equal(left.membership.status, "LEFT");
    assert.deepEqual(left.endedAt, after.startedAt);
    assert.equal(after.thesisId, theses.get(14).id);
    assert.equal(after.membership.role, "MEMBER");
    assert.equal((await participation(3)).membership.role, "LEADER");
    assert.equal((await participation(14)).membership.role, "LEADER");
    assert.equal(await prisma.groupMember.count({ where: { studentId: after.studentId, status: "ACTIVE" } }), 1);
    assert.equal(await prisma.continuingThesisParticipant.count({ where: { studentId: after.studentId, endedAt: null } }), 1);
    assert.equal((await find(leader)).resolvedById, admin.id);
    assert.equal((await prisma.teamInvitation.findUniqueOrThrow({ where: { id: invite.id } })).status, "CANCELLED");
    const capacityAfter = await api.supervisionWorkloads(prisma, [kamal.id, sara.id]);
    assert.deepEqual(capacityAfter, capacityBefore);
    console.log("PASS dual approvals, independent topic revision, complete late-insert rollback and competing execution of one case.");

    const shared = await create(4, 14, 5);
    const competing = await create(4, 14, 6);
    assert.deepEqual((await find(shared)).decisions.map(row => row.side), ["BOTH"]);
    await approved(sara, shared);
    await approved(sara, competing);
    const lastPlace = await compete(bundle, [shared, competing].map(change => ({ execute: [admin.id, change.id, true] })));
    assert.equal((await roster(theses.get(14).id)).length, 3);
    const stale = lastPlace[0].ok ? competing : shared;
    assert.equal((await api.getTransferCase(stale.id, { role: "ADMIN", id: admin.id })).displayStatus, "Stale");
    await assert.rejects(() => execute(stale), /stale case/);
    await operations.cancel(admin.id, stale.id, "The destination reached capacity.");
    assert.equal((await find(stale)).status, "CANCELLED");
    assert.equal((await find(stale)).decisions[0].status, "APPROVED");
    assert.deepEqual(history(), original);
    assert.equal(db.pragma("integrity_check", { simple: true }), "ok");
    assert.deepEqual(db.pragma("foreign_key_check"), []);
    console.log("PASS shared approval, final-place competition, stale history and original proposal privacy boundaries.");
  } finally { await prisma.$disconnect(); db.close(); }
}

if (process.argv[2] === "--worker") await worker(process.argv[3], process.argv[4]);
else await verify(process.argv[2]);
