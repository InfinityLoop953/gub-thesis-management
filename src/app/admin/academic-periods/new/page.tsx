import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { saveAcademicPeriod } from "@/actions/academic-periods";
import { AcademicPeriodForm } from "@/components/admin/AcademicPeriodForm";
import { DashboardLoading, DashboardShell } from "@/components/auth/DashboardShell";
import { Card } from "@/components/student/ui";
import { requireRole } from "@/lib/auth/dal";

export const metadata: Metadata = { title: "New academic period" };

async function NewAcademicPeriod() {
  const admin = await requireRole("ADMIN");
  return (
    <DashboardShell name={admin.name} role={admin.role} heading="New academic period">
      <div className="my-5">
        <Link href="/admin/academic-periods" prefetch={false} className="text-sm font-medium text-brand underline underline-offset-4">
          Back to Academic periods
        </Link>
      </div>
      <Card title="Create draft">
        <AcademicPeriodForm action={saveAcademicPeriod.bind(null, null)} initialValues={{
          semester: "", academicYear: "", teamFormationOpensAt: "", teamFormationClosesAt: "",
          teamReorganizationDeadlineAt: "", proposalSubmissionOpensAt: "", proposalSubmissionClosesAt: "",
        }} />
      </Card>
    </DashboardShell>
  );
}

export default function NewAcademicPeriodPage() {
  return <Suspense fallback={<DashboardLoading />}><NewAcademicPeriod /></Suspense>;
}
