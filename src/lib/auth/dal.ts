import "server-only";

import { redirect } from "next/navigation";
import { cache } from "react";
import { DASHBOARD_BY_ROLE, LOGIN_PATH, type PortalRole } from "@/config/auth";
import { readSessionUser, type SessionUser } from "./session";

// Deduplicated per request only, so a revoked session stops working immediately.
export const getCurrentUser = cache(readSessionUser);

export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) redirect(LOGIN_PATH);
  return user;
}

// Call this in every protected page, Server Action and Route Handler.
export async function requireRole(role: PortalRole): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== role) redirect(DASHBOARD_BY_ROLE[user.role]);
  return user;
}
