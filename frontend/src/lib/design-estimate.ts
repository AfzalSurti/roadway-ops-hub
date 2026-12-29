/**
 * Detailed Design estimate, as in the DDCS Quotation Excel ("Estimate" sheet fed by "SCH-B & C"):
 *  - per-km items: rate × project length (survey, traffic, geometric design, drafting, furniture...)
 *  - lump sums (pavement design)
 *  - structures: design charges = nos × rate; geotechnical = boreholes × depth (m) × borehole rate per Rm
 *  - miscellaneous works: quantity × rate (toll plaza, drains, junctions, bus bays...)
 * Design charges ÷ length = rate per km; rounded up, plus the additional expenses %, × length = the amount.
 * Every label, quantity and rate can be changed for each project.
 */

export type PerKmItem = { label: string; rate: number };
export type LumpItem = { label: string; amount: number };
export type StructureItem = { label: string; count: number; rate: number; boreholes: number; depth: number };
export type MiscItem = { label: string; qty: number; unit: string; rate: number };

export type DesignEstimateData = {
  /** Borehole charge per running metre (soil / rock) */
  boreRate: number;
  /** Additional expenses on the rate per km, in % */
  additionalPercent: number;
  perKm: PerKmItem[];
  lumpSum: LumpItem[];
  structures: StructureItem[];
  misc: MiscItem[];
};

export type DesignEstimatePayload = {
  nameOfWork: string;
  partyName: string;
  partyAddress: string;
  department: string;
  state: string;
  lengthKm: number;
  data: DesignEstimateData;
  estimatedAmount: number;
  quotedFee: number;
};

export type DesignEstimateItem = DesignEstimatePayload & {
  id: string;
  quotationId: string | null;
  quotation: { id: string; quotationNo: string; quotationDate: string; amount: number; status: string } | null;
  createdAt: string;
  updatedAt: string;
};

/** The rates of the DDCS Quotation Excel. */
export function defaultEstimateData(): DesignEstimateData {
  return {
    boreRate: 3000,
    additionalPercent: 10,
    perKm: [
      { label: "Survey", rate: 25000 },
      { label: "FWD", rate: 0 },
      { label: "Condition Survey", rate: 0 },
      { label: "Traffic", rate: 5000 },
      { label: "Geometric Design", rate: 15000 },
      { label: "Drafting", rate: 15000 },
      { label: "Furniture", rate: 15000 }
    ],
    lumpSum: [{ label: "Pavement Design", amount: 200000 }],
    structures: [
      { label: "ROB", count: 0, rate: 0, boreholes: 0, depth: 0 },
      { label: "VUP/LVUP", count: 0, rate: 250000, boreholes: 0, depth: 25 },
      { label: "Box VUP", count: 0, rate: 0, boreholes: 0, depth: 0 },
      { label: "Pipe Culvert", count: 0, rate: 5000, boreholes: 0, depth: 0 },
      { label: "Box Culvert", count: 0, rate: 5000, boreholes: 0, depth: 0 },
      { label: "Slab Culvert", count: 0, rate: 7500, boreholes: 0, depth: 0 },
      { label: "Major Bridge", count: 0, rate: 350000, boreholes: 0, depth: 20 },
      { label: "Minor Bridge", count: 0, rate: 50000, boreholes: 0, depth: 15 }
    ],
    misc: [
      { label: "Toll Plaza", qty: 0, unit: "Nos", rate: 100000 },
      { label: "FOB", qty: 0, unit: "Nos", rate: 50000 },
      { label: "Rest Area", qty: 0, unit: "Nos", rate: 0 },
      { label: "Open Lined Drain", qty: 0, unit: "Km", rate: 10000 },
      { label: "Drain cum Footpath", qty: 0, unit: "Km", rate: 15000 },
      { label: "RCC Covered Drain", qty: 0, unit: "Km", rate: 10000 },
      { label: "Major Intersection", qty: 0, unit: "Nos", rate: 15000 },
      { label: "Minor Intersection", qty: 0, unit: "Nos", rate: 5000 },
      { label: "Retaining Wall", qty: 0, unit: "m", rate: 150 },
      { label: "Crash Barrier", qty: 0, unit: "m", rate: 0 },
      { label: "Truck Lay-byes", qty: 0, unit: "Nos", rate: 4000 },
      { label: "Bus Bay cum Bus Shelters", qty: 0, unit: "Nos", rate: 3000 },
      { label: "Bus Shelters in Junction", qty: 0, unit: "Nos", rate: 0 }
    ]
  };
}

export function emptyEstimate(): DesignEstimatePayload {
  return { nameOfWork: "", partyName: "", partyAddress: "", department: "", state: "", lengthKm: 0, data: defaultEstimateData(), estimatedAmount: 0, quotedFee: 0 };
}

const n = (value: number) => (Number.isFinite(value) ? value : 0);
const round2 = (value: number) => Math.round(value * 100) / 100;

export const geotechOf = (s: StructureItem, boreRate: number) => n(s.boreholes) * n(s.depth) * n(boreRate);

/** All the figures of an estimate, as the Excel works them out. */
export function computeEstimate(lengthKm: number, data: DesignEstimateData) {
  const length = n(lengthKm);
  const perKm = data.perKm.reduce((sum, item) => sum + n(item.rate) * length, 0);
  const lumpSum = data.lumpSum.reduce((sum, item) => sum + n(item.amount), 0);
  const geotech = data.structures.reduce((sum, s) => sum + geotechOf(s, data.boreRate), 0);
  const structures = data.structures.reduce((sum, s) => sum + n(s.count) * n(s.rate), 0);
  const misc = data.misc.reduce((sum, m) => sum + n(m.qty) * n(m.rate), 0);
  const designCharges = round2(perKm + lumpSum + geotech + structures + misc);
  const factor = 1 + n(data.additionalPercent) / 100;
  // Without a length there is no rate per km: the additional expenses go on the total.
  const ratePerKm = length > 0 ? designCharges / length : 0;
  const ratePerKmWithAdditional = length > 0 ? round2(Math.ceil(ratePerKm) * factor) : 0;
  const amount = length > 0 ? round2(ratePerKmWithAdditional * length) : round2(designCharges * factor);
  return { perKm: round2(perKm), lumpSum: round2(lumpSum), geotech: round2(geotech), structures: round2(structures), misc: round2(misc), designCharges, ratePerKm: round2(ratePerKm), ratePerKmWithAdditional, amount };
}
