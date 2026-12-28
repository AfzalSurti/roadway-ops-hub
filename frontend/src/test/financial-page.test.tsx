import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { financialService } from "../../../backend/src/services/financial.service";
import AdminFinancial from "@/pages/admin/Financial";

const repository = vi.hoisted(() => ({
  findPlanByProjectId: vi.fn(),
  upsertPlan: vi.fn(),
  nextProfessionSortOrder: vi.fn(),
  addProfessions: vi.fn(),
  findAllEligibleProjectsWithFinancial: vi.fn()
}));
vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/financial.repository", () => ({
  financialRepository: {
    ...repository,
    findEligibleProjectById: async () => ({ id: "p1", projectNumber: "1", requisitionForm: { id: "f1", amountOfWorkOrder: "1000" } })
  }
}));

// A new project: nothing planned or billed yet.
const project = { id: "p1", name: "New project", projectNumber: "1", contractValue: 1000, taxAmount: 180, totalAmount: 1180 };
vi.mock("@/lib/api", () => ({
  api: {
    getFinancialProjects: async () => [project],
    getProjectFinancial: async () => ({ project, itemTemplates: [], plan: null }),
    getFinancialProfessionOptions: async () => ({ categories: [], positionsByCategory: {} })
  }
}));

describe("Financial page on a new project", () => {
  beforeEach(async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter initialEntries={["/?project=p1"]}>
          <AdminFinancial />
        </MemoryRouter>
      </QueryClientProvider>
    );
    await screen.findByRole("button", { name: "Excess Planning" });
  });

  it("has no Tender Item or Create RA Bill, and keeps the other buttons", () => {
    expect(screen.queryByText("Tender Item")).toBeNull();
    expect(screen.queryByText("Create RA Bill")).toBeNull();
    for (const name of ["Create Excess Bill", "Add Profession", "Create Professional Bill"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

  it("still opens Excess Planning and Add Profession", () => {
    fireEvent.click(screen.getByRole("button", { name: "Excess Planning" }));
    expect(screen.getByLabelText("Excess amount")).toBeInTheDocument();
    const before = screen.getAllByText(/Add Profession/).length;
    fireEvent.click(screen.getByRole("button", { name: "Add Profession" }));
    expect(screen.getAllByText(/Add Profession/).length).toBeGreaterThan(before);
  });
});

describe("Financial page project list", () => {
  it("lists the projects with Download All Project Status, and opens one when clicked", async () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <MemoryRouter>
          <AdminFinancial />
        </MemoryRouter>
      </QueryClientProvider>
    );
    expect(screen.getByRole("button", { name: "Download All Project Status" })).toBeInTheDocument();
    fireEvent.click(await screen.findByText("New project"));
    expect(await screen.findByRole("button", { name: "Excess Planning" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "All projects" }));
    expect(await screen.findByText("New project")).toBeInTheDocument();
  });
});

describe("bill status of all projects", () => {
  it("reads bills and payments from the Billing register, without GST", async () => {
    const bill = { basicAmountClaimed: 0, basicAmountPassed: 0, gstAmount: 0, totalAmount: 0, chequeAmount: 0 };
    repository.findAllEligibleProjectsWithFinancial.mockResolvedValue([
      {
        id: "p1", name: "Road", projectNumber: "1", requisitionForm: { amountOfWorkOrder: "1000" }, financialPlan: null,
        billingEntries: [
          { ...bill, basicAmountClaimed: 200, basicAmountPassed: 100, gstAmount: 18, totalAmount: 118, chequeAmount: 118 },
          { ...bill, basicAmountPassed: 50 },
          { ...bill, gstAmount: 18, totalAmount: 118 }
        ]
      }
    ]);
    const { rows } = await financialService.getAllProjectsBillStatus();
    expect(rows[0]).toMatchObject({
      raBillRaisedClaim: 350, receivedAmountExclGst: 100, financialProgressPct: 10, planningAmount: 650,
      billsRaisedCount: 3, billsPassedCount: 1, billsRemainingCount: 2
    });
  });
});

describe("adding a profession", () => {
  const items = [{ position: "Team Leader", rate: 150000, mmConstruction: 24, mmMaintenance: 15 }];
  beforeEach(() => {
    vi.clearAllMocks();
    repository.nextProfessionSortOrder.mockResolvedValue(1);
    repository.upsertPlan.mockResolvedValue({ id: "new-plan" });
  });

  it("starts the project's plan when there is none", async () => {
    repository.findPlanByProjectId.mockResolvedValue(null);
    await financialService.addProfessions("p1", { items });
    expect(repository.upsertPlan).toHaveBeenCalledWith({ projectId: "p1", contractValue: 1000, taxAmount: 180, totalAmount: 1180, items: [] });
    expect(repository.addProfessions).toHaveBeenCalledWith(expect.objectContaining({ planId: "new-plan" }));
  });

  it("leaves an existing plan and its items alone", async () => {
    repository.findPlanByProjectId.mockResolvedValue({ id: "old-plan" });
    await financialService.addProfessions("p1", { items });
    expect(repository.upsertPlan).not.toHaveBeenCalled();
    expect(repository.addProfessions).toHaveBeenCalledWith(expect.objectContaining({ planId: "old-plan" }));
  });
});
