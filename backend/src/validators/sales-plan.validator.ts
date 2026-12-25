import { z } from "zod";

export const salesPlanSchema = z.object({
  amounts: z.array(z.number().min(0).max(1e12)).length(12, "Enter a plan for each month, April to March"),
  /** The project's client and cost (without GST), kept on its requisition form. */
  clientName: z.string().trim().max(300).optional(),
  projectCost: z.number().min(0).max(1e12).optional(),
  /** Excess amount added to the project cost later. */
  excessAmount: z.number().min(0).max(1e12).optional(),
  /** Sale up to 31 March before the year, as typed in; null = work it out from the bills again. */
  uptoDateSale: z.number().min(0).max(1e12).nullable().optional()
});
