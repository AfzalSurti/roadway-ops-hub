/** The first page of each role after login. */
export function getLandingPath(role?: string | null) {
  if (role === "ADMIN") return "/admin/dashboard";
  if (role === "PMO") return "/administrative/dashboard";
  if (role === "HOD") return "/hod/dashboard";
  if (role === "INFRA") return "/infra/dashboard";
  if (role === "TENDER") return "/tender/dashboard";
  if (role === "OPERATIONS") return "/operations/dashboard";
  if (role === "ACCOUNTS") return "/accounts/dashboard";
  if (role === "COORDINATOR") return "/coordinator/travel";
  if (role === "QUOTATION") return "/quotation/dashboard";
  if (role === "DATA_SHARING") return "/data-sharing/dashboard";
  return "/app/dashboard";
}
