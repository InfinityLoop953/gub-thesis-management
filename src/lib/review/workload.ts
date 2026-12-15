import "server-only";

import type { Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient;
type Allocation = {
  allocationStatus: string; allocatedFacultyId: string | null; allocatedAt: Date | null; allocatedTopic: string | null;
};

export function hasLegacyAllocation(group: Allocation) {
  return group.allocationStatus === "ALLOCATED" || group.allocatedFacultyId !== null ||
    group.allocatedAt !== null || group.allocatedTopic !== null;
}

export function countUnassignedLegacyAllocations(db: Tx) {
  return db.thesisGroup.count({
    where: { allocatedFacultyId: null, OR: [
      { allocationStatus: "ALLOCATED" }, { allocatedAt: { not: null } }, { allocatedTopic: { not: null } },
    ] },
  });
}

const legacyFields = {
  id: true, status: true, allocationStatus: true, allocatedFacultyId: true, allocatedAt: true, allocatedTopic: true,
} as const;

export async function supervisionWorkloads(db: Tx, ids: string[]) {
  const results = new Map(ids.map(id => [id, { teams: new Set<string>(), needsReconciliation: false }]));
  if (!ids.length) return results;
  const [continuing, legacy] = await Promise.all([
    db.continuingThesis.findMany({
      where: { supervisorId: { in: ids }, endedAt: null },
      select: { supervisorId: true, teamId: true, team: { select: legacyFields },
        proposal: { select: { teamId: true, status: true } } },
    }),
    db.thesisGroup.findMany({
      where: { allocatedFacultyId: { in: ids } },
      select: { ...legacyFields, continuingThesis: { select: { supervisorId: true, endedAt: true } } },
    }),
  ]);
  for (const row of continuing) {
    const workload = results.get(row.supervisorId)!;
    workload.teams.add(row.teamId);
    if (row.team.status === "DISBANDED" || row.proposal.teamId !== row.teamId || row.proposal.status !== "APPROVED" ||
        (hasLegacyAllocation(row.team) && row.team.allocatedFacultyId !== row.supervisorId)) workload.needsReconciliation = true;
  }
  for (const row of legacy) {
    const workload = results.get(row.allocatedFacultyId!)!;
    workload.teams.add(row.id);
    if (row.allocationStatus !== "ALLOCATED" || !row.allocatedAt || row.status === "DISBANDED" ||
        (row.continuingThesis && (row.continuingThesis.supervisorId !== row.allocatedFacultyId || row.continuingThesis.endedAt))) {
      workload.needsReconciliation = true;
    }
  }
  return results;
}
