import type { QuotationDirection, QuotationFee, QuotationItem, QuotationPaymentStage, QuotationPayload, QuotationScopeSection, QuotationStatus, QuotationTerms } from "@/lib/domain";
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

/** A test of a Field Highway Testing quotation, with its wording, unit and usual rate from the past quotations. */
export type FieldTest = { key: string; name: string; description: string; unit: string; rate: number; inclusions?: string[]; exclusions?: string[] };

export const FH_TESTS: FieldTest[] = [
  {
    key: "MOB",
    name: "Mobilization & demobilization",
    description: "Mobilization and demobilization of tools / equipment and personnel required to execute the job including lodging and boarding expenses.",
    unit: "Job",
    rate: 100000
  },
  {
    key: "NSV",
    name: "Network Survey Vehicle",
    description: "Pavement Condition Survey using Multifunctional Network Survey Vehicle (NSV) mounted with equipment such as high-resolution digital cameras for ROW and Pavement, High accuracy DGPS Receiver and in Vehicle data processing software measure pavement surface properties as per IRC specification.",
    unit: "Lane Km",
    rate: 5000,
    inclusions: ["Network Survey Vehicle equipment."],
    exclusions: ["Provide surveillance / pilot vehicle."]
  },
  {
    key: "FWD",
    name: "Falling Weight Deflectometer",
    description: "Carrying out Pavement Evaluation on Existing Road using Falling Weight Deflectometer as per the IRC-115: 2014 recommendations.",
    unit: "Point",
    rate: 1800,
    inclusions: ["Falling Weight Deflectometer."],
    exclusions: ["Existing crust thickness km wise should be provided by client.", "One survey vehicle should be provided during FWD test."]
  },
  {
    key: "PIT",
    name: "Trial Pit Survey for crust thickness",
    description: "Test pits at interface of Existing Pavement (EGL) and Shoulder up to subgrade level at every 500 m of the carriageway for measurement of thickness of each Pavement Crust / Layer.",
    unit: "Pit",
    rate: 10000,
    exclusions: ["Provide excavation equipment for trial pit survey."]
  },
  {
    key: "SOIL",
    name: "Soil Sample Survey",
    description: "Collection of soil samples and evaluation of physical properties of the soil samples in laboratory as per IS:2720.",
    unit: "Sample",
    rate: 0
  },
  {
    key: "TVC",
    name: "Traffic Counting Survey",
    description: "Classified Traffic Volume Count by videography of traffic passing from Traffic Count Post (one location only) for 7 days using 2 Nos. surveillance cameras.",
    unit: "Location",
    rate: 260000,
    inclusions: ["Surveillance cameras for videography of the traffic survey."],
    exclusions: ["Provide 24x7 electricity for the camera recording purpose."]
  },
  {
    key: "TMC",
    name: "Turning Movement Count Survey",
    description: "Turning Movement Count survey at intersection by videography, classifying the vehicles by their direction of movement.",
    unit: "Junction",
    rate: 0,
    inclusions: ["Surveillance cameras for videography of the traffic survey."],
    exclusions: ["Provide 24x7 electricity for the camera recording purpose."]
  },
  {
    key: "AXLE",
    name: "Axle Load Survey",
    description: "Conducting Axle Load Survey using axle pads for 24 hours only at one location of project stretch.",
    unit: "Location",
    rate: 90000,
    inclusions: ["Axle load pads for Axle Load Survey."]
  },
  {
    key: "RETRO",
    name: "Retro Reflectivity Survey",
    description: "Conducting test of Reflectivity of Road signages & Road Markings, Legends, Symbols, Pedestrian crossing markings etc. installed / painted on project highway using Retroreflectometer as per IRC-67: 2012 & IRC-35: 2015.",
    unit: "Km",
    rate: 0,
    inclusions: ["Retroreflectometer."]
  },
  {
    key: "BLT",
    name: "Bridge Load Test",
    description: "Conducting Load Test as per IRC SP 51 & SP 37 for bridge by loading & unloading sequence with use of dial gauge / prism for measuring settlement, elastic recovery, datum bars, magnetic stands, necessary packing, submission of proper analytical report with observation & recommendation.",
    unit: "Structure",
    rate: 45000,
    exclusions: [
      "Arrangement of loading by Kentledge (sand bags / concrete blocks / MS sections / standard trucks etc.) shall be provided by client including welding, levelling and support for main girder, loading and unloading, and labour required.",
      "Arrangement of hydra / staging for fixing of dial gauge and white washing under the bridge will be in client scope.",
      "Arrangement of electricity & water for overnight test.",
      "Bridge Load Test locations should be given by Design Consultant as per structure details."
    ]
  },
  {
    key: "RH",
    name: "Rebound Hammer Survey",
    description: "Conducting Non-destructive test by Rebound Hammer as per IS 13311 (Part 2): 1992, rebound numbers converted into compressive strength. Unit rate consists of average of six readings.",
    unit: "Point",
    rate: 0,
    inclusions: ["Rebound Hammer.", "Marking chalk & scrubbing stone for smooth finished concrete surface."],
    exclusions: ["Preparation of proper scaffolding at height with safety.", "Arrangement of hydra for testing at height."]
  },
  {
    key: "UPV",
    name: "Ultrasonic Pulse Velocity Survey",
    description: "Conducting Non-destructive test of concrete by Ultrasonic Pulse Velocity instrument as per IS 516 (Part 5 / Section 1): 2018 using 54 kHz / 25 kHz transducer, submitting proper analysis as per codal provision.",
    unit: "Point",
    rate: 0,
    inclusions: ["Ultrasonic Pulse Velocity measuring equipment."],
    exclusions: ["Preparation of proper scaffolding at height with safety.", "Arrangement of hydra for testing at height."]
  },
  {
    key: "PCS",
    name: "Pavement Condition Survey",
    description: "Visual Pavement Condition Survey of the existing road recording cracking, ravelling, potholes, patching, rutting and edge breaking, with submission of report.",
    unit: "Km",
    rate: 30000,
    inclusions: ["All equipment for visual pavement condition survey."]
  },
  {
    key: "PD",
    name: "Pavement Design",
    description: "Submission of Pavement Design report as per codal provision.",
    unit: "Job",
    rate: 50000
  },
  {
    key: "INV",
    name: "Inventory Survey",
    description: "Road Inventory Survey of the project stretch recording carriageway, shoulders, ROW, cross drainage structures, junctions, road furniture and utilities.",
    unit: "Km",
    rate: 0
  },
  {
    key: "MBIU",
    name: "Mobile Bridge Inspection Unit",
    description: "Inspection of bridges using Mobile Bridge Inspection Unit (MBIU) covering the superstructure, bearings and substructure, with submission of inspection report.",
    unit: "Bridge",
    rate: 0,
    inclusions: ["Mobile Bridge Inspection Unit."]
  }
];

