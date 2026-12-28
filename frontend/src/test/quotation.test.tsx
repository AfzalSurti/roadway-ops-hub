import fs from "node:fs";
import path from "node:path";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { quotationRepository } from "../../../backend/src/repositories/quotation.repository";
import { projectRepository } from "../../../backend/src/repositories/project.repository";
import { userRepository } from "../../../backend/src/repositories/user.repository";
import { notificationService } from "../../../backend/src/services/notification.service";
import { quotationService } from "../../../backend/src/services/quotation.service";
import { nextNumber, numberSeries } from "../../../backend/src/utils/quotation";
import { quotationSchema, quotationWorkOrderSchema } from "../../../backend/src/validators/quotation.validator";
import QuotationDashboard from "@/pages/quotation/Dashboard";
import { api } from "@/lib/api";
import type { QuotationItem } from "@/lib/domain";
import { QUOTATION_SAMPLES } from "@/lib/quotation-samples";
import { DD_TERMS, emptyQuotation, paymentGap, workOrderDraft } from "@/lib/quotation";
import { buildQuotationPdf, buildVendorWorkOrderPdf } from "@/lib/quotation-pdf";

vi.mock("../../../backend/src/prisma/client", () => ({ prisma: {} }));
vi.mock("../../../backend/src/config/logger", () => ({ logger: { error: vi.fn() } }));

const tuljapur: QuotationItem = {
  ...emptyQuotation("OUTGOING"),
  id: "q1",
  quotationNo: "GDR/P/DD/26-27/12",
  quotationDate: "2026-07-03",
  nameOfWork: "Construction of a Vehicular Underpass (VUP) at Ashiv village at km 33.811 on the Tuljapur-Ausa section of NH-361",
  partyName: "Shri Satyasai Baba Infra Ventures Private Limited",
  partyAddress: "Plot No. 237/1, Mane Chambers, Latur",
  partyPincode: "413512",
  partyGstNumber: "27ABDCS9747B1Z5",
  state: "Maharashtra",
  fees: [{ description: "Detailed Design", amount: 1500000 }],
  amount: 1500000,
  workOrder: null
};
const order = { ...workOrderDraft(tuljapur), id: "w1", orderNo: "WO/1", orderDate: "2026-09-03", amount: 1350000 };
const vendorQuotation: QuotationItem = {
  ...tuljapur,
  id: "v1",
  direction: "INCOMING",
  quotationNo: "V-77",
  partyName: "Test Survey Agency",
  terms: { ...DD_TERMS, validity: [] },
  workOrder: { ...order, orderNo: "GDR/WO/DD/26-27/01" }
};

/** As the database gives it: with real dates. */
const record = (q: QuotationItem) =>
  ({
    ...q,
    quotationDate: new Date(q.quotationDate),
    workOrder: q.workOrder && { linkedProjectId: null, ...q.workOrder, orderDate: new Date(q.workOrder.orderDate) }
  }) as never;

const image = (name: string) => new Uint8Array(fs.readFileSync(path.resolve(__dirname, "../assets", name)));
const letterhead = { name: image("gdr-letterhead-name.jpg"), footer: image("gdr-letterhead-footer.jpg") };
const pdfText = (doc: { output: () => string }) => doc.output();

function show(readOnly = false) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>
        <QuotationDashboard readOnly={readOnly} />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

beforeEach(() => {
  vi.spyOn(api, "getQuotationTenderBids").mockResolvedValue([]);
  vi.spyOn(api, "getNextQuotationNumber").mockResolvedValue({ number: "GDR/P/DD/26-27/38" });
});
afterEach(() => vi.restoreAllMocks());

it("gives the number after the highest in the April to March series", () => {
  expect(numberSeries("GDR/P", "DD", new Date("2027-03-31"))).toBe("GDR/P/DD/26-27/");
  expect(numberSeries("GDR/P", "DD", new Date("2027-04-01"))).toBe("GDR/P/DD/27-28/");
  const series = "GDR/P/DD/26-27/";
  expect(nextNumber(series, [])).toBe(`${series}01`);
  expect(nextNumber(series, [`${series}37`, `${series}12`, `${series}29 R1`, "GDR/P/IB/26-27/90"])).toBe(`${series}38`);
});

it("checks that the payment stages, in % or lump sum, cover the amount", () => {
  expect(paymentGap(DD_TERMS.payment, 1500000)).toBe(0);
  // Sagar-Damoh LOI: stages only for Part A, half of the 1 crore.
  expect(paymentGap([{ description: "Part A", unit: "LS", value: 5000000 }], 10000000)).toBe(5000000);
  expect(paymentGap([{ description: "a", unit: "PERCENT", value: 60 }, { description: "b", unit: "LS", value: 500 }], 1000)).toBe(-100);
});

