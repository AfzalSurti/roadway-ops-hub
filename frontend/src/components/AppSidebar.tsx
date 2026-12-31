import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { SidebarNavItem } from "@/components/SidebarNavItem";
import {
  LayoutDashboard,
  ListTodo,
  Users,
  FolderKanban,
  FileCheck,
  Landmark,
  Mail,
  Receipt,
  Package,
  ChevronLeft,
  ChevronRight,
  LogOut,
  UserCircle,
  Gavel,
  Cog,
  Clock,
  Briefcase,
  CalendarRange,
  FileText,
  Plane,
  UserCog,
  Share2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { motion, AnimatePresence } from "framer-motion";

const adminNav = [
  { to: "/admin/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/admin/tasks", icon: ListTodo, label: "Tasks" },
  { to: "/admin/reports", icon: FileCheck, label: "Reports" },
  { to: "/admin/financial", icon: Landmark, label: "Financial" },
  { to: "/admin/expenses", icon: Receipt, label: "Expenses" },
  { to: "/admin/team", icon: Users, label: "Team" },
  { to: "/admin/projects", icon: FolderKanban, label: "Projects" },
  { to: "/admin/letter-numbering", icon: Mail, label: "Letter Numbering" },
  { to: "/admin/employee-overtime", icon: Clock, label: "Employee Overtime" },
];

const administrativeNav = [
  { to: "/administrative/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/administrative/project-management", icon: FolderKanban, label: "Project Management" },
  { to: "/administrative/letter-numbering", icon: Mail, label: "Letter Numbering" },
  { to: "/administrative/assets", icon: Package, label: "Asset Management" },
  { to: "/administrative/travel", icon: Plane, label: "Travel Desk" },
  { to: "/administrative/travel-people", icon: UserCog, label: "Employees & Coordinators" },
];

const hodNav = [
  { to: "/hod/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/hod/admin", icon: Package, label: "Admin" },
  { to: "/hod/tender", icon: Gavel, label: "Tender Management" },
  { to: "/hod/quotation", icon: FileText, label: "Quotation" },
  { to: "/hod/account", icon: Landmark, label: "Accounts" },
  { to: "/hod/staff-planning", icon: Users, label: "Staff Planning" },
  { to: "/hod/travel", icon: Plane, label: "Travel Approvals" },
];

const tenderNav = [
  { to: "/tender/dashboard", icon: Gavel, label: "Tender Management" },
];

const quotationNav = [
  { to: "/quotation/dashboard", icon: FileText, label: "Quotation" },
];

const operationsNav = [
  { to: "/operations/dashboard", icon: Cog, label: "Pre-Contract" },
  { to: "/operations/contract", icon: Briefcase, label: "Contract" },
];

const accountsNav = [
  { to: "/accounts/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/accounts/projects", icon: FolderKanban, label: "Projects" },
  { to: "/accounts/billing", icon: Receipt, label: "Billing" },
  { to: "/accounts/ra-bills", icon: FileText, label: "RA Bills" },
  { to: "/accounts/financial-planning", icon: CalendarRange, label: "Financial Planning" },
  { to: "/accounts/staff-planning", icon: Users, label: "Staff Planning" },
];

const infraNav = [
  { to: "/infra/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/infra/projects", icon: FolderKanban, label: "Projects" },
  { to: "/infra/team", icon: Users, label: "Team" },
  { to: "/infra/financial", icon: Landmark, label: "Financial" },
  { to: "/infra/billing", icon: Receipt, label: "Billing" },
];

const coordinatorNav = [
  { to: "/coordinator/travel", icon: Plane, label: "Travel Requests" },
  { to: "/coordinator/data-sharing", icon: Share2, label: "Data Sharing" },
];

const dataSharingNav = [{ to: "/data-sharing/dashboard", icon: Share2, label: "Data Sharing" }];

const employeeNav = [
  { to: "/app/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { to: "/app/tasks", icon: ListTodo, label: "My Tasks" },
  { to: "/app/reports", icon: FileCheck, label: "My Reports" },
  { to: "/app/letter-numbering", icon: Mail, label: "Letter Numbering" },
  { to: "/app/calculate-hours", icon: Clock, label: "Calculate Hours" },
  { to: "/app/expenses", icon: Receipt, label: "Expenses" },
  { to: "/app/travel", icon: Plane, label: "Travel Requests" },
  { to: "/app/data-sharing", icon: Share2, label: "Data Sharing" },
  { to: "/app/profile", icon: UserCircle, label: "My Profile" },
];

export function AppSidebar() {
  const { user, isAdmin, isPmo, isHod, isTender, isOperations, isAccounts, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const navItems = isAdmin
    ? adminNav
    : isPmo
      ? administrativeNav
      : isHod
        ? hodNav
        : isTender
          ? tenderNav
          : isOperations
            ? operationsNav
            : user?.role === "INFRA"
              ? infraNav
              : isAccounts
                ? accountsNav
                : user?.role === "COORDINATOR"
                  ? coordinatorNav
                : user?.role === "QUOTATION"
                  ? quotationNav
                : user?.role === "DATA_SHARING"
                  ? dataSharingNav
                  : employeeNav;

  const handleLogout = async () => {
    const confirmed = window.confirm("Are you sure you want to logout?");
    if (!confirmed) return;
    await logout();
  };

  return (
    <motion.aside
      initial={false}
      animate={{ width: collapsed ? 72 : 256 }}
      transition={{ duration: 0.2, ease: "easeInOut" }}
      className="h-screen sticky top-0 flex flex-col bg-sidebar border-r border-sidebar-border z-40"
    >
      {/* Logo */}
      <div className="h-16 flex items-center px-4 border-b border-sidebar-border">
        <div className="flex items-center gap-3 overflow-hidden">
          <img src="/roadway-logo.svg" alt="Sankalp" className="w-8 h-8 rounded-lg shrink-0" />
          <AnimatePresence>
            {!collapsed && (
              <motion.span
                initial={{ opacity: 0, width: 0 }}
                animate={{ opacity: 1, width: "auto" }}
                exit={{ opacity: 0, width: 0 }}
                className="font-bold text-foreground whitespace-nowrap overflow-hidden"
              >
                Sankalp
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Nav */}
      <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
        {navItems.map((item) => (
          <SidebarNavItem key={item.to} {...item} collapsed={collapsed} />
        ))}
      </nav>

      {/* Footer */}
      <div className="p-3 border-t border-sidebar-border space-y-2">
        {user && (
          <div className={cn("flex items-center gap-3 px-3 py-2", collapsed && "justify-center")}>
            <img src={user.avatar} alt={user.name} className="w-8 h-8 rounded-full shrink-0" />
            {!collapsed && (
              <div className="overflow-hidden">
                <p className="text-sm font-medium text-foreground truncate">{user.name}</p>
                <p className="text-xs text-muted-foreground capitalize">{user.role}</p>
              </div>
            )}
          </div>
        )}
        <button onClick={() => void handleLogout()} className={cn("nav-item w-full text-destructive hover:text-destructive", collapsed && "justify-center")}>
          <LogOut className="h-4 w-4 shrink-0" />
          {!collapsed && <span>Logout</span>}
        </button>
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="nav-item w-full justify-center"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>
    </motion.aside>
  );
}
