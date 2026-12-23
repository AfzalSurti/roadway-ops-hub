import { z } from "zod";

export const salesPlanSchema = z.object({
  amounts: z.array(z.number().min(0).max(1e12)).length(12, "Enter a plan for each month, April to March"),
  /** From the Edit form: the project's client and cost (without GST), kept on its requisition form. */
  clientName: z.string().trim().max(300).optional(),
  projectCost: z.number().min(0).max(1e12).optional()
});
