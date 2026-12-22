/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the service reads */
import { beforeEach, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  findProjectByNumber: vi.fn(),
  findByNameCaseInsensitive: vi.fn(),
  create: vi.fn(),
  upsert: vi.fn()
}));

vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/project-billing.repository", () => ({
  projectBillingRepository: { findProjectByNumber: db.findProjectByNumber }
}));
vi.mock("../../../backend/src/repositories/project.repository", () => ({
  projectRepository: { findByNameCaseInsensitive: db.findByNameCaseInsensitive, create: db.create }
}));
vi.mock("../../../backend/src/repositories/project-requisition-form.repository", () => ({
  projectRequisitionFormRepository: { upsert: db.upsert }
}));

const { projectBillingService } = await import("../../../backend/src/services/project-billing.service");

beforeEach(() => vi.clearAllMocks());

it("uses a project that already has the number as it is", async () => {
  db.findProjectByNumber.mockResolvedValue({ id: "p1", name: "MORTH Adilabad", requisitionForm: { id: "r1" } });
  const result = await projectBillingService.registerProject({ projectNumber: "gsae2501r", name: "443-Adilabad - Bela", projectCost: 1 });
  expect(result).toEqual({ id: "p1", name: "MORTH Adilabad", projectNumber: "GSAE2501R", action: "existing" });
  expect(db.create).not.toHaveBeenCalled();
  expect(db.upsert).not.toHaveBeenCalled();
});

it("gives an existing project without a requisition form a short one, so it shows in Billing", async () => {
  db.findProjectByNumber.mockResolvedValue({ id: "p2", name: "Medak", requisitionForm: null });
  const result = await projectBillingService.registerProject({ projectNumber: "GSAE2502R", name: "444-Medak", projectCost: 1000 });
  expect(result.action).toBe("completed");
  expect(db.create).not.toHaveBeenCalled();
  expect(db.upsert).toHaveBeenCalledWith("p2", expect.objectContaining({ amountOfWorkOrder: "1000.00", gstAmount: "180.00", newProjectNumber: "GSAE2502R" }));
});

it("adds a new project with the sheet's name and cost, adding the number when the name is taken", async () => {
  db.findProjectByNumber.mockResolvedValue(null);
  db.findByNameCaseInsensitive.mockResolvedValue({ id: "other" });
  db.create.mockImplementation(async (data: any) => ({ id: "p3", name: data.name }));
  const result = await projectBillingService.registerProject({ projectNumber: "GSAE2401R", name: "426-MSIDC", projectCost: 155352867.04 });
  expect(result).toEqual({ id: "p3", name: "426-MSIDC (GSAE2401R)", projectNumber: "GSAE2401R", action: "created" });
  expect(db.create).toHaveBeenCalledWith(expect.objectContaining({ projectNumber: "GSAE2401R", woAmount: "155352867.04" }));
  expect(db.upsert).toHaveBeenCalledWith("p3", expect.objectContaining({ nameOfWork: "426-MSIDC", workOrderValue: "155352867.04" }));
});
