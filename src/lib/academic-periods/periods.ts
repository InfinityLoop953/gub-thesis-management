import "server-only";

import { createHash } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  getActivityWindowState, getReorganizationDeadlineState, validatePeriod, validateSchedule,
  type PeriodErrors, type PeriodInput, type PeriodSchedule,
} from "./schedule";

type Selection = {
  current: { id: string; updatedAt: number } | null;
  archivedCount: number;
};

type FailureCode = "NOT_FOUND" | "STALE" | "INVALID_STATUS" | "IMMUTABLE_IDENTITY" | "DUPLICATE" | "BUSY";
type PeriodFailure = { ok: false; code: FailureCode };

function failure(code: FailureCode): PeriodFailure {
  return { ok: false, code };
}

function invalid(errors: PeriodErrors) {
  return { ok: false, code: "INVALID_INPUT", errors } as const;
}

export function getCurrentAcademicPeriod(db: Pick<Prisma.TransactionClient, "academicPeriod"> = prisma) {
  return db.academicPeriod.findFirst({ where: { status: "CURRENT" } });
}

export function listAcademicPeriods() {
  return prisma.academicPeriod.findMany({ orderBy: [{ academicYear: "desc" }, { semester: "asc" }] });
}

export function getAcademicPeriod(id: string) {
  return prisma.academicPeriod.findUnique({ where: { id } });
}

async function readSelection(db: Prisma.TransactionClient): Promise<Selection> {
  const current = await getCurrentAcademicPeriod(db);
  const archivedCount = await db.academicPeriod.count({ where: { status: "ARCHIVED" } });
  return {
    current: current && { id: current.id, updatedAt: current.updatedAt.getTime() },
    archivedCount,
  };
}

// Archived periods are permanent, so the count detects a publish/archive cycle
// even if the current slot was empty both when the form loaded and on submit.
export function getCurrentPeriodSelection() {
  return prisma.$transaction(readSelection);
}

function sameSelection(expected: Selection, actual: Selection) {
  return expected.archivedCount === actual.archivedCount &&
    expected.current?.id === actual.current?.id &&
    expected.current?.updatedAt === actual.current?.updatedAt;
}

function nextUpdatedAt(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

async function mutate<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return failure("DUPLICATE");
      if (["P1008", "P2028", "P2034"].includes(error.code)) return failure("BUSY");
    }
    if ((error as { code?: string })?.code?.startsWith("SQLITE_BUSY")) return failure("BUSY");
    throw error;
  }
}

// Internal server operations. Any future route or Server Action must check
// Administrator authorization before calling a mutation.
export async function createAcademicPeriod(input: PeriodInput) {
  const validated = validatePeriod(input, false);
  if (!validated.ok) return invalid(validated.errors);
  return mutate(async () => ({
    ok: true as const,
    period: await prisma.academicPeriod.create({ data: validated.data }),
  }));
}

function scheduleEffects(previous: PeriodSchedule, next: PeriodSchedule, now: Date) {
  const states = (schedule: PeriodSchedule) => [
    getActivityWindowState(schedule.teamFormationOpensAt, schedule.teamFormationClosesAt, now),
    getActivityWindowState(schedule.proposalSubmissionOpensAt, schedule.proposalSubmissionClosesAt, now),
    getReorganizationDeadlineState(schedule.teamReorganizationDeadlineAt, now),
  ];
  const before = states(previous);
  const after = states(next);
  return ["Team formation", "Proposal submission", "Team reorganization deadline"].flatMap((label, index) => {
    const state = after[index];
    return before[index] !== state &&
      (index === 2 || before[index] === "OPEN" || state === "OPEN" || state === "CLOSED")
      ? [`${label} will change from ${before[index].toLowerCase()} to ${state.toLowerCase()} immediately.`]
      : [];
  });
}

export function updateAcademicPeriod(id: string, expectedUpdatedAt: number, input: PeriodInput, confirmed?: string) {
  return mutate(() => prisma.$transaction(async (tx) => {
    const period = await tx.academicPeriod.findUnique({ where: { id } });
    if (!period) return failure("NOT_FOUND");
    if (period.status === "ARCHIVED") return failure("INVALID_STATUS");
    if (period.updatedAt.getTime() !== expectedUpdatedAt) return failure("STALE");

    const validated = validatePeriod(input, period.status === "CURRENT");
    if (!validated.ok) return invalid(validated.errors);
    if (period.status === "CURRENT" &&
        (period.academicYear !== validated.data.academicYear || period.semester !== validated.data.semester)) {
      return failure("IMMUTABLE_IDENTITY");
    }

    if (period.status === "CURRENT") {
      const effects = scheduleEffects(period, validated.data, new Date());
      if (effects.length) {
        const token = createHash("sha256")
          .update(JSON.stringify([id, expectedUpdatedAt, validated.data, effects]))
          .digest("hex");
        if (token !== confirmed) return { ok: false, code: "CONFIRM_SCHEDULE", effects, token } as const;
      }
    }

    const updated = await tx.academicPeriod.update({
      where: { id, status: period.status, updatedAt: period.updatedAt },
      data: { ...validated.data, updatedAt: nextUpdatedAt(period.updatedAt) },
    });
    return { ok: true as const, period: updated };
  }));
}

async function archiveSelection(tx: Prisma.TransactionClient, current: NonNullable<Selection["current"]>) {
  const updatedAt = new Date(current.updatedAt);
  await tx.academicPeriod.update({
    where: { id: current.id, status: "CURRENT", updatedAt },
    data: { status: "ARCHIVED", updatedAt: nextUpdatedAt(updatedAt) },
  });
}

export function publishAcademicPeriod(id: string, expectedUpdatedAt: number, expected: Selection) {
  return mutate(() => prisma.$transaction(async (tx) => {
    const actual = await readSelection(tx);
    if (!sameSelection(expected, actual)) return failure("STALE");

    const period = await tx.academicPeriod.findUnique({ where: { id } });
    if (!period) return failure("NOT_FOUND");
    if (period.status !== "DRAFT") return failure("INVALID_STATUS");
    if (period.updatedAt.getTime() !== expectedUpdatedAt) return failure("STALE");
    const errors = validateSchedule(period, true);
    if (Object.keys(errors).length) return invalid(errors);

    if (actual.current) await archiveSelection(tx, actual.current);
    const published = await tx.academicPeriod.update({
      where: { id, status: "DRAFT", updatedAt: period.updatedAt },
      data: { status: "CURRENT", updatedAt: nextUpdatedAt(period.updatedAt) },
    });
    return { ok: true as const, period: published };
  }));
}

export function archiveCurrentAcademicPeriod(expected: Selection) {
  return mutate(() => prisma.$transaction(async (tx) => {
    const actual = await readSelection(tx);
    if (!sameSelection(expected, actual)) return failure("STALE");
    if (!actual.current) return failure("NOT_FOUND");

    await archiveSelection(tx, actual.current);
    return { ok: true as const };
  }));
}
