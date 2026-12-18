import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { BillSetupDialog } from "@/components/billing/BillSetupDialog";
import type { BillingContract, ProjectBillingEntry } from "@/lib/domain";

const saveBillingContract = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock("@/lib/api", () => ({ api: { saveBillingContract } }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

const contract: BillingContract = { type: "PERCENTAGE", typeName: "", gstMode: "IGST", percentage: 0.414, openingAmount: 0, tdsPercent: 0, items: [] };
// One bill is already made from this setup.
const entries = [{ isDetailed: true, lines: [] }] as unknown as ProjectBillingEntry[];
const show = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <BillSetupDialog open onOpenChange={() => {}} projectId="p1" contract={contract} entries={entries} />
    </QueryClientProvider>
  );

beforeEach(() => saveBillingContract.mockClear());

it("names a new bill type even after bills are made, keeping how it is worked out", async () => {
  show();
  const billType = screen.getByRole("combobox", { name: "Bill type" });
  expect(billType).toBeEnabled();
  expect(screen.getByRole("option", { name: /like RA-02/ })).toBeDisabled();

  fireEvent.change(billType, { target: { value: "OTHER" } });
  expect(screen.getByRole("combobox", { name: "Worked out as" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Save Setup" }));
  await waitFor(() => expect(toastError).toHaveBeenCalledWith("Type a name for the new bill type"));
  expect(saveBillingContract).not.toHaveBeenCalled();

  fireEvent.change(screen.getByRole("textbox", { name: "Name of the new bill type" }), { target: { value: "ITF Fee Bill" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Setup" }));
  await waitFor(() =>
    expect(saveBillingContract).toHaveBeenCalledWith("p1", expect.objectContaining({ type: "PERCENTAGE", typeName: "ITF Fee Bill", percentage: 0.414 }))
  );
});
