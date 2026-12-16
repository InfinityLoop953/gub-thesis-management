import { Facts, PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime, SEMESTER_LABELS } from "@/lib/academic-periods/schedule";
import { reassignmentStatus, type getReassignment, type listReassignments } from "@/lib/continuing-theses/intervention-queries";

type Summary = Awaited<ReturnType<typeof listReassignments>>[number];
type Detail = NonNullable<Awaited<ReturnType<typeof getReassignment>>>;

export function ReassignmentList({ cases, base }: { cases: Summary[]; base: string }) {
  return cases.length ? <ul className="divide-y divide-border">
    {cases.map(row => <li key={row.id} className="space-y-1 break-words py-3 text-sm">
      <PortalLink href={`${base}/${row.id}`}>{row.thesis.team.name}</PortalLink>
      <p className="text-muted">{reassignmentStatus(row)} · {row.thesis.proposal.researchCellName} · {formatDhakaDateTime(row.initiatedAt)}</p>
    </li>)}
  </ul> : <EmptyState title="No reassignment cases">Authorized cases will appear here when submitted.</EmptyState>;
}

export function ReassignmentDetails({ detail }: { detail: Detail }) {
  const { row, status } = detail;
  return <Card title={row.thesis.team.name}>
    <Facts items={[
      ["Status", status], ["Research cell", row.thesis.proposal.researchCellName],
      ["Original period", `${SEMESTER_LABELS[row.thesis.proposal.semester]} ${row.thesis.proposal.academicYear}`],
      ["Supervisor when case opened", row.outgoingSupervisorName], ["Current supervisor", row.thesis.supervisorName],
      ["Submitted by", row.initiatedBy.name], ["Submitted", formatDhakaDateTime(row.initiatedAt)],
      ...(row.decidedAt && row.decidedByName ? [
        ["Deciding Head", row.decidedByName], ["Decision recorded", formatDhakaDateTime(row.decidedAt)],
      ] as [string, string][] : []),
      ...(row.replacementSupervisorName ? [["Assigned by this decision", row.replacementSupervisorName]] as [string, string][] : []),
      ...(row.cancelledAt && row.cancelledBy ? [
        ["Cancelled by", row.cancelledBy.name], ["Cancelled", formatDhakaDateTime(row.cancelledAt)],
      ] as [string, string][] : []),
    ]} />
    <h3 className="mt-4 text-sm font-medium">Reassignment reason</h3>
    <p className="whitespace-pre-wrap break-words text-sm">{row.reason}</p>
    {row.explanation && <p className="mt-3 whitespace-pre-wrap break-words text-sm">Academic decision: {row.explanation}</p>}
    {row.cancellationReason && <p className="mt-3 whitespace-pre-wrap break-words text-sm">Cancellation reason: {row.cancellationReason}</p>}
    {status === "Stale" && <p role="status" className="mt-3 text-sm">The thesis changed. An Administrator can cancel this case.</p>}
  </Card>;
}
