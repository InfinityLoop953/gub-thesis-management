"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";
import { saveFacultyInterests, updateFaculty, updateResearchCell } from "@/lib/research-cells/operations";
import {
  cellFields, field, institutionalFields, interests, OrganizationError, recordId,
} from "@/lib/research-cells/validation";

export type OrganizationState = { ok: boolean; message: string } | null;

async function save(operation: () => Promise<unknown>, message: string): Promise<OrganizationState> {
  try {
    await operation();
  } catch (error) {
    if (error instanceof OrganizationError) return { ok: false, message: error.message };
    const code = (error as { code?: string }).code;
    if (code === "P2002") return { ok: false, message: "That code, affiliation, or appointment is already in use." };
    if (code === "P2034" || code === "P1008" || code === "SQLITE_BUSY") {
      return { ok: false, message: "Another update is in progress. Reload and review the current details." };
    }
    return { ok: false, message: "The change could not be saved. Reload and try again." };
  }
  revalidatePath("/", "layout");
  return { ok: true, message };
}

export async function createCellAction(_state: OrganizationState, form: FormData) {
  await requireRole("ADMIN");
  return save(() => prisma.researchCell.create({ data: cellFields(form) }), "Research cell created.");
}

export async function updateCellAction(
  target: { id: string; revision: string }, _state: OrganizationState, form: FormData,
) {
  await requireRole("ADMIN");
  return save(() => {
    recordId(target.id);
    const intent = field(form, "intent");
    const confirmed = form.getAll("confirm").length === 1 && form.get("confirm") === "yes";
    switch (intent) {
      case "edit": return updateResearchCell(target, { intent, data: cellFields(form) });
      case "activate":
      case "deactivate": return updateResearchCell(target, { intent, confirmed });
      case "add":
      case "remove":
      case "appoint":
        return updateResearchCell(target, { intent, facultyId: recordId(field(form, "facultyId")), confirmed });
      default: throw new OrganizationError("Invalid research cell action.");
    }
  }, "Research cell changes saved.");
}

export async function updateFacultyAction(
  target: { id: string; revision: string }, _state: OrganizationState, form: FormData,
) {
  await requireRole("ADMIN");
  return save(() => {
    recordId(target.id);
    const intent = field(form, "intent");
    switch (intent) {
      case "edit": return updateFaculty(target, { intent, data: institutionalFields(form) });
      case "activate":
      case "deactivate":
        return updateFaculty(target, { intent, confirmed: form.getAll("confirm").length === 1 && form.get("confirm") === "yes" });
      default: throw new OrganizationError("Invalid faculty action.");
    }
  }, "Faculty changes saved.");
}

export async function saveInterestsAction(_state: OrganizationState, form: FormData) {
  const user = await requireRole("FACULTY");
  return save(() => saveFacultyInterests(user.id, interests(field(form, "interests"))), "Research interests saved.");
}
