/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the plan reads */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { buildSalesPlanRows } from "../../../backend/src/services/sales-plan.service";
import { salesPlanSchema } from "../../../backend/src/validators/sales-plan.validator";
import FinancialPlanning from "@/pages/accounts/FinancialPlanning";
import { api } from "@/lib/api";

vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));

const MONTH_NAMES = ["Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec", "Jan", "Feb", "Mar"];

const bill = (date: string | null, basicAmountClaimed: number, basicAmountPassed = 0) => ({
  date: date ? new Date(`${date}T12:00:00.000Z`) : null,
  basicAmountClaimed,
  basicAmountPassed
});

it("takes the sale up to date and each month's billing from the bills' passed amount, by bill date", () => {
  const [row] = buildSalesPlanRows(
    [
      {
        id: "p1",
        projectNumber: "GSAE2501R",
        name: "MoRTH Adilabad Road",
        requisitionForm: { clientName: "MoRTH Adilabad", amountOfWorkOrder: "8,25,00,000", workOrderValue: "", excessAmount: 0 },
        billingEntries: [
          bill("2025-11-25", 350, 300),
          bill("2027-03-31", 183, 183),
          bill(null, 0),
          // Claimed but not passed yet: no sale until the client passes it.
          bill("2027-03-15", 500),
          bill("2027-04-01", 8, 8),
          bill("2027-04-30", 4, 2),
          bill("2028-03-31", 5, 5),
          bill("2028-04-01", 999, 999)
        ],
        salesPlans: [{ amounts: [8, 8, 8], uptoDateSale: null }]
      }
    ] as any,
    2027
  );
  expect(row).toEqual({
    projectId: "p1",
    projectNumber: "GSAE2501R",
    projectName: "MoRTH Adilabad Road",
    clientName: "MoRTH Adilabad",
    projectCost: 82500000,
    excessAmount: 0,
    uptoDateSale: 483,
    uptoDateSaleFromBills: 483,
    billed: [10, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5],
    planned: [8, 8, 8, 0, 0, 0, 0, 0, 0, 0, 0, 0]
  });
});

it("needs a plan for all 12 months", () => {
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(8) }).success).toBe(true);
  expect(salesPlanSchema.safeParse({ amounts: Array(11).fill(8) }).success).toBe(false);
  expect(salesPlanSchema.safeParse({ amounts: [...Array(11).fill(8), -1] }).success).toBe(false);
});

it("works out the year's total and what is due as the months are typed, and saves them", async () => {
  const row = {
    projectId: "p1",
    projectNumber: "GSAE2501R",
    projectName: "MoRTH Adilabad Road",
    clientName: "MoRTH Adilabad",
    projectCost: 825,
    excessAmount: 0,
    uptoDateSale: 483,
    uptoDateSaleFromBills: 483,
    billed: [10, ...Array(11).fill(0)],
    planned: Array(12).fill(0)
  };
  vi.spyOn(api, "getSalesPlan").mockResolvedValue([row]);
  const save = vi.spyOn(api, "saveSalesPlan").mockResolvedValue({ amounts: [] });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FinancialPlanning />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const line = (await screen.findByText("GSAE2501R")).closest("tr")!;
  expect(within(line).queryByText("Billed 10")).not.toBeInTheDocument();
  for (let i = 0; i < 12; i++) {
    fireEvent.change(within(line).getByLabelText(`${MONTH_NAMES[i]} plan, GSAE2501R`), { target: { value: "8" } });
  }
  expect(within(line).getByText("96")).toBeInTheDocument();
  // Due: 825 - 483 - 96.
  expect(within(line).getByText("246")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Save Plan \(1\)/ }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("p1", expect.any(Number), Array(12).fill(8), {}));
});

const planRow = {
  projectId: "p1",
  projectNumber: "GSAE2501R",
  projectName: "MoRTH Adilabad Road",
  clientName: "",
  projectCost: 825,
  excessAmount: 0,
  uptoDateSale: 483,
  uptoDateSaleFromBills: 483,
  billed: [10, ...Array(11).fill(0)],
  planned: [5, ...Array(11).fill(0)]
};

