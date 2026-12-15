import { Suspense } from "react";
import { submitProposal } from "@/actions/proposals";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { PortalLink } from "@/components/research-cells/Details";
import { ProposalForm } from "@/components/student/ProposalForm";
import { StudentNav } from "@/components/student/StudentNav";
import { Card } from "@/components/student/ui";
import { SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { requireRole } from "@/lib/auth/dal";
import { PROPOSAL_COURSE, proposalMessages, proposalOperations, ProposalError } from "@/lib/proposals/operations";
import { getProposal, getProposalOptions } from "@/lib/proposals/queries";

export const metadata = { title: "Prepare thesis proposal" };

async function Content({ searchParams }: PageProps<"/student/proposals/new">) {
  const user = await requireRole("STUDENT");
  const preview = await proposalOperations.preview(user.id).catch(error => { if (error instanceof ProposalError) return null; throw error; });
  const canPrepare = Boolean(preview?.leader && preview.revision && preview.team);
  const { reuse } = await searchParams;
  const [options, previous] = canPrepare ? await Promise.all([
    getProposalOptions(),
    typeof reuse === "string" ? getProposal(user.id, reuse) : null,
  ]) : [[], null];
  const initial = previous && (previous.status === "WITHDRAWN" || previous.status === "REJECTED")
    ? { title: previous.title, problemStatement: previous.problemStatement, motivation: previous.motivation }
    : { title: "", problemStatement: "", motivation: "" };
  return (
    <DashboardShell name={user.name} role="STUDENT" heading="Prepare thesis proposal" nav={<StudentNav current="proposals" />}>
      <div className="mt-6 space-y-5">
        <PortalLink href="/student/proposals">My proposals</PortalLink>
        {preview?.team && <Card title={preview.team.name}>
          <p className="text-sm">{preview.period && <>{SEMESTER_LABELS[preview.period.semester]} {preview.period.academicYear} · </>}
            {PROPOSAL_COURSE.courseCode} · {PROPOSAL_COURSE.courseType}</p>
          <ul className="mt-3 space-y-2">
            {preview.team.members.map(({ name, role, own }, index) => <li key={index} className="break-words text-sm">
              {name} · {role === "LEADER" ? "Leader" : "Member"}
              {own && <div className="text-muted">{own.studentCode} · {own.email}{own.phone ? ` · ${own.phone}` : ""}</div>}
            </li>)}
          </ul>
        </Card>}
        {(!preview || preview.code) && <p role="status" className="text-sm text-muted">
          {preview?.code ? proposalMessages[preview.code] : proposalMessages.ACCOUNT}
        </p>}
        {canPrepare && preview?.revision && <Card title="Proposal details">
          <ProposalForm action={submitProposal.bind(null, preview.revision)} options={options} revision={preview.revision}
            initial={initial} blocked={Boolean(preview.code)} />
        </Card>}
      </div>
    </DashboardShell>
  );
}

export default function Page(props: PageProps<"/student/proposals/new">) {
  return <Suspense fallback={<DashboardLoading />}><Content {...props} /></Suspense>;
}
