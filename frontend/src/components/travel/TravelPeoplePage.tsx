import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Copy, FileUp, KeyRound, Loader2, Pencil, Plus, Power, Search, UserCheck, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper } from "@/components/PageWrapper";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import type { TravelCredentials, TravelPerson, TravelPersonInput } from "@/lib/domain";
import { parseTravelPeople } from "@/lib/travel-people-import";
import { credentialsText } from "./travel-meta";

type Kind = "EMPLOYEE" | "COORDINATOR";
const inputClass = "w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm";


/** Travel Desk: add employees and coordinators, map each employee to a coordinator, and give out logins. */
export default function TravelPeoplePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Kind>("EMPLOYEE");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<{ kind: Kind; person: TravelPerson | null } | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [assignTo, setAssignTo] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const [credentials, setCredentials] = useState<{ name: string; credentials: TravelCredentials } | null>(null);

  const { data: people = [], isLoading } = useQuery({ queryKey: ["travel-people"], queryFn: () => api.getTravelPeople() });
  const coordinators = people.filter((p) => p.role === "COORDINATOR");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["travel-people"] });

  const toggle = useMutation({
    mutationFn: (p: TravelPerson) => api.setTravelPersonActive(p.id, !p.isActive),
    onSuccess: async (p) => {
      await refresh();
      toast.success(`${p.name} ${p.isActive ? "activated" : "deactivated"}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not change the status")
  });
  const reset = useMutation({
    mutationFn: (p: TravelPerson) => api.resetTravelPersonPassword(p.id),
    onSuccess: async (result) => {
      await refresh();
      setCredentials({ name: result.person.name, credentials: result.credentials });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not reset the password")
  });

  const importPeople = useMutation({
    mutationFn: async (file: File) => {
      const list = parseTravelPeople(await file.arrayBuffer());
      if (!list.length) throw new Error("No names found in this Excel file");
      if (!window.confirm(`Add ${list.length} people from ${file.name} as employees? Names that already have an account are not added again.`)) return null;
      return api.importTravelPeople(list);
    },
    onSuccess: async (result) => {
      if (!result) return;
      await refresh();
      toast.success(
        `${result.added} employee(s) added${result.updated ? `, ${result.updated} designation(s) filled in` : ""}${result.skipped.length ? `. Already there: ${result.skipped.join(", ")}` : ""}`,
        { duration: 10000 }
      );
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not read the Excel file")
  });
  const changeRole = useMutation({
    mutationFn: (p: TravelPerson) => api.setTravelPersonRole(p.id, p.role === "EMPLOYEE" ? "COORDINATOR" : "EMPLOYEE"),
    onSuccess: async (p) => {
      setSelected([]);
      await refresh();
      toast.success(`${p.name} is now ${p.role === "COORDINATOR" ? "a coordinator" : "an employee"}`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not change the role")
  });
  const assign = useMutation({
    mutationFn: () => api.assignTravelCoordinator(selected, assignTo),
    onSuccess: async (result) => {
      setSelected([]);
      await refresh();
      toast.success(`Coordinator assigned to ${result.updated} employee(s)`);
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not assign the coordinator")
  });

  const q = search.trim().toLowerCase();
  const shown = people
    .filter((p) => p.role === tab)
    .filter((p) => !q || [p.name, p.designation, p.department, p.employeeCode, p.email, p.username, p.travelCoordinator?.name].some((v) => (v ?? "").toLowerCase().includes(q)));
  const noCoordinator = people.filter((p) => p.role === "EMPLOYEE" && p.isActive && !p.travelCoordinatorId).length;

  return (
    <PageWrapper>
      <div className="page-header flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title inline-flex items-center gap-2">
            <Users className="h-6 w-6" /> Employees &amp; Coordinators
          </h1>
          <p className="page-subtitle">Add people, give them a login, and choose the coordinator who first reviews each employee's travel requests.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => navigate("/administrative/travel")}>
            Travel requests
          </Button>
          <input
            ref={fileInput}
            type="file"
            aria-label="Excel file of employees"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) importPeople.mutate(file);
            }}
          />
          <Button variant="outline" className="gap-1.5" disabled={importPeople.isPending} onClick={() => fileInput.current?.click()}>
            {importPeople.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} Import Excel
          </Button>
          <Button variant="outline" className="gap-1.5" onClick={() => setEditing({ kind: "COORDINATOR", person: null })}>
            <UserPlus className="h-4 w-4" /> Add Coordinator
          </Button>
          <Button className="gap-1.5" onClick={() => setEditing({ kind: "EMPLOYEE", person: null })}>
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        </div>
      </div>

      {noCoordinator > 0 ? (
        <div className="mb-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          {noCoordinator} active employee(s) have no coordinator — they cannot send travel requests until you assign one.
        </div>
      ) : null}

      <div className="glass-panel p-4">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <div className="inline-flex rounded-xl border border-border/50 p-1">
            {(["EMPLOYEE", "COORDINATOR"] as const).map((kind) => (
              <button
                key={kind}
                type="button"
                onClick={() => {
                  setTab(kind);
                  setSelected([]);
                }}
                className={`px-4 py-1.5 rounded-lg text-sm ${tab === kind ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
              >
                {kind === "EMPLOYEE" ? "Employees" : "Coordinators"} ({people.filter((p) => p.role === kind).length})
              </button>
            ))}
          </div>
          <div className="relative flex-1 min-w-[220px]">
            <Search className="h-4 w-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              aria-label="Search people"
              className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-secondary/50 border border-border/50 text-sm"
              placeholder="Search name, ID, designation, department, coordinator..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {tab === "EMPLOYEE" && selected.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 mb-4 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-sm">
            <span className="font-medium">{selected.length} selected</span>
            <select
              aria-label="Coordinator to assign"
              className="px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm"
              value={assignTo}
              onChange={(e) => setAssignTo(e.target.value)}
            >
              <option value="">Choose a coordinator...</option>
              {coordinators
                .filter((c) => c.isActive)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>
            <Button size="sm" disabled={!assignTo || assign.isPending} onClick={() => assign.mutate()}>
              Assign coordinator
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setSelected([])}>
              Clear
            </Button>
          </div>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading...
          </p>
        ) : shown.length === 0 ? (
          <p className="text-sm text-muted-foreground py-10 text-center">{tab === "EMPLOYEE" ? "No employees found." : "No coordinators yet — add one first."}</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-sm min-w-[1000px]">
              <thead>
                <tr className="bg-secondary/30 text-xs text-muted-foreground">
                  {tab === "EMPLOYEE" ? (
                    <th className="p-3 w-8">
                      <input
                        type="checkbox"
                        aria-label="Select all shown employees"
                        checked={shown.every((p) => selected.includes(p.id))}
                        onChange={(e) => setSelected(e.target.checked ? shown.map((p) => p.id) : [])}
                      />
                    </th>
                  ) : null}
                  {(tab === "EMPLOYEE"
                    ? ["Employee ID", "Name", "Designation", "Department", "Mobile", "Email / Username", "Coordinator", "Status", ""]
                    : ["Name", "Designation", "Department", "Mobile", "Email / Username", "Employees", "Status", ""]
                  ).map((h) => (
                    <th key={h} className="p-3 text-left font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {shown.map((p) => (
                  <tr key={p.id} className={`border-t border-border/20 ${p.isActive ? "" : "opacity-60"}`}>
                    {tab === "EMPLOYEE" ? (
                      <td className="p-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name}`}
                          checked={selected.includes(p.id)}
                          onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((x) => x !== p.id)))}
                        />
                      </td>
                    ) : null}
                    {tab === "EMPLOYEE" ? <td className="p-3">{p.employeeCode || "—"}</td> : null}
                    <td className="p-3 font-medium">{p.name}</td>
                    <td className="p-3">{p.designation || "—"}</td>
                    <td className="p-3">{p.department || "—"}</td>
                    <td className="p-3">{p.contactNumber || "—"}</td>
                    <td className="p-3">
                      <span className="block">{p.email}</span>
                      <span className="block text-xs text-muted-foreground">{p.username ?? "no username yet"}</span>
                    </td>
                    {tab === "EMPLOYEE" ? (
                      <td className="p-3">{p.travelCoordinator?.name ?? <span className="text-amber-600">Not assigned</span>}</td>
                    ) : (
                      <td className="p-3">{p._count.travelEmployees}</td>
                    )}
                    <td className="p-3">
                      <span className={`rounded-full border px-2 py-0.5 text-xs ${p.isActive ? "border-emerald-500/40 text-emerald-600" : "border-border text-muted-foreground"}`}>
                        {p.isActive ? "Active" : "Inactive"}
                      </span>
                      {p.mustChangePassword && p.isActive ? <span className="block text-[11px] text-muted-foreground mt-1">First login pending</span> : null}
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-8 gap-1"
                          aria-label={`${tab === "EMPLOYEE" ? "Make coordinator" : "Make employee"}: ${p.name}`}
                          disabled={!p.isActive || changeRole.isPending}
                          onClick={() =>
                            window.confirm(
                              tab === "EMPLOYEE"
                                ? `Make ${p.name} a coordinator? Their login will open only the coordinator's travel pages, not the employee pages (tasks, reports, hours, expenses). You can change it back.`
                                : `Make ${p.name} an employee again?`
                            ) && changeRole.mutate(p)
                          }
                        >
                          <UserCheck className="h-4 w-4" /> {tab === "EMPLOYEE" ? "Make coordinator" : "Make employee"}
                        </Button>
                        <Button variant="ghost" size="icon" className="h-8 w-8" aria-label={`Edit ${p.name}`} title="Edit" onClick={() => setEditing({ kind: tab, person: p })}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`New password for ${p.name}`}
                          title={p.username ? "Reset password" : "Make a login"}
                          disabled={!p.isActive || reset.isPending}
                          onClick={() => window.confirm(`Make a new temporary password for ${p.name}?`) && reset.mutate(p)}
                        >
                          <KeyRound className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          aria-label={`${p.isActive ? "Deactivate" : "Activate"} ${p.name}`}
                          title={p.isActive ? "Deactivate" : "Activate"}
                          disabled={toggle.isPending}
                          onClick={() => window.confirm(`${p.isActive ? "Deactivate" : "Activate"} ${p.name}?`) && toggle.mutate(p)}
                        >
                          <Power className={`h-4 w-4 ${p.isActive ? "text-destructive" : "text-emerald-600"}`} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {editing ? (
        <PersonDialog
          kind={editing.kind}
          person={editing.person}
          coordinators={coordinators.filter((c) => c.isActive)}
          onClose={() => setEditing(null)}
          onSaved={async (name, creds) => {
            setEditing(null);
            await refresh();
            if (creds) setCredentials({ name, credentials: creds });
            else toast.success(`${name} saved`);
          }}
        />
      ) : null}
      {credentials ? <CredentialsDialog name={credentials.name} credentials={credentials.credentials} onClose={() => setCredentials(null)} /> : null}
    </PageWrapper>
  );
}

