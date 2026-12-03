"use server";

import { revalidatePath } from "next/cache";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

type ProfileValues = {
  department: string;
  completedCredits: string;
  cgpa: string;
};

export type ProfileState = {
  values: ProfileValues;
  errors?: Partial<Record<keyof ProfileValues, string>>;
  message?: string;
  saved?: boolean;
};

// Prisma Int is signed 32-bit. This is a storage bound, not an academic limit.
const MAX_CREDITS = 2_147_483_647;

function readField(formData: FormData, field: keyof ProfileValues) {
  const value = formData.get(field);
  return typeof value === "string" ? value.trim() : "";
}

export async function saveStudentProfile(
  _previous: ProfileState,
  formData: FormData,
): Promise<ProfileState> {
  const user = await requireRole("STUDENT");
  const department = readField(formData, "department");
  const creditsText = readField(formData, "completedCredits");
  const cgpaText = readField(formData, "cgpa");
  const completedCredits = Number(creditsText);
  const cgpa = Number(cgpaText);
  const values = {
    department: department.slice(0, 120),
    completedCredits: creditsText.slice(0, 32),
    cgpa: cgpaText.slice(0, 32),
  };
  const errors: NonNullable<ProfileState["errors"]> = {};

  if (department.length > 120 || !/\p{L}/u.test(department) || /\p{Cc}/u.test(department)) {
    errors.department = "Enter a department name of up to 120 characters.";
  }
  if (!/^\d+$/.test(creditsText) || !Number.isInteger(completedCredits) || completedCredits > MAX_CREDITS) {
    errors.completedCredits = "Enter completed credits as a non-negative whole number within the supported range.";
  }
  if (!/^(?:\d+(?:\.\d{1,2})?|\.\d{1,2})$/.test(cgpaText) || cgpa > 4) {
    errors.cgpa = "Enter a CGPA from 0.00 to 4.00 with up to two decimal places.";
  }
  if (Object.keys(errors).length) return { values, errors };

  try {
    const result = await prisma.student.updateMany({
      where: { userId: user.id },
      data: { department, completedCredits, cgpa },
    });
    if (result.count === 0) {
      return { values, message: "Your student record could not be found." };
    }
  } catch {
    return { values, message: "Your academic profile could not be saved. Please try again." };
  }

  revalidatePath("/student/profile");
  revalidatePath("/student/dashboard");
  revalidatePath("/student/faculty");
  revalidatePath("/student/applications/new");
  return {
    saved: true,
    message: "Academic profile saved.",
    values: { department, completedCredits: String(completedCredits), cgpa: cgpa.toFixed(2) },
  };
}
