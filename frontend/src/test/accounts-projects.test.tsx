import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { projectBillingService } from "../../../backend/src/services/project-billing.service";
import { BackButton } from "@/components/BackButton";
import { useOpenProject } from "@/components/ProjectBrowser";
import AccountsProjects from "@/pages/accounts/Projects";
import { api } from "@/lib/api";

const db = vi.hoisted(() => ({
  findById: vi.fn(),
  findByNameCaseInsensitive: vi.fn(),
  findOtherWithNumber: vi.fn(),
  updateEverywhere: vi.fn(),
  findByProjectId: vi.fn()
}));
vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/project.repository", () => ({ projectRepository: db }));
vi.mock("../../../backend/src/repositories/project-requisition-form.repository", () => ({ projectRequisitionFormRepository: db }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { role: "ACCOUNTS" } }) }));

const payload = {
  name: "Bhavnagar",
  projectNumber: "GSIR2504R",
  projectCost: 1000,
  clientName: "NHAI",
  workOrderNumber: "WO-1",
  workOrderDate: null
};
const form = { nameOfWork: "05 NHAI", amountOfWorkOrder: "0.00", workOrderValue: "0.00" };

beforeEach(() => {
  vi.resetAllMocks();
  db.findById.mockResolvedValue({ id: "p1", name: "05 NHAI", projectNumber: "GSIR2504R", woAmount: "0.00" });
  db.findByProjectId.mockResolvedValue(form);
  db.findByNameCaseInsensitive.mockResolvedValue(null);
  db.findOtherWithNumber.mockResolvedValue(null);
});

it("saves the cost on the project and its requisition form, and renames the copies", async () => {
  await projectBillingService.updateProject("p1", payload);
  const [id, data, forms, old] = db.updateEverywhere.mock.calls[0];
  expect(id).toBe("p1");
  expect(data).toEqual({ name: "Bhavnagar", projectNumber: "GSIR2504R", woAmount: "1000.00", woGstAmount: "180.00", woTotalAmount: "1180.00" });
  expect(forms.update).toMatchObject({ amountOfWorkOrder: "1000.00", workOrderValue: "1000.00", totalAmount: "1180.00", nameOfWork: "Bhavnagar" });
  expect(old).toEqual({ name: "05 NHAI", number: "GSIR2504R" });
});

it("leaves the amounts alone when the cost is not changed", async () => {
  db.findByProjectId.mockResolvedValue({ ...form, nameOfWork: "Long text", amountOfWorkOrder: "1000", workOrderValue: "1180" });
  await projectBillingService.updateProject("p1", payload);
  const [, data, forms] = db.updateEverywhere.mock.calls[0];
  expect(data).toEqual({ name: "Bhavnagar", projectNumber: "GSIR2504R" });
  expect(forms.update).toEqual({ clientName: "NHAI", workOrderNumber: "WO-1", workOrderDate: null });
});

it("keeps the parts of a new number, and refuses a name or number another project has", async () => {
  await projectBillingService.updateProject("p1", { ...payload, projectNumber: "GSAE2612B" });
  expect(db.updateEverywhere.mock.calls[0][1]).toMatchObject({
    projectCodePrefix: "GSAE", subTechnicalUnitCode: "AE", financialYearShort: 26, serialNumber: 12, workCategoryCode: "B"
  });

  db.findOtherWithNumber.mockResolvedValue({ id: "p2" });
  await expect(projectBillingService.updateProject("p1", { ...payload, projectNumber: "GSAE2612B" })).rejects.toThrow("number");
  db.findByNameCaseInsensitive.mockResolvedValue({ id: "p2" });
  await expect(projectBillingService.updateProject("p1", payload)).rejects.toThrow("name");
  expect(db.updateEverywhere).toHaveBeenCalledTimes(1);
});

it("lists the projects, saves an edit, and deletes only after it is confirmed", async () => {
  const project = { ...payload, id: "p1", excessAmount: 0, billsCount: 3 };
  vi.spyOn(api, "getAccountsProjects").mockResolvedValue([project]);
  const update = vi.spyOn(api, "updateAccountsProject").mockResolvedValue({ id: "p1" });
  const remove = vi.spyOn(api, "deleteProject").mockResolvedValue({ deleted: true });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AccountsProjects />
      </MemoryRouter>
    </QueryClientProvider>
  );
  fireEvent.click(await screen.findByLabelText("Edit Bhavnagar"));
  fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: "PIU Bhavnagar" } });
  fireEvent.change(screen.getByLabelText(/Project Cost/), { target: { value: "2500.5" } });
  fireEvent.click(screen.getByText("Save Changes"));
  await waitFor(() => expect(update).toHaveBeenCalledWith("p1", { ...payload, name: "PIU Bhavnagar", projectCost: 2500.5 }));
  await waitFor(() => expect(screen.queryByText("Save Changes")).toBeNull());

  fireEvent.click(screen.getByLabelText("Delete Bhavnagar"));
  expect(screen.getByText(/3 bills/)).toBeInTheDocument();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Delete Project"));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("p1"));
});

it("goes from the dashboard back to the project that was open in Billing", async () => {
  function Billing() {
    const { projectId, open } = useOpenProject();
    return <button onClick={() => open("p1")}>{projectId ? `Project ${projectId}` : "All projects"}</button>;
  }
  window.history.replaceState(null, "", "/accounts/dashboard");
  render(
    <BrowserRouter>
      <BackButton />
      <Link to="/accounts/billing">Billing</Link>
      <Link to="/accounts/dashboard">Dashboard</Link>
      <Routes>
        <Route path="/accounts/billing" element={<Billing />} />
        <Route path="/accounts/dashboard" element={<p>Dashboard page</p>} />
      </Routes>
    </BrowserRouter>
  );
  // The first page opened has nothing before it.
  expect(screen.queryByLabelText("Back")).toBeNull();
  fireEvent.click(screen.getByText("Billing"));
  fireEvent.click(screen.getByText("All projects"));
  fireEvent.click(screen.getByText("Dashboard"));
  expect(screen.getByText("Dashboard page")).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText("Back"));
  expect(await screen.findByText("Project p1")).toBeInTheDocument();
});
