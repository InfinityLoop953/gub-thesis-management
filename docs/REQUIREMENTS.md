# GUB Thesis Management System requirements

## Current milestone requirements

- Students self-register with full name, student ID, email, phone, password and password confirmation. Server-side validation and database uniqueness protect email and student ID, including concurrent submissions. Public registration creates only student accounts and stores only a bcrypt password hash.
- Registrations start pending. Administrators sign in, see pending registrations and approve them. Approval persists across restarts. Pending students cannot sign in or access protected functionality. Approved active students can access the student dashboard.
- Account activation, account approval and academic eligibility are independent. Students supply their own academic information, and administrators verify the account. Missing academic information blocks eligibility and application submission.
- Preserve existing student and faculty access, application behavior and data. Keep the existing Next.js, Prisma and SQLite stack. Academic profile editing and configurable eligibility require separate approval.

## Revised working baseline

- **Roles.** Student, Faculty or Supervisor, Research Cell Head, and Administrator.
- **Eligibility.** Administrators can configure and independently enable or disable minimum completed credits and minimum CGPA. A complete academic profile is required even when criteria are disabled. Threshold values are open. The prototype's 105-credit rule is a development setting.
- **Teams.** Students choose their own teammates. Solo and cross-batch teams are allowed, subject to eligibility. Students may reorganize within a designated period. Later changes involve the supervisor. Preserve membership history in a later phase.
- **Applications.** Students form their teams and choose a preferred supervisor before submitting a proposal. A student can participate in only one active application. The Research Cell Head discusses applications with faculty offline and records approval or rejection. Rejections include visible review comments. Students can reapply, and historical applications are preserved.
- **Supervision capacity.** There is no mandatory fixed limit. Future limits are optional and configurable, and count active teams. Solo theses count as one team.
- **Academic progression.** Thesis is offered every semester. Thesis A, B and C span three semesters, with students at different stages in the same semester. Two withdrawals require administrative attention.
- **Communication.** Start with group text messages. File attachments and real-time messaging are future possibilities. Notifications, resources, announcements and administrative modules will be developed incrementally.
- **Proposal form.** Collect semester, academic year, course code CSE 400, course type, each member's name, student ID, email and phone, proposed title, problem statement, motivation, intended research cell and preferred supervisor at the appropriate stages.

## Provisional assumptions and open decisions

- Team size is provisionally one to three. The team leader is expected to submit on behalf of the team. Solo students submit their own applications.
- Team reorganization dates, online approval after the deadline, progression and exception rules, and exact proposal field timing are open.
- Existing team size, faculty capacity and application review behavior remain in use during this milestone. Team formation, application redesign, Research Cell Head tooling, progression and communication are future work.