function renderPlan() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <FinancialPlanning />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

it("edits a project's client, cost and months together from its Edit button", async () => {
  vi.spyOn(api, "getSalesPlan").mockResolvedValue([planRow]);
  const save = vi.spyOn(api, "saveSalesPlan").mockResolvedValue({ amounts: [] });
  renderPlan();
  fireEvent.click(await screen.findByRole("button", { name: "Edit GSAE2501R" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Client Name"), { target: { value: "  MoRTH Adilabad " } });
  fireEvent.change(within(dialog).getByLabelText("Initial Project Cost"), { target: { value: "900" } });
  fireEvent.change(within(dialog).getAllByRole("spinbutton")[4], { target: { value: "7" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(save).toHaveBeenCalledWith("p1", expect.any(Number), [5, 7, ...Array(10).fill(0)], {
      clientName: "MoRTH Adilabad",
      projectCost: 900,
      excessAmount: 0
    })
  );
});

it("opens all of a project's details and bills when it is clicked", async () => {
  vi.spyOn(api, "getSalesPlan").mockResolvedValue([planRow]);
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([
    { id: "b1", date: "2026-05-10", raBillNo: "RA-01", billNo: "7", basicAmountClaimed: 10, basicAmountPassed: 10, totalAmount: 11.8, tds: 0.2, cess: 0, amountToReceive: 11.6, chequeAmount: 11.6, amountHold: 0 } as any
  ]);
  renderPlan();
  fireEvent.click(await screen.findByText("GSAE2501R"));
  const panel = await screen.findByRole("dialog");
  expect(within(panel).getByText("GSAE2501R — MoRTH Adilabad Road")).toBeInTheDocument();
  expect(within(panel).getByText("Month by month")).toBeInTheDocument();
  expect(await within(panel).findByText("RA-01")).toBeInTheDocument();
  expect(within(panel).getByText("Bills (1)")).toBeInTheDocument();
});

it("keeps the client and cost on the plan's save only when they are sent", () => {
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(0), clientName: "NHAI", projectCost: 900 }).success).toBe(true);
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(0), projectCost: -1 }).success).toBe(false);
});

it("uses a sale up to date typed in for the year in place of the bills'", () => {
  const [row] = buildSalesPlanRows(
    [
      {
        id: "p1",
        projectNumber: "GSAE2501R",
        name: "Adilabad",
        requisitionForm: { clientName: "", amountOfWorkOrder: "1000", workOrderValue: "" },
        billingEntries: [bill("2025-11-25", 300, 300)],
        salesPlans: [{ amounts: [], uptoDateSale: 450 }]
      }
    ] as any,
    2027
  );
  expect(row.uptoDateSale).toBe(450);
  expect(row.uptoDateSaleFromBills).toBe(300);
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(0), uptoDateSale: null }).success).toBe(true);
});

it("types the project cost and sale up to date in the table, works out Due, and saves only what changed", async () => {
  vi.spyOn(api, "getSalesPlan").mockResolvedValue([
    { ...planRow, projectId: "p1", projectNumber: "GSAE2501R" },
    { ...planRow, projectId: "p2", projectNumber: "GSAE2502R", uptoDateSale: 600 }
  ]);
  const save = vi.spyOn(api, "saveSalesPlan").mockResolvedValue({ amounts: [] });
  save.mockClear();
  renderPlan();
  const line = (await screen.findByText("GSAE2501R")).closest("tr")!;
  fireEvent.change(within(line).getByLabelText("Project cost, GSAE2501R"), { target: { value: "1000" } });
  fireEvent.change(within(line).getByLabelText("Upto date sale, GSAE2501R"), { target: { value: "500" } });
  // Due: 1000 - 500 - 5 planned.
  expect(within(line).getByText("495")).toBeInTheDocument();

  // p2's sale up to date was typed before (600, the bills say 483): clearing it goes back to the bills.
  const other = screen.getByText("GSAE2502R").closest("tr")!;
  fireEvent.change(within(other).getByLabelText("Upto date sale, GSAE2502R"), { target: { value: "" } });
  expect(within(other).getByText("337")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Save Plan \(2\)/ }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
  expect(save).toHaveBeenCalledWith("p1", expect.any(Number), planRow.planned, { projectCost: 1000, uptoDateSale: 500 });
  expect(save).toHaveBeenCalledWith("p2", expect.any(Number), planRow.planned, { uptoDateSale: null });
});

