import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import { resolve } from "node:path";
import Database from "better-sqlite3";

const browser = process.argv.includes("--browser");
const baseline = process.argv.find((arg, index) => index > 1 && !arg.startsWith("--")) ?? "prisma/i2-fresh.db";
const tag = randomUUID();
const path = `prisma/i-owner-${tag}.db`;
const password = randomBytes(24).toString("hex");
const route = "/student/proposals";
const newRoute = `${route}/new`;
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
  const dir = resolve(`out/i4-chrome-${tag}-${label}`);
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
    if (output.exceptionDetails) throw new Error("Browser evaluation failed");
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
    async fields(values) {
      for (const [name, value] of Object.entries(values)) {
        const selector = `document.querySelector(${JSON.stringify(`[name="${name}"]`)})`;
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

async function run() {
  assert.ok(!existsSync(path));
  const source = new Database(baseline, { readonly: true, fileMustExist: true });
  try { await source.backup(path); } finally { source.close(); }
  const environment = { ...process.env, DATABASE_URL: `file:./${path}`, SEED_USER_PASSWORD: password };
  const setup = spawnSync(process.execPath, ["prisma/setup-proposal-demo.mjs"], { env: environment, encoding: "utf8" });
  assert.equal(setup.status, 0, setup.stderr);
  delete environment.SEED_USER_PASSWORD;
  const db = new Database(path, { fileMustExist: true });
  const processes = [];
  const sockets = [];
  try {
    const port = await freePort();
    const base = `http://127.0.0.1:${port}`;
    processes.push(spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "127.0.0.1", "-p", String(port)],
      { env: environment, stdio: "ignore", windowsHide: true }));
    await wait(async () => (await fetch(base + "/login")).ok, "production login");
    const user = n => db.prepare("SELECT id,email FROM User WHERE email=?").get(`proposal${n}@gub-thesis.test`);
    const get = (url, cookie) => fetch(base + url, { headers: cookie ? { cookie } : {}, redirect: "manual" });
    const findProposal = title => db.prepare("SELECT * FROM ThesisProposal WHERE title=?").get(title);
    const cell = db.prepare("SELECT id FROM ResearchCell WHERE code='DEMO-PROPOSALS'").pluck().get();
    const supervisor = db.prepare("SELECT id FROM Faculty WHERE employeeCode='TEST-F101'").pluck().get();
    const values = { title: "Proposal integration evidence", problemStatement: "Problem for integration.", motivation: "Motivation for integration.", researchCellId: cell, preferredFacultyId: supervisor };

    if (browser) {
      const leader = await chromeContext(base, "leader", processes, sockets);
      const member = await chromeContext(base, "member", processes, sockets);
      const login = async (context, n) => {
        await context.go("/login");
        await context.fields({ email: user(n).email, password });
        await context.click("Sign in");
        await context.at("/student/dashboard");
      };
      await Promise.all([login(leader, 2), login(member, 3)]);
      await leader.go(newRoute);
      await leader.viewport(390);
      const { title, ...otherFields } = values;
      await leader.fields(otherFields);
      await leader.evaluate("document.querySelector('[name=title]').focus()");
      await leader.send("Input.insertText", { text: "bad" });
      await leader.click("Review submission");
      assert.equal(await leader.evaluate("document.querySelector('[name=title]').validity.tooShort"), true);
      await leader.fields({ title });
      await leader.evaluate("Array.from(document.querySelectorAll('button')).find(e=>e.textContent==='Review submission').focus()");
      await leader.send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " });
      await leader.send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
      await leader.see("I reviewed the roster");
      await leader.click("Cancel confirmation");
      assert.equal(db.prepare("SELECT count(*) FROM ThesisProposal").pluck().get(), 0);
      await leader.viewport(1280);
      await leader.fields({ problemStatement: "   " });
      await leader.click("Review submission");
      await leader.fields({ confirm: true });
      await leader.click("Submit proposal");
      await leader.see("Enter a problem statement of up to 5,000 characters.");
      assert.equal(await leader.evaluate("document.querySelector('[name=title]').value"), values.title);
      await leader.fields({ problemStatement: values.problemStatement });
      await leader.click("Review submission");
      await leader.fields({ confirm: true });
      await leader.click("Submit proposal");
      const saved = await wait(() => findProposal(values.title), "submitted proposal");
      const detail = `${route}/${saved.id}`;
      await leader.at(detail);
      await member.go(detail);
      await member.see(values.problemStatement);
      await member.see(user(3).email);
      assert.doesNotMatch(await member.evaluate("document.documentElement.innerHTML"), /proposal2@gub-thesis.test|\+12025550102/);
      await member.go(route);
      await member.see("Active proposal");
      await leader.click("Withdraw proposal");
      await leader.click("Cancel withdrawal");
      assert.equal(findProposal(values.title).status, "SUBMITTED");
      await leader.click("Withdraw proposal");
      await leader.fields({ confirm: true });
      await leader.click("Confirm withdrawal");
      await leader.see("Reuse text for a new attempt");
      await leader.go(newRoute + "?reuse=" + saved.id, newRoute);
      assert.equal(await leader.evaluate("document.querySelector('[name=title]').value"), values.title);
      await leader.fields({ researchCellId: cell, preferredFacultyId: supervisor, title: "A second proposal attempt" });
      await leader.click("Review submission");
      await leader.fields({ confirm: true });
      await leader.click("Submit proposal");
      const next = await wait(() => findProposal("A second proposal attempt"), "second proposal");
      assert.notEqual(next.id, saved.id);
      assert.equal(findProposal(values.title).status, "WITHDRAWN");
      await leader.go(route);
      await leader.see(values.title);
      await leader.see("A second proposal attempt");
      console.log("PASS real browser: keyboard, 390px/1280px, validation, readiness, cancellation, submit, private member view, withdrawal and new historical attempt.");
      return;
    }

    const changes = async (url, metadata, fields, cookie) => {
      const body = new FormData();
      for (const [key, value] of [...metadata, ...Object.entries(fields)]) body.append(key, value);
      const response = await fetch(base + url, { method: "POST", body, redirect: "manual", headers: cookie ? { cookie } : {} });
      return { status: response.status, redirect: response.headers.get("location"), text: await response.text() };
    };
    const mint = (userId, time = 3600000) => {
      const raw = randomBytes(32).toString("base64url");
      db.prepare("INSERT INTO Session(id,tokenHash,userId,expiresAt) VALUES(?,?,?,?)")
        .run(randomUUID(), createHash("sha256").update(raw).digest("hex"), userId, new Date(Date.now() + time).toISOString());
      return "__Host-gub_session=" + raw;
    };
    const [leader, member, outside] = [2, 3, 8].map(n => mint(user(n).id));
    const faculty = mint(db.prepare("SELECT id FROM User WHERE role='FACULTY' LIMIT 1").pluck().get());
    const expired = mint(user(2).id, -1000);
    const invalid = mint(user(7).id);
    db.prepare("UPDATE User SET isActive=0 WHERE id=?").run(user(7).id);
    const unapproved = mint(user(9).id);
    db.prepare("UPDATE User SET studentApprovedAt=NULL WHERE id=?").run(user(9).id);
    const metadata = formAction(await (await get(newRoute, leader)).text(), "name=\"title\"");
    for (const [cookie, destination] of [
      [undefined, "/login"], [expired, "/login"], [invalid, "/login"], [unapproved, "/login"],
      [faculty, "/faculty/dashboard"], [member, null], [outside, null],
    ]) {
      const denied = await changes(newRoute, metadata, { ...values, confirm: "yes", teamId: randomUUID() }, cookie);
      assert.ok(denied.status < 500);
      if (destination) {
        if (denied.redirect) assert.equal(new URL(denied.redirect, base).pathname, destination);
        else assert.ok(denied.text.includes("NEXT_REDIRECT") && denied.text.includes(destination));
      }
      assert.equal(db.prepare("SELECT count(*) FROM ThesisProposal").pluck().get(), 0);
    }
    console.log("PASS production POST blocks anonymous, wrong-role, non-leader, inactive, unapproved and expired sessions.");
    for (const fields of [
      { ...values, researchCellId: randomBytes(12).toString("hex") },
      { ...values, preferredFacultyId: randomBytes(12).toString("hex") },
      { ...values, confirm: "no" },
      { ...values, title: "bad" },
    ]) {
      const denied = await changes(newRoute, metadata, { confirm: "yes", ...fields }, leader);
      assert.ok(denied.status < 500);
      assert.equal(db.prepare("SELECT count(*) FROM ThesisProposal").pluck().get(), 0);
    }
    await changes(newRoute, metadata, { ...values, confirm: "yes", teamId: randomUUID(), studentId: randomUUID() }, leader);
    const proposal = findProposal(values.title);
    assert.ok(proposal);
    assert.equal(db.prepare("SELECT count(*) FROM ThesisProposalParticipant WHERE proposalId=?").pluck().get(proposal.id), 2);
    const detail = `${route}/${proposal.id}`;
    const memberPage = await (await get(detail, member)).text();
    assert.match(memberPage, /Problem for integration/);
    assert.doesNotMatch(memberPage, /proposal2@gub-thesis.test|\+12025550102|PROPOSAL-2/);
    assert.doesNotMatch(await (await get(detail, outside)).text(), /Problem for integration/);
    assert.doesNotMatch(await (await get(route + "/" + randomUUID(), leader)).text(), /Problem for integration/);
    console.log("PASS tampered identifiers, server-resolved participants, input validation and private detail access.");

    const withdraw = formAction(await (await get(detail, leader)).text(), "Withdraw proposal");
    await changes(detail, withdraw, { confirm: "yes" }, member);
    assert.equal(findProposal(values.title).status, "SUBMITTED");
    await changes(detail, withdraw, { confirm: "yes", proposalId: randomUUID() }, leader);
    assert.equal(findProposal(values.title).status, "WITHDRAWN");
    const group = proposal.teamId;
    db.transaction(() => {
      db.prepare("UPDATE GroupMember SET status='LEFT',leftAt=CURRENT_TIMESTAMP WHERE groupId=? AND studentId=(SELECT id FROM Student WHERE userId=?)")
        .run(group, user(3).id);
      db.prepare("INSERT INTO GroupMember(id,groupId,studentId) SELECT ?,?,id FROM Student WHERE userId=?").run(randomUUID(), group, user(8).id);
    })();
    assert.match(await (await get(detail, member)).text(), /Problem for integration/);
    assert.doesNotMatch(await (await get(detail, outside)).text(), /Problem for integration/);
    assert.doesNotMatch(await (await get(newRoute + "?reuse=" + proposal.id, outside)).text(), /Problem for integration/);
    console.log("PASS leader-only withdrawal, immutable attempts, later teammate exclusion and former participant history.");
  } finally {
    sockets.forEach(socket => socket.close());
    processes.forEach(child => child.kill());
    db.close();
  }
}

await run();
