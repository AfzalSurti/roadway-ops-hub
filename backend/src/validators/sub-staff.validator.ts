import { z } from "zod";

const numeric = z.coerce.number().optional();
const status = z.enum(["ACTIVE", "LEFT"]);
const clientCategory = z.enum(["MORTH", "NHAI", "NH_DIVISION", "OTHER"]);
const eotAppliesTo = z.enum(["CONSTRUCTION", "DLP"]);

export const upsertSubStaffAssignmentSchema = z.object({
  siteName: z.string().trim().max(200).optional(),
  projectId: z.string().min(1).nullable().optional(),
  projectNumber: z.string().trim().max(40).optional(),
  clientCategory: clientCategory.optional(),
  staffName: z.string().trim().max(200).optional(),
  designation: z.string().trim().max(200).optional(),
  coOrdinator: z.string().trim().max(200).optional(),
  rate: numeric,
  constructionPeriodMonths: numeric,
  dlpMonths: numeric,
  eotMonths: numeric,
  eotAppliesTo: eotAppliesTo.optional(),
  totalPeriodMonths: numeric,
  startDate: z.string().trim().max(40).nullable().optional(),
  endDate: z.string().trim().max(40).nullable().optional(),
  lastBilledMonth: z.string().trim().max(40).nullable().optional(),
  lastBilledDate: z.string().trim().max(40).nullable().optional(),
  mmConstruction: numeric,
  mmDlp: numeric,
  mmEot: numeric,
  mmEotConstruction: numeric,
  mmEotDlp: numeric,
  totalMm: numeric,
  usedMm: numeric,
  remark: z.string().trim().max(2000).optional(),
  status: status.optional()
});

export const bulkImportSubStaffAssignmentsSchema = z.object({
  rows: z.array(upsertSubStaffAssignmentSchema).min(1, "No rows to import")
});

export const setPlanDaySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  field: z.enum(["construction", "dlp"]),
  value: z.coerce.number().min(0).max(31)
});

export const lossReportSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  clientCategory: clientCategory.optional()
});

export const generatePlanSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12)
});

export const clashSolutionSchema = z.object({
  staffName: z.string().trim().min(1),
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  regenerate: z.boolean().optional(),
  clientCategory: clientCategory.optional()
});

export const applyClashSolutionSchema = z.object({
  staffName: z.string().trim().min(1),
  clientCategory: clientCategory.optional(),
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  explanation: z.string().max(5000).default(""),
  allocations: z
    .array(
      z.object({
        assignmentId: z.string().min(1),
        siteName: z.string().default(""),
        designation: z.string().default(""),
        constructionDays: z.coerce.number().min(0).max(31),
        dlpDays: z.coerce.number().min(0).max(31)
      })
    )
    .min(1)
});

export const confirmPlanDaySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  confirmed: z.boolean()
});

export const bulkReassignProjectSchema = z.object({
  fromProjectId: z.string().min(1),
  toProjectId: z.string().min(1),
  renameTo: z.string().trim().max(200).optional()
});

export const bulkRenameDesignationSchema = z.object({
  fromDesignation: z.string().trim().min(1),
  toDesignation: z.string().trim().min(1)
});

export const createTpiStaffSchema = z.object({
  name: z.string().trim().min(1).max(200),
  designation: z.string().trim().max(200).optional(),
  remark: z.string().trim().max(1000).optional()
});

export const updateTpiStaffSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  designation: z.string().trim().max(200).optional(),
  remark: z.string().trim().max(1000).optional()
});

export const importTpiStaffSchema = z.object({
  rows: z
    .array(
      z.object({
        srNo: z.coerce.number().int().min(0).nullable().optional(),
        name: z.string().trim().max(200),
        designation: z.string().trim().max(200).optional()
      })
    )
    .min(1, "No rows to import")
    .max(5000)
});

export const tpiPlacementSchema = z.object({ regenerate: z.boolean().optional() });

export const staffPlacementSchema = z.object({
  staffName: z.string().trim().min(1).max(200),
  regenerate: z.boolean().optional()
});

export const deployToSlotSchema = z.object({
  slotAssignmentId: z.string().min(1),
  staffName: z.string().trim().min(1).max(200)
});

export const updateProjectPeriodSchema = z.object({
  siteName: z.string().trim().min(1).max(200),
  constructionPeriodMonths: z.coerce.number().min(0).max(600).optional(),
  dlpMonths: z.coerce.number().min(0).max(600).optional(),
  eotMonths: z.coerce.number().min(0).max(600).optional(),
  eotAppliesTo: eotAppliesTo.optional(),
  startDate: z.string().trim().max(40).nullable().optional(),
  lastBilledDate: z.string().trim().max(40).nullable().optional(),
  lastBilledMonth: z.string().trim().max(40).nullable().optional(),
  mmEot: z.coerce.number().min(0).max(600).optional(),
  mmEotConstruction: z.coerce.number().min(0).max(600).optional(),
  mmEotDlp: z.coerce.number().min(0).max(600).optional()
});

export const setPlanDatesSchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100),
  month: z.coerce.number().int().min(1).max(12),
  from: z.coerce.number().int().min(1).max(31).nullable(),
  to: z.coerce.number().int().min(1).max(31).nullable()
});

export const renameProjectSchema = z.object({
  siteName: z.string().trim().min(1).max(200),
  newName: z.string().trim().max(200).optional(),
  clientCategory: clientCategory.optional()
});
