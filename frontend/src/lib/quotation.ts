import type { QuotationDirection, QuotationItem, QuotationPaymentStage, QuotationPayload, QuotationScopeSection, QuotationStatus, QuotationTerms } from "@/lib/domain";
import { WORK_CATEGORY_OPTIONS } from "@/lib/domain";

export const QUOTATION_COMPANIES = [
  {
    code: "G",
    label: "Geo Designs & Research Pvt. Ltd.",
    payee: "Geo Designs & Research Pvt Ltd",
    address: "B-10, Krishna Industrial Estate, Opp. BIDC, Gorwa, Vadodara - 390016",
    gstNumber: "24AADCG0367L1ZM"
  },
  {
    code: "S",
    label: "Sai Geotechnical Lab",
    payee: "Sai Geotechnical Lab",
    address: "A-13, Basement, Panchratna Apartment, Subhanpura Road, Vadodara - 390016",
    gstNumber: ""
  }
] as const;

export const quotationCompany = (code: string) => QUOTATION_COMPANIES.find((c) => c.code === code) ?? QUOTATION_COMPANIES[0];

/** The scope of a Detailed Design quotation, as in the existing quotations. */
export const DD_SCOPE: QuotationScopeSection[] = [
  { title: "Mobilization and demobilization of equipment and personnel required to execute the job as per specification.", items: [] },
  {
    title: "Topography Survey",
    items: [
      "Chaining throughout the existing road.",
      "Traversing using Total Station for fixing up coordinates (Northing-Easting).",
      "Traversing using Auto Level for fixing up the levels.",
      "Collecting existing site details using Total Station like existing road centreline, road edge, ground levels, electric line, telephone line, bridges and culverts etc.",
      "Collecting cross section details at 20m interval up to ROW width for quantity calculation."
    ]
  },
  {
    title: "Geotechnical Investigation",
    items: [
      "Collecting soil samples by method of trial pit for crust design at 2 Km interval from road side.",
      "Conducting necessary testing of soil samples to ascertain CBR and other properties.",
      "Borehole Investigation upto required depth for exploration of subsoil strata, conducting tests to ascertain required soil properties."
    ]
  },
  {
    title: "Design of Pavement",
    items: ["Detailed traffic study and analysis", "Rigid and Flexible Pavement Design as per IRC 58-2015, IRC 37-2018 and IRC SP 84."]
  },
  {
    title: "Geometric Design",
    items: [
      "Design of horizontal alignment per IRC:38-1988 and IRC:73-2023",
      "Design of vertical alignment per IRC:SP:23-1993 and IRC:73-2023",
      "Design of Intersections",
      "Preparation of Plan & Profile Drawings"
    ]
  },
  {
    title: "Structure Design",
    items: ["Preparation of GAD for Structure", "Design of Structures", "Preparation of BOQ and BBS", "Preparation and submission of drawings"]
  },
  {
    title: "Design of Roadside Drainage",
    items: ["Drainage plan and arrangement details", "Hydraulic Design of Drain Sections", "Structural Design of Drain Sections"]
  },
  {
    title: "Design of Road Services",
    items: [
      "Design of road site facilities e.g., Toll Plaza, Rest Area, Bus Bay & Bus Shelters",
      "Drawings for Miscellaneous Items like Road Furniture including Sign Boards, Road Marking, As built drawings etc."
    ]
  }
];

const stage = (value: number, description: string): QuotationPaymentStage => ({ unit: "PERCENT", value, description });

/** Taxes and contacts of our letter, for a quotation or format that has none of its own. */
export const STANDARD_TAXES = ["GST will be applicable. The above stated rates are exclusive of taxes."];
export const STANDARD_CONTACTS = ["Mr Nirav Darji (8238098214)", "Mr Krunal Patel (9662529202)", "E-mail: gthpmc@gmail.com"];

/** The terms of the Detailed Design quotation (DDCS Quotation R1). */
export const DD_TERMS: QuotationTerms = {
  taxes: STANDARD_TAXES,
  notes: ["GDR will be eligible for Performance Bonus which is mutually decided by both the parties."],
  validity: [
    "Validity of above rates are for 30 days only.",
    "Above rates are for given length only, in case of variance rates will be revised accordingly.",
    "Due to any reason if changes / delay in mobilization takes place in such case initial mobilization has to be paid and for remobilization the charges will be paid separately."
  ],
  payment: [
    stage(20, "as advance shall be paid along with P.O."),
    stage(15, "upon completion of Topography Survey."),
    stage(15, "upon completion of Geotechnical Investigation work."),
    stage(10, "upon submission of Highway Design (Pavement Design and Plan Profile Drawings)."),
    stage(10, "upon submission of design & drawing of culverts."),
    stage(20, "upon submission of design and drawings of VUP and Major and Minor Bridges."),
    stage(5, "upon submission of other miscellaneous drawings."),
    stage(5, "upon submission of As Built drawings.")
  ],
  timeFrame: ["We will start the work within 15 days of receiving the work order and advance payment."],
  inclusions: [
    "All the machinery and manpower required to execute the work.",
    "Above rate includes first 3 visit of the engineer-in-charge to attend 3 meeting called by the client/authority. Beyond 3 meetings, charges for travelling, lodging and boarding of our engineer-in-charge shall be borne by the Client.",
    "All Engineering Design related to Schedule B and C of this contract.",
    "Above rate is inclusive of Proof and Safety consultancy services.",
    "Proof and Safety consultant will be offered only from our associated firms. If Authority or Contractor prefer other than our associates, fees of the same shall be born by contractor without reduction in our fees as agreed."
  ],
  exclusions: [
    "Clearance of test location with land title & Proper approaches up to test location.",
    "Safety of equipment / tools / tackles at project site.",
    "Arrangement of power (electricity) at project site.",
    "Lodging & Boarding of all field staff will be arranged by the client.",
    "In case of site/office visit requirements by our engineers, consultation charge of 10,000/- on per day basis shall be applicable. Travel arrangements, accommodation and boarding shall be provided by you during design & approval stage."
  ],
  contacts: STANDARD_CONTACTS
};

