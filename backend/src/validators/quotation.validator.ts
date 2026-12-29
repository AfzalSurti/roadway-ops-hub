import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}/, "Enter a valid date").pipe(z.coerce.date());
const amount = z.number().min(0).max(1e12);
const lines = z.array(text(2000).min(1)).max(50);

const scope = z.array(z.object({ title: text(1000).min(1), items: lines })).max(50);

const terms = z.object({
  validity: lines,
  /** value is a % of the amount, or a lump sum in Rs. */
  payment: z.array(z.object({ description: text(1000).min(1), unit: z.enum(["PERCENT", "LS"]), value: amount })).max(50),
  timeFrame: lines,
  inclusions: lines,
  exclusions: lines,
  /** Our quotation only: taxes, a note under the fees, and whom to contact */
  taxes: lines.optional(),
  paymentNotes: lines.optional(),
  notes: lines.optional(),
  contacts: lines.optional()
});

const url = text(1000).nullable().optional();

export const quotationSchema = z.object({
  direction: z.enum(["OUTGOING", "INCOMING"]),
  quotationNo: text(100).min(1, "Quotation No. is required"),
  quotationDate: date,
  companyCode: z.enum(["G", "S"]),
  workCategory: text(10).min(1, "Service type is required"),
  nameOfWork: text(1000).min(1, "Name of work is required"),
  department: text(100),
  state: text(100),
  district: text(200),
  projectLengthKm: z.number().min(0).max(100000),
  partyName: text(300).min(1, "Name is required"),
  partyAddress: text(1000),
  partyPincode: text(10),
  partyGstNumber: text(20),
  contactName: text(200),
  contactNumber: text(50),
  email: text(200),
  // A row of tests also has its qty, unit and rate, and the key of the standard test.
  fees: z.array(z.object({ description: text(1000).min(1), amount, qty: amount.optional(), unit: text(30).optional(), rate: amount.optional(), test: text(20).optional() })).min(1, "Add the fees").max(50),
  gstPercent: z.number().min(0).max(100),
  scope,
  terms,
  status: z.enum(["DRAFT", "SENT", "LOST"]),
  attachmentUrl: url,
  remarks: text(4000),
  tenderBidId: z.string().nullable().optional(),
  /** Set when the quotation is made from a Detailed Design estimate */
  designEstimateId: z.string().nullable().optional()
});

export const quotationWorkOrderSchema = z.object({
  type: z.enum(["LOI", "WORK_ORDER"]),
  orderNo: text(200).min(1, "Work Order No. is required"),
  orderDate: date,
  amount: amount.positive("Enter the work order amount"),
  gstPercent: z.number().min(0).max(100),
  scope,
  terms,
  letterUrl: url,
  remarks: text(4000)
});

export const quotationFormatSchema = z.object({
  fileUrl: text(1000).min(1, "Upload the standard file"),
  fileName: text(300).min(1),
  scope,
  terms
});

export type QuotationFormatInput = z.infer<typeof quotationFormatSchema>;
export type QuotationInput = z.infer<typeof quotationSchema>;
export type QuotationWorkOrderInput = z.infer<typeof quotationWorkOrderSchema>;

const figure = z.number().min(0).max(1e12);
const label = text(300);

/** A Detailed Design estimate: the project's quantities and the rates (all editable). */
export const designEstimateSchema = z.object({
  nameOfWork: text(1000).min(1, "Name of work is required"),
  partyName: text(300),
  partyAddress: text(1000),
  department: text(100),
  state: text(100),
  lengthKm: z.number().min(0).max(100000),
  data: z.object({
    /** Borehole charge per running metre (soil / rock) */
    boreRate: figure,
    /** Additional expenses on the rate per km, in % */
    additionalPercent: z.number().min(0).max(1000),
    perKm: z.array(z.object({ label, rate: figure })).max(50),
    lumpSum: z.array(z.object({ label, amount: figure })).max(50),
    structures: z.array(z.object({ label, count: figure, rate: figure, boreholes: figure, depth: figure })).max(50),
    misc: z.array(z.object({ label, qty: figure, unit: text(30), rate: figure })).max(80)
  }),
  estimatedAmount: figure,
  quotedFee: figure
});

export type DesignEstimateInput = z.infer<typeof designEstimateSchema>;
