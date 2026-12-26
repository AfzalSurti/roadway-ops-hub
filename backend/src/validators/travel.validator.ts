import { z } from "zod";

const text = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) => text(max).optional().nullable();

/** A person the Travel Desk adds: an employee (with a coordinator) or a coordinator. */
export const travelPersonSchema = z.object({
  kind: z.enum(["EMPLOYEE", "COORDINATOR"]),
  name: text(120).min(2, "Enter the full name"),
  designation: text(120).min(1, "Enter the designation"),
  department: text(120).optional(),
  employeeCode: optionalText(40),
  contactNumber: optionalText(20),
  /** Left blank, one is made from the username and the company domain. */
  email: z.string().trim().toLowerCase().email("Enter a valid email").optional().nullable().or(z.literal("")),
  coordinatorId: z.string().min(1).optional().nullable()
});

export const updateTravelPersonSchema = travelPersonSchema.omit({ kind: true }).partial();

export const travelPersonActiveSchema = z.object({ active: z.boolean() });

export const travelPersonRoleSchema = z.object({ role: z.enum(["EMPLOYEE", "COORDINATOR"]) });

export const travelAssignCoordinatorSchema = z.object({
  employeeIds: z.array(z.string().min(1)).min(1, "Choose the employees").max(1000),
  coordinatorId: z.string().min(1).nullable()
});

/** Names and designations read from an Excel file. */
export const travelImportPeopleSchema = z.object({
  people: z.array(z.object({ name: text(120).min(2), designation: text(120) })).min(1, "No names found").max(1000)
});

const passengerSchema = z.object({
  name: text(120).min(1, "Enter each passenger's name"),
  department: text(120).default(""),
  age: z.number().int().min(0).max(120).nullable().optional(),
  gender: text(20).default(""),
  travelClass: text(40).default(""),
  mobile: text(20).default("")
});

export const travelRequestSchema = z.object({
  fromPlace: text(120).min(1, "Enter where the journey starts"),
  toPlace: text(120).min(1, "Enter the destination"),
  journeyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date of journey"),
  journeyTime: z.enum(["MORNING", "EVENING"]),
  persons: z.number().int().min(1).max(50),
  mode: z.enum(["FLIGHT", "TRAIN", "BUS", "CAB", "HOTEL"]),
  bookingFor: text(200).default(""),
  projectNumber: text(60).default(""),
  purpose: text(2000).min(1, "Enter the purpose of visit"),
  isUrgent: z.boolean().default(false),
  passengers: z.array(passengerSchema).max(50).default([]),
  /** true = send it to the coordinator now; false = keep it as a draft. */
  submit: z.boolean().default(false)
});

const travelOptionSchema = z.object({
  mode: z.enum(["FLIGHT", "TRAIN", "BUS", "CAB", "HOTEL"]),
  title: text(200).min(1, "Name each option"),
  details: text(1000).default(""),
  amount: z.number().min(0).max(1e9),
  link: text(2000).regex(/^(https?:\/\/.*)?$/i, "The link must start with http:// or https://").default("")
});

export const travelActionSchema = z
  .object({
    action: z.enum(["FORWARDED", "APPROVED", "REJECTED", "CHANGES_REQUESTED", "CANCELLED"]),
    remarks: text(2000).optional(),
    /** The Travel Desk's choices for the HOD, sent when it approves. */
    options: z.array(travelOptionSchema).max(10).optional(),
    /** The option the HOD chose. */
    optionId: z.string().min(1).optional()
  })
  .refine((v) => !["REJECTED", "CHANGES_REQUESTED", "CANCELLED"].includes(v.action) || (v.remarks ?? "").length > 0, {
    message: "Write the reason in the remarks",
    path: ["remarks"]
  });

export const travelApprovalLinkSchema = z.object({ token: z.string().min(1).max(300) });

/** The HOD's yes or no from the link. */
export const travelApprovalLinkDecisionSchema = travelApprovalLinkSchema
  .extend({ action: z.enum(["APPROVED", "REJECTED"]), remarks: text(1900).optional(), optionId: z.string().min(1).optional() })
  .refine((v) => v.action !== "REJECTED" || (v.remarks ?? "").length > 0, { message: "Write the reason in the remarks", path: ["remarks"] });

export const travelBookingSchema = z.object({
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the date of booking"),
  pnrNo: text(60).default(""),
  amount: z.number().min(0).max(1e9),
  ticketSentTo: text(200).default(""),
  bookingNo: text(60).default(""),
  /** Tickets uploaded through /uploads, to keep with the request. */
  attachmentIds: z.array(z.string().min(1)).max(20).default([])
});
