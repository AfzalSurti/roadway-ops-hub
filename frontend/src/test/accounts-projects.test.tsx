import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { BrowserRouter, Link, MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { projectBillingService } from "../../../backend/src/services/project-billing.service";
import { projectService } from "../../../backend/src/services/project.service";
import { BackButton } from "@/components/BackButton";
import { useOpenProject } from "@/components/ProjectBrowser";
import AccountsProjects from "@/pages/accounts/Projects";
import { api } from "@/lib/api";

const db = vi.hoisted(() => ({
  findById: vi.fn(),
  findByNameCaseInsensitive: vi.fn(),
  findOtherWithNumber: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  updateEverywhere: vi.fn(),
  findByProjectId: vi.fn()
}));
vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/repositories/project.repository", () => ({ projectRepository: db }));
vi.mock("../../../backend/src/repositories/project-requisition-form.repository", () => ({ projectRequisitionFormRepository: db }));
vi.mock("@/lib/auth", () => ({ useAuth: () => ({ user: { role: "ACCOUNTS" } }) }));

const details = {
  nameOfWork: "", locationDistrict: "", state: "", costCentreDepartment: "", hodDirectorName: "", agreementNumber: "",
  agreementDate: "", projectStartingDate: "", projectCompletionDate: "", billingName: "", addressWithPincode: "", pincode: "",
  gstNumber: "", panTanNumber: "", contactName: "", designation: "", department: "", contactNumber: "", email: "",
  emdAmount: "", pgSdAmount: "", pgDate: "", pgExpiryDate: ""
};
const payload = {
  name: "Bhavnagar",
  projectNumber: "GSIR2504R",
  projectCost: 1000,
  excessAmount: 50,
  clientName: "NHAI",
  workOrderNumber: "WO-1",
  workOrderDate: null,
  details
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
  await projectBillingService.updateProject("p1", { ...payload, details: { ...details, nameOfWork: "05 NHAI" } });
  const [id, data, forms, old] = db.updateEverywhere.mock.calls[0];
  expect(id).toBe("p1");
  expect(data).toEqual({ name: "Bhavnagar", projectNumber: "GSIR2504R", woAmount: "1000.00", woGstAmount: "180.00", woTotalAmount: "1180.00",
    excessAmount: "50.00", excessGstAmount: "9.00", excessTotalAmount: "59.00" });
  expect(forms.update).toMatchObject({ excessAmount: 50, amountOfWorkOrder: "1000.00", workOrderValue: "1000.00", totalAmount: "1180.00", nameOfWork: "Bhavnagar" });
  expect(old).toEqual({ name: "05 NHAI", number: "GSIR2504R" });
});

it("carries a cost and excess changed in Admin to the requisition form, and leaves the form alone otherwise", async () => {
  db.findById.mockResolvedValue({ id: "p1", name: "Road", woAmount: "1000.00", excessAmount: "" });
  await projectService.update("p1", { woAmount: "1,000", bgAmount: "5" });
  expect(db.update.mock.calls[0][1]).not.toHaveProperty("requisitionForm");
  await projectService.update("p1", { woAmount: "2000", excessAmount: "70" });
  expect(db.update.mock.calls[1][1].requisitionForm.update).toEqual({
    amountOfWorkOrder: "2000.00", gstAmount: "360.00", totalAmount: "2360.00", excessAmount: 70
  });
});

it("leaves the amounts alone when the cost is not changed", async () => {
  db.findByProjectId.mockResolvedValue({ ...form, amountOfWorkOrder: "1000", workOrderValue: "1180", excessAmount: 50 });
  await projectBillingService.updateProject("p1", { ...payload, details: { ...details, nameOfWork: "Long text" } });
  const [, data, forms] = db.updateEverywhere.mock.calls[0];
  expect(data).toEqual({ name: "Bhavnagar", projectNumber: "GSIR2504R" });
  expect(forms.update).toMatchObject({ clientName: "NHAI", workOrderNumber: "WO-1", nameOfWork: "Long text" });
  expect(forms.update).not.toHaveProperty("amountOfWorkOrder");
  // Blank dates leave the ones on the form as they are.
  expect(forms.update).not.toHaveProperty("projectStartingDate");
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
  const project = { ...payload, id: "p1", billsCount: 3 };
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
  fireEvent.change(screen.getByLabelText(/Excess Amount/), { target: { value: "300" } });
  fireEvent.click(screen.getByText("Save Changes"));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith("p1", { ...payload, name: "PIU Bhavnagar", projectCost: 2500.5, excessAmount: 300 })
  );
  await waitFor(() => expect(screen.queryByText("Save Changes")).toBeNull());

  fireEvent.click(screen.getByLabelText("Delete Bhavnagar"));
  expect(screen.getByText(/3 bills/)).toBeInTheDocument();
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Delete Project"));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("p1"));
});

it("adds a project with its name, number and other details", async () => {
  vi.spyOn(api, "getAccountsProjects").mockResolvedValue([]);
  const add = vi.spyOn(api, "addAccountsProject").mockResolvedValue({ id: "p9" });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <AccountsProjects />
      </MemoryRouter>
    </QueryClientProvider>
  );
  fireEvent.click(screen.getByText("Add Project"));
  fireEvent.change(screen.getByLabelText("Project Name"), { target: { value: "New road" } });
  fireEvent.change(screen.getByLabelText("Project No."), { target: { value: "gsae2601r" } });
  fireEvent.change(screen.getByLabelText("State"), { target: { value: "Gujarat" } });
  fireEvent.submit(screen.getByLabelText("Project Name").closest("form")!);
  const sent = {
    name: "New road", projectNumber: "GSAE2601R", projectCost: 0, excessAmount: 0, clientName: "", workOrderNumber: "", workOrderDate: null,
    details: { ...details, state: "Gujarat" }
  };
  await waitFor(() => expect(add).toHaveBeenCalledWith(sent));

  db.create.mockResolvedValue({ id: "p9" });
  db.findById.mockResolvedValue({ id: "p9", name: "New road", projectNumber: null, woAmount: "" });
  db.findByProjectId.mockResolvedValue(null);
  const dates = { projectStartingDate: "2026-01-01", projectCompletionDate: "2026-01-31" };
  await projectBillingService.addProject({ ...sent, details: { ...sent.details, ...dates } });
  expect(db.updateEverywhere.mock.calls[0][2].create).toMatchObject({ nameOfWork: "New road", state: "Gujarat", projectDurationDays: 30 });

  db.findOtherWithNumber.mockResolvedValue({ id: "p2" });
  await expect(projectBillingService.addProject(sent)).rejects.toThrow("number");
  expect(db.create).toHaveBeenCalledTimes(1);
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
