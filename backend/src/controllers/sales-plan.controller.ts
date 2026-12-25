import type { Request, Response } from "express";
import { salesPlanService } from "../services/sales-plan.service.js";
import { sendSuccess } from "../utils/response.js";

export const salesPlanController = {
  async getYear(req: Request, res: Response) {
    return sendSuccess(res, await salesPlanService.getYear(Number(req.params.financialYear)));
  },

  async save(req: Request, res: Response) {
    const result = await salesPlanService.save(req.params.projectId, Number(req.params.financialYear), req.body.amounts, {
      clientName: req.body.clientName,
      projectCost: req.body.projectCost,
      excessAmount: req.body.excessAmount,
      uptoDateSale: req.body.uptoDateSale
    });
    return sendSuccess(res, result);
  }
};
