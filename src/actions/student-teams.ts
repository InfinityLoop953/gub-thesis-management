"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/dal";
import { TEAM_MESSAGES } from "@/lib/student-teams/messages";
import { teamOperations } from "@/lib/student-teams/operations";

export type TeamActionState = { ok: boolean; message: string; sentTo?: string };
export type TeammateState = { message?: string; match?: { name: string; code: string; canInvite: boolean } };

const ID = /^(?:[a-z0-9]{20,40}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/;
const STUDENT_CODE = /^[A-Z0-9][A-Z0-9-]{1,29}$/;

function field(form: FormData, name: string) {
  const values = form.getAll(name);
  return values.length === 1 && typeof values[0] === "string" ? values[0].trim() : "";
}

function refreshTeamViews() {
  for (const path of ["/student/team", "/student/dashboard", "/student/faculty", "/student/applications", "/student/applications/new"]) {
    revalidatePath(path);
  }
}

export async function findTeamCandidate(_previous: TeammateState, form: FormData): Promise<TeammateState> {
  const { id } = await requireRole("STUDENT");
  const groupId = field(form, "groupId");
  const code = field(form, "studentCode").toUpperCase();
  if (!ID.test(groupId) || !STUDENT_CODE.test(code)) return { message: "Enter a valid exact student code." };
  try {
    const result = await teamOperations.findTeammate(id, groupId, code);
    if (!result.ok) return {
      message: result.code === "UNAVAILABLE" ? "No available student matches that code." : TEAM_MESSAGES[result.code],
    };
    return { match: { ...result.value, code } };
  } catch {
    return { message: "Teammate lookup is temporarily unavailable." };
  }
}

export async function updateStudentTeam(_previous: TeamActionState | null, form: FormData): Promise<TeamActionState> {
  const { id } = await requireRole("STUDENT");
  const action = field(form, "intent");
  const groupId = field(form, "groupId");
  const target = field(form, "targetId");
  const code = field(form, "studentCode").toUpperCase();
  const confirmed = field(form, "confirm") === "yes";
  const invalid = { ok: false, message: "Check the action details and confirmation, then try again." };
  let result;
  let message;
  try {
    switch (action) {
      case "create":
        if (!ID.test(target)) return invalid;
        result = await teamOperations.createTeam(id, target);
        message = "Solo team created.";
        break;
      case "invite":
        if (!ID.test(groupId) || !STUDENT_CODE.test(code)) return invalid;
        result = await teamOperations.sendInvitation(id, groupId, code);
        message = "Invitation sent.";
        break;
      case "accept":
      case "decline":
      case "cancel":
        if (!ID.test(target)) return invalid;
        if (action === "accept") {
          result = await teamOperations.acceptInvitation(id, target);
          message = "Invitation accepted. You joined the team.";
        } else if (action === "decline") {
          result = await teamOperations.declineInvitation(id, target);
          message = "Invitation declined.";
        } else {
          result = await teamOperations.cancelInvitation(id, target);
          message = "Invitation cancelled.";
        }
        break;
      case "leave":
      case "transfer":
      case "dissolve":
        if (!confirmed || !ID.test(groupId) || (action !== "dissolve" && !ID.test(target))) return invalid;
        if (action === "leave") {
          result = await teamOperations.leaveTeam(id, groupId, target);
          message = "You left the team. Your membership history was preserved.";
        } else if (action === "transfer") {
          result = await teamOperations.transferLeadership(id, groupId, target);
          message = "Leadership transferred.";
        } else {
          result = await teamOperations.dissolveSoloTeam(id, groupId);
          message = "Solo team dissolved. Your membership history was preserved.";
        }
        break;
      default:
        return invalid;
    }
  } catch {
    return { ok: false, message: "The team action could not be completed. Please try again." };
  }
  refreshTeamViews();
  return result.ok
    ? { ok: true, message, ...(action === "invite" ? { sentTo: code } : {}) }
    : { ok: false, message: TEAM_MESSAGES[result.code] };
}
