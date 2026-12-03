import "server-only";

import bcrypt from "bcryptjs";
import { canAccessPortal, MAX_PASSWORD_BYTES, normalizeEmail, type PortalRole } from "@/config/auth";
import { prisma } from "@/lib/prisma";

// Compared when no account exists, so response time does not reveal accounts.
const DUMMY_HASH = "$2b$12$1qIsLBGlL9atJZUBYwkUQeOZM5pli6q.c5sub2e5aHsn8b7NsgDwa";

export async function verifyCredentials(
  email: string,
  password: string,
): Promise<{ id: string; role: PortalRole } | null> {
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) return null;

  const user = await prisma.user.findUnique({
    where: { email: normalizeEmail(email) },
    select: { id: true, role: true, isActive: true, studentApprovedAt: true, passwordHash: true },
  });

  const passwordMatches = await bcrypt.compare(
    password,
    user?.passwordHash ?? DUMMY_HASH,
  );

  if (!user || !passwordMatches || !canAccessPortal(user)) {
    return null;
  }
  return { id: user.id, role: user.role };
}
