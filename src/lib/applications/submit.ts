import "server-only";

import { prisma } from "@/lib/prisma";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { evaluateForFaculty } from "@/lib/supervisors/requirements";
import {
  facultyRulesSelect,
  LEADER_ONLY_MESSAGE,
  loadApplicant,
  toFacultyRules,
} from "./applicant";
import type { ValidApplication } from "./validation";

export type SubmitFailure =
  | "NO_PROFILE"
  | "FACULTY_NOT_FOUND"
  | "NOT_ELIGIBLE"
  | "NOT_LEADER"
  | "DUPLICATE"
  | "BUSY"
  | "UNKNOWN";

export type SubmitResult = { ok: true } | { ok: false; code: SubmitFailure; reasons?: string[] };

class Abort extends Error {
  constructor(readonly result: SubmitResult) {
    super(result.ok ? "ok" : result.code);
  }
}

const ID_PATTERN = /^[a-z0-9]{20,40}$/;

// The group, members and records are always read from the database here.
// Nothing about eligibility or capacity is taken from the browser.
export async function submitSupervisorApplication(
  userId: string,
  facultyId: string,
  data: ValidApplication,
): Promise<SubmitResult> {
  if (!ID_PATTERN.test(facultyId)) return { ok: false, code: "FACULTY_NOT_FOUND" };

  try {
    await prisma.$transaction(
      async (tx) => {
        const applicant = await loadApplicant(tx, userId);
        if (!applicant) throw new Abort({ ok: false, code: "NO_PROFILE" });

        const faculty = await tx.faculty.findUnique({
          where: { id: facultyId },
          select: facultyRulesSelect,
        });
        if (!faculty) throw new Abort({ ok: false, code: "FACULTY_NOT_FOUND" });

        const policy = await readEligibilityPolicy(tx);
        const evaluation = evaluateForFaculty(applicant.context, toFacultyRules(faculty), policy);
        if (!evaluation.meetsRequirements || !applicant.group) {
          throw new Abort({
            ok: false,
            code: "NOT_ELIGIBLE",
            reasons: evaluation.checks.filter((c) => c.outcome === "not_met").map((c) => c.detail),
          });
        }
        if (!applicant.canSubmit) {
          throw new Abort({ ok: false, code: "NOT_LEADER", reasons: [LEADER_ONLY_MESSAGE] });
        }
        const revised = await tx.thesisProposalParticipant.findFirst({
          where: { releasedAt: null, student: { memberships: { some: { groupId: applicant.group.id, status: "ACTIVE" } } } },
          select: { proposalId: true },
        });
        if (revised) throw new Abort({
          ok: false, code: "NOT_ELIGIBLE", reasons: ["A group member already participates in an active revised proposal."],
        });

        await tx.application.create({
          data: {
            groupId: applicant.group.id,
            facultyId: faculty.id,
            status: "PENDING",
            submittedById: applicant.studentId,
            ...data,
          },
        });
      },
      { timeout: 10_000 },
    );
    return { ok: true };
  } catch (error) {
    if (error instanceof Abort) return error.result;
    const code = (error as { code?: string }).code;
    // The partial unique index rejects a second active application for a group.
    if (code === "P2002") return { ok: false, code: "DUPLICATE" };
    if (code === "P2034" || code === "SQLITE_BUSY") return { ok: false, code: "BUSY" };
    console.error("Supervisor application failed", code ?? "unknown error");
    return { ok: false, code: "UNKNOWN" };
  }
}
