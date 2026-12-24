import { useNavigate } from "react-router-dom";
import { ProjectBillingSummarySection } from "@/components/hod/ProjectBillingSummarySection";

export default function AccountsDashboard() {
  const navigate = useNavigate();

  return (
    <ProjectBillingSummarySection onSelectProject={(projectId) => navigate(`/accounts/billing?project=${projectId}`)} />
  );
}
