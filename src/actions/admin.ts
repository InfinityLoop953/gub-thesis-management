"use server";

import { revalidatePath } from "next/cache";
import { DASHBOARD_BY_ROLE } from "@/config/auth";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export type ApprovalState = {
  status: "success" | "error";
  message: string;
};

const USER_ID_PATTERN = /^[a-z0-9]{20,40}$/;

export async function approveStudent(
  _previous: ApprovalState | null,
  formData: FormData,
): Promise<ApprovalState> {
  await requireRole("ADMIN");
  const id = formData.get("userId");
  if (typeof id !== "string" || !USER_ID_PATTERN.test(id)) {
    return { status: "error", message: "Invalid account identifier." };
  }

  try {
    // Only one concurrent request can transition this account out of pending.
    const result = await prisma.user.updateMany({
      where: { id, role: "STUDENT", studentApprovedAt: null, student: { isNot: null } },
      data: { studentApprovedAt: new Date() },
    });
    if (result.count === 1) {
      revalidatePath(DASHBOARD_BY_ROLE.ADMIN);
      return { status: "success", message: "Student account approved." };
    }

    const target = await prisma.user.findUnique({
      where: { id },
      select: { role: true, studentApprovedAt: true, student: { select: { id: true } } },
    });
    if (!target) return { status: "error", message: "Account not found." };
    if (target.role !== "STUDENT" || !target.student) {
      return { status: "error", message: "This account has no student registration to approve." };
    }
    if (target.studentApprovedAt) {
      revalidatePath(DASHBOARD_BY_ROLE.ADMIN);
      return { status: "success", message: "This student account is already approved." };
    }
  } catch {
    return { status: "error", message: "Approval could not be completed. Please try again." };
  }

  return { status: "error", message: "Approval could not be completed. Please try again." };
}
