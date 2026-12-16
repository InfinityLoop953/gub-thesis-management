import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createReviewFixture } from "./review-test-fixture.mjs";
import net from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const browser = process.argv.includes("--browser");
const baseline = process.argv.find((arg, index) => index > 1 && !arg.startsWith("--")) ?? "prisma/k2-final-fresh.db";
const tag = randomUUID();
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function wait(lookup, name) {
  for (let tries = 0; tries < 140; tries++) {
    try {
      const value = await lookup();
      if (value) return value;
    } catch { /* The server or browser can still be starting. */ }
    await delay(150);
  }
  throw new Error(`Timed out waiting for ${name}`);
}

async function run() {
  const { db, env, password } = await createReviewFixture(baseline);
  const processes = [], sockets = [];
  try {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    processes.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
      { env, stdio: "ignore", windowsHide: true }));
    await wait(async () => (await fetch(base + "/login")).ok, "production login");
    const proposal = n => db.prepare("SELECT * FROM ThesisProposal WHERE title=?").get(`Demo review proposal ${n}`);
    const detail = n => `/faculty/review/${proposal(n).researchCellId}/${proposal(n).id}`;
    const studentDetail = n => `/student/proposals/${proposal(n).id}`;
    const get = (url, cookie) => fetch(base + url, { headers: cookie ? { cookie } : {}, redirect: "manual" });
    const page = async (url, cookie) => (await get(url, cookie)).text();
    const faculty = email => db.prepare("SELECT f.id,u.id userId FROM Faculty f JOIN User u ON u.id=f.userId WHERE u.email=?").get(`${email}@gub-thesis.test`);
    const student = n => db.prepare("SELECT id FROM User WHERE email=?").pluck().get(`proposal${n}@gub-thesis.test`);
    const farhana = faculty("farhana.islam"), kamal = faculty("kamal.uddin"), sara = faculty("sara.noor");

    if (browser) {
      const head = await chromeContext(base, "head", processes, sockets);
      const learner = await chromeContext(base, "student", processes, sockets);
      const login = async (context, email, destination) => {
        await context.go("/login"); await context.fields({ email, password }); await context.click("Sign in"); await context.at(destination);
      };
      await Promise.all([
        login(head, "farhana.islam@gub-thesis.test", "/faculty/dashboard"),
        login(learner, "proposal12@gub-thesis.test", "/student/dashboard"),
      ]);
      await head.go(detail(12));
      await head.viewport(390);
      await head.see("Submitted");
      assert.equal(proposal(12).status, "SUBMITTED");
      await head.click("Start review");
      await head.see("Review rejection");
      await head.click("Review rejection");
      await head.click("Cancel confirmation");
      assert.equal(proposal(12).status, "UNDER_REVIEW");
      await head.click("Review rejection");
      await head.fields({ feedback: "Explain the revised method.", consultation: true, confirm: true });
      await head.click("Confirm rejection");
      await wait(() => proposal(12).status === "REJECTED", "rejection recorded");
      await learner.go(studentDetail(12));
      await learner.see("Explain the revised method.");
      await learner.see("Reuse text for a new attempt");
      await learner.go(studentDetail(12).replace(/\/[^/]+$/, "/new") + "?reuse=" + proposal(12).id, "/student/proposals/new");
      await learner.see("Review submission");
      assert.equal(await learner.evaluate("document.querySelector('[name=title]').value"), "Demo review proposal 12");
      await learner.fields({ researchCellId: proposal(12).researchCellId, preferredFacultyId: farhana.id, title: "Demo review proposal 12 second attempt" });
      await learner.click("Review submission");
      await learner.fields({ confirm: true });
      await learner.click("Submit proposal");
      await wait(() => db.prepare("SELECT id FROM ThesisProposal WHERE title=?").get("Demo review proposal 12 second attempt"), "reapplication persisted");
      await head.go(detail(2));
      await head.viewport(1280);
      await head.click("Start review");
      await head.click("Review approval");
      await head.fields({ consultation: true, confirm: true });
      await head.click("Confirm approval");
      await wait(() => proposal(2).status === "APPROVED", "approval recorded");
      await head.see("Initially allocated supervisor");
      const participant = await chromeContext(base, "participant", processes, sockets);
      await login(participant, "proposal3@gub-thesis.test", "/student/dashboard");
      await participant.go(studentDetail(2));
      await participant.see("Initially allocated supervisor");
      await participant.see("Dr. Kamal Uddin");
      await participant.go("/student/thesis");
      await participant.viewport(390);
      await participant.see("Current supervisor");
      await participant.see("Dr. Kamal Uddin");
      console.log("PASS Chrome review workflow and current thesis at 390px and 1280px: decision, reapplication, allocation and student outcome.");
      return;
    }

    const mint = id => {
      const token = randomBytes(32).toString("base64url");
      db.prepare("INSERT INTO Session(id,tokenHash,userId,expiresAt) VALUES(?,?,?,?)")
        .run(randomUUID(), createHash("sha256").update(token).digest("hex"), id, new Date(Date.now() + 3600000).toISOString());
      return "__Host-gub_session=" + token;
    };
    const change = async (url, action, values, cookie) => {
      const body = new FormData();
      for (const [key, value] of [...action, ...Object.entries(values)]) body.append(key, value);
      const response = await fetch(base + url, { method: "POST", body, redirect: "manual", headers: cookie ? { cookie } : {} });
      assert.ok(response.status < 500);
      return response.text();
    };
    const head = mint(farhana.userId), ordinary = mint(sara.userId), cross = mint(faculty("rafi.qadir").userId);
    const outsider = mint(student(8)), member = mint(student(3));
    const adminId = randomUUID();
    db.prepare("INSERT INTO User(id,email,passwordHash,name,role,updatedAt) VALUES(?,?,'fixture','Demo Administrator','ADMIN',CURRENT_TIMESTAMP)")
      .run(adminId, "review-admin@example.test");
    const administrator = mint(adminId);
    const valid = await page(detail(2), head);
    assert.match(valid, /Demo review proposal 2/);
    assert.match(valid, /PROPOSAL-3/);
    assert.doesNotMatch(valid, /proposal[23]@gub-thesis.test|1202555010[23]|"completedCredits"|"cgpa"/);
    const start = formAction(valid, 'value="start"');
    for (const cookie of [undefined, ordinary, cross, outsider, administrator]) {
      assert.doesNotMatch(await page(detail(2), cookie), /A fictional problem for academic review/);
      await change(detail(2), start, { intent: "start" }, cookie);
      assert.equal(proposal(2).status, "SUBMITTED");
    }
    await change(detail(2), start, { intent: "start" }, head);
    assert.equal(proposal(2).status, "UNDER_REVIEW");
    console.log("PASS role and direct action guards, cross-cell denial, explicit initiation and review response privacy.");

    const decide = formAction(await page(detail(2), head), 'name="supervisorId"');
    const approval = { intent: "approve", supervisorId: kamal.id, consultation: "yes", confirm: "yes" };
    db.prepare("UPDATE User SET isActive=0 WHERE id=?").run(farhana.userId);
    assert.doesNotMatch(await page(detail(2), head), /A fictional problem for academic review/);
    await change(detail(2), decide, approval, head);
    db.prepare("UPDATE User SET isActive=1 WHERE id=?").run(farhana.userId);
    db.prepare("UPDATE ResearchCell SET isActive=0 WHERE id=?").run(proposal(2).researchCellId);
    assert.doesNotMatch(await page(detail(2), head), /A fictional problem for academic review/);
    await change(detail(2), decide, approval, head);
    db.prepare("UPDATE ResearchCell SET isActive=1 WHERE id=?").run(proposal(2).researchCellId);
    assert.equal(proposal(2).status, "UNDER_REVIEW");
    await change(detail(2), decide, { ...approval, consultation: "no" }, head);
    assert.equal(proposal(2).status, "UNDER_REVIEW");
    db.transaction(() => {
      db.prepare("UPDATE ResearchCellFaculty SET isHead=0 WHERE researchCellId=? AND isHead=1").run(proposal(2).researchCellId);
      db.prepare("UPDATE ResearchCellFaculty SET isHead=1 WHERE researchCellId=? AND facultyId=?").run(proposal(2).researchCellId, sara.id);
    })();
    assert.doesNotMatch(await page(detail(2), head), /A fictional problem for academic review/);
    await change(detail(2), decide, approval, head);
    assert.equal(proposal(2).status, "UNDER_REVIEW");
    const replacement = await page(detail(2), ordinary);
    assert.match(replacement, /Dr. Farhana Islam/);
    await change(detail(2), formAction(replacement, 'name="supervisorId"'), approval, ordinary);
    assert.equal(proposal(2).status, "APPROVED");
    assert.equal(proposal(2).decidedById, sara.id);
    const outcome = await page(studentDetail(2), member);
    assert.match(outcome, /Initially allocated supervisor/);
    assert.match(outcome, /Dr. Kamal Uddin/);
    assert.doesNotMatch(outcome, /proposal2@gub-thesis.test|12025550102/);
    assert.doesNotMatch(await page(studentDetail(2), outsider), /A fictional problem for academic review/);
    const supervisor = mint(kamal.userId);
    assert.match(await page("/faculty/supervision", supervisor), /Demo review proposal 2/);
    assert.doesNotMatch(await page(detail(2), supervisor), /A fictional problem for academic review/);
    console.log("PASS replacement revokes existing session authority, historical attribution, student outcome privacy and supervisor-only allocation view.");

    const assignment = db.prepare('SELECT * FROM ContinuingThesis WHERE proposalId=?').get(proposal(2).id);
    const supervisionDetail = `/faculty/supervision/${assignment.id}`;
    const ownSupervision = await page(supervisionDetail, supervisor);
    assert.match(ownSupervision, /Demo Proposal Student 3/);
    assert.match(ownSupervision, /Initially allocated supervisor/);
    assert.doesNotMatch(ownSupervision, /proposal[23]@gub-thesis.test|1202555010[23]|"completedCredits"|"cgpa"/);
    for (const cookie of [undefined, member, administrator, ordinary, cross]) {
      assert.doesNotMatch(await page(supervisionDetail, cookie), /A fictional problem for academic review/);
    }
    const ownThesis = await page("/student/thesis", member);
    assert.match(ownThesis, /Demo review proposal 2/);
    assert.match(ownThesis, /Dr. Kamal Uddin/);
    assert.doesNotMatch(ownThesis, /proposal2@gub-thesis.test|12025550102|A fictional motivation for academic review/);

    // Controlled test states stand in for future transfer and reassignment operations.
    const departing = db.prepare(`SELECT p.membershipId FROM ContinuingThesisParticipant p
      JOIN Student s ON s.id=p.studentId WHERE p.thesisId=? AND s.userId=?`).pluck().get(assignment.id, student(3));
    const joining = db.prepare('SELECT id FROM Student WHERE userId=?').pluck().get(student(8));
    const membership = randomUUID();
    const now = new Date().toISOString();
    const rafi = faculty("rafi.qadir");
    db.transaction(() => {
      db.prepare("UPDATE ContinuingThesisParticipant SET endedAt=?,endReason='TRANSFERRED' WHERE membershipId=?").run(now, departing);
      db.prepare("UPDATE GroupMember SET leftAt=?,status='LEFT' WHERE id=?").run(now, departing);
      db.prepare("INSERT INTO GroupMember(id,groupId,studentId,joinedAt) VALUES(?,?,?,?)").run(membership, assignment.teamId, joining, now);
      db.prepare("INSERT INTO ContinuingThesisParticipant(id,thesisId,studentId,membershipId,startedAt) VALUES(?,?,?,?,?)")
        .run(randomUUID(), assignment.id, joining, membership, now);
      db.prepare("UPDATE ContinuingThesis SET supervisorId=?,supervisorName='Dr. Rafi Qadir' WHERE id=?").run(rafi.id, assignment.id);
    })();
    assert.doesNotMatch(await page(supervisionDetail, supervisor), /A fictional problem for academic review/);
    const reassigned = await page(supervisionDetail, cross);
    assert.match(reassigned, /Demo Proposal Student 8/);
    assert.doesNotMatch(reassigned, /Demo Proposal Student 3/);
    assert.match(await page("/student/thesis", member), /No current continuing thesis/);
    assert.match(await page(studentDetail(2), member), /Dr. Kamal Uddin/);
    assert.match(await page("/student/thesis", outsider), /Dr. Rafi Qadir/);
    assert.doesNotMatch(await page(studentDetail(2), outsider), /A fictional problem for academic review/);
    console.log("PASS current supervision and student thesis scoping, former access revocation and original proposal privacy for a later entrant.");
  } finally {
    sockets.forEach(socket => socket.close());
    processes.forEach(child => child.kill());
    db.close();
  }
}