it("accepts what the form sends and refuses an empty amount or name", () => {
  const { id: _id, amount: _amount, workOrder: _workOrder, ...payload } = tuljapur;
  expect(quotationSchema.safeParse(payload).success).toBe(true);
  expect(quotationSchema.safeParse({ ...payload, partyName: " " }).success).toBe(false);
  expect(quotationWorkOrderSchema.safeParse(order).success).toBe(true);
  expect(quotationWorkOrderSchema.safeParse({ ...order, amount: 0 }).success).toBe(false);
});

it("sends the final work order figures, not the quoted ones, to Admin", async () => {
  vi.spyOn(quotationRepository, "findById").mockResolvedValue(record({ ...tuljapur, workOrder: order }));
  vi.spyOn(projectRepository, "findByNameCaseInsensitive").mockResolvedValue(null);
  vi.spyOn(userRepository, "findIdsByRoles").mockResolvedValue(["admin"]);
  const notify = vi.spyOn(notificationService, "notifyUsers").mockRejectedValue(new Error("down"));
  const create = vi.spyOn(quotationRepository, "createProject").mockResolvedValue({ id: "p1" } as never);
  // A failed notification does not undo or hide the project.
  await quotationService.sendToAdmin("q1");
  expect(notify).toHaveBeenCalled();
  const data = create.mock.calls[0][0];
  expect(data).toMatchObject({ name: tuljapur.nameOfWork, woAmount: "1350000.00", woGstAmount: "243000.00", woTotalAmount: "1593000.00" });
  expect(data.projectNumber).toBeUndefined();
  expect(data.requisitionForm?.create).toMatchObject({
    clientName: tuljapur.partyName,
    workOrderNumber: "WO/1",
    amountOfWorkOrder: "1350000.00",
    panTanNumber: "ABDCS9747B",
    pincode: "413512"
  });
});

it("never makes a project from a vendor's quotation, twice, or without a work order", async () => {
  const create = vi.spyOn(quotationRepository, "createProject");
  const find = vi.spyOn(quotationRepository, "findById");
  for (const q of [vendorQuotation, tuljapur, { ...tuljapur, workOrder: { ...order, linkedProjectId: "p1" } }]) {
    find.mockResolvedValue(record(q));
    await expect(quotationService.sendToAdmin(q.id)).rejects.toThrow();
  }
  expect(create).not.toHaveBeenCalled();
});

it("passes a changed work order on to the project, and leaves the project alone otherwise", async () => {
  vi.spyOn(quotationRepository, "findById").mockResolvedValue(record({ ...tuljapur, workOrder: { ...order, linkedProjectId: "p1" } }));
  const save = vi.spyOn(quotationRepository, "saveWorkOrder").mockResolvedValue({} as never);
  const input = quotationWorkOrderSchema.parse(order);
  await quotationService.saveWorkOrder("q1", { ...input, remarks: "only a note" });
  expect(save.mock.calls[0][2]).toBeUndefined();
  await quotationService.saveWorkOrder("q1", { ...input, amount: 1400000 });
  expect(save.mock.calls[1][2]).toMatchObject({ id: "p1", data: { woAmount: "1400000.00" }, form: { totalAmount: "1652000.00" } });
});

it("prints the quotation and the vendor's work order letter", () => {
  const quotation = pdfText(buildQuotationPdf(tuljapur, letterhead));
  expect(quotation).toContain("Qtn No.: GDR/P/DD/26-27/12");
  expect(quotation).toContain("20% of contract value as advance along with P.O.");
  const letter = pdfText(buildVendorWorkOrderPdf(vendorQuotation, letterhead));
  expect(letter).toContain("No.: GDR/WO/DD/26-27/01");
  expect(letter).toContain("M/s Test Survey Agency");
  expect(letter).toContain("Your Quotation No. V-77 dated 03.07.2026");
  // The negotiated amount, with 20% of it as the first stage.
  expect(letter).toContain("13,50,000");
  expect(letter).toContain("Rs. 2,70,000");
  expect(letter).not.toContain("15,00,000");
});

