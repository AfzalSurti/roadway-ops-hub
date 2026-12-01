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

type ClashEntry = { staffName: string; assignments: Array<{ id: string; siteName: string; designation: string; rate: number }> };

/** What to do with one person on one site this month, from the same 30-day split the planner uses. */
function siteVerdict(row: SubStaffPlanRow) {
  const m = row.metrics;
  const needed = Math.min(30, m.suggestedDaysPerMonth);
  const given = row.recommendedDaysConstruction + row.recommendedDaysDlp;
  if (m.currentPhase === "COMPLETED") return { needed: 0, given, verdict: "Release — project period is over" };
  if (needed <= 0) return { needed: 0, given, verdict: "Release — no MM balance left here" };
  if (!row.autoPlanned) return { needed, given, verdict: `Stay — confirmed at ${given.toFixed(1)} days` };
  if (given + 0.05 >= needed) return { needed, given, verdict: "Stay — fully covered" };
  const short = needed - given;
  return {
    needed,
    given,
    verdict: `Replace / add support — short ${short.toFixed(1)} days/month; deploy another ${row.assignment.designation || "person"} here`
  };
}

/**
 * Report of staff on multiple designations/sites for one month: per person, every site with what it
 * needs, what the 30-day split can give, and whether to keep them there or bring in a replacement —
 * plus an overall verdict per person. Built from the plan grid, so it matches the Planning tab.
 */
export function downloadClashReport(year: number, month: number, clashes: ClashEntry[], planRows: SubStaffPlanRow[]) {
  if (clashes.length === 0) return;
  const doc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
  const monthLabel = new Date(year, month - 1, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const rowsById = new Map(planRows.map((r) => [r.assignment.id, r]));

  const people = clashes.map((c) => {
    const rows = c.assignments
      .map((a) => rowsById.get(a.id))
      .filter((r): r is SubStaffPlanRow => Boolean(r))
      .sort((a, b) => (a.priorityRank ?? 999) - (b.priorityRank ?? 999));
    const verdicts = rows.map((r) => ({ row: r, ...siteVerdict(r) }));
    const needed = verdicts.reduce((s, v) => s + v.needed, 0);
    const given = verdicts.reduce((s, v) => s + v.given, 0);
    const short = verdicts.filter((v) => v.verdict.startsWith("Replace"));
    const overall =
      needed <= 0
        ? "Free for deployment — no MM left to plan on any of these sites"
        : short.length === 0
          ? `Can handle all sites — needs ${needed.toFixed(1)} of 30 days`
          : `Overloaded — needs ${needed.toFixed(1)} days/month; bring in a replacement on: ${short.map((v) => v.row.assignment.siteName).join(", ")}`;
    return { staffName: c.staffName, verdicts, needed, given, overall, overloaded: short.length > 0, free: needed <= 0 };
  });

  const overloaded = people.filter((p) => p.overloaded).length;
  const free = people.filter((p) => p.free).length;
  drawHeader(doc, "Multiple Designation / Site Report", `${monthLabel} — staff working on 2 or more sites`);
  drawSummaryStrip(
    doc,
    `${people.length} staff   |   ${overloaded} overloaded (replacement suggested)   |   ${free} free for deployment   |   ${people.length - overloaded - free} manageable`
  );

  // Summary: one line per person.
  autoTable(doc, {
    startY: 40,
    head: [["Staff Name", "Sites", "Days Needed", "Days Planned", "Suggestion"]],
    body: people.map((p) => [p.staffName, String(p.verdicts.length), p.needed.toFixed(1), p.given.toFixed(1), p.overall]),
    theme: "grid",
    margin: { left: MARGIN, right: MARGIN },
    styles: { ...TABLE_BODY_STYLES, fontSize: 7.5 },
    headStyles: { ...TABLE_HEAD_STYLES, fontSize: 7.5 },
    columnStyles: {
      0: { cellWidth: 45 },
      1: { halign: "right", cellWidth: 14 },
      2: { halign: "right", cellWidth: 22 },
      3: { halign: "right", cellWidth: 22 }
    },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 4) return;
      const p = people[data.row.index];
      data.cell.styles.textColor = p.overloaded ? [185, 28, 28] : p.free ? [4, 120, 87] : DARK;
      data.cell.styles.fontStyle = p.overloaded || p.free ? "bold" : "normal";
    }
  });

  // Detail: every site per person.
  doc.addPage("a4", "landscape");
  drawHeader(doc, "Site-wise Detail", `${monthLabel} — what each site needs and the suggestion`);
  const body: string[][] = [];
  for (const p of people) {
    p.verdicts.forEach((v, i) => {
      const m = v.row.metrics;
      const balance = m.currentPhase === "DLP" ? m.staffBalanceMmDlp : m.staffBalanceMmConstruction;
      body.push([
        i === 0 ? p.staffName : "",
        v.row.assignment.siteName,
        v.row.assignment.designation || "-",
        money(v.row.assignment.rate),
        PHASE_LABEL[m.currentPhase] ?? "-",
        balance.toFixed(2),
        m.phaseRemainingMonths.toFixed(2),
        v.needed.toFixed(1),
        v.given.toFixed(1),
        v.verdict
      ]);
    });
  }
  autoTable(doc, {
    startY: 28,
    head: [["Staff", "Project", "Designation", "Rate", "Phase", "Balance MM", "Months Left", "Needs (days)", "Planned (days)", "Suggestion"]],
    body,
    theme: "grid",
    margin: { left: MARGIN, right: MARGIN },
    styles: { ...TABLE_BODY_STYLES, fontSize: 7 },
    headStyles: { ...TABLE_HEAD_STYLES, fontSize: 7 },
    columnStyles: {
      0: { cellWidth: 32, fontStyle: "bold" },
      1: { cellWidth: 42 },
      3: { halign: "right" },
      5: { halign: "right" },
      6: { halign: "right" },
      7: { halign: "right" },
      8: { halign: "right" },
      9: { cellWidth: 70 }
    },
    didParseCell: (data) => {
      if (data.section !== "body" || data.column.index !== 9) return;
      const text = String(data.cell.raw ?? "");
      if (text.startsWith("Replace")) data.cell.styles.textColor = [185, 28, 28];
      else if (text.startsWith("Release")) data.cell.styles.textColor = [107, 114, 128];
      else data.cell.styles.textColor = [4, 120, 87];
    }
  });

  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i += 1) {
    doc.setPage(i);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(107, 114, 128);
    doc.text(
      `Days needed = balance MM / months left x 30 (max 30). Planned = this month's 30-day split across the person's sites.  ·  Generated ${formatDate(new Date().toISOString())}  ·  Page ${i} of ${pages}`,
      pageWidth(doc) - MARGIN,
      doc.internal.pageSize.getHeight() - 6,
      { align: "right" }
    );
  }
  doc.save(`Multiple-Designation-Report-${year}-${String(month).padStart(2, "0")}.pdf`);
}
