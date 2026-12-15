"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireRole } from "@/lib/auth/dal";
import { ProposalError, proposalMessages, proposalOperations, type ProposalInput } from "@/lib/proposals/operations";

export type ProposalFormState = { message: string; errors?: Partial<Record<keyof ProposalInput, string>> } | null;

function field(form: FormData, name: string) {
  const entries = form.getAll(name);
  return entries.length === 1 && typeof entries[0] === "string" ? entries[0].trim() : "";
}

function message(error: unknown) {
  if (error instanceof ProposalError) return error.message;
  const code = (error as { code?: string })?.code;
  if (code === "P2002") return proposalMessages.CONFLICT;
  if (code && ["P1008", "P2028", "P2034", "SQLITE_BUSY", "SQLITE_LOCKED"].some(value => code.startsWith(value))) {
    return proposalMessages.BUSY;
  }
  return "The proposal change could not be completed. Try again.";
}

function refresh() {
  for (const route of ["/student/proposals", "/student/proposals/new", "/student/dashboard", "/student/team"]) revalidatePath(route);
}

export async function submitProposal(revision: string, _state: ProposalFormState, form: FormData): Promise<ProposalFormState> {
  const { id } = await requireRole("STUDENT");
  const input = {
    title: field(form, "title"), problemStatement: field(form, "problemStatement"), motivation: field(form, "motivation"),
    researchCellId: field(form, "researchCellId"), preferredFacultyId: field(form, "preferredFacultyId"),
  };
  const errors: NonNullable<NonNullable<ProposalFormState>["errors"]> = {};
  if (input.title.length < 5 || input.title.length > 160) errors.title = "Enter a title of 5 to 160 characters.";
  if (!input.problemStatement || input.problemStatement.length > 5000) errors.problemStatement = "Enter a problem statement of up to 5,000 characters.";
  if (!input.motivation || input.motivation.length > 3000) errors.motivation = "Enter motivation of up to 3,000 characters.";
  if (!/^[a-z0-9]{20,40}$/i.test(input.researchCellId)) errors.researchCellId = "Select a research cell.";
  if (!/^[a-z0-9]{20,40}$/i.test(input.preferredFacultyId)) errors.preferredFacultyId = "Select a preferred supervisor.";
  if (Object.keys(errors).length) return { message: "Check the highlighted fields.", errors };
  if (field(form, "confirm") !== "yes") return { message: "Review and confirm submission before continuing." };
  let proposal: { id: string };
  try {
    proposal = await proposalOperations.submit(id, revision, input);
  } catch (error) {
    if (error instanceof ProposalError && error.code === "STALE") revalidatePath("/student/proposals/new");
    return { message: message(error) };
  }
  refresh();
  redirect(`/student/proposals/${proposal.id}`);
}

export async function withdrawProposal(proposalId: string, _state: ProposalFormState, form: FormData): Promise<ProposalFormState> {
  const { id } = await requireRole("STUDENT");
  if (field(form, "confirm") !== "yes") return { message: "Confirm withdrawal before continuing." };
  try {
    await proposalOperations.withdraw(id, proposalId);
  } catch (error) {
    return { message: message(error) };
  }
  refresh();
  revalidatePath(`/student/proposals/${proposalId}`);
  redirect(`/student/proposals/${proposalId}`);
}
