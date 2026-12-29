import { Router } from "express";
import { quotationController } from "../controllers/quotation.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import { designEstimateSchema, quotationFormatSchema, quotationSchema, quotationWorkOrderSchema } from "../validators/quotation.validator.js";

export const quotationRouter = Router();

quotationRouter.use(requireAuth);

const canRead = requireRole("QUOTATION", "ADMIN", "HOD");
const canEdit = requireRole("QUOTATION", "ADMIN");

quotationRouter.get("/", canRead, asyncHandler(quotationController.list));
quotationRouter.get("/tender-bids", canEdit, asyncHandler(quotationController.tenderBids));
quotationRouter.get("/next-number", canEdit, asyncHandler(quotationController.nextNumber));
quotationRouter.get("/formats", canRead, asyncHandler(quotationController.formats));
quotationRouter.put("/formats/:workCategory", canEdit, validate(quotationFormatSchema), asyncHandler(quotationController.saveFormat));
quotationRouter.delete("/formats/:workCategory", canEdit, asyncHandler(quotationController.removeFormat));
// Detailed Design estimates: the fee worked out from the project's quantities and rates.
quotationRouter.get("/estimates", canRead, asyncHandler(quotationController.listEstimates));
quotationRouter.post("/estimates", canEdit, validate(designEstimateSchema), asyncHandler(quotationController.createEstimate));
quotationRouter.put("/estimates/:id", canEdit, validate(designEstimateSchema), asyncHandler(quotationController.updateEstimate));
quotationRouter.delete("/estimates/:id", canEdit, asyncHandler(quotationController.removeEstimate));
quotationRouter.post("/", canEdit, validate(quotationSchema), asyncHandler(quotationController.create));
quotationRouter.put("/:id", canEdit, validate(quotationSchema), asyncHandler(quotationController.update));
quotationRouter.delete("/:id", canEdit, asyncHandler(quotationController.remove));
quotationRouter.put("/:id/work-order", canEdit, validate(quotationWorkOrderSchema), asyncHandler(quotationController.saveWorkOrder));
quotationRouter.post("/:id/send-to-admin", canEdit, asyncHandler(quotationController.sendToAdmin));
