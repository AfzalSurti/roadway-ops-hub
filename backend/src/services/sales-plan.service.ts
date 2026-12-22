import { salesPlanRepository } from "../repositories/sales-plan.repository.js";
import { badRequest, notFound } from "../utils/errors.js";

type ProjectWithBills = Awaited<ReturnType<typeof salesPlanRepository.listProjects>>[number];

const round2 = (value: number) => Math.round(Number((value * 100).toFixed(4))) / 100;

/** Same as the Financial section: the work order value, typed as text on the requisition form. */
function money(value?: string | null) {
  const parsed = Number(String(value ?? "").replace(/[^\d.-]/g, "") || "0");
  return Number.isFinite(parsed) ? parsed : 0;
}

function checkYear(financialYear: number) {
  if (!Number.isInteger(financialYear) || financialYear < 2000 || financialYear > 2100) {
    throw badRequest("Choose a financial year");
  }
}

/**
 * Financial Planning rows for the year starting 1 April `financialYear`. Nothing billed is typed in: the
 * sale up to date and each month's billing come from the bills' passed amount (without GST), by bill date. A bill the client has
 * not passed yet counts at its claimed amount.
 */
export function buildSalesPlanRows(projects: ProjectWithBills[], financialYear: number) {
  const start = Date.UTC(financialYear, 3, 1);
  const end = Date.UTC(financialYear + 1, 3, 1);
  return projects.map((project) => {
    let uptoDateSale = 0;
    const billed = Array<number>(12).fill(0);
    for (const bill of project.billingEntries) {
      const amount = bill.basicAmountPassed || bill.basicAmountClaimed;
      const time = bill.date?.getTime();
      // A bill with no date is an old one, so it counts as already billed.
      if (time === undefined || time < start) uptoDateSale += amount;
      // April is month 3 of the calendar and the first of the financial year.
      else if (time < end) billed[(bill.date!.getUTCMonth() + 9) % 12] += amount;
    }
    const saved = project.salesPlans[0]?.amounts ?? [];
    const form = project.requisitionForm!;
    return {
      projectId: project.id,
      projectNumber: project.projectNumber ?? "",
      clientName: form.clientName,
      projectCost: round2(money(form.amountOfWorkOrder || form.workOrderValue)),
      uptoDateSale: round2(uptoDateSale),
      billed: billed.map(round2),
      planned: Array.from({ length: 12 }, (_, i) => saved[i] ?? 0)
    };
  });
}

export const salesPlanService = {
  async getYear(financialYear: number) {
    checkYear(financialYear);
    return buildSalesPlanRows(await salesPlanRepository.listProjects(financialYear), financialYear);
  },

  async save(projectId: string, financialYear: number, amounts: number[]) {
    checkYear(financialYear);
    if (!(await salesPlanRepository.findProject(projectId))) throw notFound("Project not found");
    return salesPlanRepository.save(projectId, financialYear, amounts.map(round2));
  }
};
