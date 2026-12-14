import "server-only";

import { createHash, randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { connection } from "next/server";
import {
  canAccessPortal,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
  type PortalRole,
} from "@/config/auth";
import { prisma } from "@/lib/prisma";

export type SessionUser = {
  id: string;
  name: string;
  role: PortalRole;
};

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

const COOKIE_ATTRIBUTES = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/",
} as const;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function createSession(userId: string) {
  const cookieStore = await cookies();
  const previousToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const token = randomBytes(32).toString("base64url");
  const now = Date.now();
  const expiresAt = new Date(now + SESSION_TTL_MS);

  // Replace any session this browser held and clear this user's expired ones.
  const created = await prisma.$transaction(async tx => {
    // Serialize with deactivation so login cannot issue a usable session for an inactive account.
    const user = await tx.user.findUnique({
      where: { id: userId }, select: { role: true, isActive: true, studentApprovedAt: true },
    });
    if (!user || !canAccessPortal(user)) return false;
    await tx.session.deleteMany({
      where: {
        OR: [
          { userId, expiresAt: { lte: new Date(now) } },
          ...(previousToken ? [{ tokenHash: hashToken(previousToken) }] : []),
        ],
      },
    });
    await tx.session.create({
      data: { tokenHash: hashToken(token), userId, expiresAt },
    });
    return true;
  });
  if (!created) return false;

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    ...COOKIE_ATTRIBUTES,
    expires: expiresAt,
  });
  return true;
}

export async function readSessionUser(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token || !TOKEN_PATTERN.test(token)) return null;

  // better-sqlite3 is synchronous, so keep this check out of prerendering.
  await connection();

  const session = await prisma.session.findUnique({
    where: { tokenHash: hashToken(token) },
    select: {
      expiresAt: true,
      user: { select: { id: true, name: true, role: true, isActive: true, studentApprovedAt: true } },
    },
  });

  if (!session || session.expiresAt.getTime() <= Date.now()) return null;
  const { user } = session;
  if (!canAccessPortal(user)) return null;

  return { id: user.id, name: user.name, role: user.role };
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (token) {
    await prisma.session.deleteMany({ where: { tokenHash: hashToken(token) } });
  }
  // Browsers ignore a __Host- cookie removal unless it repeats Secure.
  cookieStore.set(SESSION_COOKIE_NAME, "", { ...COOKIE_ATTRIBUTES, maxAge: 0 });
}
