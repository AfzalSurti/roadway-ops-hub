import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { SubStaffAssignment } from "./domain";
import type { SubStaffPlanRow } from "./domain";

const PAGE_W = 210;
const MARGIN = 14;

const BRAND: [number, number, number] = [11, 31, 58];
const DARK: [number, number, number] = [17, 24, 39];
const WHITE: [number, number, number] = [255, 255, 255];
const LIGHT: [number, number, number] = [243, 244, 246];

const TABLE_HEAD_STYLES = {
  fillColor: BRAND,
  textColor: WHITE,
  fontStyle: "bold" as const,
  fontSize: 8,
  minCellHeight: 7,
  cellPadding: { top: 2, right: 2, bottom: 2, left: 2 }
};

const TABLE_BODY_STYLES = {
  font: "helvetica",
  fontSize: 8,
  textColor: DARK,
  cellPadding: { top: 1.5, right: 2, bottom: 1.5, left: 2 },
  lineColor: [229, 231, 235] as [number, number, number],
  lineWidth: 0.2,
  minCellHeight: 6,
  overflow: "linebreak" as const,
  valign: "middle" as const
};

function money(value: number) {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
}

function formatDate(value: string | null) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

const PHASE_LABEL: Record<string, string> = { CONSTRUCTION: "Construction", DLP: "DLP", COMPLETED: "Completed" };

function sanitizeFilePart(value: string) {
  return value.trim().replace(/[^\w-]+/g, "_").replace(/_+/g, "_") || "report";
}

/** Current page width — landscape reports are 297mm wide, not the portrait 210mm. */
function pageWidth(doc: jsPDF) {
  return doc.internal.pageSize.getWidth() || PAGE_W;
}

function drawHeader(doc: jsPDF, title: string, subtitle: string) {
  doc.setFillColor(...BRAND);
  doc.rect(0, 0, pageWidth(doc), 22, "F");
  doc.setTextColor(...WHITE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, MARGIN, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(subtitle, MARGIN, 17);
  doc.setTextColor(...DARK);
}

function drawSummaryStrip(doc: jsPDF, text: string) {
  doc.setFillColor(...LIGHT);
  doc.rect(MARGIN, 26, pageWidth(doc) - MARGIN * 2, 10, "F");
  doc.setFontSize(9);
  doc.setTextColor(...DARK);
  doc.text(text, MARGIN + 3, 32);
}

/** One person's full work distribution across every site — meant to be downloaded and sent to them
 * directly so they can see exactly how their time/man-months are split. */
export function downloadStaffDistributionReport(staffName: string, assignments: SubStaffAssignment[]) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const totalMm = assignments.reduce((s, a) => s + a.totalMm, 0);
  const usedMm = assignments.reduce((s, a) => s + a.usedMm, 0);

  drawHeader(doc, "Work Distribution Report", `${staffName} — Generated ${formatDate(new Date().toISOString())}`);
  drawSummaryStrip(
    doc,
    `${assignments.length} assignment(s)   |   Total MM: ${totalMm.toFixed(2)}   |   Used MM: ${usedMm.toFixed(2)}   |   Balance MM: ${(totalMm - usedMm).toFixed(2)}`
  );

  autoTable(doc, {
    startY: 40,
    head: [["Project", "Designation", "Rate", "Total MM", "Used MM", "Balance MM", "Start", "End", "Status"]],
    body: assignments.map((a) => [
      a.siteName || "-",
      a.designation || "-",
      money(a.rate),
      a.totalMm.toFixed(2),
      a.usedMm.toFixed(2),
      (a.totalMm - a.usedMm).toFixed(2),
      formatDate(a.startDate),
      formatDate(a.endDate),
      a.status
    ]),
    theme: "grid",
    margin: { left: MARGIN, right: MARGIN },
    styles: TABLE_BODY_STYLES,
    headStyles: TABLE_HEAD_STYLES
  });

  doc.save(`Staff-Distribution-${sanitizeFilePart(staffName)}.pdf`);
}

