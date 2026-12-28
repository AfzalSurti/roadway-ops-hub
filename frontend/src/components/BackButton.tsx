import { ArrowLeft } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/lib/auth";
import { getLandingPath } from "@/lib/landing-path";
import { cn } from "@/lib/utils";

type BackButtonProps = {
  className?: string;
  label?: string;
};

export function BackButton({ className, label = "Back" }: BackButtonProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuth();
  const homePath = getLandingPath(user?.role);

  // React Router counts the pages opened in this tab; 0 is the first one, and going back from it would leave the app.
  const canGoBack = (window.history.state?.idx ?? 0) > 0;

  const handleBack = () => {
    if (canGoBack) {
      navigate(-1);
      return;
    }
    navigate(homePath);
  };

  // Hidden only when the home page is the first page opened: there is nothing to go back to
  if (!canGoBack && location.pathname === homePath) {
    return null;
  }

  return (
    <button
      type="button"
      onClick={handleBack}
      className={cn(
        "inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-border/50 bg-secondary/40 text-sm text-muted-foreground hover:text-foreground hover:bg-secondary/70 transition-colors shrink-0",
        className
      )}
      aria-label={label}
      title={label}
    >
      <ArrowLeft className="h-4 w-4" />
      <span className="hidden sm:inline">{label}</span>
    </button>
  );
}
