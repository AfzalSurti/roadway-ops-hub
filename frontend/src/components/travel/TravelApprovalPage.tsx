import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useLocation } from "react-router-dom";
import { Check, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { OptionsList } from "./TravelOptions";
import { MODE_LABEL, fmtDate } from "./travel-meta";

/** What the HOD opens from the private link: one request, the admin's remark, and yes or no. No login and no menu. */
export default function TravelApprovalPage() {
  // The secret is after the # so browsers never send it in the page address.
  const token = useLocation().hash.slice(1);
  const [remarks, setRemarks] = useState("");
  const [optionId, setOptionId] = useState<string>();

  const decide = useMutation({
    mutationFn: (action: "APPROVED" | "REJECTED") => api.decideTravelApproval({ token, action, remarks: remarks.trim() || undefined, optionId })
  });
  const { data: request, isLoading, error } = useQuery({
    queryKey: ["travel-approval", token],
    queryFn: () => api.getTravelApproval(token),
    enabled: Boolean(token) && !decide.isSuccess,
    retry: false,
    refetchInterval: false
  });

  const box = (children: React.ReactNode) => (
    <main className="min-h-screen bg-background text-foreground px-4 py-6">
      <div className="mx-auto max-w-2xl space-y-4">{children}</div>
    </main>
  );
  const message = (title: string, text: string) =>
    box(
      <section className="glass-panel p-6 text-center space-y-2">
        <h1 className="text-xl font-semibold">{title}</h1>
        <p className="text-sm text-muted-foreground">{text}</p>
      </section>
    );

  if (decide.isSuccess) {
    const approved = decide.data.action === "APPROVED";
    return message(
      approved ? "Approved" : "Rejected",
      `Your answer for ${decide.data.requestNo ?? "this request"} is saved and sent to the Admin. You can close this page.`
    );
  }
  if (isLoading) {
    return box(
      <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading request...
      </p>
    );
  }
  if (!request) return message("Link cannot be opened", error instanceof Error ? error.message : "This link is not complete. Open the full link you were sent.");

  const details: Array<[string, React.ReactNode]> = [
    ["Employee", [request.employee.name, request.employee.designation].filter(Boolean).join(", ")],
    ["Department", request.employee.department],
    ["From", request.fromPlace],
    ["To", request.toPlace],
    ["Date of Journey", `${fmtDate(request.journeyDate)} (${request.journeyTime === "MORNING" ? "Morning" : "Evening"})`],
    ["Preferred Mode", MODE_LABEL[request.mode]],
    ["No. of Persons", request.persons],
    ["Passengers", request.passengers.join(", ")],
    ["Booking For", request.bookingFor],
    ["Project Number", request.projectNumber]
  ];
  const mustChoose = request.options.length > 0 && !optionId;

  return box(
    <>
      <header>
        <h1 className="text-xl font-semibold flex flex-wrap items-center gap-2">
          Travel Request {request.requestNo}
          {request.isUrgent ? <span className="rounded bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">URGENT</span> : null}
        </h1>
        <p className="text-sm text-muted-foreground">For approval by {request.hodName}</p>
      </header>

      <section className="glass-panel p-4 space-y-3">
        <h2 className="font-semibold">Request Details</h2>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          {details.map(([label, value]) => (
            <div key={label}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="font-medium break-words">{value || "—"}</dd>
            </div>
          ))}
        </dl>
        <div className="text-sm">
          <p className="text-xs text-muted-foreground">Purpose of Visit</p>
          <p className="font-medium whitespace-pre-wrap break-words">{request.purpose}</p>
        </div>
      </section>

      <section className="glass-panel p-4 space-y-1">
        <h2 className="font-semibold">Admin's Remark</h2>
        <p className="text-sm whitespace-pre-wrap break-words">{request.adminRemarks || "No remark."}</p>
        <p className="text-xs text-muted-foreground">{request.adminName}</p>
      </section>

      {request.options.length ? <OptionsList options={request.options} selectedId={optionId} onSelect={setOptionId} /> : null}

      <section className="glass-panel p-4 space-y-3">
        <h2 className="font-semibold">Do you approve?</h2>
        <textarea
          aria-label="Your remark"
          className="w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm min-h-24"
          placeholder="Your remark (needed for No)"
          maxLength={1900}
          value={remarks}
          onChange={(e) => setRemarks(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <Button className="gap-1.5" disabled={decide.isPending || mustChoose} onClick={() => decide.mutate("APPROVED")}>
            <Check className="h-4 w-4" /> Yes, approve
          </Button>
          <Button variant="destructive" className="gap-1.5" disabled={decide.isPending || !remarks.trim()} onClick={() => decide.mutate("REJECTED")}>
            <X className="h-4 w-4" /> No, reject
          </Button>
        </div>
        {mustChoose ? <p className="text-xs text-muted-foreground">Select one option above to approve.</p> : null}
        {decide.error ? <p className="text-sm text-destructive">{decide.error instanceof Error ? decide.error.message : "Could not save your answer"}</p> : null}
      </section>
    </>
  );
}
