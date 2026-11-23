export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

// The __Host- prefix makes browsers require Secure, Path=/ and no Domain.
export const SESSION_COOKIE_NAME =
  process.env.NODE_ENV === "production" ? "__Host-gub_session" : "gub_session";

export const LOGIN_PATH = "/login";

export const DASHBOARD_BY_ROLE = {
  STUDENT: "/student/dashboard",
  FACULTY: "/faculty/dashboard",
} as const;

export type PortalRole = keyof typeof DASHBOARD_BY_ROLE;

export function isPortalRole(role: string): role is PortalRole {
  return Object.hasOwn(DASHBOARD_BY_ROLE, role);
}
