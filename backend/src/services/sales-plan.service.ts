import { salesPlanRepository } from "../repositories/sales-plan.repository.js";
import { badRequest, notFound } from "../utils/errors.js";
import { claimExclGst } from "../utils/bill-calc.js";
import { withoutEmptyCopies } from "../utils/project-copies.js";
import { costOnBoth, excessOnProject } from "../utils/project-money.js";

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
 * Financial Planning rows for the year starting 1 April `financialYear`. The sale up to date is worked out
 * from the bills unless one was typed in for the year. Each month's billing comes from the bills' passed amount
 * (without GST), by bill date. A bill the client has not passed yet counts as nothing until it is passed; a paid
 * bill whose passed amount was never entered counts with its claim.
 */
export function buildSalesPlanRows(projects: ProjectWithBills[], financialYear: number) {
  const start = Date.UTC(financialYear, 3, 1);
  const end = Date.UTC(financialYear + 1, 3, 1);
  return withoutEmptyCopies(projects, (project) => project.billingEntries.length > 0).map((project) => {
    let uptoDateSale = 0;
    const billed = Array<number>(12).fill(0);
    for (const bill of project.billingEntries) {
      const amount = bill.basicAmountPassed || (bill.chequeAmount > 0 ? claimExclGst(bill) : 0);
      const time = bill.date?.getTime();
      // A bill with no date is an old one, so it counts as already billed.
      if (time === undefined || time < start) uptoDateSale += amount;
      // April is month 3 of the calendar and the first of the financial year.
      else if (time < end) billed[(bill.date!.getUTCMonth() + 9) % 12] += amount;
    }
    const plan = project.salesPlans[0];
    const saved = plan?.amounts ?? [];
    const form = project.requisitionForm!;
    return {
      projectId: project.id,
      projectNumber: project.projectNumber ?? "",
      projectName: project.name,
      clientName: form.clientName,
      projectCost: round2(money(form.amountOfWorkOrder || form.workOrderValue)),
      excessAmount: round2(form.excessAmount ?? 0),
      uptoDateSale: round2(plan?.uptoDateSale ?? uptoDateSale),
      uptoDateSaleFromBills: round2(uptoDateSale),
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

  /** The months' plan, the typed sale up to date, and the client, project cost and excess amount (kept on the requisition form). */
  async save(
    projectId: string,
    financialYear: number,
    amounts: number[],
    details: { clientName?: string; projectCost?: number; excessAmount?: number; uptoDateSale?: number | null } = {}
  ) {
    checkYear(financialYear);
    const project = await salesPlanRepository.findProject(projectId);
    if (!project) throw notFound("Project not found");
    if (details.clientName !== undefined || details.projectCost !== undefined || details.excessAmount !== undefined) {
      if (!project.requisitionForm) throw badRequest("This project has no requisition form to keep its client and cost");
      const cost = details.projectCost === undefined ? undefined : costOnBoth(round2(details.projectCost));
      const excess = details.excessAmount === undefined ? undefined : round2(details.excessAmount);
      await salesPlanRepository.updateDetails(
        projectId,
        { ...cost?.project, ...(excess === undefined ? {} : excessOnProject(excess)) },
        { clientName: details.clientName, ...cost?.form, excessAmount: excess }
      );
    }
    const uptoDateSale = details.uptoDateSale == null ? details.uptoDateSale : round2(details.uptoDateSale);
    return salesPlanRepository.save(projectId, financialYear, amounts.map(round2), uptoDateSale);
  }
};
