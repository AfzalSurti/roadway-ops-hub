import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Copy, Download, ExternalLink, FileDown, Loader2, Paperclip, Pencil, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { api } from "@/lib/api";
import { resolveAttachmentUrl } from "@/lib/attachments";
import { useAuth } from "@/lib/auth";
import type { Role, TravelRequestDetail, TravelRequestStatus } from "@/lib/domain";
import { downloadTravelAnnexurePdf } from "@/lib/travel-annexure-pdf";
import { BookingSites, OptionsEditor, OptionsList } from "./TravelOptions";
import { StatusBadge } from "./TravelRequestsPage";
import { TravelRequestForm } from "./TravelRequestForm";
import { ACTION_LABEL, MODE_LABEL, ROLE_LABEL, STEPS, fmtDate, fmtDateTime, optionsToSend, travelBase, type OptionDraft } from "./travel-meta";

type Act = "FORWARDED" | "APPROVED" | "REJECTED" | "CHANGES_REQUESTED" | "CANCELLED";

/** The buttons each role gets at each step (the server checks the same rules). */
function actionsFor(role: Role | undefined, status: TravelRequestStatus, own: boolean): Act[] {
  if (role === "COORDINATOR" && !own && status === "PENDING_COORDINATOR") return ["FORWARDED", "CHANGES_REQUESTED", "REJECTED"];
  if (role === "PMO" && status === "PENDING_ADMIN") return ["APPROVED", "CHANGES_REQUESTED", "REJECTED"];
  if (role === "PMO" && (status === "APPROVED" || status === "BOOKED")) return ["CANCELLED"];
  if (role === "HOD" && status === "PENDING_HOD") return ["APPROVED", "REJECTED"];
  if (own && ["DRAFT", "CHANGES_REQUESTED", "PENDING_COORDINATOR", "PENDING_ADMIN", "PENDING_HOD"].includes(status)) return ["CANCELLED"];
  return [];
}

const BUTTON: Record<Act, { label: string; variant: "default" | "outline" | "destructive" }> = {
  FORWARDED: { label: "Forward to Travel Desk", variant: "default" },
  APPROVED: { label: "Approve", variant: "default" },
  CHANGES_REQUESTED: { label: "Send back for changes", variant: "outline" },
  REJECTED: { label: "Reject", variant: "destructive" },
  CANCELLED: { label: "Cancel request", variant: "outline" }
};

/** What the button says for this role: the Travel Desk sends options, the HOD approves one or returns it to the desk. */
function buttonLabel(action: Act, role: Role | undefined) {
  if (role === "PMO" && action === "APPROVED") return "Send options to HOD";
  if (role === "HOD" && action === "REJECTED") return "Reject to Travel Desk";
  return BUTTON[action].label;
}

const inputClass = "w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm";

