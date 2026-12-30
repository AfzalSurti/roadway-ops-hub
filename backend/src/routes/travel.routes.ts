import { Router } from "express";
import { travelController } from "../controllers/travel.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import {
  travelActionSchema,
  travelApprovalLinkDecisionSchema,
  travelApprovalLinkSchema,
  travelAssignCoordinatorSchema,
  travelBookingSchema,
  travelImportPeopleSchema,
  travelPersonActiveSchema,
  travelPersonRoleSchema,
  travelPersonSchema,
  travelRequestSchema,
  updateTravelPersonSchema
} from "../validators/travel.validator.js";

/**
 * Travel Management: employees ask, their coordinator forwards (a coordinator's own request skips this), the Travel Desk (PMO)
 * gives options, the HOD approves or rejects, the Travel Desk books.
 */
export const travelRouter = Router();

// The HOD's private link, opened without a login. The secret goes in the body so it is not written to the server logs.
travelRouter.post("/approval-link", validate(travelApprovalLinkSchema), asyncHandler(travelController.viewApprovalLink));
travelRouter.post("/approval-link/decision", validate(travelApprovalLinkDecisionSchema), asyncHandler(travelController.decideApprovalLink));

travelRouter.use(requireAuth);

// Employees and coordinators — the Travel Desk manages them.
travelRouter.get("/people", requireRole("PMO"), asyncHandler(travelController.listPeople));
travelRouter.post("/people", requireRole("PMO"), validate(travelPersonSchema), asyncHandler(travelController.createPerson));
travelRouter.post("/people/import", requireRole("PMO"), validate(travelImportPeopleSchema), asyncHandler(travelController.importPeople));
travelRouter.post("/people/assign-coordinator", requireRole("PMO"), validate(travelAssignCoordinatorSchema), asyncHandler(travelController.assignCoordinator));
travelRouter.post("/people/:id/role", requireRole("PMO"), validate(travelPersonRoleSchema), asyncHandler(travelController.setPersonRole));
travelRouter.patch("/people/:id", requireRole("PMO"), validate(updateTravelPersonSchema), asyncHandler(travelController.updatePerson));
travelRouter.post("/people/:id/active", requireRole("PMO"), validate(travelPersonActiveSchema), asyncHandler(travelController.setPersonActive));
travelRouter.post("/people/:id/reset-password", requireRole("PMO"), asyncHandler(travelController.resetPassword));
travelRouter.get("/my-employees", requireRole("COORDINATOR"), asyncHandler(travelController.myEmployees));

// Requests — each person sees only what their role allows (see travelService).
const REVIEWERS = ["EMPLOYEE", "COORDINATOR", "PMO", "HOD"] as const;
travelRouter.get("/requests", requireRole(...REVIEWERS), asyncHandler(travelController.listRequests));
travelRouter.get("/requests/:id", requireRole(...REVIEWERS), asyncHandler(travelController.getRequest));
travelRouter.post("/requests", requireRole("EMPLOYEE", "COORDINATOR"), validate(travelRequestSchema), asyncHandler(travelController.createRequest));
travelRouter.put("/requests/:id", requireRole("EMPLOYEE", "COORDINATOR"), validate(travelRequestSchema), asyncHandler(travelController.updateRequest));
travelRouter.post("/requests/:id/action", requireRole(...REVIEWERS), validate(travelActionSchema), asyncHandler(travelController.act));
travelRouter.put("/requests/:id/booking", requireRole("PMO"), validate(travelBookingSchema), asyncHandler(travelController.book));
travelRouter.delete("/requests/:id/attachments/:attachmentId", requireRole("PMO"), asyncHandler(travelController.removeAttachment));
