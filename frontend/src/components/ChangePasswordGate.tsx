import { useState } from "react";
import { KeyRound, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { api, authStorage } from "@/lib/api";
import { useAuth } from "@/lib/auth";

const inputClass = "w-full px-4 py-3 rounded-xl bg-secondary/50 border border-border/50 text-sm";

/** First login with a temporary password: the person sets their own before anything else. */
export function ChangePasswordGate() {
  const { user, logout } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [saving, setSaving] = useState(false);
  const mismatch = again.length > 0 && next !== again;

  const save = async () => {
    setSaving(true);
    try {
      await api.changePassword(current, next);
      const stored = authStorage.getUser();
      if (stored) authStorage.setUser({ ...stored, mustChangePassword: false });
      toast.success("Password changed");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not change the password");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-[70vh] grid place-items-center">
      <form
        className="glass-panel-strong w-full max-w-md p-8 space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="space-y-1">
          <h1 className="text-xl font-semibold inline-flex items-center gap-2">
            <KeyRound className="h-5 w-5" /> Set your password
          </h1>
          <p className="text-sm text-muted-foreground">
            Welcome{user ? `, ${user.name}` : ""}. You logged in with a temporary password — choose your own to continue.
          </p>
        </div>
        <label className="block text-sm space-y-1">
          <span className="block text-xs text-muted-foreground">Temporary password</span>
          <input type="password" autoComplete="current-password" className={inputClass} value={current} onChange={(e) => setCurrent(e.target.value)} required />
        </label>
        <label className="block text-sm space-y-1">
          <span className="block text-xs text-muted-foreground">New password (at least 8 characters)</span>
          <input type="password" autoComplete="new-password" className={inputClass} value={next} onChange={(e) => setNext(e.target.value)} minLength={8} required />
        </label>
        <label className="block text-sm space-y-1">
          <span className="block text-xs text-muted-foreground">New password again</span>
          <input type="password" autoComplete="new-password" className={inputClass} value={again} onChange={(e) => setAgain(e.target.value)} required />
          {mismatch ? <span className="block text-xs text-destructive">The two new passwords are different</span> : null}
        </label>
        <Button type="submit" className="w-full gap-1.5" disabled={saving || !current || next.length < 8 || next !== again}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save password
        </Button>
        <button type="button" className="w-full text-xs text-muted-foreground hover:underline" onClick={() => void logout()}>
          Log out
        </button>
      </form>
    </div>
  );
}
