export type Role = "ADMIN" | "PMO" | "HOD" | "INFRA" | "TENDER" | "OPERATIONS" | "EMPLOYEE" | "ACCOUNTS" | "COORDINATOR" | "QUOTATION" | "DATA_SHARING";
export type Priority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";
export type TaskStatus = "TODO" | "IN_PROGRESS" | "BLOCKED" | "DONE";
export type ReportStatus = "SUBMITTED" | "APPROVED" | "CHANGES_REQUESTED" | "REJECTED";
export type FinancialBillStatus = "PLANNING" | "PUT_UP" | "RECEIVED";
export type AssetStatus = "IN_USE" | "IN_STORE" | "UNDER_REPAIR" | "DISPOSED";
export type DprReportStatus = "NOT_STARTED" | "UNDER_PREPARATION" | "DRAFT_SUBMITTED" | "UNDER_APPROVAL" | "APPROVED";

export type TemplateField = {
  id: string;
  label: string;
  type: "text" | "number" | "date" | "select" | "checkbox" | "photo" | "file" | "textarea";
  required: boolean;
  options?: string[];
};

export type ApiUser = {
  id: string;
  name: string;
  email: string;
  role: Role;
  contactNumber?: string | null;
  education?: string | null;
  yearOfPassing?: string | null;
  totalExperience?: string | null;
  dateOfJoining?: string | null;
  experienceInOrg?: string | null;
  username?: string | null;
  designation?: string | null;
  department?: string | null;
  employeeCode?: string | null;
  /** Set when the Travel Desk made or reset the password: it must be changed before anything else. */
  mustChangePassword?: boolean;
  /** A QUOTATION login that works on one service only (e.g. DD); empty for the Quotation admin. */
  quotationCategory?: string | null;
};

export type CreateEmployeeResponse = {
  user: ApiUser;
  emailSent: boolean;
  message: string;
};

