import { Facts, PortalLink } from "@/components/research-cells/Details";
import { Card, EmptyState } from "@/components/student/ui";
import { formatDhakaDateTime } from "@/lib/academic-periods/schedule";
import { transferStatus, type listAdminTransfers, type getTransferCase } from "@/lib/continuing-theses/transfer-queries";

const sides = { SOURCE: "Source", DESTINATION: "Destination", BOTH: "Both teams" } as const;
type Transfer = Awaited<ReturnType<typeof listAdminTransfers>>[number];
type Detail = NonNullable<Awaited<ReturnType<typeof getTransferCase>>>;

export function TransferList({ cases, base }: { cases: Transfer[]; base: string }) {
  return cases.length ? <ul className="divide-y divide-border">
    {cases.map(change => <li key={change.id} className="space-y-1 py-3 text-sm">
      <PortalLink href={`${base}/${change.id}`}>{change.student.user.name} · {change.sourceThesis.team.name} to {change.destinationThesis.team.name}</PortalLink>
      <p className="text-muted">{transferStatus(change)} · {formatDhakaDateTime(change.initiatedAt)}</p>
    </li>)}
  </ul> : <EmptyState title="No matching transfer cases">Transfer cases will appear here when submitted.</EmptyState>;
}

export function TransferDetails({ change }: { change: Detail }) {
  return <>
    <Card title={change.student.user.name}>
      <Facts items={[
        ["Status", change.displayStatus], ["Submitted", formatDhakaDateTime(change.initiatedAt)],
        ["Source team", change.sourceThesis.team.name], ["Destination team", change.destinationThesis.team.name],
        ["Proposed source leader", change.replacementLeader?.student.user.name ?? "No change"],
        ["Submitted by", change.initiatedBy.name],
        ...(change.resolvedAt && change.resolvedBy ? [
          ["Resolved by", change.resolvedBy.name], ["Resolved", formatDhakaDateTime(change.resolvedAt)],
        ] as [string, string][] : []),
      ]} />
      <h3 className="mt-4 text-sm font-medium">Transfer reason</h3>
      <p className="whitespace-pre-wrap break-words text-sm">{change.reason}</p>
      {change.blocker && <p role="status" className="mt-3 text-sm text-danger">{change.blocker}</p>}
      {change.cancellationReason && <p className="mt-3 whitespace-pre-wrap break-words text-sm">Cancellation reason: {change.cancellationReason}</p>}
    </Card>
    <Card title="Supervisor decisions">
      <ul className="divide-y divide-border">
        {change.decisions.map(row => <li key={row.supervisorId} className="space-y-1 py-2 text-sm">
          <p>{row.supervisor.user.name} · {sides[row.side]} · {row.status.toLowerCase()}</p>
          {row.decidedAt && <p className="text-muted">{formatDhakaDateTime(row.decidedAt)}</p>}
          {row.feedback && <p className="whitespace-pre-wrap break-words">{row.feedback}</p>}
        </li>)}
      </ul>
    </Card>
  </>;
}
