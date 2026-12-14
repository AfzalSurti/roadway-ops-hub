import { createHash } from "node:crypto";
import type { SubStaffClientCategory } from "@prisma/client";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";
import { subStaffRepository } from "../repositories/sub-staff.repository.js";
import { badRequest } from "../utils/errors.js";
import { isOpenSlotStaffName, subStaffService } from "./sub-staff.service.js";

type PlanRow = Awaited<ReturnType<typeof subStaffService.getPlanGrid>>[number];

const REASONS = {
  pending: {
    label: "Used MM not updated yet",
    why: "Months have passed since the last bill, but Used MM was not updated for them. At this month's planned days this work is probably done already, so this part is a paper loss.",
    fix: "Accounts: post the pending months to Used MM and update the last billed date. This part then disappears."
  },
  vacant: {
    label: "Nobody on the post",
    why: "The post is empty (to be named, or the person left), so its MM is not being used while the project time runs out.",
    fix: "Fill the post now: every further empty month loses one more MM. The MM already lost needs a second person on the post or an extension of time (EOT)."
  },
  shared: {
    label: "Person shared between sites",
    why: "One person covers several sites of the same client in one 30-day month, so each site gets fewer days than its MM needs.",
    fix: "Give one of the sites to another person of the same designation, so the loss stops growing. The MM already lost needs extra people or an extension of time (EOT)."
  },
  attendance: {
    label: "Fewer days used than time passed",
    why: "The person has used less MM than the months that have passed, for example by joining late or attending part-time.",
    fix: "Add a second person for the remaining months, or ask for an extension of time (EOT)."
  },
  contract: {
    label: "More MM approved than the period can hold",
    why: "The approved MM is more than the number of months in the period. One person can use only 1 MM a month, so the extra can't be used by one person.",
    fix: "Deploy two people together (with client approval), or ask for an extension of time (EOT)."
  }
} as const;
export type LossReason = keyof typeof REASONS;
const REASON_KEYS = Object.keys(REASONS) as LossReason[];

const round2 = (value: number) => Math.round((value || 0) * 100) / 100;
const normalized = (value: string) => value.replace(/\s+/g, " ").trim().toLowerCase();
const isVacant = (r: PlanRow) => r.assignment.status === "LEFT" || isOpenSlotStaffName(r.assignment.staffName);

/**
 * Splits one row's lost MM into reasons that add up to exactly that loss. A phase's loss is
 * balance − months left = (approved MM − period) + (months passed − used MM): the first part is the
 * contract, the second is time that went by without MM being used — because nobody was on the post,
 * the records are behind, the person is shared, or attendance was low.
 */
function splitLoss(row: PlanRow, sharesMonth: boolean): Record<LossReason, number> {
  const { assignment: a, metrics: m } = row;
  const mm: Record<LossReason, number> = { pending: 0, vacant: 0, shared: 0, attendance: 0, contract: 0 };

  const eotOnConstruction = a.eotAppliesTo === "CONSTRUCTION";
  const hasEotSplit = (a.mmEotConstruction || 0) + (a.mmEotDlp || 0) > 0;
  const eotCons = hasEotSplit ? a.mmEotConstruction || 0 : eotOnConstruction ? a.mmEot || 0 : 0;
  const eotDlp = hasEotSplit ? a.mmEotDlp || 0 : eotOnConstruction ? 0 : a.mmEot || 0;
  // Only a Total MM entered: computeMetrics counts it on the current phase's side, so do the same here.
  const totalOnly = a.mmConstruction + eotCons + a.mmDlp + eotDlp <= 0;
  const phases = [
    {
      loss: m.lossMmConstruction,
      current: m.currentPhase === "CONSTRUCTION",
      approved: totalOnly ? a.totalMm : a.mmConstruction + eotCons,
      period: a.constructionPeriodMonths + (eotOnConstruction ? a.eotMonths : 0)
    },
    {
      loss: m.lossMmDlp,
      current: m.currentPhase === "DLP",
      approved: totalOnly ? a.totalMm : a.mmDlp + eotDlp,
      period: a.dlpMonths + (eotOnConstruction ? 0 : a.eotMonths)
    }
  ];
  for (const phase of phases) {
    if (phase.loss <= 0) continue;
    // A phase that hasn't started has lost no time yet, so its loss can only come from the contract.
    const contract = phase.current ? Math.min(phase.loss, Math.max(0, phase.approved - phase.period)) : phase.loss;
    mm.contract += contract;
    let rest = phase.loss - contract;
    if (isVacant(row)) {
      mm.vacant += rest;
      continue;
    }
    const plannedShare = Math.min(1, (row.plannedDaysConstruction + row.plannedDaysDlp) / 30);
    const pending = Math.min(rest, Math.max(0, m.elapsedMonthsForMonth - m.billedMonthsTotal) * plannedShare);
    mm.pending += pending;
    rest -= pending;
    mm[sharesMonth ? "shared" : "attendance"] += rest;
  }
  return mm;
}