export type ProjectItem = {
  id: string;
  name: string;
  description?: string | null;
  projectNumber?: string | null;
  projectCodePrefix?: string | null;
  companyCode?: string | null;
  technicalUnitCode?: string | null;
  subTechnicalUnitCode?: string | null;
  workCategoryCode?: string | null;
  financialYearShort?: number | null;
  serialNumber?: number | null;
  projectNumberAssignedAt?: string | null;
  woAmount?: string;
  woGstAmount?: string;
  woTotalAmount?: string;
  excessAmount?: string;
  excessGstAmount?: string;
  excessTotalAmount?: string;
  bgAmount?: string;
  bgIssueDate?: string | null;
  bgExpiryDate?: string | null;
  emdAmount?: string;
  emdIssueDate?: string | null;
  emdExpiryDate?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type InfraTeamMemberItem = {
  id: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  manpowerGroup: "Key Personnel" | "Sub Professional Staff" | "Support Staff";
  manpowerRole: string;
  monthlyCost?: number | null;
  currentProject?: string | null;
  mobilizedAt?: string | null;
  demobilizedAt?: string | null;
  notes?: string | null;
  projectAssignments?: Array<
    ProjectAssignmentItem & {
      project: Pick<ProjectItem, "id" | "name" | "projectNumber">;
    }
  >;
  createdAt: string;
  updatedAt: string;
};

export type ProjectAssignmentItem = {
  id: string;
  projectId: string;
  teamMemberId: string;
  mobilizedAt?: string | null;
  demobilizedAt?: string | null;
  daysWorked?: number | null;
  /** Estimated from monthlyCost/30 * days */
  amount?: number;
  estimatedAmount?: number;
  /** Amount actually paid to employee */
  actualAmount?: number | null;
  /** Amount drawn from government/client */
  drawnAmount?: number | null;
  profitLoss?: number;
  createdAt: string;
  updatedAt: string;
  teamMember?: InfraTeamMemberItem;
};

export type InfraOtherCostItem = {
  id: string;
  projectId: string;
  description: string;
  actualAmount?: number | null;
  drawnAmount?: number | null;
  profitLoss?: number;
  createdAt: string;
  updatedAt: string;
};

export type InfraProjectItem = ProjectItem & {
  subTechnicalUnitCode?: string | null;
  lifecycle: "ONGOING" | "COMPLETED";
  activeAssignments: number;
  /** Estimated staff cost (legacy) */
  totalCost?: number;
  staffEstimatedTotal?: number;
  staffActualTotal?: number;
  staffDrawnTotal?: number;
  otherActualTotal?: number;
  otherDrawnTotal?: number;
  totalActualAmount?: number;
  totalDrawnAmount?: number;
  totalProfitLoss?: number;
  infraOtherCosts?: InfraOtherCostItem[];
  assignments: Array<ProjectAssignmentItem & { teamMember: InfraTeamMemberItem }>;
};

export type InfraOverviewItem = {
  totalProjects: number;
  ongoingProjects: number;
  completedProjects: number;
  byUnit: Array<{ code: string; count: number }>;
  teamMembers: number;
  mobilizedTeamMembers: number;
  totalStaffCost?: number;
  totalActualAmount?: number;
  totalDrawnAmount?: number;
  totalProfitLoss?: number;
};

export type LetterCategory = "INWARD" | "OUTWARD" | "OTHER";
export type LetterActionType = "FOLLOW_UP" | "REPLY";
export type LetterActionStatus = "PENDING" | "COMPLETED" | "CLOSE";

export type LetterProjectItem = {
  id: string;
  projectNumber: string;
  projectCode: string;
  shortName: string;
  fullName: string;
  projectCoordinator: string;
  projectEngineer: string;
  linkedProjectId?: string | null;
  linkedProject?: Pick<ProjectItem, "id" | "name" | "projectNumber"> | null;
  _count?: { letters: number };
  letters?: LetterEntryItem[];
  createdAt: string;
  updatedAt: string;
};

export type LetterEntryItem = {
  id: string;
  letterProjectId: string;
  sortOrder: number;
  serialLabel: string;
  letterDate?: string | null;
  letterNumber: string;
  category: LetterCategory;
  sentBy: string;
  sentTo: string;
  subject: string;
  ccTo: string;
  referredTo?: string;
  /** Employee this letter is referred to (drives their own Letter Numbering view) */
  referredToUserId?: string | null;
  subjectCategory: string;
  letterLinkUrl?: string | null;
  outwardSequence?: string | null;
  /** Inward/Other: whether a reply is required */
  needsReply?: boolean | null;
  /** When reply was marked done */
  repliedAt?: string | null;
  /** Serial this letter replies to (e.g. "2a") */
  replyOfSerial?: string | null;
  /** Optional remark (admin's own note) */
  remark?: string;
  /** Action assigned to the referred employee (null/undefined = "-") */
  actionType?: LetterActionType | null;
  /** Workflow status of the assigned action */
  actionStatus?: LetterActionStatus | null;
  /** Remark the referred employee gave when submitting their action */
  employeeRemark?: string;
  createdAt: string;
  updatedAt: string;
};

export type LetterPendingReplyItem = LetterEntryItem & {
  letterProject: {
    id: string;
    projectNumber: string;
    projectCode: string;
    shortName: string;
  };
};

export type LetterEmployeeItem = {
  id: string;
  name: string;
  email: string;
};

export type ProjectDprOverviewItem = {
  id: string;
  projectId: string;
  status: DprReportStatus;
  data?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
};

export type AssetMovementItem = {
  id: string;
  assetId: string;
  previousProjectNumber?: string | null;
  previousProjectName?: string | null;
  previousAssignedDate?: string | null;
  previousUser?: string | null;
  movedToProjectNumber?: string | null;
  movedToProjectName?: string | null;
  assignedDate?: string | null;
  returnDate?: string | null;
  dateOfMoving: string;
  movedToUser?: string | null;
  createdAt: string;
};

export type AssetMaintenanceItem = {
  id: string;
  assetId: string;
  dateOfMaintenance: string;
  repairCostInclGst: number;
  depreciationTillDate: number;
  projectNumber?: string | null;
  projectName?: string | null;
  remark?: string | null;
  createdAt: string;
};

export type AssetItem = {
  id: string;
  assetId: string;
  itAssetId?: string | null;
  assetClass: string;
  assetType: string;
  markModel?: string | null;
  dateOfPurchase?: string | null;
  warrantyPeriod?: string | null;
  purchaseAmount: number;
  gst: number;
  totalAmountWithGst: number;
  usefulLifeYears: number;
  scrapRate: number;
  scrapValue: number;
  depreciationPerYear: number;
  depreciationPerMonth?: number;
  monthsElapsed?: number;
  yearsElapsed: number;
  currentValue: number;
  depreciationAsOfYear: number;
  projectNumber?: string | null;
  projectName?: string | null;
  assignedUser?: string | null;
  assignedDate?: string | null;
  status: AssetStatus;
  soldAmount?: number;
  soldRemark?: string | null;
  remarks?: string | null;
  forMonth?: string | null;
  billFileUrl?: string | null;
  billFileName?: string | null;
  billMimeType?: string | null;
  createdAt: string;
  updatedAt: string;
  movements?: AssetMovementItem[];
  maintenances?: AssetMaintenanceItem[];
};

export type AssetStatsResponse = {
  totalAssets: number;
  totalAssetValue: number;
  projectsWithAssets: number;
  assetsWithProjectNumber: number;
  statusCounts: Partial<Record<AssetStatus, number>>;
  assetClassCounts: Record<string, { count: number; group: string }>;
};

export type ProjectRequisitionFormItem = {
  id: string;
  projectId: string;
  costCentreDepartment: string;
  hodDirectorName: string;
  applicationDate: string;
  clientName: string;
  billingName: string;
  addressWithPincode: string;
  pincode: string;
  gstNumber: string;
  gstType: "REGISTERED" | "UNREGISTERED";
  contactName: string;
  contactNumber: string;
  designation: string;
  department: string;
  panTanNumber: string;
  email: string;
  workOrderValue: string;
  workOrderDate?: string | null;
  agreementNumber?: string | null;
  agreementDate?: string | null;
  projectStartingDate: string;
  projectDurationDays: number;
  projectCompletionDate: string;
  workOrderNumber: string;
  newProjectNumber: string;
  amountOfWorkOrder: string;
  gstAmount: string;
  totalAmount: string;
  emdAmount: string;
  pgSdAmount: string;
  pgDate?: string | null;
  pgExpiryDate?: string | null;
  nameOfWork: string;
  locationDistrict: string;
  state: string;
  approvedProjectNumber: string;
  approvedBy: string;
  createdAt: string;
  updatedAt: string;
};

export type TaskItem = {
  id: string;
  title: string;
  description: string;
  projectCode?: string | null;
  projectNumber?: string | null;
  project: string;
  dueDate: string;
  allocatedAt?: string;
  allottedDays?: number | null;
  submittedForReviewAt?: string | null;
  managerReviewComments?: string | null;
  reviewCompletedAt?: string | null;
  actualCompletedAt?: string | null;
  completionDays?: number | null;
  completionDelayDays?: number | null;
  rating?: number | null;
  ratingEnabled?: boolean;
  status: TaskStatus;
  priority: Priority;
  blockedReason?: string | null;
  assignedToId: string;
  createdById: string;
  reportTemplateId: string;
  createdAt: string;
  updatedAt: string;
  assignedTo?: ApiUser;
  createdBy?: ApiUser;
  reportTemplate?: ReportTemplate;
};

export type ReportTemplate = {
  id: string;
  name: string;
  description?: string | null;
  fields: TemplateField[];
  createdAt: string;
  updatedAt: string;
};

export type ReportItem = {
  id: string;
  taskId: string;
  reportTemplateId: string;
  submittedById: string;
  submission: Record<string, unknown>;
  templateSnapshot: TemplateField[];
  status: ReportStatus;
  adminFeedback?: string | null;
  submittedAt?: string;
  turnaroundDays?: number | null;
  createdAt: string;
  updatedAt: string;
  task?: TaskItem;
  submittedBy?: ApiUser;
  reportTemplate?: ReportTemplate;
  attachments?: Array<{ id: string; fileName: string; url: string }>;
};

export type TaskComment = {
  id: string;
  taskId: string;
  authorId: string;
  body: string;
  createdAt: string;
  author?: ApiUser;
};

export type AppNotification = {
  id: string;
  userId: string;
  title: string;
  message: string;
  entityType: string;
  entityId: string;
  isRead: boolean;
  createdAt: string;
};

export type AssistantConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

export type AssistantDraft = {
  action: string;
  arguments?: Record<string, unknown>;
  missingFields?: string[];
};

export type AssistantChatResponse = {
  status: "completed" | "needs_input" | "failed";
  action: string;
  reply: string;
  missingFields?: string[];
  result?: unknown;
  generatedCredentials?: {
    email: string;
    password: string;
  };
  draft?: AssistantDraft;
};

export type FinancialPlanItem = {
  id: string;
  planId: string;
  itemNumber: number;
  planningType: "NORMAL" | "EXCESS";
  particulars: string;
  percentage: number;
  amount: number;
  createdAt: string;
  updatedAt: string;
};

export type FinancialBillItem = {
  id: string;
  planId: string;
  raBillId: string;
  itemId: string;
  billPercentage: number;
  billAmount: number;
  taxAmount: number;
  totalAmount: number;
  carryForwardAmount: number;
  status: FinancialBillStatus;
  receivedPercentage: number;
  receivedAmount: number;
  receivedDate?: string | null;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
  item?: FinancialPlanItem;
};

export type FinancialCarryForwardBillRef = {
  id: string;
  billName: string;
  status: FinancialBillStatus;
  planningType: "NORMAL" | "EXCESS";
  totalAmount: number;
  totalReceivedAmount: number;
  receivedDate?: string | null;
};

export type FinancialCarryForward = {
  id: string;
  sourceRaBillId: string;
  targetRaBillId: string;
  amount: number;
  createdAt: string;
  updatedAt: string;
  sourceRaBill?: FinancialCarryForwardBillRef;
  targetRaBill?: FinancialCarryForwardBillRef;
};

export type FinancialRaBill = {
  id: string;
  planId: string;
  planningType: "NORMAL" | "EXCESS";
  billName: string;
  status: FinancialBillStatus;
  totalBillAmount: number;
  totalTaxAmount: number;
  totalAmount: number;
  receivedDate?: string | null;
  chequeRtgsAmount: number;
  itDeductionPct: number;
  itDeductionAmount: number;
  lCessDeductionPct: number;
  lCessDeductionAmount: number;
  securityDepositPct: number;
  securityDepositAmount: number;
  recoverFromRaBillPct: number;
  recoverFromRaBillAmount: number;
  gstWithheldPct: number;
  gstWithheldAmount: number;
  withheldPct: number;
  withheldAmount: number;
  totalReceivedAmount: number;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
  items: FinancialBillItem[];
  outgoingCarryForwards: FinancialCarryForward[];
  incomingCarryForwards: FinancialCarryForward[];
};

export type FinancialProjectSummary = {
  id: string;
  name: string;
  projectNumber: string;
  requisitionFormId: string;
  workOrderNumber?: string;
  workOrderDate?: string | null;
  /** The "To," block printed on bills, one line per row; blank = made from the four fields below. */
  billTo?: string;
  /** Our GST No. printed on bills; blank = gstNumber. */
  billGstNumber?: string;
  billingName?: string;
  designation?: string;
  department?: string;
  addressWithPincode?: string;
  nameOfWork?: string;
  panTanNumber?: string;
  gstNumber?: string;
  contractValue: number;
  taxAmount: number;
  totalAmount: number;
  excessAmount?: string;
  excessGstAmount?: string;
  excessTotalAmount?: string;
};

export type FinancialItemTemplate = {
  itemNumber: number;
  particulars: string;
};

/** Free-form now (client uses ~11 real cost-head categories, plus custom "Other" entries). */
export type FinancialProfessionCategory = string;

export type FinancialProfession = {
  id: string;
  planId: string;
  category: FinancialProfessionCategory;
  position: string;
  personName: string;
  rate: number;
  mmConstruction: number;
  mmMaintenance: number;
  /** % reduced from this person's contract amount (rate x MM). */
  deductionPct: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

export type FinancialProfessionOptions = {
  categories: string[];
  positionsByCategory: Record<string, string[]>;
};

export type FinancialProfessionalBillItem = {
  id: string;
  billId: string;
  professionId: string;
  currentMm: number;
  currentAmount: number;
  createdAt: string;
};

export type FinancialProfessionalBill = {
  id: string;
  planId: string;
  billName: string;
  billingMonth: string;
  remark?: string | null;
  createdAt: string;
  updatedAt: string;
  items: FinancialProfessionalBillItem[];
};

export type FinancialPlan = {
  id: string;
  projectId: string;
  contractValue: number;
  taxAmount: number;
  totalAmount: number;
  createdAt: string;
  updatedAt: string;
  project?: ProjectItem;
  items: FinancialPlanItem[];
  raBills: FinancialRaBill[];
  professions: FinancialProfession[];
  professionalBills: FinancialProfessionalBill[];
};

export type FinancialProjectDetail = {
  project: FinancialProjectSummary;
  itemTemplates: FinancialItemTemplate[];
  plan: FinancialPlan | null;
};

/** A project as the Accounts Projects section shows and edits it. */
export type AccountsProject = {
  id: string;
  name: string;
  projectNumber: string;
  projectCost: number;
  excessAmount: number;
  clientName: string;
  workOrderNumber: string;
  workOrderDate: string | null;
  billsCount: number;
  /** The rest of the requisition form; dates as yyyy-mm-dd, blank when not filled in. */
  details: Record<AccountsProjectDetail, string>;
};

export type AccountsProjectDetail =
  | "nameOfWork"
  | "locationDistrict"
  | "state"
  | "costCentreDepartment"
  | "hodDirectorName"
  | "agreementNumber"
  | "agreementDate"
  | "projectStartingDate"
  | "projectCompletionDate"
  | "billingName"
  | "addressWithPincode"
  | "pincode"
  | "gstNumber"
  | "panTanNumber"
  | "contactName"
  | "designation"
  | "department"
  | "contactNumber"
  | "email"
  | "emdAmount"
  | "pgSdAmount"
  | "pgDate"
  | "pgExpiryDate";

/** One row of the flat per-project RA-bill ledger (client's exact billing register format). */
export type ProjectBillingEntry = {
  id: string;
  projectId: string;
  date: string | null;
  raBillNo: string;
  billNo: string;
  month: string;
  basicAmountClaimed: number;
  basicAmountPassed: number;
  gstAmount: number;
  totalAmount: number;
  creditAmount: number;
  creditGst: number;
  creditTotal: number;
  tds: number;
  /** 1% cess of the Total Amount, deducted like TDS; 0 = the bill has none. */
  cess: number;
  sdRetention: number;
  gstDeduction: number;
  amountToReceive: number;
  chequeAmount: number;
  amountHold: number;
  gstReceived: number;
  /** Claim worked out from the project's Bill Setup rather than typed in as one total. */
  isDetailed: boolean;
  /** Percentage bills only: the contractor's total cost up to this bill. */
  contractorCost: number;
  /** The GST charged on this bill; null = the Bill Setup's. */
  gstMode: BillingContract["gstMode"] | null;
  /** Head-wise bills only: escalation as per contract, as a % of this bill's total cost. The claim includes it. */
  escalationPercent: number;
  /** Escalation billed up to the previous bill, typed in by the user. */
  escalationPrevious: number;
  /** The escalation line's wording on the bill; blank = the standard one. */
  escalationNote: string;
  lines: BillingLine[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

/** What one bill claims for one item; `name` is who/what it was when billed. */
export type BillingLine = { itemId: string; name: string; qty: number; amount: number };

export type BillingHead =
  | "KEY_STAFF"
  | "SUB_STAFF"
  | "SUPPORT_STAFF"
  | "TRANSPORT"
  | "DUTY_TRAVEL"
  | "OFFICE_RENT"
  | "OFFICE_SUPPLIES"
  | "FURNITURE"
  | "REPORTS"
  | "SURVEY"
  | "CONTINGENCIES";

export type BillingItem = {
  id: string;
  head: BillingHead;
  description: string;
  name: string;
  rate: number;
  contractQty: number;
  openingQty: number;
};

/** How a project's RA bills are worked out: heads of rate x quantity, or a % of the contractor's cost. */
export type BillingContract = {
  type: "HEAD_WISE" | "PERCENTAGE";
  /** The user's own name for the bill type; blank = the standard name. */
  typeName?: string;
  gstMode: "CGST_SGST" | "IGST";
  percentage: number;
  openingAmount: number;
  tdsPercent: number;
  items: BillingItem[];
};

export type BillingContractPayload = Omit<BillingContract, "items"> & {
  items: Array<Omit<BillingItem, "id"> & { id?: string }>;
};

export type DetailedBillPayload = {
  date: string | null;
  raBillNo: string;
  billNo: string;
  month: string;
  contractorCost: number;
  gstMode: BillingContract["gstMode"];
  escalationPercent: number;
  escalationPrevious: number;
  escalationNote: string;
  lines: Array<{ itemId: string; qty: number }>;
};

/** One project's row in Financial Planning, for one financial year (April to March). */
export type SalesPlanRow = {
  projectId: string;
  projectNumber: string;
  projectName: string;
  clientName: string;
  /** Initial project cost: the work order value without GST. */
  projectCost: number;
  /** Excess amount added later; Total Project Cost = projectCost + excessAmount. Starts at 0. */
  excessAmount: number;
  /** Sale up to 31 March before the year: as typed in for the year, else passed (without GST) in bills dated before it or with no date. */
  uptoDateSale: number;
  /** The sale up to date worked out from the bills; differs from uptoDateSale when one was typed in. */
  uptoDateSaleFromBills: number;
  /** Claimed in bills dated in each month, April first. */
  billed: number[];
  /** Typed-in plan for each month, April first. */
  planned: number[];
};

export type ProjectBillingSummaryRow = {
  projectId: string;
  projectName: string;
  projectNumber: string | null;
  billsCount: number;
  billsPassedCount: number;
  billsRemainingCount: number;
  remainingAmount: number;
  basicAmountClaimed: number;
  basicAmountPassed: number;
  gstAmount: number;
  totalAmount: number;
  tds: number;
  sdRetention: number;
  gstDeduction: number;
  amountToReceive: number;
  chequeAmount: number;
  amountHold: number;
  gstReceived: number;
};

export type ProjectBillingSummary = {
  rows: ProjectBillingSummaryRow[];
  grandTotal: {
    billsCount: number;
    billsPassedCount: number;
    billsRemainingCount: number;
    basicAmountClaimed: number;
    totalAmount: number;
    chequeAmount: number;
    remainingAmount: number;
  };
};

export type SubStaffAssignmentStatus = "ACTIVE" | "LEFT";

/** Clients differ in how attendance itself is tracked (e.g. MORTH is offline, NHAI is online), so each
 * gets its own board instead of one mixed list. */
export type SubStaffClientCategory = "MORTH" | "NHAI" | "NH_DIVISION" | "OTHER";

/** Which window an assignment's Extension of Time actually extends — contract-dependent. */
export type SubStaffEotAppliesTo = "CONSTRUCTION" | "DLP";

/** One staff member × designation × site row — mirrors the client's "NHAI-Morth" Excel staff register. */
export type SubStaffAssignment = {
  id: string;
  siteName: string;
  projectId: string | null;
  /** The linked project's own number, if any — not a column on this record, just surfaced for display/editing. */
  projectNumber: string | null;
  clientCategory: SubStaffClientCategory;
  staffName: string;
  designation: string;
  coOrdinator: string;
  rate: number;
  constructionPeriodMonths: number;
  dlpMonths: number;
  eotMonths: number;
  eotAppliesTo: SubStaffEotAppliesTo;
  totalPeriodMonths: number;
  startDate: string | null;
  endDate: string | null;
  lastBilledMonth: string | null;
  lastBilledDate: string | null;
  mmConstruction: number;
  mmDlp: number;
  /** Total EOT MM = mmEotConstruction + mmEotDlp. */
  mmEot: number;
  mmEotConstruction: number;
  mmEotDlp: number;
  totalMm: number;
  usedMm: number;
  remark: string;
  status: SubStaffAssignmentStatus;
  sortOrder: number;
  /** Every month this assignment has a planned-days entry for — powers the month-by-month breakdown views. */
  inputPlans: Array<{
    year: number;
    month: number;
    plannedDaysConstruction: number;
    plannedDaysDlp: number;
    autoPlanned: boolean;
  }>;
  createdAt: string;
  updatedAt: string;
};

export type SubStaffOptions = {
  designations: string[];
  staffNames: string[];
  /** Keyed by normalized name (lower-case, single spaces, no dots): which projects that person is on. */
  staffHints?: Record<string, { projectCount: number; projects: string[]; rosterDesignation: string }>;
};

/** Same key the server matches roster and register names on. */
export function normalizeStaffName(name: string) {
  return name.replace(/\./g, " ").replace(/\s+/g, " ").trim().toLowerCase();
}

/** One person on the company (TPI) roster, with the projects the staff register has them on. */
export type TpiStaffMember = {
  id: string;
  srNo: number | null;
  name: string;
  designation: string;
  remark: string;
  /** Distinct active projects this person is on. */
  projectCount: number;
  assignments: Array<{
    id: string;
    siteName: string;
    designation: string;
    status: SubStaffAssignmentStatus;
    currentPhase: SubStaffPhase;
  }>;
};

export type TpiPlacementSuggestion = {
  summary: string;
  source: "ai" | "rules";
  suggestions: Array<{
    /** Set when the suggestion is a position that can be filled in one click. */
    openSlotAssignmentId: string | null;
    /** "open": an unfilled TO BE NAME row. "vacated": someone Left with MM balance still unused. */
    slotKind?: "open" | "vacated";
    vacatedBy?: string;
    balanceMm?: number;
    siteName: string;
    designation: string;
    rate: number;
    phase: string;
    reason: string;
  }>;
  savedAt: string;
  stale: boolean;
  fromCache?: boolean;
};

/** Which contract window a project is in for planning — attendance is only planned for this one phase
 * in a given month, never split between Construction and DLP. */
export type SubStaffPhase = "CONSTRUCTION" | "DLP" | "COMPLETED";

export type SubStaffAssignmentMetrics = {
  currentPhase: SubStaffPhase;
  phaseRemainingMonths: number;
  balanceMm: number;
  billedMonthsTotal: number;
  /** Months completed before the planned month starts — decides the month's phase. */
  elapsedMonthsForMonth: number;
  totalRemainingMonths: number;
  suggestedDaysPerMonth: number;
  remainingConsMonths: number;
  remainingDlpMonths: number;
  staffBalanceMmConstruction: number;
  staffBalanceMmDlp: number;
  suggestedDaysConstruction: number;
  suggestedDaysDlp: number;
  lossMmConstruction: number;
  lossMmDlp: number;
  lossAmountConstruction: number;
  lossAmountDlp: number;
};

export type SubStaffClashReport = {
  clashCount: number;
  /** One entry per person per client type — NHAI, MORTH, NH Division and Other are compared separately. */
  clashes: Array<{
    staffName: string;
    clientCategory: SubStaffClientCategory;
    assignments: Array<{ id: string; siteName: string; designation: string; rate: number }>;
  }>;
};

export type SubStaffClashSolution = {
  explanation: string;
  allocations: Array<{
    assignmentId: string;
    siteName: string;
    designation: string;
    constructionDays: number;
    dlpDays: number;
  }>;
  /** True once the user has applied (possibly hand-edited) this solution to the plan. */
  edited: boolean;
  /** When this solution was generated / last applied — it's saved and reused, not re-asked each time. */
  savedAt: string;
  /** The person's assignments or balances changed since this was generated — consider regenerating. */
  stale: boolean;
  /** Returned from the saved copy, with no new AI call. */
  fromCache?: boolean;
  /** No MM balance left to plan on any of these sites — the person is free for another site. */
  freeForDeployment?: boolean;
};

export type SubStaffPlanRow = {
  assignment: SubStaffAssignment;
  metrics: SubStaffAssignmentMetrics;
  plannedDaysConstruction: number;
  plannedDaysDlp: number;
  autoPlanned: boolean;
  /** What the planner would give this row this month, already fitted into the person's 30-day month. */
  recommendedDaysConstruction: number;
  recommendedDaysDlp: number;
  /** Plain-language explanation of the phase, pace and priority behind the recommended days. */
  planNote: string;
  priorityRank: number | null;
  /** The saved days as calendar dates, worked out across all of this person's sites. */
  schedule: {
    ranges: Array<{ from: string; to: string }>;
    days: number;
    /** Dates set by hand rather than laid out automatically. */
    manual: boolean;
    /** Clashes with another of this person's sites, or didn't fit the month. */
    overlap: boolean;
  } | null;
  /** MM this month added to Used MM when posted (days / 30); 0 while not posted. */
  postedMm: number;
  postedAt: string | null;
};

/** Why man-months will be lost this month. Figures are calculated by the server; only `advice` is AI. */
export type StaffLossReport = {
  totalMm: number;
  totalAmount: number;
  withoutRate: { posts: number; mm: number };
  reasons: Array<{ key: StaffLossReason; label: string; why: string; fix: string; mm: number; amount: number; posts: number }>;
  items: Array<{
    id: string;
    siteName: string;
    clientCategory: SubStaffClientCategory;
    staffName: string;
    designation: string;
    rate: number;
    lossMm: number;
    lossAmount: number;
    monthsLeft: number;
    mainReason: StaffLossReason;
    /** Someone of the same designation with no days needed anywhere this month. */
    suggestedPerson: string | null;
  }>;
  advice: StaffLossAdvice | null;
};
export type StaffLossReason = "pending" | "vacant" | "shared" | "attendance" | "contract";
export type StaffLossAdvice = {
  summary: string;
  actions: Array<{ title: string; detail: string; sites: string[] }>;
  savedAt: string;
  stale: boolean;
};

/** One project/site's contract period, shared by every staff record on it. */
export type SubStaffProjectPeriod = {
  siteName: string;
  projectId: string | null;
  projectNumber: string | null;
  clientCategory: SubStaffClientCategory;
  staffCount: number;
  activeStaffCount: number;
  constructionPeriodMonths: number;
  dlpMonths: number;
  eotMonths: number;
  eotAppliesTo: SubStaffEotAppliesTo;
  startDate: string | null;
  lastBilledDate: string | null;
  endDate: string | null;
  /** True where this project's staff records disagree on the value shown (the most common one). */
  mixed: Record<"constructionPeriodMonths" | "dlpMonths" | "eotMonths" | "eotAppliesTo" | "startDate" | "lastBilledDate", boolean>;
  currentPhase: SubStaffPhase;
  billedMonthsTotal: number;
  remainingConsMonths: number;
  remainingDlpMonths: number;
};

export type SubStaffProjectPeriodUpdate = {
  siteName: string;
  constructionPeriodMonths?: number;
  dlpMonths?: number;
  eotMonths?: number;
  eotAppliesTo?: SubStaffEotAppliesTo;
  startDate?: string | null;
  lastBilledDate?: string | null;
  lastBilledMonth?: string | null;
  mmEot?: number;
  mmEotConstruction?: number;
  mmEotDlp?: number;
};

export type SubStaffReassignProjectResult = {
  updatedCount: number;
  fromProjectName: string;
  toProjectName: string;
  duplicateDeleted: boolean;
  duplicateBlockedReason?: string;
};
export type SubStaffRenameDesignationResult = { updatedCount: number };

export type SubStaffReassignmentSuggestions = {
  completedAssignment: { staffName: string; siteName: string; designation: string };
  candidates: Array<{
    assignmentId: string;
    siteName: string;
    designation: string;
    rate: number;
    remainingConsMonths: number;
    remainingDlpMonths: number;
  }>;
  recommendation: string;
  /** When the AI recommendation was generated — it's saved and reused while the open slots are unchanged. */
  recommendationSavedAt: string | null;
};

export type FinancialProjectBillStatusRow = {
  projectId: string;
  folderNo: string;
  dprProject: string;
  projectNo: string;
  workOrderAmountExclGst: number;
  receivedAmountExclGst: number;
  financialProgressPct: number;
  raBillRaisedClaim: number;
  planningAmount: number;
  totalExcessExclGst: number;
  excessReceived: number;
  excessBillRaisedClaim: number;
  /** Bills in the Billing register. */
  billsRaisedCount: number;
  /** Bills with a payment received. */
  billsPassedCount: number;
  /** Bills with no payment yet. */
  billsRemainingCount: number;
  remark: string;
};

export type FinancialAllProjectsBillStatusSummary = {
  generatedAt: string;
  rows: FinancialProjectBillStatusRow[];
  missingColumns: string[];
};

export const statusConfig: Record<TaskStatus, { label: string; color: string }> = {
  TODO: { label: "To Do", color: "text-muted-foreground bg-muted" },
  IN_PROGRESS: { label: "In Progress", color: "text-primary bg-primary/10" },
  BLOCKED: { label: "Blocked", color: "text-warning bg-warning/10" },
  DONE: { label: "Done", color: "text-accent bg-accent/10" }
};

export const priorityConfig: Record<Priority, { label: string; color: string }> = {
  LOW: { label: "Low", color: "text-muted-foreground bg-muted" },
  MEDIUM: { label: "Medium", color: "text-primary bg-primary/10" },
  HIGH: { label: "High", color: "text-warning bg-warning/10" },
  URGENT: { label: "Urgent", color: "text-destructive bg-destructive/10" }
};

export const reportStatusConfig: Record<ReportStatus, { label: string; color: string }> = {
  SUBMITTED: { label: "Submitted", color: "text-warning bg-warning/10" },
  APPROVED: { label: "Approved", color: "text-accent bg-accent/10" },
  CHANGES_REQUESTED: { label: "Changes Requested", color: "text-primary bg-primary/10" },
  REJECTED: { label: "Rejected", color: "text-destructive bg-destructive/10" }
};

export const financialBillStatusConfig: Record<FinancialBillStatus, { label: string; color: string }> = {
  PLANNING: { label: "Planning", color: "text-muted-foreground bg-muted" },
  PUT_UP: { label: "Put Up", color: "text-primary bg-primary/10" },
  RECEIVED: { label: "Received", color: "text-accent bg-accent/10" }
};

export const dprReportStatusConfig: Record<DprReportStatus, { label: string; color: string }> = {
  NOT_STARTED: { label: "Not Started", color: "text-muted-foreground bg-muted" },
  UNDER_PREPARATION: { label: "Under Preparation", color: "text-primary bg-primary/10" },
  DRAFT_SUBMITTED: { label: "Draft Submitted", color: "text-warning bg-warning/10" },
  UNDER_APPROVAL: { label: "Under Approval", color: "text-indigo-400 bg-indigo-400/10" },
  APPROVED: { label: "Approved", color: "text-accent bg-accent/10" }
};

export const toAvatarUrl = (name: string) =>
  `https://api.dicebear.com/7.x/initials/svg?seed=${encodeURIComponent(name)}&backgroundColor=0ea5e9`;

export const isTaskOverdue = (task: Pick<TaskItem, "dueDate" | "status">) =>
  new Date(task.dueDate) < new Date() && task.status !== "DONE" && task.status !== "IN_PROGRESS";

export type ExpenseSheetStatus = "DRAFT" | "SUBMITTED" | "APPROVED" | "REJECTED";

export type ExpenseCategoryItem = {
  id: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
};

export type ExpenseEntryItem = {
  id: string;
  expenseSheetId: string;
  categoryId: string;
  entryDate: string;
  amount: number;
  description: string;
  billAvailable: boolean;
  billNumber?: string | null;
  billAttachmentUrl?: string | null;
  category?: ExpenseCategoryItem;
  voucher?: { id: string; voucherNumber: string; generatedAt: string } | null;
};

export type ExpenseApprovalItem = {
  id: string;
  expenseSheetId: string;
  reviewerId: string;
  status: ExpenseSheetStatus;
  comments?: string | null;
  reviewedAt: string;
  reviewer?: { id: string; name: string; email: string };
};

export type ExpenseSheetItem = {
  id: string;
  employeeId: string;
  projectId?: string | null;
  employeeDisplayName?: string | null;
  siteName: string;
  siteIncharge: string;
  totalPersons: number;
  expenseDate: string;
  mobileNumber?: string | null;
  bankAccount?: string | null;
  sheetNumber?: number | null;
  status: ExpenseSheetStatus;
  createdAt: string;
  updatedAt: string;
  employee?: { id: string; name: string; email: string; contactNumber?: string | null };
  project?: { id: string; name: string; projectNumber?: string | null } | null;
  entries: ExpenseEntryItem[];
  approvals?: ExpenseApprovalItem[];
  totalAmount?: number;
  employeeName?: string;
  employeeEmail?: string;
  projectName?: string | null;
  projectNumber?: string | null;
  latestApproval?: ExpenseApprovalItem | null;
};

export type ExpenseEmployeeCategoryAnalytics = {
  employees: Array<{ id: string; name: string }>;
  selectedEmployeeId: string | null;
  categories: Array<{
    categoryId: string;
    categoryName: string;
    total: number;
    breakdown: Array<{ label: string; amount: number }>;
  }>;
  totalAmount: number;
};

export type ExpenseDashboardStats = {
  totalExpensesThisMonth: number;
  totalExpensesToday: number;
  totalExpensesAllTime: number;
  totalExpenseSheets: number;
  totalExpenseEntries: number;
  employeesWithExpenses: number;
  totalVoucherEntries: number;
  expenseByCategory: Array<{ categoryId: string; categoryName: string; total: number }>;
  monthlyExpenseTrend: Array<{ month: string; total: number }>;
  expenseByEmployee: Array<{ employeeId: string; employeeName: string; total: number }>;
  recentSheets: ExpenseSheetItem[];
};

export type ExpenseVoucherItem = {
  id: string;
  voucherNumber: string;
  generatedAt: string;
  date: string;
  employeeName: string;
  projectName: string;
  projectNumber?: string | null;
  expenseCategory: string;
  description: string;
  amount: number;
  approvalStatus: ExpenseSheetStatus;
};

export const expenseSheetStatusConfig: Record<ExpenseSheetStatus, { label: string; className: string }> = {
  DRAFT: { label: "Draft", className: "bg-muted text-muted-foreground" },
  SUBMITTED: { label: "Submitted", className: "bg-amber-500/15 text-amber-700" },
  APPROVED: { label: "Approved", className: "bg-emerald-500/15 text-emerald-600" },
  REJECTED: { label: "Rejected", className: "bg-rose-500/15 text-rose-600" }
};

export type TenderBidStatus = "ALLOTTED" | "NOT_ALLOTTED";

export type TenderBidItem = {
  id: string;
  srNo: number;
  nameOfWork: string;
  nameOfBidder: string;
  bidInvitingAuthority: string;
  bidInvitingAuthorityAddress: string;
  tenderId: string;
  projectLengthKm: number;
  workCategory: string;
  client: string;
  state: string;
  emd: number;
  emdType: string;
  emdBank: string;
  emdIssuedDate?: string | null;
  emdNumber: string;
  emdValidUpto?: string | null;
  emdLetterUrl?: string | null;
  tenderFees: number;
  infraconFees: number;
  ecv: number;
  bidAmount: number;
  aboveBelowPercent: number;
  status: TenderBidStatus;
  letterPreviewUrl?: string | null;
  remarks: string;
  createdAt: string;
  updatedAt: string;
};

export type QuotationDirection = "OUTGOING" | "INCOMING";
export type QuotationStatus = "DRAFT" | "SENT" | "WON" | "LOST";

/** A fee, or a row of tests: then amount = qty x rate, and test is the key of a standard test (FH_TESTS). */
export type QuotationFee = { description: string; amount: number; qty?: number; unit?: string; rate?: number; test?: string };
export type QuotationScopeSection = { title: string; items: string[] };
/** value is a % of the amount, or a lump sum (LS) in Rs. */
export type QuotationPaymentStage = { description: string; unit: "PERCENT" | "LS"; value: number };
export type QuotationTerms = {
  validity: string[];
  payment: QuotationPaymentStage[];
  timeFrame: string[];
  inclusions: string[];
  exclusions: string[];
  /** Our quotation only; left out in older ones, which print the standard text. */
  taxes?: string[];
  /** Payment lines after the stages, e.g. interest on late payment */
  paymentNotes?: string[];
  /** Printed under the fees, e.g. the performance bonus */
  notes?: string[];
  /** "In case of any query kindly contact" */
  contacts?: string[];
};

export type QuotationWorkOrderPayload = {
  type: "LOI" | "WORK_ORDER";
  orderNo: string;
  orderDate: string;
  amount: number;
  gstPercent: number;
  scope: QuotationScopeSection[];
  terms: QuotationTerms;
  letterUrl?: string | null;
  remarks: string;
};

export type QuotationPayload = {
  direction: QuotationDirection;
  quotationNo: string;
  quotationDate: string;
  companyCode: string;
  workCategory: string;
  nameOfWork: string;
  department: string;
  state: string;
  district: string;
  projectLengthKm: number;
  /** OUTGOING: the client. INCOMING: the vendor. */
  partyName: string;
  partyAddress: string;
  partyPincode: string;
  partyGstNumber: string;
  contactName: string;
  contactNumber: string;
  email: string;
  fees: QuotationFee[];
  gstPercent: number;
  scope: QuotationScopeSection[];
  terms: QuotationTerms;
  status: QuotationStatus;
  attachmentUrl?: string | null;
  remarks: string;
  tenderBidId?: string | null;
  /** Set when it is made from a Detailed Design estimate */
  designEstimateId?: string | null;
};

export type QuotationWorkOrderItem = QuotationWorkOrderPayload & {
  id: string;
  linkedProjectId?: string | null;
  linkedProject?: { id: string; name: string; projectNumber?: string | null } | null;
};

export type QuotationItem = QuotationPayload & {
  id: string;
  /** Sum of the fees, before GST */
  amount: number;
  workOrder?: QuotationWorkOrderItem | null;
  /** The Detailed Design estimate it was made from */
  designEstimate?: { id: string } | null;
};

/** The standard quotation of a service, read from the uploaded file. */
export type QuotationFormatPayload = {
  fileUrl: string;
  fileName: string;
  scope: QuotationScopeSection[];
  terms: QuotationTerms;
};
export type QuotationFormatItem = QuotationFormatPayload & { workCategory: string; updatedAt: string };

export type QuotationTenderBid = Pick<
  TenderBidItem,
  "id" | "srNo" | "nameOfWork" | "workCategory" | "client" | "state" | "projectLengthKm"
>;

export type SecurityDepositType = "PERFORMANCE_SECURITY" | "BANK_GUARANTEE" | "FDR" | "SECURITY_BOND";

export type PreContractActivityItem = {
  id: string;
  srNo: number;
  tenderBidId?: string | null;
  nameOfWork: string;
  workCategory: string;
  client: string;
  state: string;
  awardOfProjectDate?: string | null;
  awardOfProjectLetterUrl?: string | null;
  securityDepositType?: SecurityDepositType | null;
  sdBank: string;
  sdIssuedDate?: string | null;
  sdNumber: string;
  sdAmount: number;
  sdExpiryDate?: string | null;
  sdLetterUrl?: string | null;
  additionalSdType?: SecurityDepositType | null;
  additionalSdBank: string;
  additionalSdIssuedDate?: string | null;
  additionalSdNumber: string;
  additionalSdAmount: number;
  additionalSdExpiryDate?: string | null;
  additionalSdLetterUrl?: string | null;
  signingAgreementDate?: string | null;
  signingAgreementLetterUrl?: string | null;
  proceedingOrderDate?: string | null;
  proceedingOrderLetterUrl?: string | null;
  piPlPolicyNo: string;
  piPlPolicyDate?: string | null;
  piPlPolicyAmount: number;
  piPlPolicyIssueDate?: string | null;
  piPlPolicyExpiryDate?: string | null;
  piPlPolicyLetterUrl?: string | null;
  wcPolicyNo: string;
  wcPolicyDate?: string | null;
  wcPolicyAmount: number;
  wcPolicyIssueDate?: string | null;
  wcPolicyExpiryDate?: string | null;
  wcPolicyLetterUrl?: string | null;
  insurancePolicy: string;
  remarks: string;
  createdAt: string;
  updatedAt: string;
};

export type ContractActivityItem = {
  id: string;
  srNo: number;
  tenderBidId?: string | null;
  nameOfWork: string;
  nameOfBidder: string;
  bidInvitingAuthority: string;
  bidInvitingAuthorityAddress: string;
  workCategory: string;
  client: string;
  state: string;
  securityDepositType?: SecurityDepositType | null;
  sdBank: string;
  sdIssuedDate?: string | null;
  sdNumber: string;
  sdAmount: number;
  sdExpiryDate?: string | null;
  sdLetterUrl?: string | null;
  additionalSdType?: SecurityDepositType | null;
  additionalSdBank: string;
  additionalSdIssuedDate?: string | null;
  additionalSdNumber: string;
  additionalSdAmount: number;
  additionalSdExpiryDate?: string | null;
  additionalSdLetterUrl?: string | null;
  proceedingOrderDate?: string | null;
  proceedingOrderLetterUrl?: string | null;
  woAmount: number;
  piPlPolicyNo: string;
  piPlPolicyDate?: string | null;
  piPlPolicyAmount: number;
  piPlPolicyIssueDate?: string | null;
  piPlPolicyExpiryDate?: string | null;
  piPlPolicyLetterUrl?: string | null;
  wcPolicyNo: string;
  wcPolicyDate?: string | null;
  wcPolicyAmount: number;
  wcPolicyIssueDate?: string | null;
  wcPolicyExpiryDate?: string | null;
  wcPolicyLetterUrl?: string | null;
  remarks: string;
  /** Set once "Create Project" has generated an Admin project from this contract. */
  linkedProjectId?: string | null;
  createdAt: string;
  updatedAt: string;
};

export const WORK_CATEGORY_OPTIONS = [
  { code: "AE", label: "Authority Engineer" },
  { code: "IE", label: "Independent Engineer" },
  { code: "PM", label: "Project Management Consultant" },
  { code: "TP", label: "Third Party Inspection" },
  { code: "PC", label: "Proof Checking" },
  { code: "FH", label: "Field Highway Testing" },
  { code: "RS", label: "Road Safety Audit" },
  { code: "EA", label: "Environment Audit" },
  { code: "IR", label: "Road Infrastructure Designs" },
  { code: "IB", label: "Bridge Infrastructure Designs" },
  { code: "IS", label: "Industrial Infrastructure & Park" },
  { code: "MS", label: "Marine Infrastructure" },
  { code: "DD", label: "Detail Design Infrastructure" },
  { code: "HE", label: "Hydro Engineering" },
  { code: "TE", label: "Tunnel Engineering" }
] as const;

export const CLIENT_OPTIONS = [
  "NHAI",
  "NHIDCL",
  "BRO",
  "R&B",
  "Panchayat",
  "UDA",
  "MoRT&H",
  "GIDC"
] as const;

export const SECURITY_DEPOSIT_TYPE_OPTIONS: Array<{ value: SecurityDepositType; label: string }> = [
  { value: "PERFORMANCE_SECURITY", label: "Performance Security" },
  { value: "BANK_GUARANTEE", label: "Bank Guarantee" },
  { value: "FDR", label: "FDR" },
  { value: "SECURITY_BOND", label: "Security Bond" },
];

export const EMD_TYPE_OPTIONS = [
  "Bank Guarantee",
  "FDR",
  "D.D.",
  "NEFT",
  "RTGS",
] as const;

// ─── Calculate Hours (Leave + Overtime) ───────────────────────────────────

export type LeaveType = "FULL_DAY" | "HALF_DAY" | "SHORT_LEAVE";
export type HoursRequestStatus = "PENDING" | "APPROVED" | "REJECTED";
export type CalculationPeriodStatus = "ACTIVE" | "CLOSED";

export type CalculationPeriodItem = {
  id: string;
  startDate: string;
  endDate: string;
  status: CalculationPeriodStatus;
  createdAt: string;
  closedAt?: string | null;
};

export type HoursEmployeeRef = { id: string; name: string; email: string };

type HoursRequestBase = {
  id: string;
  employeeId: string;
  employee: HoursEmployeeRef;
  calculationPeriodId: string;
  /** A single sortable/displayable date — startDate for leave, the work date for overtime. */
  date: string;
  durationMinutes: number;
  durationLabel: string;
  status: HoursRequestStatus;
  approvedById?: string | null;
  approvedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
  updatedAt: string;
};

export type LeaveRequestItem = HoursRequestBase & {
  requestType: "LEAVE";
  startDate: string;
  endDate: string;
  numberOfDays: number;
  leaveType: LeaveType;
  reason: string;
};

export type OvertimeRequestItem = HoursRequestBase & {
  requestType: "OVERTIME";
  project: string;
  startTime: string;
  endTime: string;
  reason: string;
};

export type HoursAdminRequestItem = LeaveRequestItem | OvertimeRequestItem;

export type HoursLeaveBucket = { count: number; minutes: number; label: string };

export type HoursSummaryItem = {
  period: { id: string; startDate: string; endDate: string; status: CalculationPeriodStatus };
  leave: {
    fullDay: HoursLeaveBucket;
    halfDay: HoursLeaveBucket;
    shortLeave: HoursLeaveBucket;
    totalCount: number;
    totalMinutes: number;
    totalLabel: string;
  };
  approvedOvertimeMinutes: number;
  approvedOvertimeLabel: string;
  /** Total settled via admin's "Convert to Leave" action for this period. */
  convertedMinutes: number;
  convertedLabel: string;
  remainingMinutes: number;
  remainingLabel: string;
  /** True once the period has ended and there's an uncovered balance left to settle. */
  canConvert: boolean;
  pendingCount: number;
};

export type HoursLeaveBreakdownRow = {
  id: string;
  startDate: string;
  endDate: string;
  numberOfDays: number;
  leaveType: LeaveType;
  reason: string;
  durationMinutes: number;
  durationLabel: string;
  coveredMinutes: number;
  coveredLabel: string;
  remainingMinutes: number;
  coverageStatus: "COVERED" | "PARTIALLY_COVERED" | "NOT_COVERED";
  /** P = treated as present (covered or auto-exempt), L = leave still stands uncovered. */
  modification: "P" | "L";
  /** What resolved this leave, if anything: approved overtime, an admin conversion, or none. */
  adjustmentAgainst: "OT" | "OL" | "-";
  /** Set when an admin directly excused this leave from needing coverage ("Obedient Leave"). */
  obedientReason: string | null;
};

export type HoursOvertimeBreakdownRow = {
  id: string;
  date: string;
  project: string;
  startTime: string;
  endTime: string;
  reason: string;
  durationMinutes: number;
  durationLabel: string;
  appliedMinutes: number;
  appliedLabel: string;
  extraMinutes: number;
  extraLabel: string;
};

export type HoursAllocationRow = {
  leaveId: string;
  leaveDate: string;
  leaveType: LeaveType;
  overtimeId: string;
  overtimeDate: string;
  minutesApplied: number;
  minutesAppliedLabel: string;
};

export type HoursBreakdownItem = {
  leaveBreakdown: HoursLeaveBreakdownRow[];
  overtimeBreakdown: HoursOvertimeBreakdownRow[];
  allocations: HoursAllocationRow[];
};

export type HoursReportItem = HoursSummaryItem & HoursBreakdownItem;

/** Employee request to reopen dates of an already-closed cycle for overtime entry. */
export type PastOvertimeAccessItem = {
  id: string;
  employeeId: string;
  employee: HoursEmployeeRef;
  startDate: string;
  endDate: string;
  numberOfDays: number;
  reason: string;
  status: HoursRequestStatus;
  reviewedAt?: string | null;
  rejectionReason?: string | null;
  createdAt: string;
};

export type ConvertedLeaveItem = {
  id: string;
  employeeId: string;
  employee: HoursEmployeeRef;
  calculationPeriodId: string;
  calculationPeriod?: { id: string; startDate: string; endDate: string };
  durationMinutes: number;
  durationLabel: string;
  reason: string;
  convertedById: string;
  convertedBy: HoursEmployeeRef;
  convertedAt: string;
  createdAt: string;
};

export type HoursEmployeeReportItem = HoursReportItem & {
  employee: HoursEmployeeRef;
  convertedLeaves: ConvertedLeaveItem[];
};

export type HoursAllEmployeesReportItem = {
  period: { id: string; startDate: string; endDate: string; status: CalculationPeriodStatus };
  employees: HoursEmployeeReportItem[];
};

// ---- Travel Management ----

export type TravelRequestStatus =
  | "DRAFT"
  | "PENDING_COORDINATOR"
  | "PENDING_ADMIN"
  | "PENDING_HOD"
  | "APPROVED"
  | "BOOKED"
  | "REJECTED"
  | "CHANGES_REQUESTED"
  | "CANCELLED";
export type TravelMode = "FLIGHT" | "TRAIN" | "BUS" | "CAB" | "HOTEL";
export type TravelJourneyTime = "MORNING" | "EVENING";
export type TravelAction = "SUBMITTED" | "FORWARDED" | "APPROVED" | "REJECTED" | "CHANGES_REQUESTED" | "BOOKED" | "CANCELLED";

/** An employee or coordinator, as the Travel Desk manages them. */
export type TravelPerson = {
  id: string;
  name: string;
  email: string;
  username: string | null;
  role: "EMPLOYEE" | "COORDINATOR";
  employeeCode: string | null;
  designation: string | null;
  department: string | null;
  contactNumber: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  travelCoordinatorId: string | null;
  travelCoordinator: { id: string; name: string } | null;
  _count: { travelEmployees: number };
  createdAt: string;
};

/** Shown once, right after the Travel Desk adds a person or resets their password. */
export type TravelCredentials = { username: string; email: string; password: string };

export type TravelPersonInput = {
  name: string;
  designation: string;
  department: string;
  employeeCode?: string | null;
  contactNumber?: string | null;
  email?: string | null;
  coordinatorId?: string | null;
};

export type TravelPassenger = {
  name: string;
  department: string;
  age: number | null;
  gender: string;
  travelClass: string;
  mobile: string;
};

export type TravelRequestInput = {
  fromPlace: string;
  toPlace: string;
  journeyDate: string;
  journeyTime: TravelJourneyTime;
  persons: number;
  mode: TravelMode;
  bookingFor: string;
  projectNumber: string;
  purpose: string;
  isUrgent: boolean;
  passengers: TravelPassenger[];
  submit: boolean;
};

type TravelPersonRef = { id: string; name: string; designation: string | null };

export type TravelRequestSummary = {
  id: string;
  requestNo: string | null;
  status: TravelRequestStatus;
  fromPlace: string;
  toPlace: string;
  journeyDate: string;
  journeyTime: TravelJourneyTime;
  persons: number;
  mode: TravelMode;
  projectNumber: string;
  isUrgent: boolean;
  submittedAt: string | null;
  createdAt: string;
  updatedAt: string;
  employee: { id: string; name: string; department: string | null; designation: string | null };
  coordinator: { id: string; name: string } | null;
  booking: { pnrNo: string; amount: number; bookingDate: string } | null;
  _count: { passengers: number; attachments: number };
};

/** One choice the Travel Desk gives the HOD. Sent only to those two. */
export type TravelOptionInput = { mode: TravelMode; title: string; details: string; amount: number; link: string };
export type TravelOption = TravelOptionInput & { id: string; srNo: number; isSelected: boolean };

export type TravelRequestDetail = Omit<TravelRequestSummary, "employee" | "coordinator" | "booking" | "_count"> & {
  employeeId: string;
  coordinatorId: string | null;
  bookingFor: string;
  purpose: string;
  employee: TravelPersonRef & { email: string; department: string | null; contactNumber: string | null; employeeCode: string | null };
  coordinator: TravelPersonRef | null;
  passengers: Array<TravelPassenger & { id: string; srNo: number }>;
  approvals: Array<{
    id: string;
    actorRole: Role;
    action: TravelAction;
    fromStatus: TravelRequestStatus;
    toStatus: TravelRequestStatus;
    remarks: string | null;
    createdAt: string;
    actor: TravelPersonRef;
  }>;
  booking: {
    bookingDate: string;
    pnrNo: string;
    amount: number;
    ticketSentTo: string;
    bookingNo: string;
    bookedBy: TravelPersonRef;
  } | null;
  attachments: Array<{ id: string; attachmentId: string; fileName: string; mimeType: string; url: string; createdAt: string }>;
  options: TravelOption[];
  /** For the Travel Desk while the request waits for the HOD: each HOD's private link. */
  approvalLinks?: Array<{ name: string; email: string; token: string }>;
};

/** One request as the HOD sees it on the private link. */
export type TravelApprovalView = Pick<
  TravelRequestDetail,
  "requestNo" | "fromPlace" | "toPlace" | "journeyDate" | "journeyTime" | "persons" | "mode" | "bookingFor" | "projectNumber" | "purpose" | "isUrgent" | "options"
> & {
  hodName: string;
  employee: { name: string; designation: string | null; department: string | null };
  passengers: string[];
  adminName: string;
  adminRemarks: string | null;
};

export type TravelBookingInput = {
  bookingDate: string;
  pnrNo: string;
  amount: number;
  ticketSentTo: string;
  bookingNo: string;
  attachmentIds: string[];
};
