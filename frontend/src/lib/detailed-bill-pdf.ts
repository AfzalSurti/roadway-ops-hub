import jsPDF from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import type { BillingContract, FinancialProjectSummary, ProjectBillingEntry } from "@/lib/domain";
import {
  billTotals,
  buildBillSummary,
  buildPercentageSummary,
  escalationRows,
  formatQty,
  formatRupees,
  gstLines,
  type BillFigures
} from "@/lib/detailed-bill";
import { amountInWords } from "@/lib/ra-bill-pdf";

const LEFT = 14;
/** The first page is printed on the company's letterhead, like the existing proforma bills. */
const LETTERHEAD_TOP = 50;

/** The PDF's built-in font has only basic Latin characters. */
const plain = (value: string) =>
  value
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/₹/g, "Rs ")
    .replace(/[^\x20-\x7E]/g, "");

const formatDate = (value?: string | null) => (value ? new Date(value).toLocaleDateString("en-GB").replace(/\//g, ".") : "-");

const boldRow = (cells: string[]): RowInput => cells.map((content) => ({ content, styles: { fontStyle: "bold" } }));
const columns = (f: BillFigures) => [f.contract, f.previous, f.current, f.cumulative, f.balance];

const TABLE_STYLES = {
  font: "times",
  fontSize: 8.5,
  textColor: 20,
  lineColor: 120,
  lineWidth: 0.15,
  cellPadding: 1.5
};
const TABLE = {
  theme: "grid" as const,
  margin: { left: LEFT, right: LEFT },
  styles: TABLE_STYLES,
  headStyles: { fillColor: 235, textColor: 20, fontStyle: "bold" as const, halign: "center" as const }
};

type BillPdfParams = {
  entry: ProjectBillingEntry;
  contract: BillingContract;
  previous: ProjectBillingEntry[];
  project?: FinancialProjectSummary;
};

/** Builds the bill: a summary page, then (for head-wise bills) every person and item under each head. */
export function buildDetailedBillPdf({ entry, contract, previous, project }: BillPdfParams) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const right = doc.internal.pageSize.getWidth() - LEFT;
  const gstMode = entry.gstMode ?? contract.gstMode;
  const totals = billTotals(contract, entry.basicAmountClaimed, gstMode);
  const { heads, total } = buildBillSummary(contract, previous, entry.lines);
  const tableEnd = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  let y = LETTERHEAD_TOP;
  doc.setFont("times", "bold");
  doc.setFontSize(13);
  // As on the client's bills: a proforma first, a tax invoice once it has a Bill No.
  doc.text(entry.billNo ? "TAX INVOICE" : "PROFORMA INVOICE", (LEFT + right) / 2, y, { align: "center" });
  doc.setFontSize(10);
  y += 7;
  doc.text(plain([entry.billNo && `Bill No.: ${entry.billNo}`, entry.raBillNo].filter(Boolean).join("   ")), LEFT, y);
  doc.text(`Date: ${formatDate(entry.date)}`, right, y, { align: "right" });
  y += 6;
  doc.text("To,", LEFT, y);
  doc.setFont("times", "normal");
  for (const value of [project?.designation, project?.department, project?.billingName, project?.addressWithPincode]) {
    if (!value?.trim()) continue;
    const lines = doc.splitTextToSize(plain(value), right - LEFT) as string[];
    doc.text(lines, LEFT, y + 4.5);
    y += lines.length * 4.5;
  }
  y += 8;
  for (const [label, value] of [
    ["Name of Work", project?.nameOfWork || project?.name],
    ["Work Order No.", project?.workOrderNumber],
    ["Billing Period", entry.month]
  ]) {
    if (!value?.trim()) continue;
    const lines = doc.splitTextToSize(plain(value), right - LEFT - 30) as string[];
    doc.setFont("times", "bold");
    doc.text(`${label}:`, LEFT, y);
    doc.setFont("times", "normal");
    doc.text(lines, LEFT + 30, y);
    y += lines.length * 4.5 + 1;
  }

  const taxRows: Array<[string, string]> = [
    ...gstLines(gstMode, totals.gst).map((l): [string, string] => [`Add: ${l.label}`, formatRupees(l.amount)]),
    ["Total with GST", formatRupees(totals.total)]
  ];
  if (totals.tds > 0) {
    taxRows.push([`Less: TDS @ ${contract.tdsPercent}%`, formatRupees(totals.tds)], ["Net amount payable", formatRupees(totals.net)]);
  }

  if (contract.type === "PERCENTAGE") {
    const p = buildPercentageSummary(contract, previous, entry.contractorCost);
    autoTable(doc, {
      ...TABLE,
      startY: y + 2,
      head: [["Sr No.", "Description", "Amount (Rs)"]],
      body: [
        ["1", "Total cost incurred up to this bill (Contractor's RA bill)", formatRupees(p.contractorCost)],
        ["2", `Charges (${contract.percentage}%)`, formatRupees(p.fee)],
        ["3", "Amount up to previous RA bill", formatRupees(p.previous)],
        boldRow(["", "Amount payable for this RA bill", formatRupees(totals.basic)]),
        ...taxRows.map(([label, value]) => ["", label, value])
      ],
      columnStyles: { 0: { cellWidth: 16, halign: "center" }, 2: { cellWidth: 42, halign: "right" } }
    });
  } else {
    // The client's summary has no balance column; the detail pages do.
    const summaryCells = (f: BillFigures) => columns(f).slice(0, 4).map(formatRupees);
    const escalation = escalationRows(total, entry);
    const extraCells = (f: Partial<BillFigures>) =>
      [f.contract, f.previous, f.current, f.cumulative].map((v) => (v === undefined ? "" : formatRupees(v)));
    autoTable(doc, {
      ...TABLE,
      startY: y + 2,
      head: [
        [
          "S. No.",
          "Description",
          "As per Contract (Rs)",
          "Claim Till Last Invoice (Rs)",
          "This Invoice Claim (Rs)",
          "Cumulative Amount Claimed (Rs)"
        ]
      ],
      body: [
        ...heads.map((h) => [`${h.no}.`, h.title, ...summaryCells(h.amount)]),
        boldRow(["", "Total Cost (INR)", ...summaryCells(total)]),
        ...(escalation
          ? [
              ["", plain(escalation.escalation.label), ...extraCells(escalation.escalation.amount)],
              boldRow(["", escalation.grandTotal.label, ...extraCells(escalation.grandTotal.amount)])
            ]
          : []),
        ...taxRows.map(([label, value]) => ["", label, "", "", value, ""])
      ],
      columnStyles: {
        0: { cellWidth: 13, halign: "center" },
        2: { cellWidth: 27, halign: "right" },
        3: { cellWidth: 27, halign: "right" },
        4: { cellWidth: 27, halign: "right" },
        5: { cellWidth: 27, halign: "right" }
      }
    });
  }

  y = tableEnd() + 6;
  // Keep the amount in words and the signature together.
  if (y > 250) {
    doc.addPage();
    y = LETTERHEAD_TOP;
  }
  doc.setFontSize(10);
  doc.setFont("times", "bold");
  doc.text(doc.splitTextToSize(`In words: ${amountInWords(totals.total)}`, right - LEFT) as string[], LEFT, y);
  y += 10;
  doc.text(`PAN No: ${plain(project?.panTanNumber || "-")}`, LEFT, y);
  doc.text(`GST No: ${plain(project?.gstNumber || "-")}`, right, y, { align: "right" });
  y += 8;
  doc.text("Geo Designs & Research Pvt. Ltd.", LEFT, y);
  doc.text("[Authorized Signatory]", LEFT, y + 14);

  if (contract.type === "HEAD_WISE") {
    doc.addPage("a4", "landscape");
    doc.setFontSize(11);
    doc.text(plain(`Bill details - ${[entry.raBillNo, entry.month].filter(Boolean).join(", ")}`), LEFT, 12);
    let startY = 16;
    for (const head of heads) {
      // Not enough room for the heading and a few rows — start the head on a new page.
      if (startY > 165) {
        doc.addPage("a4", "landscape");
        startY = 12;
      }
      const hasSubTotals = head.groups.length > 1;
      const totalRow = (label: string, f: BillFigures) =>
        boldRow([label, "", "", ...columns(f).flatMap((amount) => ["", formatRupees(amount)])]);
      const body = head.groups.flatMap((group): RowInput[] => [
        ...(hasSubTotals ? [[{ content: group.label, colSpan: 13, styles: { fontStyle: "bold" as const, fillColor: 245 } }]] : []),
        ...group.items.map(({ item, name, qty, amount }) => [
          plain(item.description),
          plain(name) || "-",
          formatRupees(item.rate),
          ...columns(qty).flatMap((q, i) => [formatQty(q), formatRupees(columns(amount)[i])])
        ]),
        ...(hasSubTotals ? [totalRow("Sub Total", group.amount)] : [])
      ]);
      autoTable(doc, {
        ...TABLE,
        startY,
        styles: { ...TABLE_STYLES, fontSize: 7, cellPadding: 1 },
        rowPageBreak: "avoid",
        head: [
          [{ content: `${head.no}. ${head.title}`, colSpan: 13, styles: { halign: "left" } }],
          [
            { content: "Description", rowSpan: 2 },
            { content: "Name", rowSpan: 2 },
            { content: "Rate", rowSpan: 2 },
            ...["Contract", "Till Last Invoice", "This Invoice", "Cumulative", "Balance"].map((content) => ({ content, colSpan: 2 }))
          ],
          Array.from({ length: 5 }, () => [head.groups[0].unit, "Amount"]).flat()
        ],
        body: [...body, totalRow("Total", head.amount)],
        columnStyles: {
          1: { cellWidth: 32 },
          2: { cellWidth: 17, halign: "right" },
          // Five pairs of quantity and amount.
          ...Object.fromEntries(
            Array.from({ length: 10 }, (_, i) => [i + 3, { cellWidth: i % 2 ? 20 : 13, halign: "right" as const }])
          )
        }
      });
      startY = tableEnd() + 5;
    }
  }
  return doc;
}

export function downloadDetailedBillPdf(params: BillPdfParams) {
  const { entry, project } = params;
  const name = [entry.raBillNo || entry.billNo || "RA-Bill", project?.projectNumber].filter(Boolean).join("_");
  buildDetailedBillPdf(params).save(`${name.replace(/[^\w-]+/g, "_")}.pdf`);
}