/** The terms of a Field Highway Testing quotation, as in the past FH quotations. */
export const FH_TERMS: QuotationTerms = {
  taxes: ["GST will be charged extra on above rates (prevailing 18%) from the date of quotation / invoice issued."],
  validity: ["Validity of above rates are for 30 days only.", "Above rates are for given quantity only, in case of variations rates will be revised accordingly."],
  payment: [
    stage(50, "as advance shall be paid along with work order."),
    stage(30, "shall be paid upon completion of field works."),
    stage(20, "shall be paid on submission of report.")
  ],
  paymentNotes: [
    "If the payment is delayed more than 10 days, interest will be charged at a rate of 1.2% on pro rata monthly basis.",
    "With the enactment of the Micro, Small and Medium Enterprises Development (MSMED) Act 2006, the buyer is to make payment to the supplier on or before the date agreed on in writing or in case of no agreement, the buyer shall not exceed more than 45 days of the acceptance of the goods / services rendered. If fails to make payment within 45 days, will be liable to pay compound interest at three times of the bank rate notified by RBI.",
    "We reserve the right to cease work if payments are not met as per condition."
  ],
  timeFrame: [
    "We will mobilize our team within 15 days after getting firm work order along with advance payment.",
    "The final report along with analysis and relevant conclusions shall be made available to the client within 15 days from the date of final completion of testing program subject to clearance of commercial issues.",
    "We will not claim any bonus for early completion of work & hence no penalty shall be imposed on account of any delay.",
    "Idle charges will be charged @ Rs. 10,000 per day in case our manpower & machinery lies idle."
  ],
  inclusions: ["All the machinery and manpower required to execute the work."],
  exclusions: ["Clearance of test location & proper approaches up to test location."],
  contacts: ["Mr. Nirav Darji (8238098214)", "Mr. Zulfikar Petiwala (8401599748)", "E-mail: infra@geogroup.in, pmc@geogroup.in"]
};

