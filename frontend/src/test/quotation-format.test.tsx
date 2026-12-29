import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import jsPDF from "jspdf";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { quotationFormatSchema } from "../../../backend/src/validators/quotation.validator";
import { QuotationFormDialog } from "@/components/quotation/QuotationFormDialog";
import QuotationDashboard from "@/pages/quotation/Dashboard";
import { api } from "@/lib/api";
import type { QuotationFormatItem } from "@/lib/domain";
import { DD_TERMS, EMPTY_TERMS } from "@/lib/quotation";
import { readQuotationFormat } from "@/lib/quotation-format-import";

const LETTER = [
  ["Qtn No.: X/1", "", "", "", "Date: 01.01.2026"],
  ["Dear Sir,"],
  ["Scope of Services :"],
  ["Sr. No.", "Particulars"],
  ["1", "Mobilization of equipment."],
  ["2", "Topography Survey:"],
  ["a", "Chaining of the road."],
  ["b", "Levels by Auto Level."],
  ["Sr. No.", "Particulars", "", "", "", "Fees in Rs."],
  ["1", "Sample road", "", "", "", "10,00,000"],
  ["Note: (i) Bonus as agreed."],
  ["(a) Taxes-"],
  ["1", "GST will be applicable."],
  ["(b) Validity :"],
  ["1", "Rates are valid for 30 days."],
  ["(c) Payment Terms:"],
  ["1", 'Payment shall be made by cheque in the name of "Sample" payable at Vadodara.'],
  ["2", "40% of contract value as advance."],
  ["3", "60% of contract value upon submission."],
  ["4", "Late payment carries interest."],
  ["(d) Time Frame:"],
  ["1", "Start within 15 days."],
  ["(e) Inclusion:"],
  ["1", "All manpower."],
  ["(f) Exclusion:"],
  ["1", "Power at site."],
  ["Thanking you,"]
];
const EXPECTED = {
  scope: [
    { title: "Mobilization of equipment.", items: [] },
    { title: "Topography Survey", items: ["Chaining of the road.", "Levels by Auto Level."] }
  ],
  terms: {
    notes: ["Bonus as agreed."],
    taxes: ["GST will be applicable."],
    validity: ["Rates are valid for 30 days.", "Late payment carries interest."],
    payment: [
      { unit: "PERCENT", value: 40, description: "as advance." },
      { unit: "PERCENT", value: 60, description: "upon submission." }
    ],
    timeFrame: ["Start within 15 days."],
    inclusions: ["All manpower."],
    exclusions: ["Power at site."]
  }
};

/** jsdom's File has no arrayBuffer. */
const fileOf = (name: string, data: ArrayLike<number>) =>
  Object.assign(new File([], name), { arrayBuffer: async () => new Uint8Array(data).buffer });

function excel() {
  const book = XLSX.utils.book_new();
  const old = XLSX.utils.aoa_to_sheet([["Scope of Services"], ["1", "From a hidden sheet"]]);
  const sheet = XLSX.utils.aoa_to_sheet([...LETTER.slice(0, 8), ["c", "A hidden row."], ...LETTER.slice(8)]);
  sheet["!rows"] = [];
  sheet["!rows"][8] = { hidden: true };
  XLSX.utils.book_append_sheet(book, old, "Old");
  XLSX.utils.book_append_sheet(book, sheet, "Quotation");
  book.Workbook = { Sheets: [{ Hidden: 1 }, { Hidden: 0 }] };
  return fileOf("standard.xlsx", new Uint8Array(XLSX.write(book, { type: "array", bookType: "xlsx" })));
}

/** The scope as a table, the terms as a Word list whose numbers are not in the text. */
function word() {
  const run = (text: string) => `<w:r><w:t>${text.replace(/&/g, "&amp;")}</w:t></w:r>`;
  const cell = (text: string) => `<w:tc><w:p>${run(text)}</w:p></w:tc>`;
  const body = LETTER.map((cells) => {
    const filled = cells.filter(Boolean);
    if (filled.length === 1) return `<w:p>${run(filled[0])}</w:p>`;
    if (/^[a-z]$/.test(filled[0])) return `<w:p><w:pPr><w:numPr><w:ilvl w:val="1"/><w:numId w:val="1"/></w:numPr></w:pPr>${run(filled[1])}</w:p>`;
    if (/%/.test(filled[1])) return `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr>${run(filled[1])}</w:p>`;
    return `<w:tbl><w:tr>${filled.map(cell).join("")}</w:tr></w:tbl>`;
  }).join("");
  const zip = XLSX.CFB.utils.cfb_new();
  const add = (path: string, xml: string) => XLSX.CFB.utils.cfb_add(zip, path, new TextEncoder().encode(xml));
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  add("/word/document.xml", `<w:document ${ns}><w:body>${body}</w:body></w:document>`);
  add("/word/numbering.xml", `<w:numbering ${ns}><w:abstractNum w:abstractNumId="5"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="5"/></w:num></w:numbering>`);
  return fileOf("standard.docx", XLSX.CFB.write(zip, { type: "array", fileType: "zip" }) as number[]);
}

function pdf(draw: (doc: jsPDF) => void) {
  const doc = new jsPDF();
  draw(doc);
  return fileOf("standard.pdf", new Uint8Array(doc.output("arraybuffer")));
}
const letterPdf = () =>
  pdf((doc) => {
    let y = 15;
    for (const cells of LETTER) {
      const [first, ...rest] = cells.filter(Boolean);
      doc.setFontSize(10);
      doc.text(first, 15, y);
      rest.forEach((text, i) => doc.text(text, 30 + i * 130, y));
      y += 6;
    }
  });

