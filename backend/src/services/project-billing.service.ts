import { projectBillingRepository } from "../repositories/project-billing.repository.js";
import { detailedBillRepository } from "../repositories/detailed-bill.repository.js";
import { projectRepository } from "../repositories/project.repository.js";
import { projectRequisitionFormRepository } from "../repositories/project-requisition-form.repository.js";
import { badRequest, notFound } from "../utils/errors.js";

type BillingEntryFields = {
  date?: string | null;
  raBillNo?: string;
  billNo?: string;
  month?: string;
  basicAmountClaimed?: number;
  basicAmountPassed?: number;
  gstAmount?: number;
  totalAmount?: number;
  creditAmount?: number;
  creditGst?: number;
  creditTotal?: number;
  tds?: number;
  cess?: number;
  sdRetention?: number;
  gstDeduction?: number;
  amountToReceive?: number;
  chequeAmount?: number;
  amountHold?: number;
  gstReceived?: number;
};

function round2(value: number) {
  return Number((value ?? 0).toFixed(2));
}

function parseDateField(value?: string | null) {
  if (value === undefined) return undefined;
  if (!value) return null;
  const date = new Date(value.includes("T") ? value : `${value}T12:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

const NUMERIC_FIELDS = [
  "basicAmountClaimed",
  "basicAmountPassed",
  "gstAmount",
  "totalAmount",
  "creditAmount",
  "creditGst",
  "creditTotal",
  "tds",
  "cess",
  "sdRetention",
  "gstDeduction",
  "amountToReceive",
  "chequeAmount",
  "amountHold",
  "gstReceived"
] as const;

function normalizeNumbers(fields: BillingEntryFields) {
  const out: Record<string, number> = {};
  for (const key of NUMERIC_FIELDS) {
    if (fields[key] !== undefined) out[key] = round2(Number(fields[key]) || 0);
  }
  return out;
}

/**
 * The least a requisition form needs for a project to show in Billing and Financial Planning. Everything
 * else is left blank, to be filled in on the project's requisition form later.
 */
function registerRequisition(projectId: string, projectNumber: string, name: string, projectCost: number) {
  const today = new Date();
  const gst = round2(projectCost * 0.18);
  return {
    projectId,
    costCentreDepartment: "",
    hodDirectorName: "",
    applicationDate: today,
    clientName: "",
    billingName: "",
    addressWithPincode: "",
    pincode: "",
    gstNumber: "",
    gstType: "REGISTERED",
    contactName: "",
    contactNumber: "",
    designation: "",
    department: "",
    panTanNumber: "",
    email: "",
    workOrderValue: projectCost.toFixed(2),
    projectStartingDate: today,
    projectDurationDays: 0,
    projectCompletionDate: today,
    workOrderNumber: "",
    newProjectNumber: projectNumber,
    amountOfWorkOrder: projectCost.toFixed(2),
    gstAmount: gst.toFixed(2),
    totalAmount: round2(projectCost + gst).toFixed(2),
    emdAmount: "0.00",
    pgSdAmount: "0.00",
    nameOfWork: name,
    locationDistrict: "",
    state: "",
    approvedProjectNumber: projectNumber,
    approvedBy: "Added with the billing register import"
  };
}

export const projectBillingService = {
  listByProject(projectId: string) {
    return projectBillingRepository.listByProject(projectId);
  },

  /** The "To," block and our GST No. printed on every bill of the project; blank goes back to the project's own details. */
  async saveBillDetails(projectId: string, { billTo, gstNumber }: { billTo: string; gstNumber: string }) {
    if (!(await projectRepository.findById(projectId))) throw notFound("Project not found");
    await projectRepository.update(projectId, { billTo, billGstNumber: gstNumber });
    return { billTo, gstNumber };
  },

  async create(projectId: string, payload: BillingEntryFields) {
    const sortOrder = await projectBillingRepository.nextSortOrder(projectId);
    return projectBillingRepository.create({
      projectId,
      date: parseDateField(payload.date) ?? null,
      raBillNo: payload.raBillNo?.trim() || "",
      billNo: payload.billNo?.trim() || "",
      month: payload.month?.trim() || "",
      sortOrder,
      ...normalizeNumbers(payload)
    });
  },

  /**
   * A project named in a billing workbook. One with this number already is used as it is (given a short
   * requisition form only if it has none, so it shows in Billing); otherwise it is added with the
   * sheet's name and cost.
   */
  async registerProject({ projectNumber, name, projectCost }: { projectNumber: string; name: string; projectCost: number }) {
    const number = projectNumber.trim().toUpperCase();
    const existing = await projectBillingRepository.findProjectByNumber(number);
    let project = existing ? { id: existing.id, name: existing.name } : null;
    let action: "existing" | "completed" | "created" = "existing";

    if (!project) {
      // Project names are unique, so a name already used by another project gets the number added.
      const nameTaken = await projectRepository.findByNameCaseInsensitive(name);
      const gst = round2(projectCost * 0.18);
      project = await projectRepository.create({
        name: nameTaken ? `${name} (${number})` : name,
        projectNumber: number,
        woAmount: projectCost.toFixed(2),
        woGstAmount: gst.toFixed(2),
        woTotalAmount: round2(projectCost + gst).toFixed(2)
      });
      action = "created";
    }
    if (!existing?.requisitionForm) {
      await projectRequisitionFormRepository.upsert(project.id, registerRequisition(project.id, number, name, projectCost));
      if (action === "existing") action = "completed";
    }
    return { id: project.id, name: project.name, projectNumber: number, action };
  },

  async bulkImport(projectId: string, rows: BillingEntryFields[]) {
    const created: Array<{ row: number; id: string }> = [];
    const errors: Array<{ row: number; message: string }> = [];
    // Importing the same register again must not add its bills twice.
    const billNumbers = new Set(
      (await projectBillingRepository.listByProject(projectId)).map((e: { raBillNo: string }) => e.raBillNo.trim().toLowerCase()).filter(Boolean)
    );

    for (let index = 0; index < rows.length; index += 1) {
      const raBillNo = rows[index].raBillNo?.trim() ?? "";
      if (raBillNo && billNumbers.has(raBillNo.toLowerCase())) {
        errors.push({ row: index + 1, message: `${raBillNo} is already in the system, so it was skipped` });
        continue;
      }
      if (raBillNo) billNumbers.add(raBillNo.toLowerCase());
      try {
        const entry = await this.create(projectId, rows[index]);
        created.push({ row: index + 1, id: entry.id });
      } catch (error) {
        errors.push({ row: index + 1, message: error instanceof Error ? error.message : "Failed to import row" });
      }
    }

    return { createdCount: created.length, failedCount: errors.length, created, errors };
  },

  async update(id: string, payload: BillingEntryFields) {
    const existing = await projectBillingRepository.findById(id);
    if (!existing) throw notFound("Billing entry not found");
    if (
      existing.isDetailed &&
      payload.basicAmountClaimed !== undefined &&
      round2(payload.basicAmountClaimed) !== existing.basicAmountClaimed
    ) {
      throw badRequest("This bill's claimed amount comes from its details — change it from the bill's Summary.");
    }
    return projectBillingRepository.update(id, {
      date: parseDateField(payload.date),
      raBillNo: payload.raBillNo?.trim(),
      billNo: payload.billNo?.trim(),
      month: payload.month?.trim(),
      ...normalizeNumbers(payload)
    });
  },

  async remove(id: string) {
    const existing = await projectBillingRepository.findById(id);
    if (!existing) throw notFound("Billing entry not found");
    if (existing.isDetailed) {
      const bills = await detailedBillRepository.listDetailed(existing.projectId);
      if (bills[bills.length - 1]?.id !== id) {
        throw badRequest("Only the latest bill can be deleted — later bills are worked out on top of this one.");
      }
    }
    await projectBillingRepository.delete(id);
    return { deleted: true };
  },

  /** Per-project rollup: how many bills, how many have a cheque amount recorded (passed) vs not (remaining). */
  async getSummary() {
    const projects = await projectBillingRepository.listProjectsWithEntries();

    const rows = projects.map((project) => {
      const entries = project.billingEntries;
      const billsPassed = entries.filter((e) => e.chequeAmount > 0).length;
      const totals = entries.reduce(
        (acc, e) => ({
          basicAmountClaimed: acc.basicAmountClaimed + e.basicAmountClaimed,
          basicAmountPassed: acc.basicAmountPassed + e.basicAmountPassed,
          gstAmount: acc.gstAmount + e.gstAmount,
          totalAmount: acc.totalAmount + e.totalAmount,
          tds: acc.tds + e.tds,
          sdRetention: acc.sdRetention + e.sdRetention,
          gstDeduction: acc.gstDeduction + e.gstDeduction,
          amountToReceive: acc.amountToReceive + e.amountToReceive,
          chequeAmount: acc.chequeAmount + e.chequeAmount,
          amountHold: acc.amountHold + e.amountHold,
          gstReceived: acc.gstReceived + e.gstReceived
        }),
        {
          basicAmountClaimed: 0,
          basicAmountPassed: 0,
          gstAmount: 0,
          totalAmount: 0,
          tds: 0,
          sdRetention: 0,
          gstDeduction: 0,
          amountToReceive: 0,
          chequeAmount: 0,
          amountHold: 0,
          gstReceived: 0
        }
      );

      return {
        projectId: project.id,
        projectName: project.name,
        projectNumber: project.projectNumber,
        billsCount: entries.length,
        billsPassedCount: billsPassed,
        billsRemainingCount: entries.length - billsPassed,
        remainingAmount: round2(totals.totalAmount - totals.chequeAmount),
        basicAmountClaimed: round2(totals.basicAmountClaimed),
        basicAmountPassed: round2(totals.basicAmountPassed),
        gstAmount: round2(totals.gstAmount),
        totalAmount: round2(totals.totalAmount),
        tds: round2(totals.tds),
        sdRetention: round2(totals.sdRetention),
        gstDeduction: round2(totals.gstDeduction),
        amountToReceive: round2(totals.amountToReceive),
        chequeAmount: round2(totals.chequeAmount),
        amountHold: round2(totals.amountHold),
        gstReceived: round2(totals.gstReceived)
      };
    });

    const grandTotal = rows.reduce(
      (acc, row) => ({
        billsCount: acc.billsCount + row.billsCount,
        billsPassedCount: acc.billsPassedCount + row.billsPassedCount,
        billsRemainingCount: acc.billsRemainingCount + row.billsRemainingCount,
        basicAmountClaimed: round2(acc.basicAmountClaimed + row.basicAmountClaimed),
        totalAmount: round2(acc.totalAmount + row.totalAmount),
        chequeAmount: round2(acc.chequeAmount + row.chequeAmount),
        remainingAmount: round2(acc.remainingAmount + row.remainingAmount)
      }),
      {
        billsCount: 0,
        billsPassedCount: 0,
        billsRemainingCount: 0,
        basicAmountClaimed: 0,
        totalAmount: 0,
        chequeAmount: 0,
        remainingAmount: 0
      }
    );

    return { rows, grandTotal };
  }
};