/** Every staff member deployed on one project — a roster for reviewing or sharing. */
export function downloadProjectStaffReport(projectName: string, assignments: SubStaffAssignment[]) {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const totalMm = assignments.reduce((s, a) => s + a.totalMm, 0);
  const usedMm = assignments.reduce((s, a) => s + a.usedMm, 0);

  drawHeader(doc, "Project Staff Report", `${projectName} — Generated ${formatDate(new Date().toISOString())}`);
  drawSummaryStrip(
    doc,
    `${assignments.length} staff record(s)   |   Total MM: ${totalMm.toFixed(2)}   |   Used MM: ${usedMm.toFixed(2)}   |   Balance MM: ${(totalMm - usedMm).toFixed(2)}`
  );

  autoTable(doc, {
    startY: 40,
    head: [
      ["Staff Name", "Designation", "Co-Ordinator", "Rate", "Total MM", "Used MM", "Balance MM", "Start", "End", "Status"]
    ],
    body: assignments.map((a) => [
      a.staffName,
      a.designation || "-",
      a.coOrdinator || "-",
      money(a.rate),
      a.totalMm.toFixed(2),
      a.usedMm.toFixed(2),
      (a.totalMm - a.usedMm).toFixed(2),
      formatDate(a.startDate),
      formatDate(a.endDate),
      a.status
    ]),
    theme: "grid",
    margin: { left: MARGIN, right: MARGIN },
    styles: TABLE_BODY_STYLES,
    headStyles: TABLE_HEAD_STYLES
  });

  doc.save(`Project-Staff-${sanitizeFilePart(projectName)}.pdf`);
}

/** Monthly attendance handoff: every designation planned for a site in the selected month. */
export function downloadSiteMonthlyPlanReport(
  siteName: string,
  year: number,
  month: number,
  rows: SubStaffPlanRow[]
) {
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const totalDays = rows.reduce((sum, row) => sum + row.plannedDaysConstruction + row.plannedDaysDlp, 0);
  drawHeader(doc, "Site Attendance Plan", `${siteName} — ${monthLabel}`);
  drawSummaryStrip(doc, `${rows.length} staff designation record(s)   |   Total planned days: ${totalDays.toFixed(1)}`);
  autoTable(doc, {
    startY: 40,
    head: [["Staff Name", "Designation", "Phase", "Construction Days", "DLP Days", "Total Days", "Confirmed"]],
    body: rows.map((row) => [
      row.assignment.staffName,
      row.assignment.designation || "-",
      PHASE_LABEL[row.metrics.currentPhase] ?? "-",
      row.plannedDaysConstruction.toFixed(1),
      row.plannedDaysDlp.toFixed(1),
      (row.plannedDaysConstruction + row.plannedDaysDlp).toFixed(1),
      row.autoPlanned ? "No" : "Yes"
    ]),
    theme: "grid",
    margin: { left: MARGIN, right: MARGIN },
    styles: TABLE_BODY_STYLES,
    headStyles: TABLE_HEAD_STYLES
  });
  doc.save(`Attendance-Plan-${sanitizeFilePart(siteName)}-${year}-${String(month).padStart(2, "0")}.pdf`);
}

