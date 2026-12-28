import { z } from "zod";

const numeric = z.coerce.number().optional();

export const upsertBillingEntrySchema = z.object({
  date: z.string().trim().max(40).nullable().optional(),
  raBillNo: z.string().trim().max(100).optional(),
  billNo: z.string().trim().max(100).optional(),
  month: z.string().trim().max(60).optional(),
  basicAmountClaimed: numeric,
  basicAmountPassed: numeric,
  gstAmount: numeric,
  totalAmount: numeric,
  creditAmount: numeric,
  creditGst: numeric,
  creditTotal: numeric,
  tds: numeric,
  cess: numeric,
  sdRetention: numeric,
  gstDeduction: numeric,
  amountToReceive: numeric,
  chequeAmount: numeric,
  amountHold: numeric,
  gstReceived: numeric
});

/** A project found in a billing workbook: its number, the sheet's name for it and its cost. */
export const registerProjectSchema = z.object({
  projectNumber: z.string().trim().regex(/^GS[A-Z]{2}\d{4}[A-Z]$/i, "Enter a project number like GSAE2501R"),
  name: z.string().trim().min(1, "Enter the project name").max(200),
  projectCost: z.number().min(0).max(1e12)
});

/** Accounts' edit of a project. */
export const updateBillingProjectSchema = z.object({
  name: z.string().trim().min(2, "Enter the project name").max(500),
  projectNumber: z.string().trim().toUpperCase().min(1, "Enter the project number").max(100),
  projectCost: z.number().min(0).max(1e12),
  clientName: z.string().trim().max(300),
  workOrderNumber: z.string().trim().max(200),
  workOrderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date").nullable()
});

export const bulkImportBillingEntriesSchema = z.object({
  rows: z.array(upsertBillingEntrySchema).min(1, "No rows to import")
});

const amount = z.number().min(0).max(1e12);

const billHead = z.enum([
  "KEY_STAFF",
  "SUB_STAFF",
  "SUPPORT_STAFF",
  "TRANSPORT",
  "DUTY_TRAVEL",
  "OFFICE_RENT",
  "OFFICE_SUPPLIES",
  "FURNITURE",
  "REPORTS",
  "SURVEY",
  "CONTINGENCIES"
]);

export const billingContractSchema = z.object({
  type: z.enum(["HEAD_WISE", "PERCENTAGE"]),
  typeName: z.string().trim().max(100).optional(),
  gstMode: z.enum(["CGST_SGST", "IGST"]),
  percentage: z.number().min(0).max(100),
  openingAmount: amount,
  tdsPercent: z.number().min(0).max(100),
  items: z
    .array(
      z.object({
        id: z.string().optional(),
        head: billHead,
        description: z.string().trim().min(1, "Every item needs a description").max(300),
        name: z.string().trim().max(200),
        rate: amount,
        contractQty: amount,
        openingQty: amount
      })
    )
    .max(300)
});

export const billDetailsSchema = z.object({ billTo: z.string().trim().max(1000), gstNumber: z.string().trim().max(30) });

export const detailedBillSchema = z.object({
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .nullable()
    .optional(),
  raBillNo: z.string().trim().max(100),
  billNo: z.string().trim().max(100),
  month: z.string().trim().max(60),
  contractorCost: amount,
  gstMode: z.enum(["CGST_SGST", "IGST"]),
  escalationPercent: z
    .number()
    .refine((value) => [0, 5, 10, 15, 20, 25, 30].includes(value), "Escalation must be 5, 10, 15, 20, 25 or 30%"),
  escalationPrevious: amount,
  escalationNote: z.string().trim().max(500),
  lines: z.array(z.object({ itemId: z.string(), qty: amount })).max(300)
});
