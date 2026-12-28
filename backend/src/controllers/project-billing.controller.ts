import type { Request, Response } from "express";
import { projectBillingService } from "../services/project-billing.service.js";
import { detailedBillService } from "../services/detailed-bill.service.js";
import { sendSuccess } from "../utils/response.js";

export const projectBillingController = {
  async listByProject(req: Request, res: Response) {
    const result = await projectBillingService.listByProject(req.params.projectId);
    return sendSuccess(res, result);
  },

  async create(req: Request, res: Response) {
    const result = await projectBillingService.create(req.params.projectId, req.body);
    return sendSuccess(res, result, 201);
  },

  async registerProject(req: Request, res: Response) {
    const result = await projectBillingService.registerProject(req.body);
    return sendSuccess(res, result, 201);
  },

  async listProjects(_req: Request, res: Response) {
    const result = await projectBillingService.listProjects();
    return sendSuccess(res, result);
  },

  async addProject(req: Request, res: Response) {
    const result = await projectBillingService.addProject(req.body);
    return sendSuccess(res, result, 201);
  },

  async updateProject(req: Request, res: Response) {
    const result = await projectBillingService.updateProject(req.params.projectId, req.body);
    return sendSuccess(res, result);
  },

  async bulkImport(req: Request, res: Response) {
    const result = await projectBillingService.bulkImport(req.params.projectId, req.body.rows);
    return sendSuccess(res, result, 201);
  },

  async update(req: Request, res: Response) {
    const result = await projectBillingService.update(req.params.id, req.body);
    return sendSuccess(res, result);
  },

  async remove(req: Request, res: Response) {
    const result = await projectBillingService.remove(req.params.id);
    return sendSuccess(res, result);
  },

  async getContract(req: Request, res: Response) {
    const result = await detailedBillService.getContract(req.params.projectId);
    return sendSuccess(res, result);
  },

  async saveContract(req: Request, res: Response) {
    const result = await detailedBillService.saveContract(req.params.projectId, req.body);
    return sendSuccess(res, result);
  },

  async saveBillDetails(req: Request, res: Response) {
    const result = await projectBillingService.saveBillDetails(req.params.projectId, req.body);
    return sendSuccess(res, result);
  },

  async createDetailed(req: Request, res: Response) {
    const result = await detailedBillService.createBill(req.params.projectId, req.body);
    return sendSuccess(res, result, 201);
  },

  async updateDetailed(req: Request, res: Response) {
    const result = await detailedBillService.updateBill(req.params.id, req.body);
    return sendSuccess(res, result);
  },

  async getSummary(_req: Request, res: Response) {
    const result = await projectBillingService.getSummary();
    return sendSuccess(res, result);
  }
};