function PersonDialog({
  kind,
  person,
  coordinators,
  onClose,
  onSaved
}: {
  kind: Kind;
  person: TravelPerson | null;
  coordinators: TravelPerson[];
  onClose: () => void;
  onSaved: (name: string, credentials?: TravelCredentials) => Promise<void>;
}) {
  const [form, setForm] = useState<TravelPersonInput>({
    name: person?.name ?? "",
    designation: person?.designation ?? "",
    department: person?.department ?? "",
    employeeCode: person?.employeeCode ?? "",
    contactNumber: person?.contactNumber ?? "",
    email: person ? person.email : "",
    coordinatorId: person?.travelCoordinatorId ?? ""
  });
  const set = (key: keyof TravelPersonInput, value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const isEmployee = kind === "EMPLOYEE";

  const save = useMutation({
    mutationFn: async () => {
      const payload: TravelPersonInput = {
        ...form,
        employeeCode: isEmployee ? form.employeeCode : undefined,
        coordinatorId: isEmployee ? form.coordinatorId || null : undefined
      };
      if (person) return { person: await api.updateTravelPerson(person.id, payload), credentials: undefined };
      return api.createTravelPerson(kind, payload);
    },
    onSuccess: (result) => onSaved(result.person.name, result.credentials),
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not save")
  });

  const label = isEmployee ? "Employee" : "Coordinator";
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{person ? `Edit ${person.name}` : `Add ${label}`}</DialogTitle>
          <DialogDescription>
            {person ? "Change the details." : "A unique username and a temporary password are made for the login. Names must match the government ID."}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate();
          }}
        >
          <label className="text-sm space-y-1 block">
            <span className="block font-medium">Full Name</span>
            <input className={inputClass} value={form.name} onChange={(e) => set("name", e.target.value)} required minLength={2} />
          </label>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="text-sm space-y-1">
              <span className="block font-medium">Designation</span>
              <input className={inputClass} value={form.designation} onChange={(e) => set("designation", e.target.value)} required />
            </label>
            <label className="text-sm space-y-1">
              <span className="block font-medium">Department</span>
              <input className={inputClass} value={form.department} onChange={(e) => set("department", e.target.value)} placeholder="Optional" />
            </label>
            {isEmployee ? (
              <label className="text-sm space-y-1">
                <span className="block font-medium">Employee ID</span>
                <input className={inputClass} value={form.employeeCode ?? ""} onChange={(e) => set("employeeCode", e.target.value)} placeholder="Optional" />
              </label>
            ) : null}
            <label className="text-sm space-y-1">
              <span className="block font-medium">Mobile Number</span>
              <input className={inputClass} value={form.contactNumber ?? ""} onChange={(e) => set("contactNumber", e.target.value)} placeholder="Optional" />
            </label>
          </div>
          <label className="text-sm space-y-1 block">
            <span className="block font-medium">Email</span>
            <input
              type="email"
              className={inputClass}
              value={form.email ?? ""}
              onChange={(e) => set("email", e.target.value)}
              required={Boolean(person)}
              placeholder={person ? "" : "Optional — left blank, one is made from the username"}
            />
          </label>
          {isEmployee ? (
            <label className="text-sm space-y-1 block">
              <span className="block font-medium">Coordinator</span>
              <select aria-label="Coordinator" className={inputClass} value={form.coordinatorId ?? ""} onChange={(e) => set("coordinatorId", e.target.value)}>
                <option value="">— Not assigned —</option>
                {coordinators.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.department ? ` (${c.department})` : ""}
                  </option>
                ))}
              </select>
              {coordinators.length === 0 ? <span className="block text-xs text-amber-600">Add a coordinator first, then assign them here.</span> : null}
            </label>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={save.isPending} className="gap-1.5">
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {person ? "Save" : `Add ${label} & make login`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CredentialsDialog({ name, credentials, onClose }: { name: string; credentials: TravelCredentials; onClose: () => void }) {
  const text = credentialsText(name, credentials);
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Login for {name}</DialogTitle>
          <DialogDescription>Give these to {name} privately. The password is shown only now — they set their own at the first login.</DialogDescription>
        </DialogHeader>
        <dl className="rounded-xl border border-border/50 bg-secondary/30 p-4 space-y-2 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Username</dt>
            <dd className="font-mono font-semibold">{credentials.username}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Email (can also log in with this)</dt>
            <dd className="font-mono">{credentials.email}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Temporary password</dt>
            <dd className="font-mono font-semibold text-lg tracking-wide">{credentials.password}</dd>
          </div>
        </dl>
        <DialogFooter>
          <Button
            variant="outline"
            className="gap-1.5"
            onClick={() => {
              void navigator.clipboard?.writeText(text).then(
                () => toast.success("Copied — paste it to them"),
                () => toast.error("Could not copy; select the text instead")
              );
            }}
          >
            <Copy className="h-4 w-4" /> Copy login details
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