export const EMPTY_TERMS: QuotationTerms = { validity: [], payment: [], timeFrame: [], inclusions: [], exclusions: [] };

/** Local calendar date as YYYY-MM-DD. */
export function todayInput(date = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** A new quotation: ours starts from the Detailed Design format, a vendor's from an empty one. */
export function emptyQuotation(direction: QuotationDirection): QuotationPayload {
  const ours = direction === "OUTGOING";
  return {
    direction,
    quotationNo: "",
    quotationDate: todayInput(),
    companyCode: "G",
    workCategory: "DD",
    nameOfWork: "",
    department: "",
    state: "",
    district: "",
    projectLengthKm: 0,
    partyName: "",
    partyAddress: "",
    partyPincode: "",
    partyGstNumber: "",
    contactName: "",
    contactNumber: "",
    email: "",
    fees: [{ description: "", amount: 0 }],
    gstPercent: 18,
    scope: ours ? DD_SCOPE : [],
    terms: ours ? DD_TERMS : EMPTY_TERMS,
    status: ours ? "DRAFT" : "SENT",
    attachmentUrl: null,
    remarks: "",
    tenderBidId: null
  };
}

export const isDetailedDesign = (workCategory: string) => workCategory === "DD";

export function serviceName(workCategory: string) {
  if (isDetailedDesign(workCategory)) return "Detailed Design Consultancy Services";
  return WORK_CATEGORY_OPTIONS.find((o) => o.code === workCategory)?.label ?? workCategory;
}

/** What we are hired for. A vendor does only a part of it (a survey, boreholes), so there the name of work says it. */
export const subjectOf = (q: Pick<QuotationPayload, "direction" | "workCategory" | "nameOfWork">) =>
  q.direction === "INCOMING" ? `"${q.nameOfWork}"` : `${serviceName(q.workCategory)} for "${q.nameOfWork}"`;

export function statusLabel(direction: QuotationDirection, status: QuotationStatus) {
  if (direction === "OUTGOING") return { DRAFT: "Draft", SENT: "Sent", WON: "Work Order received", LOST: "Lost" }[status];
  return { DRAFT: "Draft", SENT: "Received", WON: "Work Order given", LOST: "Rejected" }[status];
}

export const round2 = (value: number) => Math.round(value * 100) / 100;

export const stageAmount = (s: QuotationPaymentStage, amount: number) => (s.unit === "PERCENT" ? round2((amount * s.value) / 100) : s.value);

/** What the payment stages leave uncovered: 0 when they add up to the amount, negative when they pass it. */
export function paymentGap(stages: QuotationPaymentStage[], amount: number) {
  const percent = stages.filter((s) => s.unit === "PERCENT").reduce((sum, s) => sum + s.value, 0);
  const lumpSum = stages.filter((s) => s.unit === "LS").reduce((sum, s) => sum + s.value, 0);
  const gap = round2(amount - (amount * percent) / 100 - lumpSum);
  // A few paise of rounding is not a gap.
  return Math.abs(gap) < 1 ? 0 : gap;
}

export const gstOf = (amount: number, gstPercent: number) => round2((amount * gstPercent) / 100);

export const formatRs = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);

export const formatDay = (value?: string | null) => (value ? value.slice(0, 10).split("-").reverse().join(".") : "-");

export const feesTotal = (fees: QuotationPayload["fees"]) => round2(fees.reduce((sum, fee) => sum + (fee.amount || 0), 0));

/** A work order starts as a copy of the quotation; the negotiated changes are made on it. */
export function workOrderDraft(q: QuotationItem) {
  if (q.workOrder) {
    const { type, orderNo, orderDate, amount, gstPercent, scope, terms, letterUrl, remarks } = q.workOrder;
    return { type, orderNo, orderDate: orderDate.slice(0, 10), amount, gstPercent, scope, terms, letterUrl, remarks };
  }
  return {
    type: "WORK_ORDER" as const,
    orderNo: "",
    orderDate: todayInput(),
    amount: q.amount,
    gstPercent: q.gstPercent,
    scope: q.scope,
    terms: q.terms,
    letterUrl: null,
    remarks: ""
  };
}
