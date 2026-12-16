import { Suspense } from "react";
import { notFound } from "next/navigation";
import { recordReview } from "@/actions/review";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Facts, PortalLink } from "@/components/research-cells/Details";
import { DecisionForm, StartReview } from "@/components/review/DecisionForm";
import { ProposalStatus } from "@/components/student/ProposalSummary";
import { Card } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getReviewDetail } from "@/lib/review/queries";

export const metadata = { title: "Review thesis proposal" };

async function Content({ params }: PageProps<"/faculty/review/[cellId]/[proposalId]">) {
  const user = await requireRole("FACULTY");
  const { cellId, proposalId } = await params;
  const data = await getReviewDetail(user.id, cellId, proposalId);
  if (!data) notFound();
  const action = recordReview.bind(null, { cellId, proposalId, revision: data.reviewRevision });
  const archived = data.academicPeriod.status === "ARCHIVED";
  return <DashboardShell name={user.name} role="FACULTY" heading="Review thesis proposal">
    <div className="mt-6 space-y-5">
      <PortalLink href={`/faculty/review/${cellId}`}>{data.currentCellName} queue</PortalLink>
      <Card title={data.title} badge={<ProposalStatus status={data.status} />}>
        <Facts items={[
          ["Submitted team", data.teamName], ["Submitted period", `${SEMESTER_LABELS[data.semester]} ${data.academicYear}`],
          ["Submitted", formatDhakaDateTime(data.submittedAt)], ["Cell at submission", `${data.researchCellName} (${data.researchCellCode})`],
          ["Preferred supervisor at submission", data.preferredFacultyName],
        ]} />
        <h3 className="mt-4 font-medium">Problem statement</h3>
        <p className="whitespace-pre-wrap break-words">{data.problemStatement}</p>
        <h3 className="mt-4 font-medium">Motivation</h3>
        <p className="whitespace-pre-wrap break-words">{data.motivation}</p>
      </Card>
      <Card title="Submitted participants and current eligibility">
        <ul className="space-y-2">{data.participants.map(({ name, studentCode, role, outcome }) => <li key={studentCode} className="break-words text-sm">
          {name} · {studentCode} · {role === "LEADER" ? "Leader" : "Member"}
          {outcome && <span className="block text-muted">{outcome}</span>}
        </li>)}</ul>
      </Card>
      {(data.reviewStartedAt || data.decidedAt || data.withdrawnAt) && <Card title="Review history">
        <Facts items={[
          ["Review initiated", data.reviewStartedAt ? `${data.reviewStartedByName} · ${formatDhakaDateTime(data.reviewStartedAt)}` : "Not started"],
          ...(data.decidedAt ? [["Decision recorded", `${data.decidedByName} · ${formatDhakaDateTime(data.decidedAt)}`] as [string, string]] : []),
          ...(data.withdrawnAt ? [["Withdrawn", formatDhakaDateTime(data.withdrawnAt)] as [string, string]] : []),
          ...(data.continuingThesis ? [["Initially allocated supervisor", data.continuingThesis.initialSupervisorName] as [string, string]] : []),
        ]} />
        {data.consultationConfirmed && <p className="mt-3 text-sm">Offline consultation declared by the decision-maker.</p>}
        {data.alternativeAgreed && <p className="mt-2 text-sm">Offline supervisor and participant agreement declared.</p>}
        {data.selfConsultationConfirmed && <p className="mt-2 text-sm">Consultation with another faculty member declared.</p>}
        {data.decisionFeedback && <p className="mt-3 whitespace-pre-wrap break-words">{data.decisionFeedback}</p>}
        {data.alternativeReason && <p className="mt-3 whitespace-pre-wrap break-words">Alternative allocation: {data.alternativeReason}</p>}
      </Card>}
      {(data.status === "SUBMITTED" || data.status === "UNDER_REVIEW") && <Card title="Academic review">
        {archived && <p className="mb-3 rounded-md bg-background p-3 text-sm">Archived period. The proposal remains in its original period.</p>}
        {data.blockers.length > 0 && <ul className="mb-3 space-y-2 text-sm text-red-800">{data.blockers.map(item => <li key={item}>{item}</li>)}</ul>}
        {data.preferredUnavailable && <p className="mb-3 text-sm">The preferred supervisor is no longer affiliated with this cell.</p>}
        {data.unassignedAllocations > 0 && <p className="mb-3 text-sm">Some legacy allocations lack a supervisor reference. Refer them to an Administrator for reconciliation.</p>}
        {data.status === "SUBMITTED" ? <StartReview action={action} /> :
          <DecisionForm action={action} supervisors={data.supervisors} preferredId={data.preferredFacultyId}
            archived={archived} blocked={data.blockers.length > 0} />}
      </Card>}
    </div>
  </DashboardShell>;
}

export default function Page(props: PageProps<"/faculty/review/[cellId]/[proposalId]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
