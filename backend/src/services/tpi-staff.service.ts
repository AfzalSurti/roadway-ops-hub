import { createHash } from "node:crypto";
import { tpiStaffRepository } from "../repositories/tpi-staff.repository.js";
import { subStaffRepository } from "../repositories/sub-staff.repository.js";
import { computeMetrics, normalizeStaffName, remainingMmBySide, subStaffService } from "./sub-staff.service.js";
import { badRequest, notFound } from "../utils/errors.js";
import { env } from "../config/env.js";
import { logger } from "../config/logger.js";

function cleanText(value: string | undefined | null) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

// Company titles ("Senior Horticulturist", "ENGINEER HIGHWAY", ...) rarely match the register's
// designations word for word ("HORTICULTURE EXPERT", "AHE", ...), so both are mapped onto a few
// discipline families for the rule-based fallback.
const DISCIPLINES: Array<{ family: string; patterns: RegExp[] }> = [
  { family: "horticulture", patterns: [/horticult/] },
  { family: "safety", patterns: [/safety/] },
  { family: "highway", patterns: [/highway/, /\bahe\b/, /\bhe\b/, /road\b(?!.*safety)/] },
  { family: "cad", patterns: [/\bcad\b/, /draft/, /detailer/] },
  { family: "bridge", patterns: [/bridge/, /structur/] },
  { family: "environment", patterns: [/environment/] },
  { family: "toll", patterns: [/toll/, /htms/, /atms/, /\bits\b/] },
  { family: "electrical", patterns: [/electric/, /\bele\b/] },
  { family: "survey", patterns: [/survey/] },
  { family: "quantity", patterns: [/\bqs\b/, /quantity/] },
  { family: "accounts", patterns: [/account/, /cashier/] },
  { family: "admin", patterns: [/admin/, /office/, /secretary/, /coordinator/] },
  { family: "material", patterns: [/material/, /quality/, /\blab\b/] }
];
const GENERIC_WORDS = new Set([
  "senior", "sr", "junior", "jr", "assistant", "asst", "engineer", "eng", "expert", "manager", "executive",
  "chief", "deputy", "the", "and", "cum", "site", "team", "leader", "officer"
]);

function disciplinesOf(designation: string) {
  const text = designation.toLowerCase();
  return new Set(DISCIPLINES.filter((d) => d.patterns.some((p) => p.test(text))).map((d) => d.family));
}

export function designationScore(a: string, b: string) {
  if (a.trim() && a.replace(/\s+/g, " ").trim().toLowerCase() === b.replace(/\s+/g, " ").trim().toLowerCase()) return 10;
  const da = disciplinesOf(a);
  const db = disciplinesOf(b);
  let score = 0;
  for (const f of da) if (db.has(f)) score += 3;
  const words = (s: string) =>
    new Set(s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3 && !GENERIC_WORDS.has(w)).map((w) => w.slice(0, 5)));
  const wb = words(b);
  for (const w of words(a)) if (wb.has(w)) score += 1;
  return score;
}

type Suggestion = {
  openSlotAssignmentId: string | null;
  /** "open": an unfilled TO BE NAME row. "vacated": someone Left with MM balance still unused. */
  slotKind?: "open" | "vacated";
  /** For a vacated position: who left it and the MM still available on it. */
  vacatedBy?: string;
  balanceMm?: number;
  siteName: string;
  designation: string;
  rate: number;
  phase: string;
  reason: string;
};

type PlacementPayload = { summary: string; suggestions: Suggestion[]; source: "ai" | "rules" };

/**
 * True when a Left person's position is already covered: some active record — a replacement, someone
 * else in that designation, or the auto "TO BE NAME" slot opened when they left — holds the same
 * project + designation. Same rule as the auto open-slot logic, so one leftover balance is never
 * offered twice (once as the vacated row and once as its open slot).
 */
function isReplaced(
  left: { id: string; siteName: string; projectId: string | null; designation: string },
  active: Array<{ id: string; siteName: string; projectId: string | null; designation: string }>
) {
  return active.some((r) => {
    if (r.id === left.id) return false;
    const sameProject = left.projectId
      ? r.projectId === left.projectId
      : r.siteName.trim().toLowerCase() === left.siteName.trim().toLowerCase();
    return sameProject && r.designation.trim().toLowerCase() === left.designation.trim().toLowerCase();
  });
}

/**
 * Everything a placement suggestion looks at for one person, plus a fingerprint so a saved answer can
 * be flagged out of date once the person's designation, projects or the available positions change.
 * Available positions are unfilled "TO BE NAME" rows and vacated ones — someone Left with MM balance
 * still unused on a project that's still running, and not yet replaced.
 */
