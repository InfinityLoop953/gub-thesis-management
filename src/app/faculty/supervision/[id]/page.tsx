import { Suspense } from "react";
import { notFound } from "next/navigation";
import { saveTopic } from "@/actions/continuing-theses";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { authInputClass } from "@/components/auth/form-styles";
import { AcademicForm } from "@/components/continuing-theses/AcademicForm";
import { TransferList } from "@/components/continuing-theses/TransferCases";
import { Facts, PortalLink } from "@/components/research-cells/Details";
import { Card } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getSupervisedThesis } from "@/lib/continuing-theses/queries";
import { listSupervisorTransfers } from "@/lib/continuing-theses/transfer-queries";

export const metadata = { title: "Supervised thesis" };

async function Content({ params }: PageProps<"/faculty/supervision/[id]">) {
  const user = await requireRole("FACULTY");
  const { id } = await params;
  const thesis = await getSupervisedThesis(user.id, id);
  if (!thesis) notFound();
  const transfers = await listSupervisorTransfers(user.id, id);
  const current = thesis.topicRevisions[0] ?? { title: thesis.title, description: thesis.proposal.problemStatement, revision: 0 };
  return <DashboardShell name={user.name} role={user.role} heading="Supervised thesis">
    <div className="mt-6 space-y-5">
      <PortalLink href="/faculty/supervision">Confirmed supervision</PortalLink>
      <Card title={current.title}>
        <Facts items={[
          ["Team", thesis.team.name],
          ["Initial academic period", `${SEMESTER_LABELS[thesis.proposal.semester]} ${thesis.proposal.academicYear}`],
          ["Current supervisor", thesis.supervisorName],
          ["Allocated", formatDhakaDateTime(thesis.allocatedAt)],
        ]} />
        <h3 className="mt-4 font-medium">Research description</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{current.description}</p>
      </Card>
      <Card title="Current participants">
        <ul className="space-y-2 text-sm">
          {thesis.participants.map(participant => <li key={participant.id} className="break-words">
            {participant.student.user.name} · {participant.membership.role === "LEADER" ? "Leader" : "Member"}
          </li>)}
        </ul>
      </Card>
      <Card title="Initial proposal context">
        <Facts items={[
          ["Submitted title", thesis.proposal.title],
          ["Original preference", thesis.proposal.preferredFacultyName],
          ["Initially allocated supervisor", thesis.initialSupervisorName],
        ]} />
        <h3 className="mt-4 font-medium">Submitted problem statement</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{thesis.proposal.problemStatement}</p>
        <h3 className="mt-4 font-medium">Submitted motivation</h3>
        <p className="whitespace-pre-wrap break-words text-sm">{thesis.proposal.motivation}</p>
      </Card>
      <Card title="Revise research topic">
        <AcademicForm key={current.revision} action={saveTopic.bind(null, id, current.revision)} submit="Save topic revision">
          <label className="block">Research title
            <input className={authInputClass} name="title" defaultValue={current.title} required minLength={5} maxLength={160} />
          </label>
          <label className="block">Research description
            <textarea className={authInputClass} name="description" defaultValue={current.description} required maxLength={5000} rows={4} />
          </label>
          <label className="block">Reason for change
            <textarea className={authInputClass} name="reason" required maxLength={2000} rows={3} />
          </label>
          <label className="flex gap-2 text-sm"><input name="confirm" type="checkbox" value="yes" required />The team and I discussed and agreed to the change offline.</label>
        </AcademicForm>
      </Card>
      {thesis.topicRevisions.length > 0 && <Card title="Topic revision history">
        <ol className="divide-y divide-border">{thesis.topicRevisions.map(revision => <li key={revision.revision} className="space-y-1 py-3 text-sm">
          <p className="font-medium break-words">{revision.title}</p>
          <p className="text-muted">Revision {revision.revision} · {revision.supervisorName} · {formatDhakaDateTime(revision.revisedAt)}</p>
          <p className="whitespace-pre-wrap break-words">{revision.description}</p>
          <p className="whitespace-pre-wrap break-words">{revision.reason}</p>
        </li>)}</ol>
      </Card>}
      <Card title="Membership transfer cases">
        <TransferList cases={transfers} base="/faculty/supervision/transfers" />
      </Card>
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/faculty/supervision/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
