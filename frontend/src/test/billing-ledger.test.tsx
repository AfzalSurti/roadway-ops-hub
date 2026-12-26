/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the pages read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { applyAutoCalc, billFormFromEntry, billFormToPayload, emptyBillForm } from "@/components/billing/BillFormFields";
import AccountsBillingLedger from "@/pages/accounts/Billing";
import AccountsRaBills from "@/pages/accounts/RaBills";
import { api } from "@/lib/api";

const entry = (data: Record<string, unknown>) =>
  ({
    id: "b1", date: "2025-11-25T12:00:00.000Z", raBillNo: "RA-01", billNo: "", month: "", isDetailed: false,
    basicAmountClaimed: 0, basicAmountPassed: 0, gstAmount: 0, totalAmount: 0, creditAmount: 0, creditGst: 0,
    creditTotal: 0, tds: 0, sdRetention: 0, gstDeduction: 0, amountToReceive: 0, chequeAmount: 0, amountHold: 0,
    gstReceived: 0, lines: [], ...data
  }) as any;

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(api, "getFinancialProjects").mockResolvedValue([{ id: "p1", projectNumber: "GSAE2501R", name: "Adilabad" }] as any);
  vi.spyOn(api, "getProjectFinancial").mockResolvedValue({ project: { id: "p1", projectNumber: "GSAE2501R", contractValue: 0 } } as any);
  vi.spyOn(api, "getBillingContract").mockResolvedValue(null as any);
});

const show = (ui: JSX.Element) =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={["/?project=p1"]}>{ui}</MemoryRouter>
    </QueryClientProvider>
  );

it("works out GST, TDS and the amount to receive again when the amount passed is changed", () => {
  // RA-01: claimed 45,97,008, TDS 4,37,810 = 10% of what was passed.
  const form = billFormFromEntry(entry({ basicAmountClaimed: 4597008, basicAmountPassed: 4378103, tds: 437810 }));
  expect(form.tdsPercent).toBe("10");

  const next = applyAutoCalc({ ...form, basicAmountPassed: "4000000", gstDeduction: "80000" }, "basicAmountPassed");
  expect(next.gstAmount).toBe("720000");
  expect(next.totalAmount).toBe("4720000");
  expect(next.tds).toBe("400000");
  expect(next.creditAmount).toBe("597008");
  expect(next.amountToReceive).toBe("4240000");
});

it("adds 1% cess of the total only when ticked, and takes it off the amount to receive", () => {
  const plain = applyAutoCalc({ ...emptyBillForm, basicAmountPassed: "1000" }, "basicAmountPassed");
  expect(plain.totalAmount).toBe("1180");
  expect(plain.cess).toBe("");
  expect(plain.amountToReceive).toBe("1180");
  expect(billFormToPayload(plain).cess).toBe(0);

  const withCess = applyAutoCalc({ ...plain, addCess: "yes" }, "addCess");
  expect(withCess.cess).toBe("11.8");
  expect(withCess.amountToReceive).toBe("1168.2");
  expect(billFormToPayload(withCess).cess).toBe(11.8);

  const removed = applyAutoCalc({ ...withCess, addCess: "" }, "addCess");
  expect(removed.cess).toBe("");
  expect(removed.amountToReceive).toBe("1180");
});

it("shows a dash in the 1% Cess column for a bill without cess", async () => {
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([
    entry({ id: "b1", raBillNo: "RA-01", totalAmount: 1180 }),
    entry({ id: "b2", raBillNo: "RA-02", totalAmount: 1180, cess: 11.8 })
  ]);
  show(<AccountsBillingLedger />);
  const first = (await screen.findByText("RA-01")).closest("tr")!;
  expect(screen.getByText("1% Cess")).toBeInTheDocument();
  expect(within(first).getByText("—", { selector: "td.tabular-nums" })).toBeInTheDocument();
  expect(within(screen.getByText("RA-02").closest("tr")!).getByText("11.8")).toBeInTheDocument();
});

it("leaves TDS as typed when no TDS % is given, as when importing", () => {
  const next = applyAutoCalc({ ...billFormFromEntry(entry({})), basicAmountClaimed: "1000", tds: "15" }, "basicAmountClaimed");
  expect(next.tds).toBe("15");
});

