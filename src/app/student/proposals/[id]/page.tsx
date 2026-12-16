import { Suspense } from "react";
import { notFound } from "next/navigation";
import { withdrawProposal } from "@/actions/proposals";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Facts, PortalLink } from "@/components/research-cells/Details";
import { WithdrawalForm } from "@/components/student/ProposalForm";
import { ProposalStatus } from "@/components/student/ProposalSummary";
import { StudentNav } from "@/components/student/StudentNav";
import { Card } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { getProposal } from "@/lib/proposals/queries";

export const metadata = { title: "Submitted thesis proposal" };

async function Content({ params }: PageProps<"/student/proposals/[id]">) {
  const user = await requireRole("STUDENT");
  const { id } = await params;
  const proposal = await getProposal(user.id, id);
  if (!proposal) notFound();
  return (
    <DashboardShell name={user.name} role="STUDENT" heading="Thesis proposal" nav={<StudentNav current="proposals" />}>
      <div className="mt-6 space-y-5">
        <PortalLink href="/student/proposals">My proposals</PortalLink>
        <Card title={proposal.title} badge={<ProposalStatus status={proposal.status} />}>
          <Facts items={[
            ["Team at submission", proposal.teamName], ["Period", `${SEMESTER_LABELS[proposal.semester]} ${proposal.academicYear}`],
            ["Course", `${proposal.courseCode} · ${proposal.courseType}`],
            ["Submitted", formatDhakaDateTime(proposal.submittedAt)],
            ["Research cell at submission", `${proposal.researchCellName} (${proposal.researchCellCode})`],
            ["Preferred supervisor at submission", proposal.preferredFacultyName],
          ]} />
          {["SUBMITTED", "UNDER_REVIEW"].includes(proposal.status) && !proposal.reviewAvailable &&
            <p role="status" className="mt-4 text-sm text-muted">The stored research cell currently has no available review authority.</p>}
          {proposal.withdrawnAt && <p className="mt-4 text-sm text-muted">Withdrawn {formatDhakaDateTime(proposal.withdrawnAt)}</p>}
          {proposal.reviewStartedAt && <p className="mt-4 text-sm text-muted">Review started {formatDhakaDateTime(proposal.reviewStartedAt)}</p>}
          {proposal.decidedAt && <p className="mt-4 text-sm text-muted">Decision recorded {formatDhakaDateTime(proposal.decidedAt)}</p>}
        </Card>
        {proposal.decidedAt && <Card title="Academic decision">
          {proposal.continuingThesis && <Facts items={[
            ["Initially allocated supervisor", proposal.continuingThesis.initialSupervisorName],
            ["Allocated", formatDhakaDateTime(proposal.continuingThesis.allocatedAt)],
          ]} />}
          {proposal.decisionFeedback && <p className="mt-3 whitespace-pre-wrap break-words">{proposal.decisionFeedback}</p>}
          {proposal.alternativeReason && <p className="mt-3 whitespace-pre-wrap break-words">Alternative allocation: {proposal.alternativeReason}</p>}
        </Card>}
        <Card title="Submitted content">
          <h3 className="font-medium">Problem statement</h3><p className="mt-1 whitespace-pre-wrap break-words">{proposal.problemStatement}</p>
          <h3 className="mt-4 font-medium">Motivation</h3><p className="mt-1 whitespace-pre-wrap break-words">{proposal.motivation}</p>
        </Card>
        <Card title="Participants at submission">
          <ul className="mb-4 space-y-2">
            {proposal.participants.map(({ name, role }, index) => <li key={index} className="break-words text-sm">{name} · {role === "LEADER" ? "Leader" : "Member"}</li>)}
          </ul>
          <Facts items={[["Your student code", proposal.own.studentCode], ["Your email", proposal.own.email], ["Your phone", proposal.own.phone ?? "Not recorded"]]} />
        </Card>
        {proposal.canWithdraw && <Card title="Withdrawal"><WithdrawalForm action={withdrawProposal.bind(null, id)} /></Card>}
        {["WITHDRAWN", "REJECTED"].includes(proposal.status) &&
          <PortalLink href={`/student/proposals/new?reuse=${proposal.id}`}>Reuse text for a new attempt</PortalLink>}
      </div>
    </DashboardShell>
  );
}

export default function Page(props: PageProps<"/student/proposals/[id]">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
