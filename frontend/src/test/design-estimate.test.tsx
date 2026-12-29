import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { designEstimateSchema, quotationSchema } from "../../../backend/src/validators/quotation.validator";
import { DesignEstimateDialog } from "@/components/quotation/DesignEstimateDialog";
import { QuotationFormDialog } from "@/components/quotation/QuotationFormDialog";
import { DD_TERMS, STANDARD_CONTACTS, STANDARD_TAXES } from "@/lib/quotation";
import { api } from "@/lib/api";
import { computeEstimate, defaultEstimateData, type DesignEstimateData, type DesignEstimateItem } from "@/lib/design-estimate";

afterEach(() => vi.restoreAllMocks());

/** The Kekri – Deoli project of the DDCS Quotation Excel: 53.1 km and its Schedule B & C quantities. */
function kekriDeoli(): DesignEstimateData {
  const data = defaultEstimateData();
  const qty: Record<string, Partial<{ count: number; boreholes: number }>> = {
    "VUP/LVUP": { count: 2, boreholes: 4 },
    "Pipe Culvert": { count: 15 },
    "Box Culvert": { count: 52 },
    "Major Bridge": { count: 4, boreholes: 38 },
    "Minor Bridge": { count: 10, boreholes: 10 }
  };
  const misc: Record<string, number> = {
    "Toll Plaza": 1,
    "Drain cum Footpath": 7.53,
    "Major Intersection": 9,
    "Minor Intersection": 14,
    "Truck Lay-byes": 4,
    "Bus Bay cum Bus Shelters": 14
  };
  return {
    ...data,
    structures: data.structures.map((s) => ({ ...s, ...qty[s.label] })),
    misc: data.misc.map((m) => ({ ...m, qty: misc[m.label] ?? 0 }))
  };
}

it("works out the fee exactly as the Excel does", () => {
  const f = computeEstimate(53.1, kekriDeoli());
  expect(f.perKm).toBe(3982500); // survey 13,27,500 + traffic 2,65,500 + geometric, drafting, furniture 7,96,500 each
  expect(f.lumpSum).toBe(200000);
  expect(f.geotech).toBe(3030000); // boreholes × depth × 3,000 per Rm
  expect(f.structures).toBe(2735000);
  expect(f.misc).toBe(475950);
  expect(f.designCharges).toBe(10423450);
  expect(f.ratePerKmWithAdditional).toBe(215928.9); // ROUNDUP(1,96,298.49) × 1.1
  expect(f.amount).toBe(11465824.59);
  // Without a length the additional expenses go on the total.
  expect(computeEstimate(0, { ...defaultEstimateData(), perKm: [] }).amount).toBe(220000);
});

it("checks an estimate before it is saved", () => {
  const ok = { nameOfWork: "Kekri – Deoli", partyName: "", partyAddress: "", department: "", state: "", lengthKm: 53.1, data: kekriDeoli(), estimatedAmount: 1, quotedFee: 1 };
  expect(designEstimateSchema.safeParse(ok).success).toBe(true);
  expect(designEstimateSchema.safeParse({ ...ok, nameOfWork: " " }).success).toBe(false);
  expect(designEstimateSchema.safeParse({ ...ok, data: { ...ok.data, boreRate: -1 } }).success).toBe(false);
});

it("saves the project details and rates, and quotes the estimate until a fee is typed", async () => {
  const saved = { id: "d1", quotationId: null, quotation: null, createdAt: "", updatedAt: "" };
  const save = vi.spyOn(api, "saveDesignEstimate").mockImplementation(async (_id, payload) => ({ ...payload, ...saved }) as DesignEstimateItem);
  const onMakeQuotation = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <DesignEstimateDialog estimate={null} onClose={() => undefined} onMakeQuotation={onMakeQuotation} />
    </QueryClientProvider>
  );

  fireEvent.change(screen.getByLabelText("Name of Work"), { target: { value: "Kekri – Deoli" } });
  fireEvent.change(screen.getByLabelText("Project Length (km)"), { target: { value: "10" } });
  fireEvent.change(screen.getByLabelText("Major Bridge nos"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: /2\. Estimate & Rates/ }));
  // Change a rate: survey at 30,000 per km.
  fireEvent.change(screen.getByLabelText("Survey rate per km"), { target: { value: "30000" } });
  fireEvent.click(screen.getByRole("button", { name: /Save & Make Quotation/ }));

  await waitFor(() => expect(save).toHaveBeenCalled());
  const payload = save.mock.calls[0][1];
  // (30,000 + 5,000 + 15,000 × 3) × 10 km + 2,00,000 + 2 × 3,50,000 = 17,00,000; ÷ 10 = 1,70,000 per km × 1.1 × 10.
  expect(payload.estimatedAmount).toBe(1870000);
  expect(payload.quotedFee).toBe(1870000);
  expect(payload.data.perKm[0]).toEqual({ label: "Survey", rate: 30000 });
  await waitFor(() => expect(onMakeQuotation).toHaveBeenCalledWith(expect.objectContaining({ id: "d1", quotedFee: 1870000 })));
});

it("makes the quotation with the estimate's fee and all the standard terms, ready to change", async () => {
  vi.spyOn(api, "getQuotationTenderBids").mockResolvedValue([]);
  vi.spyOn(api, "getNextQuotationNumber").mockResolvedValue({ number: "GDR/P/DD/2026-27/10" } as Awaited<ReturnType<typeof api.getNextQuotationNumber>>);
  vi.spyOn(api, "getQuotationFormats").mockResolvedValue([]);
  const save = vi.spyOn(api, "saveQuotation").mockResolvedValue({} as Awaited<ReturnType<typeof api.saveQuotation>>);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuotationFormDialog
        direction="OUTGOING"
        quotation={null}
        onClose={() => {}}
        lockedCategory="DD"
        initial={{ workCategory: "DD", nameOfWork: "Kekri to Deoli", partyName: "Heera Ram Godara", fees: [{ description: "", amount: 11200000 }], designEstimateId: "e1" }}
      />
    </QueryClientProvider>
  );

  // The terms show at once, filled from the DDCS quotation.
  expect(screen.getByText(/The amount is the fee of the Detailed Design estimate/)).toBeInTheDocument();
  expect(screen.getByRole("textbox", { name: "Taxes" })).toHaveValue(STANDARD_TAXES.join("\n"));
  expect((screen.getByRole("textbox", { name: "Note (printed under the fees)" }) as HTMLTextAreaElement).value).toMatch(/Performance Bonus/);
  expect((screen.getByRole("textbox", { name: "Inclusion" }) as HTMLTextAreaElement).value).toMatch(/Proof and Safety/);
  expect(screen.getByText("Stages add up to the full amount")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Taxes" }), { target: { value: "GST @ 18% extra." } });

  await waitFor(() => expect(screen.getByRole("textbox", { name: "Quotation No." })).toHaveValue("GDR/P/DD/2026-27/10"));
  fireEvent.click(screen.getByRole("button", { name: /Save Quotation/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const payload = save.mock.calls[0][1];
  expect(payload).toMatchObject({ designEstimateId: "e1", fees: [{ amount: 11200000 }] });
  expect(payload.terms).toMatchObject({ taxes: ["GST @ 18% extra."], notes: DD_TERMS.notes, contacts: STANDARD_CONTACTS });
  expect(payload.terms.payment.map((s) => s.value)).toEqual([20, 15, 15, 10, 10, 20, 5, 5]);
  expect(quotationSchema.safeParse(payload).success).toBe(true);
});
