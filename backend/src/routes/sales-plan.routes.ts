import { Router } from "express";
import { salesPlanController } from "../controllers/sales-plan.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import { salesPlanSchema } from "../validators/sales-plan.validator.js";

export const salesPlanRouter = Router();

salesPlanRouter.use(requireAuth, requireRole("ADMIN", "ACCOUNTS"));
salesPlanRouter.get("/:financialYear", asyncHandler(salesPlanController.getYear));
salesPlanRouter.put("/:financialYear/:projectId", validate(salesPlanSchema), asyncHandler(salesPlanController.save));