export const staffLossService = {
  /** Why MM will be lost this month, for one client or all — every figure calculated, none from AI. */
  async getReport(year: number, month: number, client?: SubStaffClientCategory) {
    const allRows = await subStaffService.getPlanGrid(year, month, { save: false });
    const rows = allRows.filter((r) => !client || r.assignment.clientCategory === client);

    // People sharing one 30-day month, and people with nothing left to do on any client's site.
    const sitesPerPerson = new Map<string, number>();
    const free = new Map<string, { name: string; designation: string; free: boolean }>();
    for (const r of allRows) {
      if (isVacant(r)) continue;
      const name = normalized(r.assignment.staffName);
      const key = `${r.assignment.clientCategory}|${name}`;
      sitesPerPerson.set(key, (sitesPerPerson.get(key) ?? 0) + 1);
      const person = free.get(name) ?? { name: r.assignment.staffName, designation: r.assignment.designation, free: true };
      free.set(name, { ...person, free: person.free && r.metrics.suggestedDaysPerMonth <= 0 });
    }
    const freePeople = [...free.values()].filter((p) => p.free);

    const items = rows
      .filter((r) => r.metrics.lossMmConstruction + r.metrics.lossMmDlp > 0)
      .map((r) => {
        const { assignment: a, metrics: m } = r;
        const split = splitLoss(r, (sitesPerPerson.get(`${a.clientCategory}|${normalized(a.staffName)}`) ?? 0) > 1);
        const mainReason = REASON_KEYS.reduce((best, k) => (split[k] > split[best] ? k : best));
        return {
          id: a.id,
          siteName: a.siteName,
          clientCategory: a.clientCategory,
          staffName: isVacant(r) ? (a.status === "LEFT" ? `${a.staffName} (left)` : "To be named") : a.staffName,
          designation: a.designation,
          rate: a.rate,
          lossMm: round2(m.lossMmConstruction + m.lossMmDlp),
          lossAmount: round2(m.lossAmountConstruction + m.lossAmountDlp),
          monthsLeft: m.phaseRemainingMonths,
          mainReason,
          split,
          suggestedPerson: null as string | null
        };
      })
      .sort((x, y) => y.lossAmount - x.lossAmount || y.lossMm - x.lossMm);

    // Biggest losses first, each free person offered once, only for their own designation.
    for (const item of items) {
      if (item.mainReason === "pending") continue;
      const index = freePeople.findIndex((p) => normalized(p.designation) === normalized(item.designation));
      if (index !== -1) item.suggestedPerson = freePeople.splice(index, 1)[0].name;
    }

    const reasons = REASON_KEYS.map((key) => ({
      key,
      ...REASONS[key],
      mm: round2(items.reduce((sum, i) => sum + i.split[key], 0)),
      amount: round2(items.reduce((sum, i) => sum + i.split[key] * i.rate, 0)),
      posts: items.filter((i) => i.mainReason === key).length
    })).sort((x, y) => y.amount - x.amount || y.mm - x.mm);
    const withoutRate = items.filter((i) => !i.rate);

    return {
      totalMm: round2(items.reduce((sum, i) => sum + i.lossMm, 0)),
      totalAmount: round2(items.reduce((sum, i) => sum + i.lossAmount, 0)),
      /** Rows with no rate entered: their MM is lost too, but can't be shown in rupees. */
      withoutRate: { posts: withoutRate.length, mm: round2(withoutRate.reduce((sum, i) => sum + i.lossMm, 0)) },
      reasons,
      items: items.map(({ split: _split, ...item }) => item)
    };
  },

  async getReportWithAdvice(year: number, month: number, client?: SubStaffClientCategory) {
    const report = await this.getReport(year, month, client);
    const saved = await subStaffRepository.getAiCache("loss-advice", cacheKey(year, month, client));
    return {
      ...report,
      advice: saved
        ? {
            ...(saved.payload as LossAdvice),
            savedAt: saved.updatedAt.toISOString(),
            stale: saved.fingerprint !== fingerprintOf(report)
          }
        : null
    };
  },

  /**
   * Asks the AI for an action plan from the calculated facts and saves it. One paid call each time this
   * runs — opening the report only reads the saved answer.
   */
  async generateAdvice(year: number, month: number, client?: SubStaffClientCategory) {
    if (!env.OPENROUTER_API_KEY) throw badRequest("AI isn't configured — set OPENROUTER_API_KEY on the server.");
    const report = await this.getReport(year, month, client);
    if (report.items.length === 0) throw badRequest("There is no potential loss this month, so there is nothing to advise on.");

    const systemPrompt = [
      "You advise the head of department of a highway consultancy on avoiding lost man-months (MM).",
      "MM = one person working one month. Loss = MM approved by the client that can't be used before the project period ends.",
      "The figures and reasons given are already calculated and correct: don't recalculate, change or add figures, and don't invent names or sites.",
      "'Used MM not updated yet' is a records problem, not real loss — the action for it is updating records, never deploying people.",
      "For the other reasons one full-time person can no longer use the lost MM. It is recovered only by more than one person on the post (client approval needed) or an extension of time (EOT). Filling an empty post stops the loss growing.",
      "Give 3 to 6 actions, the most money first. Each must be specific: which sites and designations, who should act, and what to do. Name a free person only where one is listed.",
      "Write short, simple English for a reader whose first language is not English.",
      "Respond with JSON only, exactly:",
      '{"summary": "2 or 3 sentences: the main reasons and what to do first", "actions": [{"title": "short action", "detail": "1 to 3 sentences", "sites": ["exact site names from the list"]}]}'
    ].join("\n");
    const rupees = (value: number) => `Rs ${Math.round(value).toLocaleString("en-IN")}`;
    const userPrompt = [
      `Month: ${month}/${year}. Client: ${client ?? "all"}. Total potential loss: ${rupees(report.totalAmount)} (${report.totalMm} MM).`,
      "Reasons:",
      ...report.reasons.filter((r) => r.mm > 0).map((r) => `- ${r.label}: ${rupees(r.amount)}, ${r.mm} MM. ${r.why}`),
      "Biggest losses:",
      ...report.items.slice(0, 20).map(
        (i) =>
          `- Site: ${i.siteName} | Post: ${i.designation} | Person: ${i.staffName} | Loss: ${rupees(i.lossAmount)}, ${i.lossMm} MM | ` +
          `Months left: ${i.monthsLeft} | Main reason: ${REASONS[i.mainReason].label}` +
          (i.suggestedPerson ? ` | Free person, same designation: ${i.suggestedPerson}` : "")
      )
    ].join("\n");

    let advice: LossAdvice | null = null;
    try {
      const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.OPENROUTER_API_KEY}` },
        body: JSON.stringify({
          model: env.OPENROUTER_MODEL,
          temperature: 0.2,
          response_format: { type: "json_object" },
          messages: [
            { role: "system", content: systemPrompt },
            { role: "user", content: userPrompt }
          ]
        })
      });
      if (!response.ok) throw new Error(`OpenRouter answered ${response.status}`);
      const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = payload.choices?.[0]?.message?.content ?? "";
      advice = readAdvice(content, new Set(report.items.map((i) => i.siteName)));
    } catch (error) {
      logger.warn({ err: error }, "OpenRouter loss advice failed");
    }
    if (!advice) throw badRequest("The AI service didn't give a usable answer — please try again.");

    const saved = await subStaffRepository.saveAiCache("loss-advice", cacheKey(year, month, client), fingerprintOf(report), advice);
    return { ...advice, savedAt: saved.updatedAt.toISOString(), stale: false };
  }
};

type LossAdvice = { summary: string; actions: Array<{ title: string; detail: string; sites: string[] }> };

function cacheKey(year: number, month: number, client?: SubStaffClientCategory) {
  return `${client ?? "ALL"}|${year}-${month}`;
}

/** Changes whenever the loss figures do, so a saved plan can be marked out of date. */
function fingerprintOf(report: Awaited<ReturnType<typeof staffLossService.getReport>>) {
  return createHash("sha1")
    .update(JSON.stringify(report.items.map((i) => [i.id, i.lossAmount, i.lossMm, i.mainReason])))
    .digest("hex");
}

/** Reads the AI's JSON, keeping only sites that are really in the report. */
function readAdvice(content: string, knownSites: Set<string>): LossAdvice | null {
  const parsed = JSON.parse(content.slice(content.indexOf("{"), content.lastIndexOf("}") + 1)) as {
    summary?: unknown;
    actions?: Array<{ title?: unknown; detail?: unknown; sites?: unknown }>;
  };
  const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
    .filter((a) => a.title && a.detail)
    .slice(0, 6)
    .map((a) => ({
      title: String(a.title),
      detail: String(a.detail),
      sites: (Array.isArray(a.sites) ? a.sites : []).map(String).filter((s) => knownSites.has(s))
    }));
  return parsed.summary && actions.length ? { summary: String(parsed.summary), actions } : null;
}
