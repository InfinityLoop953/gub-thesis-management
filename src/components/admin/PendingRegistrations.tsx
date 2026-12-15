"use client";

import { useActionState } from "react";
import { approveStudent } from "@/actions/admin";
import type { PendingRegistration } from "@/lib/admin/registrations";
import { formatDateTime } from "@/lib/format";

export function PendingRegistrations({ registrations }: { registrations: PendingRegistration[] }) {
  const [state, formAction, pending] = useActionState(approveStudent, null);

  return (
    <section className="mt-8 rounded-lg border border-border bg-white p-4 sm:p-6" aria-labelledby="pending-heading">
      <h2 id="pending-heading" className="text-lg font-semibold">Pending registrations</h2>
      {state && (
        <p
          role={state.status === "error" ? "alert" : "status"}
          className={`mt-3 rounded-md px-3 py-2 text-sm ${state.status === "error"
            ? "bg-danger/5 text-danger"
            : "bg-brand/10 text-brand"}`}
        >
          {state.message}
        </p>
      )}
      {registrations.length === 0 ? (
        <p className="mt-3 text-sm text-muted">There are no student registrations awaiting verification.</p>
      ) : (
        <form action={formAction} aria-busy={pending} className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted">
              <tr>
                <th scope="col" className="p-2">Full name</th>
                <th scope="col" className="p-2">Student ID</th>
                <th scope="col" className="p-2">Email address</th>
                <th scope="col" className="p-2">Phone number</th>
                <th scope="col" className="p-2">Registered</th>
                <th scope="col" className="p-2">Status</th>
                <th scope="col" className="p-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {registrations.map((registration) => (
                <tr key={registration.id}>
                  <th scope="row" className="p-2 font-medium">{registration.name}</th>
                  <td className="p-2">{registration.student?.studentCode ?? "Unavailable"}</td>
                  <td className="break-all p-2">{registration.email}</td>
                  <td className="whitespace-nowrap p-2">{registration.student?.phone ?? "Unavailable"}</td>
                  <td className="p-2">
                    <time dateTime={registration.createdAt.toISOString()}>{formatDateTime(registration.createdAt)}</time>
                  </td>
                  <td className="p-2">Pending verification</td>
                  <td className="p-2">
                    <button
                      type="submit"
                      name="userId"
                      value={registration.id}
                      disabled={pending}
                      aria-label={`Approve ${registration.name}`}
                      className="rounded-md bg-brand px-3 py-2 font-medium text-white hover:bg-brand-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-70"
                    >
                      Approve
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pending && <p role="status" className="mt-3 text-sm text-muted">Approving student account…</p>}
        </form>
      )}
    </section>
  );
}
