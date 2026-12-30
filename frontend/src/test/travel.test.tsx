/* eslint-disable @typescript-eslint/no-explicit-any -- fixtures carry only the fields read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import * as XLSX from "xlsx";
import { nextTravelStatus, temporaryPassword, uniqueUsername, usernameBase } from "../../../backend/src/utils/travel-workflow";
import { approvalLinkExpired, makeApprovalToken, readApprovalToken } from "../../../backend/src/utils/travel-approval-link";
import { travelActionSchema, travelApprovalLinkDecisionSchema, travelPersonSchema, travelRequestSchema } from "../../../backend/src/validators/travel.validator";
import { api, authStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { buildTravelAnnexurePdf } from "@/lib/travel-annexure-pdf";
import type { TravelRequestDetail } from "@/lib/domain";
import { TravelRequestForm } from "@/components/travel/TravelRequestForm";
import TravelPeoplePage from "@/components/travel/TravelPeoplePage";
import { parseTravelPeople } from "@/lib/travel-people-import";
import { credentialsText, optionsToSend } from "@/components/travel/travel-meta";
import TravelApprovalPage from "@/components/travel/TravelApprovalPage";
import TravelRequestDetailPage from "@/components/travel/TravelRequestDetailPage";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("moves a request employee → coordinator → Travel Desk → HOD → booking, and refuses steps out of turn", () => {
  expect(nextTravelStatus("COORDINATOR", "PENDING_COORDINATOR", "FORWARDED")).toBe("PENDING_ADMIN");
  expect(nextTravelStatus("PMO", "PENDING_ADMIN", "APPROVED")).toBe("PENDING_HOD");
  expect(nextTravelStatus("HOD", "PENDING_HOD", "APPROVED")).toBe("APPROVED");
  // The HOD's rejection goes back to the Travel Desk, never straight to the employee.
  expect(nextTravelStatus("HOD", "PENDING_HOD", "REJECTED")).toBe("PENDING_ADMIN");
  expect(nextTravelStatus("HOD", "PENDING_HOD", "CHANGES_REQUESTED")).toBeNull();
  expect(nextTravelStatus("PMO", "PENDING_ADMIN", "REJECTED")).toBe("REJECTED");
  // Out of turn: the HOD before the Travel Desk, the Travel Desk before the coordinator, anything after a rejection.
  expect(nextTravelStatus("HOD", "PENDING_ADMIN", "APPROVED")).toBeNull();
  expect(nextTravelStatus("PMO", "PENDING_COORDINATOR", "APPROVED")).toBeNull();
  expect(nextTravelStatus("PMO", "REJECTED", "APPROVED")).toBeNull();
  expect(nextTravelStatus("EMPLOYEE", "PENDING_HOD", "APPROVED")).toBeNull();
  // The employee can cancel until it is approved; only the Travel Desk cancels an approved or booked trip.
  expect(nextTravelStatus("EMPLOYEE", "PENDING_HOD", "CANCELLED")).toBe("CANCELLED");
  expect(nextTravelStatus("EMPLOYEE", "BOOKED", "CANCELLED")).toBeNull();
  expect(nextTravelStatus("PMO", "BOOKED", "CANCELLED")).toBe("CANCELLED");
});

it("makes unique usernames from the name and strong temporary passwords", async () => {
  expect(usernameBase("Afzal Surti")).toBe("afzal.surti");
  expect(usernameBase("  Dr. R.K. Shah ")).toBe("dr.r.k.shah");
  const taken = new Set(["afzal.surti", "afzal.surti2"]);
  expect(await uniqueUsername("Afzal Surti", async (u) => taken.has(u))).toBe("afzal.surti3");
  const passwords = Array.from({ length: 20 }, () => temporaryPassword());
  for (const p of passwords) {
    expect(p).toMatch(/^[A-Za-z][A-Za-z0-9]{8}[2-9]$/);
    expect(p).not.toMatch(/[O0Il1]/);
  }
  expect(new Set(passwords).size).toBe(20);
});

it("checks the request, the reviewer's remarks and the person the Travel Desk adds", () => {
  const request = {
    fromPlace: "Vadodara",
    toPlace: "Delhi",
    journeyDate: "2027-01-10",
    journeyTime: "MORNING",
    persons: 1,
    mode: "TRAIN",
    purpose: "Site inspection"
  };
  expect(travelRequestSchema.safeParse(request).success).toBe(true);
  expect(travelRequestSchema.safeParse({ ...request, purpose: "" }).success).toBe(false);
  expect(travelRequestSchema.safeParse({ ...request, mode: "SHIP" }).success).toBe(false);
  expect(travelActionSchema.safeParse({ action: "APPROVED" }).success).toBe(true);
  expect(travelActionSchema.safeParse({ action: "REJECTED" }).success).toBe(false);
  expect(travelActionSchema.safeParse({ action: "REJECTED", remarks: "Not needed" }).success).toBe(true);
  expect(travelPersonSchema.safeParse({ kind: "EMPLOYEE", name: "Afzal Surti", designation: "Engineer", department: "IE", email: "" }).success).toBe(true);
  expect(travelPersonSchema.safeParse({ kind: "EMPLOYEE", name: "Afzal Surti", designation: "", department: "IE" }).success).toBe(false);
});

const detail: TravelRequestDetail = {
  id: "t1",
  requestNo: "TRV-2026-0001",
  status: "BOOKED",
  fromPlace: "Vadodara",
  toPlace: "New Delhi",
  journeyDate: "2027-01-10T00:00:00.000Z",
  journeyTime: "MORNING",
  persons: 2,
  mode: "TRAIN",
  bookingFor: "Site visit",
  projectNumber: "GSAE1802R",
  purpose: "Inspection of the bridge site",
  isUrgent: false,
  submittedAt: "2026-12-25T05:00:00.000Z",
  createdAt: "2026-12-25T05:00:00.000Z",
  updatedAt: "2026-12-26T05:00:00.000Z",
  employeeId: "e1",
  coordinatorId: "c1",
  employee: { id: "e1", name: "Afzal Surti", designation: "Engineer", department: "IE", email: "afzal.surti@geo.com", contactNumber: "9876543210", employeeCode: "GDR-7" },
  coordinator: { id: "c1", name: "Riya Shah", designation: "Coordinator" },
  passengers: [
    { id: "p1", srNo: 1, name: "Afzal Surti", department: "IE", age: 28, gender: "Male", travelClass: "3A", mobile: "9876543210" },
    { id: "p2", srNo: 2, name: "Meera Patel", department: "IE", age: 31, gender: "Female", travelClass: "3A", mobile: "9000000000" }
  ],
  approvals: [
    { id: "a1", actorRole: "EMPLOYEE", action: "SUBMITTED", fromStatus: "DRAFT", toStatus: "PENDING_COORDINATOR", remarks: null, createdAt: "2026-12-25T05:00:00.000Z", actor: { id: "e1", name: "Afzal Surti", designation: "Engineer" } },
    { id: "a2", actorRole: "HOD", action: "APPROVED", fromStatus: "PENDING_HOD", toStatus: "APPROVED", remarks: null, createdAt: "2026-12-25T09:00:00.000Z", actor: { id: "h1", name: "Nirav Shah", designation: "Head of Department" } }
  ],
  booking: { bookingDate: "2026-12-26T00:00:00.000Z", pnrNo: "PNR4455667788", amount: 2450.5, ticketSentTo: "Employee — Afzal Surti", bookingNo: "BK-91", bookedBy: { id: "m1", name: "Travel Desk Incharge", designation: null } },
  attachments: [{ id: "ta1", attachmentId: "att1", fileName: "ticket.pdf", mimeType: "application/pdf", url: "/uploads/ticket.pdf", createdAt: "2026-12-26T05:00:00.000Z" }],
  options: []
};

const options = [
  { id: "o1", srNo: 1, mode: "FLIGHT" as const, title: "IndiGo 6E-2031", details: "07:10, direct", amount: 5400, link: "", isSelected: false },
  { id: "o2", srNo: 2, mode: "TRAIN" as const, title: "Rajdhani 12951", details: "3A", amount: 2450, link: "https://www.irctc.co.in/", isSelected: false }
];

it("fills the Annexure A form with the request, passengers, approver and booking", () => {
  const text = buildTravelAnnexurePdf(detail).output();
  for (const expected of [
    "ANNEXURE A",
    "Employee Travel Booking Request",
    "TRAVEL DETAILS",
    "PASSENGER DETAILS",
    "Booking Details",
    "Travel Desk Incharge",
    "Vadodara",
    "New Delhi",
    "GSAE1802R",
    "Meera Patel",
    "Nirav Shah",
    "Head of Department",
    "Rs. 2,450.50",
    "BK-91",
    "afzal.surti@geo.com",
    "(TPI)"
  ]) {
    expect(text).toContain(expected);
  }
  for (const removed of ["STANDARD OPERATING PROCEDURE", "(AGE)", "(GENDER)", "(CLASS)", "PNR"]) {
    expect(text).not.toContain(removed);
  }
});

it("prints Nirav Darji as the approver when the shared HOD login approved", () => {
  const hod = { ...detail.approvals[1], actor: { id: "h1", name: "HOD", designation: null } };
  expect(buildTravelAnnexurePdf({ ...detail, approvals: [detail.approvals[0], hod] }).output()).toContain("Nirav Darji");
  // Not approved yet: no name.
  expect(buildTravelAnnexurePdf({ ...detail, approvals: [detail.approvals[0]] }).output()).not.toContain("Nirav Darji");
});

function wrap(ui: React.ReactNode, path = "/", route = "/") {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path={route} element={ui} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </QueryClientProvider>
  );
}

it("fills the employee's details, makes them the first passenger, and sends the request", async () => {
  vi.spyOn(api, "getProfile").mockResolvedValue({ id: "e1", name: "Afzal Surti", email: "a@x.in", role: "EMPLOYEE", designation: "Engineer", department: "IE", contactNumber: "98765" } as any);
  const create = vi.spyOn(api, "createTravelRequest").mockResolvedValue({ ...detail, id: "new" });
  const onSaved = vi.fn();
  wrap(<TravelRequestForm onClose={() => undefined} onSaved={onSaved} />);

  expect(await screen.findByText("Engineer")).toBeInTheDocument();
  await waitFor(() => expect(screen.getByLabelText("Passenger 1 name")).toHaveValue("Afzal Surti"));
  fireEvent.change(screen.getByLabelText("From (Place)"), { target: { value: "Vadodara" } });
  fireEvent.change(screen.getByLabelText("To (Place)"), { target: { value: "Delhi" } });
  fireEvent.change(screen.getByLabelText("Date of Journey"), { target: { value: "2099-01-10" } });
  fireEvent.change(screen.getByLabelText("Purpose of Visit"), { target: { value: "Site inspection" } });
  fireEvent.click(screen.getByRole("button", { name: /Submit Request/ }));

  await waitFor(() => expect(create).toHaveBeenCalled());
  expect(create.mock.calls[0][0]).toMatchObject({
    fromPlace: "Vadodara",
    toPlace: "Delhi",
    journeyDate: "2099-01-10",
    mode: "TRAIN",
    submit: true,
    passengers: [{ name: "Afzal Surti", department: "IE", mobile: "98765" }]
  });
  await waitFor(() => expect(onSaved).toHaveBeenCalled());
});

it("asks for urgent approval for a flight less than 48 hours away", async () => {
  vi.spyOn(api, "getProfile").mockResolvedValue({ id: "e1", name: "Afzal Surti", email: "a@x.in", role: "EMPLOYEE" } as any);
  wrap(<TravelRequestForm onClose={() => undefined} onSaved={() => undefined} />);
  const tomorrow = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
  fireEvent.change(screen.getByLabelText("From (Place)"), { target: { value: "Vadodara" } });
  fireEvent.change(screen.getByLabelText("To (Place)"), { target: { value: "Delhi" } });
  fireEvent.change(screen.getByLabelText("Date of Journey"), { target: { value: tomorrow } });
  fireEvent.change(screen.getByLabelText("Purpose of Visit"), { target: { value: "Urgent meeting" } });
  fireEvent.click(screen.getByRole("button", { name: "Flight" }));

  expect(screen.getByText(/at least 48 hours before travel/)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Submit Request/ })).toBeDisabled();
  fireEvent.click(screen.getByLabelText(/This is urgent travel/));
  expect(screen.getByRole("button", { name: /Submit Request/ })).toBeEnabled();
});

it("adds an employee with a coordinator and shows the login to give them", async () => {
  vi.spyOn(api, "getTravelPeople").mockResolvedValue([
    { id: "c1", name: "Riya Shah", role: "COORDINATOR", isActive: true, department: "Admin", email: "riya@x.in", username: "riya.shah", _count: { travelEmployees: 0 } } as any
  ]);
  const create = vi.spyOn(api, "createTravelPerson").mockResolvedValue({
    person: { id: "e9", name: "Afzal Surti" } as any,
    credentials: { username: "afzal.surti", email: "afzal.surti@geo.com", password: "Kp7rT2mQx9" }
  });
  wrap(<TravelPeoplePage />);
  fireEvent.click(await screen.findByRole("button", { name: /Add Employee/ }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Full Name"), { target: { value: "Afzal Surti" } });
  fireEvent.change(within(dialog).getByLabelText("Designation"), { target: { value: "Engineer" } });
  fireEvent.change(within(dialog).getByLabelText("Department"), { target: { value: "IE" } });
  fireEvent.change(within(dialog).getByLabelText("Coordinator"), { target: { value: "c1" } });
  fireEvent.click(within(dialog).getByRole("button", { name: /Add Employee & make login/ }));

  await waitFor(() =>
    expect(create).toHaveBeenCalledWith("EMPLOYEE", expect.objectContaining({ name: "Afzal Surti", designation: "Engineer", department: "IE", coordinatorId: "c1" }))
  );
  expect(await screen.findByText("Login for Afzal Surti")).toBeInTheDocument();
  expect(screen.getByText("afzal.surti")).toBeInTheDocument();
  expect(screen.getByText("Kp7rT2mQx9")).toBeInTheDocument();
  expect(credentialsText("Afzal Surti", { username: "afzal.surti", password: "Kp7rT2mQx9" }, "https://sankalp.geoapp.in")).toContain(
    "Username: afzal.surti\nTemporary password: Kp7rT2mQx9"
  );
});

it("lets the HOD only approve or reject, and needs remarks to reject", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "h1", name: "Nirav Shah", email: "h@x.in", role: "HOD" } });
  vi.spyOn(api, "getTravelRequest").mockResolvedValue({ ...detail, status: "PENDING_HOD", booking: null, attachments: [], options });
  const act = vi.spyOn(api, "actOnTravelRequest").mockResolvedValue({ ...detail, status: "APPROVED", booking: null, attachments: [] });
  wrap(<TravelRequestDetailPage />, "/hod/travel/t1", "/hod/travel/:id");

  expect(await screen.findByText("Pending HOD Approval")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /^Reject/ })).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Send back/ })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Remarks"), { target: { value: "Go by train" } });
  expect(screen.getByRole("button", { name: /^Reject/ })).toBeEnabled();
  expect(screen.getByText(/Rajdhani/)).toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(act).toHaveBeenCalledWith("t1", "APPROVED", "Go by train", {}));
});

it("lets the Travel Desk see the booking websites and send options, after the HOD rejected the first ones", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "m1", name: "Desk", email: "d@x.in", role: "PMO" } });
  const rejected = { ...detail.approvals[1], id: "a3", action: "REJECTED" as const, toStatus: "PENDING_ADMIN" as const, remarks: "Too costly" };
  vi.spyOn(api, "getTravelRequest").mockResolvedValue({ ...detail, status: "PENDING_ADMIN", booking: null, attachments: [], approvals: [detail.approvals[0], rejected] });
  const act = vi.spyOn(api, "actOnTravelRequest").mockResolvedValue({ ...detail, status: "PENDING_HOD", booking: null, attachments: [], options });
  wrap(<TravelRequestDetailPage />, "/administrative/travel/t1", "/administrative/travel/:id");

  expect(await screen.findByText(/The HOD rejected this request/)).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /IRCTC/ })).toHaveAttribute("href", "https://www.irctc.co.in/nget/train-search");
  const send = screen.getByRole("button", { name: "Send options to HOD" });
  expect(send).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Option 1 name"), { target: { value: "Rajdhani 12951" } });
  fireEvent.change(screen.getByLabelText("Option 1 amount"), { target: { value: "2450" } });
  fireEvent.click(send);
  await waitFor(() =>
    expect(act).toHaveBeenCalledWith("t1", "APPROVED", undefined, { options: [{ mode: "TRAIN", title: "Rajdhani 12951", details: "", amount: 2450, link: "" }] })
  );
});

it("accepts only untouched approval links, for 7 days", () => {
  const token = makeApprovalToken("a1", "h1", "secret");
  expect(readApprovalToken(token, "secret")).toEqual({ approvalId: "a1", hodId: "h1" });
  expect(readApprovalToken(token, "other")).toBeNull();
  expect(readApprovalToken(token.replace("a1", "a2"), "secret")).toBeNull();
  expect(readApprovalToken(token.replace("h1", "h2"), "secret")).toBeNull();
  expect(readApprovalToken("a1.h1", "secret")).toBeNull();
  const sent = new Date("2027-01-01T00:00:00Z");
  expect(approvalLinkExpired(sent, new Date("2027-01-07T00:00:00Z"))).toBe(false);
  expect(approvalLinkExpired(sent, new Date("2027-01-09T00:00:00Z"))).toBe(true);
  expect(travelApprovalLinkDecisionSchema.safeParse({ token, action: "REJECTED" }).success).toBe(false);
  expect(travelApprovalLinkDecisionSchema.safeParse({ token, action: "CANCELLED", remarks: "x" }).success).toBe(false);
});

const approvalView = {
  ...detail, hodName: "Nirav Shah", employee: { name: "Afzal Surti", designation: "Engineer", department: "IE" },
  passengers: ["Afzal Surti", "Meera Patel"], options, adminName: "Desk", adminRemarks: "Train is cheaper"
};

it("shows the HOD one request on the link without a login, and saves a yes with the remark", async () => {
  vi.spyOn(api, "getTravelApproval").mockResolvedValue(approvalView);
  const decide = vi.spyOn(api, "decideTravelApproval").mockResolvedValue({ requestNo: "TRV-2026-0001", action: "APPROVED" });
  wrap(<TravelApprovalPage />, "/travel-approval#tok", "/travel-approval");

  expect(await screen.findByText("Train is cheaper")).toBeInTheDocument();
  expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: /No/ })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Your remark"), { target: { value: "Fine" } });
  fireEvent.click(screen.getByRole("button", { name: /Yes/ }));
  expect(await screen.findByText("Approved")).toBeInTheDocument();
  expect(decide).toHaveBeenCalledWith({ token: "tok", action: "APPROVED", remarks: "Fine" });
});

it("tells the HOD when the link no longer works", async () => {
  vi.spyOn(api, "getTravelApproval").mockRejectedValue(new Error("This link is not valid any more."));
  wrap(<TravelApprovalPage />, "/travel-approval#old", "/travel-approval");
  expect(await screen.findByText("This link is not valid any more.")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Yes/ })).not.toBeInTheDocument();
});

it("gives the Travel Desk the HOD's link to send", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "m1", name: "Desk", email: "d@x.in", role: "PMO" } });
  vi.spyOn(api, "getTravelRequest").mockResolvedValue({
    ...detail, status: "PENDING_HOD", booking: null, attachments: [], options, approvalLinks: [{ name: "Nirav Shah", email: "n@x.in", token: "a.h.sig" }]
  });
  wrap(<TravelRequestDetailPage />, "/administrative/travel/t1", "/administrative/travel/:id");
  expect(await screen.findByRole("button", { name: "Copy link" })).toBeInTheDocument();
  expect(decodeURIComponent(screen.getByRole("link", { name: /WhatsApp/ }).getAttribute("href")!)).toContain("/travel-approval#a.h.sig");
});

it("drops empty options, refuses half-written ones and completes links", () => {
  const blank = { mode: "BUS" as const, title: "", details: "", amount: "", link: "" };
  expect(optionsToSend([blank])).toBeNull();
  expect(optionsToSend([{ ...blank, title: "GSRTC Volvo" }])).toBeNull();
  const sent = optionsToSend([{ ...blank, title: "GSRTC Volvo", amount: "650", link: "gsrtc.in/x" }, blank]);
  expect(sent).toEqual([{ mode: "BUS", title: "GSRTC Volvo", details: "", amount: 650, link: "https://gsrtc.in/x" }]);
  expect(travelActionSchema.safeParse({ action: "APPROVED", options: sent }).success).toBe(true);
  expect(travelActionSchema.safeParse({ action: "APPROVED", options: [{ ...sent![0], link: "javascript:alert(1)" }] }).success).toBe(false);
});

it("lets a coordinator cancel their own request but not review it", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "e1", name: "Riya Shah", email: "r@x.in", role: "COORDINATOR" } });
  vi.spyOn(api, "getTravelRequest").mockResolvedValue({ ...detail, status: "PENDING_ADMIN", coordinatorId: null, coordinator: null, booking: null, attachments: [] });
  wrap(<TravelRequestDetailPage />, "/coordinator/travel/t1", "/coordinator/travel/:id");
  expect(await screen.findByRole("button", { name: "Cancel request" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Forward/ })).not.toBeInTheDocument();
});

it("reads only names and designations from the employee Excel", () => {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["Sr.No", "Emp Code", "Name", "Desigantion ", "Highest Education "],
    [1, "X1", "Asha  Rao ", " SITE ENGINEER ", "BE"],
    [2, "", "", "", ""]
  ]);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, "Sheet1");
  expect(parseTravelPeople(XLSX.write(book, { type: "array", bookType: "xlsx" }))).toEqual([{ name: "Asha Rao", designation: "SITE ENGINEER" }]);
});

it("makes an employee a coordinator and assigns a coordinator to the selected employees", async () => {
  const base = { isActive: true, email: "x@x.in", username: "x", _count: { travelEmployees: 0 } };
  vi.spyOn(api, "getTravelPeople").mockResolvedValue([
    { ...base, id: "c1", name: "Riya Shah", role: "COORDINATOR" } as any,
    { ...base, id: "e1", name: "Asha Rao", role: "EMPLOYEE" } as any,
    { ...base, id: "e2", name: "Ravi Jain", role: "EMPLOYEE" } as any
  ]);
  vi.spyOn(window, "confirm").mockReturnValue(true);
  const role = vi.spyOn(api, "setTravelPersonRole").mockResolvedValue({ id: "e1", name: "Asha Rao", role: "COORDINATOR" } as any);
  const assign = vi.spyOn(api, "assignTravelCoordinator").mockResolvedValue({ updated: 2 });
  wrap(<TravelPeoplePage />);

  fireEvent.click(await screen.findByLabelText("Select all shown employees"));
  fireEvent.change(screen.getByLabelText("Coordinator to assign"), { target: { value: "c1" } });
  fireEvent.click(screen.getByRole("button", { name: "Assign coordinator" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith(["e1", "e2"], "c1"));
  fireEvent.click(screen.getByRole("button", { name: "Make coordinator: Asha Rao" }));
  await waitFor(() => expect(role).toHaveBeenCalledWith("e1", "COORDINATOR"));
});

it("shows the employee the booking and the ticket to download", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "e1", name: "Afzal Surti", email: "a@x.in", role: "EMPLOYEE" } });
  vi.spyOn(api, "getTravelRequest").mockResolvedValue(detail);
  wrap(<TravelRequestDetailPage />, "/app/travel/t1", "/app/travel/:id");

  expect(await screen.findByText("PNR4455667788")).toBeInTheDocument();
  expect(screen.getByText("ticket.pdf")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Download/ })).toHaveAttribute("download", "ticket.pdf");
  expect(screen.getByRole("button", { name: /Download Annexure A PDF/ })).toBeInTheDocument();
  // Booked: nothing left for the employee to do, and no booking form.
  expect(screen.queryByRole("button", { name: /Cancel request/ })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Confirm Booking/ })).not.toBeInTheDocument();
});
