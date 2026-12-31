import type { Request, Response } from "express";
import { dataShareService } from "../services/data-share.service.js";
import { badRequest } from "../utils/errors.js";
import { sendSuccess } from "../utils/response.js";

const actor = (req: Request) => ({ id: req.user!.id, role: req.user!.role });

export const dataShareController = {
  async projectOptions(_req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.projectOptions());
  },
  async listProjects(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.listProjects(actor(req)));
  },
  async createProject(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.createProject(actor(req), req.body), 201);
  },
  async list(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.list(actor(req)));
  },
  async create(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.create(actor(req), req.params.id, req.body), 201);
  },
  async addChunk(req: Request, res: Response) {
    const offset = Number(req.query.offset);
    if (!Number.isInteger(offset) || offset < 0 || !Buffer.isBuffer(req.body)) throw badRequest("The upload was not complete. Please try again.");
    return sendSuccess(res, await dataShareService.addChunk(actor(req), req.params.id, offset, req.body));
  },
  async update(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.update(actor(req), req.params.id, req.body));
  },
  async updateFile(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.updateFile(actor(req), req.params.id, req.body));
  },
  async removeFiles(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.removeFiles(actor(req), req.params.id));
  },
  async opens(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.opens(actor(req), req.params.id));
  },

  async viewLink(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.viewLink(req.body.token));
  },
  async open(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.open(req.body.token, { ip: req.ip ?? "", device: req.get("user-agent") ?? "" }));
  },
  async seen(req: Request, res: Response) {
    return sendSuccess(res, await dataShareService.seen(req.body.access));
  },
  async readFile(req: Request, res: Response) {
    const { location, name } = await dataShareService.readFile(req.body.access, req.body.fileId, req.body.purpose);
    res.setHeader("Cache-Control", "no-store");
    // Never opened by the browser itself, so a shared web page cannot run as part of this site.
    res.type("application/octet-stream");
    res.download(location, name, { dotfiles: "allow" }, (error) => {
      if (error && !res.headersSent) res.status(500).end();
    });
  }
};
