import type { QuotationDirection, QuotationPayload, QuotationTerms } from "@/lib/domain";
import { emptyQuotation } from "@/lib/quotation";

/**
 * Made-up quotations to try the module with. Their numbers are outside our own series, so a saved sample
 * does not use up a real Quotation No.
 */
const sample = (direction: QuotationDirection, n: number, patch: Partial<QuotationPayload>): QuotationPayload => ({
  ...emptyQuotation(direction),
  quotationNo: `SAMPLE-${direction === "OUTGOING" ? "OUR" : "VENDOR"}-${n}`,
  partyPincode: "390001",
  contactName: "Sample Contact",
  remarks: "Sample only. Delete after trying.",
  ...patch
});

const vendorTerms = (payment: QuotationTerms["payment"], days: number): QuotationTerms => ({
  validity: ["The vendor shall follow the instructions of our engineer-in-charge at site."],
  payment,
  timeFrame: [`The work shall be completed within ${days} days from the date of this work order.`],
  inclusions: ["All manpower, machinery, instruments and transport required for the work."],
  exclusions: []
});

export const QUOTATION_SAMPLES: Array<{ label: string; data: QuotationPayload }> = [
  {
    label: "Bridge (VUP) design, ₹15,00,000",
    data: sample("OUTGOING", 1, {
      nameOfWork: "SAMPLE - Construction of Vehicular Underpass (VUP) at km 10+500 on a National Highway",
      state: "Gujarat",
      partyName: "Sample Infra Private Limited",
      partyAddress: "1, Sample Road, Vadodara",
      fees: [{ description: "", amount: 1500000 }]
    })
  },
  {
    label: "Highway 25 km, two fees, ₹60,00,000",
    data: sample("OUTGOING", 2, {
      nameOfWork: "SAMPLE - Four laning of State Highway from km 0+000 to km 25+000",
      state: "Madhya Pradesh",
      projectLengthKm: 25,
      partyName: "Sample Buildcon Private Limited",
      partyAddress: "2, Sample Nagar, Vadodara",
      fees: [
        { description: "Part A - Highway design, survey and geotechnical investigation", amount: 3500000 },
        { description: "Part B - Design of structures", amount: 2500000 }
      ]
    })
  },
  {
    label: "Topography survey, ₹4,00,000",
    data: sample("INCOMING", 1, {
      nameOfWork: "SAMPLE - Topography survey of 25 km State Highway",
      state: "Madhya Pradesh",
      projectLengthKm: 25,
      partyName: "Sample Survey Agency",
      partyAddress: "3, Sample Complex, Vadodara",
      fees: [{ description: "", amount: 400000 }],
      scope: [
        { title: "Topography Survey", items: ["Traversing using Total Station and Auto Level.", "Cross sections at 20m interval up to ROW width.", "Submission of survey data and drawings in soft copy."] }
      ],
      terms: vendorTerms(
        [
          { unit: "PERCENT", value: 20, description: "as advance along with work order." },
          { unit: "PERCENT", value: 50, description: "upon completion of field work." },
          { unit: "PERCENT", value: 30, description: "upon submission and approval of survey data." }
        ],
        30
      )
    })
  },
  {
    label: "Soil investigation, 6 boreholes, ₹2,40,000",
    data: sample("INCOMING", 2, {
      nameOfWork: "SAMPLE - Geotechnical investigation for Vehicular Underpass at km 10+500",
      state: "Gujarat",
      partyName: "Sample Drilling Works",
      partyAddress: "4, Sample Estate, Vadodara",
      fees: [{ description: "", amount: 240000 }],
      scope: [{ title: "Geotechnical Investigation", items: ["Drilling of 6 boreholes up to the required depth.", "Collection of soil and rock samples.", "Laboratory testing and submission of report."] }],
      terms: vendorTerms(
        [
          { unit: "PERCENT", value: 50, description: "upon completion of drilling." },
          { unit: "PERCENT", value: 50, description: "upon submission of the final report." }
        ],
        20
      )
    })
  }
];
