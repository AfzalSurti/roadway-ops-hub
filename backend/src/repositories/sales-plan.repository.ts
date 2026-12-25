import { prisma } from "../prisma/client.js";

export const salesPlanRepository = {
  /** Projects that can be billed (project number and requisition form), with their bills and this year's plan. */
  listProjects(financialYear: number) {
    return prisma.project.findMany({
      where: { projectNumber: { not: null }, requisitionForm: { isNot: null } },
      select: {
        id: true,
        projectNumber: true,
        name: true,
        requisitionForm: { select: { clientName: true, amountOfWorkOrder: true, workOrderValue: true, excessAmount: true } },
        billingEntries: { select: { date: true, basicAmountPassed: true } },
        salesPlans: { where: { financialYear }, select: { amounts: true, uptoDateSale: true } }
      },
      orderBy: { projectNumber: "asc" }
    });
  },

  findProject(projectId: string) {
    return prisma.project.findUnique({ where: { id: projectId }, select: { id: true, requisitionForm: { select: { id: true } } } });
  },

  updateDetails(projectId: string, data: { clientName?: string; amountOfWorkOrder?: string; excessAmount?: number }) {
    return prisma.projectRequisitionForm.update({ where: { projectId }, data });
  },

  /** `uptoDateSale` undefined leaves it as it is; null goes back to the bills. */
  save(projectId: string, financialYear: number, amounts: number[], uptoDateSale?: number | null) {
    return prisma.projectSalesPlan.upsert({
      where: { projectId_financialYear: { projectId, financialYear } },
      create: { projectId, financialYear, amounts, uptoDateSale: uptoDateSale ?? null },
      update: { amounts, uptoDateSale },
      select: { amounts: true, uptoDateSale: true }
    });
  }
};
