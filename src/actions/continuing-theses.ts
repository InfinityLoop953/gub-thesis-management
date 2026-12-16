"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { AcademicOperationError } from "@/lib/continuing-theses/academic-write";
import { reviseTopic } from "@/lib/continuing-theses/topics";
import { transferOperations } from "@/lib/continuing-theses/transfers";
import { field, OrganizationError } from "@/lib/research-cells/validation";

export type AcademicActionState = { ok: boolean; message: string } | null;

function failed(error: unknown): NonNullable<AcademicActionState> {
  const code = (error as { code?: string } | null)?.code;
  if (error instanceof AcademicOperationError || error instanceof OrganizationError) return { ok: false, message: error.message };
  if (code && ["P1008", "P2028", "P2034", "SQLITE_BUSY", "SQLITE_LOCKED"].some(prefix => code.startsWith(prefix))) {
    return { ok: false, message: "Another change is in progress. Reload and try again." };
  }
  return { ok: false, message: "The change could not be saved. Reload and review the current records." };
}

function confirmed(form: FormData) {
  return form.has("confirm") && field(form, "confirm") === "yes";
}

function refreshCases(caseId: string) {
  revalidatePath("/admin/theses");
  revalidatePath("/admin/theses/[id]", "page");
  revalidatePath("/admin/theses/membership-changes");
  revalidatePath(`/admin/theses/membership-changes/${caseId}`);
  revalidatePath("/faculty/supervision");
  revalidatePath("/faculty/supervision/[id]", "page");
  revalidatePath(`/faculty/supervision/transfers/${caseId}`);
}

export async function saveTopic(thesisId: string, revision: number, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("FACULTY");
  try {
    await reviseTopic(id, thesisId, revision, {
      title: field(form, "title"), description: field(form, "description"), reason: field(form, "reason"),
      confirmed: confirmed(form),
    });
  } catch (error) { return failed(error); }
  revalidatePath("/faculty/supervision");
  revalidatePath(`/faculty/supervision/${thesisId}`);
  revalidatePath(`/admin/theses/${thesisId}`);
  revalidatePath("/student/thesis");
  return { ok: true, message: "Topic revision recorded." };
}

export async function createTransfer(sourceThesisId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  let caseId: string;
  try {
    const row = await transferOperations.create(id, {
      sourceThesisId, destinationThesisId: field(form, "destination"),
      sourceParticipationId: field(form, "participant"),
      replacementLeaderId: form.has("replacement") ? field(form, "replacement") || null : null,
    }, field(form, "reason"));
    caseId = row.id;
  } catch (error) { return failed(error); }
  refreshCases(caseId);
  redirect(`/admin/theses/membership-changes/${caseId}`);
}

export async function decideTransfer(caseId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("FACULTY");
  try {
    const decision = field(form, "decision");
    if (decision !== "APPROVED" && decision !== "REJECTED") throw new AcademicOperationError("Choose an academic decision.");
    await transferOperations.decide(id, caseId, decision, decision === "REJECTED" ? field(form, "feedback") : "", confirmed(form));
  } catch (error) { return failed(error); }
  refreshCases(caseId);
  return { ok: true, message: "Academic decision recorded." };
}

export async function resolveTransfer(caseId: string, _: AcademicActionState, form: FormData): Promise<AcademicActionState> {
  const { id } = await requireRole("ADMIN");
  const intent = field(form, "intent");
  try {
    if (intent === "cancel") await transferOperations.cancel(id, caseId, field(form, "reason"));
    else if (intent === "execute") await transferOperations.execute(id, caseId, confirmed(form));
    else throw new AcademicOperationError("Choose an available transfer action.");
  } catch (error) { return failed(error); }
  refreshCases(caseId);
  if (intent === "execute") {
    revalidatePath("/student/thesis");
    revalidatePath("/student/team");
    revalidatePath("/student/proposals");
  }
  return { ok: true, message: intent === "execute" ? "Transfer executed." : "Transfer cancelled." };
}
