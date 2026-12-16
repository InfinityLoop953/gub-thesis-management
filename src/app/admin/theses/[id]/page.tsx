import { Suspense } from "react";
import { notFound } from "next/navigation";
import { createTransfer } from "@/actions/continuing-theses";
import { openReassignment, withdrawParticipant } from "@/actions/thesis-interventions";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { TransferPlanFields } from "@/components/continuing-theses/TransferPlanFields";
import { ReassignmentList } from "@/components/continuing-theses/ReassignmentCases";
import { WithdrawalFields } from "@/components/continuing-theses/WithdrawalFields";
import { Facts, PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getAdminThesis } from "@/lib/continuing-theses/queries";
import { listReassignments } from "@/lib/continuing-theses/intervention-queries";
import { TEAM_CAPACITY } from "@/lib/student-teams/operations";

export const metadata = { title: "Manage continuing thesis" };

async function Content({ params }: PageProps<"/admin/theses/[id]">) {
  const user = await requireRole("ADMIN");
  const { id } = await params;
  const data = await getAdminThesis(id);
  if (!data) notFound();
  const { thesis, destinations } = data;
  const reassignments = await listReassignments({ id: user.id, role: "ADMIN" }, id);
  const members = thesis.participants.map(row => ({
    participationId: row.id, membershipId: row.membership.id, name: row.student.user.name, leader: row.membership.role === "LEADER",
  }));
  const topic = thesis.topicRevisions[0];
  return <DashboardShell name={user.name} role={user.role} heading={thesis.team.name}>
    <div className="mt-6 space-y-5">
      <PortalLink href="/admin/theses">Continuing theses</PortalLink>
      <Card title={topic?.title ?? thesis.title}>
        <Facts items={[
          ["Current supervisor", thesis.supervisorName],
          ["Research cell", thesis.proposal.researchCellName],
          ["Original period", `${SEMESTER_LABELS[thesis.proposal.semester]} ${thesis.proposal.academicYear}`],
          ["Status", thesis.endReason === "NO_PARTICIPANTS_AFTER_WITHDRAWAL" ? "Ended administratively after final withdrawal" :
            thesis.endedAt ? "Ended" : "Ongoing"],
        ]} />
        <p className="mt-3 whitespace-pre-wrap break-words text-sm">{topic?.description ?? thesis.proposal.problemStatement}</p>
      </Card>
      <Card title="Current participants">
        <ul className="space-y-2 text-sm">{thesis.participants.map(row => <li key={row.id} className="break-words">
          {row.student.user.name} · {row.membership.role === "LEADER" ? "Leader" : "Member"}
        </li>)}</ul>
      </Card>
      {!thesis.endedAt && <Card title="Propose a transfer">
        {thesis.participants.length < 2 ? <p className="text-sm">The source team must retain at least one participant.</p> :
          !destinations.some(row => row._count.participants < TEAM_CAPACITY) ? <p className="text-sm">No receiving team has an open place in the same original period and cell.</p> :
          <AcademicForm action={createTransfer.bind(null, id)} submit="Submit for supervisor approval">
            <TransferPlanFields participants={members} destinations={destinations.map(row => ({
              id: row.id, name: `${row.team.name} · ${row.supervisorName}`, available: row._count.participants < TEAM_CAPACITY,
            }))} />
          </AcademicForm>}
      </Card>}
      <Card title="Supervisor reassignment">
        <ReassignmentList cases={reassignments} base="/admin/theses/reassignments" />
        {!thesis.endedAt && !reassignments.some(row => row.status === "PENDING") && <div className="mt-3">
          <AcademicForm action={openReassignment.bind(null, id, thesis.managementRevision)} submit="Open reassignment case">
            <label className="block">Reassignment reason<textarea className={authInputClass} name="reason" rows={3} maxLength={2000} required /></label>
          </AcademicForm>
        </div>}
      </Card>
      {!thesis.endedAt && members.length > 0 && <Card title="Individual withdrawal">
        <AcademicForm key={thesis.managementRevision} action={withdrawParticipant.bind(null, id, thesis.managementRevision)} submit="Record individual withdrawal">
          <WithdrawalFields participants={members} />
        </AcademicForm>
      </Card>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/admin/theses/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
