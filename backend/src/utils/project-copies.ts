/**
 * Some projects were entered twice under one number: an older copy without bills and the one with the bills.
 * The billing lists show only the one with bills. When no copy or every copy has bills, all of them stay.
 */
export function withoutEmptyCopies<T extends { projectNumber: string | null }>(projects: T[], hasBills: (project: T) => boolean) {
  const numberOf = (project: T) => (project.projectNumber ?? "").trim().toUpperCase();
  const billed = new Set(projects.filter(hasBills).map(numberOf).filter(Boolean));
  return projects.filter((project) => hasBills(project) || !billed.has(numberOf(project)));
}
