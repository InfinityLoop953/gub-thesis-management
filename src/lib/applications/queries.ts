import "server-only";

import type { ApplicationStatus, SelectionMethod } from "@/generated/prisma/enums";
import { requireRole } from "@/lib/auth/dal";
import { readEligibilityPolicy } from "@/lib/eligibility-policy";
import { prisma } from "@/lib/prisma";
import { evaluateForFaculty, type RequirementCheck } from "@/lib/supervisors/requirements";
import {
  facultyRulesSelect,
  loadApplicant,
  toFacultyRules,
  toInterests,
  type Applicant,
} from "./applicant";

export type ApplicationFormData =
  | { state: "NO_PROFILE" }
  | { state: "FACULTY_NOT_FOUND" }
  | {
      state: "NOT_ELIGIBLE" | "NOT_LEADER" | "READY";
      faculty: {
        id: string;
        name: string;
        designation: string;
        department: string;
        researchInterests: string[];
        selectionMethod: SelectionMethod;
      };
      group: Applicant["group"];
      blockers: RequirementCheck[];
    };

const ID_PATTERN = /^[a-z0-9]{20,40}$/;

export async function getApplicationFormData(
  facultyId: string | undefined,
): Promise<ApplicationFormData> {
  const user = await requireRole("STUDENT");
  const applicant = await loadApplicant(prisma, user.id);
  if (!applicant) return { state: "NO_PROFILE" };
  if (!facultyId || !ID_PATTERN.test(facultyId)) return { state: "FACULTY_NOT_FOUND" };

  const record = await prisma.faculty.findUnique({
    where: { id: facultyId },
    select: facultyRulesSelect,
  });
  if (!record) return { state: "FACULTY_NOT_FOUND" };

  const policy = await readEligibilityPolicy(prisma);
  const evaluation = evaluateForFaculty(applicant.context, toFacultyRules(record), policy);
  return {
    state: !evaluation.meetsRequirements
      ? "NOT_ELIGIBLE"
      : applicant.canSubmit
        ? "READY"
        : "NOT_LEADER",
    faculty: {
      id: record.id,
      name: record.user.name,
      designation: record.designation,
      department: record.department,
      researchInterests: toInterests(record.researchInterests),
      selectionMethod: record.selectionMethod,
    },
    group: applicant.group,
    blockers: evaluation.checks.filter((c) => c.outcome === "not_met"),
  };
}

export type GroupApplication = {
  key: string;
  status: ApplicationStatus;
  submittedAt: Date;
  facultyName: string;
  facultyDesignation: string;
  submittedBy: string | null;
  researchInterests: string;
  groupSkills: string;
  motivation: string;
  proposedTopic: string | null;
};

// Only the current active group's applications, for any active member.
export async function getMyApplications(): Promise<
  { hasProfile: false } | { hasProfile: true; groupName: string | null; applications: GroupApplication[] }
> {
  const user = await requireRole("STUDENT");
  const student = await prisma.student.findUnique({
    where: { userId: user.id },
    select: {
      memberships: {
        where: { status: "ACTIVE", group: { status: { not: "DISBANDED" } } },
        take: 1,
        select: {
          group: {
            select: {
              name: true,
              applications: {
                orderBy: [{ submittedAt: "desc" }, { id: "desc" }],
                select: {
                  id: true,
                  status: true,
                  submittedAt: true,
                  researchInterests: true,
                  groupSkills: true,
                  motivation: true,
                  proposedTopic: true,
                  faculty: { select: { designation: true, user: { select: { name: true } } } },
                  submittedBy: { select: { user: { select: { name: true } } } },
                },
              },
            },
          },
        },
      },
    },
  });
  if (!student) return { hasProfile: false };

  const group = student.memberships[0]?.group;
  return {
    hasProfile: true,
    groupName: group?.name ?? null,
    applications: (group?.applications ?? []).map((a) => ({
      key: a.id,
      status: a.status,
      submittedAt: a.submittedAt,
      facultyName: a.faculty.user.name,
      facultyDesignation: a.faculty.designation,
      submittedBy: a.submittedBy?.user.name ?? null,
      researchInterests: a.researchInterests,
      groupSkills: a.groupSkills,
      motivation: a.motivation,
      proposedTopic: a.proposedTopic,
    })),
  };
}