async function placementInputsFor(person: { name: string; designation: string }) {
  const all = await subStaffRepository.list({});
  const assignments = all.filter((r) => r.status === "ACTIVE");
  const asOf = new Date();
  const key = normalizeStaffName(person.name);
  const current = assignments.filter((r) => normalizeStaffName(r.staffName) === key);

  const openRows = assignments.filter((r) => subStaffService._isOpenSlotName(r.staffName));
  const vacatedRows = all.filter(
    (r) =>
      r.status === "LEFT" &&
      r.totalMm - r.usedMm > 0 &&
      normalizeStaffName(r.staffName) !== key &&
      !subStaffService._isOpenSlotName(r.staffName) &&
      !isReplaced(r, assignments)
  );
  const openSlots = [
    ...openRows.map((r) => ({ row: r, kind: "open" as const })),
    ...vacatedRows.map((r) => ({ row: r, kind: "vacated" as const }))
  ]
    .map((s) => ({ ...s, metrics: computeMetrics(s.row, asOf) }))
    .filter((s) => s.metrics.currentPhase !== "COMPLETED");

  // Sites still running, with the designations already on them — for "this site has no X yet" ideas.
  const sites = new Map<string, { siteName: string; phase: string; designations: Set<string> }>();
  for (const r of assignments) {
    const phase = computeMetrics(r, asOf).currentPhase;
    if (phase === "COMPLETED") continue;
    const k = r.siteName.trim().toLowerCase();
    const entry = sites.get(k) ?? { siteName: r.siteName, phase, designations: new Set<string>() };
    if (!subStaffService._isOpenSlotName(r.staffName)) entry.designations.add(r.designation);
    sites.set(k, entry);
  }

  const fingerprint = createHash("sha1")
    .update(
      JSON.stringify([
        person.designation,
        current.map((r) => [r.id, round2(r.totalMm - r.usedMm)]).sort(),
        openSlots.map((s) => [s.row.id, s.kind, s.row.designation, s.row.rate, s.metrics.currentPhase]).sort()
      ])
    )
    .digest("hex");
  return { member: person, current, openSlots, sites: [...sites.values()], fingerprint };
}

function round2(value: number) {
  return Math.round((value || 0) * 100) / 100;
}

async function placementInputs(memberId: string) {
  const member = await tpiStaffRepository.findById(memberId);
  if (!member) throw notFound("Roster entry not found");
  return placementInputsFor({ name: member.name, designation: member.designation });
}

/** For someone known only from the staff register: their designation is the one they hold most. */
async function staffPlacementInputs(staffName: string) {
  const key = normalizeStaffName(staffName);
  const rows = (await subStaffRepository.list({})).filter((r) => normalizeStaffName(r.staffName) === key);
  if (rows.length === 0) throw notFound("No staff records found for this person");
  const counts = new Map<string, number>();
  for (const r of rows) if (r.designation) counts.set(r.designation, (counts.get(r.designation) ?? 0) + 1);
  const designation = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
  return placementInputsFor({ name: rows[0].staffName, designation });
}

type PlacementInputs = Awaited<ReturnType<typeof placementInputsFor>>;

function slotFields(s: PlacementInputs["openSlots"][number]) {
  return {
    openSlotAssignmentId: s.row.id,
    slotKind: s.kind,
    vacatedBy: s.kind === "vacated" ? s.row.staffName : undefined,
    balanceMm: s.kind === "vacated" ? round2(s.row.totalMm - s.row.usedMm) : undefined,
    siteName: s.row.siteName,
    designation: s.row.designation,
    rate: s.row.rate,
    phase: s.metrics.currentPhase
  };
}

