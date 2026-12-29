import jsPDF from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import nameImage from "@/assets/gdr-letterhead-name.jpg";
import footerImage from "@/assets/gdr-letterhead-footer.jpg";
import type { QuotationFee, QuotationItem, QuotationPaymentStage, QuotationScopeSection } from "@/lib/domain";
import { formatDay, formatRs, gstOf, isFieldTesting, quotationCompany, round2, stageAmount, STANDARD_CONTACTS, subjectOf } from "@/lib/quotation";
import { amountInWords } from "@/lib/ra-bill-pdf";

const LEFT = 15;
const RIGHT = 195;
const WIDTH = RIGHT - LEFT;
const TOP = 40;
const BOTTOM = 268;

/** The images of the Geo Designs letterhead. */
export type Letterhead = { name: Uint8Array; footer: Uint8Array };

async function loadLetterhead(): Promise<Letterhead> {
  const load = async (url: string) => {
    const response = await fetch(url);
    if (!response.ok) throw new Error("Could not load the letterhead");
    return new Uint8Array(await response.arrayBuffer());
  };
  const [name, footer] = await Promise.all([load(nameImage), load(footerImage)]);
  return { name, footer };
}

/** The PDF's built-in font has only basic Latin characters. */
const plain = (value: string) =>
  value
    .replace(/[–—]/g, "-")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/₹/g, "Rs. ")
    .replace(/\s+/g, " ")
    .replace(/[^\x20-\x7E]/g, "")
    .trim();

const money = (value: number) => `Rs. ${formatRs(value)}`;

const TABLE = {
  theme: "grid" as const,
  margin: { left: LEFT, right: LEFT, top: TOP, bottom: 297 - BOTTOM },
  rowPageBreak: "avoid" as const,
  styles: { font: "times", fontSize: 10, textColor: 20, lineColor: 120, lineWidth: 0.15, cellPadding: 1.4 },
  headStyles: { fillColor: 235, textColor: 20, fontStyle: "bold" as const }
};

/** A letter that flows over as many pages as it needs. */
function createLetter() {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  let y = TOP;

  const room = (height: number) => {
    if (y + height <= BOTTOM) return;
    doc.addPage();
    y = TOP;
  };
  const text = (value: string, { bold = false, indent = 0, size = 10.5, gap = 1.5 } = {}) => {
    doc.setFont("times", bold ? "bold" : "normal");
    doc.setFontSize(size);
    for (const line of doc.splitTextToSize(plain(value), WIDTH - indent) as string[]) {
      room(5);
      doc.text(line, LEFT + indent, y);
      y += 4.8;
    }
    y += gap;
  };
  const heading = (value: string) => {
    // Keep a heading with the first lines under it.
    room(16);
    y += 1.5;
    text(value, { bold: true });
  };
  const list = (items: string[]) => {
    items.forEach((item, i) => {
      doc.setFont("times", "normal");
      doc.setFontSize(10.5);
      room(5);
      doc.text(`${i + 1}.`, LEFT + 1, y);
      text(item, { indent: 8, gap: 0.6 });
    });
  };
  const section = (title: string, items: string[]) => {
    if (!items.length) return;
    heading(title);
    list(items);
  };
  const table = (options: Parameters<typeof autoTable>[1]) => {
    autoTable(doc, { ...TABLE, ...options, startY: y });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 5;
  };
  const scope = (sections: QuotationScopeSection[]) => {
    if (!sections.length) return;
    heading("Scope of Services :");
    table({
      head: [["Sr. No.", "Particulars"]],
      body: sections.flatMap((s, i): RowInput[] => [
        [i + 1, plain(s.title)].map((content) => ({ content, styles: { fontStyle: "bold" as const } })),
        ...s.items.map((item, j) => [String.fromCharCode(97 + j), plain(item)])
      ]),
      columnStyles: { 0: { cellWidth: 16, halign: "center" } }
    });
  };
  const fees = (rows: QuotationFee[], tax?: { gstPercent: number }) => {
    const amount = round2(rows.reduce((sum, r) => sum + r.amount, 0));
    const gst = tax ? gstOf(amount, tax.gstPercent) : 0;
    // Rows of tests print their qty, unit and rate, as in the Field Highway Testing quotations.
    const items = rows.some((r) => r.rate !== undefined);
    const total = (label: string, value: number): RowInput => [
      { content: label, colSpan: items ? 5 : 2, styles: { halign: "right", fontStyle: "bold" } },
      { content: formatRs(value), styles: { fontStyle: "bold" } }
    ];
    table({
      head: [items ? ["Sr. No.", "Particulars", "Qty", "Unit", "Rate (Rs.)", "Amount (Rs.)"] : ["Sr. No.", "Particulars", "Fees in Rs."]],
      body: [
        ...rows.map((r, i) =>
          items
            ? [i + 1, plain(r.description), formatRs(r.qty ?? 1), plain(r.unit ?? "Job"), formatRs(r.rate ?? r.amount), formatRs(r.amount)]
            : [i + 1, plain(r.description), formatRs(r.amount)]
        ),
        total("Total", amount),
        ...(tax ? [total(`GST @ ${tax.gstPercent}%`, gst), total("Total with GST", round2(amount + gst))] : [])
      ],
      columnStyles: items
        ? { 0: { cellWidth: 13, halign: "center" }, 2: { cellWidth: 16, halign: "right" }, 3: { cellWidth: 18 }, 4: { cellWidth: 22, halign: "right" }, 5: { cellWidth: 26, halign: "right" } }
        : { 0: { cellWidth: 16, halign: "center" }, 2: { cellWidth: 34, halign: "right" } }
    });
    text(`(In words: ${amountInWords(round2(amount + gst))})`, { bold: true });
  };

  return {
    doc,
    text,
    heading,
    section,
    scope,
    fees,
    room,
    /** Text at both ends of one line. */
    ends(left: string, right: string, bold = true) {
      room(6);
      doc.setFont("times", bold ? "bold" : "normal");
      doc.setFontSize(10.5);
      doc.text(plain(left), LEFT, y);
      doc.text(plain(right), RIGHT, y, { align: "right" });
      y += 7;
    },
    space(height: number) {
      y += height;
    },
    /** The letterhead and page number on every page. */
    finish(companyCode: string, title: string, letterhead: Letterhead) {
      const pages = doc.getNumberOfPages();
      const company = quotationCompany(companyCode);
      for (let page = 1; page <= pages; page += 1) {
        doc.setPage(page);
        if (company.code === "G") {
          doc.addImage(letterhead.name, "JPEG", LEFT, 8, 79, 19, "gdr-name", "FAST");
          doc.addImage(letterhead.footer, "JPEG", LEFT, 274, WIDTH, 15.2, "gdr-footer", "FAST");
        } else {
          doc.setTextColor(20, 50, 80);
          doc.setFont("helvetica", "bold");
          doc.setFontSize(18);
          doc.text(company.label.toUpperCase(), LEFT, 20);
          doc.setTextColor(20);
          doc.setFont("times", "italic");
          doc.setFontSize(10);
          doc.text(company.address, 105, 282, { align: "center" });
        }
        doc.setTextColor(34, 160, 75);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.text(title, RIGHT, 25, { align: "right" });
        doc.setTextColor(20);
        doc.setLineWidth(0.6);
        doc.setDrawColor(34, 160, 75);
        doc.line(LEFT, 29, RIGHT, 29);
        doc.setDrawColor(0);
        doc.line(LEFT, 30.6, RIGHT, 30.6);
        doc.setFont("times", "normal");
        doc.setFontSize(9);
        doc.text(`${page} of ${pages}`, RIGHT, 293, { align: "right" });
      }
      return doc;
    }
  };
}

