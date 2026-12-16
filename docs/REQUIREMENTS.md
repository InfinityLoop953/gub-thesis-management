# GUB Thesis Management System requirements

## Implemented functionality

- Students self-register with full name, student ID, email, phone, password and password confirmation. Server-side validation and database uniqueness protect email and student ID, including concurrent submissions. Public registration creates only student accounts and stores only a bcrypt password hash.
- Registrations start pending. Administrators sign in, see pending registrations and approve them. Approval persists across restarts. Pending students cannot sign in or access protected functionality. Approved active students can access the student dashboard.
- Account activation, account approval and academic eligibility are independent. Students supply their own academic information, and administrators verify the account. Missing academic information blocks eligibility and application submission.
- Approved, active students can edit their own department, completed credits and CGPA. Account identity fields are read-only.
- Administrators can set one global academic eligibility policy and independently enable or disable minimum credits and CGPA. Complete academic information is required regardless of the switches. The dashboard, group checks and application submission use the current stored policy.
- Existing student and faculty access and historical application records are preserved. The original prototype still uses pre-created groups, supervisor-specific criteria and leader-only submission.

## Approved academic period design

- Each period has a unique calendar year and semester. The semester options are Spring, Summer and Fall.
- A period begins as a draft. An Administrator explicitly makes it current. Publishing a replacement archives the previous current period in the same transaction. An Administrator can also archive the current period and leave the current slot empty. Archived periods are retained and read-only. The semester and year are fixed after publication.
- Drafts may have incomplete schedules. The current period requires both team formation timestamps, the team reorganization deadline and both proposal submission timestamps. Each opening must precede its own closing. The windows may overlap, dates may overlap across periods, and the reorganization deadline may extend beyond either closing.
- Administrators enter minute-precision Asia/Dhaka times. The system stores UTC instants. A window opens at its opening timestamp and closes at its closing timestamp. The reorganization deadline is passed at its exact timestamp. Team changes after submission or approval need separate permission rules.
- Administrators may extend, shorten or reopen current windows. Stale edits and stale current-period decisions are rejected. The Administrator interface must require confirmation before replacement or archiving.
- Administrators can create and edit drafts, publish and replace the current period, archive without replacement, and view archived details. The student dashboard displays the current schedule for approved active students regardless of academic eligibility. The Project Owner accepted these workflows on an isolated database, and the working database has the academic period migration.
- The original application workflow runs without academic period restrictions. Student Team Formation and revised proposal submission use the published period schedule. Schedule rules for continuing Thesis A/B/C offerings and academic review remain future work.

## Student Team Formation

- A managed team is linked to the current academic period. One to three members, including solo participation, is a provisional software rule. An active student can belong to only one team globally, and each live managed team has exactly one active leader.
- Leaders invite by exact student code. Recipients must explicitly accept. The backend checks current eligibility, account access, capacity and scheduling. It retains invitation outcomes and separate membership intervals when students leave and rejoin. Cross-batch participation needs no batch filter.
- New team creation and first-time admission require the formation window. After formation closes and before the reorganization cutoff, admission to an existing team is limited to former managed-team members from that same period with no active membership. Departures, transfers and solo dissolution stop at the reorganization cutoff even if formation remains open. Leaving does not guarantee admission. Previous-period and legacy rosters, application history and supervisor allocations are protected.
- Approved, active students use `/student/team` to create a solo team, search by exact student code, manage invitations, review membership history and confirm allowed roster changes. The dashboard links to the Team page and summarizes the current roster and period. The coordinator accepted the implementation based on automated verification and Project Owner testing of most workflows in isolation. The working database has the student-teams migration. Managed teams submit through the revised proposal workflow. The original prototype retains its three-member legacy rule.

## Faculty and Research Cell Management

The Project Owner completed and accepted all prescribed H5 manual verification scenarios. The Research Cell migration is applied to the working database.