export const isFieldTesting = (workCategory: string) => workCategory === "FH";

/** The built-in scope and terms of a service, used until a standard format is uploaded for it. */
export const builtInStandard = (workCategory: string) =>
  isFieldTesting(workCategory) ? { scope: [] as QuotationScopeSection[], terms: FH_TERMS } : { scope: DD_SCOPE, terms: DD_TERMS };

export const testFee = (test: FieldTest): QuotationFee => ({ test: test.key, description: test.description, qty: 1, unit: test.unit, rate: test.rate, amount: test.rate });

/**
 * Ticks or unticks a test: its row goes in or out of the fees, and its own inclusion and exclusion lines
 * go in or out of the terms (a line another ticked test also needs stays).
 */
export function toggleFieldTest(q: Pick<QuotationPayload, "fees" | "terms">, key: string, on: boolean): Pick<QuotationPayload, "fees" | "terms"> {
  const test = FH_TESTS.find((t) => t.key === key);
  if (!test) return q;
  const order = (fee: QuotationFee) => FH_TESTS.findIndex((t) => t.key === fee.test);
  const blank = (fee: QuotationFee) => !fee.test && !fee.description.trim() && !fee.amount;
  const others = q.fees.filter((fee) => fee.test !== key && !blank(fee));
  const fees = on
    ? [...others.filter((f) => f.test), testFee(test)].sort((a, b) => order(a) - order(b)).concat(others.filter((f) => !f.test))
    : others;
  const kept = FH_TESTS.filter((t) => t.key !== key && fees.some((f) => f.test === t.key));
  const lines = (current: string[], field: "inclusions" | "exclusions") => {
    const own = test[field] ?? [];
    if (on) return [...current, ...own.filter((line) => !current.includes(line))];
    const needed = new Set(kept.flatMap((t) => t[field] ?? []));
    return current.filter((line) => !own.includes(line) || needed.has(line));
  };
  return { fees, terms: { ...q.terms, inclusions: lines(q.terms.inclusions, "inclusions"), exclusions: lines(q.terms.exclusions, "exclusions") } };
}

/** Local calendar date as YYYY-MM-DD. */
export function todayInput(date = new Date()) {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** A new quotation: ours starts from the standard of its service (Detailed Design unless another is given), a vendor's from an empty one. */
export function emptyQuotation(direction: QuotationDirection, workCategory = "DD"): QuotationPayload {
  const ours = direction === "OUTGOING";
  const standard = builtInStandard(workCategory);
  const fieldTests = ours && isFieldTesting(workCategory);
  return {
    direction,
    quotationNo: "",
    quotationDate: todayInput(),
    companyCode: "G",
    workCategory,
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
    // A Field Highway Testing quotation starts with the mobilization row; the tests are ticked in the form.
    fees: fieldTests ? [testFee(FH_TESTS[0])] : [{ description: "", amount: 0 }],
    gstPercent: 18,
    scope: ours ? standard.scope : [],
    terms: ours ? standard.terms : EMPTY_TERMS,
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