type Letter = ReturnType<typeof createLetter>;

function partyBlock(letter: Letter, q: QuotationItem) {
  letter.text("To,", { gap: 0 });
  letter.text(/^m\/?s\b/i.test(q.partyName) ? q.partyName : `M/s ${q.partyName}`, { bold: true, gap: 0 });
  const address = [q.partyAddress, q.partyPincode && !q.partyAddress.includes(q.partyPincode) ? q.partyPincode : ""].filter(Boolean).join(" - ");
  if (address) letter.text(address, { gap: 0 });
  if (q.partyGstNumber) letter.text(`GST No.: ${q.partyGstNumber}`, { gap: 0 });
  letter.space(3);
  if (q.contactName) letter.text(`Kind Attn.: ${q.contactName}`, { bold: true });
}

const stageLine = (s: QuotationPaymentStage, amount: number, withAmount: boolean) =>
  s.unit === "LS"
    ? `Lump sum ${money(s.value)} ${s.description}`
    : `${s.value}% of contract value ${s.description}${withAmount ? ` (${money(stageAmount(s, amount))})` : ""}`;

const JURISDICTION = "In case of any legal / dispute, it shall be within Vadodara jurisdiction only.";

const GDR_INTRO =
  "Geo Designs & Research Pvt Ltd., Vadodara is India's most reputed company with NABL 17025 (More than 570 Test in chemical, Mechanical & NDT) & ISO 9001 - 2015 accredited independent material testing laboratory. We have multi disciplinary experienced professionals in Geo technical Investigation, Non Destructive Test, Concrete Technology, Highway & Transportation Engineering, Environment Engineering, Structural Engineering, Survey. The lab is equipped with corporate office at Vadodara, Gujarat India. We have branch laboratories at Nadiad, Bharuch, Navsari, Junagadh, Mehsana, Vapi & Bhuj in the state of Gujarat and Jaisalmer in the state of Rajasthan.";