it.each([["Excel", excel], ["Word", word], ["PDF", letterPdf]])("reads the scope and terms of a standard quotation in %s", async (_kind, make) => {
  const read = await readQuotationFormat(make());
  expect(read).toEqual(EXPECTED);
  expect(quotationFormatSchema.safeParse({ fileUrl: "/uploads/a", fileName: "a", ...read }).success).toBe(true);
});

it("reads a PDF table whose number stands in the middle of a text of two lines", async () => {
  const read = await readQuotationFormat(pdf((doc) => {
    doc.setFontSize(10);
    doc.text("Scope of Services :", 15, 15);
    doc.text("1", 15, 25);
    doc.text("Survey:", 30, 25);
    doc.text("First line of the point and", 30, 32);
    doc.text("a", 15, 34);
    doc.text("the second line of it.", 30, 36);
    doc.text("b", 15, 43);
    doc.text("Next point.", 30, 43);
  }));
  expect(read.scope).toEqual([{ title: "Survey", items: ["First line of the point and the second line of it.", "Next point."] }]);
});

it("says so when a PDF is only a scan, or the file is of another kind", async () => {
  await expect(readQuotationFormat(pdf((doc) => doc.rect(10, 10, 50, 50)))).rejects.toThrow("scan");
  await expect(readQuotationFormat(fileOf("a.doc", [1]))).rejects.toThrow("Word (.docx)");
});

const bridge: QuotationFormatItem = {
  workCategory: "IB", fileUrl: "/uploads/ib.xlsx", fileName: "Bridge standard.xlsx", updatedAt: "2026-12-26",
  scope: [{ title: "Bridge scope", items: ["GAD"] }],
  terms: { ...EMPTY_TERMS, payment: [{ unit: "PERCENT", value: 100, description: "on submission" }] }
};
const wrap = (node: React.ReactNode) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter>{node}</MemoryRouter>
    </QueryClientProvider>
  );
const choose = async (label: RegExp) => {
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Service" }), { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: label }));
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(api, "getQuotations").mockResolvedValue([]);
  vi.spyOn(api, "getQuotationTenderBids").mockResolvedValue([]);
  vi.spyOn(api, "getNextQuotationNumber").mockResolvedValue({ number: "N/1" });
  vi.spyOn(api, "getQuotationFormats").mockResolvedValue([bridge]);
});
afterEach(() => vi.restoreAllMocks());

it("fills in the standard of the chosen service, and keeps what was changed by hand", async () => {
  wrap(<QuotationFormDialog direction="OUTGOING" quotation={null} onClose={vi.fn()} />);
  await screen.findByText(/built-in Detailed Design/);
  fireEvent.click(screen.getByRole("button", { name: /More details/ }));
  expect(screen.getByDisplayValue("Topography Survey")).toBeInTheDocument();

  await choose(/^IB/);
  expect(await screen.findByDisplayValue("Bridge scope")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Bridge standard.xlsx" })).toBeInTheDocument();
  expect(screen.queryByDisplayValue("Topography Survey")).toBeNull();

  await choose(/^HE/);
  expect(await screen.findByText(/No standard format for HE yet/)).toBeInTheDocument();
  expect(screen.getByDisplayValue("Topography Survey")).toBeInTheDocument();

  fireEvent.change(screen.getByLabelText("Scope 1"), { target: { value: "My own scope" } });
  await choose(/^IB/);
  expect(screen.getByDisplayValue("My own scope")).toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Use the standard scope and terms" }));
  expect(screen.getByDisplayValue("Bridge scope")).toBeInTheDocument();
});

it("never changes a saved quotation or a vendor's by itself", async () => {
  const saved = { ...bridge, id: "q", direction: "OUTGOING", quotationNo: "N/7", quotationDate: "2026-01-01", companyCode: "G", nameOfWork: "W", partyName: "P", fees: [{ description: "a", amount: 1 }], amount: 1, gstPercent: 18, status: "SENT", scope: [{ title: "As sent", items: [] }], terms: DD_TERMS };
  const { unmount } = wrap(<QuotationFormDialog direction="OUTGOING" quotation={saved as never} onClose={vi.fn()} />);
  await screen.findByRole("link", { name: "Bridge standard.xlsx" });
  fireEvent.click(screen.getByRole("button", { name: /More details/ }));
  expect(screen.getByDisplayValue("As sent")).toBeInTheDocument();
  unmount();
  wrap(<QuotationFormDialog direction="INCOMING" quotation={null} onClose={vi.fn()} />);
  expect(screen.queryByText(/standard format/i)).toBeNull();
});

it("adds a standard for a service from an uploaded file", async () => {
  vi.spyOn(api, "uploadFile").mockResolvedValue({ attachmentId: "a", url: "/uploads/dd.xlsx", meta: {} } as never);
  const save = vi.spyOn(api, "saveQuotationFormat").mockResolvedValue(bridge);
  wrap(<QuotationDashboard />);
  fireEvent.click(await screen.findByRole("button", { name: "Standard Formats" }));
  fireEvent.click(await screen.findByRole("button", { name: "Add standard DD" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText(/PDF, Word or Excel/), { target: { files: [excel()] } });
  expect(await within(dialog).findByRole("status")).toHaveTextContent("2 scope headings, 2 payment stages");
  expect(within(dialog).getByText("Stages add up to 100%")).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Save Standard" }));
  await waitFor(() => expect(save).toHaveBeenCalledWith("DD", { fileUrl: "/uploads/dd.xlsx", fileName: "standard.xlsx", ...EXPECTED }));
});

it("shows HOD the standards without letting HOD change them", async () => {
  wrap(<QuotationDashboard readOnly />);
  fireEvent.click(await screen.findByRole("button", { name: "Standard Formats" }));
  expect(await screen.findByRole("link", { name: /Bridge standard/ })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /(Add|Change|Remove) standard/ })).toBeNull();
});
