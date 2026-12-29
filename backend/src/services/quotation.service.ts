import type { Prisma, QuotationDirection } from "@prisma/client";
import { logger } from "../config/logger.js";
import { projectRepository } from "../repositories/project.repository.js";
import { quotationRepository, type QuotationRecord } from "../repositories/quotation.repository.js";
import { userRepository } from "../repositories/user.repository.js";
import { prisma } from "../prisma/client.js";
import { badRequest, conflict, forbidden, notFound } from "../utils/errors.js";
import { nextNumber, numberSeries, QUOTATION_COMPANY_PREFIX } from "../utils/quotation.js";
import type { QuotationFormatInput, QuotationInput, QuotationWorkOrderInput } from "../validators/quotation.validator.js";
import { notificationService } from "./notification.service.js";

const money = (value: number) => value.toFixed(2);

/**
 * The one service a QUOTATION login works on (e.g. DD), or null for every service:
 * the Quotation admin, and Admin / HOD.
 */
export async function quotationCategoryOf(user: { id: string; role: string }) {
  if (user.role !== "QUOTATION") return null;
  const found = await prisma.user.findUnique({ where: { id: user.id }, select: { quotationCategory: true } });
  return found?.quotationCategory || null;
}

/** A login limited to one service cannot touch another service's quotations. */
function checkCategory(category: string | null, workCategory: string) {
  if (category && workCategory !== category) throw forbidden(`This login works on ${category} quotations only`);
}

function toData(input: QuotationInput) {
  const { designEstimateId: _designEstimateId, ...rest } = input;
  return {
    ...rest,
    // Work orders to vendors are always given by Geo Designs.
    companyCode: input.direction === "INCOMING" ? "G" : input.companyCode,
    amount: input.fees.reduce((sum, fee) => sum + fee.amount, 0),
    tenderBidId: input.tenderBidId || null
  };
}

function orderAmounts(order: { amount: number; gstPercent: number }) {
  const gst = Math.round(order.amount * order.gstPercent) / 100;
  return { amount: money(order.amount), gst: money(gst), total: money(order.amount + gst) };
}

/** The work order's figures where Admin and Accounts read them: on the project and its requisition form. */
function projectFigures(order: { orderNo: string; orderDate: Date; amount: number; gstPercent: number }) {
  const { amount, gst, total } = orderAmounts(order);
  return {
    data: { woAmount: amount, woGstAmount: gst, woTotalAmount: total },
    form: {
      workOrderNumber: order.orderNo,
      workOrderDate: order.orderDate,
      workOrderValue: total,
      amountOfWorkOrder: amount,
      gstAmount: gst,
      totalAmount: total
    }
  };
}

export function buildProject(quotation: QuotationRecord) {
  const order = quotation.workOrder!;
  const { data, form } = projectFigures(order);
  const gstNumber = quotation.partyGstNumber.trim().toUpperCase();
  const now = new Date();
  return {
    name: quotation.nameOfWork,
    description: [quotation.partyName, quotation.workCategory, `Quotation ${quotation.quotationNo}`].join(" — "),
    ...data,
    quotationWorkOrders: { connect: { id: order.id } },
    requisitionForm: {
      create: {
        ...form,
        costCentreDepartment: "",
        hodDirectorName: "",
        applicationDate: now,
        clientName: quotation.partyName,
        billingName: quotation.partyName,
        addressWithPincode: quotation.partyAddress,
        pincode: quotation.partyPincode,
        gstNumber,
        gstType: gstNumber ? "REGISTERED" : "UNREGISTERED",
        contactName: quotation.contactName,
        contactNumber: quotation.contactNumber,
        designation: "",
        department: "",
        // A GST No. is the state code, the PAN, then 3 more characters.
        panTanNumber: gstNumber.length === 15 ? gstNumber.slice(2, 12) : "",
        email: quotation.email,
        projectStartingDate: now,
        projectDurationDays: 0,
        projectCompletionDate: now,
        newProjectNumber: "",
        emdAmount: "",
        pgSdAmount: "",
        nameOfWork: quotation.nameOfWork,
        locationDistrict: quotation.district,
        state: quotation.state,
        approvedProjectNumber: "",
        approvedBy: ""
      }
    }
  } satisfies Prisma.ProjectCreateInput;
}

