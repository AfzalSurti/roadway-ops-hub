import type { Request, Response } from "express";
import { travelPeopleService } from "../services/travel-people.service.js";
import { travelService } from "../services/travel.service.js";
import { sendSuccess } from "../utils/response.js";

const actor = (req: Request) => ({ id: req.user!.id, role: req.user!.role });

export const travelController = {
  async listPeople(_req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.list());
  },
  async createPerson(req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.create(req.body), 201);
  },
  async updatePerson(req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.update(req.params.id, req.body));
  },
  async setPersonActive(req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.setActive(req.params.id, req.body.active));
  },
  async resetPassword(req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.resetPassword(req.params.id));
  },
  async myEmployees(req: Request, res: Response) {
    return sendSuccess(res, await travelPeopleService.myEmployees(req.user!.id));
  },

  async listRequests(req: Request, res: Response) {
    return sendSuccess(res, await travelService.list(actor(req)));
  },
  async getRequest(req: Request, res: Response) {
    return sendSuccess(res, await travelService.get(actor(req), req.params.id));
  },
  async createRequest(req: Request, res: Response) {
    return sendSuccess(res, await travelService.create(actor(req), req.body), 201);
  },
  async updateRequest(req: Request, res: Response) {
    return sendSuccess(res, await travelService.update(actor(req), req.params.id, req.body));
  },
  async act(req: Request, res: Response) {
    return sendSuccess(res, await travelService.act(actor(req), req.params.id, req.body.action, req.body.remarks));
  },
  async book(req: Request, res: Response) {
    return sendSuccess(res, await travelService.book(actor(req), req.params.id, req.body));
  },
  async removeAttachment(req: Request, res: Response) {
    return sendSuccess(res, await travelService.removeAttachment(actor(req), req.params.id, req.params.attachmentId));
  }
};