it("adds the excess amount to the project cost, marks a negative Due as EOT, and counts it as 0 in the total", async () => {
  vi.spyOn(api, "getSalesPlan").mockResolvedValue([
    { ...planRow, projectId: "p1", projectNumber: "GSAE2501R" },
    // Cost 400 - sale 483 - 5 planned = -88: EOT.
    { ...planRow, projectId: "p2", projectNumber: "GSAE2502R", projectCost: 400 }
  ]);
  const save = vi.spyOn(api, "saveSalesPlan").mockResolvedValue({ amounts: [] });
  save.mockClear();
  renderPlan();
  const other = (await screen.findByText("GSAE2502R")).closest("tr")!;
  expect(within(other).getByText("-88")).toBeInTheDocument();
  expect(within(other).getByText("EOT")).toBeInTheDocument();
  expect(screen.getByText(/Negative Due = EOT/)).toBeInTheDocument();
  // The TOTAL row's Due takes only p1's 337; p2's -88 counts as 0.
  const footer = screen.getByText(/TOTAL \(2 projects\)/).closest("tr")!;
  expect(within(footer).getByText("337")).toBeInTheDocument();

  fireEvent.change(within(other).getByLabelText("Excess amount, GSAE2502R"), { target: { value: "88" } });
  // Total Project Cost 400 + 88; Due 0, no longer EOT.
  expect(within(other).getByText("488")).toBeInTheDocument();
  expect(within(other).queryByText("EOT")).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: /Save Plan \(1\)/ }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("p2", expect.any(Number), planRow.planned, { excessAmount: 88 }));
});

it("counts a paid bill that has no passed amount with its claim, without GST", () => {
  const old = { ...bill("2026-01-01", 0), gstAmount: 18, totalAmount: 118 };
  const [row] = buildSalesPlanRows(
    [
      {
        id: "p1", projectNumber: "1", name: "Road", salesPlans: [],
        requisitionForm: { clientName: "", amountOfWorkOrder: "1000", workOrderValue: "", excessAmount: 0 },
        billingEntries: [{ ...old, chequeAmount: 110 }, { ...old, chequeAmount: 0 }, { ...bill("2026-04-02", 40), chequeAmount: 40 }]
      }
    ] as any,
    2026
  );
  expect(row.uptoDateSale).toBe(100);
  expect(row.billed[0]).toBe(40);
});

it("shows a project entered twice only once: the copy with the bills", () => {
  const copy = (id: string, projectNumber: string, billingEntries: unknown[]) => ({
    id, projectNumber, name: id, billingEntries, salesPlans: [],
    requisitionForm: { clientName: "", amountOfWorkOrder: "1000", workOrderValue: "", excessAmount: 0 }
  });
  const rows = buildSalesPlanRows(
    [copy("old", "GSAE2405R", []), copy("billed", "gsae2405r", [bill("2026-04-01", 5)]), copy("a", "GSIE2604R", []), copy("b", "GSIE2604R", [])] as any,
    2026
  );
  expect(rows.map((row) => row.projectId)).toEqual(["billed", "a", "b"]);
});

it("keeps the excess amount on the requisition form and sends it with the row", () => {
  const [row] = buildSalesPlanRows(
    [
      {
        id: "p1",
        projectNumber: "GSAE2501R",
        name: "Adilabad",
        requisitionForm: { clientName: "", amountOfWorkOrder: "1000", workOrderValue: "", excessAmount: 250.456 },
        billingEntries: [],
        salesPlans: []
      }
    ] as any,
    2027
  );
  expect(row.excessAmount).toBe(250.46);
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(0), excessAmount: 250 }).success).toBe(true);
  expect(salesPlanSchema.safeParse({ amounts: Array(12).fill(0), excessAmount: -1 }).success).toBe(false);
});
