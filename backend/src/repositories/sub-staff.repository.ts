import { prisma } from "../prisma/client.js";
import type { Prisma, SubStaffAssignmentStatus, SubStaffClientCategory } from "@prisma/client";

const projectSelect = { id: true, name: true, projectNumber: true } as const;

export const subStaffRepository = {
  list(filters: {
    status?: SubStaffAssignmentStatus;
    staffName?: string;
    siteName?: string;
    designation?: string;
    clientCategory?: SubStaffClientCategory;
  }) {
    return prisma.subStaffAssignment.findMany({
      where: {
        ...(filters.status ? { status: filters.status } : {}),
        ...(filters.staffName ? { staffName: { contains: filters.staffName, mode: "insensitive" } } : {}),
        ...(filters.siteName ? { siteName: { contains: filters.siteName, mode: "insensitive" } } : {}),
        ...(filters.designation ? { designation: { contains: filters.designation, mode: "insensitive" } } : {}),
        ...(filters.clientCategory ? { clientCategory: filters.clientCategory } : {})
      },
      include: { inputPlans: true, project: { select: projectSelect } },
      orderBy: [{ staffName: "asc" }, { sortOrder: "asc" }]
    });
  },

  findById(id: string) {
    return prisma.subStaffAssignment.findUnique({
      where: { id },
      include: { inputPlans: true, project: { select: projectSelect } }
    });
  },

  /** Known designations already in use, for the picker's dropdown (seeded list is merged on top in the service). */
  async distinctDesignations() {
    const rows = await prisma.subStaffAssignment.findMany({
      where: { designation: { not: "" } },
      select: { designation: true },
      distinct: ["designation"]
    });
    return rows.map((r) => r.designation.trim()).filter(Boolean);
  },

  async distinctStaffNames() {
    const rows = await prisma.subStaffAssignment.findMany({
      where: { staffName: { not: "" } },
      select: { staffName: true },
      distinct: ["staffName"]
    });
    return rows.map((r) => r.staffName.trim()).filter(Boolean);
  },

  nextSortOrder() {
    return prisma.subStaffAssignment.aggregate({ _max: { sortOrder: true } }).then((r) => (r._max.sortOrder ?? 0) + 1);
  },

  create(data: Prisma.SubStaffAssignmentUncheckedCreateInput) {
    return prisma.subStaffAssignment.create({ data, include: { project: { select: projectSelect } } });
  },

  update(id: string, data: Prisma.SubStaffAssignmentUncheckedUpdateInput) {
    return prisma.subStaffAssignment.update({
      where: { id },
      data,
      include: { project: { select: projectSelect } }
    });
  },

  delete(id: string) {
    return prisma.subStaffAssignment.delete({ where: { id } });
  },

  upsertPlan(
    assignmentId: string,
    year: number,
    month: number,
    values: { plannedDaysConstruction: number; plannedDaysDlp: number },
    autoPlanned: boolean
  ) {
    return prisma.subStaffInputPlan.upsert({
      where: { assignmentId_year_month: { assignmentId, year, month } },
      create: { assignmentId, year, month, ...values, autoPlanned },
      update: { ...values, autoPlanned }
    });
  },

  confirmPlan(assignmentId: string, year: number, month: number, confirmed: boolean) {
    return prisma.subStaffInputPlan.upsert({
      where: { assignmentId_year_month: { assignmentId, year, month } },
      create: { assignmentId, year, month, autoPlanned: !confirmed },
      update: { autoPlanned: !confirmed }
    });
  },

  listPlansForMonth(year: number, month: number) {
    return prisma.subStaffInputPlan.findMany({
      where: { year, month },
      include: { assignment: true }
    });
  },

  /** Repoints every assignment on the duplicate project (by id, or by a plain-text site name that was
   * never linked) onto the real/canonical project — used to clean up duplicate Project records created
   * by name mismatches (e.g. "Nandyal" in Billing vs "MORTH NANDYAL" from the staff register). */
  reassignProject(fromProjectId: string, fromProjectName: string, toProjectId: string, toProjectName: string) {
    return prisma.subStaffAssignment.updateMany({
      where: {
        OR: [
          { projectId: fromProjectId },
          { projectId: null, siteName: { equals: fromProjectName, mode: "insensitive" } }
        ]
      },
      data: { projectId: toProjectId, siteName: toProjectName }
    });
  },

  getAiCache(kind: string, cacheKey: string) {
    return prisma.subStaffAiCache.findUnique({ where: { kind_cacheKey: { kind, cacheKey } } });
  },

  saveAiCache(kind: string, cacheKey: string, fingerprint: string, payload: Prisma.InputJsonValue) {
    return prisma.subStaffAiCache.upsert({
      where: { kind_cacheKey: { kind, cacheKey } },
      create: { kind, cacheKey, fingerprint, payload },
      update: { fingerprint, payload }
    });
  },

  /** Saves several months' planned days at once (both phases per row), marked as manual/confirmed. */
  setPlansBulk(
    year: number,
    month: number,
    rows: Array<{ assignmentId: string; plannedDaysConstruction: number; plannedDaysDlp: number }>
  ) {
    return prisma.$transaction(
      rows.map((r) =>
        prisma.subStaffInputPlan.upsert({
          where: { assignmentId_year_month: { assignmentId: r.assignmentId, year, month } },
          create: {
            assignmentId: r.assignmentId,
            year,
            month,
            plannedDaysConstruction: r.plannedDaysConstruction,
            plannedDaysDlp: r.plannedDaysDlp,
            autoPlanned: false
          },
          update: { plannedDaysConstruction: r.plannedDaysConstruction, plannedDaysDlp: r.plannedDaysDlp, autoPlanned: false }
        })
      )
    );
  },

  /** `days` are days of the month; empty = back to automatic dates. */
  setPlanDates(assignmentId: string, year: number, month: number, days: number[]) {
    const dates = { scheduleDays: days, scheduleFromDay: null, scheduleToDay: null };
    return prisma.subStaffInputPlan.upsert({
      where: { assignmentId_year_month: { assignmentId, year, month } },
      create: { assignmentId, year, month, ...dates, autoPlanned: false },
      update: dates
    });
  },

  /** Posts / unposts / adjusts months atomically: each item updates the assignment's Used MM (and,
   * when given, its Last Billed Month / Date — null clears) and its plan row's posting fields. */
  applyPosting(
    items: Array<{
      planId: string;
      assignmentId: string;
      usedMm: number;
      lastBilledMonth?: Date | null;
      lastBilledDate?: Date | null;
      plan: {
        postedMm?: number;
        postedAt?: Date | null;
        prevLastBilledMonth?: Date | null;
        prevLastBilledDate?: Date | null;
      };
    }>
  ) {
    return prisma.$transaction(
      items.flatMap((i) => [
        prisma.subStaffAssignment.update({
          where: { id: i.assignmentId },
          data: {
            usedMm: i.usedMm,
            ...(i.lastBilledMonth !== undefined ? { lastBilledMonth: i.lastBilledMonth } : {}),
            ...(i.lastBilledDate !== undefined ? { lastBilledDate: i.lastBilledDate } : {})
          }
        }),
        prisma.subStaffInputPlan.update({ where: { id: i.planId }, data: i.plan })
      ])
    );
  },

  /** Several per-record updates (each with its own derived values) applied atomically. */
  updateManyIndividually(updates: Array<{ id: string; data: Prisma.SubStaffAssignmentUncheckedUpdateInput }>) {
    return prisma.$transaction(
      updates.map(({ id, data }) => prisma.subStaffAssignment.update({ where: { id }, data }))
    );
  },

  renameDesignation(fromDesignation: string, toDesignation: string) {
    return prisma.subStaffAssignment.updateMany({
      where: { designation: { equals: fromDesignation, mode: "insensitive" } },
      data: { designation: toDesignation }
    });
  }
};
