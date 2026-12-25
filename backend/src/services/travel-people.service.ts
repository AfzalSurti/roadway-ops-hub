import type { Prisma } from "@prisma/client";
import { env } from "../config/env.js";
import { prisma } from "../prisma/client.js";
import { badRequest, conflict, notFound } from "../utils/errors.js";
import { hashPassword } from "../utils/password.js";
import { temporaryPassword, uniqueUsername } from "../utils/travel-workflow.js";

const PERSON_SELECT = {
  id: true,
  name: true,
  email: true,
  username: true,
  role: true,
  employeeCode: true,
  designation: true,
  department: true,
  contactNumber: true,
  isActive: true,
  mustChangePassword: true,
  travelCoordinatorId: true,
  travelCoordinator: { select: { id: true, name: true } },
  _count: { select: { travelEmployees: true } },
  createdAt: true
} satisfies Prisma.UserSelect;

type PersonInput = {
  name?: string;
  designation?: string;
  department?: string;
  employeeCode?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  coordinatorId?: string | null;
};

const blankToNull = (value: string | null | undefined) => (value === undefined ? undefined : value?.trim() ? value.trim() : null);

async function checkCoordinator(coordinatorId: string | null | undefined) {
  if (!coordinatorId) return;
  const coordinator = await prisma.user.findUnique({ where: { id: coordinatorId }, select: { role: true, isActive: true } });
  if (!coordinator || coordinator.role !== "COORDINATOR" || !coordinator.isActive) {
    throw badRequest("Choose an active coordinator");
  }
}

async function checkEmployeeCode(employeeCode: string | null | undefined, exceptId?: string) {
  if (!employeeCode) return;
  const other = await prisma.user.findUnique({ where: { employeeCode }, select: { id: true } });
  if (other && other.id !== exceptId) throw conflict(`Employee ID ${employeeCode} is already used`);
}

async function findPerson(id: string) {
  const person = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, username: true } });
  if (!person || (person.role !== "EMPLOYEE" && person.role !== "COORDINATOR")) throw notFound("Employee not found");
  return person;
}

const usernameTaken = async (candidate: string) => Boolean(await prisma.user.findUnique({ where: { username: candidate }, select: { id: true } }));

