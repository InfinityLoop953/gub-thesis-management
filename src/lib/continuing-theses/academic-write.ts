import "server-only";

import type { Prisma } from "@/generated/prisma/client";

export class AcademicOperationError extends Error {}

export function requireAcademic(condition: unknown, message: string): asserts condition {
  if (!condition) throw new AcademicOperationError(message);
}

export function academicText(input: string, label: string, max: number, min = 1) {
  const value = input.trim();
  requireAcademic(value.length >= min && value.length <= max,
    min === 1 ? `Enter ${label} of up to ${max.toLocaleString("en")} characters.` :
      `Enter ${label} of ${min} to ${max.toLocaleString("en")} characters.`);
  return value;
}

export async function claimAcademicWrite(tx: Prisma.TransactionClient, userId: string, role: "ADMIN" | "FACULTY") {
  // The first write acquires SQLite's writer lock before reading revisions, approvals or roster capacity.
  const count = await tx.$executeRaw`UPDATE "User" SET "isActive" = "isActive" WHERE "id" = ${userId}
    AND "role" = ${role} AND "isActive" = 1`;
  requireAcademic(count === 1, "This academic operation is unavailable.");
}
