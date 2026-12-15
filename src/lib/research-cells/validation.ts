import type { SelectionMethod } from "@/generated/prisma/enums";

export class OrganizationError extends Error {}

export function field(form: FormData, name: string) {
  const values = form.getAll(name);
  if (values.length !== 1 || typeof values[0] !== "string") {
    throw new OrganizationError("Check the form and try again.");
  }
  return values[0].trim();
}

export function textValue(value: string, label: string, max: number) {
  const normalized = value.trim();
  if (!normalized || normalized.length > max) {
    throw new OrganizationError(`${label} must contain 1 to ${max} characters.`);
  }
  return normalized;
}

export function recordId(value: string) {
  if (!/^[a-z0-9]{20,40}$/i.test(value)) throw new OrganizationError("Invalid record identifier.");
  return value;
}

export function cellFields(form: FormData) {
  const code = field(form, "code").toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9-]{0,22}[A-Z0-9]$/.test(code)) {
    throw new OrganizationError("Cell code must contain 2 to 24 letters, digits or internal hyphens.");
  }
  const description = field(form, "description");
  if (description.length > 1000) throw new OrganizationError("Description must be at most 1,000 characters.");
  return { code, name: textValue(field(form, "name"), "Cell name", 120), description: description || null };
}

export function integer(value: string, label: string) {
  if (!/^\d{1,10}$/.test(value) || Number(value) > 2147483647) {
    throw new OrganizationError(`${label} must be a non-negative whole number up to 2,147,483,647.`);
  }
  return Number(value);
}

export function institutionalFields(form: FormData) {
  const selectionMethod = field(form, "selectionMethod");
  if (selectionMethod !== "MINIMUM_CGPA" && selectionMethod !== "INTERVIEW" && selectionMethod !== "PROPOSAL_REVIEW") {
    throw new OrganizationError("Select a valid supervisor selection method.");
  }
  const cgpa = field(form, "minCgpa");
  if (!/^\d(?:\.\d{1,2})?$/.test(cgpa) || Number(cgpa) > 4) {
    throw new OrganizationError("Minimum CGPA must be between 0 and 4 with at most two decimal places.");
  }
  const limit = field(form, "revisedTeamLimit");
  return {
    name: textValue(field(form, "name"), "Name", 120),
    employeeCode: employeeCode(field(form, "employeeCode")),
    designation: textValue(field(form, "designation"), "Designation", 120),
    department: textValue(field(form, "department"), "Department", 120),
    selectionMethod: selectionMethod as SelectionMethod,
    minCgpa: Number(cgpa),
    maxSupervisionCapacity: integer(field(form, "maxSupervisionCapacity"), "Legacy capacity"),
    revisedTeamLimit: limit ? integer(limit, "Revised team limit") : null,
  };
}

export function employeeCode(value: string) {
  return textValue(value.toUpperCase(), "Employee code", 40);
}

export function interests(value: string) {
  if (value.length > 1500) throw new OrganizationError("Research interests must be at most 1,500 characters.");
  const entries = [...new Set(value.split(/\r?\n/).map(entry => entry.trim()).filter(Boolean))];
  if (entries.length > 12 || entries.some(entry => entry.length > 100)) {
    throw new OrganizationError("Enter up to 12 interests, one per line, with at most 100 characters each.");
  }
  return entries;
}
