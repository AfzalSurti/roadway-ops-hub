import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ThemeProvider } from "next-themes";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "@/lib/auth";
import { getLandingPath } from "@/lib/landing-path";
import { AppLayout } from "@/components/AppLayout";
import { BackendReadyGate } from "@/components/BackendReadyGate";

import Login from "./pages/Login";
import Index from "./pages/Index";
import AdminDashboard from "./pages/admin/Dashboard";
import AdminTasks from "./pages/admin/Tasks";
import CreateTask from "./pages/admin/CreateTask";
import AdminReports from "./pages/admin/Reports";
import AdminFinancial from "./pages/admin/Financial";
import AdminTeam from "./pages/admin/Team";
import AdminProjects from "./pages/admin/Projects";
import LetterNumbering from "./pages/admin/LetterNumbering";
import EmployeeOvertime from "./pages/admin/EmployeeOvertime";
import EmployeeDashboard from "./pages/employee/Dashboard";
import EmployeeTasks from "./pages/employee/Tasks";
import TaskDetail from "./pages/employee/TaskDetail";
import EmployeeReports from "./pages/employee/Reports";
import EmployeeLetterNumbering from "./pages/employee/LetterNumbering";
import CalculateHours from "./pages/employee/CalculateHours";
import EmployeeProfile from "./pages/employee/Profile";
import NotFound from "./pages/NotFound";
import AdministrativeDashboard from "./pages/administrative/Dashboard";
import AssetManagement from "./pages/administrative/AssetManagement";
import AssetDetail from "./pages/administrative/AssetDetail";
import HodDashboard from "./pages/hod/Dashboard";
import HodAssets from "./pages/hod/Assets";
import InfraDashboard from "./pages/infra/Dashboard";
import InfraProjects from "./pages/infra/Projects";
import InfraTeam from "./pages/infra/Team";
import InfraFinancial from "./pages/infra/Financial";
import ExpenseDashboard from "./pages/admin/ExpenseDashboard";
import ExpenseList from "./pages/admin/ExpenseList";
import AdminExpenseDetail from "./pages/admin/ExpenseDetail";
import AdminMyExpenses from "./pages/admin/AdminMyExpenses";
import ExpenseVouchers from "./pages/admin/ExpenseVouchers";
import ExpenseReports from "./pages/admin/ExpenseReports";
import EmployeeExpenses from "./pages/employee/Expenses";
import EmployeeExpenseDetail from "./pages/employee/ExpenseDetail";
import TenderDashboard from "./pages/tender/Dashboard";
import TenderLetterPreview from "./pages/tender/LetterPreview";
import OperationsDashboard from "./pages/operations/Dashboard";
import OperationsContract from "./pages/operations/Contract";
import HodTender from "./pages/hod/Tender";
import HodAdmin from "./pages/hod/Admin";
import HodAccount from "./pages/hod/Account";
import HodStaffPlanning from "./pages/hod/StaffPlanning";
import InfraBilling from "./pages/infra/Billing";
import AccountsDashboard from "./pages/accounts/Dashboard";
import AccountsFinancial from "./pages/accounts/Financial";
import AccountsProjects from "./pages/accounts/Projects";
import AccountsBillingLedger from "./pages/accounts/Billing";
import AccountsRaBills from "./pages/accounts/RaBills";
import AccountsFinancialPlanning from "./pages/accounts/FinancialPlanning";
import AccountsStaffPlanning from "./pages/accounts/StaffPlanning";
import TravelRequestsPage from "./components/travel/TravelRequestsPage";
import TravelRequestDetailPage from "./components/travel/TravelRequestDetailPage";
import TravelApprovalPage from "./components/travel/TravelApprovalPage";
import TravelPeoplePage from "./components/travel/TravelPeoplePage";
import DataSharingPage from "./components/data-sharing/DataSharingPage";
import ClientSharePage from "./components/data-sharing/ClientSharePage";
import QuotationDashboard from "./pages/quotation/Dashboard";
import HodQuotation from "./pages/hod/Quotation";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 5000,
      gcTime: 10 * 60 * 1000,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
      refetchInterval: 10000,
      refetchIntervalInBackground: true
    }
  }
});

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "ADMIN") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function PmoRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "PMO") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function HodRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "HOD") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function InfraRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "INFRA") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function TenderRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "TENDER") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function OperationsRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "OPERATIONS") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function AccountsRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "ACCOUNTS") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function CoordinatorRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "COORDINATOR") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function QuotationRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "QUOTATION") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function DataSharingRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "DATA_SHARING") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function EmployeeRoute({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== "EMPLOYEE") return <Navigate to={getLandingPath(user.role)} replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { user } = useAuth();

  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to={getLandingPath(user.role)} replace /> : <Login />} />
      <Route path="/" element={user ? <Navigate to={getLandingPath(user.role)} replace /> : <Index />} />
      {/* The HOD's private link to one travel request; no login. */}
      <Route path="/travel-approval" element={<TravelApprovalPage />} />
      {/* A client's private link to files we sent; no login. */}
      <Route path="/share" element={<ClientSharePage />} />

      {/* Admin Routes */}
      <Route path="/admin" element={<AdminRoute><AppLayout /></AdminRoute>}>
        <Route path="dashboard" element={<AdminDashboard />} />
        <Route path="tasks" element={<AdminTasks />} />
        <Route path="tasks/new" element={<CreateTask />} />
        <Route path="reports" element={<AdminReports />} />
        <Route path="financial" element={<AdminFinancial />} />
        <Route path="team" element={<AdminTeam />} />
        <Route path="projects" element={<AdminProjects />} />
        <Route path="letter-numbering" element={<LetterNumbering />} />
        <Route path="employee-overtime" element={<EmployeeOvertime />} />
        <Route path="expenses">
          <Route index element={<ExpenseDashboard />} />
          <Route path="my">
            <Route index element={<AdminMyExpenses />} />
            <Route path=":sheetId" element={<AdminExpenseDetail />} />
          </Route>
          <Route path="list" element={<ExpenseList />} />
          <Route path="vouchers" element={<ExpenseVouchers />} />
          <Route path="reports" element={<ExpenseReports />} />
          <Route path=":sheetId" element={<AdminExpenseDetail />} />
        </Route>
      </Route>

      <Route path="/administrative" element={<PmoRoute><AppLayout /></PmoRoute>}>
        <Route path="dashboard" element={<AdministrativeDashboard />} />
        <Route path="project-management" element={<AdminProjects />} />
        <Route path="letter-numbering" element={<LetterNumbering />} />
        <Route path="assets" element={<AssetManagement />} />
        <Route path="assets/:id" element={<AssetDetail />} />
        <Route path="travel" element={<TravelRequestsPage />} />
        <Route path="travel/:id" element={<TravelRequestDetailPage />} />
        <Route path="travel-people" element={<TravelPeoplePage />} />
      </Route>

      <Route path="/hod" element={<HodRoute><AppLayout /></HodRoute>}>
        <Route path="dashboard" element={<HodDashboard />} />
        <Route path="admin" element={<HodAdmin />} />
        <Route path="assets" element={<HodAssets />} />
        <Route path="tender" element={<HodTender />} />
        <Route path="quotation" element={<HodQuotation />} />
        <Route path="account" element={<HodAccount />} />
        <Route path="staff-planning" element={<HodStaffPlanning />} />
        <Route path="travel" element={<TravelRequestsPage />} />
        <Route path="travel/:id" element={<TravelRequestDetailPage />} />
        <Route path="letter" element={<TenderLetterPreview />} />
      </Route>

      <Route path="/tender" element={<TenderRoute><AppLayout /></TenderRoute>}>
        <Route path="dashboard" element={<TenderDashboard />} />
        <Route path="letter" element={<TenderLetterPreview />} />
      </Route>

      <Route path="/quotation" element={<QuotationRoute><AppLayout /></QuotationRoute>}>
        <Route path="dashboard" element={<QuotationDashboard />} />
      </Route>

      <Route path="/data-sharing" element={<DataSharingRoute><AppLayout /></DataSharingRoute>}>
        <Route path="dashboard" element={<DataSharingPage />} />
      </Route>

      <Route path="/operations" element={<OperationsRoute><AppLayout /></OperationsRoute>}>
        <Route path="dashboard" element={<OperationsDashboard />} />
        <Route path="contract" element={<OperationsContract />} />
      </Route>

      <Route path="/accounts" element={<AccountsRoute><AppLayout /></AccountsRoute>}>
        <Route path="dashboard" element={<AccountsDashboard />} />
        <Route path="projects" element={<AccountsProjects />} />
        <Route path="financial" element={<AccountsFinancial />} />
        <Route path="billing" element={<AccountsBillingLedger />} />
        <Route path="ra-bills" element={<AccountsRaBills />} />
        <Route path="financial-planning" element={<AccountsFinancialPlanning />} />
        <Route path="staff-planning" element={<AccountsStaffPlanning />} />
      </Route>

      <Route path="/infra" element={<InfraRoute><AppLayout /></InfraRoute>}>
        <Route path="dashboard" element={<InfraDashboard />} />
        <Route path="projects" element={<InfraProjects />} />
        <Route path="team" element={<InfraTeam />} />
        <Route path="financial" element={<InfraFinancial />} />
        <Route path="billing" element={<InfraBilling />} />
      </Route>

      {/* Employee Routes */}
      <Route path="/app" element={<EmployeeRoute><AppLayout /></EmployeeRoute>}>
        <Route path="dashboard" element={<EmployeeDashboard />} />
        <Route path="tasks" element={<EmployeeTasks />} />
        <Route path="task/:id" element={<TaskDetail />} />
        <Route path="reports" element={<EmployeeReports />} />
        <Route path="letter-numbering" element={<EmployeeLetterNumbering />} />
        <Route path="calculate-hours" element={<CalculateHours />} />
        <Route path="profile" element={<EmployeeProfile />} />
        <Route path="expenses" element={<EmployeeExpenses />} />
        <Route path="expenses/:id" element={<EmployeeExpenseDetail />} />
        <Route path="travel" element={<TravelRequestsPage />} />
        <Route path="travel/:id" element={<TravelRequestDetailPage />} />
        <Route path="data-sharing" element={<DataSharingPage />} />
      </Route>

      <Route path="/coordinator" element={<CoordinatorRoute><AppLayout /></CoordinatorRoute>}>
        <Route path="travel" element={<TravelRequestsPage />} />
        <Route path="travel/:id" element={<TravelRequestDetailPage />} />
        <Route path="data-sharing" element={<DataSharingPage />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

const App = () => (
  <ThemeProvider attribute="class" defaultTheme="dark" enableSystem={false} disableTransitionOnChange>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BackendReadyGate>
          <AuthProvider>
            <BrowserRouter>
              <AppRoutes />
            </BrowserRouter>
          </AuthProvider>
        </BackendReadyGate>
      </TooltipProvider>
    </QueryClientProvider>
  </ThemeProvider>
);

export default App;