/** An unused email for a new person: username@company. The username is unique, but its email may belong to someone else. */
async function freeEmail(username: string) {
  let candidate = username;
  for (let n = 2; await prisma.user.findUnique({ where: { email: `${candidate}@${env.COMPANY_EMAIL_DOMAIN}` }, select: { id: true } }); n++) {
    candidate = `${username}${n}`;
  }
  return `${candidate}@${env.COMPANY_EMAIL_DOMAIN}`;
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** Employees and coordinators: the Travel Desk (PMO) adds them, gives them a login and maps employees to coordinators. */
export const travelPeopleService = {
  list() {
    return prisma.user.findMany({
      where: { role: { in: ["EMPLOYEE", "COORDINATOR"] } },
      select: PERSON_SELECT,
      orderBy: [{ role: "asc" }, { name: "asc" }]
    });
  },

  /** Adds a person and makes their login: a unique username, an email if none is given, and a temporary password. */
  async create(input: PersonInput & { kind: "EMPLOYEE" | "COORDINATOR" }) {
    const name = input.name!.trim();
    const employeeCode = blankToNull(input.employeeCode);
    await checkEmployeeCode(employeeCode);
    if (input.kind === "EMPLOYEE") await checkCoordinator(input.coordinatorId);

    const username = await uniqueUsername(name, usernameTaken);
    let email = blankToNull(input.email)?.toLowerCase() ?? null;
    if (email) {
      if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw conflict(`${email} is already used`);
    } else {
      email = await freeEmail(username);
    }

    const password = temporaryPassword();
    const user = await prisma.user.create({
      data: {
        name,
        email,
        username,
        role: input.kind,
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        designation: input.designation?.trim() || null,
        department: input.department?.trim() || null,
        employeeCode,
        contactNumber: blankToNull(input.contactNumber),
        travelCoordinatorId: input.kind === "EMPLOYEE" ? input.coordinatorId || null : null
      },
      select: PERSON_SELECT
    });
    return { person: user, credentials: { username, email, password } };
  },

  /**
   * Adds everyone in an Excel list as an employee. A name that already has an account is not added again; its designation is
   * filled in if it was blank. Nobody knows the first password: the Travel Desk makes a login for each person who needs one.
   */
  async importPeople(rows: Array<{ name: string; designation: string }>) {
    const users = await prisma.user.findMany({ select: { id: true, name: true, role: true, designation: true } });
    const byName = new Map(users.map((u) => [nameKey(u.name), u]));
    const passwordHash = await hashPassword(temporaryPassword());
    const result = { added: 0, updated: 0, skipped: [] as string[] };

    for (const row of rows) {
      const name = row.name.trim().replace(/\s+/g, " ");
      const designation = row.designation.trim().replace(/\s+/g, " ") || null;
      const existing = byName.get(nameKey(name));
      if (existing) {
        if (designation && !existing.designation && (existing.role === "EMPLOYEE" || existing.role === "COORDINATOR")) {
          await prisma.user.update({ where: { id: existing.id }, data: { designation } });
          existing.designation = designation;
          result.updated++;
        } else {
          result.skipped.push(name);
        }
        continue;
      }
      const username = await uniqueUsername(name, usernameTaken);
      const user = await prisma.user.create({
        data: { name, designation, username, email: await freeEmail(username), role: "EMPLOYEE", passwordHash, mustChangePassword: true },
        select: { id: true, name: true, role: true, designation: true }
      });
      byName.set(nameKey(name), user);
      result.added++;
    }
    return result;
  },

  /** Gives many employees the same coordinator at once (null takes it away). */
  async assignCoordinator(employeeIds: string[], coordinatorId: string | null) {
    await checkCoordinator(coordinatorId);
    const { count } = await prisma.user.updateMany({
      where: { id: { in: employeeIds }, role: "EMPLOYEE" },
      data: { travelCoordinatorId: coordinatorId }
    });
    return { updated: count };
  },

  /** Makes an employee a coordinator, or a coordinator an employee again. They log in again to get the right pages. */
  async setRole(id: string, role: "EMPLOYEE" | "COORDINATOR") {
    const person = await findPerson(id);
    if (role === "EMPLOYEE" && person.role === "COORDINATOR") {
      const [employees, waiting] = await Promise.all([
        prisma.user.count({ where: { travelCoordinatorId: id } }),
        prisma.travelRequest.count({ where: { coordinatorId: id, status: "PENDING_COORDINATOR" } })
      ]);
      if (employees > 0) throw badRequest(`Move this coordinator's ${employees} employee(s) to another coordinator first`);
      if (waiting > 0) throw badRequest(`${waiting} travel request(s) still wait for this coordinator's review`);
    }
    const [user] = await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: { role, travelCoordinatorId: role === "COORDINATOR" ? null : undefined },
        select: PERSON_SELECT
      }),
      prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })
    ]);
    return user;
  },

  async update(id: string, input: PersonInput) {
    const person = await findPerson(id);
    const employeeCode = blankToNull(input.employeeCode);
    await checkEmployeeCode(employeeCode, id);
    if (input.coordinatorId !== undefined) {
      if (person.role !== "EMPLOYEE") throw badRequest("Only an employee has a coordinator");
      await checkCoordinator(input.coordinatorId);
    }
    const email = blankToNull(input.email)?.toLowerCase();
    if (email) {
      const other = await prisma.user.findUnique({ where: { email }, select: { id: true } });
      if (other && other.id !== id) throw conflict(`${email} is already used`);
    }
    return prisma.user.update({
      where: { id },
      data: {
        name: input.name?.trim() || undefined,
        designation: input.designation === undefined ? undefined : input.designation.trim() || null,
        department: input.department === undefined ? undefined : input.department.trim() || null,
        employeeCode,
        contactNumber: blankToNull(input.contactNumber),
        email: email ?? undefined,
        travelCoordinatorId: input.coordinatorId === undefined ? undefined : input.coordinatorId || null
      },
      select: PERSON_SELECT
    });
  },

  /** A deactivated person cannot log in; their sessions end. A coordinator with employees must hand them over first. */
  async setActive(id: string, active: boolean) {
    const person = await findPerson(id);
    if (!active && person.role === "COORDINATOR") {
      const employees = await prisma.user.count({ where: { travelCoordinatorId: id, isActive: true } });
      if (employees > 0) throw badRequest(`Move this coordinator's ${employees} employee(s) to another coordinator first`);
    }
    const [user] = await prisma.$transaction([
      prisma.user.update({ where: { id }, data: { isActive: active }, select: PERSON_SELECT }),
      ...(active ? [] : [prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })])
    ]);
    return user;
  },

  /** A new temporary password (and a username for an older account that has none). They must change it at the next login. */
  async resetPassword(id: string) {
    const person = await findPerson(id);
    const username = person.username ?? (await uniqueUsername(person.name, usernameTaken));
    const password = temporaryPassword();
    const [user] = await prisma.$transaction([
      prisma.user.update({
        where: { id },
        data: { username, passwordHash: await hashPassword(password), mustChangePassword: true },
        select: PERSON_SELECT
      }),
      prisma.refreshToken.updateMany({ where: { userId: id, revokedAt: null }, data: { revokedAt: new Date() } })
    ]);
    return { person: user, credentials: { username, email: user.email, password } };
  },

  /** The employees a coordinator looks after. */
  myEmployees(coordinatorId: string) {
    return prisma.user.findMany({
      where: { travelCoordinatorId: coordinatorId },
      select: PERSON_SELECT,
      orderBy: { name: "asc" }
    });
  }
};
