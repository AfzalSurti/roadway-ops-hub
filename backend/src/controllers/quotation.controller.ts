import type { QuotationDirection } from "@prisma/client";
import type { Request, Response } from "express";
import { designEstimateService } from "../services/design-estimate.service.js";
import { quotationCategoryOf, quotationService } from "../services/quotation.service.js";
import { badRequest } from "../utils/errors.js";
import { sendSuccess } from "../utils/response.js";

function parseDirection(value: unknown): QuotationDirection | undefined {
  return value === "OUTGOING" || value === "INCOMING" ? value : undefined;
}

/** The one service this login works on, or null for all. */
const categoryOf = (req: Request) => quotationCategoryOf(req.user!);

export const quotationController = {
  async list(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.list(parseDirection(req.query.direction), await categoryOf(req)));
  },
  async tenderBids(_req: Request, res: Response) {
    return sendSuccess(res, await quotationService.listTenderBids());
  },
  async nextNumber(req: Request, res: Response) {
    const direction = parseDirection(req.query.direction);
    const date = new Date(String(req.query.date ?? ""));
    const workCategory = String(req.query.workCategory ?? "").trim();
    if (!direction || !workCategory || Number.isNaN(date.getTime())) throw badRequest("Choose the service type and date first");
    return sendSuccess(res, await quotationService.nextNumber(direction, String(req.query.companyCode ?? "G"), workCategory, date));
  },
  async formats(_req: Request, res: Response) {
    return sendSuccess(res, await quotationService.listFormats());
  },
  async saveFormat(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.saveFormat(req.params.workCategory, req.body, await categoryOf(req)));
  },
  async removeFormat(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.removeFormat(req.params.workCategory, await categoryOf(req)));
  },
  async create(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.create(req.body, await categoryOf(req)), 201);
  },
  async update(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.update(req.params.id, req.body, await categoryOf(req)));
  },
  async remove(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.remove(req.params.id, await categoryOf(req)));
  },
  async saveWorkOrder(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.saveWorkOrder(req.params.id, req.body, await categoryOf(req)));
  },
  async sendToAdmin(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.sendToAdmin(req.params.id, await categoryOf(req)));
  },

  async listEstimates(req: Request, res: Response) {
    return sendSuccess(res, await designEstimateService.list(await categoryOf(req)));
  },
  async createEstimate(req: Request, res: Response) {
    return sendSuccess(res, await designEstimateService.create(req.body, await categoryOf(req)), 201);
  },
  async updateEstimate(req: Request, res: Response) {
    return sendSuccess(res, await designEstimateService.update(req.params.id, req.body, await categoryOf(req)));
  },
  async removeEstimate(req: Request, res: Response) {
    return sendSuccess(res, await designEstimateService.remove(req.params.id, await categoryOf(req)));
  }
};
