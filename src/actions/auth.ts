"use server";

import { redirect } from "next/navigation";
import { DASHBOARD_BY_ROLE } from "@/config/auth";
import { verifyCredentials } from "@/lib/auth/credentials";
import { createSession, destroySession } from "@/lib/auth/session";

export type LoginState = {
  error?: string;
  email?: string;
};

export async function login(
  _previousState: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const emailValue = formData.get("email");
  const passwordValue = formData.get("password");
  const email = typeof emailValue === "string" ? emailValue.trim() : "";
  const password = typeof passwordValue === "string" ? passwordValue : "";

  if (!email || !password) {
    return { error: "Enter your email and password.", email };
  }

  const user = await verifyCredentials(email, password);
  if (!user) {
    return { error: "Invalid email or password.", email };
  }

  if (!(await createSession(user.id))) return { error: "Invalid email or password.", email };
  redirect(DASHBOARD_BY_ROLE[user.role]);
}

export async function logout() {
  await destroySession();
}