export const quotationService = {
  list(direction?: QuotationDirection, category: string | null = null) {
    return quotationRepository.findMany(direction, category ?? undefined);
  },

  listTenderBids() {
    return quotationRepository.findTenderBids();
  },

  listFormats() {
    return quotationRepository.findFormats();
  },

  /** One standard per service: a new one takes the place of the old. */
  saveFormat(workCategory: string, input: QuotationFormatInput, category: string | null = null) {
    if (!/^[A-Z]{2}$/.test(workCategory)) throw badRequest("Choose the service");
    checkCategory(category, workCategory);
    return quotationRepository.saveFormat(workCategory, input);
  },

  async removeFormat(workCategory: string, category: string | null = null) {
    checkCategory(category, workCategory);
    await quotationRepository.deleteFormat(workCategory);
    return { deleted: true };
  },

  async getById(id: string, category: string | null = null) {
    const quotation = await quotationRepository.findById(id);
    if (!quotation || (category && quotation.workCategory !== category)) throw notFound("Quotation not found");
    return quotation;
  },

  /** OUTGOING: our next Quotation No. INCOMING: our next Work Order No. for a vendor. */
  async nextNumber(direction: QuotationDirection, companyCode: string, workCategory: string, date: Date) {
    const prefix = direction === "OUTGOING" ? (QUOTATION_COMPANY_PREFIX[companyCode] ?? QUOTATION_COMPANY_PREFIX.G) : "GDR/WO";
    const series = numberSeries(prefix, workCategory, date);
    return { number: nextNumber(series, await quotationRepository.findNumbers(direction, series)) };
  },

  async checkQuotationNo(input: QuotationInput, id?: string) {
    if (input.direction !== "OUTGOING") return;
    const existing = await quotationRepository.findOutgoingByNumber(input.quotationNo);
    if (existing && existing.id !== id) throw conflict(`Quotation No. ${input.quotationNo} is already used`);
  },

  async create(input: QuotationInput, category: string | null = null) {
    checkCategory(category, input.workCategory);
    await this.checkQuotationNo(input);
    const created = await quotationRepository.create(toData(input));
    // Made from a Detailed Design estimate: the estimate now points to its quotation, and takes its fee.
    if (input.designEstimateId) {
      await prisma.designEstimate.updateMany({
        where: { id: input.designEstimateId, quotationId: null },
        data: { quotationId: created.id, quotedFee: input.fees[0].amount }
      });
    }
    return created;
  },

  async update(id: string, input: QuotationInput, category: string | null = null) {
    checkCategory(category, input.workCategory);
    const quotation = await this.getById(id, category);
    if (input.direction !== quotation.direction) throw badRequest("The kind of quotation cannot be changed");
    await this.checkQuotationNo(input, id);
    // Once there is a work order the quotation stays won.
    const updated = await quotationRepository.update(id, { ...toData(input), status: quotation.workOrder ? "WON" : input.status });
    // The first fee is the fee of the Detailed Design estimate it was made from.
    if (updated.designEstimate) {
      await prisma.designEstimate.update({ where: { id: updated.designEstimate.id }, data: { quotedFee: input.fees[0].amount } });
    }
    return updated;
  },

  async remove(id: string, category: string | null = null) {
    const quotation = await this.getById(id, category);
    if (quotation.workOrder?.linkedProjectId) throw badRequest("This work is already with Admin, so it cannot be deleted");
    await quotationRepository.delete(id);
    return { deleted: true };
  },

  async saveWorkOrder(id: string, input: QuotationWorkOrderInput, category: string | null = null) {
    const quotation = await this.getById(id, category);
    if (quotation.direction === "INCOMING") {
      const existing = await quotationRepository.findVendorOrderByNumber(input.orderNo);
      if (existing && existing.quotationId !== id) throw conflict(`Work Order No. ${input.orderNo} is already used`);
    }
    const old = quotation.workOrder;
    // Already with Admin: pass on a new number, date or amount (e.g. the formal work order after an LOI),
    // and leave Admin's own changes alone when these did not change.
    const changed =
      old &&
      (old.orderNo !== input.orderNo ||
        old.orderDate.getTime() !== input.orderDate.getTime() ||
        old.amount !== input.amount ||
        old.gstPercent !== input.gstPercent);
    const project = old?.linkedProjectId && changed ? { id: old.linkedProjectId, ...projectFigures(input) } : undefined;
    return quotationRepository.saveWorkOrder(id, input, project);
  },

  /** Makes the project and its requisition form for Admin, who then gives the project number. */
  async sendToAdmin(id: string, category: string | null = null) {
    const quotation = await this.getById(id, category);
    if (quotation.direction !== "OUTGOING") throw badRequest("Only work given to us becomes a project");
    if (!quotation.workOrder) throw badRequest("Enter the client's work order first");
    if (quotation.workOrder.linkedProjectId) throw badRequest("This work is already with Admin");
    if (await projectRepository.findByNameCaseInsensitive(quotation.nameOfWork)) {
      throw conflict("A project with this name of work already exists");
    }
    const project = await quotationRepository.createProject(buildProject(quotation));
    try {
      await notificationService.notifyUsers({
        userIds: await userRepository.findIdsByRoles(["ADMIN", "PMO"]),
        title: "New work order: project number needed",
        message: `${quotation.partyName}: ${quotation.nameOfWork}`,
        entityType: "PROJECT",
        entityId: project.id
      });
    } catch (error) {
      // The project is made; a missing notification must not make it look as if it failed.
      logger.error({ err: error, projectId: project.id }, "Failed to notify Admin of a new work order");
    }
    return this.getById(id);
  }
};