it("adds up every amount column in the TOTAL row and deletes a bill from its row", async () => {
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([
    entry({ id: "b1", raBillNo: "RA-01", basicAmountClaimed: 100, basicAmountPassed: 90, gstAmount: 16.2 }),
    entry({ id: "b2", raBillNo: "RA-02", basicAmountClaimed: 50, basicAmountPassed: 40, gstAmount: 7.2 })
  ]);
  const remove = vi.spyOn(api, "deleteProjectBillingEntry").mockResolvedValue({ deleted: true } as any);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  show(<AccountsBillingLedger />);

  const total = (await screen.findByText("TOTAL (2 bills)")).closest("tr")!;
  expect(within(total).getByText("150")).toBeInTheDocument();
  expect(within(total).getByText("130")).toBeInTheDocument();
  expect(within(total).getByText("23.4")).toBeInTheDocument();
  expect(screen.queryByText("Make RA Bill")).not.toBeInTheDocument();

  fireEvent.click(screen.getByLabelText("Delete RA-02"));
  await waitFor(() => expect(remove).toHaveBeenCalledWith("b2"));
});

it("lists only RA bills on the RA Bills page and lets only the latest be deleted", async () => {
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([
    entry({ id: "b1", raBillNo: "RA-01" }),
    entry({ id: "b2", raBillNo: "RA-09", isDetailed: true }),
    entry({ id: "b3", raBillNo: "RA-10", isDetailed: true })
  ]);
  show(<AccountsRaBills />);

  const latest = (await screen.findByText("RA-10")).closest("tr")!;
  expect(screen.queryByText("RA-01")).not.toBeInTheDocument();
  expect(within(screen.getByText("RA-09").closest("tr")!).getByRole("button", { name: /Delete/ })).toBeDisabled();
  expect(within(latest).getByRole("button", { name: /Delete/ })).toBeEnabled();
  expect(screen.getByRole("button", { name: /Make RA Bill/ })).toBeDisabled();
});

const columns = () => screen.getAllByRole("columnheader").map((th) => th.textContent);
const openProject = (projectNumber: string) =>
  vi.spyOn(api, "getProjectFinancial").mockResolvedValue({ project: { id: "p1", projectNumber, contractValue: 0 } } as any);

it("puts the credit note columns last, after the delete button, and adds them up", async () => {
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([
    entry({ id: "b1", raBillNo: "RA-01", creditAmount: 100, creditGst: 18, creditTotal: 118 }),
    entry({ id: "b2", raBillNo: "RA-02", creditAmount: 200, creditGst: 36, creditTotal: 236 })
  ]);
  show(<AccountsBillingLedger />);
  const total = (await screen.findByText("TOTAL (2 bills)")).closest("tr")!;
  expect(columns().slice(-5)).toEqual(["Status", "Delete", "Credit Amt", "GST on Credit", "Credit Total"]);
  expect([...total.querySelectorAll("td")].slice(-3).map((td) => td.textContent)).toEqual(["300", "54", "354"]);
  const cells = [...screen.getByText("RA-01").closest("tr")!.querySelectorAll("td")];
  expect(cells.slice(-3).map((td) => td.textContent)).toEqual(["100", "18", "118"]);
});

it.each([["GSPM2401W", true], ["GSTP2307R", true], ["GSAE2501R", false]])("shows 1%% cess for %s: %s", async (projectNumber, shown) => {
  openProject(projectNumber);
  vi.spyOn(api, "getProjectBillingEntries").mockResolvedValue([entry({ totalAmount: 1180 })]);
  show(<AccountsBillingLedger />);
  await screen.findByRole("heading", { name: new RegExp(projectNumber) });
  await screen.findByText("RA-01");
  expect(columns().includes("1% Cess")).toBe(shown);
  fireEvent.click(screen.getByRole("button", { name: "Add Bill" }));
  expect(Boolean(within(await screen.findByRole("dialog")).queryByText(/Add 1% Cess/))).toBe(shown);
});