async function freePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.once("error", reject).listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

const decode = input => input.replace(/&(?:quot|amp|lt|gt|#x27|#39);/g, value =>
  ({ "&quot;": '"', "&amp;": "&", "&lt;": "<", "&gt;": ">", "&#x27;": "'", "&#39;": "'" })[value]);

function formAction(html, marker) {
  const form = Array.from(html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form>/g)).find(([markup]) => markup.includes(marker))?.[0];
  assert.ok(form, `Missing form ${marker}`);
  const metadata = Array.from(form.matchAll(/<input\b[^>]*>/g)).flatMap(([markup]) => {
    const name = markup.match(/\bname="(\$ACTION_[^"]+)"/)?.[1];
    const value = markup.match(/\bvalue="([^"]*)"/)?.[1] ?? "";
    return name ? [[decode(name), decode(value)]] : [];
  });
  assert.ok(metadata.length);
  return metadata;
}

async function chromeContext(base, label, processes, sockets) {
  const executable = process.env.PROPOSAL_CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
  assert.ok(existsSync(executable), "Set PROPOSAL_CHROME to a Chrome executable");
  const dir = resolve(`out/j4-chrome-${tag}-${label}`);
  const chrome = spawn(executable, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--disable-background-networking",
    "--remote-debugging-port=0", `--user-data-dir=${dir}`, "about:blank",
  ], { stdio: "ignore", windowsHide: true });
  processes.push(chrome);
  const port = await wait(() => readFileSync(resolve(dir, "DevToolsActivePort"), "utf8").split(/\r?\n/)[0], `${label} Chrome`);
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  sockets.push(socket);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let seq = 0;
  const jobs = new Map();
  socket.addEventListener("message", event => {
    const result = JSON.parse(event.data);
    if (jobs.has(result.id)) {
      jobs.get(result.id)(result);
      jobs.delete(result.id);
    }
  });
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      jobs.set(id, result => result.error ? reject(Error(method)) : resolve(result.result));
      socket.send(JSON.stringify({ id, method, params }));
    });
  }
  async function evaluate(expression) {
    const output = await send("Runtime.evaluate", { expression, returnByValue: true });
    if (output.exceptionDetails) throw new Error(output.exceptionDetails.exception?.description ?? "Browser evaluation failed");
    return output.result.value;
  }
  const at = path => wait(() => evaluate(`location.pathname === ${JSON.stringify(path)} && document.readyState === 'complete'`), `${label} at ${path}`);
  const see = text => wait(() => evaluate(`document.body?.innerText.includes(${JSON.stringify(text)})`), `${label} text: ${text}`);
  return {
    at, see, evaluate, send,
    async go(path, expected = path) {
      await send("Page.navigate", { url: base + path });
      await at(expected);
    },
    async viewport(width) {
      await send("Emulation.setDeviceMetricsOverride", { width, height: 860, deviceScaleFactor: 1, mobile: false });
      await wait(() => evaluate(`innerWidth === ${width} && document.documentElement.scrollWidth <= innerWidth`), `no overflow at ${width}px`);
    },
    async click(label) {
      const selector = `Array.from(document.querySelectorAll('button')).find(e=>e.innerText.trim()===${JSON.stringify(label)}&&!e.disabled)`;
      await wait(() => evaluate(`Boolean((${selector}) && Object.keys(${selector}).some(k=>k.startsWith('__reactFiber')))`), `button ${label}`);
      await evaluate(`(${selector}).click()`);
    },
    async clickFormWithCheckbox(label) {
      const button = `Array.from(document.querySelectorAll('button')).find(e=>e.innerText.trim()===${JSON.stringify(label)}&&!e.disabled)`;
      await wait(() => evaluate(`Boolean((${button})?.form?.querySelector('input[type=checkbox]') && Object.keys(${button}).some(k=>k.startsWith('__reactFiber')))`), `confirm ${label}`);
      await evaluate(`(() => { const b=(${button}); const field=b.form.querySelector('input[type=checkbox]'); if(!field.checked) field.click(); b.click(); })()`);
    },
    async fields(values, buttonLabel) {
      for (const [name, value] of Object.entries(values)) {
        const form = buttonLabel
          ? `Array.from(document.querySelectorAll('button')).find(button => button.innerText.trim() === ${JSON.stringify(buttonLabel)})?.form`
          : "document";
        const selector = `(${form})?.querySelector(${JSON.stringify(`:is(input, select, textarea)[name="${name}"]`)})`;
        await wait(() => evaluate(`Boolean((${selector}) && Object.keys(${selector}).some(k=>k.startsWith('__reactFiber')))`), `field ${name}`);
        await evaluate(`((el,v)=>{
          if(el.type==='checkbox'){if(el.checked!==v)el.click();return;}
          const proto=el.tagName==='SELECT'?HTMLSelectElement.prototype:el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto,'value').set.call(el,v);
          el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));
        })(${selector},${JSON.stringify(value)})`);
      }
    },
  };
}

export { chromeContext, formAction, freePort, wait };
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
