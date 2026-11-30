import { Fragment, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronRight, FileUp, Loader2, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import type { TpiStaffMember } from "@/lib/domain";
import { readTpiRosterFile } from "@/lib/tpi-roster-import";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PhaseBadge } from "@/components/substaff/SubStaffPlanTable";
import { TpiPlacementDialog } from "@/components/substaff/TpiPlacementDialog";

type LoadFilter = "ALL" | "NONE" | "ONE" | "MULTI";

const LOAD_FILTERS: Array<{ value: LoadFilter; label: string }> = [
  { value: "ALL", label: "All" },
  { value: "NONE", label: "Not on any project" },
  { value: "ONE", label: "On 1 project" },
  { value: "MULTI", label: "On 2+ projects" }
];

function matchesLoad(member: TpiStaffMember, filter: LoadFilter) {
  if (filter === "NONE") return member.projectCount === 0;
  if (filter === "ONE") return member.projectCount === 1;
  if (filter === "MULTI") return member.projectCount >= 2;
  return true;
}

/**
 * The company (TPI) staff roster: every employee with how many projects the staff register has them
 * on — so anyone free stands out — and a per-person placement suggestion matched by designation.
 */
export function TpiRosterPanel({
  onOpenStaff,
  onAddToProject
}: {
  onOpenStaff: (staffName: string) => void;
  onAddToProject: (name: string, designation: string, siteName: string) => void;
}) {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<LoadFilter>("ALL");
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [placementMember, setPlacementMember] = useState<TpiStaffMember | null>(null);
  const [newName, setNewName] = useState("");
  const [newDesignation, setNewDesignation] = useState("");

  const { data: roster = [], isLoading } = useQuery({ queryKey: ["tpi-roster"], queryFn: () => api.getTpiRoster() });

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ["tpi-roster"] }),
      queryClient.invalidateQueries({ queryKey: ["sub-staff-options"] })
    ]);

  const importMutation = useMutation({
    mutationFn: async (file: File) => {
      const { rows } = readTpiRosterFile(await file.arrayBuffer());
      if (rows.length === 0) throw new Error("No names found in that file");
      return api.importTpiRoster(rows);
    },
    onSuccess: async (r) => {
      toast.success(`Roster imported — ${r.created} added, ${r.updated} updated, ${r.skipped} unchanged`);
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Import failed")
  });

  const addMutation = useMutation({
    mutationFn: () => api.createTpiStaffMember({ name: newName, designation: newDesignation }),
    onSuccess: async () => {
      toast.success("Added to roster");
      setNewName("");
      setNewDesignation("");
      await refresh();
    },
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not add")
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, designation }: { id: string; designation: string }) => api.updateTpiStaffMember(id, { designation }),
    onSuccess: refresh,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save")
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => api.deleteTpiStaffMember(id),
    onSuccess: refresh,
    onError: (error) => toast.error(error instanceof Error ? error.message : "Could not delete")
  });

  const counts = useMemo(() => {
    const c: Record<LoadFilter, number> = { ALL: roster.length, NONE: 0, ONE: 0, MULTI: 0 };
    for (const m of roster) {
      if (m.projectCount === 0) c.NONE += 1;
      else if (m.projectCount === 1) c.ONE += 1;
      else c.MULTI += 1;
    }
    return c;
  }, [roster]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return roster.filter(
      (m) =>
        matchesLoad(m, filter) &&
        (!q || m.name.toLowerCase().includes(q) || m.designation.toLowerCase().includes(q))
    );
  }, [roster, filter, search]);

  const toggle = (id: string) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-4">
      <div className="glass-panel p-4 flex flex-wrap items-center gap-3">
        <Tabs value={filter} onValueChange={(v) => setFilter(v as LoadFilter)}>
          <TabsList className="flex-wrap h-auto">
            {LOAD_FILTERS.map((f) => (
              <TabsTrigger key={f.value} value={f.value}>
                {f.label} ({counts[f.value]})
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <Input className="w-[220px]" placeholder="Search name or designation..." value={search} onChange={(e) => setSearch(e.target.value)} />
        <div className="ml-auto">
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) importMutation.mutate(file);
              e.target.value = "";
            }}
          />
          <Button
            size="sm"
            variant="secondary"
            className="gap-1.5"
            disabled={importMutation.isPending}
            onClick={() => fileRef.current?.click()}
          >
            {importMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />}
            Import Roster Excel
          </Button>
        </div>
      </div>

      <div className="glass-panel p-4 flex flex-wrap items-center gap-2">
        <Input className="w-[220px]" placeholder="Name" value={newName} onChange={(e) => setNewName(e.target.value)} />
        <Input
          className="w-[240px]"
          placeholder="Designation"
          value={newDesignation}
          onChange={(e) => setNewDesignation(e.target.value)}
        />
        <Button size="sm" className="gap-1.5" disabled={!newName.trim() || addMutation.isPending} onClick={() => addMutation.mutate()}>
          <Plus className="h-4 w-4" /> Add person
        </Button>
        <p className="text-xs text-muted-foreground">
          Project counts come from the staff register (Data Entry), matched by name. Re-importing the Excel only adds new
          names and fills in designations.
        </p>
      </div>

      <div className="glass-panel p-5">
        {isLoading ? (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2 p-6">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading roster...
          </p>
        ) : visible.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">No one matches.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border/40">
            <table className="w-full text-xs min-w-[860px]">
              <thead>
                <tr className="bg-secondary/30 text-muted-foreground">
                  <th className="p-2 text-right font-medium w-12">Sr</th>
                  <th className="p-2 text-left font-medium">Name</th>
                  <th className="p-2 text-left font-medium">TPI Designation</th>
                  <th className="p-2 text-left font-medium">Projects</th>
                  <th className="p-2 text-left font-medium">&nbsp;</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((m) => {
                  const isOpen = expanded.has(m.id);
                  return (
                    <Fragment key={m.id}>
                      <tr className="border-t border-border/20">
                        <td className="p-2 text-right tabular-nums text-muted-foreground">{m.srNo ?? "—"}</td>
                        <td className="p-2">
                          <button
                            type="button"
                            className="font-medium text-left underline-offset-2 hover:underline hover:text-primary"
                            onClick={() => (m.assignments.length ? onOpenStaff(m.name) : undefined)}
                            title={m.assignments.length ? "Open this person's staff profile" : undefined}
                          >
                            {m.name}
                          </button>
                        </td>
                        <td className="p-2">
                          <input
                            defaultValue={m.designation}
                            key={`${m.id}-${m.designation}`}
                            placeholder="Add designation"
                            className="w-full min-w-[200px] bg-transparent border border-transparent hover:border-border/50 focus:border-border focus:bg-secondary/40 rounded px-1.5 py-1"
                            onBlur={(e) => {
                              const next = e.target.value.trim();
                              if (next !== m.designation) updateMutation.mutate({ id: m.id, designation: next });
                            }}
                          />
                        </td>
                        <td className="p-2">
                          {m.assignments.length === 0 ? (
                            <Badge variant="outline" className="text-muted-foreground">
                              Not on any project
                            </Badge>
                          ) : (
                            <button type="button" className="inline-flex items-center gap-1" onClick={() => toggle(m.id)}>
                              {isOpen ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                              <Badge variant={m.projectCount >= 2 ? "default" : "secondary"}>
                                {m.projectCount === 0 ? "No active project" : `${m.projectCount} project${m.projectCount === 1 ? "" : "s"}`}
                              </Badge>
                            </button>
                          )}
                        </td>
                        <td className="p-2 whitespace-nowrap text-right">
                          <Button
                            size="sm"
                            variant={m.projectCount === 0 ? "default" : "ghost"}
                            className="gap-1 h-7 text-xs"
                            onClick={() => setPlacementMember(m)}
                          >
                            <Sparkles className="h-3.5 w-3.5" /> Suggest placement
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-muted-foreground hover:text-destructive"
                            title="Remove from roster"
                            onClick={() => {
                              if (window.confirm(`Remove ${m.name} from the roster? Their staff-register records are not touched.`)) {
                                deleteMutation.mutate(m.id);
                              }
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </td>
                      </tr>
                      {isOpen ? (
                        <tr className="bg-secondary/20">
                          <td />
                          <td colSpan={4} className="p-2">
                            <ul className="space-y-1">
                              {m.assignments.map((a) => (
                                <li key={a.id} className="flex flex-wrap items-center gap-2">
                                  <span className="font-medium">{a.siteName}</span>
                                  <span className="text-muted-foreground">{a.designation || "—"}</span>
                                  <PhaseBadge phase={a.currentPhase} />
                                  {a.status === "LEFT" ? <Badge variant="outline">Left</Badge> : null}
                                </li>
                              ))}
                            </ul>
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <TpiPlacementDialog
        member={placementMember}
        onClose={() => setPlacementMember(null)}
        onAddToProject={(name, designation, siteName) => {
          setPlacementMember(null);
          onAddToProject(name, designation, siteName);
        }}
      />
    </div>
  );
}
