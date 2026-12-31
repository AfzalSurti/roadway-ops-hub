import express, { Router } from "express";
import { dataShareController } from "../controllers/data-share.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import { CHUNK_BYTES } from "../utils/data-share.js";
import {
  dataShareAccessSchema,
  dataShareDownloadSchema,
  dataShareLinkSchema,
  dataShareProjectSchema,
  dataShareSchema,
  dataShareUpdateSchema
} from "../validators/data-share.validator.js";

/** Data Sharing: employees and coordinators send files to a client by a private link; the Data Sharing admin sees and controls all. */
export const dataShareRouter = Router();

// The client's link, without a login. The secrets go in the body so they are not written to the server logs.
dataShareRouter.post("/link", validate(dataShareLinkSchema), asyncHandler(dataShareController.viewLink));
dataShareRouter.post("/link/open", validate(dataShareLinkSchema), asyncHandler(dataShareController.open));
dataShareRouter.post("/link/seen", validate(dataShareAccessSchema), asyncHandler(dataShareController.seen));
dataShareRouter.post("/link/download", validate(dataShareDownloadSchema), asyncHandler(dataShareController.download));

dataShareRouter.use(requireAuth);
const sender = requireRole("EMPLOYEE", "COORDINATOR");
const viewer = requireRole("EMPLOYEE", "COORDINATOR", "DATA_SHARING");

dataShareRouter.get("/project-options", sender, asyncHandler(dataShareController.projectOptions));
dataShareRouter.get("/projects", sender, asyncHandler(dataShareController.listProjects));
dataShareRouter.post("/projects", sender, validate(dataShareProjectSchema), asyncHandler(dataShareController.createProject));
dataShareRouter.post("/projects/:id/shares", sender, validate(dataShareSchema), asyncHandler(dataShareController.create));
dataShareRouter.put("/files/:id/chunk", sender, express.raw({ type: "application/octet-stream", limit: CHUNK_BYTES }), asyncHandler(dataShareController.addChunk));

dataShareRouter.get("/shares", viewer, asyncHandler(dataShareController.list));
dataShareRouter.get("/shares/:id/opens", viewer, asyncHandler(dataShareController.opens));
dataShareRouter.patch("/shares/:id", viewer, validate(dataShareUpdateSchema), asyncHandler(dataShareController.update));
dataShareRouter.delete("/shares/:id/files", viewer, asyncHandler(dataShareController.removeFiles));
