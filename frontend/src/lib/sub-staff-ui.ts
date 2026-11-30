import type { QueryClient } from "@tanstack/react-query";

export function toMonthInput(value: string | null) {
  return value ? value.slice(0, 7) : "";
}

export function toDateInput(value: string | null) {
  return value ? value.slice(0, 10) : "";
}

export function mostCommon(values: string[]) {
  const counts = new Map<string, number>();
  for (const v of values) counts.set(v, (counts.get(v) ?? 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
}

/** Everything that shows staff/plan numbers — refreshed after any billing or record change. */
export function invalidateSubStaffViews(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["sub-staff-assignments"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-plan"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-project-periods"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-project-profile"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-profile"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-options"] }),
    queryClient.invalidateQueries({ queryKey: ["sub-staff-clashes"] }),
    queryClient.invalidateQueries({ queryKey: ["tpi-roster"] })
  ]);
}
