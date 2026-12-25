import { randomInt } from "node:crypto";
import type { Role, TravelAction, TravelRequestStatus } from "@prisma/client";

/** What a role may do to a request at a status, and where it goes. Anything not listed is refused. */
const STEPS: Partial<Record<Role, Partial<Record<TravelRequestStatus, Partial<Record<TravelAction, TravelRequestStatus>>>>>> = {
  COORDINATOR: {
    PENDING_COORDINATOR: { FORWARDED: "PENDING_ADMIN", CHANGES_REQUESTED: "CHANGES_REQUESTED", REJECTED: "REJECTED" }
  },
  PMO: {
    PENDING_ADMIN: { APPROVED: "PENDING_HOD", CHANGES_REQUESTED: "CHANGES_REQUESTED", REJECTED: "REJECTED" },
    // Cancelling an approved or booked trip (SOP 4: with approval, the Travel Desk records it).
    APPROVED: { CANCELLED: "CANCELLED" },
    BOOKED: { CANCELLED: "CANCELLED" }
  },
  HOD: {
    // A rejection goes back to the Travel Desk, which gives other options or answers the employee.
    PENDING_HOD: { APPROVED: "APPROVED", REJECTED: "PENDING_ADMIN" }
  },
  EMPLOYEE: {
    DRAFT: { CANCELLED: "CANCELLED" },
    CHANGES_REQUESTED: { CANCELLED: "CANCELLED" },
    PENDING_COORDINATOR: { CANCELLED: "CANCELLED" },
    PENDING_ADMIN: { CANCELLED: "CANCELLED" },
    PENDING_HOD: { CANCELLED: "CANCELLED" }
  }
};

/** The status after `action`, or null when this role may not do it now. */
export function nextTravelStatus(role: Role, status: TravelRequestStatus, action: TravelAction): TravelRequestStatus | null {
  return STEPS[role]?.[status]?.[action] ?? null;
}

/** The actions a role can take on a request at a status (for the buttons). */
export function travelActionsFor(role: Role, status: TravelRequestStatus): TravelAction[] {
  return Object.keys(STEPS[role]?.[status] ?? {}) as TravelAction[];
}

/** afzal.surti from "Afzal Surti": letters and digits only, words joined by dots. */
export function usernameBase(name: string) {
  const words = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9\s.]/g, " ")
    .split(/[\s.]+/)
    .filter(Boolean);
  return words.join(".").slice(0, 40) || "user";
}

/** The first of afzal.surti, afzal.surti2, afzal.surti3 ... that `taken` says is free. */
export async function uniqueUsername(name: string, taken: (candidate: string) => Promise<boolean>) {
  const base = usernameBase(name);
  for (let n = 1; n < 1000; n++) {
    const candidate = n === 1 ? base : `${base}${n}`;
    if (!(await taken(candidate))) return candidate;
  }
  throw new Error("Could not find a free username");
}

/** A random temporary password: 10 characters, with no look-alike characters, always with a digit. */
export function temporaryPassword() {
  const letters = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const pick = (pool: string) => pool[randomInt(pool.length)];
  const middle = Array.from({ length: 8 }, () => pick(letters + digits)).join("");
  return pick(letters) + middle + pick(digits);
}
