import "server-only";

import bcrypt from "bcryptjs";
import { isPortalRole, type PortalRole } from "@/config/auth";
import { prisma } from "@/lib/prisma";

// bcrypt only uses the first 72 bytes of a password.
const MAX_PASSWORD_BYTES = 72;

// Compared when no account exists, so response time does not reveal accounts.
const DUMMY_HASH = "$2b$12$1qIsLBGlL9atJZUBYwkUQeOZM5pli6q.c5sub2e5aHsn8b7NsgDwa";

export async function verifyCredentials(
  email: string,
  password: string,
): Promise<{ id: string; role: PortalRole } | null> {
  if (Buffer.byteLength(password) > MAX_PASSWORD_BYTES) return null;

  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: { id: true, role: true, isActive: true, passwordHash: true },
  });

  const passwordMatches = await bcrypt.compare(
    password,
    user?.passwordHash ?? DUMMY_HASH,
  );

  if (!user || !passwordMatches || !user.isActive || !isPortalRole(user.role)) {
    return null;
  }
  return { id: user.id, role: user.role };
}