- Administrators manage cells, faculty institutional profiles and supervision settings. A cell may have multiple affiliations and at most one appointed Head, who must be affiliated and active. Faculty may provisionally affiliate with and lead several cells. These are software design choices pending institutional confirmation.
- Deactivating a cell clears the appointment and retains its affiliations. Faculty deactivation clears appointments and existing sessions while preserving affiliations, application history and allocations. Reactivation does not restore appointments. Faculty can edit their own research interests.
- Approved active students can browse active cells and active affiliated faculty. Browsing has no team, academic period or eligibility prerequisite and creates no selection, proposal, reservation or allocation. The legacy directory remains available to unaffiliated faculty under the original rules.
- The optional revised limit is faculty-wide and measured in teams. Blank sets no numerical limit, zero sets no new allocations, and a positive value sets a limit for later enforcement. Legacy capacity and screening keep their existing behavior. Continuing team workload rules are deferred.

## Revised Thesis Proposal Submission

Revised Thesis Proposal Submission is deployed to the working database. The Project Owner exercised most I5 scenarios and reported readiness to proceed. The coordinator accepted the combined manual and automated evidence. A current leader submits for one to three eligible, active and approved students during the current team's open proposal window, with an active research cell and its current Head. The preferred supervisor must be an active affiliate whose revised limit is blank or positive. Legacy screening is informational. Preferences do not reserve capacity.

- Revised proposals and participant snapshots are separate from legacy applications. One active team proposal and one unreleased revised participation per student are enforced by partial unique indexes. Both submission paths check for conflicting participation. Submitted proposals lock the roster and cancel pending invitations. Student views grant access by historical participation and show contact fields only to their owner.
- A leader may withdraw a submitted proposal with confirmation even after closing or period archival. Withdrawal releases participation atomically and preserves the historical attempt. A new attempt requires current eligibility and a fresh roster and selection. Previous-period rosters remain read-only. Proposal withdrawals are separate from continuing thesis withdrawals.
- CSE 400, Thesis course type and nullable phone are provisional. Institutional Data Setup and Configuration is a future finalization task, including official cells, real credentials, course and stage definitions, and screening policy. Persistent proposal drafts and previous-period membership release remain deferred.

## Research Cell Head Review and Supervisor Allocation

The review and allocation workflow is deployed to the working database. A current Head starts review explicitly and records a confirmed decision. Only the current Head of the stored active cell can review its proposals. Approval and rejection require an offline consultation declaration. Rejection also requires student-visible feedback. The current leader can withdraw a submitted or under-review proposal, with historical participation retained and active claims released.

- Approval checks the current roster, participants, policy, active supervisor affiliation and confirmed workload. It keeps the original preference and creates one continuing thesis record per managed team. An alternative supervisor requires a student-visible explanation and an offline agreement declaration. Preferred Head self-allocation requires consultation with another relevant faculty member. These are provisional software rules.
- Continuing workload counts distinct teams with unended revised allocations and known still-active legacy final allocations across periods. Pending preferences reserve no capacity. Legacy application capacity stays separate. Archived proposals retain their original period without retroactive enrollment.
- Continuing supervision changes after approval follow the reassignment, withdrawal and exceptional transfer rules below. Academic completion and continuing Thesis A/B/C progression remain deferred.

## Continuing participation foundation

- `GroupMember` remains authoritative for team membership and leadership. `ContinuingThesisParticipant` records academic participation intervals linked to the exact membership and permits only one active continuing participation per student.
- On approval, the decision, allocation, continuing participation and release of pending proposal claims commit together. Original proposals, participant snapshots and historical access are preserved. An approved proposal stays approved when someone later leaves the continuing team.
- Original preference, initial allocation and current supervisor assignment are distinct. The current supervisor can read the live roster and initial proposal context in **Confirmed supervision**. A current participant can see their thesis, supervisor and originating period in **Current thesis**. Joining later does not grant access to the original proposal.
- The continuing participation model, topic revisions, exceptional transfers, supervisor reassignment and withdrawal intervention were deployed to the working database in K7.1.

## Research topic revisions and exceptional transfers

