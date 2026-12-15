import type { ThesisProposalStatus } from "@/generated/prisma/enums";
import { StatusBadge } from "./ui";

export function ProposalStatus({ status }: { status: ThesisProposalStatus }) {
  const labels = {
    SUBMITTED: "Submitted", UNDER_REVIEW: "Under review", APPROVED: "Approved", REJECTED: "Rejected", WITHDRAWN: "Withdrawn",
  };
  return <StatusBadge label={labels[status]} tone={status === "APPROVED" ? "good" : "neutral"} />;
}
