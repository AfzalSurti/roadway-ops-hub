import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Loader2, Plus, Upload } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { MAX_FILE_BYTES, MAX_SHARE_BYTES, formatSize, toLocalInput, uploadShareFiles, type DataShareItem, type DataShareProject } from "@/lib/data-share";
import { ExpiryAndLimit } from "./ExpiryAndLimit";
import { FileRow } from "./FileRow";

type Chosen = { file: File; name: string; allowDownload: boolean };

const projectLabel = (p: { projectNumber: string | null; name: string }) => [p.projectNumber, p.name].filter(Boolean).join(" — ");

/** Chooses one of our projects, or takes its number and name typed by hand, and saves it for next time. */
function NewProject({ onSaved, onCancel }: { onSaved: (project: DataShareProject) => void; onCancel?: () => void }) {
  const [manual, setManual] = useState(false);
  const [open, setOpen] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [projectNumber, setProjectNumber] = useState("");
  const [projectName, setProjectName] = useState("");
  const [clientName, setClientName] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: options = [] } = useQuery({ queryKey: ["data-share-project-options"], queryFn: () => api.getDataShareProjectOptions(), refetchInterval: false });
  const chosen = options.find((p) => p.id === projectId);
  const ready = manual ? Boolean(projectNumber.trim() && projectName.trim()) : Boolean(chosen);

  const save = async () => {
    setSaving(true);
    try {
      onSaved(await api.createDataShareProject({ projectId: manual ? null : projectId, projectNumber, projectName, clientName }));
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the project");
      setSaving(false);
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border/40 p-4">
      <div className="flex gap-2">
        <Button type="button" size="sm" variant={manual ? "outline" : "default"} onClick={() => setManual(false)}>
          From project list
        </Button>
        <Button type="button" size="sm" variant={manual ? "default" : "outline"} onClick={() => setManual(true)}>
          Add manually
        </Button>
      </div>
      {manual ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Project code *</span>
            <Input value={projectNumber} maxLength={60} onChange={(e) => setProjectNumber(e.target.value)} />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Project name *</span>
            <Input value={projectName} maxLength={500} onChange={(e) => setProjectName(e.target.value)} />
          </label>
        </div>
      ) : (
        <Popover modal open={open} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" role="combobox" aria-expanded={open} aria-label="Project" className="w-full justify-between font-normal">
              <span className="truncate">{chosen ? projectLabel(chosen) : "Search project number or name"}</span>
              <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[min(32rem,85vw)] p-0" align="start">
            <Command>
              <CommandInput placeholder="Search project number or name..." />
              <CommandList>
                <CommandEmpty>No project found. Use Add manually.</CommandEmpty>
                <CommandGroup>
                  {options.map((p) => (
                    <CommandItem
                      key={p.id}
                      value={`${projectLabel(p)} ${p.id}`}
                      onSelect={() => {
                        setProjectId(p.id);
                        setOpen(false);
                      }}
                    >
                      <Check className={`mr-2 h-4 w-4 shrink-0 ${p.id === projectId ? "" : "opacity-0"}`} />
                      <span className="line-clamp-2">{projectLabel(p)}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
      <label className="block">
        <span className="mb-1 block text-xs text-muted-foreground">Client name (optional)</span>
        <Input value={clientName} maxLength={200} onChange={(e) => setClientName(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <Button type="button" size="sm" disabled={!ready || saving} onClick={() => void save()}>
          {saving ? "Saving..." : "Save project"}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
      </div>
    </div>
  );
}

/** New link: a saved project, what the data is for, the files and the limits. */
export function ShareForm({ onClose, onSent }: { onClose: () => void; onSent: (share: DataShareItem) => void }) {
  const queryClient = useQueryClient();
  const { data: projects = [], isSuccess } = useQuery({ queryKey: ["data-share-projects"], queryFn: () => api.getDataShareProjects() });
  const [projectId, setProjectId] = useState("");
  const [adding, setAdding] = useState(false);
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<Chosen[]>([]);
  const [expiry, setExpiry] = useState(() => toLocalInput(new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)));
  const [maxOpens, setMaxOpens] = useState("5");
  /** Set once the link is made; when the upload stops, Send goes on from there. */
  const [created, setCreated] = useState<DataShareItem | null>(null);
  const [sent, setSent] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const total = files.reduce((sum, f) => sum + f.file.size, 0);
  const busy = sent !== null;
  const locked = busy || created !== null;

  const addFiles = (added: File[]) => {
    const big = added.filter((f) => f.size > MAX_FILE_BYTES);
    if (big.length) toast.error(`Up to ${formatSize(MAX_FILE_BYTES)} for one file: ${big.map((f) => f.name).join(", ")}`);
    setFiles((current) => [
      ...current,
      ...added
        .filter((f) => f.size <= MAX_FILE_BYTES && !current.some((c) => c.file.name === f.name && c.file.size === f.size))
        .map((file) => ({ file, name: file.name, allowDownload: false }))
    ]);
  };

  const problem = !projectId
    ? "Choose the project"
    : !description.trim()
      ? "Write what this data is for"
      : !files.length
        ? "Add the files"
        : files.length > 100
          ? "Up to 100 files in one link"
          : total > MAX_SHARE_BYTES
            ? `One link can carry up to ${formatSize(MAX_SHARE_BYTES)}`
            : !expiry || new Date(expiry) <= new Date()
              ? "Choose an expiry later than now"
              : maxOpens && Number(maxOpens) < 1
                ? "The link must open at least once"
                : null;

  const send = async () => {
    if (problem) return void toast.error(problem);
    setSent(0);
    try {
      const share =
        created ??
        (await api.createDataShare(projectId, {
          description: description.trim(),
          expiresAt: new Date(expiry).toISOString(),
          maxOpens: maxOpens ? Number(maxOpens) : null,
          files: files.map((f) => ({ name: f.name, size: f.file.size, allowDownload: f.allowDownload }))
        }));
      setCreated(share);
      await uploadShareFiles(share, files.map((f) => f.file), (id, offset, chunk) => api.uploadDataShareChunk(id, offset, chunk), setSent);
      onSent(share);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Upload failed. Press Send again to continue.");
      setSent(null);
    }
  };

  const cancel = () => {
    if (busy) return;
    // A link whose upload never finished is of no use to anyone.
    if (created) void api.deleteDataShareFiles(created.id).catch(() => undefined);
    onClose();
  };

  return (
    <Dialog open onOpenChange={(open) => !open && cancel()}>
      <DialogContent className="max-h-[92vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Send data to a client</DialogTitle>
          <DialogDescription>Make a private link for the files, then give the link to the client.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {isSuccess && (adding || projects.length === 0) ? (
            <NewProject
              onCancel={projects.length ? () => setAdding(false) : undefined}
              onSaved={async (project) => {
                await queryClient.invalidateQueries({ queryKey: ["data-share-projects"] });
                setProjectId(project.id);
                setAdding(false);
              }}
            />
          ) : (
            <div className="flex items-end gap-2">
              <label className="block min-w-0 flex-1">
                <span className="mb-1 block text-xs text-muted-foreground">Project *</span>
                <select
                  className="w-full rounded-xl border border-border/50 bg-secondary/50 px-3 py-2.5 text-sm"
                  value={projectId}
                  disabled={locked}
                  onChange={(e) => setProjectId(e.target.value)}
                >
                  <option value="">Choose a saved project</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {[p.projectNumber, p.projectName, p.clientName].filter(Boolean).join(" — ")}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="button" variant="outline" className="gap-1.5" disabled={locked} onClick={() => setAdding(true)}>
                <Plus className="h-4 w-4" /> New project
              </Button>
            </div>
          )}

          <label className="block">
            <span className="mb-1 block text-xs text-muted-foreground">Description: what is this data for? *</span>
            <Textarea rows={3} maxLength={2000} value={description} disabled={locked} onChange={(e) => setDescription(e.target.value)} />
          </label>

          <div>
            <span className="mb-1 block text-xs text-muted-foreground">Files *</span>
            <button
              type="button"
              disabled={locked}
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                if (!locked) addFiles(Array.from(e.dataTransfer.files));
              }}
              className={`flex w-full flex-col items-center gap-1 rounded-xl border border-dashed p-5 text-sm transition disabled:opacity-50 ${dragging ? "border-primary bg-primary/10" : "border-border hover:border-primary/50"}`}
            >
              <Upload className="h-5 w-5" />
              Click to choose files, or drop them here
              <span className="text-xs text-muted-foreground">All formats: SHP, DWG, DXF, TIFF, Word, Excel, PPT, PDF... up to 500 MB each</span>
            </button>
            <input
              ref={input}
              type="file"
              multiple
              hidden
              aria-label="Files"
              onChange={(e) => {
                addFiles(Array.from(e.target.files ?? []));
                e.target.value = "";
              }}
            />
            {files.length ? (
              <>
                <ul className="mt-2 max-h-60 divide-y divide-border/30 overflow-y-auto rounded-xl border border-border/40">
                  {files.map((f) => (
                    <FileRow
                      key={`${f.file.name}-${f.file.size}`}
                      name={f.name}
                      size={f.file.size}
                      allowDownload={f.allowDownload}
                      disabled={locked}
                      onChange={(change) => setFiles((current) => current.map((x) => (x.file === f.file ? { ...x, ...change } : x)))}
                      onRemove={() => setFiles((current) => current.filter((x) => x.file !== f.file))}
                    />
                  ))}
                </ul>
                <p className="mt-1.5 text-xs text-muted-foreground">You can change the file names. The client only sees a preview on our website, unless you allow download.</p>
              </>
            ) : null}
          </div>

          <ExpiryAndLimit expiry={expiry} onExpiry={setExpiry} maxOpens={maxOpens} onMaxOpens={setMaxOpens} disabled={locked} />

          {busy ? (
            <div className="space-y-1">
              <Progress value={total ? (sent / total) * 100 : 100} />
              <p className="text-xs text-muted-foreground">
                Uploading {formatSize(sent)} of {formatSize(total)}. Keep this page open.
              </p>
            </div>
          ) : null}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={cancel}>
              Cancel
            </Button>
            <Button type="button" disabled={busy} onClick={() => void send()}>
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {created && !busy ? "Continue upload" : "Make link"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
