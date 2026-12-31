import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Loader2, Plane, Plus, Search, Users } from "lucide-react";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import type { TravelRequestStatus, TravelRequestSummary } from "@/lib/domain";
import { TravelRequestForm } from "./TravelRequestForm";
import { MODE_LABEL, STATUS_CLASS, STATUS_LABEL, fmtDate, fmtDateTime, travelBase } from "./travel-meta";

type Card = { label: string; value: number; statuses?: TravelRequestStatus[] };

const PENDING: TravelRequestStatus[] = ["PENDING_COORDINATOR", "PENDING_ADMIN", "PENDING_HOD"];

export function StatusBadge({ status }: { status: TravelRequestStatus }) {
  return <span className={`inline-flex items-center whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_CLASS[status]}`}>{STATUS_LABEL[status]}</span>;
}

/** Travel Management home for every role: its dashboard figures and the requests it can see. */
export default function TravelRequestsPage() {
  const { user } = useAuth();
  const role = user?.role;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);
  const [search, setSearch] = useState("");
  const [statuses, setStatuses] = useState<TravelRequestStatus[] | null>(null);

  const { data: requests = [], isLoading } = useQuery({ queryKey: ["travel-requests"], queryFn: () => api.getTravelRequests() });
  const { data: people = [] } = useQuery({ queryKey: ["travel-people"], queryFn: () => api.getTravelPeople(), enabled: role === "PMO" });
  const { data: myEmployees = [] } = useQuery({
    queryKey: ["travel-my-employees"],
    queryFn: () => api.getMyTravelEmployees(),
    enabled: role === "COORDINATOR"
  });

  const count = (list: TravelRequestStatus[]) => requests.filter((r) => list.includes(r.status)).length;
  const cards: Card[] = (() => {
    if (role === "PMO") {
      return [
        { label: "Total Employees", value: people.filter((p) => p.role === "EMPLOYEE" && p.isActive).length },
        { label: "Total Coordinators", value: people.filter((p) => p.role === "COORDINATOR" && p.isActive).length },
        { label: "Total Travel Requests", value: requests.length },
        { label: "Pending Coordinator Review", value: count(["PENDING_COORDINATOR"]), statuses: ["PENDING_COORDINATOR"] },
        { label: "Pending Travel Desk Approval", value: count(["PENDING_ADMIN"]), statuses: ["PENDING_ADMIN"] },
        { label: "Pending HOD Approval", value: count(["PENDING_HOD"]), statuses: ["PENDING_HOD"] },
        { label: "Pending Ticket Booking", value: count(["APPROVED"]), statuses: ["APPROVED"] },
        { label: "Completed Bookings", value: count(["BOOKED"]), statuses: ["BOOKED"] }
      ];
    }
    if (role === "HOD") {
      return [
        { label: "Pending Approvals", value: count(["PENDING_HOD"]), statuses: ["PENDING_HOD"] },
        { label: "Approved Requests", value: count(["APPROVED", "BOOKED"]), statuses: ["APPROVED", "BOOKED"] },
        { label: "Rejected Requests", value: count(["REJECTED"]), statuses: ["REJECTED"] },
        { label: "All Requests", value: requests.length }
      ];
    }
    if (role === "COORDINATOR") {
      return [
        { label: "Assigned Employees", value: myEmployees.filter((p) => p.isActive).length },
        { label: "Pending Requests", value: count(["PENDING_COORDINATOR"]), statuses: ["PENDING_COORDINATOR"] },
        { label: "Forwarded Requests", value: count(["PENDING_ADMIN", "PENDING_HOD", "APPROVED", "BOOKED"]), statuses: ["PENDING_ADMIN", "PENDING_HOD", "APPROVED", "BOOKED"] },
        { label: "Approved / Booked", value: count(["APPROVED", "BOOKED"]), statuses: ["APPROVED", "BOOKED"] },
        { label: "Rejected", value: count(["REJECTED"]), statuses: ["REJECTED"] }
      ];
    }
    return [
      { label: "Total Requests", value: requests.length },
      { label: "Pending Requests", value: count([...PENDING, "CHANGES_REQUESTED"]), statuses: [...PENDING, "CHANGES_REQUESTED"] },
      { label: "Approved Requests", value: count(["APPROVED"]), statuses: ["APPROVED"] },
      { label: "Rejected Requests", value: count(["REJECTED"]), statuses: ["REJECTED"] },
      { label: "Booked Tickets", value: count(["BOOKED"]), statuses: ["BOOKED"] }
    ];
  })();

  const shown = requests.filter((r: TravelRequestSummary) => {
    if (statuses && !statuses.includes(r.status)) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return [r.requestNo, r.employee.name, r.fromPlace, r.toPlace, r.projectNumber, r.employee.department].some((v) => (v ?? "").toLowerCase().includes(q));
  });

  const base = travelBase(role);
  const subtitle =
    role === "PMO"
      ? "Travel Desk — approve requests, book tickets and keep the Annexure A records."
      : role === "HOD"
        ? "Travel requests approved by the Travel Desk wait here: see the options, then approve or reject."
        : role === "COORDINATOR"
          ? "Review your employees' travel requests, or ask for travel yourself — your own request goes straight to the Travel Desk."
          : "Ask for official travel, follow its approval and download your ticket.";

  return (
    <PageWrapper>
      <div className="page-header flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title inline-flex items-center gap-2">
            <Plane className="h-6 w-6" /> Travel Management
          </h1>
          <p className="page-subtitle">{subtitle}</p>
        </div>
        <div className="flex gap-2">
          {role === "PMO" ? (
            <Button variant="outline" className="gap-1.5" onClick={() => navigate("/administrative/travel-people")}>
              <Users className="h-4 w-4" /> Employees &amp; Coordinators
            </Button>
          ) : null}
          {role === "EMPLOYEE" || role === "COORDINATOR" ? (
            <Button className="gap-1.5" onClick={() => setCreating(true)}>
              <Plus className="h-4 w-4" /> New Travel Request
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
        {cards.map((card) => {
          const active = card.statuses && statuses && card.statuses.join() === statuses.join();
          return (
            <button
              key={card.label}
              type="button"
              disabled={!card.statuses}
              onClick={() => setStatuses(active ? null : card.statuses ?? null)}
              className={`kpi-card text-left transition ${card.statuses ? "hover:border-primary/50 cursor-pointer" : "cursor-default"} ${active ? "ring-2 ring-primary" : ""}`}
            >
              <p className="text-3xl font-bold">{card.value}</p>
              <p className="text-sm text-muted-foreground mt-1">{card.label}</p>
            </button>
          );
        })}
      </div>

      {role === "COORDINATOR" ? (
        <div className="glass-panel p-4 mb-6">
          <h2 className="font-semibold mb-2">My Employees ({myEmployees.length})</h2>
          {myEmployees.length === 0 ? (
            <p className="text-sm text-muted-foreground">No employees are assigned to you yet.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {myEmployees.map((p) => (
                <span key={p.id} className={`rounded-full border border-border/50 px-3 py-1 text-sm ${p.isActive ? "" : "opacity-50 line-through"}`}>
                  {p.name}
                  {p.designation ? <span className="text-muted-foreground"> · {p.designation}</span> : null}
                </span>
              ))}
            </div>
          )}
        </div>
      ) : null}

      <div className="glass-panel p-4">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search travel requests"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-secondary/50 border border-border/50 text-sm"
              placeholder="Search request no., employee, place or project..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            aria-label="Status"
            className="px-4 py-2.5 rounded-xl bg-secondary/50 border border-border/50 text-sm"
            value={statuses?.length === 1 ? statuses[0] : ""}
            onChange={(e) => setStatuses(e.target.value ? [e.target.value as TravelRequestStatus] : null)}
          >
            <option value="">All statuses</option>
            {(Object.keys(STATUS_LABEL) as TravelRequestStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </div>

        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading travel requests...
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground py-10 text-center">
            {requests.length === 0 ? (role === "EMPLOYEE" ? "No travel requests yet. Click New Travel Request to ask for one." : "No travel requests yet.") : "No requests match."}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[900px]">
              <thead>
                <tr className="bg-secondary/30 text-xs text-muted-foreground">
                  {["Request No.", "Employee", "From → To", "Journey", "Mode", "Project", "Status", "Updated"].map((h) => (
                    <th key={h} className="p-3 text-left font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className="border-t border-border/20 hover:bg-secondary/20 cursor-pointer" onClick={() => navigate(`${base}/${r.id}`)}>
                    <td className="p-3 font-medium text-primary whitespace-nowrap">
                      {r.requestNo ?? "Draft"}
                      {r.isUrgent ? <span className="ml-1.5 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold text-destructive">URGENT</span> : null}
                    </td>
                    <td className="p-3">
                      <span className="block">{r.employee.name}</span>
                      <span className="block text-xs text-muted-foreground">{r.employee.department ?? ""}</span>
                    </td>
                    <td className="p-3">
                      {r.fromPlace} → {r.toPlace}
                    </td>
                    <td className="p-3 whitespace-nowrap">
                      {fmtDate(r.journeyDate)}
                      <span className="block text-xs text-muted-foreground">{r.journeyTime === "MORNING" ? "Morning" : "Evening"} · {r.persons} person(s)</span>
                    </td>
                    <td className="p-3">{MODE_LABEL[r.mode]}</td>
                    <td className="p-3">{r.projectNumber || "—"}</td>
                    <td className="p-3">
                      <StatusBadge status={r.status} />
                    </td>
                    <td className="p-3 whitespace-nowrap text-xs text-muted-foreground">{fmtDateTime(r.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {creating ? (
        <TravelRequestForm
          onClose={() => setCreating(false)}
          onSaved={async (request) => {
            setCreating(false);
            await queryClient.invalidateQueries({ queryKey: ["travel-requests"] });
            navigate(`${base}/${request.id}`);
          }}
        />
      ) : null}
    </PageWrapper>
  );
}
