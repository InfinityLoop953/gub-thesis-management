import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { OrganizationError } from "./validation";

export function cellHeadMembership(userId: string) {
  return { isHead: true, faculty: { userId, user: { role: "FACULTY", isActive: true } } } satisfies Prisma.ResearchCellFacultyWhereInput;
}

// Future decision transactions must pass the cell ID read from the stored proposal.
export async function assertCellHead(
  db: Pick<Prisma.TransactionClient, "researchCellFaculty">,
  userId: string,
  researchCellId: string,
) {
  const appointment = await db.researchCellFaculty.findFirst({
    where: {
      researchCellId, researchCell: { isActive: true }, ...cellHeadMembership(userId),
    },
    select: { facultyId: true },
  });
  if (!appointment) throw new OrganizationError("Current Head authority for this research cell is required.");
  return appointment.facultyId;
}

export async function requireCellHead(researchCellId: string) {
  const user = await requireRole("FACULTY");
  return assertCellHead(prisma, user.id, researchCellId);
}