/** Our quotation to a client. */
export function buildQuotationPdf(q: QuotationItem, letterhead: Letterhead) {
  const letter = createLetter();
  const company = quotationCompany(q.companyCode);
  letter.ends(`Qtn No.: ${q.quotationNo}`, `Date: ${formatDay(q.quotationDate)}`);
  partyBlock(letter, q);
  letter.text(`Subject : ${subjectOf(q)}`, { bold: true });
  // Field Highway Testing letters have their own opening and acceptance block, as in the past FH quotations.
  const fieldTests = isFieldTesting(q.workCategory);
  if (fieldTests && company.code === "G") letter.text(GDR_INTRO);
  letter.text("Dear Sir,");
  letter.text(
    fieldTests
      ? "This is with reference to your enquiry, please find enclosed herewith our quotation for the above subject work."
      : "In purview of the subject project, the quotation for carrying out the services is stated as follows."
  );
  letter.scope(q.scope);
  letter.heading(fieldTests ? "Rates :" : "Consultancy Fees :");
  letter.fees(q.fees);
  const roman = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  (q.terms.notes ?? []).forEach((note, i) => letter.text(`${i === 0 ? "Note: " : ""}(${roman[i] ?? i + 1}) ${note}`, { bold: true }));
  letter.heading("Terms & Conditions :");
  // Older quotations have no taxes of their own.
  letter.section("Taxes", q.terms.taxes ?? [`GST @ ${q.gstPercent}% will be applicable extra. The above stated rates are exclusive of taxes.`]);
  letter.section("Validity", q.terms.validity);
  letter.section("Payment Terms", [
    `Payment shall be made by DD / cheque in the name of "${company.payee}" payable at Vadodara, Gujarat.`,
    ...q.terms.payment.map((s) => stageLine(s, q.amount, false)),
    ...(q.terms.paymentNotes ?? []),
    JURISDICTION
  ]);
  letter.section("Time Frame", q.terms.timeFrame);
  letter.section("Inclusion", q.terms.inclusions);
  letter.section("Exclusion", q.terms.exclusions);
  letter.space(3);
  letter.room(46);
  const contacts = q.terms.contacts ?? STANDARD_CONTACTS;
  if (contacts.length) letter.text(`In case of any query kindly contact: ${contacts.join(", ")}`);
  letter.text("Thanking you,");
  letter.text(`For ${company.label}`, { bold: true });
  letter.space(16);
  letter.text("(Authorized Signatory)", { bold: true });
  if (fieldTests) {
    letter.room(30);
    letter.space(4);
    letter.text("We agree to the rates mentioned above and hereby confirm your quotation with terms & conditions.", { bold: true });
    letter.space(4);
    letter.text("Name & Designation :");
    letter.space(6);
    letter.text("Sign & Stamp :");
  }
  return letter.finish(q.companyCode, "QUOTATION", letterhead);
}

/** The work order Geo Designs gives to a vendor whose quotation it accepted. */
export function buildVendorWorkOrderPdf(q: QuotationItem, letterhead: Letterhead) {
  const order = q.workOrder;
  if (!order) throw new Error("Enter the work order first");
  const letter = createLetter();
  const company = quotationCompany("G");
  const title = order.type === "LOI" ? "Letter of Intent" : "Work Order";
  letter.ends(`No.: ${order.orderNo}`, `Date: ${formatDay(order.orderDate)}`);
  partyBlock(letter, q);
  letter.text(`Sub.: ${title} for ${subjectOf(q)}`, { bold: true });
  letter.text(`Ref.: Your Quotation No. ${q.quotationNo} dated ${formatDay(q.quotationDate)}`, { bold: true });
  letter.text("Dear Sir,");
  letter.text(
    `With reference to the above subject and your quotation, ${company.label} is pleased to issue this ${title.toLowerCase()} to you for the above work on the following terms and conditions.`
  );
  letter.heading("Fees :");
  // The quotation's own lines, unless the amount was negotiated.
  letter.fees(order.amount === q.amount ? q.fees : [{ description: subjectOf(q), amount: order.amount }], { gstPercent: order.gstPercent });
  letter.scope(order.scope);
  letter.section(
    "Payment Terms :",
    order.terms.payment.map((s) => stageLine(s, order.amount, true))
  );
  letter.section("Time Schedule :", order.terms.timeFrame);
  letter.section("Inclusion :", order.terms.inclusions);
  letter.section("Exclusion :", order.terms.exclusions);
  letter.section("Other Terms :", [...order.terms.validity, JURISDICTION]);
  letter.heading("Invoice name and GST No. :");
  letter.text(company.label, { bold: true, gap: 0 });
  letter.text(company.address, { gap: 0 });
  letter.text(`GST No.: ${company.gstNumber}`);
  letter.room(50);
  letter.text("Please sign and return the duplicate copy of this letter as a token of your acceptance.");
  letter.space(3);
  letter.ends(`For ${company.label}`, "Accepted and Agreed");
  letter.space(16);
  letter.ends("(Authorized Signatory)", "(Signature & Stamp of Vendor)");
  return letter.finish("G", title.toUpperCase(), letterhead);
}

const fileName = (...parts: string[]) => `${parts.join("_").replace(/[^\w-]+/g, "_")}.pdf`;

export const downloadQuotationPdf = async (q: QuotationItem) =>
  buildQuotationPdf(q, await loadLetterhead()).save(fileName("Quotation", q.quotationNo, q.partyName));

export const downloadVendorWorkOrderPdf = async (q: QuotationItem) =>
  buildVendorWorkOrderPdf(q, await loadLetterhead()).save(fileName("Work_Order", q.workOrder?.orderNo ?? "", q.partyName));
