import "server-only";

import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export async function getAdminDashboard() {
  const admin = await requireRole("ADMIN");
  const registeredStudents = { role: "STUDENT", student: { isNot: null } } as const;
  const [total, pending] = await prisma.$transaction([
    prisma.user.count({ where: registeredStudents }),
    prisma.user.findMany({
      where: { ...registeredStudents, studentApprovedAt: null },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
        student: { select: { studentCode: true, phone: true } },
      },
    }),
  ]);

  return { adminName: admin.name, total, approved: total - pending.length, pending };
}

export type PendingRegistration = Awaited<ReturnType<typeof getAdminDashboard>>["pending"][number];
