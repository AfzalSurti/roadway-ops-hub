import jsPDF from "jspdf";
import type { TravelMode, TravelRequestDetail } from "./domain";

/**
 * Travel SOP, Annexure A — "Employee Travel Booking Request", filled in from a saved request.
 * The layout is measured from page 3 of the company's Travel SOP (US Letter, millimetres).
 */
const PURPLE: [number, number, number] = [90, 53, 165];
const BLUE: [number, number, number] = [68, 114, 196];
const GREY: [number, number, number] = [110, 110, 110];
const INK: [number, number, number] = [38, 38, 38];
const LAVENDER: [number, number, number] = [247, 246, 251];
const SOFT_LINE: [number, number, number] = [217, 214, 232];

const LEFT = 19.7;
const RIGHT = 199.4;
const MID = 127.0;
const ROW = 5.35;

function fmtDate(value?: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

const amountText = (value: number) => `Rs. ${value.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** "Label: value" in a cell, the value cut to fit. */
function field(doc: jsPDF, label: string, value: string, x: number, y: number, right: number) {
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...INK);
  doc.text(label, x + 1.9, y);
  const start = x + 1.9 + doc.getTextWidth(label) + 2;
  if (!value) return;
  doc.setFont("helvetica", "bold");
  const fitted = doc.splitTextToSize(value, Math.max(5, right - start - 1.5))[0] as string;
  doc.text(fitted, start, y);
  doc.setFont("helvetica", "normal");
}

function tick(doc: jsPDF, x: number, y: number) {
  doc.setDrawColor(...PURPLE).setLineWidth(0.6);
  doc.line(x, y - 1.2, x + 1.1, y);
  doc.line(x + 1.1, y, x + 3.2, y - 3);
  doc.setDrawColor(0).setLineWidth(0.2);
}

export function buildTravelAnnexurePdf(request: TravelRequestDetail) {
  const doc = new jsPDF({ unit: "mm", format: "letter" });
  const pageW = doc.internal.pageSize.getWidth();
  const hodApproval = [...request.approvals].reverse().find((a) => a.actorRole === "HOD" && a.action === "APPROVED");
  const submitted = request.approvals.find((a) => a.action === "SUBMITTED");

  // Page header
  doc.setFont("helvetica", "bold").setFontSize(7).setTextColor(...GREY);
  doc.text("STANDARD OPERATING PROCEDURE | DESIGN MES ADMINISTRATION", 196.2, 9.3, { align: "right" });
  if (request.requestNo) doc.text(`Request No.: ${request.requestNo}`, LEFT, 9.3);

  // Titles
  doc.setTextColor(...PURPLE).setFontSize(16).text("ANNEXURE A", pageW / 2, 22.7, { align: "center" });
  doc.setFontSize(23).text("Employee Travel Booking Request", pageW / 2, 35.6, { align: "center" });
  doc.setDrawColor(...BLUE).setLineWidth(0.4).line(31.8, 42, 196.4, 42);
  doc.setDrawColor(0).setLineWidth(0.2).setTextColor(...INK);

  // ---- Travel details ----
  let y = 50.6;
  const box = (top: number, height: number) => doc.rect(LEFT, top, RIGHT - LEFT, height);
  const heading = (text: string, top: number, height: number) => {
    box(top, height);
    doc.setFont("helvetica", "bold").setFontSize(9).text(text, pageW / 2, top + height / 2 + 1.2, { align: "center" });
    doc.setFont("helvetica", "normal");
  };
  const splitRow = (top: number, height: number) => {
    box(top, height);
    doc.line(MID, top, MID, top + height);
  };
  const baseline = (top: number) => top + ROW / 2 + 1.3;

  heading("TRAVEL DETAILS", y, 7.5);
  y += 7.5;

  splitRow(y, ROW);
  field(doc, "From (Place):", request.fromPlace, LEFT, baseline(y), MID);
  field(doc, "To (Place):", request.toPlace, MID, baseline(y), RIGHT);
  y += ROW;

  splitRow(y, ROW);
  const journey = `${fmtDate(request.journeyDate)} (${request.journeyTime === "MORNING" ? "Morning" : "Evening"})`;
  field(doc, "Date of Journey (Morning / Evening):", journey, LEFT, baseline(y), MID);
  field(doc, "No. of Persons:", String(request.persons), MID, baseline(y), RIGHT);
  y += ROW;

  box(y, ROW);
  doc.setFontSize(9).text("Preferred Mode:", LEFT + 1.9, baseline(y));
  const modes: Array<[TravelMode, string, number]> = [
    ["FLIGHT", "Flight:", 56.9],
    ["TRAIN", "Train:", 84.4],
    ["BUS", "Bus:", 112.3],
    ["CAB", "Cab:", 144.7],
    ["HOTEL", "Hotel:", 163.8]
  ];
  for (const [mode, label, x] of modes) {
    doc.text(label, x, baseline(y));
    if (request.mode === mode) tick(doc, x + doc.getTextWidth(label) + 2, baseline(y));
  }
  y += ROW;

  splitRow(y, ROW);
  field(doc, "Booking for:", request.bookingFor, LEFT, baseline(y), MID);
  field(doc, "Project Number:", request.projectNumber, MID, baseline(y), RIGHT);
  y += ROW;

  box(y, 11.6);
  doc.text("Purpose of Visit:", LEFT + 1.9, y + 4);
  doc.setFont("helvetica", "bold");
  const purpose = doc.splitTextToSize(request.purpose, RIGHT - LEFT - 32) as string[];
  doc.text(purpose.slice(0, 2), LEFT + 30, y + 4);
  doc.setFont("helvetica", "normal");
  y += 11.6;

  // ---- Passenger details ----
  heading("PASSENGER DETAILS", y, 7.2);
  y += 7.2;
  const cols = [LEFT, 30.8, 99.1, 127.0, 139.3, 159.2, 174.2, RIGHT];
  const headers = ["SR.\nNO.", "NAME", "DEPARTMENT", "AGE", "GENDER", "CLASS", "MOBILE NO."];
  box(y, 10.2);
  doc.setFont("helvetica", "bold").setFontSize(8.5);
  headers.forEach((h, i) => {
    if (i > 0) doc.line(cols[i], y, cols[i], y + 10.2);
    const lines = h.split("\n");
    const top = y + 5.6 - (lines.length - 1) * 1.7;
    lines.forEach((line, j) => doc.text(line, (cols[i] + cols[i + 1]) / 2, top + j * 3.4, { align: "center" }));
  });
  doc.setFont("helvetica", "normal");
  y += 10.2;

  // Six rows like the form; more passengers get more (slimmer) rows.
  const rows = Math.max(6, request.passengers.length);
  const rowH = rows > 6 ? Math.max(3.8, Math.min(ROW, 57 / rows)) : ROW;
  for (let r = 0; r < rows; r++) {
    const p = request.passengers[r];
    box(y, rowH);
    cols.slice(1, -1).forEach((x) => doc.line(x, y, x, y + rowH));
    const cells = [String(r + 1), p?.name ?? "", p?.department ?? "", p?.age != null ? String(p.age) : "", p?.gender ?? "", p?.travelClass ?? "", p?.mobile ?? ""];
    doc.setFontSize(rowH < ROW ? 7.5 : 8.5);
    cells.forEach((text, i) => {
      if (!text) return;
      const width = cols[i + 1] - cols[i] - 2;
      const fitted = doc.splitTextToSize(text, width)[0] as string;
      const center = i === 0 || i === 3;
      doc.text(fitted, center ? (cols[i] + cols[i + 1]) / 2 : cols[i] + 1.5, y + rowH / 2 + 1.2, center ? { align: "center" } : undefined);
    });
    y += rowH;
  }
  box(y, 7.7);
  y += 7.7;

  // ---- Given by / Approved by ----
  const given: Array<[string, string, string, string]> = [
    ["GIVEN BY:", request.employee.name, "APPROVED BY:", hodApproval?.actor.name ?? ""],
    ["SIGNATURE:", submitted ? `Submitted online, ${fmtDate(submitted.createdAt)}` : "", "DESIGNATION", hodApproval ? hodApproval.actor.designation || "HOD" : ""],
    ["MOBILE NO:", request.employee.contactNumber ?? "", "SIGNATURE", hodApproval ? `Approved online, ${fmtDate(hodApproval.createdAt)}` : ""]
  ];
  for (const [l1, v1, l2, v2] of given) {
    splitRow(y, ROW);
    field(doc, l1, v1, LEFT, baseline(y), MID);
    field(doc, l2, v2, MID, baseline(y), RIGHT);
    y += ROW;
  }
  box(y, ROW);
  field(doc, "EMAIL ID:", request.employee.email, LEFT, baseline(y), RIGHT);
  y += ROW;

  // ---- Booking details ----
  const bLeft = 21.8;
  const bRight = 194.2;
  const labelRight = 62.4;
  y = Math.max(y + 9.3, 179.2);
  doc.setFillColor(...PURPLE).rect(bLeft, y, bRight - bLeft, 9.3, "F");
  doc.setFont("helvetica", "bold").setFontSize(10.5).setTextColor(255, 255, 255);
  doc.text("Booking Details", (bLeft + bRight) / 2, y + 6.1, { align: "center" });
  doc.setTextColor(...INK).setFont("helvetica", "normal");
  y += 9.3;

  const b = request.booking;
  const bookingRows: Array<[string, string]> = [
    ["Date of Booking :", b ? fmtDate(b.bookingDate) : ""],
    ["PNR No.:", b?.pnrNo ?? ""],
    ["Amount:", b ? amountText(b.amount) : ""],
    ["Ticket Sent to:", b?.ticketSentTo ?? ""],
    ["Booking No -", b?.bookingNo ?? ""]
  ];
  const bRow = 8.85;
  bookingRows.forEach(([label, value], i) => {
    if (i % 2 === 1) doc.setFillColor(...LAVENDER).rect(bLeft, y, bRight - bLeft, bRow, "F");
    doc.setDrawColor(...SOFT_LINE).rect(bLeft, y, bRight - bLeft, bRow).line(labelRight, y, labelRight, y + bRow);
    doc.setFontSize(9).text(label, bLeft + 2, y + bRow / 2 + 1.3);
    if (value) {
      doc.setFont("helvetica", "bold").text(doc.splitTextToSize(value, bRight - labelRight - 4)[0] as string, labelRight + 2.5, y + bRow / 2 + 1.3);
      doc.setFont("helvetica", "normal");
    }
    y += bRow;
  });
  doc.setDrawColor(0);

  // ---- Checked by ----
  const lineY = Math.max(y + 8, 240.4);
  if (b?.bookedBy.name) {
    doc.setFontSize(8.5).text(b.bookedBy.name, (159.9 + 191.9) / 2, lineY - 1.5, { align: "center" });
  }
  doc.setDrawColor(...GREY).setLineWidth(0.2).line(159.9, lineY, 191.9, lineY);
  doc.setFontSize(9).setTextColor(...INK).text("(Checked by) Travel Desk Incharge", 195.5, lineY + 4.6, { align: "right" });

  // Footer
  doc.setFont("helvetica", "normal").setFontSize(7).setTextColor(...GREY);
  doc.text("TRAVEL BOOKING & MANAGEMENT", pageW / 2, 269.9, { align: "center" });
  doc.setTextColor(0);
  return doc;
}

export function downloadTravelAnnexurePdf(request: TravelRequestDetail) {
  buildTravelAnnexurePdf(request).save(`${request.requestNo ?? "travel-request"}-annexure-a.pdf`);
}
