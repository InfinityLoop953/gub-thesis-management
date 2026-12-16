# GUB Thesis Management System

A web-based thesis supervision management prototype developed for **Integrated Development Project 2 (IDP 2)**, Department of Computer Science and Engineering, Green University of Bangladesh.

> This is a student academic project. It is not an official university system, and it does not represent confirmed university policy. Academic rules in this prototype are configurable assumptions (see [MVP assumptions](#mvp-assumptions)).

**Version:** 0.1.0 – Student Supervisor Application Prototype

---

## Problem statement

Thesis supervisor selection involves several checks that are easy to get wrong when handled through manual forms, messages or spreadsheets: whether each student has completed enough credits, whether a group is complete, whether every member meets a supervisor's CGPA requirement, and whether the supervisor still has capacity. Students also need a clear, shared view of their group's application status.

## Objectives

- Give students a single place to see their academic eligibility and thesis group status.
- Let students explore supervisors and understand measurable selection requirements before applying.
- Enforce eligibility, group and capacity rules on the server, not only in the interface.
- Keep supervisor acceptance clearly separate from final thesis allocation.
- Protect students' academic records through role-based access and data minimisation.

## Current implementation scope

| Area | Status |
|---|---|
| Student, faculty and Administrator sign-in, sign-out and role-based access | Implemented |
| Student self-registration and Administrator account verification | Implemented |
| Student academic profile and Administrator-managed global eligibility policy | Implemented |
| Academic period administration and student schedule | Implemented, accepted by the Project Owner, and migrated to the working SQLite database. |
| Student dashboard: academic standing, credit progress, group, application status | Implemented |
| Faculty directory with search, profiles and requirement checks | Implemented |
| Supervisor application submission and My Applications page | Implemented |
| Faculty profile and research cells | Implemented, accepted by the Project Owner, and deployed to the working database. |
| Research Cell Head review and revised allocation | Implemented and deployed to the working database after the coordinator accepted the combined manual and automated evidence. |
| Legacy application withdrawal | Planned |
| Student-managed teams and invitations | Implemented, accepted after Project Owner testing and automated verification, and deployed to the working database. |
| Revised thesis proposal submission, history, and withdrawal | Implemented, accepted after Project Owner testing and automated verification, and deployed to the working database. |
| Topic approval and final thesis allocation | Planned |
| Other administration and notifications | Planned |

### Implemented student functionality

- **Registration:** create an account at `/register` with name, student ID, email, phone and password. An Administrator must approve the account before the student can sign in.
- **Academic profile:** approved, active students can edit their own department, completed credits and CGPA at `/student/profile`. Account identity fields are read-only. Academic information is self-reported.
- **Dashboard:** name, student ID, CGPA, completed credits, current general eligibility, credit progress when the criterion is enabled, thesis group members and completion, and the group's current application.
- **Faculty directory:** search by name or research interest; designation, research interests, selection method, minimum CGPA where applicable, capacity, remaining places and availability; a per-supervisor checklist explaining whether the group meets measurable requirements.
- **Applications:** the group leader can apply to a supervisor whose requirements are met, with research interests, group skills, motivation and an optional thesis idea. All active group members can view the group's application history and status.

### Implemented faculty functionality

- Sign-in, sign-out and a protected faculty dashboard. In a database migrated for Research Cells, faculty can view their institutional profile, affiliations, Head responsibilities and supervision settings, and edit their own research interests.

### Research cell management

Administrators manage cells and affiliations from **Research cells** and institutional profiles and supervision settings from **Manage faculty**. Cells can be deactivated and reactivated. A cell can have one Head, or no Head. Faculty members can provisionally belong to and lead several cells. These are software rules pending institutional confirmation.

Deactivation clears affected Head appointments. Faculty deactivation also revokes existing sessions while preserving affiliations, applications and allocations. Reactivation requires a fresh sign-in and explicit Head reappointment. Faculty keep their ordinary role after a Head replacement.

Head authority requires an active faculty account and a current Head affiliation in the specific active cell. The working database has migration `20261214120000_research_cells`. Administrators can configure official cells separately once confirmed.

Approved students can browse active cells and active affiliated faculty from **Research cells**, including before they join a team or qualify academically. Browse results show configured team limits and identify legacy selection criteria. Browsing creates no proposal, reservation or allocation. In the revised settings, a blank limit means no numerical limit is configured, zero means no new allocations, and a positive number is a faculty-wide team limit. Enforcement and continuing-team rules belong to future allocation work. The legacy Faculty directory still counts accepted applications for non-disbanded groups and keeps unaffiliated faculty visible.

### Account approval

Sign in at `/login` as an active Administrator. At `/admin/dashboard`, use **Approve** beside a pending registration. The student can sign in after approval if the account is active. Pending and inactive accounts are also rejected when presenting an existing session. Approval verifies account access and leaves activation and self-reported academic information untouched.

### Thesis eligibility settings

An Administrator can open **Thesis eligibility settings** at `/admin/eligibility` and independently enable or disable the global minimum for completed credits and CGPA. The initial prototype policy enables **105 completed credits** and leaves **CGPA disabled** with a stored value of `0.00`. Both enabled thresholds are inclusive. Complete academic information is required even if both criteria are off. The application rechecks the current policy during submission and blocks eligibility when the policy is unavailable. Supervisors may apply additional requirements.

### Current supervisor application workflow

The prototype uses legacy pre-created groups of exactly three active members, the global eligibility policy, per-supervisor requirements and leader-only submission. A pending application appears in the group's history. Profile and policy changes affect new eligibility checks and preserve existing application records. Period-linked teams submit through the separate revised proposal workflow. See the [requirements](docs/REQUIREMENTS.md).

### Student Team page

The G2 backend supports managed teams of one to three students, exact-code teammate lookup, invitations and membership history. New teams and first-time admissions require the current formation window. After it closes, only former members of a managed team in the same period may accept invitations into existing teams before the reorganization cutoff, and they must have no active membership. Leaving does not guarantee admission elsewhere. Previous-period memberships remain active until a later release or rollover workflow is approved.

Open **Team** from the student navigation to create a solo team, search by exact student code, manage invitations, and view the roster and your membership history. Departures, leadership transfers and solo dissolution require confirmation. Previous-period teams and legacy groups remain read-only. The working database has migration `20261211120000_student_teams`. Use an isolated database for demo and mutation testing. To repeat the backend tests, run `node prisma/verify-student-teams.mjs prisma/g2-rehearsal.db` from the repository root with a migrated, empty-period fixture database containing the legacy demo group. The verifier opens the input read-only and runs mutations on its own new SQLite copy.

## Technology stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router, Server Components, Server Actions), React 19 |
| Language | TypeScript 5 |
| Styling | Tailwind CSS 4 |
| Database | SQLite via `better-sqlite3` |
| ORM | Prisma 7 with the `@prisma/adapter-better-sqlite3` driver adapter |
| Passwords | `bcryptjs` (cost 12) |
| Quality | ESLint (Next.js config), TypeScript strict mode |

## Architecture overview

- **Server-first rendering.** Pages are Server Components. Private data is read on the server and only the fields a page needs are sent to the browser.
- **Authentication.** Database-backed sessions. The browser holds a random token in an HttpOnly, SameSite=Lax cookie (Secure in production); the database stores only its SHA-256 hash, so sessions can be revoked on sign-out.
- **Authorization.** A server-only data access layer (`src/lib/auth/dal.ts`) checks the session and role for every protected page and Server Action. `src/proxy.ts` only performs an early redirect when no session cookie is present.
- **Business rules.** Eligibility and supervisor requirements live in pure, testable modules (`src/lib/eligibility.ts`, `src/lib/supervisors/requirements.ts`). The same rules feed the directory, the application form and the submission transaction.
- **Data integrity.** Submissions are rechecked inside a database transaction. Partial unique indexes enforce one active group per student, one active leader per group and one active application per group, even under concurrent requests.

## Project structure

```text
gub-thesis-management/
├─ prisma/
│  ├─ schema.prisma          # Data model
│  ├─ migrations/            # SQL migrations (tracked)
│  ├─ seed.ts                # Fictional demo data (resets the database)
│  └─ verify.ts              # Database verification checks
├─ src/
│  ├─ actions/               # Server Actions (auth, applications)
│  ├─ app/                   # Routes: /login, /student/*, /faculty/*
│  ├─ components/            # UI components (auth, student)
│  ├─ config/                # Academic rules, auth settings
│  ├─ lib/                   # Data access, rules, validation, Prisma client
│  └─ proxy.ts               # Early redirect for protected routes
├─ prisma.config.ts          # Prisma CLI configuration
├─ .env.example              # Environment variable template
└─ package.json
```

## Prerequisites

- **Node.js** 20.19+, 22.12+ or 24.x (tested with **Node.js 24.13.0**)
- **npm** 10 or later (tested with **npm 11.6.2**)
- **Git**
- Internet access during installation and the first build (npm packages, the SQLite native binary and Google Fonts)

Check your versions:

```powershell
node --version
npm --version
```

## Installation (Windows PowerShell)

```powershell
# 1. Get the code
git clone <repository-url> gub-thesis-management
cd gub-thesis-management

# 2. Install the exact dependency versions from package-lock.json
npm ci

# 3. Create your environment file
Copy-Item .env.example .env
#    Then open .env and set SEED_USER_PASSWORD to your own demo password.

# 4. Generate the Prisma Client
npx prisma generate

# 5. Initialize the default SQLite file if it doesn't exist, then apply migrations
node -e "const DB=require('better-sqlite3'); const fs=require('node:fs'); if (!fs.existsSync('prisma/dev.db')) { const db=new DB('prisma/dev.db'); db.pragma('user_version = 0'); db.close(); }"
npx prisma migrate deploy

# 6. Create your local Administrator using the masked password prompt
npm run db:create-admin

# 7. Start the development server
npm run dev
```

Open <http://localhost:3000>. You will be redirected to the sign-in page.

### Upgrade an existing SQLite installation

1. Stop the application and other database writers. Verify the configured `DATABASE_URL` and use SQLite's backup API to make a dated backup of that database. Use a separate copy to rehearse all pending migrations.
2. Run `npx prisma migrate deploy` against the rehearsal copy and replay all migrations separately on a fresh isolated database. Check migration status, checksums, SQLite integrity and foreign keys. Compare the existing records and partial unique indexes with the backup. Run `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` on both isolated databases. Require exit code 0 and no differences on both before deploying to the working database.
3. Restore the intended working `DATABASE_URL` in your terminal and run `npx prisma migrate deploy`, `npm run db:generate` and `npx prisma migrate status`. Repeat the integrity, record preservation, checksum and schema-diff checks on the working database. Keep the recovery backup.

### Environment variables

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite database location. The default `file:./prisma/dev.db` keeps the database inside the project folder. |
| `SEED_USER_PASSWORD` | For seeding | Shared password for all demo accounts. Choose 8–72 characters. Development only. |

`.env` is ignored by Git. Never commit it.

### Create a local Administrator

After applying the reviewed migrations and running `npm run db:generate`, run the following from the repository root in an interactive terminal connected to the intended local database.

```sh
npm run db:create-admin
```

Enter the email and name, then enter and confirm the masked password. Use at least 12 characters and at most 72 UTF-8 bytes. Running the command again for the same Administrator leaves that account unchanged. An email used by a student or faculty account is rejected. Sign in at `/login` and open the Administrator dashboard.

### Optional fictional demo database

Use a fresh database and set a local demo password in `.env` before running this block. It uses a temporary database override in the current PowerShell terminal. Run the development server from that same terminal.

```powershell
$env:DATABASE_URL = "file:./prisma/demo-$([guid]::NewGuid()).db"
node -e "const DB=require('better-sqlite3'); const db=new DB(process.env.DATABASE_URL.slice(5)); db.pragma('user_version = 0'); db.close();"
npx prisma migrate deploy
if ($LASTEXITCODE -eq 0) { npm run db:seed }
```

Demo students are pre-approved so the original application flow can be demonstrated. To demo approvals, provision a local Administrator in this same database after seeding and register a separate pending student through the UI.

### Database commands

| Command | What it does |
|---|---|
| `npx prisma migrate deploy` | Applies pending migrations. Back up any populated database before upgrading it. |
| `npm run db:seed` | **Deletes all existing records** and recreates the fictional demo data. |
| `npm run db:verify` | Runs database checks. Constraint tests run in a transaction that is always rolled back. Expects freshly seeded data. |
| `npm run db:studio` | Opens Prisma Studio to browse the database. |
| `npm run db:migrate` | Development only: creates a new migration after a schema change. |

> **Warning:** `npm run db:seed` resets the database. Run it only on a development database whose data you do not need.

## Demo accounts

All accounts are fictional and use the `SEED_USER_PASSWORD` value from your `.env`.

| Role | Email | Demo situation |
|---|---|---|
| Student (group leader) | `arif.hasan@gub-thesis.test` | Eligible; leader of complete group "Team Meghna" |
| Student | `nadia.karim@gub-thesis.test` | Eligible; member of Team Meghna |
| Student | `tanvir.ahmed@gub-thesis.test` | Eligible; member of Team Meghna; CGPA below one supervisor's minimum |
| Student | `mitu.sultana@gub-thesis.test` | Not yet eligible (insufficient credits); no group |
| Faculty | `farhana.islam@gub-thesis.test` | Minimum CGPA 3.25, capacity 4 |
| Faculty | `kamal.uddin@gub-thesis.test` | Minimum CGPA 3.50, capacity 3 |

## Manual demonstration

### Registration, profiles and dynamic eligibility

From the repository root, start the demonstration using a consistent copy of the existing default working database. The source is opened read-only. Start with the prototype policy on the copy.

```powershell
$env:DATABASE_URL = "file:./prisma/eligibility-demo-$([guid]::NewGuid()).db"
node -e "const DB=require('better-sqlite3'); const db=new DB('prisma/dev.db',{readonly:true,fileMustExist:true}); db.backup(process.env.DATABASE_URL.slice(5)).then(()=>db.close()).catch(()=>process.exitCode=1);"
if ($LASTEXITCODE -eq 0) { npm run dev -- --port 3002 }
```

Use a known active Administrator account from the copy. If needed, run `npm run db:create-admin` in the same terminal before starting the server. If settings differ on the copy, set credits to `105` enabled and CGPA to `0.00` disabled before continuing.

1. Open `http://localhost:3002/register`, register a new student and confirm sign-in is denied while verification is pending.
2. Sign in as Administrator and approve the student at `/admin/dashboard`. Sign out. Sign in as the student and confirm **Incomplete profile**.
3. Open **Profile**, enter a department, `105` credits and `3.50` CGPA, save, and return to the dashboard. Confirm **Eligible for thesis**.
4. In a separate browser context, sign in as Administrator and open **Thesis eligibility settings**. Enable both criteria and save `106` credits and `3.50` CGPA. Reload the student dashboard and confirm **Not yet eligible**.
5. Disable credits and save. Reload the dashboard and confirm eligibility returns. Set the enabled CGPA threshold to `3.51`, save and reload. Confirm the student becomes ineligible.
6. Stop the server with Ctrl+C, restart it in the same terminal with `npm run dev -- --port 3002`, and reload the student profile and policy page. Confirm the profile values, policy and eligibility status persist.

### Original supervisor application prototype

1. Sign in as **arif.hasan@gub-thesis.test**. The dashboard shows academic standing, credit progress and Team Meghna.
2. Open **Faculty directory**. Dr. Farhana Islam shows "Meets measurable requirements" with an **Apply** button. Dr. Kamal Uddin shows "Cannot apply currently" because one member is below 3.50, even though the group average is higher.
3. Click **Apply to Dr. Farhana Islam**, complete the form, tick the confirmation and submit. You are taken to **My applications** with a *Pending* application.
4. Return to the **Dashboard** and **Faculty directory**. Both reflect the pending application, and the Apply button is no longer shown.
5. Sign out and sign in as **nadia.karim@gub-thesis.test**. Nadia can view the same application but cannot submit one (leader-only rule).
6. Sign in as **mitu.sultana@gub-thesis.test**. The dashboard and directory explain why Mitu cannot apply.
7. Sign in as **farhana.islam@gub-thesis.test**. The faculty dashboard is shown, and student pages redirect back to it.

To repeat the original application demonstration, create a new isolated demo database using the setup above.

### Academic periods (Project Owner verification)

Run these commands from the repository root in Windows PowerShell. The database is a new, Git-ignored file with fictional demo records. Use a disposable demo password and keep it out of command history and screenshots. The Administrator setup uses its own masked password prompt.

```powershell
$periodDemoDb = "prisma/period-owner-$([guid]::NewGuid()).db"
if (Test-Path -LiteralPath $periodDemoDb) { throw "Verification database already exists." }
$env:DATABASE_URL = "file:./$periodDemoDb"
node -e "const DB=require('better-sqlite3'); const p=process.env.DATABASE_URL.slice(5); if(!/^\.\/prisma\/period-owner-[a-f0-9-]+\.db$/.test(p)) throw Error('Unexpected verification database'); new DB(p).close();"
if ($LASTEXITCODE) { throw "Verification database creation failed." }
.\node_modules\.bin\prisma.cmd migrate deploy
if ($LASTEXITCODE) { throw "Migration failed." }
.\node_modules\.bin\prisma.cmd migrate status
if ($LASTEXITCODE) { throw "Migration status check failed." }
node -e "const DB=require('better-sqlite3'); const db=new DB(process.env.DATABASE_URL.slice(5),{readonly:true,fileMustExist:true}); const n=db.prepare('SELECT count(*) FROM _prisma_migrations WHERE migration_name=? AND finished_at IS NOT NULL AND rolled_back_at IS NULL').pluck().get('20261204120000_academic_periods'); db.close(); if(n!==1) throw Error('Academic period migration missing');"
if ($LASTEXITCODE) { throw "Academic period migration missing." }
npm.cmd run db:generate
if ($LASTEXITCODE) { throw "Prisma Client generation failed." }

$periodDemoPassword = Read-Host "Enter a disposable demo student password" -AsSecureString
$env:SEED_USER_PASSWORD = [pscredential]::new("demo", $periodDemoPassword).GetNetworkCredential().Password
npm.cmd run db:seed
if ($LASTEXITCODE) { throw "Demo seeding failed." }
npm.cmd run db:create-admin
if ($LASTEXITCODE) { throw "Administrator setup failed." }
$periodDhakaNow = [TimeZoneInfo]::ConvertTimeBySystemTimeZoneId([DateTimeOffset]::UtcNow, 'Bangladesh Standard Time')
-24, -4, -1, 1, 4, 12, 18, 24 | ForEach-Object {
    "{0,3}h  {1}" -f $_, $periodDhakaNow.AddHours($_).ToString('yyyy-MM-dd HH:mm')
}
npm.cmd run dev -- --port 3002
```

Use the printed Asia/Dhaka times as offsets from your test session. Recalculate them if much time has passed. Use the year of the printed Dhaka time and choose Spring for the first draft and Summer for the replacement.

1. Sign in as the test Administrator at `http://localhost:3002/login`. From `/admin/dashboard`, open **Academic periods**. The list should be empty. Open **New academic period**, enter Spring and the year, and save without dates. Publishing should explain that the schedule is incomplete. Saving a second Spring draft for that year should report a duplicate.
2. Reload the Spring detail page. Set formation to −4h through +4h, proposal submission to +12h through +18h, and the reorganization deadline to +24h. Save and publish. The list should show Spring as **Current**.
3. In separate browser profiles, sign in as the fictional group leader and the ineligible demo student from the table above, using the demo password entered during setup. Both should see Spring on `/student/dashboard`, with **Open** formation, **Upcoming** proposals, and **Deadline pending**. Their eligibility badges should differ.
4. On the Administrator detail page, move the formation close to −1h. Save to review the immediate closure. Cancel, then reload the student dashboard and confirm formation is still open. Repeat and confirm, then reload the student dashboard and confirm formation is closed. Move the close to +1h and confirm the change to reopen it. The semester and academic year should be fixed.
5. Create the Summer draft with formation −24h through −4h, proposals −4h through −1h, and reorganization deadline −1h. Start publication, cancel the replacement, and verify Spring stays current. Repeat, acknowledge the consequence, and confirm. Students should see Summer with both windows closed and the deadline passed. Spring should appear as **Archived** with read-only details.
6. Open the current Summer period, review **Archive current period**, and confirm. The list should retain both archived records. Student dashboards should report that no current period is published.
7. Optionally run the [prototype application demonstration](#original-supervisor-application-prototype) on this copy with no current period, or run it first with Spring’s upcoming proposal window. A valid submission still follows the same eligibility, group, and supervisor rules. Use a new isolated copy for each submission scenario because one active application blocks a second submission.
8. Stop the server with Ctrl+C. Clear the demo overrides in that terminal.

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
Remove-Item Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue
Remove-Variable periodDemoPassword -ErrorAction SilentlyContinue
```

### Student teams (Project Owner verification)

Run from the repository root in Windows PowerShell. This creates a new ignored SQLite database with all repository migrations and fictional accounts. The commands stop on any setup failure. Use a disposable student password, then choose an Administrator email and password at the masked prompt.

```powershell
$teamDemoDb = "prisma/team-owner-$([guid]::NewGuid()).db"
if (Test-Path -LiteralPath $teamDemoDb) { throw "Verification database already exists." }
$env:DATABASE_URL = "file:./$teamDemoDb"
node -e "const DB=require('better-sqlite3'); const p=process.env.DATABASE_URL.slice(5); if(!/^\.\/prisma\/team-owner-[a-f0-9-]{36}\.db$/.test(p)) throw Error('Unexpected demo target'); const db=new DB(p); db.pragma('user_version=0'); db.close();"
if ($LASTEXITCODE) { throw "Isolated database initialization failed." }
.\node_modules\.bin\prisma.cmd migrate deploy
if ($LASTEXITCODE) { throw "Migration failed." }
.\node_modules\.bin\prisma.cmd migrate status
if ($LASTEXITCODE) { throw "Unexpected migration status." }
.\node_modules\.bin\prisma.cmd migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
if ($LASTEXITCODE) { throw "Schema alignment failed." }
npm.cmd run db:generate
if ($LASTEXITCODE) { throw "Prisma Client generation failed." }
$teamDemoPassword = Read-Host "Enter a disposable student password of at least 12 characters" -AsSecureString
try {
    $env:SEED_USER_PASSWORD = [pscredential]::new("demo", $teamDemoPassword).GetNetworkCredential().Password
    npm.cmd run db:seed
    if ($LASTEXITCODE) { throw "Demo seed failed." }
    node prisma/setup-team-demo.mjs
    if ($LASTEXITCODE) { throw "Team fixtures failed." }
} finally {
    Remove-Item Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable teamDemoPassword -ErrorAction SilentlyContinue
}
npm.cmd run db:create-admin
if ($LASTEXITCODE) { throw "Administrator setup failed." }
Write-Output "Isolated database: $teamDemoDb"
npm.cmd run dev -- --hostname 127.0.0.1 --port 3002
```

Sign in at `http://127.0.0.1:3002/login`. The same disposable password applies to `team1@gub-thesis.test` through `team8@gub-thesis.test` and the standard demo accounts above. Codes are `TEAM-1` through `TEAM-8`. TEAM-1 through TEAM-6 are approved, eligible and ungrouped. TEAM-7 is approved but ineligible, and TEAM-8 has an incomplete profile. Use separate browser profiles or sign out between accounts.

1. Before publishing a period, check **Team** at `/student/team` as TEAM-1. Creation should be unavailable. In the Administrator's browser, go to `/admin/academic-periods` and publish a Spring period with formation from one hour ago to two hours ahead, reorganization cutoff four hours ahead, and a valid proposal window. Enter Asia/Dhaka times and use the current year.
2. Create solo teams as TEAM-1, TEAM-4 and TEAM-5. Confirm TEAM-1's dashboard shows **Solo team**. Try creation with TEAM-7 and TEAM-8. The page should explain the eligibility and profile restrictions.
3. As TEAM-1, use exact code `TEAM-2` and send an invitation. Invite TEAM-2 from TEAM-4 as well. TEAM-2 should see both invitations. Accept TEAM-1's invitation and confirm TEAM-4's is cancelled. Search for your own code and an unknown code to check the unavailable feedback.
4. As TEAM-1, invite TEAM-3. Have TEAM-3 decline, resend and accept. The team should fill to three and discovery should become unavailable. As TEAM-1, open **Transfer leadership to Demo Team Student 2**, cancel the confirmation, verify TEAM-1 remains leader, then repeat and confirm. TEAM-1 can now confirm **Leave team**. The membership should remain in history.
5. As TEAM-2, invite TEAM-6 while formation is still open. Shorten the formation close to several minutes ago while keeping the earlier opening and future reorganization cutoff. Review the schedule change in the Administrator interface and confirm it. TEAM-6's pending invitation should become currently unavailable and still allow decline. As TEAM-2, invite former member TEAM-1, who can accept and should have separate old and new membership intervals.
6. As TEAM-5, cancel a dissolution confirmation and verify the solo team remains. Then confirm dissolution and verify the history remains. Move the reorganization cutoff to the past. Existing rosters and history should stay readable and roster changes should be unavailable. Publish a replacement Summer period and verify previous-period roster protections and the global membership restriction.
7. Sign in as legacy student `arif.hasan@gub-thesis.test` and confirm the Team page shows a read-only legacy roster. Legacy application history and the existing supervisor workflow remain available. A managed team should see the revised-proposal explanation and no prototype submission form. As faculty or Administrator, visit `/student/team` and confirm the role redirect.
8. Stop the server with Ctrl+C. Clear the terminal override with `Remove-Item Env:DATABASE_URL,Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue`. Keep the isolated database if further review is needed.

### Research cells (Project Owner verification)

Run in a new Windows PowerShell terminal from the repository root. Keep this terminal for the isolated server. The commands create a new ignored SQLite file and stop on setup errors. Use a disposable password for the fictional faculty and student accounts.

```powershell
$researchDemoDb = "prisma/h-owner-$([guid]::NewGuid()).db"
if (Test-Path -LiteralPath $researchDemoDb) { throw "Demo database already exists." }
$env:DATABASE_URL = "file:./$researchDemoDb"
node -e "const DB=require('better-sqlite3'); const p=process.env.DATABASE_URL.slice(5); if(!/^\.\/prisma\/h-owner-[a-f0-9-]{36}\.db$/.test(p)) throw Error('Unexpected demo target'); new DB(p).close();"
if ($LASTEXITCODE) { throw "Isolated database initialization failed." }
.\node_modules\.bin\prisma.cmd migrate deploy
if ($LASTEXITCODE) { throw "Migration failed." }
.\node_modules\.bin\prisma.cmd migrate status
if ($LASTEXITCODE) { throw "Unexpected migration status." }
.\node_modules\.bin\prisma.cmd migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
if ($LASTEXITCODE) { throw "Schema alignment failed." }
npm.cmd run db:generate
if ($LASTEXITCODE) { throw "Prisma Client generation failed." }
$researchDemoPassword = Read-Host "Enter a disposable student and faculty password of at least 12 characters" -AsSecureString
try {
    $env:SEED_USER_PASSWORD = [pscredential]::new("demo", $researchDemoPassword).GetNetworkCredential().Password
    npm.cmd run db:seed
    if ($LASTEXITCODE) { throw "Demo seed failed." }
    node prisma/setup-research-cell-demo.mjs
    if ($LASTEXITCODE) { throw "Research cell fixtures failed." }
} finally {
    Remove-Item Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable researchDemoPassword -ErrorAction SilentlyContinue
}
Write-Output "Isolated database: $researchDemoDb"
npm.cmd run db:create-admin
if ($LASTEXITCODE) { throw "Administrator setup failed." }
npm.cmd run dev -- --hostname 127.0.0.1 --port 3002
```

At the Administrator prompt, use `research-admin@gub-thesis.test` and a separate disposable password. Open `http://127.0.0.1:3002/login`. If port 3002 is busy, use another free port in both the command and URL. The seed and fixture commands above share the disposable student and faculty password.

| Account | Starting fixture |
| --- | --- |
| `farhana.islam@gub-thesis.test` | Head of Demo Applied Computing |
| `rafi.qadir@gub-thesis.test` | Head of Demo Interactive Systems and affiliated with Demo Applied Computing |
| `kamal.uddin@gub-thesis.test` | Affiliated with Demo Interactive Systems |
| `sara.noor@gub-thesis.test` | Unaffiliated faculty, visible in the legacy directory |
| `arif.hasan@gub-thesis.test` | Approved, eligible leader of the legacy group |
| `mitu.sultana@gub-thesis.test` | Approved, academically ineligible and ungrouped |

1. As Administrator, open `/admin/research-cells`. Create a fictional cell, open it, add a faculty affiliation, and appoint its first Head. Verify that a duplicate code gives feedback and that a cell can exist without a Head.
2. Sign in as Farhana in another browser profile at `/faculty/profile`. Verify the Head responsibility and edit research interests. Back in the Administrator profile, open Demo Applied Computing, start replacing Farhana with Rafi, cancel, and verify that Farhana stays Head. Repeat and confirm. Refresh Farhana’s existing faculty session and check that ordinary profile access remains while the Head label disappears.
3. In `/admin/faculty`, edit Rafi’s revised limit to blank, zero, and a positive number. As Mitu, browse `/student/research-cells` and check the configured labels. Verify that both cells can list Rafi, contact and employee fields are absent, and no submission or reservation action appears.
4. Deactivate and reactivate a cell. Verify disappearance and return in student discovery, preserved affiliations, and an empty Head appointment after reactivation.
5. Deactivate a Head’s faculty account and verify the signed-in faculty browser returns to login on refresh. Verify that student discovery filters the inactive account. Reactivate it and verify that the old session still fails and a fresh sign-in has no Head appointment.
6. As Arif, open `/student/faculty` and confirm that unaffiliated Sara remains visible. Verify the original application form and history flow with the legacy group. Mitu should still be ineligible for legacy submission.

To exercise local faculty provisioning separately, stop the development server with Ctrl+C, keep the isolated `DATABASE_URL` set, and run `npm.cmd run db:create-faculty`. Read the displayed absolute target path, type `CREATE` only for the intended database, and use a fictional email and unique employee code. Enter and confirm the disposable password at the masked prompts. The CLI is for authorized local operators, and refuses collisions without changing the account. For real provisioning, use the institution’s approved credential delivery procedure.

When finished, stop the development server with Ctrl+C, run `Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue` and `Remove-Variable researchDemoDb -ErrorAction SilentlyContinue`, or close the isolated terminal. The database stays available for later review.

## Production build

```powershell
npm run build
npm run start
```

`.env` must exist before `npm run build`. In production mode the session cookie is marked Secure, which browsers accept on `http://localhost` but not on other plain-HTTP addresses. Serve the application over HTTPS for any non-local use.

## Testing and verification

```powershell
npm run lint        # ESLint
npm run typecheck   # Generates Next.js route types, then runs TypeScript checks
npm run db:validate # Prisma schema validation
npx prisma migrate status
npm run db:verify   # Run only against an isolated, freshly seeded demo database
npm run build       # Production build
```

Browser-based end-to-end tests used during development are not included in this repository.

## MVP assumptions

These values are prototype assumptions, not confirmed university policy. Most are defined in `src/config/academic.ts`.

| Assumption | Current value |
|---|---|
| Default minimum completed credits | 105, enabled |
| Default minimum CGPA | 0.00 stored, disabled |
| Required thesis group size | 3 active members |
| Who may submit a supervisor application | The active group leader only |
| Supervisor selection methods | Minimum CGPA, Interview, Proposal review |
| Minimum CGPA check | Applied to every member individually, not the group average |
| Supervision capacity | Reduced by accepted applications only; pending applications do not consume capacity |
| Active applications per group | One at a time (pending, under review or accepted) |
| Display time zone | Asia/Dhaka |
| Session lifetime | 12 hours (`src/config/auth.ts`) |

## Known limitations

- No faculty review, acceptance, rejection or withdrawal yet, so a pending application blocks the group until those features exist.
- Students do not yet have a Team page or student-facing team actions. The original workflow uses seeded legacy groups.
- Academic information is self-reported. The eligibility policy is global and does not vary by semester or department.
- No login rate limiting, password reset or university single sign-on.
- SQLite is suitable for a single-server prototype, not a multi-server deployment.
- `npm audit` reports an advisory in a dependency of the Prisma CLI (a development tool). The suggested automatic fix downgrades Prisma and is not applied.
- In development mode, opening `/` logs a harmless redirect validation warning.
- Students who leave a group cannot see that group's earlier applications.

## Roadmap

Revised Thesis Proposal Submission and Research Cell Head Review and Supervisor Allocation are deployed to the working database. The coordinator accepted both milestones using combined Project Owner manual and automated evidence. Continuing supervision management, supervisor reassignment, previous-period membership release, persistent drafts and Thesis A/B/C progression remain deferred. Institutional Data Setup and Configuration remains a future finalization task. See the [requirements](docs/REQUIREMENTS.md).

## Revised proposals (Project Owner verification)

Approved students can use **Proposals** to inspect readiness and view attempts in which they participated. The leader of a current managed team can submit during the proposal window if all participants meet the global academic policy. Proposed academic values are provisional. CSE 400 and Thesis are displayed on the form, and an absent phone number does not block submission. Names and roles are shown to authorized participants. Student IDs and contacts are visible only to the corresponding student.

Submission locks the roster, cancels pending team invitations and records an immutable snapshot. Preference selection requires an active affiliated faculty member whose revised limit is blank or positive, plus an active cell with a current Head. A preference reserves no place. A leader can withdraw a submitted proposal even after the window closes. Participation is released, while the proposal and cancelled invitations remain in history. A new attempt requires a fresh roster and valid selections. Previous-period teams remain read-only and their memberships may still prevent creating a new team. Legacy **My applications** continues independently under its existing screening and capacity rules.

Run the following from the repository root in a new Windows PowerShell terminal. This creates a disposable ten-migration database and launches the app with that database. Use another free port if 3002 is in use.

```powershell
$proposalDemoDb = "prisma/i-owner-$([guid]::NewGuid()).db"
if (Test-Path -LiteralPath $proposalDemoDb) { throw "Demo database already exists." }
$env:DATABASE_URL = "file:./$proposalDemoDb"
node -e "const DB=require('better-sqlite3'); const p=process.env.DATABASE_URL.slice(5); if(!/^\.\/prisma\/i-owner-[a-f0-9-]{36}\.db$/.test(p)) throw Error('Unexpected demo target'); new DB(p).close();"
if ($LASTEXITCODE) { throw "Isolated database initialization failed." }
.\node_modules\.bin\prisma.cmd migrate deploy
if ($LASTEXITCODE) { throw "Migration failed." }
.\node_modules\.bin\prisma.cmd migrate status
if ($LASTEXITCODE) { throw "Unexpected migration status." }
.\node_modules\.bin\prisma.cmd migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
if ($LASTEXITCODE) { throw "Schema alignment failed." }
npm.cmd run db:generate
if ($LASTEXITCODE) { throw "Prisma Client generation failed." }
$proposalDemoPassword = Read-Host "Enter a disposable student and faculty password of at least 12 characters" -AsSecureString
try {
    $env:SEED_USER_PASSWORD = [pscredential]::new("demo", $proposalDemoPassword).GetNetworkCredential().Password
    npm.cmd run db:seed
    if ($LASTEXITCODE) { throw "Demo seed failed." }
    node prisma/setup-proposal-demo.mjs
    if ($LASTEXITCODE) { throw "Proposal fixture setup failed." }
} finally {
    Remove-Item Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable proposalDemoPassword -ErrorAction SilentlyContinue
}
Write-Output "Isolated database: $proposalDemoDb"
npm.cmd run db:create-admin
if ($LASTEXITCODE) { throw "Administrator setup failed." }
npm.cmd run dev -- --hostname 127.0.0.1 --port 3002
```

At the masked Administrator prompt, choose `proposal-admin@gub-thesis.test` and a separate disposable password. At `http://127.0.0.1:3002/login`, the other accounts use the shared disposable password entered during setup.

| Student accounts | Starting state |
| --- | --- |
| `proposal1@gub-thesis.test` (`PROPOSAL-1`) | Eligible solo leader, no phone, pending invitation to Student 8 |
| `proposal2@gub-thesis.test`, `proposal3@gub-thesis.test` (`PROPOSAL-2`, `PROPOSAL-3`) | Eligible pair, Student 2 leads |
| `proposal4@gub-thesis.test` through `proposal6@gub-thesis.test` (`PROPOSAL-4`–`PROPOSAL-6`) | Eligible trio, Student 4 leads |
| `proposal7@gub-thesis.test` (`PROPOSAL-7`) | Ineligible solo leader |
| `proposal8@gub-thesis.test` (`PROPOSAL-8`) | Eligible, ungrouped, unrelated to submitted rosters |
| `proposal9@gub-thesis.test` (`PROPOSAL-9`) | Eligible leader of an archived-period team |
| `arif.hasan@gub-thesis.test` (`TEST-2201`) | Legacy team leader, with an existing pending legacy application |

**Demo Applied Computing** has Dr. Farhana Islam (`farhana.islam@gub-thesis.test`, `TEST-F101`) as Head with no configured numerical limit. Dr. Kamal Uddin (`kamal.uddin@gub-thesis.test`, `TEST-F102`) is an affiliate with a limit of zero. **Demo Methods** has an affiliate and no Head. **Demo Systems** has Farhana as Head. **Demo Inactive Cell** is inactive. The current proposal window opens two hours before setup and closes 24 hours after setup. There is also a closed archived period.

1. As Student 2, open `/student/proposals/new`, choose Demo Applied Computing and Farhana, and submit a proposal. As Student 3 in a separate browser profile, verify that the proposal is visible and that only their own contact details appear. Open that same proposal URL as Student 8 and verify access is denied.
2. During the active proposal, verify Student 2 cannot invite or transfer leadership and Student 3 cannot leave the team at `/student/team`. As Student 1, submit a separate solo proposal and verify that Student 8’s invitation is cancelled.
3. As Student 2, withdraw with confirmation, use **Reuse text for a new attempt**, select the cell and supervisor again and submit. Verify both attempts remain in history with their own statuses and contents.
4. Verify Student 7 is blocked by eligibility and Student 9 by period association. Check that Demo Methods and Kamal are unavailable for selection. To check the closing boundary or withdrawal after closing, use `/admin/academic-periods` to set the current closing date in the past and confirm the schedule change.
5. As Arif, verify the pending legacy application remains in `/student/applications`. Verify **Faculty directory** and **Research cells** remain available.

Stop the server with Ctrl+C. Run `Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue` and `Remove-Variable proposalDemoDb -ErrorAction SilentlyContinue`, or close the isolated terminal. Retain the database for follow-up.

After seeding a fresh isolated database, run `node prisma/verify-proposals.mjs <isolated-baseline>` for backend checks. After a production build, run `node prisma/verify-proposal-http.mjs <isolated-baseline>` for HTTP checks and add `--browser` for the Chrome workflow. Each verifier makes its own disposable copy.

## Research Cell review (Project Owner verification)

Only a current Head of an active cell can read its review queue or record a decision. Starting review is explicit. Approval and rejection require confirmation and a declaration of offline academic consultation. Rejection requires student-visible feedback. An alternative supervisor requires a student-visible explanation and a declaration that the supervisor and all participants agreed offline. A Head can confirm themselves only if originally preferred and after declaring consultation with another relevant faculty member. These declarations record the decision-maker’s account and the rules are provisional. No academic override is available to Administrators.

Approval checks the active roster, approved accounts, current global eligibility, disclosure requirements, active affiliation and confirmed workload in one transaction. It creates one authoritative continuing thesis record per managed team. Workload includes unended continuing records and known legacy final allocations across periods, counted once per team. The legacy application capacity calculation remains separate. Pending preferences reserve no allocation. A zero revised limit blocks new allocations, and lowering the limit preserves existing ones.

Confirmed rejection or student-led withdrawal during pre-approval review releases the pending claims and retains proposal history. Reapplication creates a new attempt. Approval creates continuing participation and releases the pending claims in the same transaction, preserving the ordinary roster lock. Archived proposals remain in their original period without retroactive enrollment.

Use a fresh isolated database to rehearse the review workflow with fictional accounts. Run these PowerShell commands from the repository root and choose a disposable password for the fictional accounts.

```powershell
$reviewDemoDb = "prisma/i-owner-$([guid]::NewGuid()).db"
if (Test-Path -LiteralPath $reviewDemoDb) { throw "Demo database already exists." }
$env:DATABASE_URL = "file:./$reviewDemoDb"
node -e "const DB=require('better-sqlite3'); const p=process.env.DATABASE_URL.slice(5); if(!/^\.\/prisma\/i-owner-[a-f0-9-]{36}\.db$/.test(p)) throw Error('Unexpected demo target'); new DB(p).close();"
if ($LASTEXITCODE) { throw "Isolated database initialization failed." }
.\node_modules\.bin\prisma.cmd migrate deploy
if ($LASTEXITCODE) { throw "Migration failed." }
.\node_modules\.bin\prisma.cmd migrate status
if ($LASTEXITCODE) { throw "Unexpected migration status." }
.\node_modules\.bin\prisma.cmd migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
if ($LASTEXITCODE) { throw "Schema alignment failed." }
npm.cmd run db:generate
if ($LASTEXITCODE) { throw "Prisma generation failed." }
$reviewSecret = Read-Host "Enter a disposable student and faculty password of at least 12 characters" -AsSecureString
try {
    $env:SEED_USER_PASSWORD = [pscredential]::new("demo", $reviewSecret).GetNetworkCredential().Password
    npm.cmd run db:seed
    if ($LASTEXITCODE) { throw "Demo seed failed." }
    node prisma/setup-proposal-demo.mjs
    if ($LASTEXITCODE) { throw "Proposal fixtures failed." }
    node prisma/setup-review-demo.mjs
    if ($LASTEXITCODE) { throw "Review fixtures failed." }
} finally {
    Remove-Item Env:SEED_USER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable reviewSecret -ErrorAction SilentlyContinue
}
Write-Output "Isolated database: $reviewDemoDb"
npm.cmd run db:create-admin
if ($LASTEXITCODE) { throw "Administrator setup failed." }
npm.cmd run dev -- --hostname 127.0.0.1 --port 3002
```

Use `review-admin@gub-thesis.test` with a separate disposable password at the masked Administrator prompts. Open `http://127.0.0.1:3002/login` and use the shared disposable password for the fictional faculty and students.

| Faculty login | Starting authority and workload |
| --- | --- |
| `farhana.islam@gub-thesis.test` | Head of Demo Applied Computing and Demo Systems, no revised limit |
| `rafi.qadir@gub-thesis.test` | Head of Demo Methods, ordinary affiliate of Demo Applied Computing |
| `kamal.uddin@gub-thesis.test` | Ordinary affiliate of Demo Applied Computing with one configured place |
| `sara.noor@gub-thesis.test` | Ordinary affiliate of Demo Applied Computing, eligible alternative and potential replacement Head |

1. As Farhana, open `/faculty/review` and the Demo Applied Computing queue. Use **Demo review proposal 2** for preferred allocation to Kamal. Open the proposal and verify it remains Submitted, choose **Start review**, then confirm approval and offline consultation. As Kamal, open `/faculty/supervision` to see the team without access to the review detail. As the ordinary participant `proposal3@gub-thesis.test`, check the decision and confirmed supervisor under `/student/proposals`.
2. Open **Demo review proposal 4**. Confirm Kamal has no remaining place. Select Sara, enter the alternative reason, and declare the offline agreement and consultation. Use **Demo review proposal 1** to try preferred Head self-allocation as Farhana with the additional consultation confirmation.
3. Start review on **Demo review proposal 12**. Cancel a confirmation, then record a rejection with feedback. As `proposal12@gub-thesis.test`, view the feedback and use **Reuse text for a new attempt**. Start review on **Demo review proposal 13** and withdraw as `proposal13@gub-thesis.test`. Confirm that the review initiation and proposal remain in history.
4. As Rafi, verify Demo Methods is available and opening a copied Applied Computing proposal URL is denied. Start **Demo review proposal 14** as Farhana. In `/admin/research-cells`, replace Farhana with Sara as Head of Applied Computing. Refresh Farhana’s existing review tab to confirm access is revoked. As Sara, continue the review and check that Farhana remains the original initiator.

Stop the server with Ctrl+C and run `Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue`, or close the isolated terminal. Retain the database for follow-up. For repeatable verification on a freshly seeded isolated database with all migrations from this checkout applied, run `node prisma/verify-review.mjs <isolated-baseline>`. After a production build use `node prisma/verify-review-http.mjs <isolated-baseline>` and add `--browser` to run the Chrome workflow. Each verifier creates its own disposable copy.

## Continuing thesis participation

To verify the continuing participation foundation, use a disposable database with all 14 migrations applied. The working database received the three Milestone K migrations in K7.1. The isolated Project Owner commands above replay the migrations and set up the review fixtures.

- **Faculty → Confirmed supervision** lists current assignments. Open a thesis to see its current roster and leadership, research topic, original preference and initial allocation.
- **Student → Current thesis** shows the team, current supervisor and originating period to a current continuing participant. **Proposals** retains the original decision and initial supervisor for the historical participants. Later entrants do not inherit that history.
- The migration backfills approved allocations with consistent decisions and rosters using the recorded allocation time. It rejects ambiguous memberships, duplicate claims, legacy conflicts and unexplained endings. Legacy applications are not converted.

For backfill verification, run `node prisma/verify-continuing-backfill.mjs <J-recovery> <J-populated> <K-recovery-copy> <K-fresh> <K-populated-copy>`. The first two databases must be on the J schema. Create approved solo, pair and trio cases in the populated baseline using the J review workflow on a separate disposable database. The last three must already have all 12 migrations applied. The script checks preservation and runs destructive probes only on its own disposable copies.

## Research topic revisions and exceptional transfers

For manual verification, use a disposable database with all 14 migrations applied.

1. From **Faculty → Confirmed supervision**, open an assigned ongoing thesis. Enter the new title, description and reason, confirm the offline discussion, and save. The latest revision becomes the current topic. Earlier revisions and the original proposal remain available in their respective histories.
2. From **Administrator → Continuing theses**, open the source team and submit a transfer case. Select the member and receiving team. If the member is the source leader, select an eligible remaining replacement. Transfers are limited by provisional policy to ongoing teams in the same original period and research cell, including archived periods. The source must retain a member and the destination may have at most three.
3. Each required supervisor opens the case from **Confirmed supervision** and approves or rejects it. A shared supervisor decides once. Rejection requires feedback. An Administrator still has to confirm **Execute transfer**. If the case goes stale, cancel with a reason and create a new case.
4. The student can check **Current thesis** for their receiving team, current topic and own completed transfers. Proposal history remains tied to the original submitted roster. Transfer reasons and supervisor feedback are visible in the protected case only.

Execution changes both membership and continuing participation intervals atomically. It preserves the original proposals, both supervisors and both occupied supervision places. It does not count as withdrawal.

Run `node prisma/verify-topics-transfers.mjs <seeded-isolated-baseline>` for backend and independent-process checks. After building, run `node prisma/verify-topics-transfers-http.mjs <seeded-isolated-baseline>` for HTTP checks and rerun with `--browser` for Chrome. Use a freshly seeded isolated baseline with all 14 migrations. Each verifier creates its own test copy. The read-only migration preservation check is available as `node prisma/verify-transfer-migration.mjs` with the recovery, rehearsal and fresh paths from the handoff.

## Supervisor reassignment and individual withdrawal

Use an isolated database with all 14 migrations for reassignment and withdrawal verification.

1. **Reassignment.** An Administrator opens a case from **Continuing theses**. The current Head of the thesis’s active Research Cell can reject with an explanation or assign an active affiliated supervisor with sufficient faculty-wide capacity after offline consultation. The Head cannot assign themselves. Approval updates supervision immediately. The original preference, initial allocation, proposal, topic history, and roster are preserved. Existing transfer approvals become stale if the assignment changes.
2. **Individual withdrawal.** After offline discussion, the student contacts the Administrator. The Administrator selects the exact participant, records the reason and consultation, and confirms. A departing leader needs an active, approved replacement if teammates remain. Their continuing thesis and supervision place remain active. For the final participant, the Administrator confirms an administrative ending that releases capacity and records the ending separately from academic completion.
3. **Withdrawal intervention.** The first individual continuing withdrawal does not require clearance. The second and every later one require Administrator clearance before new thesis admission. **Withdrawal interventions** shows the history and records a reason supporting clearance of the latest qualifying withdrawal. Transfers and pre-approval withdrawals do not count. Clearance leaves ordinary admission requirements in force.

Students see their current assigned supervisor and permitted personal history in **Current thesis**. The original proposal still shows the original preference and initially allocated supervisor. Former supervisors lose current management access after reassignment. Former participants keep their permitted history.

These are provisional software policies. Formal stages, successful completion, grading, registration, and communication are deferred. Run `node prisma/verify-thesis-interventions.mjs <seeded-K4-baseline>` for backend and independent-process checks. After building, use `node prisma/verify-thesis-interventions-http.mjs <seeded-K4-baseline>` for production HTTP and add `--browser` for Chrome. Each verifier creates isolated test copies.

## Milestone K manual acceptance (K6)

The Project Owner inspected the initial K6 workflows and authorized working-database deployment based on that inspection and the automated verification. Comprehensive scenario-by-scenario manual testing is deferred to Milestone N. The K6 database and its testing changes are preserved for follow-up. See the [development handoff](docs/DEVELOPMENT_HANDOFF.md) for the deployment and verification record.

Use the prepared, isolated 14-migration database. The Administrator is `transfer-admin@example.test`. Faculty and students below use `@gub-thesis.test`. All of these demo accounts use the disposable password for this fixture. For the prepared Windows fixture, open PowerShell at the repository root when K6 is authorized:

```powershell
$fixture = Get-Content -LiteralPath 'out/k6-acceptance.json' -Raw | ConvertFrom-Json
if ($fixture.database -notmatch '^prisma/i-owner-[a-f0-9-]{36}\.db$' -or
    !(Test-Path -LiteralPath $fixture.database -PathType Leaf)) { throw 'Expected the prepared K6 database.' }
$demoPassword = Get-Content -LiteralPath 'out/k6-acceptance.password.dpapi' | ConvertTo-SecureString
Set-Clipboard -Value ([pscredential]::new('K6', $demoPassword).GetNetworkCredential().Password)
Remove-Variable demoPassword
$env:DATABASE_URL = "file:./$($fixture.database)"
try {
    npm.cmd run dev -- --hostname 127.0.0.1 --port 3002
} finally {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
}
```

Open `http://127.0.0.1:3002/login`. Use separate browser profiles for actors whose sessions must remain signed in. Clear the clipboard with `Set-Clipboard -Value ' '` after use. If port 3002 is occupied, choose a free port and open that port in the browser. Use Ctrl+C to stop the foreground server.

| Scenario | Work through in order |
| --- | --- |
| Proposal handoff | As `farhana.islam`, approve **Demo review proposal 1** in Applied Computing with Farhana as the original preference and confirm the additional consultation. As `proposal1`, check **Current thesis** and the continuing Team roster lock. |
| Topic and different-supervisor leader transfer | As `kamal.uddin`, revise the topic of **Demo Proposal Pair**. In the Administrator’s thesis detail, move leader `proposal2` to **Demo Review Team 12**, naming `proposal3` as the source replacement leader. Kamal and `sara.noor` approve separately. The Administrator executes. Student 2 should see the receiving thesis and keep access to the Pair’s original proposal. Team 12’s original proposal remains private to its submitted roster. |
| Shared supervisor and missing or rejected approval | Move `proposal5` from **Demo Proposal Trio** to **Demo Review Team 14**. Before approval, check that execution is unavailable. Sara approves for both teams, and the Administrator executes. Next submit a transfer for `proposal6` between those same teams. Reject it as Sara with feedback and check the terminal case. |
| Reassignment with a ready transfer | The transfer of `proposal18` from **Demo Reassignment Source** to **Demo Review Team 16** starts ready. Open a reassignment for Team 16 and approve it as Farhana with `rafi.qadir` as the replacement. Check that the ready transfer is now stale. Farhana’s existing session should lose the Team 16 supervision page. Rafi gains it. Cancel the stale case and create a new one if testing fresh Sara and Rafi approvals. |
| Individual and final withdrawal | After the shared-supervisor scenario, record `proposal6`’s individual withdrawal from the Trio. Check that its remaining team and supervision stay active and Student 6 loses current-thesis access. Separately, withdraw `proposal15` from **Demo Review Team 15** in Methods and confirm administrative ending. The team should disappear from Rafi’s ongoing supervision list. |
| Intervention and legacy | `proposal13` starts with two recorded individual withdrawals and an active hold. Check **Current thesis** and try creating a team. As Administrator, record clearance in **Withdrawal interventions**. Repeat the admission check. As `arif.hasan`, confirm that Team Meghna’s pending legacy application is still available. |

The automated lifecycle verifier covers the full repeated-withdrawal sequence across separate admissions, including a fresh hold after clearance. Independent-process contention and forced rollback are also automated and need no manual reproduction. Run `node prisma/verify-supervision-lifecycle.mjs` to repeat the connected lifecycle on a separate copy.

To regenerate the manual fixture, provide `prisma/setup-supervision-demo.mjs` with either the seeded K4 fresh baseline `prisma/k4-fresh.db` or a new database named `prisma/k6-seed-<GUID>.db`. For the latter, create the empty SQLite file, run Prisma deploy and generate, and run the standard demo seed on that file. Supply a disposable `SEED_USER_PASSWORD` from a masked prompt using the earlier setup pattern, then run `node prisma/setup-supervision-demo.mjs <baseline>`. It outputs the new database path and ready case ID. It creates its own copy and uses the supplied password for the seeded fictional accounts. Clear the environment variable after setup.

## License

No license has been selected. All rights reserved by the project authors.
