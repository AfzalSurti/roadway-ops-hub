import { Router } from "express";
import { travelController } from "../controllers/travel.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import {
  travelActionSchema,
  travelBookingSchema,
  travelPersonActiveSchema,
  travelPersonSchema,
  travelRequestSchema,
  updateTravelPersonSchema
} from "../validators/travel.validator.js";

/** Travel Management: employees ask, their coordinator forwards, the Travel Desk (PMO) and the HOD approve, the Travel Desk books. */
export const travelRouter = Router();

travelRouter.use(requireAuth);

// Employees and coordinators — the Travel Desk manages them.
travelRouter.get("/people", requireRole("PMO"), asyncHandler(travelController.listPeople));
travelRouter.post("/people", requireRole("PMO"), validate(travelPersonSchema), asyncHandler(travelController.createPerson));
travelRouter.patch("/people/:id", requireRole("PMO"), validate(updateTravelPersonSchema), asyncHandler(travelController.updatePerson));
travelRouter.post("/people/:id/active", requireRole("PMO"), validate(travelPersonActiveSchema), asyncHandler(travelController.setPersonActive));
travelRouter.post("/people/:id/reset-password", requireRole("PMO"), asyncHandler(travelController.resetPassword));
travelRouter.get("/my-employees", requireRole("COORDINATOR"), asyncHandler(travelController.myEmployees));

// Requests — each person sees only what their role allows (see travelService).
const REVIEWERS = ["EMPLOYEE", "COORDINATOR", "PMO", "HOD"] as const;
travelRouter.get("/requests", requireRole(...REVIEWERS), asyncHandler(travelController.listRequests));
travelRouter.get("/requests/:id", requireRole(...REVIEWERS), asyncHandler(travelController.getRequest));
travelRouter.post("/requests", requireRole("EMPLOYEE"), validate(travelRequestSchema), asyncHandler(travelController.createRequest));
travelRouter.put("/requests/:id", requireRole("EMPLOYEE"), validate(travelRequestSchema), asyncHandler(travelController.updateRequest));
travelRouter.post("/requests/:id/action", requireRole(...REVIEWERS), validate(travelActionSchema), asyncHandler(travelController.act));
travelRouter.put("/requests/:id/booking", requireRole("PMO"), validate(travelBookingSchema), asyncHandler(travelController.book));
travelRouter.delete("/requests/:id/attachments/:attachmentId", requireRole("PMO"), asyncHandler(travelController.removeAttachment));
