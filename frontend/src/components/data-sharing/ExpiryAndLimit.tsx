import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toLocalInput } from "@/lib/data-share";

/** The two limits of a link: until when, and how many times. Blank opens = no limit. */
export function ExpiryAndLimit({
  expiry,
  onExpiry,
  maxOpens,
  onMaxOpens,
  disabled
}: {
  expiry: string;
  onExpiry: (value: string) => void;
  maxOpens: string;
  onMaxOpens: (value: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <label className="block">
          <span className="mb-1 block text-xs text-muted-foreground">Link expires on *</span>
          <Input type="datetime-local" value={expiry} disabled={disabled} onChange={(e) => onExpiry(e.target.value)} />
        </label>
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          {[1, 7, 15, 30].map((days) => (
            <Button
              key={days}
              type="button"
              size="sm"
              variant="outline"
              className="h-7 px-2 text-xs"
              disabled={disabled}
              onClick={() => onExpiry(toLocalInput(new Date(Date.now() + days * 24 * 60 * 60 * 1000)))}
            >
              {days} {days === 1 ? "day" : "days"}
            </Button>
          ))}
        </div>
      </div>
      <label className="block">
        <span className="mb-1 block text-xs text-muted-foreground">How many times it can be opened</span>
        <Input inputMode="numeric" placeholder="No limit" value={maxOpens} disabled={disabled} onChange={(e) => onMaxOpens(e.target.value.replace(/\D/g, "").slice(0, 5))} />
        <span className="mt-1 block text-xs text-muted-foreground">Leave blank for no limit.</span>
      </label>
    </div>
  );
}
