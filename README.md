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
| Student dashboard: academic standing, credit progress, group, application status | Implemented |
| Faculty directory with search, profiles and requirement checks | Implemented |
| Supervisor application submission and My Applications page | Implemented |
| Faculty dashboard | Placeholder only (name and role) |
| Application review and decisions | Planned under the revised workflow |
| Application withdrawal | Planned |
| Group creation and invitations | Planned (groups are created by the seed script) |
| Topic approval and final thesis allocation | Planned |
| Other administration and notifications | Planned |

### Implemented student functionality

- **Registration:** create an account at `/register` with name, student ID, email, phone and password. An Administrator must approve the account before the student can sign in.
- **Academic profile:** approved, active students can edit their own department, completed credits and CGPA at `/student/profile`. Account identity fields are read-only. Academic information is self-reported.
- **Dashboard:** name, student ID, CGPA, completed credits, current general eligibility, credit progress when the criterion is enabled, thesis group members and completion, and the group's current application.
- **Faculty directory:** search by name or research interest; designation, research interests, selection method, minimum CGPA where applicable, capacity, remaining places and availability; a per-supervisor checklist explaining whether the group meets measurable requirements.
- **Applications:** the group leader can apply to a supervisor whose requirements are met, with research interests, group skills, motivation and an optional thesis idea. All active group members can view the group's application history and status.

### Implemented faculty functionality

- Sign-in, sign-out and a protected faculty dashboard placeholder. Faculty cannot access student pages or student data.

### Account approval

Sign in at `/login` as an active Administrator. At `/admin/dashboard`, use **Approve** beside a pending registration. The student can sign in after approval if the account is active. Pending and inactive accounts are also rejected when presenting an existing session. Approval verifies account access and leaves activation and self-reported academic information untouched.

### Thesis eligibility settings

An Administrator can open **Thesis eligibility settings** at `/admin/eligibility` and independently enable or disable the global minimum for completed credits and CGPA. The initial prototype policy enables **105 completed credits** and leaves **CGPA disabled** with a stored value of `0.00`. Both enabled thresholds are inclusive. Complete academic information is required even if both criteria are off. The application rechecks the current policy during submission and blocks eligibility when the policy is unavailable. Supervisors may apply additional requirements.

### Current supervisor application workflow

The existing prototype uses pre-created groups, the global eligibility policy, per-supervisor requirements and leader-only submission. A pending application appears in the group's history. Account approval is separate from thesis application decisions. Profile and policy changes affect new eligibility checks and preserve existing application records. The [revised requirements](docs/REQUIREMENTS.md) call for student-managed teams and Research Cell Head review in later phases.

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
2. Run `npx prisma migrate deploy` against the rehearsal copy, then check migration status, SQLite integrity and foreign keys. Compare the existing records and partial unique indexes with the backup.
3. Restore the intended working `DATABASE_URL` in your terminal and run `npx prisma migrate deploy`, `npm run db:generate` and `npx prisma migrate status`. Keep the recovery backup. Existing installations should retain their users, profile data and application history.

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
7. Sign in as **farhana.islam@gub-thesis.test**. The faculty dashboard placeholder is shown, and student pages redirect back to it.

To repeat the original application demonstration, create a new isolated demo database using the setup above.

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
- Thesis groups can only be created through the seed script.
- Academic information is self-reported. The eligibility policy is global and does not vary by semester or department.
- No login rate limiting, password reset or university single sign-on.
- SQLite is suitable for a single-server prototype, not a multi-server deployment.
- `npm audit` reports an advisory in a dependency of the Prisma CLI (a development tool). The suggested automatic fix downgrades Prisma and is not applied.
- In development mode, opening `/` logs a harmless redirect validation warning.
- Students who leave a group cannot see that group's earlier applications.

## Roadmap

The revised workflow and open decisions are documented in [requirements](docs/REQUIREMENTS.md). Upcoming work includes student-managed team formation, Research Cell Head review, final thesis allocation and notifications.

## License

No license has been selected. All rights reserved by the project authors.
