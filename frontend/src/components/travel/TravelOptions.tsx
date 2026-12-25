import { ExternalLink, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TravelMode, TravelOption } from "@/lib/domain";
import { BOOKING_SITES, MODE_LABEL, type OptionDraft } from "./travel-meta";

const inputClass = "w-full px-3 py-2 rounded-lg bg-secondary/50 border border-border/50 text-sm";

/** Links to the websites where this mode is searched and booked; each opens in a new tab. */
export function BookingSites({ mode }: { mode: TravelMode }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">{MODE_LABEL[mode]} websites:</span>
      {BOOKING_SITES[mode].map((site) => (
        <a
          key={site.url}
          href={site.url}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 rounded-full border border-border/60 px-3 py-1 text-primary hover:bg-secondary/40"
        >
          {site.name} <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ))}
    </div>
  );
}

/** The Travel Desk writes the options the HOD chooses from. */
export function OptionsEditor({ mode, drafts, onChange }: { mode: TravelMode; drafts: OptionDraft[]; onChange: (next: OptionDraft[]) => void }) {
  const modes = [...new Set([mode, ...drafts.map((d) => d.mode)])];
  return (
    <section className="glass-panel p-4 space-y-3">
      <div>
        <h2 className="font-semibold">Options for the HOD</h2>
        <p className="text-sm text-muted-foreground">Look on the booking websites and write 3 or 4 options. The HOD selects one. Empty rows are not sent.</p>
      </div>
      {modes.map((m) => (
        <BookingSites key={m} mode={m} />
      ))}
      {drafts.map((d, i) => {
        const change = (patch: Partial<OptionDraft>) => onChange(drafts.map((row, j) => (j === i ? { ...row, ...patch } : row)));
        return (
          <fieldset key={i} className="rounded-xl border border-border/40 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Option {i + 1}</span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label={`Remove option ${i + 1}`}
                disabled={drafts.length === 1}
                onClick={() => onChange(drafts.filter((_, j) => j !== i))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
            <div className="grid sm:grid-cols-4 gap-2">
              <select aria-label={`Option ${i + 1} mode`} className={inputClass} value={d.mode} onChange={(e) => change({ mode: e.target.value as TravelMode })}>
                {(Object.keys(MODE_LABEL) as TravelMode[]).map((m) => (
                  <option key={m} value={m}>
                    {MODE_LABEL[m]}
                  </option>
                ))}
              </select>
              <input
                aria-label={`Option ${i + 1} name`}
                className={`${inputClass} sm:col-span-2`}
                placeholder="Flight / train / hotel name, e.g. IndiGo 6E-2031"
                maxLength={200}
                value={d.title}
                onChange={(e) => change({ title: e.target.value })}
              />
              <input
                aria-label={`Option ${i + 1} amount`}
                type="number"
                min="0"
                step="any"
                className={inputClass}
                placeholder="Amount (₹)"
                value={d.amount}
                onChange={(e) => change({ amount: e.target.value })}
              />
              <input
                aria-label={`Option ${i + 1} details`}
                className={`${inputClass} sm:col-span-2`}
                placeholder="Details: timing, class, stops, meals..."
                maxLength={1000}
                value={d.details}
                onChange={(e) => change({ details: e.target.value })}
              />
              <input
                aria-label={`Option ${i + 1} link`}
                className={`${inputClass} sm:col-span-2`}
                placeholder="Link (optional)"
                value={d.link}
                onChange={(e) => change({ link: e.target.value })}
              />
            </div>
          </fieldset>
        );
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1"
        disabled={drafts.length >= 10}
        onClick={() => onChange([...drafts, { mode, title: "", details: "", amount: "", link: "" }])}
      >
        <Plus className="h-3.5 w-3.5" /> Add option
      </Button>
    </section>
  );
}

/** The options as sent. With `onSelect` (the HOD deciding) each can be selected. */
export function OptionsList({ options, selectedId, onSelect }: { options: TravelOption[]; selectedId?: string; onSelect?: (id: string) => void }) {
  return (
    <section className="glass-panel p-4 space-y-3">
      <h2 className="font-semibold">{onSelect ? "Select One Option" : "Options"}</h2>
      {options.map((o) => {
        const selected = o.id === selectedId;
        return (
          <div key={o.id} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${selected ? "border-primary bg-primary/10" : "border-border/40"}`}>
            <label className={`flex flex-1 min-w-0 items-start gap-3 ${onSelect ? "cursor-pointer" : ""}`}>
              {onSelect ? <input type="radio" name="travel-option" className="mt-1" checked={selected} onChange={() => onSelect(o.id)} /> : null}
              <span className="min-w-0 flex-1">
                <span className="block font-medium break-words">
                  {o.srNo}. {o.title} <span className="font-normal text-muted-foreground">· {MODE_LABEL[o.mode]}</span>
                </span>
                {o.details ? <span className="block text-muted-foreground whitespace-pre-wrap break-words">{o.details}</span> : null}
                {selected && !onSelect ? <span className="block text-xs font-semibold text-primary mt-1">Selected by the HOD</span> : null}
              </span>
              <span className="font-semibold whitespace-nowrap">₹{o.amount.toLocaleString("en-IN")}</span>
            </label>
            {o.link ? (
              <a href={o.link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                <ExternalLink className="h-3.5 w-3.5" /> Open
              </a>
            ) : null}
          </div>
        );
      })}
    </section>
  );
}
