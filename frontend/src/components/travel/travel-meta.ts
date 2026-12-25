import type { Role, TravelAction, TravelMode, TravelOptionInput, TravelRequestStatus } from "@/lib/domain";

export const STATUS_LABEL: Record<TravelRequestStatus, string> = {
  DRAFT: "Draft",
  PENDING_COORDINATOR: "Pending Coordinator",
  PENDING_ADMIN: "Pending Travel Desk Approval",
  PENDING_HOD: "Pending HOD Approval",
  APPROVED: "Approved — To Book",
  BOOKED: "Booked",
  REJECTED: "Rejected",
  CHANGES_REQUESTED: "Changes Requested",
  CANCELLED: "Cancelled"
};

export const STATUS_CLASS: Record<TravelRequestStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground border-border",
  PENDING_COORDINATOR: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  PENDING_ADMIN: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  PENDING_HOD: "bg-amber-500/15 text-amber-600 border-amber-500/30",
  APPROVED: "bg-sky-500/15 text-sky-600 border-sky-500/30",
  BOOKED: "bg-emerald-500/15 text-emerald-600 border-emerald-500/30",
  REJECTED: "bg-destructive/15 text-destructive border-destructive/30",
  CHANGES_REQUESTED: "bg-orange-500/15 text-orange-600 border-orange-500/30",
  CANCELLED: "bg-muted text-muted-foreground border-border"
};

export const MODE_LABEL: Record<TravelMode, string> = { FLIGHT: "Flight", TRAIN: "Train", BUS: "Bus", CAB: "Cab", HOTEL: "Hotel" };

/** Where the Travel Desk looks for and books each mode. Change the list here. */
export const BOOKING_SITES: Record<TravelMode, Array<{ name: string; url: string }>> = {
  FLIGHT: [
    { name: "MakeMyTrip", url: "https://www.makemytrip.com/flights/" },
    { name: "Cleartrip", url: "https://www.cleartrip.com/flights" },
    { name: "EaseMyTrip", url: "https://www.easemytrip.com/flights.html" },
    { name: "Google Flights", url: "https://www.google.com/travel/flights" }
  ],
  TRAIN: [{ name: "IRCTC", url: "https://www.irctc.co.in/nget/train-search" }],
  BUS: [
    { name: "redBus", url: "https://www.redbus.in/" },
    { name: "AbhiBus", url: "https://www.abhibus.com/" },
    { name: "GSRTC", url: "https://www.gsrtc.in/" }
  ],
  CAB: [
    { name: "MakeMyTrip Cabs", url: "https://www.makemytrip.com/cabs/" },
    { name: "Savaari", url: "https://www.savaari.com/" }
  ],
  HOTEL: [
    { name: "MakeMyTrip Hotels", url: "https://www.makemytrip.com/hotels/" },
    { name: "Booking.com", url: "https://www.booking.com/" },
    { name: "Goibibo Hotels", url: "https://www.goibibo.com/hotels/" }
  ]
};

/** An option while the Travel Desk types it. */
export type OptionDraft = { mode: TravelMode; title: string; details: string; amount: string; link: string };

/** The options to send, or null while a started one has no name or amount, or none is written. Empty rows are dropped. */
export function optionsToSend(drafts: OptionDraft[]): TravelOptionInput[] | null {
  const started = drafts.filter((d) => [d.title, d.details, d.amount, d.link].some((v) => v.trim()));
  if (!started.length || started.some((d) => !d.title.trim() || d.amount.trim() === "" || !(Number(d.amount) >= 0))) return null;
  return started.map((d) => {
    const link = d.link.trim();
    return {
      mode: d.mode,
      title: d.title.trim(),
      details: d.details.trim(),
      amount: Number(d.amount),
      link: link && !/^https?:\/\//i.test(link) ? `https://${link}` : link
    };
  });
}

export const ACTION_LABEL: Record<TravelAction, string> = {
  SUBMITTED: "Submitted",
  FORWARDED: "Forwarded to the Travel Desk",
  APPROVED: "Approved",
  REJECTED: "Rejected",
  CHANGES_REQUESTED: "Changes requested",
  BOOKED: "Ticket booked",
  CANCELLED: "Cancelled"
};

export const ROLE_LABEL: Partial<Record<Role, string>> = {
  EMPLOYEE: "Employee",
  COORDINATOR: "Coordinator",
  PMO: "Travel Desk",
  HOD: "HOD"
};

/** Where each role's travel pages live. */
export function travelBase(role?: Role | null) {
  if (role === "PMO") return "/administrative/travel";
  if (role === "HOD") return "/hod/travel";
  if (role === "COORDINATOR") return "/coordinator/travel";
  return "/app/travel";
}

/** Travel SOP rules shown on the request form. Change them here. */
export const TRAVEL_RULES = {
  /** 3.3: a flight is booked at least this many hours before travel; sooner needs urgent approval. */
  flightMinHours: 48,
  /** 3.4: Tatkal opens at 10:00 AM, so ask before then. */
  tatkalCutoff: "10:00 AM"
};

/** The steps a request goes through, for the progress bar. */
export const STEPS: Array<{ label: string; done: (s: TravelRequestStatus) => boolean }> = [
  { label: "Submitted", done: (s) => s !== "DRAFT" },
  { label: "Coordinator", done: (s) => ["PENDING_ADMIN", "PENDING_HOD", "APPROVED", "BOOKED"].includes(s) },
  { label: "Travel Desk", done: (s) => ["PENDING_HOD", "APPROVED", "BOOKED"].includes(s) },
  { label: "HOD", done: (s) => ["APPROVED", "BOOKED"].includes(s) },
  { label: "Booked", done: (s) => s === "BOOKED" }
];

export function fmtDate(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
}

export function fmtDateTime(value?: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/** The message to give a person: where to log in and their first password. */
export function credentialsText(name: string, c: { username: string; password: string }, site = window.location.origin) {
  return [
    `Sankalp login for ${name}`,
    `Website: ${site}`,
    `Username: ${c.username}`,
    `Temporary password: ${c.password}`,
    "You will be asked to set your own password when you first log in."
  ].join("\n");
}