it("makes a new quotation with the next number and the Detailed Design format", async () => {
  vi.spyOn(api, "getQuotations").mockResolvedValue([]);
  const save = vi.spyOn(api, "saveQuotation").mockResolvedValue(tuljapur);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "New Quotation" }));
  const dialog = await screen.findByRole("dialog");
  await within(dialog).findByDisplayValue("GDR/P/DD/26-27/38");
  fireEvent.change(within(dialog).getByLabelText("Name of Work"), { target: { value: "ROB at Ch. 1+220" } });
  fireEvent.change(within(dialog).getByLabelText("Client Name"), { target: { value: "Nithin Sai Constructions" } });
  // Forgotten: said in red under the box, and nothing is saved.
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Quotation" }));
  expect(within(dialog).getByRole("alert")).toHaveTextContent("Enter the amount");
  expect(save).not.toHaveBeenCalled();
  // Typed with commas, as people write it.
  fireEvent.change(within(dialog).getByLabelText("Amount ₹ (before GST)"), { target: { value: "25,00,000" } });
  fireEvent.click(within(dialog).getByRole("button", { name: /More details/ }));
  expect(within(dialog).getByText("Stages add up to the full amount")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Quotation" }));
  await waitFor(() => expect(save).toHaveBeenCalled());
  const [id, payload] = save.mock.calls[0];
  expect(id).toBeNull();
  expect(payload.fees).toEqual([{ description: 'Detailed Design Consultancy Services for "ROB at Ch. 1+220"', amount: 2500000 }]);
  expect(quotationSchema.safeParse(payload).success).toBe(true);
});

it("records the client's work order, then offers Send to Admin", async () => {
  const list = vi.spyOn(api, "getQuotations").mockResolvedValue([tuljapur]);
  const save = vi.spyOn(api, "saveQuotationWorkOrder").mockImplementation(async () => {
    list.mockResolvedValue([{ ...tuljapur, status: "WON", workOrder: order }]);
    return tuljapur;
  });
  const send = vi.spyOn(api, "sendQuotationToAdmin").mockResolvedValue(tuljapur);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "Enter Work Order" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Work Order / LOI No."), { target: { value: "WO/1" } });
  fireEvent.change(within(dialog).getByLabelText("Final Amount (before GST)"), { target: { value: "1350000" } });
  expect(within(dialog).getByText(/1,50,000 less than quoted/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Work Order" }));
  await waitFor(() => expect(save.mock.calls[0][1]).toMatchObject({ orderNo: "WO/1", amount: 1350000 }));
  fireEvent.click(await screen.findByRole("button", { name: "Send to Admin" }));
  await waitFor(() => expect(send).toHaveBeenCalledWith("q1"));
});

it("shows HOD everything but lets HOD change nothing", async () => {
  vi.spyOn(api, "getQuotations").mockResolvedValue([{ ...tuljapur, status: "WON", workOrder: order }]);
  show(true);
  fireEvent.click(await screen.findByRole("button", { name: "View" }));
  expect(within(await screen.findByRole("dialog")).getByLabelText("Client Name")).toBeDisabled();
  for (const name of ["New Quotation", "Send to Admin", "Save Quotation", `Delete ${tuljapur.quotationNo}`]) {
    expect(screen.queryByRole("button", { name, hidden: true })).toBeNull();
  }
});

it("saves each sample of our quotations and vendor quotations, and prints its letter", async () => {
  vi.spyOn(api, "getQuotations").mockResolvedValue([]);
  const save = vi.spyOn(api, "saveQuotation").mockResolvedValue(tuljapur);
  show();
  for (const { label, data } of QUOTATION_SAMPLES) {
    save.mockClear();
    const ours = data.direction === "OUTGOING";
    fireEvent.click(await screen.findByRole("button", { name: ours ? "Our Quotations" : "Vendor Quotations" }));
    fireEvent.click(screen.getByRole("button", { name: ours ? "New Quotation" : "Add Vendor Quotation" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: label }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save Quotation" }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    const payload = save.mock.calls[0][1];
    expect(quotationSchema.safeParse(payload).success).toBe(true);
    const amount = payload.fees.reduce((sum, fee) => sum + fee.amount, 0);
    expect(paymentGap(payload.terms.payment, amount)).toBe(0);
    const item: QuotationItem = { ...payload, id: "s", amount, workOrder: null };
    const letter = ours
      ? buildQuotationPdf(item, letterhead)
      : buildVendorWorkOrderPdf({ ...item, workOrder: { ...workOrderDraft(item), id: "w", orderNo: "SAMPLE-WO", linkedProjectId: null } }, letterhead);
    expect(pdfText(letter)).toContain(payload.partyName);
    if (process.env.SAMPLE_DIR) fs.writeFileSync(path.join(process.env.SAMPLE_DIR, `${payload.quotationNo}.pdf`), Buffer.from(letter.output("arraybuffer")));
  }
}, 20000);

it("never offers our own number for a vendor's quotation", async () => {
  vi.spyOn(api, "getQuotations").mockResolvedValue([]);
  show();
  fireEvent.click(await screen.findByRole("button", { name: "New Quotation" }));
  await screen.findByDisplayValue("GDR/P/DD/26-27/38");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  fireEvent.click(await screen.findByRole("button", { name: "Vendor Quotations" }));
  fireEvent.click(screen.getByRole("button", { name: "Add Vendor Quotation" }));
  expect(within(await screen.findByRole("dialog")).getByLabelText("Quotation No.")).toHaveValue("");
});
