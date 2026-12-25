import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, Plus, Save, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { TravelJourneyTime, TravelMode, TravelPassenger, TravelRequestDetail, TravelRequestInput } from "@/lib/domain";
import { MODE_LABEL, TRAVEL_RULES } from "./travel-meta";

const inputClass = "w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm";
const emptyPassenger = (): TravelPassenger => ({ name: "", department: "", age: null, gender: "", travelClass: "", mobile: "" });

/** Hours from now to the start of the journey day (morning 06:00, evening 18:00). */
function hoursUntil(journeyDate: string, journeyTime: TravelJourneyTime, now = new Date()) {
  if (!journeyDate) return Infinity;
  const start = new Date(`${journeyDate}T${journeyTime === "MORNING" ? "06" : "18"}:00:00`);
  return (start.getTime() - now.getTime()) / 3_600_000;
}

/** An employee's travel request (Annexure A): their own details fill in by themselves. */
export function TravelRequestForm({
  existing,
  onClose,
  onSaved
}: {
  existing?: TravelRequestDetail | null;
  onClose: () => void;
  onSaved: (request: TravelRequestDetail) => void;
}) {
  const { data: me } = useQuery({ queryKey: ["profile", "me"], queryFn: () => api.getProfile() });
  const [form, setForm] = useState(() => ({
    fromPlace: existing?.fromPlace ?? "",
    toPlace: existing?.toPlace ?? "",
    journeyDate: existing?.journeyDate.slice(0, 10) ?? "",
    journeyTime: existing?.journeyTime ?? ("MORNING" as TravelJourneyTime),
    persons: existing?.persons ?? 1,
    mode: existing?.mode ?? ("TRAIN" as TravelMode),
    bookingFor: existing?.bookingFor ?? "",
    projectNumber: existing?.projectNumber ?? "",
    purpose: existing?.purpose ?? "",
    isUrgent: existing?.isUrgent ?? false
  }));
  // The employee travels: the first passenger is filled in from their profile once it loads.
  const [passengers, setPassengers] = useState<TravelPassenger[] | null>(() =>
    existing ? existing.passengers.map(({ name, department, age, gender, travelClass, mobile }) => ({ name, department, age, gender, travelClass, mobile })) : null
  );
  const rows =
    passengers ?? [{ ...emptyPassenger(), name: me?.name ?? "", department: me?.department ?? "", mobile: me?.contactNumber ?? "" }];
  const setRows = (next: TravelPassenger[]) => setPassengers(next);
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) => setForm((prev) => ({ ...prev, [key]: value }));

  const hours = hoursUntil(form.journeyDate, form.journeyTime);
  const lateFlight = form.mode === "FLIGHT" && hours < TRAVEL_RULES.flightMinHours;

  const save = useMutation({
    mutationFn: (submit: boolean) => {
      const payload: TravelRequestInput = {
        ...form,
        persons: Number(form.persons) || 1,
        passengers: rows.filter((p) => p.name.trim()),
        submit
      };
      return existing ? api.updateTravelRequest(existing.id, payload) : api.createTravelRequest(payload);
    },
    onSuccess: (request, submit) => {
      toast.success(submit ? `Request ${request.requestNo ?? ""} sent to ${request.status === "PENDING_ADMIN" ? "the Travel Desk" : "your coordinator"}` : "Draft saved");
      onSaved(request);
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save the request")
  });

  const canSend = form.fromPlace.trim() && form.toPlace.trim() && form.journeyDate && form.purpose.trim() && (!lateFlight || form.isUrgent);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{existing?.requestNo ? `Edit ${existing.requestNo}` : "New Travel Request"}</DialogTitle>
          <DialogDescription>Employee Travel Booking Request (Annexure A). Names must match the Aadhaar card or other government ID.</DialogDescription>
        </DialogHeader>

        <section className="rounded-xl border border-border/40 p-3">
          <h3 className="text-sm font-semibold mb-2">Employee Details</h3>
          <dl className="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-2 text-sm">
            {[
              ["Employee Name", me?.name],
              ["Designation", me?.designation],
              ["Department", me?.department],
              ["Email ID", me?.email],
              ["Mobile Number", me?.contactNumber],
              ["Request Date", new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })]
            ].map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="font-medium truncate">{value || "—"}</dd>
              </div>
            ))}
          </dl>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Travel Details</h3>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-sm space-y-1">
              <span className="block font-medium">From (Place)</span>
              <input className={inputClass} value={form.fromPlace} onChange={(e) => set("fromPlace", e.target.value)} />
            </label>
            <label className="text-sm space-y-1">
              <span className="block font-medium">To (Place)</span>
              <input className={inputClass} value={form.toPlace} onChange={(e) => set("toPlace", e.target.value)} />
            </label>
            <label className="text-sm space-y-1">
              <span className="block font-medium">Date of Journey</span>
              <input type="date" className={inputClass} value={form.journeyDate} onChange={(e) => set("journeyDate", e.target.value)} />
            </label>
            <div className="text-sm space-y-1">
              <span className="block font-medium">Morning / Evening</span>
              <div className="flex gap-2">
                {(["MORNING", "EVENING"] as const).map((time) => (
                  <button
                    key={time}
                    type="button"
                    onClick={() => set("journeyTime", time)}
                    className={`flex-1 px-3 py-2 rounded-lg border text-sm ${form.journeyTime === time ? "bg-primary text-primary-foreground border-primary" : "bg-secondary/50 border-border/50"}`}
                  >
                    {time === "MORNING" ? "Morning" : "Evening"}
                  </button>
                ))}
              </div>
            </div>
            <label className="text-sm space-y-1">
              <span className="block font-medium">No. of Persons</span>
              <input type="number" min="1" max="50" className={inputClass} value={form.persons} onChange={(e) => set("persons", Number(e.target.value))} />
            </label>
            <div className="text-sm space-y-1">
              <span className="block font-medium">Preferred Mode</span>
              <div className="flex flex-wrap gap-2">
                {(Object.keys(MODE_LABEL) as TravelMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => set("mode", mode)}
                    className={`px-3 py-2 rounded-lg border text-sm ${form.mode === mode ? "bg-primary text-primary-foreground border-primary" : "bg-secondary/50 border-border/50"}`}
                  >
                    {MODE_LABEL[mode]}
                  </button>
                ))}
              </div>
            </div>
            <label className="text-sm space-y-1">
              <span className="block font-medium">Booking For</span>
              <input className={inputClass} value={form.bookingFor} onChange={(e) => set("bookingFor", e.target.value)} placeholder="e.g. Site visit team" />
            </label>
            <label className="text-sm space-y-1">
              <span className="block font-medium">Project Number</span>
              <input className={inputClass} value={form.projectNumber} onChange={(e) => set("projectNumber", e.target.value)} placeholder="e.g. GSAE1802R" />
            </label>
          </div>
          <label className="text-sm space-y-1 block">
            <span className="block font-medium">Purpose of Visit</span>
            <textarea className={`${inputClass} min-h-20`} value={form.purpose} onChange={(e) => set("purpose", e.target.value)} />
          </label>

          {lateFlight ? (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 text-sm space-y-2">
              <p className="inline-flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 text-amber-600 shrink-0" />
                Flights are booked at least {TRAVEL_RULES.flightMinHours} hours before travel. A sooner flight needs urgent approval from higher management.
              </p>
              <label className="inline-flex items-center gap-2 font-medium">
                <input type="checkbox" checked={form.isUrgent} onChange={(e) => set("isUrgent", e.target.checked)} />
                This is urgent travel — ask for urgent approval
              </label>
            </div>
          ) : null}
          {form.mode === "TRAIN" ? (
            <p className="text-xs text-muted-foreground">
              For a Tatkal booking, send the request before {TRAVEL_RULES.tatkalCutoff} — Tatkal opens at {TRAVEL_RULES.tatkalCutoff}.
            </p>
          ) : null}
          {form.mode === "FLIGHT" ? <p className="text-xs text-muted-foreground">Economy class is booked unless management approves another class.</p> : null}
        </section>

        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold">Passenger Details</h3>
            <Button type="button" variant="outline" size="sm" className="gap-1" onClick={() => setRows([...rows, emptyPassenger()])}>
              <Plus className="h-3.5 w-3.5" /> Add passenger
            </Button>
          </div>
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[720px]">
              <thead>
                <tr className="bg-secondary/30 text-xs text-muted-foreground">
                  {["Sr.", "Passenger Name", "Department", "Age", "Gender", "Class", "Mobile No.", ""].map((h) => (
                    <th key={h} className="p-2 text-left font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((p, i) => {
                  const change = (patch: Partial<TravelPassenger>) => setRows(rows.map((row, j) => (j === i ? { ...row, ...patch } : row)));
                  return (
                    <tr key={i} className="border-t border-border/20">
                      <td className="p-1.5 text-muted-foreground">{i + 1}</td>
                      <td className="p-1.5">
                        <input aria-label={`Passenger ${i + 1} name`} className={inputClass} value={p.name} onChange={(e) => change({ name: e.target.value })} />
                      </td>
                      <td className="p-1.5">
                        <input className={inputClass} value={p.department} onChange={(e) => change({ department: e.target.value })} />
                      </td>
                      <td className="p-1.5 w-20">
                        <input
                          type="number"
                          min="0"
                          max="120"
                          className={inputClass}
                          value={p.age ?? ""}
                          onChange={(e) => change({ age: e.target.value === "" ? null : Number(e.target.value) })}
                        />
                      </td>
                      <td className="p-1.5 w-28">
                        <select className={inputClass} value={p.gender} onChange={(e) => change({ gender: e.target.value })}>
                          <option value="">—</option>
                          <option>Male</option>
                          <option>Female</option>
                          <option>Other</option>
                        </select>
                      </td>
                      <td className="p-1.5 w-28">
                        <input className={inputClass} value={p.travelClass} onChange={(e) => change({ travelClass: e.target.value })} placeholder="e.g. 3A" />
                      </td>
                      <td className="p-1.5 w-36">
                        <input className={inputClass} value={p.mobile} onChange={(e) => change({ mobile: e.target.value })} />
                      </td>
                      <td className="p-1.5">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove passenger ${i + 1}`}
                          disabled={rows.length === 1}
                          onClick={() => setRows(rows.filter((_, j) => j !== i))}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        <DialogFooter className="gap-2">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="outline" className="gap-1.5" disabled={save.isPending || !form.fromPlace.trim() || !form.toPlace.trim() || !form.journeyDate || !form.purpose.trim()} onClick={() => save.mutate(false)}>
            <Save className="h-4 w-4" /> Save as Draft
          </Button>
          <Button type="button" className="gap-1.5" disabled={save.isPending || !canSend} onClick={() => save.mutate(true)}>
            {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Submit Request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
