"use server";

import bcrypt from "bcryptjs";
import { MAX_PASSWORD_BYTES, normalizeEmail } from "@/config/auth";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

type RegistrationValues = {
  name: string;
  studentCode: string;
  email: string;
  phone: string;
};

type FieldErrors = Partial<Record<keyof RegistrationValues | "password" | "confirmPassword", string>>;

export type RegistrationState = {
  success?: boolean;
  values?: RegistrationValues;
  fieldErrors?: FieldErrors;
  message?: string;
};

function readString(formData: FormData, field: string) {
  const value = formData.get(field);
  return typeof value === "string" ? value : "";
}

export async function registerStudent(
  _previous: RegistrationState,
  formData: FormData,
): Promise<RegistrationState> {
  const values = {
    name: readString(formData, "name").trim(),
    studentCode: readString(formData, "studentCode").trim(),
    email: normalizeEmail(readString(formData, "email")),
    phone: readString(formData, "phone").trim(),
  };
  const { name, email } = values;
  const studentCode = values.studentCode.toUpperCase();
  const phone = values.phone.replace(/[ ().-]/g, "");
  const password = readString(formData, "password");
  const confirmPassword = readString(formData, "confirmPassword");
  const fieldErrors: FieldErrors = {};

  if (!name || name.length > 120 || /\p{Cc}/u.test(name)) {
    fieldErrors.name = "Enter your full name using up to 120 characters.";
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9-]{1,29}$/.test(values.studentCode)) {
    fieldErrors.studentCode = "Enter a student ID of 2–30 letters, digits or hyphens, starting with a letter or digit.";
  }
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(email) ||
    email.split("@")[0].length > 64 || email.startsWith(".") || email.includes(".@") || email.includes("..")) {
    fieldErrors.email = "Enter a valid email address.";
  }
  if (values.phone.length > 40 || !/^\+?[0-9 ().-]+$/.test(values.phone) || !/^\+?[0-9]{7,15}$/.test(phone)) {
    fieldErrors.phone = "Enter a phone number with 7–15 digits and an optional country code.";
  }
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES || [...password].length < 12) {
    fieldErrors.password = "Use at least 12 characters and at most 72 UTF-8 bytes.";
  }
  if (!confirmPassword || confirmPassword !== password) {
    fieldErrors.confirmPassword = "Enter the same password again.";
  }

  if (Object.keys(fieldErrors).length) {
    // Keep only bounded, non-password form values in the response.
    return { fieldErrors, values: {
      name: name.slice(0, 120),
      studentCode: values.studentCode.slice(0, 30),
      email: email.slice(0, 254),
      phone: values.phone.slice(0, 40),
    } };
  }

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    await prisma.user.create({
      data: {
        name,
        email,
        passwordHash,
        role: "STUDENT",
        studentApprovedAt: null,
        student: { create: { studentCode, phone } },
      },
    });
    return { success: true };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      const [existingUser, existingStudent] = await Promise.all([
        prisma.user.findUnique({ where: { email }, select: { id: true } }),
        prisma.student.findUnique({ where: { studentCode }, select: { id: true } }),
      ]);
      if (existingUser) {
        fieldErrors.email = "An account already uses this email address.";
      }
      if (existingStudent) {
        fieldErrors.studentCode = "An account already uses this student ID.";
      }
      if (Object.keys(fieldErrors).length) return { fieldErrors, values };
      return { message: "An account already uses this email address or student ID.", values };
    }
    return { message: "Registration could not be completed. Please try again.", values };
  }
}