function lastTableY(doc: jsPDF) {
  return (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable?.finalY ?? 40;
}

/**
 * Staff attendance planning report for one month: per person, every project they're on with its phase
 * that month, balances, remaining time, suggested and planned days, plus the written explanation of how
 * their 30 days were split. One person per page; pass several groups for a combined report.
 */
export function downloadStaffMonthlyPlanReport(
  year: number,
  month: number,
  groups: SubStaffPlanRow[][],
  fileLabel?: string
) {
  const people = groups.filter((g) => g.length > 0);
  if (people.length === 0) return;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

  people.forEach((group, index) => {
    if (index > 0) doc.addPage("a4", "landscape");
    const rows = [...group].sort(
      (a, b) =>
        (a.priorityRank ?? 999) - (b.priorityRank ?? 999) || a.assignment.siteName.localeCompare(b.assignment.siteName)
    );
    const staffName = rows[0].assignment.staffName;
    const cons = rows.reduce((s, r) => s + r.plannedDaysConstruction, 0);
    const dlp = rows.reduce((s, r) => s + r.plannedDaysDlp, 0);
    const recommended = rows.reduce((s, r) => s + r.recommendedDaysConstruction + r.recommendedDaysDlp, 0);

    drawHeader(doc, "Staff Attendance Plan", `${staffName} — ${monthLabel}`);
    drawSummaryStrip(
      doc,
      `${rows.length} project(s)   |   Planned: ${(cons + dlp).toFixed(1)} / 30 days  (Construction ${cons.toFixed(1)}, DLP ${dlp.toFixed(1)})   |   Recommended: ${recommended.toFixed(1)} days`
    );

    autoTable(doc, {
      startY: 40,
      head: [
        [
          "Project",
          "Designation",
          "Phase",
          "Staff Bal. MM (Constr.)",
          "Staff Bal. MM (DLP)",
          "Proj. Rem. Months (Constr.)",
          "Proj. Rem. Months (DLP)",
          "Suggested Days",
          "Planned Constr.",
          "Planned DLP",
          "Total",
          "Potential Loss",
          "Confirmed"
        ]
      ],
      body: [
        ...rows.map((r) => {
          const m = r.metrics;
          const suggested =
            m.currentPhase === "CONSTRUCTION" ? m.suggestedDaysConstruction : m.currentPhase === "DLP" ? m.suggestedDaysDlp : 0;
          const lossMm = m.lossMmConstruction + m.lossMmDlp;
          const lossAmt = m.lossAmountConstruction + m.lossAmountDlp;
          return [
            r.assignment.siteName || "-",
            r.assignment.designation || "-",
            PHASE_LABEL[m.currentPhase] ?? "-",
            m.staffBalanceMmConstruction.toFixed(2),
            m.staffBalanceMmDlp.toFixed(2),
            m.remainingConsMonths.toFixed(2),
            m.remainingDlpMonths.toFixed(2),
            suggested.toFixed(1),
            r.plannedDaysConstruction.toFixed(1),
            r.plannedDaysDlp.toFixed(1),
            (r.plannedDaysConstruction + r.plannedDaysDlp).toFixed(1),
            lossAmt > 0 ? `${lossMm.toFixed(2)} MM / Rs ${money(lossAmt)}` : "-",
            r.autoPlanned ? "No" : "Yes"
          ];
        }),
        ["Total", "", "", "", "", "", "", "", cons.toFixed(1), dlp.toFixed(1), (cons + dlp).toFixed(1), "", ""]
      ],
      theme: "grid",
      margin: { left: MARGIN, right: MARGIN },
      styles: { ...TABLE_BODY_STYLES, fontSize: 7.5 },
      headStyles: { ...TABLE_HEAD_STYLES, fontSize: 7.5 },
      columnStyles: {
        0: { cellWidth: 42 },
        3: { halign: "right" },
        4: { halign: "right" },
        5: { halign: "right" },
        6: { halign: "right" },
        7: { halign: "right" },
        8: { halign: "right" },
        9: { halign: "right" },
        10: { halign: "right" }
      },
      didParseCell: (data) => {
        if (data.section === "body" && data.row.index === rows.length) {
          data.cell.styles.fontStyle = "bold";
          data.cell.styles.fillColor = LIGHT;
        }
      }
    });

    const notes = rows.filter((r) => r.planNote);
    if (notes.length) {
      let y = lastTableY(doc) + 8;
      if (y > doc.internal.pageSize.getHeight() - 30) {
        doc.addPage("a4", "landscape");
        y = 16;
      }
      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      doc.setTextColor(...DARK);
      doc.text("How the days were split", MARGIN, y);
      autoTable(doc, {
        startY: y + 3,
        head: [["Project", "Explanation"]],
        body: notes.map((r) => [r.assignment.siteName || "-", r.planNote.replace(/₹/g, "Rs ")]),
        theme: "grid",
        margin: { left: MARGIN, right: MARGIN },
        styles: { ...TABLE_BODY_STYLES, fontSize: 7.5 },
        headStyles: { ...TABLE_HEAD_STYLES, fontSize: 7.5 },
        columnStyles: { 0: { cellWidth: 48 } }
      });
    }
  });

  // Footer on every page.
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `Generated ${formatDate(new Date().toISOString())}  ·  Page ${i} of ${pages}`,
      pageWidth(doc) - MARGIN,
      doc.internal.pageSize.getHeight() - 6,
      { align: "right" }
    );
  }

  const label = fileLabel ?? (people.length === 1 ? people[0][0].assignment.staffName : "All-Staff");
  doc.save(`Staff-Attendance-Plan-${sanitizeFilePart(label)}-${year}-${String(month).padStart(2, "0")}.pdf`);
}
