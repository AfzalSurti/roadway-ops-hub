import type { Request, Response } from "express";
import { tpiStaffService } from "../services/tpi-staff.service.js";
import { sendSuccess } from "../utils/response.js";

export const tpiStaffController = {
  async list(_req: Request, res: Response) {
    return sendSuccess(res, await tpiStaffService.list());
  },

  async create(req: Request, res: Response) {
    return sendSuccess(res, await tpiStaffService.create(req.body), 201);
  },

  async update(req: Request, res: Response) {
    return sendSuccess(res, await tpiStaffService.update(req.params.memberId, req.body));
  },

  async remove(req: Request, res: Response) {
    await tpiStaffService.remove(req.params.memberId);
    return sendSuccess(res, { deleted: true });
  },

  async importRows(req: Request, res: Response) {
    return sendSuccess(res, await tpiStaffService.importRows(req.body.rows));
  },

  async getSavedPlacement(req: Request, res: Response) {
    return sendSuccess(res, await tpiStaffService.getSavedPlacementSuggestion(req.params.memberId));
  },

  async getPlacement(req: Request, res: Response) {
    return sendSuccess(
      res,
      await tpiStaffService.getPlacementSuggestion(req.params.memberId, Boolean(req.body?.regenerate))
    );
  }
};