function Info({ items }: { items: Array<[string, React.ReactNode]> }) {
  return (
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="font-medium break-words">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

/** One travel request: details, approval progress and history, actions for the viewer's role, booking and tickets. */
export default function TravelRequestDetailPage() {
  const { id = "" } = useParams();
  const { user } = useAuth();
  const role = user?.role;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [remarks, setRemarks] = useState("");
  const [editing, setEditing] = useState(false);
  // null until the Travel Desk types; then what it typed.
  const [optionDrafts, setOptionDrafts] = useState<OptionDraft[] | null>(null);
  const [optionId, setOptionId] = useState<string>();

  const { data: request, isLoading, error } = useQuery({ queryKey: ["travel-request", id], queryFn: () => api.getTravelRequest(id) });

  const refresh = async (next?: TravelRequestDetail) => {
    if (next) queryClient.setQueryData(["travel-request", id], next);
    await queryClient.invalidateQueries({ queryKey: ["travel-requests"] });
  };

  const blankOption: OptionDraft = { mode: request?.mode ?? "FLIGHT", title: "", details: "", amount: "", link: "" };
  const drafts =
    optionDrafts ??
    (request?.options.length
      ? request.options.map((o) => ({ mode: o.mode, title: o.title, details: o.details, amount: String(o.amount), link: o.link }))
      : [blankOption, blankOption, blankOption]);
  const options = optionsToSend(drafts);

  const act = useMutation({
    mutationFn: (action: Act) =>
      api.actOnTravelRequest(
        id,
        action,
        remarks.trim() || undefined,
        action !== "APPROVED" ? {} : role === "PMO" ? { options: options ?? [] } : { optionId }
      ),
    onSuccess: async (next, action) => {
      setRemarks("");
      setOptionDrafts(null);
      setOptionId(undefined);
      await refresh(next);
      toast.success(ACTION_LABEL[action]);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update the request")
  });

  if (isLoading) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading request...
        </p>
      </PageWrapper>
    );
  }
  if (!request) {
    return (
      <PageWrapper>
        <p className="text-sm text-muted-foreground p-6">{error instanceof Error ? error.message : "Travel request not found."}</p>
      </PageWrapper>
    );
  }

  const own = request.employeeId === user?.id;
  const actions = actionsFor(role, request.status, own);
  const givingOptions = role === "PMO" && request.status === "PENDING_ADMIN";
  const choosing = role === "HOD" && request.status === "PENDING_HOD";
  const last = request.approvals.at(-1);
  const returnedByHod = givingOptions && last?.actorRole === "HOD" && last.action === "REJECTED";
  const notReady = (a: Act) => a === "APPROVED" && ((givingOptions && !options) || (choosing && request.options.length > 0 && !optionId));
  const needsRemarks = (a: Act) => a === "REJECTED" || a === "CHANGES_REQUESTED" || a === "CANCELLED";
  const canEdit = own && (request.status === "DRAFT" || request.status === "CHANGES_REQUESTED");
  const stopped = ["REJECTED", "CANCELLED", "CHANGES_REQUESTED"].includes(request.status);

  return (
    <PageWrapper>
      <div className="page-header flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="page-title flex flex-wrap items-center gap-3">
            {request.requestNo ?? "Draft request"} <StatusBadge status={request.status} />
            {request.isUrgent ? <span className="rounded bg-destructive/15 px-2 py-0.5 text-xs font-semibold text-destructive">URGENT</span> : null}
          </h1>
          <p className="page-subtitle">
            {request.fromPlace} → {request.toPlace} · {fmtDate(request.journeyDate)} ({request.journeyTime === "MORNING" ? "Morning" : "Evening"}) ·{" "}
            {MODE_LABEL[request.mode]}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => navigate(travelBase(role))}>
            All requests
          </Button>
          {canEdit ? (
            <Button className="gap-1.5" onClick={() => setEditing(true)}>
              <Pencil className="h-4 w-4" /> {request.status === "DRAFT" ? "Edit & Submit" : "Make changes & send again"}
            </Button>
          ) : null}
          {request.status !== "DRAFT" ? (
            <Button variant="outline" className="gap-1.5" onClick={() => downloadTravelAnnexurePdf(request)}>
              <FileDown className="h-4 w-4" /> Download Annexure A PDF
            </Button>
          ) : null}
        </div>
      </div>

      {/* Progress */}
      <div className="glass-panel p-4 mb-6">
        <ol className="flex items-center">
          {STEPS.map((step, i) => {
            const done = step.done(request.status);
            return (
              <li key={step.label} className="flex-1 flex items-center last:flex-none">
                <div className="flex flex-col items-center gap-1 min-w-[72px]">
                  <span
                    className={`h-8 w-8 rounded-full grid place-items-center border text-xs font-semibold ${done ? "bg-primary text-primary-foreground border-primary" : "border-border text-muted-foreground"}`}
                  >
                    {done ? <Check className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className={`text-xs ${done ? "font-medium" : "text-muted-foreground"}`}>{step.label}</span>
                </div>
                {i < STEPS.length - 1 ? <span className={`flex-1 h-0.5 mx-1 mb-5 ${STEPS[i + 1].done(request.status) ? "bg-primary" : "bg-border"}`} /> : null}
              </li>
            );
          })}
        </ol>
        {stopped ? (
          <p className="mt-3 text-sm text-muted-foreground">
            This request is <strong>{request.status === "CHANGES_REQUESTED" ? "back with the employee for changes" : request.status.toLowerCase()}</strong>
            {request.approvals.at(-1)?.remarks ? <> — “{request.approvals.at(-1)?.remarks}”</> : null}.
          </p>
        ) : null}
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          {returnedByHod ? (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm">
              <strong>The HOD rejected this request</strong> — “{last.remarks}”. Send other options, or reject it / send it back to the employee.
            </div>
          ) : null}
          {givingOptions ? (
            <OptionsEditor mode={request.mode} drafts={drafts} onChange={setOptionDrafts} />
          ) : request.options.length ? (
            <OptionsList
              options={request.options}
              selectedId={choosing ? optionId : request.options.find((o) => o.isSelected)?.id}
              onSelect={choosing ? setOptionId : undefined}
            />
          ) : null}

          <section className="glass-panel p-4">
            <h2 className="font-semibold mb-3">Employee Details</h2>
            <Info
              items={[
                ["Employee Name", request.employee.name],
                ["Employee ID", request.employee.employeeCode],
                ["Designation", request.employee.designation],
                ["Department", request.employee.department],
                ["Email ID", request.employee.email],
                ["Mobile Number", request.employee.contactNumber],
                ["Coordinator", request.coordinator?.name],
                ["Request Date", fmtDate(request.submittedAt ?? request.createdAt)]
              ]}
            />
          </section>

          <section className="glass-panel p-4">
            <h2 className="font-semibold mb-3">Travel Details</h2>
            <Info
              items={[
                ["From (Place)", request.fromPlace],
                ["To (Place)", request.toPlace],
                ["Date of Journey", `${fmtDate(request.journeyDate)} (${request.journeyTime === "MORNING" ? "Morning" : "Evening"})`],
                ["No. of Persons", request.persons],
                ["Preferred Mode", MODE_LABEL[request.mode]],
                ["Booking For", request.bookingFor],
                ["Project Number", request.projectNumber],
                ["Urgent", request.isUrgent ? "Yes — needs urgent approval" : "No"]
              ]}
            />
            <div className="mt-3 text-sm">
              <p className="text-xs text-muted-foreground">Purpose of Visit</p>
              <p className="font-medium whitespace-pre-wrap">{request.purpose}</p>
            </div>
          </section>

          <section className="glass-panel p-4">
            <h2 className="font-semibold mb-3">Passenger Details ({request.passengers.length})</h2>
            {request.passengers.length === 0 ? (
              <p className="text-sm text-muted-foreground">No passengers listed.</p>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-border/40">
                <table className="w-full text-sm min-w-[600px]">
                  <thead>
                    <tr className="bg-secondary/30 text-xs text-muted-foreground">
                      {["Sr.", "Name", "Department", "Age", "Gender", "Class", "Mobile No."].map((h) => (
                        <th key={h} className="p-2 text-left font-medium">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {request.passengers.map((p) => (
                      <tr key={p.id} className="border-t border-border/20">
                        <td className="p-2">{p.srNo}</td>
                        <td className="p-2 font-medium">{p.name}</td>
                        <td className="p-2">{p.department || "—"}</td>
                        <td className="p-2">{p.age ?? "—"}</td>
                        <td className="p-2">{p.gender || "—"}</td>
                        <td className="p-2">{p.travelClass || "—"}</td>
                        <td className="p-2">{p.mobile || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {role === "PMO" && (request.status === "APPROVED" || request.status === "BOOKED") ? (
            <BookingForm request={request} onSaved={refresh} />
          ) : request.booking ? (
            <section className="glass-panel p-4">
              <h2 className="font-semibold mb-3">Booking Details</h2>
              <Info
                items={[
                  ["Date of Booking", fmtDate(request.booking.bookingDate)],
                  ["PNR No.", request.booking.pnrNo],
                  ["Amount", `₹${request.booking.amount.toLocaleString("en-IN")}`],
                  ["Ticket Sent To", request.booking.ticketSentTo],
                  ["Booking No.", request.booking.bookingNo],
                  ["Booked By", request.booking.bookedBy.name]
                ]}
              />
            </section>
          ) : null}

          <Tickets request={request} canRemove={role === "PMO"} onRemoved={refresh} />
        </div>

        <div className="space-y-6">
          {actions.length ? (
            <section className="glass-panel p-4 space-y-3">
              <h2 className="font-semibold">Your Action</h2>
              <textarea
                aria-label="Remarks"
                className={`${inputClass} min-h-24`}
                placeholder={choosing ? "Remarks for the Travel Desk (needed to reject)" : "Remarks (needed to reject, send back or cancel)"}
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
              />
              <div className="flex flex-col gap-2">
                {actions.map((a) => (
                  <Button
                    key={a}
                    variant={BUTTON[a].variant}
                    disabled={act.isPending || (needsRemarks(a) && !remarks.trim()) || notReady(a)}
                    onClick={() => {
                      if (a === "CANCELLED" && !window.confirm("Cancel this travel request?")) return;
                      act.mutate(a);
                    }}
                  >
                    {buttonLabel(a, role)}
                  </Button>
                ))}
              </div>
              {notReady("APPROVED") ? (
                <p className="text-xs text-muted-foreground">
                  {givingOptions ? "Write at least one option with a name and amount to send it to the HOD." : "Select an option to approve."}
                </p>
              ) : null}
            </section>
          ) : null}

          {request.approvalLinks?.length ? <ApprovalLinks links={request.approvalLinks} requestNo={request.requestNo} /> : null}

          <section className="glass-panel p-4">
            <h2 className="font-semibold mb-3">Approval History</h2>
            {request.approvals.length === 0 ? (
              <p className="text-sm text-muted-foreground">Not submitted yet.</p>
            ) : (
              <ol className="relative border-l border-border/60 ml-2 space-y-4">
                {request.approvals.map((a) => (
                  <li key={a.id} className="ml-4">
                    <span
                      className={`absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full ${a.action === "REJECTED" || a.action === "CANCELLED" ? "bg-destructive" : a.action === "CHANGES_REQUESTED" ? "bg-orange-500" : "bg-primary"}`}
                    />
                    <p className="text-sm font-medium">{a.action === "REJECTED" && a.toStatus === "PENDING_ADMIN" ? "Rejected — back to the Travel Desk" : a.toStatus === "PENDING_HOD" ? "Sent to the HOD" : ACTION_LABEL[a.action]}</p>
                    <p className="text-xs text-muted-foreground">
                      {a.actor.name} · {ROLE_LABEL[a.actorRole] ?? a.actorRole} · {fmtDateTime(a.createdAt)}
                    </p>
                    {a.remarks ? <p className="text-sm mt-1 rounded-lg bg-secondary/40 px-2 py-1">{a.remarks}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>

      {editing ? (
        <TravelRequestForm
          existing={request}
          onClose={() => setEditing(false)}
          onSaved={async (next) => {
            setEditing(false);
            await refresh(next);
          }}
        />
      ) : null}
    </PageWrapper>
  );
}

/** Each HOD's private link, for the Travel Desk to send. It is also emailed when the request goes to the HOD. */
function ApprovalLinks({ links, requestNo }: { links: NonNullable<TravelRequestDetail["approvalLinks"]>; requestNo: string | null }) {
  return (
    <section className="glass-panel p-4 space-y-3">
      <div>
        <h2 className="font-semibold">HOD Approval Link</h2>
        <p className="text-xs text-muted-foreground">
          Opens only this request, with no login, for 7 days. Send it only to the HOD: whoever has it can answer in the HOD's name.
        </p>
      </div>
      {links.map((link) => {
        const url = `${window.location.origin}/travel-approval#${link.token}`;
        const text = `Travel request ${requestNo ?? ""} needs your approval: ${url}`;
        return (
          <div key={link.token} className="space-y-2">
            <p className="text-sm font-medium break-words">
              {link.name} <span className="font-normal text-muted-foreground">· {link.email}</span>
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() =>
                  navigator.clipboard.writeText(url).then(
                    () => toast.success("Link copied"),
                    () => toast.error("Could not copy the link")
                  )
                }
              >
                <Copy className="h-3.5 w-3.5" /> Copy link
              </Button>
              <Button size="sm" variant="outline" className="gap-1.5" asChild>
                <a href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noreferrer">
                  <ExternalLink className="h-3.5 w-3.5" /> Send on WhatsApp
                </a>
              </Button>
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Tickets({ request, canRemove, onRemoved }: { request: TravelRequestDetail; canRemove: boolean; onRemoved: (next: TravelRequestDetail) => Promise<void> }) {
  const remove = useMutation({
    mutationFn: (attachmentId: string) => api.removeTravelTicket(request.id, attachmentId),
    onSuccess: onRemoved,
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove the ticket")
  });
  if (!request.attachments.length) return null;
  return (
    <section className="glass-panel p-4">
      <h2 className="font-semibold mb-3">Tickets</h2>
      <ul className="space-y-2">
        {request.attachments.map((file) => {
          const url = resolveAttachmentUrl(file.url) ?? file.url;
          return (
            <li key={file.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-border/40 px-3 py-2 text-sm">
              <Paperclip className="h-4 w-4 text-muted-foreground" />
              <span className="flex-1 min-w-0 truncate font-medium">{file.fileName}</span>
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                <ExternalLink className="h-3.5 w-3.5" /> View
              </a>
              <a href={url} download={file.fileName} className="inline-flex items-center gap-1 text-primary hover:underline">
                <Download className="h-3.5 w-3.5" /> Download
              </a>
              {canRemove ? (
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  aria-label={`Remove ${file.fileName}`}
                  onClick={() => window.confirm(`Remove ${file.fileName}?`) && remove.mutate(file.id)}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The Travel Desk books an approved request: booking details and the ticket files. */
function BookingForm({ request, onSaved }: { request: TravelRequestDetail; onSaved: (next: TravelRequestDetail) => Promise<void> }) {
  const b = request.booking;
  const chosen = request.options.find((o) => o.isSelected);
  const [form, setForm] = useState({
    bookingDate: b?.bookingDate.slice(0, 10) ?? new Date().toISOString().slice(0, 10),
    pnrNo: b?.pnrNo ?? "",
    amount: b ? String(b.amount) : chosen ? String(chosen.amount) : "",
    ticketSentTo: b?.ticketSentTo ?? `Employee — ${request.employee.name}`,
    bookingNo: b?.bookingNo ?? ""
  });
  const [files, setFiles] = useState<Array<{ id: string; name: string }>>([]);
  const [uploading, setUploading] = useState(false);
  const set = (key: keyof typeof form, value: string) => setForm((prev) => ({ ...prev, [key]: value }));

  const upload = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    try {
      for (const file of Array.from(list)) {
        if (!/^(application\/pdf|image\/)/.test(file.type)) {
          toast.error(`${file.name}: upload a PDF or an image`);
          continue;
        }
        const uploaded = await api.uploadFile(file);
        setFiles((prev) => [...prev, { id: uploaded.attachmentId, name: file.name }]);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const save = useMutation({
    mutationFn: () =>
      api.bookTravelRequest(request.id, {
        bookingDate: form.bookingDate,
        pnrNo: form.pnrNo.trim(),
        amount: Number(form.amount) || 0,
        ticketSentTo: form.ticketSentTo.trim(),
        bookingNo: form.bookingNo.trim(),
        attachmentIds: files.map((f) => f.id)
      }),
    onSuccess: async (next) => {
      setFiles([]);
      await onSaved(next);
      toast.success(b ? "Booking updated" : "Ticket booked — the employee has been told");
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save the booking")
  });

  return (
    <section className="glass-panel p-4 space-y-3">
      <h2 className="font-semibold">{b ? "Booking Details" : "Book the Ticket"}</h2>
      <BookingSites mode={chosen?.mode ?? request.mode} />
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm space-y-1">
          <span className="block font-medium">Date of Booking</span>
          <input type="date" className={inputClass} value={form.bookingDate} onChange={(e) => set("bookingDate", e.target.value)} />
        </label>
        <label className="text-sm space-y-1">
          <span className="block font-medium">PNR No.</span>
          <input className={inputClass} value={form.pnrNo} onChange={(e) => set("pnrNo", e.target.value)} />
        </label>
        <label className="text-sm space-y-1">
          <span className="block font-medium">Amount (₹)</span>
          <input type="number" min="0" step="any" className={inputClass} value={form.amount} onChange={(e) => set("amount", e.target.value)} />
        </label>
        <label className="text-sm space-y-1">
          <span className="block font-medium">Booking No.</span>
          <input className={inputClass} value={form.bookingNo} onChange={(e) => set("bookingNo", e.target.value)} />
        </label>
        <label className="text-sm space-y-1 sm:col-span-2">
          <span className="block font-medium">Ticket Sent To</span>
          <input className={inputClass} list="ticket-sent-to" value={form.ticketSentTo} onChange={(e) => set("ticketSentTo", e.target.value)} />
          <datalist id="ticket-sent-to">
            <option value={`Employee — ${request.employee.name}`} />
            {request.coordinator ? <option value={`Coordinator — ${request.coordinator.name}`} /> : null}
            <option value="Employee and Coordinator" />
          </datalist>
        </label>
      </div>
      <div className="space-y-2">
        <label className="inline-flex items-center gap-2 cursor-pointer rounded-lg border border-dashed border-border px-3 py-2 text-sm hover:bg-secondary/30">
          {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
          Upload ticket (PDF or image, up to 5 MB)
          <input type="file" accept="application/pdf,image/*" multiple className="hidden" onChange={(e) => void upload(e.target.files)} />
        </label>
        {files.map((f) => (
          <p key={f.id} className="flex items-center gap-2 text-sm">
            <Paperclip className="h-3.5 w-3.5" /> {f.name}
            <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles((prev) => prev.filter((x) => x.id !== f.id))}>
              <X className="h-3.5 w-3.5" />
            </button>
          </p>
        ))}
      </div>
      <div className="flex justify-end">
        <Button className="gap-1.5" disabled={save.isPending || uploading || !form.bookingDate || form.amount === ""} onClick={() => save.mutate()}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {b ? "Update Booking" : "Confirm Booking"}
        </Button>
      </div>
    </section>
  );
}
