/* eslint-disable @typescript-eslint/no-explicit-any -- fixtures carry only the fields read */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { nextTravelStatus, temporaryPassword, uniqueUsername, usernameBase } from "../../../backend/src/utils/travel-workflow";
import { travelActionSchema, travelPersonSchema, travelRequestSchema } from "../../../backend/src/validators/travel.validator";
import { api, authStorage } from "@/lib/api";
import { AuthProvider } from "@/lib/auth";
import { buildTravelAnnexurePdf } from "@/lib/travel-annexure-pdf";
import type { TravelRequestDetail } from "@/lib/domain";
import { TravelRequestForm } from "@/components/travel/TravelRequestForm";
import TravelPeoplePage from "@/components/travel/TravelPeoplePage";
import { credentialsText } from "@/components/travel/travel-meta";
import TravelRequestDetailPage from "@/components/travel/TravelRequestDetailPage";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("moves a request employee → coordinator → Travel Desk → HOD → booking, and refuses steps out of turn", () => {
  expect(nextTravelStatus("COORDINATOR", "PENDING_COORDINATOR", "FORWARDED")).toBe("PENDING_ADMIN");
  expect(nextTravelStatus("PMO", "PENDING_ADMIN", "APPROVED")).toBe("PENDING_HOD");
  expect(nextTravelStatus("HOD", "PENDING_HOD", "APPROVED")).toBe("APPROVED");
  expect(nextTravelStatus("HOD", "PENDING_HOD", "CHANGES_REQUESTED")).toBe("CHANGES_REQUESTED");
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
  employee: { id: "e1", name: "Afzal Surti", designation: "Engineer", department: "IE", email: "afzal.surti@sankalp.local", contactNumber: "9876543210", employeeCode: "GDR-7" },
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
  attachments: [{ id: "ta1", attachmentId: "att1", fileName: "ticket.pdf", mimeType: "application/pdf", url: "/uploads/ticket.pdf", createdAt: "2026-12-26T05:00:00.000Z" }]
};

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
    "PNR4455667788",
    "Rs. 2,450.50",
    "BK-91",
    "afzal.surti@sankalp.local"
  ]) {
    expect(text).toContain(expected);
  }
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
    credentials: { username: "afzal.surti", email: "afzal.surti@sankalp.local", password: "Kp7rT2mQx9" }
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

it("lets the HOD approve, and needs remarks to reject", async () => {
  authStorage.setSession({ accessToken: "a", refreshToken: "r".repeat(30), user: { id: "h1", name: "Nirav Shah", email: "h@x.in", role: "HOD" } });
  vi.spyOn(api, "getTravelRequest").mockResolvedValue({ ...detail, status: "PENDING_HOD", booking: null, attachments: [] });
  const act = vi.spyOn(api, "actOnTravelRequest").mockResolvedValue({ ...detail, status: "APPROVED", booking: null, attachments: [] });
  wrap(<TravelRequestDetailPage />, "/hod/travel/t1", "/hod/travel/:id");

  expect(await screen.findByText("Pending HOD Approval")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reject" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Remarks"), { target: { value: "Go by train" } });
  expect(screen.getByRole("button", { name: "Reject" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Approve" }));
  await waitFor(() => expect(act).toHaveBeenCalledWith("t1", "APPROVED", "Go by train"));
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
