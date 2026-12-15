import type { Metadata } from "next";
import { Suspense } from "react";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { AcademicProfileForm } from "@/components/student/AcademicProfileForm";
import { StudentProfileMissing } from "@/components/student/StudentDashboardView";
import { StudentNav } from "@/components/student/StudentNav";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";
import { prisma } from "@/lib/prisma";

export const metadata: Metadata = { title: "Student profile" };

async function StudentProfile() {
  const user = await requireRole("STUDENT");
  const student = await prisma.student.findUnique({
    where: { userId: user.id },
    select: {
      studentCode: true,
      phone: true,
      department: true,
      completedCredits: true,
      cgpa: true,
      user: { select: { email: true } },
    },
  });

  return (
    <DashboardShell name={user.name} role={user.role} heading="Student profile" nav={<StudentNav current="profile" />}>
      {student ? (
        <div className="mt-8 grid items-start gap-5 lg:grid-cols-[1fr_1.35fr]">
          <Card title="Account information">
            <dl className="space-y-4 text-sm">
              {[
                ["Full name", user.name],
                ["Student ID", student.studentCode],
                ["Email address", student.user.email],
                ["Phone number", student.phone ?? "Unavailable"],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-muted">{label}</dt>
                  <dd className="break-words font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>
          <Card title="Academic information">
            <AcademicProfileForm initialValues={{
              department: student.department ?? "",
              completedCredits: student.completedCredits?.toString() ?? "",
              cgpa: student.cgpa?.toFixed(2) ?? "",
            }} />
          </Card>
        </div>
      ) : <StudentProfileMissing />}
    </DashboardShell>
  );
}

export default function StudentProfilePage() {
  return (
    <Suspense fallback={<DashboardLoading />}>
      <StudentProfile />
    </Suspense>
  );
}
