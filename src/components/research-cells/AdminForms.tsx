import type { Faculty, ResearchCell } from "@/generated/prisma/client";
import { authInputClass } from "@/components/auth/form-styles";
import { selectionLabel } from "./Details";

export function CellFields({ cell }: { cell?: Pick<ResearchCell, "code" | "name" | "description"> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="space-y-1"><span>Cell code</span><input className={authInputClass} name="code"
        required minLength={2} maxLength={24} defaultValue={cell?.code} /></label>
      <label className="space-y-1"><span>Display name</span><input className={authInputClass} name="name"
        required maxLength={120} defaultValue={cell?.name} /></label>
      <label className="space-y-1 sm:col-span-2"><span>Description</span>
        <textarea className={authInputClass} name="description" rows={3} maxLength={1000} defaultValue={cell?.description ?? ""} />
      </label>
    </div>
  );
}

export function FacultyFields({ faculty, name }: {
  faculty: Pick<Faculty, "employeeCode" | "designation" | "department" | "selectionMethod" | "minCgpa" | "maxSupervisionCapacity" | "revisedTeamLimit">;
  name: string;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {([
        ["Name", "name", name, 120],
        ["Employee code", "employeeCode", faculty.employeeCode, 40],
        ["Designation", "designation", faculty.designation, 120],
        ["Department", "department", faculty.department, 120],
      ] as const).map(([label, field, value, max]) => (
        <label key={field} className="space-y-1"><span>{label}</span>
          <input className={authInputClass} name={field} required maxLength={max} defaultValue={value} />
        </label>
      ))}
      <label className="space-y-1"><span>Legacy selection method</span>
        <select className={authInputClass} name="selectionMethod" defaultValue={faculty.selectionMethod}>
          {(["MINIMUM_CGPA", "INTERVIEW", "PROPOSAL_REVIEW"] as const).map(method =>
            <option key={method} value={method}>{selectionLabel(method)}</option>)}
        </select>
      </label>
      <label className="space-y-1"><span>Legacy minimum CGPA (when selected)</span>
        <input className={authInputClass} name="minCgpa" type="number" required min={0} max={4} step="0.01" defaultValue={faculty.minCgpa} />
      </label>
      <label className="space-y-1"><span>Legacy capacity (teams)</span>
        <input className={authInputClass} name="maxSupervisionCapacity" type="number" required min={0} max={2147483647} defaultValue={faculty.maxSupervisionCapacity} />
      </label>
      <label className="space-y-1"><span>Revised team limit</span>
        <input className={authInputClass} name="revisedTeamLimit" type="number" min={0} max={2147483647}
          defaultValue={faculty.revisedTeamLimit ?? ""} aria-describedby="limit-help" />
      </label>
      <p id="limit-help" className="text-sm text-muted sm:col-span-2">
        Leave blank for no numerical limit. Zero means no new allocations. This setting is for future allocation.
      </p>
    </div>
  );
}
