import { Router } from "express";
import { subStaffController } from "../controllers/sub-staff.controller.js";
import { tpiStaffController } from "../controllers/tpi-staff.controller.js";
import { requireAuth } from "../middleware/auth.js";
import { requireRole } from "../middleware/rbac.js";
import { validate } from "../middleware/validate.js";
import { asyncHandler } from "../utils/async-handler.js";
import {
  bulkImportSubStaffAssignmentsSchema,
  bulkReassignProjectSchema,
  bulkRenameDesignationSchema,
  applyClashSolutionSchema,
  clashSolutionSchema,
  confirmPlanDaySchema,
  createTpiStaffSchema,
  deployToSlotSchema,
  staffPlacementSchema,
  importTpiStaffSchema,
  tpiPlacementSchema,
  updateTpiStaffSchema,
  generatePlanSchema,
  lossReportSchema,
  renameProjectSchema,
  setPlanDaySchema,
  setPlanDatesSchema,
  updateProjectPeriodSchema,
  upsertSubStaffAssignmentSchema
} from "../validators/sub-staff.validator.js";

export const subStaffRouter = Router();

subStaffRouter.use(requireAuth);

// Outcomes HOD can look at. They change no staff data (the AI loss plan only saves its own answer).
// Everything registered after the Admin/Accounts gate below —
// every create, edit and posting — stays closed to HOD.
const canView = requireRole("ADMIN", "ACCOUNTS", "HOD");
subStaffRouter.get("/", canView, asyncHandler(subStaffController.list));
subStaffRouter.get("/clashes", canView, asyncHandler(subStaffController.getClashReport));
subStaffRouter.get("/project-periods", canView, asyncHandler(subStaffController.listProjectPeriods));
subStaffRouter.get("/plan", canView, asyncHandler(subStaffController.getPlanGrid));
subStaffRouter.get("/roster", canView, asyncHandler(tpiStaffController.list));
subStaffRouter.get("/loss", canView, asyncHandler(subStaffController.getLossReport));
subStaffRouter.post("/loss/advice", canView, validate(lossReportSchema), asyncHandler(subStaffController.generateLossAdvice));

subStaffRouter.use(requireRole("ADMIN", "ACCOUNTS"));

subStaffRouter.post("/", validate(upsertSubStaffAssignmentSchema), asyncHandler(subStaffController.create));
subStaffRouter.post(
  "/import",
  validate(bulkImportSubStaffAssignmentsSchema),
  asyncHandler(subStaffController.bulkImport)
);
subStaffRouter.get("/options", asyncHandler(subStaffController.getOptions));
subStaffRouter.get("/clashes/solution", asyncHandler(subStaffController.getSavedClashSolution));
subStaffRouter.post(
  "/clashes/solution/apply",
  validate(applyClashSolutionSchema),
  asyncHandler(subStaffController.applyClashSolution)
);
subStaffRouter.post(
  "/clashes/solution",
  validate(clashSolutionSchema),
  asyncHandler(subStaffController.getClashSolution)
);
// TPI company staff roster
subStaffRouter.post("/roster", validate(createTpiStaffSchema), asyncHandler(tpiStaffController.create));
subStaffRouter.post("/roster/import", validate(importTpiStaffSchema), asyncHandler(tpiStaffController.importRows));
subStaffRouter.get("/roster/:memberId/placement", asyncHandler(tpiStaffController.getSavedPlacement));
subStaffRouter.post(
  "/roster/:memberId/placement",
  validate(tpiPlacementSchema),
  asyncHandler(tpiStaffController.getPlacement)
);
// Placement for anyone on the staff register (e.g. MM used up everywhere -> free for another site)
subStaffRouter.get("/staff-placement", asyncHandler(tpiStaffController.getSavedStaffPlacement));
subStaffRouter.post("/staff-placement", validate(staffPlacementSchema), asyncHandler(tpiStaffController.getStaffPlacement));
subStaffRouter.post("/deploy", validate(deployToSlotSchema), asyncHandler(tpiStaffController.deployToSlot));
subStaffRouter.patch("/roster/:memberId", validate(updateTpiStaffSchema), asyncHandler(tpiStaffController.update));
subStaffRouter.delete("/roster/:memberId", asyncHandler(tpiStaffController.remove));

subStaffRouter.post("/projects/rename", validate(renameProjectSchema), asyncHandler(subStaffController.renameProject));
subStaffRouter.patch(
  "/project-periods",
  validate(updateProjectPeriodSchema),
  asyncHandler(subStaffController.updateProjectPeriod)
);
subStaffRouter.post("/plan/generate", validate(generatePlanSchema), asyncHandler(subStaffController.generatePlan));
subStaffRouter.post("/plan/post", validate(generatePlanSchema), asyncHandler(subStaffController.postMonth));
subStaffRouter.post("/plan/unpost", validate(generatePlanSchema), asyncHandler(subStaffController.unpostMonth));
subStaffRouter.patch("/:id/plan", validate(setPlanDaySchema), asyncHandler(subStaffController.setPlanDay));
subStaffRouter.patch("/:id/plan/dates", validate(setPlanDatesSchema), asyncHandler(subStaffController.setPlanDates));
subStaffRouter.patch(
  "/:id/plan/confirm",
  validate(confirmPlanDaySchema),
  asyncHandler(subStaffController.confirmPlanDay)
);
subStaffRouter.post(
  "/reassign-project",
  validate(bulkReassignProjectSchema),
  asyncHandler(subStaffController.bulkReassignProject)
);
subStaffRouter.post(
  "/rename-designation",
  validate(bulkRenameDesignationSchema),
  asyncHandler(subStaffController.bulkRenameDesignation)
);
subStaffRouter.get("/:id/reassignment-suggestions", asyncHandler(subStaffController.getReassignmentSuggestions));
subStaffRouter.post("/:id/fill-open-slot", asyncHandler(subStaffController.fillOpenSlot));
subStaffRouter.patch("/:id", validate(upsertSubStaffAssignmentSchema), asyncHandler(subStaffController.update));
subStaffRouter.delete("/:id", asyncHandler(subStaffController.remove));
