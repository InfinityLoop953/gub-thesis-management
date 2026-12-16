import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Facts } from "@/components/research-cells/Details";
import { StudentNav } from "@/components/student/StudentNav";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getCurrentStudentThesis, getStudentTransfers } from "@/lib/continuing-theses/queries";
import { getOwnWithdrawalHistory } from "@/lib/continuing-theses/intervention-queries";

export const metadata = { title: "Current thesis" };

async function Content() {
  const user = await requireRole("STUDENT");
  const [thesis, transfers, withdrawals] = await Promise.all([
    getCurrentStudentThesis(user.id), getStudentTransfers(user.id), getOwnWithdrawalHistory(user.id),
  ]);
  return <DashboardShell name={user.name} role={user.role} heading="Current thesis" nav={<StudentNav current="thesis" />}>
    <div className="mt-6 space-y-5">
      {withdrawals.hold && <Card title="Administrator clearance required">
        <p className="text-sm">Contact an Administrator before starting new thesis participation. Your existing academic history is available below.</p>
      </Card>}
      {thesis ? <><Card title={thesis.currentTopic.title}>
        <Facts items={[
          ["Team", thesis.team.name],
          ["Your role", thesis.role === "LEADER" ? "Leader" : "Member"],
          ["Current supervisor", thesis.supervisorName],
          ["Initial academic period", `${SEMESTER_LABELS[thesis.proposal.semester]} ${thesis.proposal.academicYear}`],
        ]} />
        <h3 className="mt-4 font-medium">Research description</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{thesis.currentTopic.description}</p>
      </Card>
      <Card title="Current participants">
        <ul className="space-y-1 text-sm">{thesis.participants.map(row => <li key={row.id} className="break-words">
          {row.student.user.name} · {row.membership.role === "LEADER" ? "Leader" : "Member"}
        </li>)}</ul>
      </Card>
      {thesis.topicHistory.length > 0 && <Card title="Topic revisions during your participation">
        <ol className="divide-y divide-border">{thesis.topicHistory.map(revision => <li key={revision.revision} className="space-y-1 py-3 text-sm">
          <p className="font-medium break-words">{revision.title}</p>
          <p className="text-muted">{revision.supervisorName} · {formatDhakaDateTime(revision.revisedAt)}</p>
          <p className="whitespace-pre-wrap break-words">{revision.description}</p>
        </li>)}</ol>
      </Card>}
      {thesis.supervisionHistory.length > 0 && <Card title="Supervision changes during your participation">
        <ul className="divide-y divide-border">{thesis.supervisionHistory.map(row => <li key={row.id} className="break-words py-2 text-sm">
          {row.outgoingSupervisorName} to {row.replacementSupervisorName}
          {row.decidedAt && <span className="block text-muted">{formatDhakaDateTime(row.decidedAt)}</span>}
        </li>)}</ul>
      </Card>}</> : <EmptyState title="No current continuing thesis">Your continuing thesis will appear here after allocation.</EmptyState>}
      {transfers.length > 0 && <Card title="Your completed transfers">
        <ul className="divide-y divide-border">{transfers.map(change => <li key={change.id} className="break-words py-2 text-sm">
          Moved from {change.sourceThesis.team.name} to {change.destinationThesis.team.name}
          {change.resolvedAt && <span className="block text-muted">{formatDhakaDateTime(change.resolvedAt)}</span>}
        </li>)}</ul>
      </Card>}
      {withdrawals.history.length > 0 && <Card title="Your withdrawal and clearance history">
        <ul className="divide-y divide-border">{withdrawals.history.map(row => <li key={row.id} className="space-y-1 break-words py-3 text-sm">
          <p className="font-medium">{row.teamName} · {row.title}</p>
          {row.endedAt && <p className="text-muted">Withdrawn {formatDhakaDateTime(row.endedAt)}</p>}
          {row.administrativeEnding && <p>Administrative ending after the final participant withdrew.</p>}
          {row.reason && <p className="whitespace-pre-wrap">{row.reason}</p>}
          {row.clearedAt && <p className="whitespace-pre-wrap">Cleared {formatDhakaDateTime(row.clearedAt)} · {row.clearanceReason}</p>}
        </li>)}</ul>
      </Card>}
    </div>
  </DashboardShell>;
}

export default function Page() {
  return <Suspense fallback={<DashboardLoading />}><Content /></Suspense>;
}