- The currently assigned active supervisor may revise the topic of an ongoing thesis after offline discussion with the team. Each revision records title, description, reason, supervisor and date. The original approved material and previous revisions are preserved. Editing against an older revision requires a reload.
- An Administrator submits the exact transfer case. The source and receiving supervisors must approve, with one approval when the supervisor is shared. A rejection requires feedback. The Administrator may cancel an open case with a reason or explicitly execute after all approvals. Changes to the proposal require a new case. Approval never executes a transfer.
- Provisional software policy limits transfers to ongoing teams in the same original academic period and research cell. That period may be archived. The student must be active, approved, eligible and free of conflicting participation. The receiving team may have at most three participants. The source keeps at least one participant, and a transferring leader requires an approved eligible replacement. The receiving leader stays in place.
- Execution rechecks authority, approvals, live rosters, capacity and management revisions. A stale case must be cancelled and resubmitted. The transaction closes the source intervals and creates destination intervals while preserving the original proposals and both allocations. A transfer does not count as withdrawal or change supervision workload.
- Students can see their current team, appropriate topic history, and their completed transfers. Only original participants retain access to submitted proposal history. Transfer reasons and supervisor feedback remain with the authorized supervisors and Administrators.
- Transfer case history displays the recorded replacement-leader plan. Current leadership is displayed in the live roster, where later changes can be represented accurately.
- K4 adds exceptional supervisor reassignment, individual continuing withdrawal, and Administrator clearance. Formal stage progression and communication remain deferred.

## Supervisor reassignment and withdrawal intervention

- Administrators initiate or cancel exceptional reassignment cases. The current Head of the thesis’s active cell decides. Approval requires consultation and an active affiliated replacement with available revised capacity. The Head cannot appoint themselves. Approval moves the occupied place atomically and preserves the original preference, initial allocation, thesis identity, topic revisions, and participation. An unavailable outgoing supervisor does not end the thesis. A case can wait for an active Head.
- Administrators record individual withdrawals after offline consultation and explicit confirmation. The exact continuing and membership intervals end together. A departing leader needs an active, approved replacement if the team continues. The final withdrawal explicitly ends the thesis administratively and releases capacity. It records no academic completion outcome.
- The second and each later individual continuing withdrawal requires clearance before new admission. A recorded clearance covers one exact latest qualifying interval and preserves historical withdrawals. Transfers, rejected proposals, and pre-approval withdrawals do not count. Team admission, proposal submission and approval, legacy applications, and exceptional transfer check the restriction in their mutation paths. Ordinary history access, team departure, and invitation decline remain available.
- Current supervision is visible to the assigned supervisor. Students retain personal history and original proposal access while losing access based on former participation. Case explanations remain with authorized case viewers. These policies are provisional.

## Planned revised workflow

- **Roles.** Student, Faculty or Supervisor, and Administrator. Research Cell Head authority is an additional assignment for an active faculty account, scoped to a specific active cell.
- **Teams.** Students choose their own teammates. Solo and cross-batch participation are allowed, subject to eligibility. Students may reorganize within a designated period, with membership history retained. Supervisor-approved changes are planned for a later phase.
- **Applications.** Students form their teams and choose a preferred supervisor before submitting a proposal. A student can participate in only one active application. The Research Cell Head discusses applications with faculty offline and records approval or rejection. Rejections include visible review comments. Students can reapply, and historical applications are preserved.
- **Supervision capacity.** There is no mandatory fixed limit. Future limits are optional and configurable, and count active teams. Solo theses count as one team.
- **Academic progression.** Thesis is offered every semester. Thesis A, B and C span three semesters, with students at different stages in the same semester. Two withdrawals require administrative attention.
- **Communication.** Start with group text messages. File attachments and real-time messaging are future possibilities. Notifications, resources, announcements and administrative modules will be developed incrementally.
- **Proposal form.** Collect semester, academic year, course code CSE 400, course type, each member's name, student ID, email and phone, proposed title, problem statement, motivation, intended research cell and preferred supervisor at the appropriate stages.

## Provisional assumptions and open decisions

- Team size is provisionally one to three. The team leader is expected to submit on behalf of the team. Solo students submit their own applications.
- Team reorganization dates, online approval after the deadline, progression and exception rules, and exact proposal field timing are open.
- Existing team size, faculty capacity and application review behavior remain in use during this milestone. Team formation, application redesign, Research Cell Head tooling, progression and communication are future work.
- The global prototype policy starts at 105 completed credits enabled and a minimum CGPA of 0.00 stored with the criterion disabled. These settings are provisional. Academic values are self-reported, and semester-specific or department-specific policy and changes during an approved thesis lifecycle remain open.
