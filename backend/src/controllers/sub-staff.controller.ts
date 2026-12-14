import type { Request, Response } from "express";
import { subStaffService } from "../services/sub-staff.service.js";
import { staffLossService } from "../services/staff-loss.service.js";
import { lossReportSchema } from "../validators/sub-staff.validator.js";
import { sendSuccess } from "../utils/response.js";
import type { SubStaffAssignmentStatus, SubStaffClientCategory } from "@prisma/client";

function strParam(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

export const subStaffController = {
  async list(req: Request, res: Response) {
    const result = await subStaffService.list({
      status: strParam(req.query.status) as SubStaffAssignmentStatus | undefined,
      staffName: strParam(req.query.staffName),
      siteName: strParam(req.query.siteName),
      designation: strParam(req.query.designation),
      clientCategory: strParam(req.query.clientCategory) as SubStaffClientCategory | undefined
    });
    return sendSuccess(res, result);
  },

  async create(req: Request, res: Response) {
    const result = await subStaffService.create(req.body);
    return sendSuccess(res, result, 201);
  },

  async bulkImport(req: Request, res: Response) {
    const result = await subStaffService.bulkImport(req.body.rows);
    return sendSuccess(res, result, 201);
  },

  async update(req: Request, res: Response) {
    const result = await subStaffService.update(req.params.id, req.body);
    return sendSuccess(res, result);
  },

  async remove(req: Request, res: Response) {
    await subStaffService.remove(req.params.id);
    return sendSuccess(res, { deleted: true });
  },

  async getOptions(_req: Request, res: Response) {
    const result = await subStaffService.getOptions();
    return sendSuccess(res, result);
  },

  async getClashReport(_req: Request, res: Response) {
    const result = await subStaffService.getClashReport();
    return sendSuccess(res, result);
  },

  async getClashSolution(req: Request, res: Response) {
    const result = await subStaffService.getClashSolution(
      req.body.staffName,
      req.body.year,
      req.body.month,
      Boolean(req.body.regenerate),
      req.body.clientCategory
    );
    return sendSuccess(res, result);
  },

  async getSavedClashSolution(req: Request, res: Response) {
    const result = await subStaffService.getSavedClashSolution(
      String(req.query.staffName ?? ""),
      Number(req.query.year),
      Number(req.query.month),
      (strParam(req.query.clientCategory) as SubStaffClientCategory | undefined) ?? undefined
    );
    return sendSuccess(res, result);
  },

  async applyClashSolution(req: Request, res: Response) {
    const { staffName, year, month, explanation, allocations, clientCategory } = req.body;
    const result = await subStaffService.applyClashSolution(staffName, year, month, explanation, allocations, clientCategory);
    return sendSuccess(res, result);
  },

  async getLossReport(req: Request, res: Response) {
    const { year, month, clientCategory } = lossReportSchema.parse(req.query);
    return sendSuccess(res, await staffLossService.getReportWithAdvice(year, month, clientCategory));
  },

  async generateLossAdvice(req: Request, res: Response) {
    const { year, month, clientCategory } = req.body;
    return sendSuccess(res, await staffLossService.generateAdvice(year, month, clientCategory));
  },

  async getPlanGrid(req: Request, res: Response) {
    const year = Number(req.query.year);
    const month = Number(req.query.month);
    // HOD only looks: they get the same up-to-date numbers, but opening the page must not save anything.
    const result = await subStaffService.getPlanGrid(year, month, { save: req.user?.role !== "HOD" });
    return sendSuccess(res, result);
  },

  async generatePlan(req: Request, res: Response) {
    const result = await subStaffService.generatePlan(req.body.year, req.body.month);
    return sendSuccess(res, result);
  },

  async setPlanDates(req: Request, res: Response) {
    const result = await subStaffService.setPlanDates(req.params.id, req.body.year, req.body.month, req.body.from, req.body.to);
    return sendSuccess(res, result);
  },

  async postMonth(req: Request, res: Response) {
    const result = await subStaffService.postMonth(req.body.year, req.body.month);
    return sendSuccess(res, result);
  },

  async unpostMonth(req: Request, res: Response) {
    const result = await subStaffService.unpostMonth(req.body.year, req.body.month);
    return sendSuccess(res, result);
  },

  async setPlanDay(req: Request, res: Response) {
    const result = await subStaffService.setPlanDay(
      req.params.id,
      req.body.year,
      req.body.month,
      req.body.field,
      req.body.value
    );
    return sendSuccess(res, result);
  },

  async confirmPlanDay(req: Request, res: Response) {
    const result = await subStaffService.confirmPlanDay(
      req.params.id,
      req.body.year,
      req.body.month,
      req.body.confirmed
    );
    return sendSuccess(res, result);
  },

  async bulkReassignProject(req: Request, res: Response) {
    const result = await subStaffService.bulkReassignProject(
      req.body.fromProjectId,
      req.body.toProjectId,
      req.body.renameTo
    );
    return sendSuccess(res, result);
  },

  async bulkRenameDesignation(req: Request, res: Response) {
    const result = await subStaffService.bulkRenameDesignation(req.body.fromDesignation, req.body.toDesignation);
    return sendSuccess(res, result);
  },

  async getReassignmentSuggestions(req: Request, res: Response) {
    const result = await subStaffService.getReassignmentSuggestions(req.params.id, req.query.regenerate === "1");
    return sendSuccess(res, result);
  },

  async renameProject(req: Request, res: Response) {
    const result = await subStaffService.renameProject(req.body.siteName, req.body.newName, req.body.clientCategory);
    return sendSuccess(res, result);
  },

  async listProjectPeriods(_req: Request, res: Response) {
    const result = await subStaffService.listProjectPeriods();
    return sendSuccess(res, result);
  },

  async updateProjectPeriod(req: Request, res: Response) {
    const { siteName, ...fields } = req.body;
    const result = await subStaffService.updateProjectPeriod(siteName, fields);
    return sendSuccess(res, result);
  },

  async fillOpenSlot(req: Request, res: Response) {
    const result = await subStaffService.fillOpenSlot(req.params.id, req.body.staffName);
    return sendSuccess(res, result);
  }
};
