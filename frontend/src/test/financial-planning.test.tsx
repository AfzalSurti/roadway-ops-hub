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
        requisitionForm: { clientName: "MoRTH Adilabad", amountOfWorkOrder: "8,25,00,000", workOrderValue: "" },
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
        salesPlans: [{ amounts: [8, 8, 8] }]
      }
    ] as any,
    2027
  );
  expect(row).toEqual({
    projectId: "p1",
    projectNumber: "GSAE2501R",
    clientName: "MoRTH Adilabad",
    projectCost: 82500000,
    uptoDateSale: 483,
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
    clientName: "MoRTH Adilabad",
    projectCost: 825,
    uptoDateSale: 483,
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
  expect(within(line).getByText("Billed 10")).toBeInTheDocument();
  for (let i = 0; i < 12; i++) {
    fireEvent.change(within(line).getAllByRole("spinbutton")[i], { target: { value: "8" } });
  }
  expect(within(line).getByText("96")).toBeInTheDocument();
  // Due: 825 - 483 - 96.
  expect(within(line).getByText("246")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /Save Plan \(1\)/ }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("p1", expect.any(Number), Array(12).fill(8)));
});
