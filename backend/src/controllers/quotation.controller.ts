import type { QuotationDirection } from "@prisma/client";
import type { Request, Response } from "express";
import { quotationService } from "../services/quotation.service.js";
import { badRequest } from "../utils/errors.js";
import { sendSuccess } from "../utils/response.js";

function parseDirection(value: unknown): QuotationDirection | undefined {
  return value === "OUTGOING" || value === "INCOMING" ? value : undefined;
}

export const quotationController = {
  async list(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.list(parseDirection(req.query.direction)));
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
    return sendSuccess(res, await quotationService.saveFormat(req.params.workCategory, req.body));
  },
  async removeFormat(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.removeFormat(req.params.workCategory));
  },
  async create(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.create(req.body), 201);
  },
  async update(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.update(req.params.id, req.body));
  },
  async remove(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.remove(req.params.id));
  },
  async saveWorkOrder(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.saveWorkOrder(req.params.id, req.body));
  },
  async sendToAdmin(req: Request, res: Response) {
    return sendSuccess(res, await quotationService.sendToAdmin(req.params.id));
  }
};
