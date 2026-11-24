import { APPLICATION_RULES } from "../../config/academic";

export type ApplicationField = keyof typeof APPLICATION_RULES.fields;
export type ApplicationValues = Record<ApplicationField, string>;
export type ApplicationFieldErrors = Partial<Record<ApplicationField | "confirm", string>>;

export type ValidApplication = {
  researchInterests: string;
  groupSkills: string;
  motivation: string;
  proposedTopic: string | null;
};

const FIELDS = Object.keys(APPLICATION_RULES.fields) as ApplicationField[];
// Allows tabs and new lines, rejects other control characters.
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

function clean(value: FormDataEntryValue | null) {
  return typeof value === "string" ? value.replace(/\r\n?/g, "\n").trim() : "";
}

// Counts characters, not UTF-16 units, so limits match what users see.
const length = (value: string) => [...value].length;

export function validateApplicationForm(form: { get(name: string): FormDataEntryValue | null }) {
  const values = Object.fromEntries(FIELDS.map((f) => [f, clean(form.get(f))])) as ApplicationValues;
  const fieldErrors: ApplicationFieldErrors = {};

  for (const field of FIELDS) {
    const rule = APPLICATION_RULES.fields[field];
    const value = values[field];
    const size = length(value);
    if (!value) {
      if (rule.required) fieldErrors[field] = `${rule.label} is required.`;
    } else if (CONTROL_CHARACTERS.test(value)) {
      fieldErrors[field] = `${rule.label} contains unsupported characters.`;
    } else if (size < rule.min) {
      fieldErrors[field] = `${rule.label} must be at least ${rule.min} characters.`;
    } else if (size > rule.max) {
      fieldErrors[field] = `${rule.label} must be ${rule.max} characters or fewer.`;
    }
  }
  if (form.get("confirm") !== "yes") {
    fieldErrors.confirm = "Confirm that your group agrees to submit this application.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false as const, values, fieldErrors };
  }
  return {
    ok: true as const,
    values,
    data: {
      researchInterests: values.researchInterests,
      groupSkills: values.groupSkills,
      motivation: values.motivation,
      proposedTopic: values.proposedTopic || null,
    } satisfies ValidApplication,
  };
}
