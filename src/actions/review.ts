"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/dal";
import { OrganizationError } from "@/lib/research-cells/validation";
import { ReviewError, reviewOperations } from "@/lib/review/operations";

export type ReviewActionState = { ok: boolean; message: string } | null;

function text(form: FormData, name: string) {
  const entries = form.getAll(name);
  return entries.length === 1 && typeof entries[0] === "string" ? entries[0] : "";
}

export async function recordReview(
  target: { cellId: string; proposalId: string; revision: number }, _previous: ReviewActionState, form: FormData,
): Promise<ReviewActionState> {
  const user = await requireRole("FACULTY");
  const checked = (name: string) => text(form, name) === "yes";
  const decision = {
    feedback: text(form, "feedback"), confirmed: checked("confirm"), consultation: checked("consultation"),
    archivedAcknowledged: checked("archived"),
  };
  const intent = text(form, "intent");
  try {
    if (intent === "start") await reviewOperations.start(user.id, target);
    else if (intent === "reject") await reviewOperations.reject(user.id, target, decision);
    else if (intent === "approve") await reviewOperations.approve(user.id, target, {
      ...decision, supervisorId: text(form, "supervisorId"), alternativeReason: text(form, "alternativeReason"),
      alternativeAgreed: checked("alternativeAgreed"), selfConsultation: checked("selfConsultation"),
    });
    else throw new ReviewError("Choose an available review action.");
  } catch (error) {
    if (error instanceof ReviewError || error instanceof OrganizationError) return { ok: false, message: error.message };
    const code = (error as { code?: string })?.code;
    const retryable = code && ["P1008", "P2028", "P2034", "SQLITE_BUSY", "SQLITE_LOCKED"].some(value => code.startsWith(value));
    return { ok: false, message: retryable ? "Another update is in progress. Reload before trying again." :
      code === "P2002" ? "A conflicting allocation already exists. Reload before trying again." : "The review change could not be completed." };
  }
  for (const path of ["/faculty/review", `/faculty/review/${target.cellId}`, `/faculty/review/${target.cellId}/${target.proposalId}`,
    "/faculty/supervision", "/student/proposals", `/student/proposals/${target.proposalId}`, "/student/team"]) revalidatePath(path);
  return { ok: true, message: intent === "start" ? "Review started." : intent === "reject" ? "Rejection recorded." : "Approval and allocation recorded." };
}
