import fs from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { quotationSchema } from "../../../backend/src/validators/quotation.validator";
import { QuotationFormDialog } from "@/components/quotation/QuotationFormDialog";
import { api } from "@/lib/api";
import type { QuotationItem } from "@/lib/domain";
import { emptyQuotation, FH_TERMS, toggleFieldTest } from "@/lib/quotation";
import { buildQuotationPdf } from "@/lib/quotation-pdf";

afterEach(() => vi.restoreAllMocks());

it("adds a ticked test's row and its own inclusion and exclusion lines, and takes them away again", () => {
  const start = emptyQuotation("OUTGOING", "FH");
  expect(start.fees.map((f) => f.test)).toEqual(["MOB"]);
  expect(start.terms.payment.map((s) => s.value)).toEqual([50, 30, 20]);

  let q = toggleFieldTest(start, "BLT", true);
  q = toggleFieldTest(q, "FWD", true);
  q = toggleFieldTest(q, "RH", true);
  q = toggleFieldTest(q, "UPV", true);
  // In the order of the list, whatever order they were ticked in.
  expect(q.fees.map((f) => f.test)).toEqual(["MOB", "FWD", "BLT", "RH", "UPV"]);
  expect(q.fees[1]).toMatchObject({ qty: 1, unit: "Point", rate: 1800, amount: 1800 });
  expect(q.terms.inclusions).toEqual(expect.arrayContaining(["Falling Weight Deflectometer.", "Rebound Hammer."]));
  expect(q.terms.exclusions.filter((line) => line.startsWith("Preparation of proper scaffolding"))).toHaveLength(1);

  q = toggleFieldTest(q, "RH", false);
  expect(q.terms.inclusions).not.toContain("Rebound Hammer.");
  // UPV still needs the scaffolding.
  expect(q.terms.exclusions.some((line) => line.startsWith("Preparation of proper scaffolding"))).toBe(true);
  q = toggleFieldTest(toggleFieldTest(q, "UPV", false), "BLT", false);
  expect(q.terms.exclusions.some((line) => /scaffolding|Kentledge/.test(line))).toBe(false);
  expect(q.terms.exclusions).toEqual([...FH_TERMS.exclusions, "Existing crust thickness km wise should be provided by client.", "One survey vehicle should be provided during FWD test."]);
});

it("quotes the ticked tests with their qty and rate on the Field Highway Testing login", async () => {
  vi.spyOn(api, "getQuotationTenderBids").mockResolvedValue([]);
  vi.spyOn(api, "getNextQuotationNumber").mockResolvedValue({ number: "GDR/P/FH/26-27/01" } as Awaited<ReturnType<typeof api.getNextQuotationNumber>>);
  vi.spyOn(api, "getQuotationFormats").mockResolvedValue([]);
  const save = vi.spyOn(api, "saveQuotation").mockResolvedValue({} as Awaited<ReturnType<typeof api.saveQuotation>>);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <QuotationFormDialog direction="OUTGOING" quotation={null} onClose={() => {}} lockedCategory="FH" />
    </QueryClientProvider>
  );

  fireEvent.change(screen.getByRole("textbox", { name: "Name of Work" }), { target: { value: "Rigid pavement roads, PCC Notified Area Ranoli" } });
  fireEvent.change(screen.getByRole("textbox", { name: "Client Name" }), { target: { value: "Chief Officer, PCC Notified Area" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /Axle Load Survey/ }));
  fireEvent.change(screen.getByLabelText("Qty 2"), { target: { value: "3" } });
  expect(screen.getByLabelText("Amount ₹ (before GST)")).toHaveValue("3,70,000");

  await waitFor(() => expect(screen.getByRole("textbox", { name: "Quotation No." })).toHaveValue("GDR/P/FH/26-27/01"));
  fireEvent.click(screen.getByRole("button", { name: /Save Quotation/ }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const payload = save.mock.calls[0][1];
  expect(payload.workCategory).toBe("FH");
  expect(payload.fees).toMatchObject([
    { test: "MOB", qty: 1, rate: 100000, amount: 100000 },
    { test: "AXLE", qty: 3, unit: "Location", rate: 90000, amount: 270000 }
  ]);
  expect(payload.terms.inclusions).toContain("Axle load pads for Axle Load Survey.");
  expect(payload.terms.paymentNotes).toEqual(FH_TERMS.paymentNotes);
  expect(quotationSchema.safeParse(payload).success).toBe(true);
});

it("prints the tests with qty, unit and rate, and the FH payment lines", () => {
  const image = (name: string) => new Uint8Array(fs.readFileSync(path.resolve(__dirname, "../assets", name)));
  const { fees, terms } = toggleFieldTest(emptyQuotation("OUTGOING", "FH"), "PCS", true);
  const q: QuotationItem = {
    ...emptyQuotation("OUTGOING", "FH"),
    id: "f1",
    quotationNo: "GDR/P/FH/26-27/01",
    nameOfWork: "Ranoli roads",
    partyName: "PCC Notified Area",
    fees: fees.map((f) => (f.test === "PCS" ? { ...f, qty: 10.65, amount: 319500 } : f)),
    terms,
    amount: 419500,
    workOrder: null
  };
  const text = buildQuotationPdf(q, { name: image("gdr-letterhead-name.jpg"), footer: image("gdr-letterhead-footer.jpg") }).output();
  for (const expected of ["Qty", "Unit", "10.65", "3,19,500", "4,19,500", "Visual Pavement Condition Survey", "MSMED", "We agree to the rates mentioned above", "NABL 17025"]) {
    expect(text).toContain(expected);
  }
});
