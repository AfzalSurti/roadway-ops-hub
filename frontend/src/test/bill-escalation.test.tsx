/* eslint-disable @typescript-eslint/no-explicit-any -- only the fields the dialog reads */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { DetailedBillDialog } from "@/components/billing/DetailedBillDialog";
import { api } from "@/lib/api";

const contract = {
  type: "HEAD_WISE", gstMode: "CGST_SGST", percentage: 0, openingAmount: 0, tdsPercent: 10,
  items: [{ id: "i0", head: "KEY_STAFF", description: "Team Leader", name: "", rate: 1000, contractQty: 100, openingQty: 0 }]
} as any;
const last = {
  id: "b1", isDetailed: true, sortOrder: 1, basicAmountClaimed: 11000, gstMode: "CGST_SGST",
  escalationPercent: 10, escalationPrevious: 500, escalationNote: "Escalation as per Cl. 6.2",
  lines: [{ itemId: "i0", name: "", qty: 10, amount: 10000 }]
} as any;

it("starts from the last bill's escalation and sends the chosen rate, till-last amount and GST", async () => {
  const create = vi.spyOn(api, "createDetailedBill").mockResolvedValue({} as any);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DetailedBillDialog open onOpenChange={() => {}} projectId="p1" contract={contract} entries={[last]} editing={null} onSaved={async () => {}} />
    </QueryClientProvider>
  );
  const till = screen.getByLabelText(/Escalation till last invoice/);
  expect(till).toHaveValue(1500);
  expect(screen.getByLabelText(/Escalation on this invoice/)).toHaveValue("10");

  fireEvent.change(screen.getByLabelText("This bill, Team Leader"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText(/Escalation on this invoice/), { target: { value: "15" } });
  fireEvent.change(till, { target: { value: "1600" } });
  fireEvent.change(screen.getByLabelText("GST on this bill"), { target: { value: "IGST" } });
  expect(screen.getByText("IGST @ 18%").nextSibling).toHaveTextContent("414");
  expect(screen.getByRole("row", { name: "Grand Total 11,600 2,300 13,900" })).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Save Bill" }));
  await waitFor(() => expect(create).toHaveBeenCalled());
  expect(create.mock.calls[0][1]).toMatchObject({
    gstMode: "IGST", escalationPercent: 15, escalationPrevious: 1600, escalationNote: "Escalation as per Cl. 6.2",
    lines: [{ itemId: "i0", qty: 2 }]
  });
});
