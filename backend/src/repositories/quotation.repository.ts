import type { Prisma, QuotationDirection } from "@prisma/client";
import { prisma } from "../prisma/client.js";

const include = {
  workOrder: { include: { linkedProject: { select: { id: true, name: true, projectNumber: true } } } },
  designEstimate: { select: { id: true } }
} satisfies Prisma.QuotationInclude;

export type QuotationRecord = Prisma.QuotationGetPayload<{ include: typeof include }>;

export const quotationRepository = {
  findMany(direction?: QuotationDirection, workCategory?: string) {
    return prisma.quotation.findMany({ where: { direction, workCategory }, include, orderBy: [{ quotationDate: "desc" }, { createdAt: "desc" }] });
  },
  findById(id: string) {
    return prisma.quotation.findUnique({ where: { id }, include });
  },
  findOutgoingByNumber(quotationNo: string) {
    return prisma.quotation.findFirst({ where: { direction: "OUTGOING", quotationNo: { equals: quotationNo, mode: "insensitive" } } });
  },
  /** Numbers already used in a series: our quotations, or the work orders we gave to vendors. */
  async findNumbers(direction: QuotationDirection, series: string) {
    if (direction === "OUTGOING") {
      const rows = await prisma.quotation.findMany({
        where: { direction, quotationNo: { startsWith: series } },
        select: { quotationNo: true }
      });
      return rows.map((row) => row.quotationNo);
    }
    const rows = await prisma.quotationWorkOrder.findMany({
      where: { quotation: { direction }, orderNo: { startsWith: series } },
      select: { orderNo: true }
    });
    return rows.map((row) => row.orderNo);
  },
  findVendorOrderByNumber(orderNo: string) {
    return prisma.quotationWorkOrder.findFirst({
      where: { quotation: { direction: "INCOMING" }, orderNo: { equals: orderNo, mode: "insensitive" } }
    });
  },
  create(data: Prisma.QuotationUncheckedCreateInput) {
    return prisma.quotation.create({ data, include });
  },
  update(id: string, data: Prisma.QuotationUncheckedUpdateInput) {
    return prisma.quotation.update({ where: { id }, data, include });
  },
  delete(id: string) {
    return prisma.quotation.delete({ where: { id } });
  },
  /** Saves the work order, marks the quotation as won, and updates the project made from it, all together. */
  saveWorkOrder(
    id: string,
    data: Omit<Prisma.QuotationWorkOrderUncheckedCreateInput, "quotationId">,
    project?: { id: string; data: Prisma.ProjectUpdateInput; form: Prisma.ProjectRequisitionFormUpdateManyMutationInput }
  ) {
    return prisma.$transaction(async (tx) => {
      if (project) {
        await tx.project.update({ where: { id: project.id }, data: project.data });
        await tx.projectRequisitionForm.updateMany({ where: { projectId: project.id }, data: project.form });
      }
      return tx.quotation.update({
        where: { id },
        data: { status: "WON", workOrder: { upsert: { create: data, update: data } } },
        include
      });
    });
  },
  /** The project, its requisition form and the link to the work order are one write: all or nothing. */
  createProject(data: Prisma.ProjectCreateInput) {
    return prisma.project.create({ data });
  },
  findFormats() {
    return prisma.quotationFormat.findMany({ orderBy: { workCategory: "asc" } });
  },
  saveFormat(workCategory: string, data: Omit<Prisma.QuotationFormatCreateInput, "workCategory">) {
    return prisma.quotationFormat.upsert({ where: { workCategory }, create: { workCategory, ...data }, update: data });
  },
  deleteFormat(workCategory: string) {
    return prisma.quotationFormat.deleteMany({ where: { workCategory } });
  },
  /** Only what a quotation takes from a tender's Add Bid form. */
  findTenderBids() {
    return prisma.tenderBid.findMany({
      orderBy: { srNo: "desc" },
      select: { id: true, srNo: true, nameOfWork: true, workCategory: true, client: true, state: true, projectLengthKm: true }
    });
  }
};
