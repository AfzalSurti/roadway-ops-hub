import { Router } from "express";
import { projectBillingController } from "../controllers/project-billing.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import {
  billingContractSchema,
  billDetailsSchema,
  bulkImportBillingEntriesSchema,
  detailedBillSchema,
  registerProjectSchema,
  updateBillingProjectSchema,
  upsertBillingEntrySchema
} from "../validators/project-billing.validator.js";

export const projectBillingRouter = Router();

projectBillingRouter.use(requireAuth);

projectBillingRouter.get(
  "/summary",
  requireRole("ADMIN", "HOD", "INFRA", "ACCOUNTS"),
  asyncHandler(projectBillingController.getSummary)
);
projectBillingRouter.get(
  "/project/:projectId",
  requireRole("ADMIN", "HOD", "INFRA", "ACCOUNTS"),
  asyncHandler(projectBillingController.listByProject)
);
projectBillingRouter.get(
  "/project/:projectId/contract",
  requireRole("ADMIN", "HOD", "INFRA", "ACCOUNTS"),
  asyncHandler(projectBillingController.getContract)
);

projectBillingRouter.use(requireRole("ADMIN", "ACCOUNTS"));
projectBillingRouter.post("/projects", validate(registerProjectSchema), asyncHandler(projectBillingController.registerProject));
projectBillingRouter.get("/projects", asyncHandler(projectBillingController.listProjects));
projectBillingRouter.post("/projects/new", validate(updateBillingProjectSchema), asyncHandler(projectBillingController.addProject));
projectBillingRouter.patch(
  "/projects/:projectId",
  validate(updateBillingProjectSchema),
  asyncHandler(projectBillingController.updateProject)
);
projectBillingRouter.put(
  "/project/:projectId/contract",
  validate(billingContractSchema),
  asyncHandler(projectBillingController.saveContract)
);
projectBillingRouter.put(
  "/project/:projectId/bill-details",
  validate(billDetailsSchema),
  asyncHandler(projectBillingController.saveBillDetails)
);
projectBillingRouter.post(
  "/project/:projectId/detailed",
  validate(detailedBillSchema),
  asyncHandler(projectBillingController.createDetailed)
);
projectBillingRouter.put("/:id/detailed", validate(detailedBillSchema), asyncHandler(projectBillingController.updateDetailed));
projectBillingRouter.post(
  "/project/:projectId",
  validate(upsertBillingEntrySchema),
  asyncHandler(projectBillingController.create)
);
projectBillingRouter.post(
  "/project/:projectId/import",
  validate(bulkImportBillingEntriesSchema),
  asyncHandler(projectBillingController.bulkImport)
);
projectBillingRouter.patch("/:id", validate(upsertBillingEntrySchema), asyncHandler(projectBillingController.update));
projectBillingRouter.delete("/:id", asyncHandler(projectBillingController.remove));
