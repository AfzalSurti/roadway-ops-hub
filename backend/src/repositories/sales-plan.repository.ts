import { prisma } from "../prisma/client.js";

export const salesPlanRepository = {
  /** Projects that can be billed (project number and requisition form), with their bills and this year's plan. */
  listProjects(financialYear: number) {
    return prisma.project.findMany({
      where: { projectNumber: { not: null }, requisitionForm: { isNot: null } },
      select: {
        id: true,
        projectNumber: true,
        requisitionForm: { select: { clientName: true, amountOfWorkOrder: true, workOrderValue: true } },
        billingEntries: { select: { date: true, basicAmountClaimed: true, basicAmountPassed: true } },
        salesPlans: { where: { financialYear }, select: { amounts: true } }
      },
      orderBy: { projectNumber: "asc" }
    });
  },

  findProject(projectId: string) {
    return prisma.project.findUnique({ where: { id: projectId }, select: { id: true } });
  },

  save(projectId: string, financialYear: number, amounts: number[]) {
    return prisma.projectSalesPlan.upsert({
      where: { projectId_financialYear: { projectId, financialYear } },
      create: { projectId, financialYear, amounts },
      update: { amounts },
      select: { amounts: true }
    });
  }
};
