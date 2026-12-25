import { Router } from "express";
import { quotationController } from "../controllers/quotation.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import { quotationSchema, quotationWorkOrderSchema } from "../validators/quotation.validator.js";

export const quotationRouter = Router();

quotationRouter.use(requireAuth);

const canRead = requireRole("QUOTATION", "ADMIN", "HOD");
const canEdit = requireRole("QUOTATION", "ADMIN");

quotationRouter.get("/", canRead, asyncHandler(quotationController.list));
quotationRouter.get("/tender-bids", canEdit, asyncHandler(quotationController.tenderBids));
quotationRouter.get("/next-number", canEdit, asyncHandler(quotationController.nextNumber));
quotationRouter.post("/", canEdit, validate(quotationSchema), asyncHandler(quotationController.create));
quotationRouter.put("/:id", canEdit, validate(quotationSchema), asyncHandler(quotationController.update));
quotationRouter.delete("/:id", canEdit, asyncHandler(quotationController.remove));
quotationRouter.put("/:id/work-order", canEdit, validate(quotationWorkOrderSchema), asyncHandler(quotationController.saveWorkOrder));
quotationRouter.post("/:id/send-to-admin", canEdit, asyncHandler(quotationController.sendToAdmin));
