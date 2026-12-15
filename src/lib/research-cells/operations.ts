import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { OrganizationError, type cellFields, type institutionalFields } from "./validation";

type Tx = Prisma.TransactionClient;
type Target = { id: string; revision: string };
type CellCommand = { intent: "edit"; data: ReturnType<typeof cellFields> } |
  { intent: "activate" | "deactivate"; confirmed: boolean } |
  { intent: "add" | "remove" | "appoint"; facultyId: string; confirmed: boolean };

function nextRevision(previous: Date) {
  return new Date(Math.max(Date.now(), previous.getTime() + 1));
}

function expectRevision(current: Date | undefined, expected: string) {
  if (!current || current.toISOString() !== expected) {
    throw new OrganizationError("This record changed. Reload the page and review the current details.");
  }
}

function confirm(confirmed: boolean, message: string) {
  if (!confirmed) throw new OrganizationError(message);
}

async function lockCell(tx: Tx, id: string, current: Date) {
  const revision = nextRevision(current);
  const result = await tx.researchCell.updateMany({
    where: { id, updatedAt: current }, data: { updatedAt: revision },
  });
  if (!result.count) throw new OrganizationError("The cell changed. Reload before trying again.");
  return revision;
}

export function updateResearchCell(target: Target, command: CellCommand) {
  return prisma.$transaction(async tx => {
    const cell = await tx.researchCell.findUnique({ where: { id: target.id } });
    if (!cell) throw new OrganizationError("Research cell was not found.");
    expectRevision(cell.updatedAt, target.revision);
    const updatedAt = await lockCell(tx, cell.id, cell.updatedAt);

    if (command.intent === "edit") {
      await tx.researchCell.update({ where: { id: cell.id }, data: { ...command.data, updatedAt } });
      return;
    }
    if (command.intent === "activate" || command.intent === "deactivate") {
      const isActive = command.intent === "activate";
      if (cell.isActive === isActive) throw new OrganizationError("The cell already has that activation status.");
      if (!isActive) {
        confirm(command.confirmed, "Confirm deactivation and removal of the Head appointment.");
        await tx.researchCellFaculty.updateMany({ where: { researchCellId: cell.id, isHead: true }, data: { isHead: false } });
      }
      await tx.researchCell.update({ where: { id: cell.id }, data: { isActive, updatedAt } });
      return;
    }
    if (!("facultyId" in command)) return;
    const key = { researchCellId: cell.id, facultyId: command.facultyId };
    const faculty = await tx.faculty.findUnique({
      where: { id: key.facultyId }, select: { user: { select: { role: true, isActive: true } } },
    });
    if (faculty?.user.role !== "FACULTY") throw new OrganizationError("Faculty profile was not found.");
    if (command.intent === "add") {
      await tx.researchCellFaculty.create({ data: key });
      return;
    }
    const affiliation = await tx.researchCellFaculty.findUnique({ where: { researchCellId_facultyId: key } });
    if (!affiliation) throw new OrganizationError("This faculty member is no longer affiliated with the cell.");
    if (command.intent === "remove") {
      if (affiliation.isHead) confirm(command.confirmed, "Confirm removal of both the affiliation and Head authority.");
      await tx.researchCellFaculty.delete({ where: { researchCellId_facultyId: key } });
      return;
    }
    if (!cell.isActive || !faculty.user.isActive) {
      throw new OrganizationError("Head appointments require an active cell and active faculty account.");
    }
    if (affiliation.isHead) throw new OrganizationError("This faculty member is already the Head.");
    const head = await tx.researchCellFaculty.findFirst({ where: { researchCellId: cell.id, isHead: true } });
    if (head) {
      confirm(command.confirmed, "Confirm replacement of the current Head.");
      await tx.researchCellFaculty.update({
        where: { researchCellId_facultyId: { researchCellId: cell.id, facultyId: head.facultyId } },
        data: { isHead: false },
      });
    }
    await tx.researchCellFaculty.update({ where: { researchCellId_facultyId: key }, data: { isHead: true } });
  });
}

type FacultyCommand = { intent: "edit"; data: ReturnType<typeof institutionalFields> } |
  { intent: "activate" | "deactivate"; confirmed: boolean };

export function updateFaculty(target: Target, command: FacultyCommand) {
  return prisma.$transaction(async tx => {
    const faculty = await tx.faculty.findUnique({
      where: { id: target.id },
      select: { id: true, updatedAt: true, user: { select: { id: true, isActive: true, role: true } } },
    });
    if (!faculty || faculty.user.role !== "FACULTY") throw new OrganizationError("Faculty profile was not found.");
    expectRevision(faculty.updatedAt, target.revision);
    const data = command.intent === "edit" ? command.data : null;
    if (data) {
      const conflicts = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM Faculty WHERE id <> ${faculty.id} AND upper(trim(employeeCode)) = ${data.employeeCode}
      `;
      if (conflicts.length) throw new OrganizationError("That employee code is already in use.");
    }
    const { name, ...settings } = data ?? { name: undefined };
    const changed = await tx.faculty.updateMany({
      where: { id: faculty.id, updatedAt: faculty.updatedAt },
      data: { ...settings, updatedAt: nextRevision(faculty.updatedAt) },
    });
    if (!changed.count) throw new OrganizationError("The faculty profile changed. Reload before trying again.");
    if (name !== undefined) {
      await tx.user.update({ where: { id: faculty.user.id }, data: { name } });
      return;
    }
    if (command.intent === "edit") return;
    const isActive = command.intent === "activate";
    if (faculty.user.isActive === isActive) throw new OrganizationError("The account already has that activation status.");
    if (!isActive) {
      confirm(command.confirmed, "Confirm deactivation, sign-out, and removal of all Head appointments.");
      await tx.session.deleteMany({ where: { userId: faculty.user.id } });
      await tx.researchCellFaculty.updateMany({ where: { facultyId: faculty.id, isHead: true }, data: { isHead: false } });
    }
    const affiliations = await tx.researchCellFaculty.findMany({
      where: { facultyId: faculty.id }, select: { researchCell: { select: { id: true, updatedAt: true } } },
    });
    for (const { researchCell } of affiliations) await lockCell(tx, researchCell.id, researchCell.updatedAt);
    await tx.user.update({ where: { id: faculty.user.id }, data: { isActive } });
  });
}

export function saveFacultyInterests(userId: string, values: string[]) {
  return prisma.$transaction(async tx => {
    const faculty = await tx.faculty.findFirst({
      where: { userId, user: { role: "FACULTY", isActive: true } }, select: { id: true, updatedAt: true },
    });
    if (!faculty) throw new OrganizationError("An active faculty profile is required.");
    const changed = await tx.faculty.updateMany({
      where: { id: faculty.id, updatedAt: faculty.updatedAt },
      data: { researchInterests: values, updatedAt: nextRevision(faculty.updatedAt) },
    });
    if (!changed.count) throw new OrganizationError("The faculty profile changed. Reload before trying again.");
  });
}