export const tpiStaffService = {
  /**
   * The roster, each person with the projects they're on in the staff register (matched by name) —
   * so anyone not on any project yet stands out.
   */
  async list() {
    const [members, assignments] = await Promise.all([tpiStaffRepository.list(), subStaffRepository.list({})]);
    const asOf = new Date();
    const byName = new Map<string, typeof assignments>();
    for (const row of assignments) {
      const key = normalizeStaffName(row.staffName);
      const list = byName.get(key) ?? [];
      list.push(row);
      byName.set(key, list);
    }
    return members.map((m) => {
      const rows = byName.get(normalizeStaffName(m.name)) ?? [];
      const active = rows.filter((r) => r.status === "ACTIVE");
      return {
        id: m.id,
        srNo: m.srNo,
        name: m.name,
        designation: m.designation,
        remark: m.remark,
        projectCount: new Set(active.map((r) => r.siteName.trim().toLowerCase())).size,
        assignments: rows.map((r) => ({
          id: r.id,
          siteName: r.siteName,
          designation: r.designation,
          status: r.status,
          currentPhase: computeMetrics(r, asOf).currentPhase
        }))
      };
    });
  },

  async create(payload: { name: string; designation?: string; remark?: string }) {
    const name = cleanText(payload.name);
    if (!name) throw badRequest("Name is required");
    const nameKey = normalizeStaffName(name);
    if (await tpiStaffRepository.findByNameKey(nameKey)) throw badRequest(`${name} is already on the roster`);
    const srNo = (await tpiStaffRepository.maxSrNo()) + 1;
    return tpiStaffRepository.create({
      name,
      nameKey,
      designation: cleanText(payload.designation),
      remark: cleanText(payload.remark),
      srNo
    });
  },

  async update(id: string, payload: { name?: string; designation?: string; remark?: string }) {
    const existing = await tpiStaffRepository.findById(id);
    if (!existing) throw notFound("Roster entry not found");
    const data: { name?: string; nameKey?: string; designation?: string; remark?: string } = {};
    if (payload.name !== undefined) {
      const name = cleanText(payload.name);
      if (!name) throw badRequest("Name is required");
      const nameKey = normalizeStaffName(name);
      const clash = await tpiStaffRepository.findByNameKey(nameKey);
      if (clash && clash.id !== id) throw badRequest(`${name} is already on the roster`);
      data.name = name;
      data.nameKey = nameKey;
    }
    if (payload.designation !== undefined) data.designation = cleanText(payload.designation);
    if (payload.remark !== undefined) data.remark = cleanText(payload.remark);
    return tpiStaffRepository.update(id, data);
  },

  async remove(id: string) {
    const existing = await tpiStaffRepository.findById(id);
    if (!existing) throw notFound("Roster entry not found");
    await tpiStaffRepository.delete(id);
  },

  /** Re-importable: matched by name, so existing people are updated (designation only when the file
   * has one) and only new names are added. */
  async importRows(rows: Array<{ srNo?: number | null; name: string; designation?: string }>) {
    let created = 0;
    let updated = 0;
    let skipped = 0;
    let nextSr = (await tpiStaffRepository.maxSrNo()) + 1;
    for (const row of rows) {
      const name = cleanText(row.name);
      if (!name) {
        skipped += 1;
        continue;
      }
      const nameKey = normalizeStaffName(name);
      const designation = cleanText(row.designation);
      const existing = await tpiStaffRepository.findByNameKey(nameKey);
      if (existing) {
        const data: { designation?: string; srNo?: number } = {};
        if (designation && designation !== existing.designation) data.designation = designation;
        if (row.srNo && row.srNo !== existing.srNo) data.srNo = row.srNo;
        if (Object.keys(data).length) {
          await tpiStaffRepository.update(existing.id, data);
          updated += 1;
        } else {
          skipped += 1;
        }
      } else {
        await tpiStaffRepository.create({ name, nameKey, designation, srNo: row.srNo ?? nextSr++ });
        created += 1;
      }
    }
    return { created, updated, skipped };
  },

  /** Designation-matching suggestions — used when the AI isn't configured or doesn't answer. */
  _ruleSuggestions(inputs: PlacementInputs): PlacementPayload {
    const { member, openSlots } = inputs;
    const ranked = openSlots
      .map((s) => ({ s, score: designationScore(member.designation, s.row.designation) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score || a.s.metrics.phaseRemainingMonths - b.s.metrics.phaseRemainingMonths || b.s.row.rate - a.s.row.rate)
      .slice(0, 3);
    if (ranked.length === 0) {
      return {
        source: "rules",
        summary: `No open or vacated position matches the designation "${member.designation}" right now.`,
        suggestions: []
      };
    }
    return {
      source: "rules",
      summary: `Open / vacated positions whose designation matches "${member.designation}", best match and soonest-ending first.`,
      suggestions: ranked.map(({ s }) => ({
        ...slotFields(s),
        reason:
          (s.kind === "vacated"
            ? `${s.row.staffName} left with ${round2(s.row.totalMm - s.row.usedMm)} MM unused — ${s.row.designation} needed`
            : `Open ${s.row.designation} position`) +
          `, ${s.metrics.currentPhase === "DLP" ? "DLP" : "Construction"} period with ${s.metrics.phaseRemainingMonths.toFixed(1)} months left.`
      }))
    };
  },

  async _aiSuggestions(inputs: PlacementInputs): Promise<PlacementPayload | null> {
    if (!env.OPENROUTER_API_KEY) return null;
    const { member, current, openSlots, sites } = inputs;
    const slotLines = openSlots
      .slice(0, 60)
      .map(
        (s) =>
          `- openSlotId=${s.row.id} | ${s.kind === "vacated" ? `VACATED by ${s.row.staffName} (left, ${round2(s.row.totalMm - s.row.usedMm)} MM unused)` : "UNFILLED (TO BE NAME)"} | ` +
          `Project: ${s.row.siteName} | Designation: ${s.row.designation} | Rate: ${s.row.rate} | ` +
          `Phase: ${s.metrics.currentPhase} | Months left in phase: ${s.metrics.phaseRemainingMonths.toFixed(1)}`
      )
      .join("\n");
    const siteLines = sites
      .slice(0, 50)
      .map((s) => `- ${s.siteName} (${s.phase}): has ${[...s.designations].join(", ") || "no named staff"}`)
      .join("\n");
    const systemPrompt = [
      "You help an infrastructure consultancy place its employees on highway projects.",
      "Given one employee's company designation, suggest up to 3 places they fit, best first.",
      "Strongly prefer the listed open positions (unfilled 'TO BE NAME' slots, or VACATED slots where someone left",
      "with man-months still unused) whose designation matches the",
      "employee's discipline — company titles differ from project titles (e.g. 'Senior Horticulturist' fits",
      "'HORTICULTURE EXPERT', 'Engineer Highway' fits 'AHE'). Among matches prefer fewer months left and higher",
      "rate. Only if no open position fits, you may suggest a running project that lacks that designation, with",
      "openSlotId null. Never suggest a role outside the employee's discipline; if nothing fits, return none.",
      "Respond with JSON only, exactly:",
      '{"summary": "one or two plain sentences", "suggestions": [{"openSlotId": "id or null", "siteName": "...",',
      ' "designation": "...", "reason": "short reason"}]}'
    ].join("\n");
    const userPrompt =
      `Employee: ${member.name}\nCompany designation: ${member.designation}\n` +
      `Currently on: ${current.map((r) => `${r.siteName} (${r.designation})`).join("; ") || "no project"}\n\n` +
      `Open positions:\n${slotLines || "(none)"}\n\nRunning projects:\n${siteLines || "(none)"}`;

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
      if (!response.ok) {
        logger.warn({ status: response.status }, "OpenRouter placement request failed");
        return null;
      }
      const payload = (await response.json()) as { choices?: Array<{ message?: { content?: string } }> };
      const content = payload.choices?.[0]?.message?.content ?? "";
      const start = content.indexOf("{");
      const end = content.lastIndexOf("}");
      if (start === -1 || end <= start) return null;
      const parsed = JSON.parse(content.slice(start, end + 1)) as {
        summary?: string;
        suggestions?: Array<{ openSlotId?: string | null; siteName?: string; designation?: string; reason?: string }>;
      };
      const slotsById = new Map(openSlots.map((s) => [s.row.id, s]));
      const suggestions: Suggestion[] = [];
      for (const s of parsed.suggestions ?? []) {
        const slot = s.openSlotId ? slotsById.get(s.openSlotId) : undefined;
        if (slot) {
          suggestions.push({ ...slotFields(slot), reason: String(s.reason ?? "") });
        } else if (s.siteName && sites.some((x) => x.siteName.trim().toLowerCase() === s.siteName!.trim().toLowerCase())) {
          // Only keep project ideas for sites that actually exist — never something the AI invented.
          const site = sites.find((x) => x.siteName.trim().toLowerCase() === s.siteName!.trim().toLowerCase())!;
          suggestions.push({
            openSlotAssignmentId: null,
            siteName: site.siteName,
            designation: String(s.designation ?? member.designation),
            rate: 0,
            phase: site.phase,
            reason: String(s.reason ?? "")
          });
        }
      }
      return { source: "ai", summary: String(parsed.summary ?? ""), suggestions: suggestions.slice(0, 3) };
    } catch (error) {
      logger.warn({ err: error }, "OpenRouter placement suggestion unavailable");
      return null;
    }
  },

  async _cachedPlacement(kind: string, cacheKey: string, inputs: PlacementInputs, regenerate: boolean) {
    if (!inputs.member.designation) {
      throw badRequest("Add this person's designation first — suggestions are matched by designation.");
    }
    if (!regenerate) {
      const saved = await subStaffRepository.getAiCache(kind, cacheKey);
      if (saved) {
        return {
          ...(saved.payload as PlacementPayload),
          savedAt: saved.updatedAt.toISOString(),
          stale: saved.fingerprint !== inputs.fingerprint,
          fromCache: true
        };
      }
    }
    const result = (await this._aiSuggestions(inputs)) ?? this._ruleSuggestions(inputs);
    const saved = await subStaffRepository.saveAiCache(kind, cacheKey, inputs.fingerprint, result);
    return { ...result, savedAt: saved.updatedAt.toISOString(), stale: false, fromCache: false };
  },

  async _savedPlacement(kind: string, cacheKey: string, inputs: PlacementInputs) {
    const saved = await subStaffRepository.getAiCache(kind, cacheKey);
    if (!saved) return { saved: null };
    return {
      saved: {
        ...(saved.payload as PlacementPayload),
        savedAt: saved.updatedAt.toISOString(),
        stale: saved.fingerprint !== inputs.fingerprint,
        fromCache: true
      }
    };
  },

  /**
   * Where this roster person could be placed, by designation. Saved per person and reused (no new AI
   * cost) until `regenerate` is set; `stale` flags a saved answer whose inputs have since changed.
   */
  async getPlacementSuggestion(memberId: string, regenerate = false) {
    return this._cachedPlacement("tpi-placement", memberId, await placementInputs(memberId), regenerate);
  },

  /** Saved placement suggestion only — never calls the AI. */
  async getSavedPlacementSuggestion(memberId: string) {
    return this._savedPlacement("tpi-placement", memberId, await placementInputs(memberId));
  },

  /** Same, for someone known by their staff-register name — e.g. a person whose MM is used up
   * everywhere and is free for deployment on another site in the same designation. */
  async getStaffPlacement(staffName: string, regenerate = false) {
    return this._cachedPlacement(
      "staff-placement",
      normalizeStaffName(staffName),
      await staffPlacementInputs(staffName),
      regenerate
    );
  },

  async getSavedStaffPlacement(staffName: string) {
    return this._savedPlacement("staff-placement", normalizeStaffName(staffName), await staffPlacementInputs(staffName));
  },

  /**
   * Puts a person into a suggested position. An unfilled TO BE NAME row is simply renamed to them; a
   * vacated one (someone Left with MM balance unused) gets a new record for them on the same project,
   * designation, rate and period, starting today with that unused balance — the Left record stays as
   * history and is marked as replaced, so the same balance can't be handed out twice.
   */
  async deployToSlot(slotAssignmentId: string, staffName: string) {
    const name = staffName.replace(/\s+/g, " ").trim();
    if (!name) throw badRequest("Staff name is required");
    const slot = await subStaffRepository.findById(slotAssignmentId);
    if (!slot) throw notFound("Position not found");
    if (slot.status === "ACTIVE" && subStaffService._isOpenSlotName(slot.staffName)) {
      return subStaffService.fillOpenSlot(slotAssignmentId, name);
    }
    if (slot.status !== "LEFT") throw badRequest("That position is already filled.");
    const balance = round2(slot.totalMm - slot.usedMm);
    if (balance <= 0) throw badRequest("No MM balance is left on that position.");
    const active = await subStaffRepository.list({ status: "ACTIVE" });
    if (isReplaced(slot, active)) throw badRequest(`${slot.staffName}'s position has already been taken over.`);
    const today = new Date().toISOString().slice(0, 10);
    const left = remainingMmBySide(slot);
    // The Left record's End Date is when that person left — use the project's own end date instead.
    const projectEnd = await subStaffService._projectEndDate(slot.siteName, slot.projectId);
    return subStaffService.create({
      siteName: slot.siteName,
      projectId: slot.projectId,
      clientCategory: slot.clientCategory,
      staffName: name,
      designation: slot.designation,
      coOrdinator: slot.coOrdinator,
      rate: slot.rate,
      constructionPeriodMonths: slot.constructionPeriodMonths,
      dlpMonths: slot.dlpMonths,
      eotMonths: slot.eotMonths,
      eotAppliesTo: slot.eotAppliesTo,
      totalPeriodMonths: slot.totalPeriodMonths,
      // Start Date is the project's commencement (it drives the phase); the joining date goes in the remark.
      startDate: slot.startDate ? slot.startDate.toISOString() : null,
      endDate: projectEnd,
      lastBilledMonth: slot.lastBilledMonth ? slot.lastBilledMonth.toISOString() : null,
      lastBilledDate: slot.lastBilledDate ? slot.lastBilledDate.toISOString() : null,
      mmConstruction: left.construction,
      mmDlp: left.dlp,
      mmEotConstruction: 0,
      mmEotDlp: 0,
      totalMm: round2(left.construction + left.dlp + left.unsplit),
      usedMm: 0,
      remark: `Replacement for ${slot.staffName} (joined ${today})`,
      status: "ACTIVE"
    });
  }
};
