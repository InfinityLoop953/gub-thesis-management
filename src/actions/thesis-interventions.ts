"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { AcademicActionState } from "@/actions/continuing-theses";
import { requireRole } from "@/lib/auth/dal";
import { AcademicOperationError } from "@/lib/continuing-theses/academic-write";
import { reassignmentOperations } from "@/lib/continuing-theses/reassignment";
import { clearWithdrawalRestriction, recordThesisWithdrawal } from "@/lib/continuing-theses/withdrawal";
import { field, OrganizationError } from "@/lib/research-cells/validation";

function failure(error: unknown): NonNullable<AcademicActionState> {
  if (error instanceof AcademicOperationError || error instanceof OrganizationError) return { ok: false, message: error.message };
  const code = (error as { code?: string } | null)?.code;
  if (code && ["P1008", "P2028", "P2034", "SQLITE_BUSY", "SQLITE_LOCKED"].some(prefix => code.startsWith(prefix))) {
    return { ok: false, message: "Another change is in progress. Reload and try again." };
  }
  return { ok: false, message: "The change could not be saved. Reload and review the current records." };
}

function checked(form: FormData, name: string) {
  return form.has(name) && field(form, name) === "yes";
}

function refreshAcademicViews() {
  for (const path of ["/admin/theses", "/admin/theses/reassignments", "/admin/theses/withdrawal-interventions",
    "/admin/theses/membership-changes", "/faculty/review/reassignments", "/faculty/supervision",
    "/student/thesis", "/student/team", "/student/proposals", "/student/faculty", "/student/applications/new"]) revalidatePath(path);
  for (const path of ["/admin/theses/[id]", "/admin/theses/reassignments/[id]", "/admin/theses/membership-changes/[id]",
    "/faculty/review/reassignments/[id]", "/faculty/supervision/[id]", "/faculty/supervision/transfers/[id]"]) revalidatePath(path, "page");
}

export async function openReassignment(thesisId: string, revision: number, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  let caseId: string;
  try {
    const row = await reassignmentOperations.open(id, thesisId, revision, field(form, "reason"));
    caseId = row.id;
  } catch (error) { return failure(error); }
  refreshAcademicViews();
  redirect(`/admin/theses/reassignments/${caseId}`);
}

export async function cancelReassignment(caseId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  try { await reassignmentOperations.cancel(id, caseId, field(form, "reason")); }
  catch (error) { return failure(error); }
  refreshAcademicViews();
  return { ok: true, message: "Reassignment case cancelled." };
}

export async function decideReassignment(caseId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("FACULTY");
  try {
    const decision = field(form, "decision");
    if (decision !== "APPROVE" && decision !== "REJECT") throw new AcademicOperationError("Choose an academic decision.");
    await reassignmentOperations.decide(id, caseId, { decision,
      replacementId: decision === "APPROVE" ? field(form, "replacement") : "", explanation: field(form, "explanation"),
      confirmed: checked(form, "confirm"), consulted: checked(form, "consultation"),
    });
  } catch (error) { return failure(error); }
  refreshAcademicViews();
  return { ok: true, message: "Reassignment decision recorded." };
}

export async function withdrawParticipant(thesisId: string, revision: number, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  try {
    const result = await recordThesisWithdrawal(id, { thesisId, revision, participationId: field(form, "participant") }, {
      reason: field(form, "reason"), consulted: checked(form, "consultation"), confirmed: checked(form, "confirm"),
      confirmEnding: checked(form, "ending"), replacementLeaderId: form.has("replacement") ? field(form, "replacement") || null : null,
    });
    refreshAcademicViews();
    return { ok: true, message: result.ended ? "Withdrawal recorded and thesis ended administratively." : "Individual withdrawal recorded." };
  } catch (error) { return failure(error); }
}

export async function grantWithdrawalClearance(studentId: string, participationId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  try { await clearWithdrawalRestriction(id, studentId, participationId, field(form, "reason")); }
  catch (error) { return failure(error); }
  refreshAcademicViews();
  return { ok: true, message: "Administrator clearance recorded." };
}
